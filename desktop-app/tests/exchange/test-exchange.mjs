// Kiểm thử công cụ trao đổi mã hóa + xác thực hai bên (v2). Toàn bộ dữ liệu là GIẢ (không phải mã HAK thật).
// Chạy: node desktop-app/tests/exchange/test-exchange.mjs
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as X from './exchange.mjs';

const SECRET_REQ = 'FAKE-REQ-SECRET-7f3a91c2d4e58b60';
const SECRET_RESP = 'FAKE-RESP-SECRET-0b1c2d3e4f5a6978';
const here = path.dirname(fileURLToPath(import.meta.url));
let pass = 0, failN = 0;
const cap = { out: '', err: '' };
const ow = process.stdout.write.bind(process.stdout), ew = process.stderr.write.bind(process.stderr);
process.stdout.write = (c) => { cap.out += String(c); return true; };
process.stderr.write = (c) => { cap.err += String(c); return true; };
const log = (s) => ow(s + '\n');
async function t(name, fn) {
  try { await fn(); pass++; log(`  ok   ${name}`); } catch (e) { failN++; log(`  FAIL ${name}: ${e.message}`); }
}
const rejects = (fn, code) => assert.throws(fn, (e) => e instanceof X.ExchangeError && e.code === code, `mong đợi ${code}`);

const dir = X.createSessionDir('hak-exchange-test-');
const ledger = path.join(dir, 'ledger.txt');
const owner = X.generateIdentity(), runner = X.generateIdentity(), attacker = X.generateIdentity();
const ownerFp = X.fingerprint(owner.publicId), runnerFp = X.fingerprint(runner.publicId), attackerFp = X.fingerprint(attacker.publicId);
const B = { productId: 'fake-product', runId: 'run-100', attempt: 1, sessionId: 'sess-A', purpose: 'fake-purpose' };
const NOW = 1_700_000_000;
const mkReq = (over = {}) => X.seal({ kind: 'request', senderPrivateKey: runner.privateKey, recipientPublicId: owner.publicId, expectedRecipientFingerprint: ownerFp, ...B, plaintext: SECRET_REQ, now: NOW, ...over });
const openReq = (packet, over = {}) => X.open({ packet, recipientPrivateKey: owner.privateKey, expectedRecipientFingerprint: ownerFp, expectedSenderFingerprint: runnerFp, expectedKind: 'request', ...B, ledgerPath: ledger, now: NOW + 10, ...over });
const mkResp = (ref, over = {}) => X.seal({ kind: 'response', senderPrivateKey: owner.privateKey, recipientPublicId: runner.publicId, expectedRecipientFingerprint: runnerFp, ...B, ref, plaintext: SECRET_RESP, now: NOW + 20, ...over });
const openResp = (packet, ref, over = {}) => X.open({ packet, recipientPrivateKey: runner.privateKey, expectedRecipientFingerprint: runnerFp, expectedSenderFingerprint: ownerFp, expectedKind: 'response', ...B, ref, ledgerPath: ledger, now: NOW + 30, ...over });
const REF = X.b64u(Buffer.alloc(16, 7));
const flip = (s) => s.slice(0, -2) + (s.at(-2) === 'A' ? 'B' : 'A') + s.at(-1);

// Khóa riêng đã được "dán" vào các CHUỖI này; xác nhận không bị rò ra log.
log('Kiểm thử trao đổi mã hóa v2 (xác thực hai bên)');

