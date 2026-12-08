// Ghi BUILD_INFO.json của bản dựng bàn giao và kiểm tra điều kiện nguồn gốc TRƯỚC khi bộ cài được tải lên:
//   - SHA nguồn của bản dựng = commit đang checkout (và = GITHUB_SHA khi chạy trong Actions);
//   - chính sách giấy phép: qa=false, khóa công khai là khóa HAK chính thức (hoặc HAK_EXPECTED_PUBLIC_KEY_X), Recovery HAKR1 tắt;
//   - không có biến môi trường QA nào được đặt trong bản dựng;
//   - bộ cài .exe có SHA-256 khớp SHA256SUMS.txt.
// Dùng: node scripts/write-build-info.mjs <thư mục release>   (chạy từ desktop-app/)
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const OFFICIAL_KEY_X = 'aS9Vy_CfraLPjzI_TEcJWjDoccAnhxdN_E54iPQOE_E';
const root = fileURLToPath(new URL('../', import.meta.url));
const releaseDir = path.resolve(process.argv[2] || path.join(root, 'release'));
const fail = (message) => { console.error('BUILD_INFO: ' + message); process.exit(1); };

const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
if (process.env.GITHUB_SHA && process.env.GITHUB_SHA !== head) fail(`SHA nguồn (${head}) khác GITHUB_SHA (${process.env.GITHUB_SHA}).`);
const dirty = execFileSync('git', ['status', '--porcelain', '--untracked-files=no'], { cwd: root, encoding: 'utf8' })
  .split('\n').filter((line) => line.trim() && !/(^|\s)desktop-app\/(release|build)\//.test(line));
if (dirty.length && !(process.env.HAK_BUILD_INFO_ALLOW_DIRTY === '1' && process.env.GITHUB_ACTIONS !== 'true')) fail('Cây mã nguồn có thay đổi chưa commit: ' + dirty.join('; '));

const policy = JSON.parse(readFileSync(path.join(root, 'build', 'license-policy.json'), 'utf8'));
const expectedX = process.env.HAK_EXPECTED_PUBLIC_KEY_X || OFFICIAL_KEY_X;
if (policy.qa !== false) fail('Chính sách bản dựng bàn giao phải có qa=false.');
if (policy.publicKey !== expectedX) fail('Khóa công khai của bản dựng không phải khóa HAK chính thức.');
if (policy.recovery !== false) fail('Recovery HAKR1 phải TẮT trong bản dựng ứng viên chưa được phê duyệt.');
for (const name of Object.keys(process.env)) {
  if (/^HAK_QA_/.test(name) || name === 'HAK_LICENSE_QA') fail('Biến môi trường QA có mặt trong bản dựng bàn giao: ' + name);
}

const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
const installers = readdirSync(releaseDir).filter((name) => name.toLowerCase().endsWith('.exe'));
if (installers.length !== 1) fail(`Cần đúng một bộ cài .exe, thấy ${installers.length}.`);
const file = path.join(releaseDir, installers[0]);
const sha256 = createHash('sha256').update(readFileSync(file)).digest('hex');
const sums = readFileSync(path.join(releaseDir, 'SHA256SUMS.txt'), 'utf8').toLowerCase();
if (!sums.includes(sha256)) fail('SHA-256 của bộ cài không có trong SHA256SUMS.txt.');

const published = process.env.HAK_PUBLISH_RELEASE === 'true';
const info = {
  product: 'Báo cáo ngày HAK', productId: 'com.hakgroup.baocaongay', version: pkg.version,
  commit: head, ref: process.env.GITHUB_REF || null, runId: process.env.GITHUB_RUN_ID || null, runAttempt: process.env.GITHUB_RUN_ATTEMPT || null,
  installer: { file: installers[0], bytes: readFileSync(file).length, sha256 },
  policy: { qa: policy.qa, publicKeyX: policy.publicKey, recovery: policy.recovery },
  checks: { sourceShaMatches: true, officialPublicKey: policy.publicKey === OFFICIAL_KEY_X, noQaEnvironment: true, recoveryOff: true },
  signing: 'Authenticode: xem INSTALLER_SECURITY.json (chưa ký nếu NotSigned)',
  published: published,
  note: published
    ? 'Bản phát hành Stable nội bộ (publish=true) dựng từ commit đã qua CI xanh. Chưa ký Authenticode nếu INSTALLER_SECURITY.json ghi NotSigned.'
    : 'Bản dựng ứng viên (publish=false): không phải bản phát hành. Quyền tag/ký/publish do chủ sở hữu cấp từng lần.',
};
writeFileSync(path.join(releaseDir, 'BUILD_INFO.json'), JSON.stringify(info, null, 2) + '\n');
console.log('BUILD_INFO.json ghi tại ' + releaseDir + ' — ' + installers[0] + ' ' + sha256);
