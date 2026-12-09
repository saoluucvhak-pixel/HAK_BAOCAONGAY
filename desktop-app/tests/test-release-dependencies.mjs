// CI chỉ được tải từ release những bản installer còn tồn tại. Các release cũ (1.0.0-2, 2.6.1-27.1, 2.7.0-44.1, ...) đã bị gỡ và không khôi phục được,
// nên ci.yml KHÔNG được phụ thuộc vào chúng nữa; nếu thêm phụ thuộc mới vào release, phải cập nhật danh sách dưới đây VÀ giữ release đó (không xóa).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const KEEP = new Set(['installer-v2.7.1-83.1']);          // release mà CI đang tải: KHÔNG xóa
const REMOVED = ['installer-v1.0.0-2', 'installer-v2.6.1-27.1', 'installer-v2.7.0-44.1', 'installer-v2.7.1-81.1'];

const ci = readFileSync(path.join(root, '.github', 'workflows', 'ci.yml'), 'utf8');
const code = ci.split('\n').filter((line) => !/^\s*#/.test(line));
const referenced = new Set();
for (const line of code) {
  if (!/(-Tag\s|gh release|releases\/download)/.test(line)) continue;
  for (const m of line.matchAll(/installer-v\d+\.\d+\.\d+-\d+(?:\.\d+)?/g)) referenced.add(m[0]);
}
assert(referenced.size > 0, 'ci.yml còn bước xác minh bộ cài production hiện hành');
for (const tag of referenced) {
  assert(KEEP.has(tag), 'ci.yml tải release không còn tồn tại hoặc không được bảo vệ: ' + tag);
  assert(!REMOVED.includes(tag), 'release đã bị gỡ: ' + tag);
}
assert(!/windows-installer-upgrade\.mjs/.test(code.join('\n')), 'bước nâng cấp từ legacy 1.0.0 đã bỏ (không còn bộ cài gốc)');
// Nâng cấp từ bản production cũ vẫn phải được kiểm bằng các job dựng từ mã nguồn.
for (const needle of ['windows-production-equivalent-upgrade.mjs', 'desktop-production-mode-install']) assert(ci.includes(needle), 'ci.yml phải giữ: ' + needle);
// Hai tệp mã của kiểm tra legacy vẫn còn trong repo (không bị xóa), chỉ không chạy trong CI.
assert(readFileSync(path.join(root, 'app', 'tests', 'windows-installer-upgrade.mjs'), 'utf8').length > 0);
// release-installer.yml: bản nền nghiệm thu nâng cấp production là tham số, mặc định = bản production hiện hành còn trong release; không gõ cứng 2.7.0.
const rel = readFileSync(path.join(root, '.github', 'workflows', 'release-installer.yml'), 'utf8');
const relCode = rel.split('\n').filter((line) => !/^\s*#/.test(line)).join('\n');
assert(!/installer-v2\.7\.0-44\.1|3f37a64a/.test(relCode), 'release-installer.yml không còn gõ cứng release 2.7.0 đã gỡ');
assert(/base_tag:[\s\S]*?default: "installer-v2\.7\.1-83\.1"/.test(rel) && KEEP.has('installer-v2.7.1-83.1'), 'base_tag mặc định là bản production hiện hành');
assert(/base_sha256:[\s\S]*?default: "f52612b021f65ef9798d739d06f93a66a844438cb7278cbbda7f060c2257e21c"/.test(rel), 'base_sha256 mặc định khớp bộ cài 83.1');
assert(/-ExpectedProductionVersion \$env:HAK_IN_BASE_VERSION -ExpectedCandidateVersion \$env:HAK_IN_CANDIDATE_VERSION/.test(rel), 'phiên bản nền/ứng viên lấy từ input');
assert(/HAK_IN_BASE_VERSION -eq \$env:HAK_IN_CANDIDATE_VERSION/.test(rel), 'chặn base_version trùng candidate_version');
console.log('PASS: CI chỉ phụ thuộc release còn tồn tại (' + [...referenced].join(', ') + '); không còn phụ thuộc 1.0.0-2 / 2.6.1-27.1 / 2.7.0-44.1.');
