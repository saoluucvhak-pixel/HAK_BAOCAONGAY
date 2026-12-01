// PROTOTYPE của đặc tả nháp HAKR1 (xem HAK_RECOVERY_PROTOCOL_DRAFT_V1.0.md).
// KHÔNG tích hợp vào bản production, KHÔNG nằm trong danh sách tệp đóng gói của bộ cài. Chỉ để kiểm chứng thiết kế bằng khóa thử.
// Không dùng khóa HAK thật; mọi khóa do test sinh tại chỗ. Không thay HAK4/HAKA4/.haksetup v4.
import { createHash, createPublicKey, randomBytes, sign, verify } from 'node:crypto';

export const DOMAIN = 'hak-recovery-v1\n';        // phân tách miền chữ ký: khác hoàn toàn 'hak-unlock-v4\n' và 'hak-setup-v4\n'
export const PURPOSES = ['company_admin', 'install_admin'];
export const MAX_LIFETIME_S = 900;                  // 15 phút
export const SKEW_S = 120;                          // cho phép lệch đồng hồ 2 phút
const B64 = /^[A-Za-z0-9_-]+$/;

export class RecoveryError extends Error {
  constructor(code, message) { super(message || code); this.code = code; }
}
const fail = (code, message) => { throw new RecoveryError(code, message); };

// ---------- Mã hóa chuẩn tắc (canonical): JSON khóa sắp xếp, không khoảng trắng, chỉ số nguyên an toàn, chuỗi NFC ----------
export function canonicalize(value) {
  if (value === null || value === undefined) fail('CANON_NULL', 'Không cho phép null/undefined.');
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value)) fail('CANON_NUMBER', 'Chỉ cho phép số nguyên an toàn.');
    return String(value);
  }
  if (typeof value === 'string') {
    if (value !== value.normalize('NFC')) fail('CANON_UNICODE', 'Chuỗi phải ở dạng NFC.');
    return JSON.stringify(value);
  }
  if (typeof value === 'boolean') fail('CANON_BOOLEAN', 'Không cho phép boolean.');
  if (Array.isArray(value)) return '[' + value.map(canonicalize).join(',') + ']';
  if (typeof value === 'object') {
    const keys = Object.keys(value).sort();
    return '{' + keys.map((key) => canonicalize(key) + ':' + canonicalize(value[key])).join(',') + '}';
  }
  return fail('CANON_TYPE', 'Kiểu dữ liệu không hỗ trợ.');
}
/** Đọc payload: văn bản PHẢI đúng bằng dạng chuẩn tắc của chính nó (loại khóa trùng, khoảng trắng, sai thứ tự khóa, số thực). */
export function parseCanonical(text) {
  let value;
  try { value = JSON.parse(text); } catch { fail('PARSE', 'Payload không phải JSON.'); }
  if (canonicalize(value) !== text) fail('NOT_CANONICAL', 'Payload không ở dạng chuẩn tắc.');
  return value;
}
const b64 = (bytes) => Buffer.from(bytes).toString('base64url');
const unb64 = (text, length) => {
  if (typeof text !== 'string' || !B64.test(text)) fail('BASE64', 'Dữ liệu base64url không hợp lệ.');
  const bytes = Buffer.from(text, 'base64url');
  if (b64(bytes) !== text || (length && bytes.length !== length)) fail('BASE64', 'Dữ liệu base64url không hợp lệ.');
  return bytes;
};
export const sha256b64 = (text) => b64(createHash('sha256').update(text, 'utf8').digest());
export const keyId = (key) => b64(createHash('sha256').update((key.type === 'private' ? createPublicKey(key) : key).export({ type: 'spki', format: 'der' })).digest()).slice(0, 11);

// ---------- Kiểm tra trường ----------
const MST = /^\d{10}(-\d{3})?$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
function requireScope(purpose, scope) {
  if (!scope || typeof scope !== 'object') fail('SCOPE', 'Thiếu phạm vi.');
  const expected = purpose === 'install_admin' ? ['account', 'database', 'mst', 'sidHash'] : ['account', 'database', 'mst'];
  if (Object.keys(scope).sort().join() !== expected.join()) fail('SCOPE', 'Phạm vi có trường thừa hoặc thiếu.');
  if (typeof scope.mst !== 'string' || !MST.test(scope.mst)) fail('SCOPE_MST', 'MST không đúng định dạng.');
  if (typeof scope.database !== 'string' || !UUID.test(scope.database)) fail('SCOPE_DB', 'databaseId không đúng định dạng.');
  if (typeof scope.account !== 'string' || !scope.account || scope.account.length > 64) fail('SCOPE_ACCOUNT', 'Tài khoản đích không hợp lệ.');
  if (purpose === 'install_admin') unb64(scope.sidHash, 32);
}
function requireRequest(request) {
  const keys = ['createdAt', 'install', 'machine', 'nonce', 'product', 'purpose', 'request', 'scope', 'type', 'v'];
  if (!request || Object.keys(request).sort().join() !== keys.join()) fail('REQUEST_FIELDS', 'Yêu cầu có trường thừa hoặc thiếu.');
  if (request.v !== 1 || request.type !== 'recovery-request') fail('REQUEST_TYPE', 'Sai loại/phiên bản yêu cầu.');
  if (!PURPOSES.includes(request.purpose)) fail('PURPOSE', 'Mục đích không được hỗ trợ.');
  if (typeof request.product !== 'string' || !/^com\.hakgroup\.[a-z0-9][a-z0-9.-]{0,63}$/.test(request.product)) fail('PRODUCT', 'Mã ứng dụng không hợp lệ.');
  for (const field of ['machine', 'install', 'request', 'nonce']) unb64(request[field], 16);
  if (!Number.isSafeInteger(request.createdAt) || request.createdAt <= 0) fail('CREATED_AT', 'createdAt không hợp lệ.');
  requireScope(request.purpose, request.scope);
}

