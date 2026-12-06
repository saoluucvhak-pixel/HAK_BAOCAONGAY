// Kiểm thử công cụ trao đổi mã hóa. Toàn bộ dữ liệu là GIẢ (không phải mã HAK thật).
// Chạy: node desktop-app/tests/exchange/test-exchange.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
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
process.stdout.write = (c, ...r) => { cap.out += String(c); return true; };
process.stderr.write = (c, ...r) => { cap.err += String(c); return true; };
const log = (s) => ow(s + '\n');
async function t(name, fn) {
  try { await fn(); pass++; log(`  ok   ${name}`); } catch (e) { failN++; log(`  FAIL ${name}: ${e.message}`); }
}
const rejects = (fn, code) => assert.throws(fn, (e) => e instanceof X.ExchangeError && e.code === code, `mong đợi ${code}`);

const dir = X.createSessionDir('hak-exchange-test-');
const ledger = path.join(dir, 'ledger.txt');
const owner = X.generateKeyPair(), runner = X.generateKeyPair();
const ownerFp = X.fingerprint(owner.publicKey), runnerFp = X.fingerprint(runner.publicKey);
const B = { runId: 'run-100', attempt: 1, sessionId: 'sess-A' };
const NOW = 1_700_000_000;
const mkReq = (over = {}) => X.seal({ kind: 'request', recipientPublicKey: owner.publicKey, expectedRecipientFingerprint: ownerFp, ...B, plaintext: SECRET_REQ, now: NOW, ...over });
const openReq = (packet, over = {}) => X.open({ packet, recipientPrivateKey: owner.privateKey, expectedRecipientFingerprint: ownerFp, expectedKind: 'request', ...B, ledgerPath: ledger, now: NOW + 10, ...over });

