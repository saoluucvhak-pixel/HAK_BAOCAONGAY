// Kiểm thử PROTOTYPE THAM CHIẾU Recovery V1.0 (HAKR1 yêu cầu / HAKRA1 phản hồi, purpose RESET_ADMIN_PASSWORD) bằng khóa thử sinh tại chỗ.
// Không dùng khóa HAK thật; không động tới HAK4/HAKA4/.haksetup v4 hay mã production.
import assert from 'node:assert/strict';
import { generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import {
  CAPABILITIES, DOMAIN, GRANT_TTL_S, PURPOSE, REQUEST_TTL_S, RESPONSE_TTL_S, SKEW_S, RecoveryError, applyRecovery, canonicalize, createRequest, issueGrant, keyId,
  newStore, parseCanonical, recover, verifyGrant,
} from '../../docs/recovery-protocol-draft/hakr1-prototype.mjs';
import { buildVectors } from '../../docs/recovery-protocol-draft/make-vectors.mjs';

const b64 = (bytes) => Buffer.from(bytes).toString('base64url');
const issuerKeys = generateKeyPairSync('ed25519');
const otherKeys = generateKeyPairSync('ed25519');
const PRODUCT = 'com.hakgroup.baocaongay';
const MACHINE = b64(randomBytes(16)), INSTALL = b64(randomBytes(16));
const MST = '0401000001', DATABASE = '11111111-2222-4333-8444-555555555555', COMPANY = 'co-11111111-2222-4333-8444-666666666666';
const ADMIN = 'a1b2c3d4e5f60718293a4b5c6d7e8f90', ADMIN2 = 'b1b2c3d4e5f60718293a4b5c6d7e8f91';
const NOW = 1_800_000_000;
const code = (fn) => { try { fn(); } catch (error) { return error instanceof RecoveryError ? error.code : 'OTHER:' + error.message; } return 'NO_ERROR'; };
const VERIFIED = { verified: true, reason: 'Người yêu cầu đã xác minh qua điện thoại', channel: 'phone' };

function fresh() {
  const store = newStore(
    { [ADMIN]: { hash: 'scrypt:old-hak', failedCount: 3 }, nhanvien: { hash: 'scrypt:old-nv' }, [ADMIN2]: { hash: 'scrypt:old-ql2' } },
    { sha256: 'LICENSE-HASH-KHONG-DOI' });
  const env = { product: PRODUCT, machine: MACHINE, installationId: INSTALL, companyId: COMPANY, mst: MST, database: DATABASE, accountActive: (id) => id === ADMIN || id === ADMIN2 };
  return { store, env, ledger: new Map() };
}
const scopeOf = (accountId = ADMIN) => ({ kind: 'COMPANY_ADMIN', accountId, companyId: COMPANY, databaseId: DATABASE, mst: MST });
function request(ctx, accountId, now = NOW) {
  return createRequest({ product: PRODUCT, machine: MACHINE, installationId: INSTALL, scope: scopeOf(accountId), now, store: ctx.store });
}
const issue = (ctx, wire, now = NOW, extra = {}) => issueGrant({ privateKey: issuerKeys.privateKey, now, ledger: ctx.ledger, approvedProducts: [PRODUCT], requester: VERIFIED, ...extra }, wire);
const verifyOf = (ctx, wire, now = NOW, key = issuerKeys.publicKey, env = ctx.env) =>
  verifyGrant({ publicKey: key, now, store: ctx.store, env, expected: { kinds: CAPABILITIES[PRODUCT] } }, wire);

// ---- 1) Hằng số theo chỉ đạo ----
assert.equal(PURPOSE, 'RESET_ADMIN_PASSWORD');
assert.deepEqual([REQUEST_TTL_S, RESPONSE_TTL_S, GRANT_TTL_S, SKEW_S], [86400, 900, 300, 60]);
assert.deepEqual(CAPABILITIES[PRODUCT], ['COMPANY_ADMIN'], 'Báo cáo ngày: không có INSTALL_ADMIN (Windows Authentication)');

// ---- 2) Mã hóa chuẩn tắc ----
assert.equal(canonicalize({ b: 1, a: 'x' }), '{"a":"x","b":1}');
assert.equal(code(() => canonicalize({ a: 1.5 })), 'CANON_NUMBER');
assert.equal(code(() => canonicalize({ a: null })), 'CANON_NULL');
assert.equal(code(() => canonicalize({ a: 'e\u0301' })), 'CANON_UNICODE', 'chuỗi không NFC bị từ chối');
assert.equal(code(() => parseCanonical('{"b":1,"a":2}')), 'NOT_CANONICAL');
assert.equal(code(() => parseCanonical('{"a":1,"a":2}')), 'NOT_CANONICAL');
assert.equal(code(() => parseCanonical('{ "a":1 }')), 'NOT_CANONICAL');
assert.equal(code(() => parseCanonical('{"a":1.0}')), 'NOT_CANONICAL');

// ---- 3) Đường thành công COMPANY_ADMIN ----
{
  const ctx = fresh();
  const req = request(ctx);
  assert(req.wire.startsWith('HAKR1.'));
  assert.equal(req.request.expiresAt - req.request.createdAt, 86400);
  const wire = issue(ctx, req.wire);
  assert(wire.startsWith('HAKRA1.'));
  assert.equal(ctx.ledger.get(req.request.requestId).reason, VERIFIED.reason, 'sổ phát hành ghi lý do');
  const verified = verifyOf(ctx, wire);
  assert.equal(verified.grant.expiresAt - verified.grant.issuedAt, 900);
  assert.equal(verified.grantExpiresAt, NOW + 300, 'quyền đặt lại tối đa 5 phút');
  assert.equal(verified.grant.requestHash, req.requestHash);
  applyRecovery(ctx.store, verified, 'scrypt:new-hak', NOW + 10);
  assert.equal(ctx.store.accounts[ADMIN].hash, 'scrypt:new-hak');
  assert.equal(ctx.store.accounts[ADMIN].failedCount, 0, 'xóa khóa tạm của đúng tài khoản');
  assert.equal(ctx.store.accounts.nhanvien.hash, 'scrypt:old-nv');
  assert.equal(ctx.store.accounts[ADMIN2].hash, 'scrypt:old-ql2');
  assert.equal(ctx.store.license.sha256, 'LICENSE-HASH-KHONG-DOI');
  assert.equal(ctx.store.journal, null);
  assert.equal(ctx.store.pending.get(req.request.requestId).state, 'CONSUMED');
  assert.deepEqual(ctx.store.audit.map((a) => a.event), ['RECOVERY_RESET_AUTHORIZED', 'RECOVERY_RESET_COMMITTED']);
  assert.equal(code(() => verifyOf(ctx, wire)), 'REQUEST_CONSUMED', 'phản hồi chỉ dùng một lần');
}

// ---- 4) Capability và xác minh người yêu cầu ở issuer ----
{
  const ctx = fresh();
  const install = createRequest({ product: PRODUCT, machine: MACHINE, installationId: INSTALL, scope: { kind: 'INSTALL_ADMIN', accountId: ADMIN }, now: NOW, store: ctx.store });
  assert.equal(code(() => issue(ctx, install.wire)), 'CAPABILITY', 'issuer: Báo cáo ngày không hỗ trợ INSTALL_ADMIN');
  const req = request(ctx);
  assert.equal(code(() => issue(ctx, req.wire, NOW, { requester: undefined })), 'REQUESTER_NOT_VERIFIED');
  assert.equal(code(() => issue(ctx, req.wire, NOW, { requester: { verified: true, reason: '  ' } })), 'REQUESTER_NOT_VERIFIED', 'lý do bắt buộc');
  assert.equal(code(() => issue(ctx, req.wire, NOW, { requester: { verified: false, reason: 'x' } })), 'REQUESTER_NOT_VERIFIED');
  assert.equal(ctx.ledger.size, 0, 'không phát hành thì không ghi sổ');
  // Verifier tự kiểm capability: phản hồi INSTALL_ADMIN hợp lệ về chữ ký vẫn bị từ chối.
  const capabilities = { [PRODUCT]: ['COMPANY_ADMIN', 'INSTALL_ADMIN'] };
  const wire = issue(ctx, install.wire, NOW, { capabilities });
  assert.equal(code(() => verifyOf(ctx, wire)), 'CAPABILITY');
  assert.equal(code(() => issue(ctx, req.wire, NOW, { approvedProducts: ['com.hakgroup.khac'] })), 'PRODUCT_NOT_APPROVED');
  issue(ctx, req.wire);
  assert.equal(code(() => issue(ctx, req.wire)), 'REQUEST_ALREADY_ISSUED');
}

// ---- 5) Một yêu cầu hiệu lực cho mỗi tài khoản + phạm vi; yêu cầu mới vô hiệu hóa cũ ----
{
  const ctx = fresh();
  const first = request(ctx), second = request(ctx);
  const oldWire = issue(ctx, first.wire);
  assert.equal(code(() => verifyOf(ctx, oldWire)), 'REQUEST_SUPERSEDED');
  const other = request(ctx, ADMIN2);   // tài khoản khác không làm mất yêu cầu của tài khoản kia
  assert.doesNotThrow(() => verifyOf(ctx, issue(ctx, second.wire)));
  assert.doesNotThrow(() => verifyOf(ctx, issue(ctx, other.wire)));
}

// ---- 6) Bị sửa / sai khóa / sai miền / không chuẩn tắc ----
{
  const ctx = fresh();
  const wire = issue(ctx, request(ctx).wire);
  const [head, body, signature] = wire.split('.');
  const tampered = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  tampered.scope.accountId = ADMIN2;
  assert.equal(code(() => verifyOf(ctx, [head, b64(Buffer.from(canonicalize(tampered))), signature].join('.'))), 'SIGNATURE');
  assert.equal(code(() => verifyOf(ctx, wire, NOW, otherKeys.publicKey)), 'SIGNATURE');
  const payload = Buffer.from(body, 'base64url').toString('utf8');
  const wrongDomain = b64(sign(null, Buffer.from('hak-unlock-v4\n' + payload, 'utf8'), issuerKeys.privateKey));
  assert.equal(code(() => verifyOf(ctx, [head, body, wrongDomain].join('.'))), 'SIGNATURE', 'miền chữ ký của HAKA4 không được chấp nhận');
  assert.notEqual(DOMAIN, 'hak-unlock-v4\n');
  const spaced = JSON.stringify(JSON.parse(payload), null, 1);
  assert.equal(code(() => verifyOf(ctx, [head, b64(Buffer.from(spaced)), b64(sign(null, Buffer.from(DOMAIN + spaced, 'utf8'), issuerKeys.privateKey))].join('.'))), 'NOT_CANONICAL');
  assert.equal(code(() => verifyOf(ctx, wire.replace('HAKRA1.', 'HAKR1.'))), 'GRANT_WIRE', 'tiền tố khác');
  assert.equal(keyId(issuerKeys.publicKey), JSON.parse(payload).kid);
}

// ---- 7) Ràng buộc thiết bị, bản cài, sản phẩm, công ty, MST, cơ sở dữ liệu, tài khoản ----
for (const [expected, change] of [
  ['MACHINE_MISMATCH', { machine: b64(randomBytes(16)) }], ['INSTALL_MISMATCH', { installationId: b64(randomBytes(16)) }],
  ['PRODUCT_MISMATCH', { product: 'com.hakgroup.xuathang' }], ['COMPANY_MISMATCH', { companyId: 'co-khac' }], ['MST_MISMATCH', { mst: '0401000002' }],
  ['DATABASE_MISMATCH', { database: '99999999-2222-4333-8444-555555555555' }], ['ACCOUNT_MISSING', { accountActive: () => false }],
]) {
  const ctx = fresh();
  const wire = issue(ctx, request(ctx).wire);
  assert.equal(code(() => verifyOf(ctx, wire, NOW, issuerKeys.publicKey, { ...ctx.env, ...change })), expected);
}
{
  const a = fresh(), b = fresh();
  assert.equal(code(() => verifyOf(b, issue(a, request(a).wire))), 'NO_PENDING', 'máy khác không có yêu cầu chờ');
}

// ---- 8) Thời hạn: request 24 giờ, response 15 phút, grant 5 phút, lệch đồng hồ 60 giây ----
{
  const ctx = fresh();
  const req = request(ctx);
  const wire = issue(ctx, req.wire);
  assert.doesNotThrow(() => verifyOf(ctx, wire, NOW + RESPONSE_TTL_S + SKEW_S));
  assert.equal(code(() => verifyOf(ctx, wire, NOW + RESPONSE_TTL_S + SKEW_S + 1)), 'GRANT_EXPIRED');
  assert.equal(code(() => verifyOf(ctx, wire, NOW - SKEW_S - 1)), 'GRANT_FUTURE');
  // Issuer: yêu cầu hết hạn 24 giờ / từ tương lai bị từ chối; yêu cầu cũ nhưng còn trong 24 giờ vẫn cấp được.
  const old = request(ctx, ADMIN2, NOW - 23 * 3600);
  assert.doesNotThrow(() => issue(ctx, old.wire));
  const stale = request(ctx, ADMIN2, NOW - REQUEST_TTL_S - SKEW_S - 1);
  assert.equal(code(() => issue(ctx, stale.wire)), 'REQUEST_EXPIRED');
  assert.equal(code(() => issue(ctx, request(ctx, ADMIN2, NOW + SKEW_S + 1).wire)), 'REQUEST_FUTURE');
  // Grant 5 phút: xác minh xong mà 5 phút sau (cộng dung sai) mới đặt mật khẩu ⇒ hết hạn, credential cũ giữ nguyên.
  const ctx2 = fresh();
  const verified = verifyOf(ctx2, issue(ctx2, request(ctx2).wire));
  assert.equal(code(() => applyRecovery(ctx2.store, verified, 'scrypt:new', NOW + GRANT_TTL_S + SKEW_S + 1)), 'GRANT_EXPIRED');
  assert.equal(ctx2.store.accounts[ADMIN].hash, 'scrypt:old-hak');
  assert.equal(ctx2.store.journal, null);
  assert.equal(ctx2.store.pending.get(verified.grant.requestId).state, 'PENDING', 'hết hạn grant chưa tiêu thụ yêu cầu');
  // Issuer không ký phản hồi dài hơn 15 phút: tự dựng bằng khóa thử vẫn bị verifier từ chối.
  const base = JSON.parse(Buffer.from(issue(ctx, request(ctx, ADMIN).wire).split('.')[1], 'base64url').toString('utf8'));
  base.expiresAt = base.issuedAt + RESPONSE_TTL_S + 1;
  const text = canonicalize(base);
  const longWire = ['HAKRA1', b64(Buffer.from(text)), b64(sign(null, Buffer.from(DOMAIN + text, 'utf8'), issuerKeys.privateKey))].join('.');
  assert.equal(code(() => verifyOf(ctx, longWire)), 'LIFETIME');
}

// ---- 9) Journal: mất điện ở mọi pha ----
function consistent(ctx, grant, expectChanged) {
  const changed = ctx.store.accounts[ADMIN].hash === 'scrypt:new-hak';
  const consumed = ctx.store.pending.get(grant.requestId).state === 'CONSUMED';
  assert.equal(changed, consumed, 'mật khẩu đã đổi ⇔ yêu cầu đã tiêu thụ');
  assert.equal(changed, expectChanged);
  assert.equal(ctx.store.accounts.nhanvien.hash, 'scrypt:old-nv');
  assert.equal(ctx.store.accounts[ADMIN2].hash, 'scrypt:old-ql2');
  assert.equal(ctx.store.license.sha256, 'LICENSE-HASH-KHONG-DOI');
  assert.equal(ctx.store.journal, null);
}
for (const [point, outcome, changed] of [
  ['after-prepared', 'rolled_back', false], ['after-verified', 'rolled_back', false], ['after-staged', 'rolled_back', false],
  ['after-committing', 'rolled_forward', true], ['after-account', 'rolled_forward', true], ['after-committed', 'rolled_forward', true],
]) {
  const ctx = fresh();
  const wire = issue(ctx, request(ctx).wire);
  const verified = verifyOf(ctx, wire);
  assert.throws(() => applyRecovery(ctx.store, verified, 'scrypt:new-hak', NOW, point), new RegExp('CRASH:' + point));
  assert(ctx.store.journal, 'journal còn lại sau crash tại ' + point);
  assert.equal(recover(ctx.store), outcome, point);
  consistent(ctx, verified.grant, changed);
  assert.equal(recover(ctx.store), 'none');
  if (!changed) assert.doesNotThrow(() => verifyOf(ctx, wire), 'chưa đổi gì thì phản hồi vẫn dùng được (trong hạn)');
  else assert.equal(code(() => verifyOf(ctx, wire)), 'REQUEST_CONSUMED');
}
{
  // Hai giao dịch đồng thời: giao dịch thứ hai bị chặn khi còn journal dở.
  const ctx = fresh();
  const verified = verifyOf(ctx, issue(ctx, request(ctx).wire));
  assert.throws(() => applyRecovery(ctx.store, verified, 'scrypt:new-hak', NOW, 'after-account'), /CRASH/);
  assert.equal(code(() => applyRecovery(ctx.store, verified, 'scrypt:khac', NOW)), 'JOURNAL_BUSY');
}
// ---- Vector kiểm chéo Node↔C# ----
assert.deepEqual(JSON.parse(readFileSync(new URL('../../docs/recovery-protocol-draft/vectors.json', import.meta.url), 'utf8')), JSON.parse(JSON.stringify(buildVectors())),
  'vectors.json lệch: chạy node docs/recovery-protocol-draft/make-vectors.mjs');
console.log('PASS: prototype Recovery V1.0 (HAKR1/HAKRA1) — chuẩn tắc, capability, xác minh người yêu cầu, một yêu cầu hiệu lực, TTL 24h/15p/5p/60s, ràng buộc, journal 6 pha.');