// ===== Luồng chính =====
await t('luồng hợp lệ hai chiều (yêu cầu -> phản hồi, đều có chữ ký)', () => {
  const reqPkt = mkReq();
  assert.ok(!reqPkt.includes(SECRET_REQ), 'bản mã không được chứa bản rõ');
  const r = openReq(reqPkt);
  assert.equal(r.plaintext.toString(), SECRET_REQ);
  assert.equal(r.senderFingerprint, runnerFp);
  const resp = mkResp(r.nonce);
  assert.ok(!resp.includes(SECRET_RESP));
  const o = openResp(resp, r.nonce);
  assert.equal(o.plaintext.toString(), SECRET_RESP);
  assert.equal(o.senderFingerprint, ownerFp);
});
await t('fingerprint: SHA-256 hex, ổn định, bao trùm cả khóa mã hóa lẫn khóa ký', () => {
  assert.match(ownerFp, /^[0-9a-f]{64}$/);
  assert.equal(X.fingerprint(owner.publicId), ownerFp);
  assert.notEqual(ownerFp, runnerFp);
  const [pfx, enc, sig] = owner.publicId.split('.');
  const other = X.generateIdentity().publicId.split('.');
  assert.notEqual(X.fingerprint([pfx, enc, other[2]].join('.')), ownerFp, 'đổi khóa ký phải đổi fingerprint');
  assert.notEqual(X.fingerprint([pfx, other[1], sig].join('.')), ownerFp, 'đổi khóa mã hóa phải đổi fingerprint');
});

