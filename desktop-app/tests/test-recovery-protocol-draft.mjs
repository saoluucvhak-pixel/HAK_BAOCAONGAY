// Kiểm thử PROTOTYPE đặc tả nháp HAKR1 bằng khóa thử sinh tại chỗ (không dùng khóa HAK thật). Không động tới giao thức cấp phép V4 hay mã production.
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import {
  DOMAIN, MAX_LIFETIME_S, SKEW_S, RecoveryError, applyRecovery, canonicalize, createRequest, issueGrant, keyId, newStore, parseCanonical, recover, verifyGrant,
} from '../../docs/recovery-protocol-draft/hakr1-prototype.mjs';
import { buildVectors } from '../../docs/recovery-protocol-draft/make-vectors.mjs';
import { readFileSync } from 'node:fs';

const b64 = (bytes) => Buffer.from(bytes).toString('base64url');
const issuerKeys = generateKeyPairSync('ed25519');
const otherKeys = generateKeyPairSync('ed25519');
const PRODUCT = 'com.hakgroup.baocaongay';
const MACHINE = b64(randomBytes(16)), INSTALL = b64(randomBytes(16));
const SID_HASH = b64(createHash('sha256').update('S-1-5-21-test-1001').digest());
const MST = '0401000001', DATABASE = '11111111-2222-4333-8444-555555555555';
const NOW = 1_800_000_000;
const code = (fn) => { try { fn(); } catch (error) { return error instanceof RecoveryError ? error.code : 'OTHER:' + error.message; } return 'NO_ERROR'; };

function fresh() {
  const store = newStore(
    { hak: { hash: 'scrypt:old-hak' }, nhanvien: { hash: 'scrypt:old-nv' }, quanly2: { hash: 'scrypt:old-ql2' } },
    { sha256: 'LICENSE-HASH-KHONG-DOI' });
  const env = { product: PRODUCT, machine: MACHINE, install: INSTALL, mst: MST, database: DATABASE, sidHash: SID_HASH, accountExists: (user) => user === 'hak' || user === 'quanly2' };
  return { store, env, ledger: new Set() };
}
const scopeOf = (purpose, account = 'hak') => (purpose === 'install_admin' ? { account, database: DATABASE, mst: MST, sidHash: SID_HASH } : { account, database: DATABASE, mst: MST });
function request(ctx, purpose, overrides = {}, now = NOW) {
  return createRequest({ product: PRODUCT, purpose, machine: MACHINE, install: INSTALL, scope: scopeOf(purpose, overrides.account), now, store: ctx.store });
}
const issue = (ctx, wire, now = NOW, extra = {}) => issueGrant({ privateKey: issuerKeys.privateKey, now, ledger: ctx.ledger, approvedProducts: [PRODUCT], ...extra }, wire);
const verifyOf = (ctx, wire, purpose, now = NOW, key = issuerKeys.publicKey, env = ctx.env) =>
  verifyGrant({ publicKey: key, now, store: ctx.store, env, expected: { purpose } }, wire);

// ---- 1) Mã hóa chuẩn tắc ----
assert.equal(canonicalize({ b: 1, a: 'x' }), '{"a":"x","b":1}');
assert.equal(code(() => canonicalize({ a: 1.5 })), 'CANON_NUMBER');
assert.equal(code(() => canonicalize({ a: null })), 'CANON_NULL');
assert.equal(code(() => canonicalize({ a: 'é' })), 'CANON_UNICODE', 'chuỗi không NFC bị từ chối');
assert.equal(canonicalize({ a: 'é' }), '{"a":"é"}');
assert.equal(code(() => parseCanonical('{"b":1,"a":2}')), 'NOT_CANONICAL', 'sai thứ tự khóa');
assert.equal(code(() => parseCanonical('{"a":1,"a":2}')), 'NOT_CANONICAL', 'khóa trùng');
assert.equal(code(() => parseCanonical('{ "a":1 }')), 'NOT_CANONICAL', 'có khoảng trắng');
assert.equal(code(() => parseCanonical('{"a":1.0}')), 'NOT_CANONICAL', 'số thực');
assert.deepEqual(parseCanonical('{"a":1,"b":"x"}'), { a: 1, b: 'x' });

