// P0-A3: tăng cứng workflow — không nội suy `${{ inputs.* }}` trực tiếp trong khối `run:` (chống tiêm lệnh), quyền top-level rỗng, CI tự hủy lượt cũ.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const read = (name) => readFileSync(fileURLToPath(new URL('../../.github/workflows/' + name, import.meta.url)), 'utf8');
const release = read('release-installer.yml');
const ci = read('ci.yml');

// 1) Không còn ${{ inputs.* }} (hoặc github.event.*/head_ref) ở dòng thuộc khối run. Chỉ cho phép ở: điều kiện `if:`, `runs-on:`, và gán `KEY: ${{ ... }}` (env/with).
const bad = [];
release.split('\n').forEach((line, index) => {
  const trimmed = line.trim();
  if (trimmed.startsWith('if:') || trimmed.startsWith('runs-on:') || /^[A-Za-z_][A-Za-z0-9_]*:\s*\$\{\{/.test(trimmed)) return;
  if (/\$\{\{\s*(inputs\.|github\.event\.|github\.head_ref)/.test(line)) bad.push((index + 1) + ': ' + trimmed.slice(0, 110));
});
assert.deepEqual(bad, [], 'release-installer.yml còn nội suy trực tiếp trong khối run:\n' + bad.join('\n'));
assert(/\$env:HAK_IN_CANDIDATE_SHA256/.test(release) && /HAK_IN_CANDIDATE_SHA256:\s*\$\{\{ inputs\.candidate_sha256 \}\}/.test(release), 'đầu vào phải đi qua biến env HAK_IN_*');

// 2) Quyền top-level rỗng; mỗi job tự khai quyền tối thiểu.
assert(/^permissions:\s*\{\}\s*$/m.test(release), 'release-installer.yml phải có permissions: {} ở cấp top-level');
const jobsPart = release.slice(release.indexOf('\njobs:'));
const jobNames = [...jobsPart.matchAll(/^  ([a-z][a-z0-9-]*):\s*$/gm)].map((match) => match[1]);
assert(jobNames.length >= 3, 'phải có các job: ' + jobNames.join(','));
for (const [index, name] of jobNames.entries()) {
  const start = jobsPart.indexOf('\n  ' + name + ':');
  const end = index + 1 < jobNames.length ? jobsPart.indexOf('\n  ' + jobNames[index + 1] + ':') : jobsPart.length;
  assert(/^    permissions:/m.test(jobsPart.slice(start, end)), 'job ' + name + ' phải khai permissions riêng (top-level rỗng)');
}

// 3) CI: concurrency hủy lượt cũ trên nhánh/PR, không hủy trên main.
assert(/^concurrency:\s*\n\s+group:.*\$\{\{ github\.ref \}\}/m.test(ci), 'ci.yml phải có concurrency theo github.ref');
assert(/cancel-in-progress:\s*\$\{\{ github\.ref != 'refs\/heads\/main' \}\}/.test(ci), 'cancel-in-progress chỉ cho nhánh/PR, không cho main');
// 4) Artifact chỉ giữ tối đa 7 ngày (tiết kiệm dung lượng; bản phát hành nằm trong release, không phụ thuộc artifact).
for (const [name, text] of [['ci.yml', ci], ['release-installer.yml', release]]) {
  const days = [...text.matchAll(/retention-days:\s*(\d+)/g)].map((m) => Number(m[1]));
  assert(days.length > 0 && days.every((d) => d >= 1 && d <= 7), name + ': retention-days phải trong 1..7, thấy ' + days.join(','));
}
console.log('PASS: workflow tăng cứng — không nội suy inputs trong run:, permissions top-level rỗng + quyền riêng từng job (' + jobNames.join(', ') + '), CI concurrency.');