// ===== Thư viện mật mã chuẩn, HKDF, nonce =====
await t('chỉ dùng thư viện chuẩn: exchange.mjs chỉ import node:crypto/fs/os/path', () => {
  const src = fs.readFileSync(path.join(here, 'exchange.mjs'), 'utf8');
  const imports = [...src.matchAll(/^import .* from '([^']+)'/gm)].map((m) => m[1]).sort();
  assert.deepEqual(imports, ['node:crypto', 'node:fs', 'node:os', 'node:path']);
  assert.ok(!/\bfrom\s+['"][^n.]/.test(src), 'không import gói ngoài');
  assert.ok(!/Math\.random/.test(src), 'không dùng Math.random');
});
await t('HKDF-SHA256 đúng salt/info; KHÔNG dùng ECDH thô làm khóa AES', () => {
  const pkt = JSON.parse(mkReq());
  const priv = crypto.createPrivateKey({ key: Buffer.from(owner.privateKey.split('.')[0], 'base64url'), format: 'der', type: 'pkcs8' });
  const eph = crypto.createPublicKey({ key: Buffer.concat([Buffer.from('302a300506032b656e032100', 'hex'), Buffer.from(pkt.eph, 'base64url')]), format: 'der', type: 'spki' });
  const shared = crypto.diffieHellman({ privateKey: priv, publicKey: eph });
  const aad = X._internals.aadOf(pkt);
  const tryKey = (key) => { try { const d = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(pkt.iv, 'base64url')); d.setAAD(aad); d.setAuthTag(Buffer.from(pkt.tag, 'base64url')); return Buffer.concat([d.update(Buffer.from(pkt.ct, 'base64url')), d.final()]).toString(); } catch { return null; } };
  const info = Buffer.from(`hak-exchange-v2|request|${pkt.rfp}|${runnerFp}`, 'utf8');
  assert.equal(tryKey(Buffer.from(crypto.hkdfSync('sha256', shared, Buffer.from(pkt.nonce, 'base64url'), info, 32))), SECRET_REQ, 'HKDF(salt=nonce, info=kind|rfp|sfp) phải giải được');
  assert.equal(tryKey(shared), null, 'ECDH thô làm khóa phải thất bại');
  assert.equal(tryKey(Buffer.from(crypto.hkdfSync('sha256', shared, Buffer.alloc(0), info, 32))), null, 'sai salt phải thất bại');
  assert.equal(tryKey(Buffer.from(crypto.hkdfSync('sha256', shared, Buffer.from(pkt.nonce, 'base64url'), Buffer.from('hak-exchange-v2|response|' + pkt.rfp + '|' + runnerFp), 32))), null, 'sai info (loại) phải thất bại');
  assert.equal(Buffer.from(pkt.iv, 'base64url').length, 12, 'IV GCM 96-bit');
});
await t('nonce GCM 96-bit/khóa/khóa tạm KHÔNG trùng qua 3000 gói; khóa AES không dùng lại', () => {
  const ivs = new Set(), ephs = new Set(), nonces = new Set(), keys = new Set();
  const priv = crypto.createPrivateKey({ key: Buffer.from(owner.privateKey.split('.')[0], 'base64url'), format: 'der', type: 'pkcs8' });
  const N = 3000;
  for (let i = 0; i < N; i++) {
    const pkt = JSON.parse(mkReq({ plaintext: 'x' }));
    ivs.add(pkt.iv); ephs.add(pkt.eph); nonces.add(pkt.nonce);
    if (i < 500) { // khóa AES dẫn xuất thực sự khác nhau dù cùng người gửi/nhận/ràng buộc
      const eph = crypto.createPublicKey({ key: Buffer.concat([Buffer.from('302a300506032b656e032100', 'hex'), Buffer.from(pkt.eph, 'base64url')]), format: 'der', type: 'spki' });
      keys.add(Buffer.from(crypto.hkdfSync('sha256', crypto.diffieHellman({ privateKey: priv, publicKey: eph }), Buffer.from(pkt.nonce, 'base64url'), X._internals.hkdfInfo('request', pkt.rfp, runnerFp), 32)).toString('hex'));
    }
  }
  assert.equal(ivs.size, N); assert.equal(ephs.size, N); assert.equal(nonces.size, N); assert.equal(keys.size, 500);
});

// ===== Xác thực hai bên =====
await t('seal từ chối khi fingerprint đã xác minh sai (thay khóa công khai người nhận)', () => {
  rejects(() => mkReq({ recipientPublicId: attacker.publicId }), 'FINGERPRINT_MISMATCH');
  rejects(() => mkReq({ expectedRecipientFingerprint: '00'.repeat(32) }), 'FINGERPRINT_MISMATCH');
  // kẻ chen giữa đổi RIÊNG khóa ký hoặc RIÊNG khóa mã hóa trong định danh -> fingerprint đổi -> bị chặn
  const [pfx, enc, sig] = owner.publicId.split('.'), atk = attacker.publicId.split('.');
  rejects(() => mkReq({ recipientPublicId: [pfx, enc, atk[2]].join('.') }), 'FINGERPRINT_MISMATCH');
  rejects(() => mkReq({ recipientPublicId: [pfx, atk[1], sig].join('.') }), 'FINGERPRINT_MISMATCH');
});
await t('open từ chối khi gói cho người khác / sai fingerprint người nhận', () => {
  const pkt = mkReq();
  rejects(() => openReq(pkt, { expectedRecipientFingerprint: runnerFp }), 'FINGERPRINT_MISMATCH');
  rejects(() => openReq(pkt, { recipientPrivateKey: runner.privateKey, expectedRecipientFingerprint: runnerFp }), 'FINGERPRINT_MISMATCH');
});
await t('GIẢ MẠO NGƯỜI GỬI yêu cầu: kẻ biết khóa công khai của chủ sở hữu bị từ chối (SENDER_MISMATCH)', () => {
  const forged = X.seal({ kind: 'request', senderPrivateKey: attacker.privateKey, recipientPublicId: owner.publicId, expectedRecipientFingerprint: ownerFp, ...B, plaintext: 'REQ-GIA-MAO', now: NOW });
  rejects(() => openReq(forged), 'SENDER_MISMATCH'); // chủ sở hữu ghim fingerprint runner
  assert.equal(openReq(forged, { expectedSenderFingerprint: attackerFp }).plaintext.toString(), 'REQ-GIA-MAO', 'chỉ khi chủ sở hữu ghim nhầm kẻ gian thì mới qua: nhấn mạnh phải đối chiếu ngoài kênh');
});
await t('GIẢ MẠO PHẢN HỒI của người cấp phép: kẻ chỉ biết khóa công khai chủ & runner bị từ chối', () => {
  const req = openReq(mkReq());
  const forged = X.seal({ kind: 'response', senderPrivateKey: attacker.privateKey, recipientPublicId: runner.publicId, expectedRecipientFingerprint: runnerFp, ...B, ref: req.nonce, plaintext: 'HAKA4.GIA-MAO', now: NOW + 20 });
  rejects(() => openResp(forged, req.nonce), 'SENDER_MISMATCH');
});
await t('GIẢ MẠO sid: gắn định danh chủ sở hữu nhưng ký bằng khóa kẻ gian -> BAD_SIGNATURE', () => {
  const req = openReq(mkReq());
  const f = JSON.parse(X.seal({ kind: 'response', senderPrivateKey: attacker.privateKey, recipientPublicId: runner.publicId, expectedRecipientFingerprint: runnerFp, ...B, ref: req.nonce, plaintext: 'HAKA4.GIA-MAO', now: NOW + 20 }));
  f.sid = owner.publicId; // dán danh tính chủ sở hữu thật
  rejects(() => openResp(JSON.stringify(f), req.nonce), 'BAD_SIGNATURE');
  const g = JSON.parse(mkReq()); g.sid = attacker.publicId;
  rejects(() => openReq(JSON.stringify(g), { expectedSenderFingerprint: attackerFp }), 'BAD_SIGNATURE');
});
await t('chữ ký bị cắt/sai/thiếu bị từ chối', () => {
  const g = JSON.parse(mkReq());
  rejects(() => openReq(JSON.stringify({ ...g, sig: flip(g.sig) })), 'BAD_SIGNATURE');
  const { sig, ...nosig } = g; rejects(() => openReq(JSON.stringify(nosig)), 'MALFORMED');
});
await t('phản hồi ràng buộc nonce yêu cầu (ref): phản hồi hợp lệ của yêu cầu A không dùng cho yêu cầu B', () => {
  const refA = X.b64u(Buffer.alloc(16, 1)), refB = X.b64u(Buffer.alloc(16, 2));
  const resp = mkResp(refA);
  rejects(() => openResp(resp, refB), 'BAD_BINDING');
  rejects(() => mkResp(null), 'MALFORMED');
});
await t('khóa phiên runner nằm trong yêu cầu đã ký: đổi sid để lái phản hồi sang khóa khác -> BAD_SIGNATURE', () => {
  const g = JSON.parse(mkReq()); g.sid = attacker.publicId;
  rejects(() => openReq(JSON.stringify(g), { expectedSenderFingerprint: attackerFp }), 'BAD_SIGNATURE');
});

// ===== Ràng buộc =====
await t('sai productId / runId / attempt / sessionId / purpose đều bị từ chối', () => {
  const pkt = mkReq();
  rejects(() => openReq(pkt, { productId: 'other-product' }), 'BAD_BINDING');
  rejects(() => openReq(pkt, { runId: 'run-101' }), 'BAD_BINDING');
  rejects(() => openReq(pkt, { attempt: 2 }), 'BAD_BINDING');
  rejects(() => openReq(pkt, { sessionId: 'sess-B' }), 'BAD_BINDING');
  rejects(() => openReq(pkt, { purpose: 'other-purpose' }), 'BAD_BINDING');
  const resp = mkResp(REF);
  for (const k of [{ productId: 'x' }, { runId: 'x' }, { attempt: 9 }, { sessionId: 'x' }, { purpose: 'x' }]) rejects(() => openResp(resp, REF, k), 'BAD_BINDING');
});
await t('sửa riêng trường productId/purpose trong gói (giữ chữ ký cũ) bị chặn, kể cả khi người nhận kỳ vọng giá trị mới', () => {
  const g = JSON.parse(mkReq()); g.productId = 'other-product';
  rejects(() => openReq(JSON.stringify(g), { productId: 'other-product' }), 'BAD_SIGNATURE');
  const h = JSON.parse(mkReq()); h.purpose = 'other-purpose';
  rejects(() => openReq(JSON.stringify(h), { purpose: 'other-purpose' }), 'BAD_SIGNATURE');
});
await t('sai loại gói (dùng yêu cầu như phản hồi)', () => {
  rejects(() => X.open({ packet: mkReq(), recipientPrivateKey: owner.privateKey, expectedRecipientFingerprint: ownerFp, expectedSenderFingerprint: runnerFp, expectedKind: 'response', ...B, ref: REF, ledgerPath: ledger, now: NOW }), 'BAD_KIND');
});

// ===== TTL / hết hạn =====
await t('TTL ngắn: mặc định 300 s, tối đa 900 s; hết hạn và exp quá xa bị từ chối', () => {
  assert.equal(X.DEFAULT_TTL_SECONDS, 300); assert.equal(X.MAX_TTL_SECONDS, 900);
  assert.equal(JSON.parse(mkReq()).exp, NOW + 300);
  const pkt = mkReq({ ttlSeconds: 60 });
  rejects(() => openReq(pkt, { now: NOW + 61 }), 'EXPIRED');
  rejects(() => mkReq({ ttlSeconds: 901 }), 'BAD_TTL');
  rejects(() => mkReq({ ttlSeconds: 0 }), 'BAD_TTL');
  const far = mkReq({ now: NOW + 5000, ttlSeconds: 900 }); // người gửi có đồng hồ lệch/độc hại
  rejects(() => openReq(far, { now: NOW }), 'BAD_TTL');
});

// ===== Toàn vẹn, phát lại =====
await t('toàn vẹn: sửa bất kỳ trường nào bị từ chối trước khi giải mã và KHÔNG đốt nonce', () => {
  const pkt = mkReq();
  for (const field of ['ct', 'tag', 'iv', 'eph', 'nonce']) {
    const p = JSON.parse(pkt); p[field] = flip(p[field]);
    rejects(() => openReq(JSON.stringify(p)), 'BAD_SIGNATURE');
  }
  const p2 = JSON.parse(pkt); p2.exp += 30; rejects(() => openReq(JSON.stringify(p2)), 'BAD_SIGNATURE');
  assert.equal(openReq(pkt).plaintext.toString(), SECRET_REQ); // gói gốc vẫn dùng được
  rejects(() => openReq('{"v":2'), 'MALFORMED');
  rejects(() => openReq('{}'), 'MALFORMED');
  rejects(() => openReq(JSON.stringify({ ...JSON.parse(pkt), v: 1 })), 'MALFORMED');
});
await t('GCM tự bảo vệ độc lập: gói bị sửa nhưng ký lại bằng khóa ký của người gửi vẫn bị TAMPERED', () => {
  const g = JSON.parse(mkReq());
  g.ct = flip(g.ct);
  const sk = crypto.createPrivateKey({ key: Buffer.from(runner.privateKey.split('.')[1], 'base64url'), format: 'der', type: 'pkcs8' });
  g.sig = X.b64u(crypto.sign(null, X._internals.sigMessage(g, Buffer.from(g.iv, 'base64url'), Buffer.from(g.tag, 'base64url'), Buffer.from(g.ct, 'base64url')), sk));
  rejects(() => openReq(JSON.stringify(g)), 'TAMPERED');
  const led = fs.readFileSync(ledger, 'utf8');
  assert.ok(!led.includes(g.nonce), 'nonce của gói hỏng không bị ghi vào sổ');
});
await t('tái sử dụng bị chặn (sổ nonce ghi ra tệp, bền); sổ không chứa bí mật', () => {
  const pkt = mkReq();
  openReq(pkt);
  rejects(() => openReq(pkt), 'REPLAY');
  const resp = mkResp(REF); openResp(resp, REF);
  rejects(() => openResp(resp, REF), 'REPLAY');
  const led = fs.readFileSync(ledger, 'utf8');
  assert.match(led, /^request:/m); assert.match(led, /^response:/m);
  assert.ok(!led.includes(SECRET_REQ) && !led.includes(SECRET_RESP));
});
await t('vận chuyển qua thư mục cục bộ (không qua GitHub), tệp quyền hạn chế', () => {
  const f = path.join(dir, 'xfer', 'req.hakx');
  X.writePacketFile(f, mkReq({ runId: 'run-file' }));
  assert.equal(openReq(X.readPacketFile(f), { runId: 'run-file' }).plaintext.toString(), SECRET_REQ);
  if (process.platform !== 'win32') assert.equal(fs.statSync(f).mode & 0o077, 0, 'tệp gói phải quyền hạn chế');
});

// ===== CLI =====
await t('CLI đầy đủ vòng yêu cầu/phản hồi có ghim fingerprint hai chiều; stdout/stderr không chứa bí mật', () => {
  const w = path.join(dir, 'cli'); fs.mkdirSync(w, { recursive: true });
  const cli = (...a) => spawnSync(process.execPath, [path.join(here, 'exchange-cli.mjs'), ...a], { encoding: 'utf8' });
  const all = [];
  const run = (...a) => { const r = cli(...a); all.push(r.stdout, r.stderr); assert.equal(r.status, 0, r.stderr); return r; };
  const ok = path.join(w, 'owner'), rk = path.join(w, 'runner');
  run('keygen', '--dir', ok, '--name', 'owner'); run('keygen', '--dir', rk, '--name', 'runner');
  const fp = (d, n) => run('fingerprint', '--id', path.join(d, n + '.id')).stdout.trim();
  const ofp = fp(ok, 'owner'), rfp = fp(rk, 'runner');
  fs.writeFileSync(path.join(w, 'req.txt'), SECRET_REQ);
  const bnd = ['--product', 'fake-product', '--run', 'run-cli', '--attempt', '2', '--session', 'sess-cli', '--purpose', 'fake-purpose'];
  run('seal-request', '--to', path.join(ok, 'owner.id'), '--expect-fp', ofp, '--key', path.join(rk, 'runner.key'), '--in', path.join(w, 'req.txt'), '--out', path.join(w, 'req.hakx'), '--meta-out', path.join(w, 'rmeta.json'), ...bnd);
  const noPin = cli('open-request', '--key', path.join(ok, 'owner.key'), '--expect-fp', ofp, '--ledger', path.join(w, 'ledger'), '--in', path.join(w, 'req.hakx'), '--out', path.join(w, 'x.dec'), '--meta-out', path.join(w, 'x.json'), ...bnd);
  all.push(noPin.stdout, noPin.stderr); assert.notEqual(noPin.status, 0); assert.match(noPin.stderr, /expect-sender-fp/);
  const atkPin = cli('open-request', '--key', path.join(ok, 'owner.key'), '--expect-fp', ofp, '--expect-sender-fp', ofp, '--ledger', path.join(w, 'ledger'), '--in', path.join(w, 'req.hakx'), '--out', path.join(w, 'x.dec'), '--meta-out', path.join(w, 'x.json'), ...bnd);
  all.push(atkPin.stdout, atkPin.stderr); assert.match(atkPin.stderr, /SENDER_MISMATCH/);
  run('open-request', '--key', path.join(ok, 'owner.key'), '--expect-fp', ofp, '--expect-sender-fp', rfp, '--ledger', path.join(w, 'ledger'), '--in', path.join(w, 'req.hakx'), '--out', path.join(w, 'req.dec'), '--meta-out', path.join(w, 'ometa.json'), ...bnd);
  assert.equal(fs.readFileSync(path.join(w, 'req.dec'), 'utf8'), SECRET_REQ);
  fs.writeFileSync(path.join(w, 'resp.txt'), SECRET_RESP);
  run('seal-response', '--key', path.join(ok, 'owner.key'), '--meta', path.join(w, 'ometa.json'), '--expect-fp', rfp, '--in', path.join(w, 'resp.txt'), '--out', path.join(w, 'resp.hakx'));
  run('open-response', '--key', path.join(rk, 'runner.key'), '--expect-fp', rfp, '--expect-sender-fp', ofp, '--meta', path.join(w, 'rmeta.json'), '--ledger', path.join(w, 'ledger-r'), '--in', path.join(w, 'resp.hakx'), '--out', path.join(w, 'resp.dec'));
  assert.equal(fs.readFileSync(path.join(w, 'resp.dec'), 'utf8'), SECRET_RESP);
  const again = cli('open-response', '--key', path.join(rk, 'runner.key'), '--expect-fp', rfp, '--expect-sender-fp', ofp, '--meta', path.join(w, 'rmeta.json'), '--ledger', path.join(w, 'ledger-r'), '--in', path.join(w, 'resp.hakx'), '--out', path.join(w, 'resp.dec2'));
  all.push(again.stdout, again.stderr); assert.notEqual(again.status, 0); assert.match(again.stderr, /REPLAY/);
  const wrong = cli('seal-request', '--to', path.join(ok, 'owner.id'), '--expect-fp', rfp, '--key', path.join(rk, 'runner.key'), '--in', path.join(w, 'req.txt'), '--out', path.join(w, 'x.hakx'), '--meta-out', path.join(w, 'x.json'), ...bnd);
  all.push(wrong.stdout, wrong.stderr); assert.match(wrong.stderr, /FINGERPRINT_MISMATCH/);
  const joined = all.join('\n');
  for (const s of [SECRET_REQ, SECRET_RESP, ...fs.readFileSync(path.join(ok, 'owner.key'), 'utf8').trim().split('.'), ...fs.readFileSync(path.join(rk, 'runner.key'), 'utf8').trim().split('.')])
    assert.ok(!joined.includes(s), 'CLI rò rỉ bí mật ra log');
  if (process.platform !== 'win32') assert.equal(fs.statSync(path.join(ok, 'owner.key')).mode & 0o077, 0, 'khóa riêng 0600');
});

// ===== Dọn dẹp, không log =====
await t('dọn dữ liệu tạm: không còn tệp, thư mục bị xóa', () => {
  const d = X.createSessionDir('hak-exchange-clean-');
  X.writeSecretFile(path.join(d, 'k', 'runner.key'), runner.privateKey);
  fs.writeFileSync(path.join(d, 'a.txt'), 'x');
  if (process.platform !== 'win32') assert.equal(fs.statSync(d).mode & 0o077, 0, 'thư mục phiên phải 0700');
  assert.equal(X.cleanupSessionDir(d), 2);
  assert.ok(!fs.existsSync(d));
  assert.equal(X.cleanupSessionDir(d), 0);
});
await t('thư viện không ghi gì ra stdout/stderr; không có bí mật trong log bắt được', () => {
  const seen = cap.out + cap.err;
  for (const s of [SECRET_REQ, SECRET_RESP, ...owner.privateKey.split('.'), ...runner.privateKey.split('.')]) assert.ok(!seen.includes(s));
  assert.equal(seen, '', 'thư viện không được in gì');
  const src = fs.readFileSync(path.join(here, 'exchange.mjs'), 'utf8');
  assert.ok(!/console\.|process\.std(out|err)/.test(src), 'exchange.mjs không chứa lệnh log');
});

X.cleanupSessionDir(dir);
assert.ok(!fs.existsSync(dir));
process.stdout.write = ow; process.stderr.write = ew;
console.log(failN ? `THẤT BẠI: ${failN} lỗi, ${pass} đạt` : `TỔNG KẾT: ${pass}/${pass} ca kiểm thử trao đổi mã hóa đạt`);
process.exit(failN ? 1 : 0);
