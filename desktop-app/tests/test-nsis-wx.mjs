// TC-27 — Build NSIS với -WX: cảnh báo của NSIS là lỗi.
// Kiểm ba tầng, không nới điều kiện:
//  1) Cấu hình: build.nsis.warningsAsErrors === true; installer.nsh không tắt cảnh báo (!pragma warning / !warning bị cấm).
//  2) Mã trình dựng đang dùng: electron-builder đã cài (app-builder-lib) truyền "-WX" cho makensis khi warningsAsErrors khác false.
//  3) Nhật ký dựng THẬT (bước `npm run dist` trên CI Windows): đã dựng target=nsis, không có dòng cảnh báo nào trong đoạn dựng NSIS.
// Chạy trên CI sau bước đóng gói: node desktop-app/tests/test-nsis-wx.mjs <đường dẫn nhật ký dựng>
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const logFile = process.argv[2];
assert(logFile && existsSync(logFile), 'Cần đường dẫn nhật ký dựng electron-builder (tham số 1).');

const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
assert.equal(pkg.build.nsis.warningsAsErrors, true, 'build.nsis.warningsAsErrors phải là true');
assert(pkg.build.win.target.some((target) => (typeof target === 'string' ? target : target.target) === 'nsis'), 'đích dựng Windows phải là nsis');
const include = path.join(root, pkg.build.nsis.include);
const script = readFileSync(include, 'utf8');
for (const [index, line] of script.split(/\r?\n/).entries())
  assert.doesNotMatch(line, /^\s*!(pragma\s+warning|warning)\b/i, 'installer.nsh dòng ' + (index + 1) + ' tắt hoặc phát cảnh báo NSIS: ' + line.trim());

const targetSource = path.join(root, 'node_modules', 'app-builder-lib', 'out', 'targets', 'nsis', 'NsisTarget.js');
assert(existsSync(targetSource), 'Chưa cài electron-builder (thiếu ' + targetSource + ').');
assert.match(readFileSync(targetSource, 'utf8'), /warningsAsErrors\s*===\s*false\s*\?\s*\[\]\s*:\s*\[\s*["']-WX["']\s*\]/, 'electron-builder phải truyền -WX khi warningsAsErrors khác false');

const lines = readFileSync(logFile, 'utf8').split(/\r?\n/).map((line) => line.replace(/^\d{4}-\d\d-\d\dT[\d:.]+Z\s?/, ''));
const start = lines.findIndex((line) => /building\s+target=nsis\b/.test(line));
assert(start >= 0, 'Nhật ký không có dòng "building target=nsis": bộ cài NSIS chưa được dựng.');
let end = lines.findIndex((line, index) => index > start && /building block map/.test(line));
assert(end > start, 'Nhật ký không có "building block map" sau khi dựng NSIS: dựng chưa hoàn tất.');
const segment = lines.slice(start, end + 1);
const warnings = segment.filter((line) => /warning/i.test(line));
assert.deepEqual(warnings, [], 'Đoạn dựng NSIS có cảnh báo:\n' + warnings.join('\n'));
assert(segment.some((line) => /Setup .*\.exe/.test(line)), 'Không thấy tên bộ cài trong đoạn dựng NSIS.');
console.log('PASS: TC-27 — cấu hình warningsAsErrors=true, installer.nsh không tắt cảnh báo, electron-builder truyền -WX, nhật ký dựng NSIS thật ' + segment.length + ' dòng không có cảnh báo.');