log('Kiểm thử trao đổi mã hóa');
await t('luồng hợp lệ hai chiều (yêu cầu -> phản hồi)', () => {
  const reqPkt = mkReq();
  assert.ok(!reqPkt.includes(SECRET_REQ), 'bản mã không được chứa bản rõ');
  const r = openReq(reqPkt);
  assert.equal(r.plaintext.toString(), SECRET_REQ);
  const resp = X.seal({ kind: 'response', recipientPublicKey: runner.publicKey, expectedRecipientFingerprint: runnerFp, ...B, ref: r.nonce, plaintext: SECRET_RESP, now: NOW + 20 });
  assert.ok(!resp.includes(SECRET_RESP));
  const o = X.open({ packet: resp, recipientPrivateKey: runner.privateKey, expectedRecipientFingerprint: runnerFp, expectedKind: 'response', ...B, ref: r.nonce, ledgerPath: ledger, now: NOW + 30 });
  assert.equal(o.plaintext.toString(), SECRET_RESP);
});
await t('fingerprint khớp định dạng SHA-256 và ổn định', () => {
  assert.match(ownerFp, /^[0-9a-f]{64}$/);
  assert.equal(X.fingerprint(owner.publicKey), ownerFp);
  assert.notEqual(ownerFp, runnerFp);
});
await t('seal từ chối khi fingerprint đã xác minh sai (khóa bị thay)', () => {
  rejects(() => mkReq({ recipientPublicKey: runner.publicKey }), 'FINGERPRINT_MISMATCH');
  rejects(() => mkReq({ expectedRecipientFingerprint: '00'.repeat(32) }), 'FINGERPRINT_MISMATCH');
});
await t('open từ chối khi sai fingerprint / gói cho người khác', () => {
  const pkt = mkReq();
  rejects(() => openReq(pkt, { expectedRecipientFingerprint: runnerFp }), 'FINGERPRINT_MISMATCH');
  rejects(() => openReq(pkt, { recipientPrivateKey: runner.privateKey, expectedRecipientFingerprint: runnerFp }), 'FINGERPRINT_MISMATCH');
});
await t('hết hạn', () => {
  const pkt = mkReq({ ttlSeconds: 60 });
  rejects(() => openReq(pkt, { now: NOW + 61 }), 'EXPIRED');
  rejects(() => mkReq({ ttlSeconds: 99999 }), 'BAD_TTL');
});
await t('sai runId / attempt / sessionId', () => {
  const pkt = mkReq();
  rejects(() => openReq(pkt, { runId: 'run-101' }), 'BAD_BINDING');
  rejects(() => openReq(pkt, { attempt: 2 }), 'BAD_BINDING');
  rejects(() => openReq(pkt, { sessionId: 'sess-B' }), 'BAD_BINDING');
});
await t('sai loại gói (dùng yêu cầu như phản hồi)', () => {
  rejects(() => X.open({ packet: mkReq(), recipientPrivateKey: owner.privateKey, expectedRecipientFingerprint: ownerFp, expectedKind: 'response', ...B, ref: X.b64u(Buffer.alloc(16)), ledgerPath: ledger, now: NOW }), 'BAD_KIND');
});
await t('phản hồi không thuộc yêu cầu (sai ref)', () => {
  const resp = X.seal({ kind: 'response', recipientPublicKey: runner.publicKey, expectedRecipientFingerprint: runnerFp, ...B, ref: X.b64u(Buffer.alloc(16, 1)), plaintext: 'x', now: NOW });
  rejects(() => X.open({ packet: resp, recipientPrivateKey: runner.privateKey, expectedRecipientFingerprint: runnerFp, expectedKind: 'response', ...B, ref: X.b64u(Buffer.alloc(16, 2)), ledgerPath: ledger, now: NOW }), 'BAD_BINDING');
});
await t('tái sử dụng bị chặn (sổ nonce ghi ra tệp, bền giữa các tiến trình)', () => {
  const pkt = mkReq();
  openReq(pkt);
  rejects(() => openReq(pkt), 'REPLAY');
  assert.match(fs.readFileSync(ledger, 'utf8'), /^request:/m);
  assert.ok(!fs.readFileSync(ledger, 'utf8').includes(SECRET_REQ));
});
await t('gói bị sửa (ct, tag, header AAD) bị từ chối và KHÔNG đốt nonce', () => {
  const pkt = mkReq();
  const flip = (s) => s.slice(0, -2) + (s.at(-2) === 'A' ? 'B' : 'A') + s.at(-1);
  for (const field of ['ct', 'tag', 'iv']) {
    const p = JSON.parse(pkt); p[field] = flip(p[field]);
    rejects(() => openReq(JSON.stringify(p)), 'TAMPERED');
  }
  const p2 = JSON.parse(pkt); p2.exp += 30; // sửa hạn: AAD khác -> GCM fail
  rejects(() => openReq(JSON.stringify(p2)), 'TAMPERED');
  const p3 = JSON.parse(pkt); p3.nonce = X.b64u(Buffer.alloc(16, 9));
  rejects(() => openReq(JSON.stringify(p3)), 'TAMPERED');
  assert.equal(openReq(pkt).plaintext.toString(), SECRET_REQ); // gói gốc vẫn dùng được
  rejects(() => openReq('{"v":1'), 'MALFORMED');
  rejects(() => openReq('{}'), 'MALFORMED');
});
await t('vận chuyển qua thư mục cục bộ (không qua GitHub)', () => {
  const f = path.join(dir, 'xfer', 'req.hakx');
  X.writePacketFile(f, mkReq({ runId: 'run-file' }));
  const r = openReq(X.readPacketFile(f), { runId: 'run-file' });
  assert.equal(r.plaintext.toString(), SECRET_REQ);
  if (process.platform !== 'win32') assert.equal(fs.statSync(f).mode & 0o077, 0, 'tệp gói phải quyền hạn chế');
});
await t('CLI đầy đủ vòng yêu cầu/phản hồi; stdout/stderr của CLI không chứa bí mật', () => {
  const w = path.join(dir, 'cli'); fs.mkdirSync(w, { recursive: true });
  const cli = (...a) => { const r = spawnSync(process.execPath, [path.join(here, 'exchange-cli.mjs'), ...a], { encoding: 'utf8' }); return r; };
  const all = [];
  const run = (...a) => { const r = cli(...a); all.push(r.stdout, r.stderr); assert.equal(r.status, 0, r.stderr); return r; };
  const ok = path.join(w, 'owner'), rk = path.join(w, 'runner');
  run('keygen', '--dir', ok, '--name', 'owner'); run('keygen', '--dir', rk, '--name', 'runner');
  const fp = (d, n) => run('fingerprint', '--pub', path.join(d, n + '.pub')).stdout.trim();
  const ofp = fp(ok, 'owner'), rfp = fp(rk, 'runner');
  fs.writeFileSync(path.join(w, 'req.txt'), SECRET_REQ);
  const c = ['--run', 'run-cli', '--attempt', '2', '--session', 'sess-cli', '--ledger', path.join(w, 'ledger')];
  run('seal-request', '--to', path.join(ok, 'owner.pub'), '--expect-fp', ofp, '--reply-pub', path.join(rk, 'runner.pub'), '--in', path.join(w, 'req.txt'), '--out', path.join(w, 'req.hakx'), '--meta-out', path.join(w, 'rmeta.json'), ...c.slice(0, 6));
  run('open-request', '--key', path.join(ok, 'owner.key'), '--expect-fp', ofp, '--in', path.join(w, 'req.hakx'), '--out', path.join(w, 'req.dec'), '--meta-out', path.join(w, 'ometa.json'), ...c);
  assert.equal(fs.readFileSync(path.join(w, 'req.dec'), 'utf8'), SECRET_REQ);
  fs.writeFileSync(path.join(w, 'resp.txt'), SECRET_RESP);
  run('seal-response', '--meta', path.join(w, 'ometa.json'), '--expect-fp', rfp, '--in', path.join(w, 'resp.txt'), '--out', path.join(w, 'resp.hakx'));
  run('open-response', '--key', path.join(rk, 'runner.key'), '--expect-fp', rfp, '--meta', path.join(w, 'rmeta.json'), '--ledger', path.join(w, 'ledger-r'), '--in', path.join(w, 'resp.hakx'), '--out', path.join(w, 'resp.dec'));
  assert.equal(fs.readFileSync(path.join(w, 'resp.dec'), 'utf8'), SECRET_RESP);
  const again = cli('open-response', '--key', path.join(rk, 'runner.key'), '--expect-fp', rfp, '--meta', path.join(w, 'rmeta.json'), '--ledger', path.join(w, 'ledger-r'), '--in', path.join(w, 'resp.hakx'), '--out', path.join(w, 'resp.dec2'));
  all.push(again.stdout, again.stderr);
  assert.notEqual(again.status, 0); assert.match(again.stderr, /REPLAY/);
  const wrong = cli('seal-request', '--to', path.join(ok, 'owner.pub'), '--expect-fp', rfp, '--reply-pub', path.join(rk, 'runner.pub'), '--in', path.join(w, 'req.txt'), '--out', path.join(w, 'x.hakx'), '--meta-out', path.join(w, 'x.json'), ...c.slice(0, 6));
  all.push(wrong.stdout, wrong.stderr);
  assert.notEqual(wrong.status, 0); assert.match(wrong.stderr, /FINGERPRINT_MISMATCH/);
  const joined = all.join('\n');
  for (const s of [SECRET_REQ, SECRET_RESP, fs.readFileSync(path.join(ok, 'owner.key'), 'utf8').trim(), fs.readFileSync(path.join(rk, 'runner.key'), 'utf8').trim()])
    assert.ok(!joined.includes(s), 'CLI rò rỉ bí mật ra log');
});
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
  for (const s of [SECRET_REQ, SECRET_RESP, owner.privateKey, runner.privateKey]) assert.ok(!seen.includes(s));
  assert.equal(seen, '', 'thư viện không được in gì');
});

X.cleanupSessionDir(dir);
assert.ok(!fs.existsSync(dir));
process.stdout.write = ow; process.stderr.write = ew;
console.log(failN ? `THẤT BẠI: ${failN} lỗi, ${pass} đạt` : `TỔNG KẾT: ${pass}/${pass} ca kiểm thử trao đổi mã hóa đạt`);
process.exit(failN ? 1 : 0);
