// Tách bản QA (khóa thử) khỏi bản production (khóa công khai HAK chính thức). Không cần khóa bí mật của HAK.
import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');
const official = JSON.parse(read('desktop-app/licensing/HAK-PublicKey.jwk'));
assert.equal(official.x, 'aS9Vy_CfraLPjzI_TEcJWjDoccAnhxdN_E54iPQOE_E', 'Khóa công khai HAK chính thức không đổi');
assert.ok(!('d' in official), 'Tệp khóa công khai không được chứa phần bí mật');
assert.match(read('desktop-app/licensing/HAK-CapPhep.html'), new RegExp(`name="hak-issuer-key" content="${official.x}"`), 'HTML quản trị phải khớp khóa công khai');
// build-license: QA chỉ trong CI thử nghiệm; production đọc khóa công khai và cấm khóa bí mật.
const bl = read('desktop-app/scripts/build-license.mjs');
assert.match(bl, /GITHUB_ACTIONS !== 'true' \|\| process\.env\.HAK_REQUIRE_SIGNING === '1'/);
assert.match(bl, /Object\.hasOwn\(jwk, 'd'\)/);
assert.match(bl, /JSON\.stringify\(\{ publicKey: issuer\.x, qa \}\)/);
// Không dựng được QA ngoài CI (không có GITHUB_ACTIONS).
const env = { ...process.env, HAK_LICENSE_QA: '1', HAK_QA_LICENSE_DIR: '/tmp' };
delete env.GITHUB_ACTIONS;
assert.throws(() => execFileSync('node', ['desktop-app/scripts/build-license.mjs'], { cwd: root, env, stdio: 'pipe' }), /QA/);
// Các lệnh QA đều bị cổng policy.qa; HAKR1 không chạy ở production.
const prog = read('desktop-app/licensing/Program.cs');
for (const m of prog.matchAll(/args\[0\] == "([a-z-]+-qa)"/g)) {
  const line = prog.split('\n').find((l) => l.includes(`"${m[1]}"`));
  assert.match(line, /policy\.qa/, `Lệnh ${m[1]} phải nằm sau cổng policy.qa`);
}
assert.match(prog, /if \(policy\.qa\) RecoverInterruptedReset\(\)/);
assert.match(prog, /RecoverPasswordLegacy/);
// Kho mã không chứa khóa bí mật.
const tracked = execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean);
for (const f of tracked) {
  if (/\.(png|ico|exe|dll|zip|woff2?)$/i.test(f) || !existsSync(path.join(root, f))) continue;
  const t = readFileSync(path.join(root, f), 'utf8');
  assert.ok(!/-----BEGIN (?:ED25519 |EC |RSA )?PRIVATE KEY-----/.test(t) || /tests?\//.test(f) || /test-qa-prod/.test(f), `Khóa bí mật trong ${f}`);
}
// Workflow phát hành chỉ dùng khóa công khai.
const rel = read('.github/workflows/release-installer.yml');
assert.ok(!/HAK_LICENSE_QA/.test(rel), 'Workflow phát hành không được bật QA');
console.log('OK qa/production separation');