// ---- 2) Đường thành công cho cả hai phạm vi ----
for (const purpose of ['company_admin', 'install_admin']) {
  const ctx = fresh();
  const req = request(ctx, purpose);
  const wire = issue(ctx, req.wire);
  assert(wire.startsWith('HAKR1.'));
  const grant = verifyOf(ctx, wire, purpose);
  assert.equal(grant.purpose, purpose);
  assert.equal(grant.scope.account, 'hak');
  assert.equal(grant.expiresAt - grant.issuedAt, MAX_LIFETIME_S);
  assert.equal(grant.requestHash, req.requestHash);
  applyRecovery(ctx.store, grant, 'scrypt:new-hak');
  assert.equal(ctx.store.accounts.hak.hash, 'scrypt:new-hak');
  // Chỉ tài khoản đích đổi; tài khoản khác và giấy phép giữ nguyên.
  assert.equal(ctx.store.accounts.nhanvien.hash, 'scrypt:old-nv');
  assert.equal(ctx.store.accounts.quanly2.hash, 'scrypt:old-ql2');
  assert.equal(ctx.store.license.sha256, 'LICENSE-HASH-KHONG-DOI');
  assert.equal(ctx.store.journal, null);
  assert.equal(ctx.store.pending.get(grant.request).state, 'CONSUMED');
  // Phát lại sau khi đã tiêu thụ: từ chối.
  assert.equal(code(() => verifyOf(ctx, wire, purpose)), 'REQUEST_CONSUMED', 'phát lại sau tiêu thụ (' + purpose + ')');
}

// ---- 3) Mục đích không dùng chéo ----
{
  const ctx = fresh();
  const wire = issue(ctx, request(ctx, 'company_admin').wire);
  assert.equal(code(() => verifyOf(ctx, wire, 'install_admin')), 'PURPOSE_MISMATCH');
  const ctx2 = fresh();
  const wire2 = issue(ctx2, request(ctx2, 'install_admin').wire);
  assert.equal(code(() => verifyOf(ctx2, wire2, 'company_admin')), 'PURPOSE_MISMATCH');
}

// ---- 4) Bị sửa / sai khóa / sai miền chữ ký ----
{
  const ctx = fresh();
  const wire = issue(ctx, request(ctx, 'company_admin').wire);
  const [head, body, signature] = wire.split('.');
  const tampered = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  tampered.scope.account = 'quanly2';
  const text = canonicalize(tampered);
  assert.equal(code(() => verifyOf(ctx, [head, b64(Buffer.from(text)), signature].join('.'), 'company_admin')), 'SIGNATURE', 'đổi tài khoản đích → chữ ký sai');
  assert.equal(code(() => verifyOf(ctx, wire, 'company_admin', NOW, otherKeys.publicKey)), 'SIGNATURE', 'sai khóa công khai');
  // Chữ ký đúng khóa nhưng sai miền (ví dụ miền của HAKA4) → không được chấp nhận.
  const payload = Buffer.from(body, 'base64url').toString('utf8');
  const wrongDomain = b64(sign(null, Buffer.from('hak-unlock-v4\n' + payload, 'utf8'), issuerKeys.privateKey));
  assert.equal(code(() => verifyOf(ctx, [head, body, wrongDomain].join('.'), 'company_admin')), 'SIGNATURE', 'miền chữ ký khác');
  assert.notEqual(DOMAIN, 'hak-unlock-v4\n');
  // Payload ký đúng khóa/miền nhưng không ở dạng chuẩn tắc (khoảng trắng) → từ chối.
  const spaced = JSON.stringify(JSON.parse(payload), null, 1);
  const spacedWire = [head, b64(Buffer.from(spaced)), b64(sign(null, Buffer.from(DOMAIN + spaced, 'utf8'), issuerKeys.privateKey))].join('.');
  assert.equal(code(() => verifyOf(ctx, spacedWire, 'company_admin')), 'NOT_CANONICAL');
  assert.equal(keyId(issuerKeys.publicKey), JSON.parse(payload).kid);
  assert.notEqual(keyId(issuerKeys.publicKey), keyId(otherKeys.publicKey));
}

