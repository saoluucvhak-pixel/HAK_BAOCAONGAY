// Ghi chú dưới nút "Lấy tồn cuối kỳ trước": nói rõ vì sao nút khóa/mở và số lấy từ đâu.
// Chạy: npm run test:forestry-opening-note
import assert from 'node:assert/strict';
import { openingNote } from '../src/services/forestry-history.js';

const helpers = { dateLabel: (iso) => iso.split('-').reverse().join('/'), displayStock: (value) => String(value).replace('.', ',') };
const note = (state) => openingNote({ from: '2026-11-01', hasHistory: false, ...state }, helpers);
const local = /lịch sử.*chỉ lưu trên máy này/i;

const withPrior = note({ prior: { closing: 125.5, to: '2026-10-31' }, hasHistory: true });
assert.match(withPrior, /31\/10\/2026/); assert.match(withPrior, /125,5 tấn/); assert.match(withPrior, local);
assert.match(withPrior, /Lấy tồn cuối kỳ trước/, 'nói rõ nút sẽ điền số này');

const withLegacy = note({ legacy: { 'Tồn đầu ngày': 40 } });
assert.match(withLegacy, /01\/11\/2026/); assert.match(withLegacy, /40 tấn/); assert.match(withLegacy, /đối chiếu/); assert.match(withLegacy, local);

const none = note({});
assert.match(none, /chưa có báo cáo kiểm lâm nào/); assert.match(none, /đang khóa/); assert.match(none, /nhập tay/); assert.match(none, local);

const noPrior = note({ hasHistory: true });
assert.match(noPrior, /kết thúc đúng ngày 31\/10\/2026/, 'nêu đúng điều kiện: báo cáo trước phải kết thúc đúng ngày liền trước kỳ này');
assert.match(noPrior, /cùng nguồn dữ liệu/, 'và cùng nguồn dữ liệu, cùng công ty');
assert.doesNotMatch(noPrior, /kết thúc trước ngày/, 'không nói sai thành "trước ngày"');
assert.match(noPrior, /đang khóa/); assert.match(noPrior, /nhập tay/); assert.match(noPrior, local);
assert.notEqual(none, noPrior, 'hai lý do khóa được phân biệt');

const noRange = openingNote({ hasHistory: false }, helpers);
assert.match(noRange, /nhập tay/, 'chưa chọn được kỳ vẫn có hướng dẫn, không lỗi');
console.log('PASS: ghi chú tồn đầu kỳ — 4 tình huống và kỳ chưa hợp lệ.');
