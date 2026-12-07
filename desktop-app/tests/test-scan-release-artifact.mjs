// Kiểm thử bộ quét RC-58 bằng cây đóng gói giả: sạch → đạt; mỗi loại vi phạm → bị phát hiện.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { OFFICIAL_KEY_X, scanArtifact } from '../scripts/scan-release-artifact.mjs';

const policy = (x, qa, recovery) => Buffer.from('MZ\0\0binary' + JSON.stringify({ publicKey: x, qa, recovery }) + '\0\0tail');
function tree(helperBytes, extra = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), 'hak-rc58-'));
  mkdirSync(path.join(dir, 'resources'));
  writeFileSync(path.join(dir, 'resources', 'HAK-License-runtime.exe'), helperBytes);
  writeFileSync(path.join(dir, 'resources', 'app.asar'), Buffer.from('asar-content'));
  for (const [name, content] of Object.entries(extra)) writeFileSync(path.join(dir, name), content);
  return dir;
}
const cases = [];
const run = (label, helper, extra, expectProblem) => {
  const dir = tree(helper, extra);
  try {
    const problems = scanArtifact(dir);
    if (expectProblem) assert(problems.some((p) => expectProblem.test(p)), label + ': phải bị phát hiện, nhận được ' + JSON.stringify(problems));
    else assert.deepEqual(problems, [], label + ': phải sạch');
    cases.push(label);
  } finally { rmSync(dir, { recursive: true, force: true }); }
};
run('bản sạch', policy(OFFICIAL_KEY_X, false, false), {});
run('chính sách qa=true', policy(OFFICIAL_KEY_X, true, false), {}, /qa=true/);
run('recovery bật', policy(OFFICIAL_KEY_X, false, true), {}, /recovery=true/);
run('khóa công khai lạ', policy('AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', false, false), {}, /khóa HAK chính thức/);
run('không có chính sách nhúng', Buffer.from('MZ no policy'), {}, /không tìm thấy chính sách/);
run('khóa riêng PEM', policy(OFFICIAL_KEY_X, false, false), { 'x.txt': ['-----BEGIN', 'PRIVATE KEY-----\nMC4CAQAw\n-----END', 'PRIVATE KEY-----'].join(' ') }, /khóa riêng PEM/);
run('tệp issuer-qa.pem', policy(OFFICIAL_KEY_X, false, false), { 'issuer-qa.pem': 'x' }, /\.pem/);
run('chuỗi HAK_QA_ trong mã bị cổng chính sách: KHÔNG phải vi phạm', policy(OFFICIAL_KEY_X, false, false), { 'main.js': 'process.env.HAK_QA_LICENSE_DIR' });
run('JWK có d', policy(OFFICIAL_KEY_X, false, false), { 'k.json': '{"kty":"OKP","' + 'd' + '":"' + 'A'.repeat(43) + '"}' }, /thành phần bí mật d/);
console.log('PASS: bộ quét RC-58 phát hiện ' + (cases.length - 2) + ' loại vi phạm và chấp nhận bản sạch.');
