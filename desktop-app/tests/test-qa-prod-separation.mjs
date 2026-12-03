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
assert.match(bl, /JSON\.stringify\(\{ publicKey: issuer\.x, qa, recovery \}\)/);
assert.match(bl, /const recovery = !qa && process\.env\.HAK_RECOVERY_ENABLE === '1'/, 'Cờ khôi phục mặc định tắt, không bật ở QA');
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
assert.match(prog, /string qaUser = policy\.qa \? Environment\.GetEnvironmentVariable\("HAK_QA_LOGIN_USER"\) : null;/, 'đăng nhập bằng biến môi trường chỉ ở bản QA');
assert.equal((prog.match(/HAK_QA_LOGIN_USER/g) || []).length, 1, 'biến đăng nhập QA chỉ đọc một lần, sau cổng policy.qa');
assert.match(prog, /policy\.qa \? Environment\.GetEnvironmentVariable\("HAK_QA_RECOVERY_PUBLIC_KEY"\) : null/, 'khóa công khai QA của RC2 chỉ ghim ở bản QA');
assert.equal((prog.match(/GetEnvironmentVariable\("HAK_QA_RECOVERY_PUBLIC_KEY"\)/g) || []).length, 1);
assert(!/Hakr1\.VerifyGrant\([^)]*policy\.publicKey/.test(prog), 'mọi nơi xác minh HAKRA1 dùng RecoveryKey(policy)');
assert.match(prog, /if \(policy\.qa \|\| policy\.recovery\) RecoverInterruptedReset\(\)/);
assert.match(prog, /if \(!policy\.qa && !policy\.recovery\) return RecoverPasswordLegacy/);
assert.match(prog, /RecoverPasswordLegacy/);
// Bật khôi phục mà thiếu mã phê duyệt của chủ sở hữu thì bản dựng bị từ chối (trước khi dựng).
const on = { ...process.env, HAK_RECOVERY_ENABLE: '1', HAK_LICENSE_PUBLIC_KEY: JSON.stringify(official) };
delete on.HAK_LICENSE_QA; delete on.HAK_RECOVERY_APPROVAL_REF;
assert.throws(() => execFileSync('node', ['desktop-app/scripts/build-license.mjs'], { cwd: root, env: on, stdio: 'pipe' }), /HAK_RECOVERY_APPROVAL_REF/);
// Chính sách bản phát hành đã dựng (nếu có) phải tắt QA và khôi phục.
const builtPolicy = path.join(root, 'desktop-app/build/license-policy.json');
if (existsSync(builtPolicy) && !process.env.HAK_LICENSE_QA && process.env.HAK_RECOVERY_ENABLE !== '1' && process.env.HAK_EXPECT_PRODUCTION_POLICY === '1') {
  const built = JSON.parse(readFileSync(builtPolicy, 'utf8'));
  assert.equal(built.qa, false); assert.equal(built.recovery, false);
}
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
const gate = read('desktop-app/scripts/verify-release-ci.mjs');
const ci = read('.github/workflows/ci.yml');
const candidateJobs = ['build-test', 'desktop-security-tests', 'desktop-windows-tests',
  'desktop-upgrade-tests', 'desktop-production-equivalent-upgrade', 'desktop-production-mode-install'];
for (const job of candidateJobs) {
  const body = ci.split('  ' + job + ':\n')[1];
  assert.ok(body?.split('      - uses: actions/checkout@v4\n')[1]
    ?.startsWith('        with:\n          ref: ${{ github.event.pull_request.head.sha || github.sha }}\n'),
  'CI phải checkout SHA thật của PR thay vì merge ref: ' + job);
}

assert.ok(/verify-release-ci\.mjs/.test(rel), 'Workflow phát hành gọi cổng CI xanh');
for (const job of ['build-test', 'desktop-security-tests', 'desktop-windows-tests', 'desktop-upgrade-tests', 'desktop-production-equivalent-upgrade', 'desktop-production-mode-install'])
  assert.ok(gate.includes("'" + job + "'"), 'Cổng phát hành đòi job CI xanh: ' + job);
assert.ok(/Đủ 6 job CI/.test(gate), 'Cổng phát hành đòi đủ 6 job CI');
const checkCi = 'node desktop-app/scripts/verify-release-ci.mjs';
const prepare = rel.split('      - name: Require green CI on this exact commit before publishing\n')[1]?.split('      - name:')[0];
const publish = rel.split('      - name: Publish Setup and save admin HTML as a draft\n')[1];
assert.ok(prepare?.includes('if: inputs.publish') && prepare.includes(checkCi),
  'Yêu cầu CI đúng SHA trước khi dựng bản phát hành');
assert.ok(publish?.includes('if: inputs.publish && github.ref') && publish.includes(checkCi + ' || exit 1') &&
  publish.indexOf(checkCi) < publish.indexOf('gh release create '), 'Kiểm lại CI đúng SHA trước mọi thao tác publish');
assert.ok(/write-build-info\.mjs/.test(rel) && /desktop-app\/release\/BUILD_INFO\.json/.test(rel), 'BUILD_INFO.json được ghi, kiểm tra nguồn gốc và nằm trong artifact bàn giao');
console.log('OK qa/production separation');