// ---- 5) Ràng buộc với thiết bị, bản cài, sản phẩm, MST, cơ sở dữ liệu, tài khoản, SID ----
{
  const cases = [
    ['MACHINE_MISMATCH', { machine: b64(randomBytes(16)) }],
    ['INSTALL_MISMATCH', { install: b64(randomBytes(16)) }],
    ['PRODUCT_MISMATCH', { product: 'com.hakgroup.xuathang' }],
    ['MST_MISMATCH', { mst: '0401000002' }],
    ['DATABASE_MISMATCH', { database: '99999999-2222-4333-8444-555555555555' }],
    ['ACCOUNT_MISSING', { accountExists: () => false }],
  ];
  for (const [expected, change] of cases) {
    const ctx = fresh();
    const wire = issue(ctx, request(ctx, 'company_admin').wire);
    assert.equal(code(() => verifyOf(ctx, wire, 'company_admin', NOW, issuerKeys.publicKey, { ...ctx.env, ...change })), expected);
  }
  const ctx = fresh();
  const wire = issue(ctx, request(ctx, 'install_admin').wire);
  assert.equal(code(() => verifyOf(ctx, wire, 'install_admin', NOW, issuerKeys.publicKey, { ...ctx.env, sidHash: b64(randomBytes(32)) })), 'SID_MISMATCH', 'tài khoản Windows khác');
}

// ---- 6) Phản hồi của máy khác (không có yêu cầu chờ) và phản hồi cho yêu cầu khác ----
{
  const a = fresh(), b = fresh();
  const wire = issue(a, request(a, 'company_admin').wire);
  assert.equal(code(() => verifyOf(b, wire, 'company_admin')), 'NO_PENDING', 'máy khác không có yêu cầu chờ');
  const first = request(b, 'company_admin');
  const second = request(b, 'company_admin');
  const wireSecond = issue(b, second.wire);
  // Giả mạo: đổi yêu cầu chờ của mã thứ hai thành nội dung khác → hash không khớp.
  b.store.pending.get(JSON.parse(Buffer.from(second.wire.slice(7), 'base64url')).request).canonical = first.wire && JSON.stringify(first.request);
  assert.equal(code(() => verifyOf(b, wireSecond, 'company_admin')), 'REQUEST_HASH');
}

// ---- 7) Thời hạn ----
{
  const ctx = fresh();
  const wire = issue(ctx, request(ctx, 'company_admin').wire);
  assert.doesNotThrow(() => verifyOf(ctx, wire, 'company_admin', NOW + MAX_LIFETIME_S + SKEW_S), 'còn trong dung sai');
  assert.equal(code(() => verifyOf(ctx, wire, 'company_admin', NOW + MAX_LIFETIME_S + SKEW_S + 1)), 'GRANT_EXPIRED');
  assert.equal(code(() => verifyOf(ctx, wire, 'company_admin', NOW - SKEW_S - 1)), 'GRANT_FUTURE');
  const stale = request(ctx, 'company_admin', {}, NOW - MAX_LIFETIME_S - 1);
  assert.equal(code(() => issue(ctx, stale.wire)), 'REQUEST_STALE', 'issuer từ chối yêu cầu quá 15 phút');
  const future = request(ctx, 'company_admin', {}, NOW + SKEW_S + 1);
  assert.equal(code(() => issue(ctx, future.wire)), 'REQUEST_FUTURE');
  // Issuer không bao giờ ký thời hạn dài hơn 15 phút: tự dựng phản hồi dài hạn bằng khóa thử vẫn bị verifier từ chối.
  const req = request(ctx, 'company_admin');
  const base = JSON.parse(Buffer.from(issue(ctx, req.wire).split('.')[1], 'base64url').toString('utf8'));
  base.expiresAt = base.issuedAt + MAX_LIFETIME_S + 1;
  const text = canonicalize(base);
  const longWire = ['HAKR1', b64(Buffer.from(text)), b64(sign(null, Buffer.from(DOMAIN + text, 'utf8'), issuerKeys.privateKey))].join('.');
  assert.equal(code(() => verifyOf(ctx, longWire, 'company_admin')), 'LIFETIME');
}

