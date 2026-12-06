// Quét repo tìm khóa riêng (PEM/JWK có d/PKCS8 base64url của X25519-Ed25519/tệp khóa) và kiểm .gitignore của thư mục trao đổi.
// Chạy: node desktop-app/tests/exchange/test-repo-secrets.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as X from './exchange.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');
let pass = 0, failN = 0;
function t(name, fn) { try { fn(); pass++; console.log(`  ok   ${name}`); } catch (e) { failN++; console.log(`  FAIL ${name}: ${e.message}`); } }
console.log('Quét repo tìm khóa riêng');

// Mẫu dựng từ mảnh để chính tệp này không khớp.
const PATTERNS = [
  ['PEM khóa riêng', new RegExp('-----BEGIN ' + '(?:[A-Z]+ )*PRIVATE ' + 'KEY-----')],
  ['PKCS8 X25519/Ed25519 base64url', new RegExp(['MC4CAQAwBQYD', 'K2V[uw]BCIEI'].join(''))],
  // (tiền tố PKCS8 đứng riêng không phải khóa; chỉ khớp khi theo sau là 32 byte vật liệu khóa)
  ['PKCS8 DER hex', new RegExp(['302e020100300506032b65', '[67][0-9a-f]04220420[0-9a-f]{64}'].join(''), 'i')],
  ['JWK riêng (có d)', new RegExp('"kty"\\s*:\\s*"(?:OKP|EC|RSA)"[^}]*"' + 'd"\\s*:', 's')],
  ['khóa OpenSSH', new RegExp('-----BEGIN ' + 'OPENSSH PRIVATE')],
];
const files = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 }).split('\0').filter(Boolean);

t('mẫu quét hoạt động (phát hiện khóa riêng do thư viện sinh ra)', () => {
  const id = X.generateIdentity();
  assert.ok(PATTERNS[1][1].test(id.privateKey.split('.')[0]), 'phải nhận ra PKCS8 X25519');
  assert.ok(PATTERNS[1][1].test(id.privateKey.split('.')[1]), 'phải nhận ra PKCS8 Ed25519');
  assert.ok(PATTERNS[0][1].test('-----BEGIN ' + 'PRIVATE KEY-----'));
  assert.ok(PATTERNS[2][1].test('302e020100300506032b6570' + '04220420' + 'ab'.repeat(32)));
  assert.ok(!PATTERNS[2][1].test('302e020100300506032b6570' + '04220420'), 'tiền tố đứng riêng không phải khóa');
});
t(`không tệp nào trong repo (${files.length} tệp theo dõi) chứa khóa riêng`, () => {
  const hits = [];
  for (const f of files) {
    const p = path.join(root, f);
    let st; try { st = fs.statSync(p); } catch { continue; }
    if (!st.isFile() || st.size > 8 * 1024 * 1024) continue;
    const buf = fs.readFileSync(p);
    const text = buf.toString('latin1');
    for (const [name, re] of PATTERNS) if (re.test(text)) hits.push(`${f} (${name})`);
  }
  assert.deepEqual(hits, [], 'tìm thấy: ' + hits.join('; '));
});
t('không có tệp khóa/chứng chỉ riêng được theo dõi (*.key, *.pem, *.pfx, *.p12, *.dec)', () => {
  assert.deepEqual(files.filter((f) => /\.(key|pem|pfx|p12|dec|dec2)$/i.test(f)), []);
});
t('thư mục exchange có .gitignore chặn *.key, *.dec, *.meta.json, sổ nonce', () => {
  const gi = fs.readFileSync(path.join(here, '.gitignore'), 'utf8').split('\n');
  for (const p of ['*.key', '*.dec', '*.meta.json']) assert.ok(gi.includes(p), `thiếu ${p}`);
  const probe = ['desktop-app/tests/exchange/owner.key', 'desktop-app/tests/exchange/req.dec', 'desktop-app/tests/exchange/x.meta.json'];
  for (const f of probe) {
    let ignored = false; try { execFileSync('git', ['check-ignore', '-q', f], { cwd: root }); ignored = true; } catch {}
    assert.ok(ignored, `${f} phải bị git bỏ qua`);
  }
});
console.log(failN ? `THẤT BẠI: ${failN} lỗi, ${pass} đạt` : `TỔNG KẾT: ${pass}/${pass} ca quét khóa riêng đạt`);
process.exit(failN ? 1 : 0);