// ---------- Bên yêu cầu (ứng dụng) ----------
export function createRequest({ product, purpose, machine, install, scope, now, store, rng = randomBytes }) {
  const request = { v: 1, type: 'recovery-request', product, purpose, machine, install, request: b64(rng(16)), nonce: b64(rng(16)), createdAt: now, scope };
  requireRequest(request);
  const canonical = canonicalize(request);
  store.pending.set(request.request, { canonical, state: 'PENDING' });
  return { wire: 'HAKR1Q.' + b64(Buffer.from(canonical, 'utf8')), request, requestHash: sha256b64(canonical) };
}
function readRequestWire(wire) {
  if (typeof wire !== 'string' || !wire.startsWith('HAKR1Q.') || wire.length > 2048) fail('REQUEST_WIRE', 'Mã yêu cầu HAKR1 không hợp lệ.');
  const canonical = unb64(wire.slice(7)).toString('utf8');
  const request = parseCanonical(canonical);
  requireRequest(request);
  return { request, canonical };
}

// ---------- Bên cấp (issuer) ----------
/** `ledger` = Set mã yêu cầu đã cấp. Người vận hành đã đối chiếu mục đích/tài khoản/MST hiển thị trước khi gọi. */
export function issueGrant({ privateKey, now, ledger, approvedProducts }, requestWire) {
  const { request, canonical } = readRequestWire(requestWire);
  if (!approvedProducts.includes(request.product)) fail('PRODUCT_NOT_APPROVED', 'Ứng dụng chưa nằm trong danh mục được cấp phép.');
  if (request.createdAt > now + SKEW_S) fail('REQUEST_FUTURE', 'Yêu cầu tạo từ tương lai.');
  if (now - request.createdAt > MAX_LIFETIME_S) fail('REQUEST_STALE', 'Yêu cầu đã quá 15 phút.');
  if (ledger.has(request.request)) fail('REQUEST_ALREADY_ISSUED', 'Mã yêu cầu này đã được cấp.');
  const payload = {
    v: 1, type: 'recovery-grant', kid: keyId(privateKey), requestHash: sha256b64(canonical),
    product: request.product, purpose: request.purpose, machine: request.machine, install: request.install,
    request: request.request, scope: request.scope, issuedAt: now, expiresAt: now + MAX_LIFETIME_S,
  };
  const text = canonicalize(payload);
  const signature = sign(null, Buffer.from(DOMAIN + text, 'utf8'), privateKey);
  ledger.add(request.request);
  return 'HAKR1.' + b64(Buffer.from(text, 'utf8')) + '.' + b64(signature);
}