// ---- 8) Issuer: danh mục, trường sai, phát lại mã yêu cầu ----
{
  const ctx = fresh();
  const req = request(ctx, 'company_admin');
  assert.equal(code(() => issueGrant({ privateKey: issuerKeys.privateKey, now: NOW, ledger: ctx.ledger, approvedProducts: ['com.hakgroup.khac'] }, req.wire)), 'PRODUCT_NOT_APPROVED');
  issue(ctx, req.wire);
  assert.equal(code(() => issue(ctx, req.wire)), 'REQUEST_ALREADY_ISSUED', 'mỗi mã yêu cầu chỉ cấp một lần');
  assert.equal(code(() => issue(ctx, 'HAKR1Q.' + b64(Buffer.from('{ "a":1 }')))), 'NOT_CANONICAL');
  assert.equal(code(() => issue(ctx, 'HAKR1Q.' + b64(Buffer.from('{"a":1}')))), 'REQUEST_FIELDS', 'đúng chuẩn tắc nhưng thiếu trường');
  const extra = { ...req.request, extra: 'x' };
  assert.equal(code(() => issue(ctx, 'HAKR1Q.' + b64(Buffer.from(canonicalize(extra))))), 'REQUEST_FIELDS', 'trường thừa');
  const bad = { ...req.request, purpose: 'root' };
  assert.equal(code(() => issue(ctx, 'HAKR1Q.' + b64(Buffer.from(canonicalize(bad))))), 'PURPOSE');
  assert.equal(code(() => createRequest({ product: PRODUCT, purpose: 'company_admin', machine: MACHINE, install: INSTALL, scope: { ...scopeOf('company_admin'), mst: '123' }, now: NOW, store: ctx.store })), 'SCOPE_MST');
  assert.equal(code(() => createRequest({ product: PRODUCT, purpose: 'company_admin', machine: MACHINE, install: INSTALL, scope: { ...scopeOf('company_admin'), sidHash: SID_HASH }, now: NOW, store: ctx.store })), 'SCOPE', 'company_admin không mang sidHash');
}

// ---- 9) Journal: mất điện ở mọi điểm vẫn nhất quán ----
function consistent(ctx, grant, expectChanged) {
  const changed = ctx.store.accounts.hak.hash === 'scrypt:new-hak';
  const consumed = ctx.store.pending.get(grant.request).state === 'CONSUMED';
  assert.equal(changed, consumed, 'mật khẩu đã đổi ⇔ yêu cầu đã tiêu thụ');
  assert.equal(changed, expectChanged);
  assert.equal(ctx.store.consumed.has(grant.request), consumed);
  assert.equal(ctx.store.accounts.nhanvien.hash, 'scrypt:old-nv');
  assert.equal(ctx.store.accounts.quanly2.hash, 'scrypt:old-ql2');
  assert.equal(ctx.store.license.sha256, 'LICENSE-HASH-KHONG-DOI');
  assert.equal(ctx.store.journal, null);
}
for (const [point, outcome, changed] of [['after-journal', 'rolled_back', false], ['after-committing', 'rolled_forward', true], ['after-account', 'rolled_forward', true], ['after-consume', 'rolled_forward', true]]) {
  const ctx = fresh();
  const wire = issue(ctx, request(ctx, 'company_admin').wire);
  const grant = verifyOf(ctx, wire, 'company_admin');
  assert.throws(() => applyRecovery(ctx.store, grant, 'scrypt:new-hak', point), new RegExp('CRASH:' + point));
  assert(ctx.store.journal, 'journal còn lại sau crash tại ' + point);
  assert.equal(recover(ctx.store), outcome, point);
  consistent(ctx, grant, changed);
  assert.equal(recover(ctx.store), 'none', 'recover lặp lại không đổi gì');
  if (!changed) assert.doesNotThrow(() => verifyOf(ctx, wire, 'company_admin'), 'chưa đổi gì thì phản hồi vẫn dùng được (trong hạn)');
  else assert.equal(code(() => verifyOf(ctx, wire, 'company_admin')), 'REQUEST_CONSUMED', 'đã đổi thì không phát lại được');
}
{
  // Không bắt đầu giao dịch mới khi còn journal dở.
  const ctx = fresh();
  const grant = verifyOf(ctx, issue(ctx, request(ctx, 'company_admin').wire), 'company_admin');
  assert.throws(() => applyRecovery(ctx.store, grant, 'scrypt:new-hak', 'after-account'), /CRASH/);
  assert.equal(code(() => applyRecovery(ctx.store, grant, 'scrypt:khac')), 'JOURNAL_BUSY');
}
// ---- Vector kiểm chéo Node↔C#: tệp vectors.json phải đúng bằng kết quả sinh lại (bộ kiểm tra C# đọc tệp này trong CI Windows) ----
assert.deepEqual(JSON.parse(readFileSync(new URL('../../docs/recovery-protocol-draft/vectors.json', import.meta.url), 'utf8')), JSON.parse(JSON.stringify(buildVectors())),
  'vectors.json lệch: chạy node docs/recovery-protocol-draft/make-vectors.mjs');
console.log('PASS: prototype HAKR1 — chuẩn tắc, hai phạm vi, ràng buộc mật mã/thiết bị/bản cài/MST/tài khoản/SID, hạn 15 phút, một lần, journal chịu crash.');
