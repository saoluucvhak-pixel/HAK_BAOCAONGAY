// write-build-info.mjs: ghi BUILD_INFO.json và từ chối bản dựng sai nguồn gốc (qa=true, sai khóa công khai, Recovery bật, biến QA, SHA-256 không khớp).
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const script = path.join(root, 'scripts', 'write-build-info.mjs');
const policyFile = path.join(root, 'build', 'license-policy.json');
const OFFICIAL = 'aS9Vy_CfraLPjzI_TEcJWjDoccAnhxdN_E54iPQOE_E';
mkdirSync(path.dirname(policyFile), { recursive: true });
const savedPolicy = existsSync(policyFile) ? readFileSync(policyFile) : null;
const dir = mkdtempSync(path.join(tmpdir(), 'hak-buildinfo-'));
const exe = Buffer.from('bo-cai-gia-lap');
writeFileSync(path.join(dir, 'Setup.exe'), exe);
const sha = createHash('sha256').update(exe).digest('hex');
writeFileSync(path.join(dir, 'SHA256SUMS.txt'), sha + '  Setup.exe\n');
const run = (policy, env = {}, extraSums) => {
  writeFileSync(policyFile, JSON.stringify(policy));
  if (extraSums) writeFileSync(path.join(dir, 'SHA256SUMS.txt'), extraSums);
  const clean = { ...process.env, HAK_BUILD_INFO_ALLOW_DIRTY: '1' };
  for (const name of Object.keys(clean)) if (/^HAK_QA_|^HAK_LICENSE_QA$|^GITHUB_ACTIONS$|^GITHUB_SHA$/.test(name)) delete clean[name];
  return spawnSync(process.execPath, [script, dir], { encoding: 'utf8', env: { ...clean, ...env } });
};
try {
  const good = run({ publicKey: OFFICIAL, qa: false, recovery: false });
  assert.equal(good.status, 0, good.stderr);
  const info = JSON.parse(readFileSync(path.join(dir, 'BUILD_INFO.json'), 'utf8'));
  assert.equal(info.installer.sha256, sha);
  assert.equal(info.policy.publicKeyX, OFFICIAL);
  assert.deepEqual(info.checks, { sourceShaMatches: true, officialPublicKey: true, noQaEnvironment: true, recoveryOff: true });
  assert.match(info.commit, /^[0-9a-f]{40}$/);
  assert.notEqual(run({ publicKey: OFFICIAL, qa: true, recovery: false }).status, 0, 'qa=true bị từ chối');
  assert.notEqual(run({ publicKey: 'A'.repeat(43), qa: false, recovery: false }).status, 0, 'khóa công khai không phải khóa chính thức bị từ chối');
  assert.notEqual(run({ publicKey: OFFICIAL, qa: false, recovery: true }).status, 0, 'Recovery bật bị từ chối');
  assert.notEqual(run({ publicKey: OFFICIAL, qa: false, recovery: false }, { HAK_QA_LOGIN_USER: 'x' }).status, 0, 'biến môi trường QA bị từ chối');
  assert.notEqual(run({ publicKey: OFFICIAL, qa: false, recovery: false }, { GITHUB_SHA: '0'.repeat(40) }).status, 0, 'SHA nguồn khác GITHUB_SHA bị từ chối');
  assert.notEqual(run({ publicKey: OFFICIAL, qa: false, recovery: false }, {}, '0'.repeat(64) + '  Setup.exe\n').status, 0, 'SHA-256 không khớp SHA256SUMS bị từ chối');
  console.log('PASS: BUILD_INFO — ghi đủ thông tin, từ chối qa=true, sai khóa công khai, Recovery bật, biến QA, SHA nguồn/SHA-256 không khớp.');
} finally {
  if (savedPolicy) writeFileSync(policyFile, savedPolicy); else rmSync(policyFile, { force: true });
  rmSync(dir, { recursive: true, force: true });
}
