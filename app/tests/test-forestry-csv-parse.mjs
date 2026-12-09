// Hồi quy: csvNumber/csvDate của báo cáo kiểm lâm — số/ngày kiểu Việt Nam, ngày có giờ; không phá định dạng US.
import assert from 'node:assert/strict';
import { forestryCsvDate as d, forestryCsvNumber as n } from '../src/services/forestry-report.js';
// Số: định dạng US cũ giữ nguyên
assert.equal(n('1,234.56'), 1234.56); assert.equal(n('1,234,567'), 1234567); assert.equal(n('12.5'), 12.5); assert.equal(n('12,5'), 12.5);
assert.equal(n('1.234'), 1.234, 'một dấu chấm 3 chữ số vẫn là thập phân như trước'); assert.equal(n('50%'), 0.5); assert.equal(n('-3,5'), -3.5);
// Số: định dạng Việt Nam mới
assert.equal(n('1.234,56'), 1234.56); assert.equal(n('1.234.567'), 1234567); assert.equal(n('1.234.567,89'), 1234567.89); assert.equal(n('-1.234,5'), -1234.5);
// Số: rác vẫn NaN
for (const bad of ['abc', '', '1.2.3', '1,2,3', '12..5', '1.234,5,6']) assert.ok(Number.isNaN(n(bad)), 'NaN: ' + bad);
// Ngày
assert.equal(d('2026-06-10'), '2026-06-10'); assert.equal(d('6/10/2026'), '2026-06-10', 'mặc định Tháng/Ngày');
assert.equal(d('25/12/2026'), '2026-12-25', 'số đầu > 12 → Ngày/Tháng'); assert.equal(d('12/25/2026'), '2026-12-25');
assert.equal(d('2026-06-10 07:30'), '2026-06-10'); assert.equal(d('2026-06-10T07:30:00'), '2026-06-10'); assert.equal(d('25/12/2026 7:30'), '2026-12-25');
for (const bad of ['', 'abc', '31/02/2026', '2026-02-30', '13/13/2026']) assert.equal(d(bad), '', 'rỗng: ' + bad);
console.log('PASS: forestry csvNumber/csvDate — định dạng Việt Nam, ngày có giờ, không phá US.');
