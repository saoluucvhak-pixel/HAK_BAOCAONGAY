import assert from 'node:assert/strict';
import test from 'node:test';
import { latestCiRun, verifyRequiredJobs } from '../scripts/verify-release-ci.mjs';

const sha = 'a'.repeat(40);
const run = {
  id: 100, run_number: 42, run_attempt: 2, head_sha: sha, path: '.github/workflows/ci.yml',
  status: 'completed', conclusion: 'success',
};
const jobs = [
  'build-test', 'desktop-security-tests', 'desktop-windows-tests', 'desktop-upgrade-tests',
  'desktop-production-equivalent-upgrade', 'desktop-production-mode-install',
].map((name, index) => ({
  id: index + 1, name, run_id: run.id, head_sha: sha, run_attempt: 1, status: 'completed', conclusion: 'success',
}));
const retry = { ...jobs[0], id: 10, run_attempt: 2 };
const check = (overrides, checks) => verifyRequiredJobs({ ...run, ...overrides }, checks, sha);

test('requires the newest CI workflow on the exact SHA and ignores other workflows', () => {
  const newer = { ...run, id: 102, run_number: 44, status: 'queued', conclusion: null };
  assert.equal(latestCiRun([
    newer,
    run,
    { ...run, run_number: 45, head_sha: 'b'.repeat(40) },
    { ...run, run_number: 46, path: '.github/workflows/release-installer.yml' },
  ], sha), newer);
  assert.throws(() => verifyRequiredJobs(newer, jobs, sha), /queued/);
  assert.throws(() => latestCiRun([run], 'b'.repeat(40)), /Không tìm thấy lượt CI/);
});

test('latest failed, pending or skipped job overrides its earlier successful check', () => {
  for (const [status, conclusion] of [
    ['completed', 'failure'], ['in_progress', null], ['queued', null], ['completed', 'skipped'],
  ]) {
    const checks = [{ ...retry, status, conclusion }, ...jobs];
    assert.throws(() => check({}, checks), new RegExp('build-test \\((' + (conclusion ?? status) + ')\\)'));
    assert.throws(() => check({}, [...checks].reverse()), /build-test/);
  }
});

test('if a job is absent, evidence from another run or SHA cannot satisfy it', () => {
  assert.throws(() => check({}, [...jobs.slice(1), { ...jobs[0], run_id: 99 }]), /build-test \(thiếu\)/);
  assert.throws(() => check({}, [...jobs.slice(1), { ...jobs[0], head_sha: 'b'.repeat(40) }]), /build-test \(thiếu\)/);
});

test('rejects an incomplete workflow even when earlier attempts had six successful jobs', () => {
  assert.throws(() => check({ status: 'in_progress', conclusion: null }, jobs), /in_progress/);
  assert.throws(() => check({ conclusion: 'cancelled' }, jobs), /cancelled/);
});

test('accepts all six successful latest checks, including an unaffected job from a partial rerun', () => {
  assert.doesNotThrow(() => check({}, [retry, ...jobs]));
});

test('uses the newest check ID within a single attempt', () => {
  assert.throws(() => check({}, [{ ...retry, id: 11, conclusion: 'failure' }, ...jobs, retry]), /build-test \(failure\)/);
});

test('rejects inconsistent run-attempt data or a wrong workflow', () => {
  assert.throws(() => check({}, [...jobs, { ...retry, run_attempt: 3 }]), /không nhất quán/);
  assert.throws(() => check({ path: '.github/workflows/other.yml' }, jobs), /không khớp/);
});
