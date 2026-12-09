// Hồi quy: nơi lập mẫu 02/TNDN cấu hình được (mặc định Đà Nẵng), không còn gõ cứng trong bank-forms.js.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULT_NOI_LAP, normalizeNoiLap, ngayLapLabel } from '../src/utils/noi-lap.js';
const day = new Date(2026, 5, 9);
assert.equal(ngayLapLabel(undefined, day), 'Đà Nẵng, ngày 09 tháng 06 năm 2026', 'mặc định giữ nguyên đầu ra cũ (golden)');
assert.equal(ngayLapLabel('Quảng Nam', day), 'Quảng Nam, ngày 09 tháng 06 năm 2026');
assert.equal(ngayLapLabel('  Quế   Sơn ', day), 'Quế Sơn, ngày 09 tháng 06 năm 2026', 'gọn khoảng trắng');
for (const empty of ['', '   ', null, undefined]) assert.equal(normalizeNoiLap(empty), DEFAULT_NOI_LAP);
assert.equal(normalizeNoiLap('x'.repeat(200)).length, 60);
const src = readFileSync(new URL('../src/services/export/bank-forms.js', import.meta.url), 'utf8');
assert.ok(!/bankModalNgayLabel\('Đà Nẵng'\)/.test(src), 'không còn gõ cứng Đà Nẵng ở Excel/PDF 02/TNDN');
assert.equal((src.match(/bankModalNgayLabel\(info\.noiLap\)/g) || []).length, 2, 'cả Excel và PDF dùng info.noiLap');
assert.ok(/noiLap: normalizeNoiLap\(\(\$\('#bankNoiLap'\) \|\| \{\}\)\.value\)/.test(src) && /if \(noiLapInput\) noiLapInput\.value = normalizeNoiLap\(info\.noiLap\)/.test(src), 'form đọc/ghi noiLap, bảo vệ null');
const wo = readFileSync(new URL('../src/services/export/wo-form.js', import.meta.url), 'utf8');
assert.ok(/from '\.\.\/\.\.\/utils\/noi-lap\.js'/.test(wo) && !/'Đà Nẵng'/.test(wo), 'wo-form dùng chung noi-lap.js, không gõ cứng');
assert.ok(/id="bankNoiLap"/.test(readFileSync(new URL('../index.html', import.meta.url), 'utf8')), 'modal có ô Nơi lập');
console.log('PASS: nơi lập 02/TNDN cấu hình được, mặc định Đà Nẵng.');
