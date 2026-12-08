import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const workflowPath = '.github/workflows/ci.yml';
const requiredJobs = [
  'build-test',
  'desktop-security-tests',
  'desktop-windows-tests',
  'desktop-upgrade-tests',
  'desktop-production-equivalent-upgrade',
  'desktop-production-mode-install',
];
const successful = check => check.status === 'completed' && check.conclusion === 'success';

export function latestCiRun(runs, sha) {
  const matching = runs.filter(run => run.head_sha === sha && run.path === workflowPath);
  if (!matching.length) throw new Error('Không tìm thấy lượt CI trên commit ' + sha + '.');
  if (matching.some(run => !Number.isSafeInteger(run.run_number) || !Number.isSafeInteger(run.id))) {
    throw new Error('Lượt CI thiếu định danh để xác định lượt mới nhất.');
  }
  return matching.sort((a, b) => b.run_number - a.run_number || b.id - a.id)[0];
}

export function verifyRequiredJobs(run, jobs, sha) {
  if (run.head_sha !== sha || run.path !== workflowPath || !Number.isSafeInteger(run.run_attempt)) {
    throw new Error('Lượt CI không khớp commit hoặc thiếu số lần chạy.');
  }
  const latestJobs = new Map();
  for (const job of jobs) {
    if (job.head_sha !== sha || job.run_id !== run.id || !requiredJobs.includes(job.name)) continue;
    if (!Number.isSafeInteger(job.run_attempt) || !Number.isSafeInteger(job.id) || job.run_attempt > run.run_attempt) {
      throw new Error('Bằng chứng lượt chạy không nhất quán cho ' + job.name + '.');
    }
    const previous = latestJobs.get(job.name);
    if (!previous || job.run_attempt > previous.run_attempt ||
        (job.run_attempt === previous.run_attempt && job.id > previous.id)) {
      latestJobs.set(job.name, job);
    }
  }
  const failures = requiredJobs.flatMap(name => {
    const job = latestJobs.get(name);
    return job && successful(job) ? [] : [name + ' (' + (job ? job.conclusion ?? job.status : 'thiếu') + ')'];
  });
  if (!successful(run) || failures.length) {
    throw new Error('CI #' + run.id + '/' + run.run_attempt + ' trên ' + sha +
      ' chưa đạt: lượt chạy ' + (run.conclusion ?? run.status) +
      (failures.length ? '; ' + failures.join(', ') : '') + '.');
  }
}

function request(endpoint, collection) {
  const args = ['api'];
  if (collection) args.push('--paginate', '--jq', '.');
  const output = execFileSync('gh', [...args, endpoint], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  if (!collection) return JSON.parse(output);
  const pages = output.trim().split(/\r?\n/).map(page => JSON.parse(page));
  if (pages.some(page => !Array.isArray(page[collection]))) {
    throw new Error('GitHub trả về danh sách ' + collection + ' không hợp lệ.');
  }
  return pages.flatMap(page => page[collection]);
}

function verifyReleaseCi(repo, sha) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo ?? '') || !/^[a-f0-9]{40}$/.test(sha ?? '')) {
    throw new Error('Thiếu repository hoặc SHA GitHub Actions hợp lệ.');
  }
  const source = 'repos/' + repo;
  const runs = request(source + '/actions/workflows/ci.yml/runs?head_sha=' + sha + '&per_page=100', 'workflow_runs');
  const checks = request(source + '/commits/' + sha + '/check-runs?filter=all&per_page=100', 'check_runs');
  const ids = new Set(runs.map(run => run.id));
  const actionsPrefix = 'https://github.com/' + repo + '/actions/runs/';
  for (const check of checks) {
    if (check.head_sha !== sha || check.app?.slug !== 'github-actions' || !requiredJobs.includes(check.name) ||
        !check.details_url?.startsWith(actionsPrefix)) continue;
    const runId = check.details_url.slice(actionsPrefix.length).match(/^(\d+)\/job\/\d+$/)?.[1];
    if (runId) ids.add(Number(runId));
  }
  // A new run can appear in commit check-runs before GitHub indexes it in workflow runs.
  const run = latestCiRun([...ids].map(id => request(source + '/actions/runs/' + id)), sha);
  const runUrl = source + '/actions/runs/' + run.id;
  const jobs = request(runUrl + '/jobs?filter=all&per_page=100', 'jobs');
  verifyRequiredJobs(run, jobs, sha);
  const confirmedRun = request(runUrl);
  if (confirmedRun.id !== run.id || confirmedRun.run_attempt !== run.run_attempt) {
    throw new Error('CI được chạy lại trong lúc xác minh. Xác minh lại trước khi phát hành.');
  }
  verifyRequiredJobs(confirmedRun, jobs, sha);
  console.log('Đủ 6 job CI thành công trên ' + sha + ' (run ' + run.id + ', attempt ' + run.run_attempt + ').');
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    verifyReleaseCi(process.env.GITHUB_REPOSITORY, process.env.GITHUB_SHA);
  } catch (error) {
    console.error('Không thể phát hành: ' + error.message);
    process.exitCode = 1;
  }
}