// ---------- Bên kiểm tra (ứng dụng) ----------
/** env = { product, machine, install, mst, database, accountExists(user), sidHash }, expected = { purpose } do bên gọi quyết định. */
export function verifyGrant({ publicKey, now, store, env, expected }, grantWire) {
  const parts = typeof grantWire === 'string' ? grantWire.split('.') : [];
  if (parts.length !== 3 || parts[0] !== 'HAKR1' || grantWire.length > 4096) fail('GRANT_WIRE', 'Mã phản hồi HAKR1 không hợp lệ.');
  const text = unb64(parts[1]).toString('utf8');
  const signature = unb64(parts[2], 64);
  if (!verify(null, Buffer.from(DOMAIN + text, 'utf8'), publicKey, signature)) fail('SIGNATURE', 'Chữ ký không hợp lệ.');
  const grant = parseCanonical(text);
  const keys = ['expiresAt', 'install', 'issuedAt', 'kid', 'machine', 'product', 'purpose', 'request', 'requestHash', 'scope', 'type', 'v'];
  if (Object.keys(grant).sort().join() !== keys.join() || grant.v !== 1 || grant.type !== 'recovery-grant') fail('GRANT_FIELDS', 'Phản hồi có trường thừa hoặc thiếu.');
  if (grant.kid !== keyId(publicKey)) fail('KEY_ID', 'Khóa cấp không khớp.');
  if (grant.purpose !== expected.purpose) fail('PURPOSE_MISMATCH', 'Phản hồi không đúng mục đích.');
  // So với yêu cầu ĐANG CHỜ do chính ứng dụng lưu (không tin dữ liệu tự khai trong phản hồi).
  const pending = store.pending.get(grant.request);
  if (!pending) fail('NO_PENDING', 'Không có yêu cầu đang chờ cho phản hồi này (đã dùng hoặc không phải của máy này).');
  if (pending.state !== 'PENDING') fail('REQUEST_CONSUMED', 'Yêu cầu đã được sử dụng.');
  if (sha256b64(pending.canonical) !== grant.requestHash) fail('REQUEST_HASH', 'Phản hồi thuộc yêu cầu khác.');
  const request = JSON.parse(pending.canonical);
  for (const field of ['product', 'purpose', 'machine', 'install', 'request']) if (grant[field] !== request[field]) fail('FIELD_MISMATCH', 'Trường ' + field + ' không khớp yêu cầu.');
  if (canonicalize(grant.scope) !== canonicalize(request.scope)) fail('SCOPE_MISMATCH', 'Phạm vi không khớp yêu cầu.');
  // So với môi trường hiện tại.
  if (grant.product !== env.product) fail('PRODUCT_MISMATCH', 'Sai sản phẩm.');
  if (grant.machine !== env.machine) fail('MACHINE_MISMATCH', 'Sai thiết bị.');
  if (grant.install !== env.install) fail('INSTALL_MISMATCH', 'Sai bản cài.');
  if (grant.scope.mst !== env.mst) fail('MST_MISMATCH', 'Sai MST.');
  if (grant.scope.database !== env.database) fail('DATABASE_MISMATCH', 'Sai cơ sở dữ liệu.');
  if (!env.accountExists(grant.scope.account)) fail('ACCOUNT_MISSING', 'Tài khoản đích không còn là quản trị viên hoạt động.');
  if (grant.purpose === 'install_admin' && grant.scope.sidHash !== env.sidHash) fail('SID_MISMATCH', 'Không phải tài khoản Windows đã yêu cầu.');
  // Thời hạn do ISSUER ký; đồng hồ máy cho lệch SKEW.
  if (grant.expiresAt - grant.issuedAt > MAX_LIFETIME_S || grant.expiresAt <= grant.issuedAt) fail('LIFETIME', 'Thời hạn phản hồi quá dài hoặc không hợp lệ.');
  if (grant.issuedAt < request.createdAt || grant.issuedAt - request.createdAt > MAX_LIFETIME_S) fail('ISSUED_BEFORE_REQUEST', 'Thời điểm cấp không hợp lệ so với yêu cầu.');
  if (grant.issuedAt > now + SKEW_S) fail('GRANT_FUTURE', 'Phản hồi chưa có hiệu lực.');
  if (now > grant.expiresAt + SKEW_S) fail('GRANT_EXPIRED', 'Phản hồi đã hết hạn.');
  return grant;
}

// ---------- Đổi mật khẩu + tiêu thụ yêu cầu bằng journal (nhất quán khi crash) ----------
export function newStore(accounts, license) {
  return { accounts, license, pending: new Map(), consumed: new Set(), journal: null, audit: [] };
}
/** `crashAt` ∈ 'after-journal' | 'after-committing' | 'after-account' | 'after-consume' để mô phỏng mất điện. */
export function applyRecovery(store, grant, newPasswordHash, crashAt = '') {
  const target = grant.scope.account;
  const crash = (point) => { if (crashAt === point) throw new Error('CRASH:' + point); };
  if (store.journal) fail('JOURNAL_BUSY', 'Còn giao dịch khôi phục dở dang; cần recover trước.');
  store.journal = { request: grant.request, target, newHash: newPasswordHash, oldHashDigest: sha256b64(store.accounts[target].hash), state: 'PREPARED' };
  crash('after-journal');
  store.journal.state = 'COMMITTING';
  crash('after-committing');
  store.accounts[target].hash = newPasswordHash;           // chỉ đổi đúng tài khoản đích
  crash('after-account');
  finish(store);
  crash('after-consume');
  store.journal = null;
}
function finish(store) {
  const { request, target } = store.journal;
  if (!store.audit.some((line) => line.request === request)) store.audit.push({ event: 'RECOVERY_APPLIED', request, target });
  const pending = store.pending.get(request);
  if (pending) pending.state = 'CONSUMED';
  store.consumed.add(request);
}
/** Gọi khi khởi động: PREPARED → bỏ (chưa đổi gì, yêu cầu vẫn dùng được); COMMITTING → hoàn tất (đặt mật khẩu mới nếu chưa, tiêu thụ yêu cầu). */
export function recover(store) {
  const journal = store.journal;
  if (!journal) return 'none';
  if (journal.state === 'PREPARED') { store.journal = null; return 'rolled_back'; }
  if (journal.state === 'COMMITTING') {
    if (store.accounts[journal.target].hash !== journal.newHash) store.accounts[journal.target].hash = journal.newHash;
    finish(store);
    store.journal = null;
    return 'rolled_forward';
  }
  return fail('JOURNAL_STATE', 'Trạng thái journal không hợp lệ.');
}
