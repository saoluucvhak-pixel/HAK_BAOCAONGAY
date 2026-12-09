// P1-B6: computePhieuNhapKho nhóm theo ngày chuẩn hóa — cùng ngày khác định dạng chuỗi không được sinh trùng "Số CT".
import assert from 'node:assert/strict';
import { computePhieuNhapKho } from '../src/services/report-service.js';
import { dateKey } from '../src/utils/date-utils.js';

const K = (iso) => dateKey(iso);
// Cùng ngày 10/06/2026 viết ba kiểu; dòng đầu tiên là kiểu "6/10/2026".
const rows = [
  { 'Ngày cân 1': '6/10/2026', 'KL hàng (KG)': '2000', 'Thành tiền': '4000000' },
  { 'Ngày cân 1': '2026-06-10', 'KL hàng (KG)': '1000', 'Thành tiền': '2000000' },
  { 'Ngày cân 1': '2026-06-10 07:30', 'KL hàng (KG)': '500', 'Thành tiền': '1000000' },
  { 'Ngày cân 1': '2026-06-09', 'KL hàng (KG)': '500', 'Thành tiền': '1000000' },
];
const snapshot = JSON.parse(JSON.stringify(rows));
const out = computePhieuNhapKho(rows, K('2026-06-01'), K('2026-06-30'));
assert.deepEqual(out.rows.map((r) => r['Số CT']), ['202606_9', '202606_10'], 'mỗi ngày đúng một Số CT, không trùng');
assert.equal(new Set(out.rows.map((r) => r['Số CT'])).size, out.rows.length, 'Số CT duy nhất');
assert.equal(out.rows.length, 2);
assert.equal(out.rows[1]['Ngày nhập kho'], '6/10/2026', 'ngày hiển thị là của dòng đầu tiên trong nhóm');
assert.equal(out.rows[1]['Khối lượng'], 3.5, '2000+1000+500 kg = 3,5 tấn gộp một dòng');
assert.equal(out.rows[1]['Thành tiền'], 7000000);
assert.equal(out.rows[1]['Đơn giá thanh toán'], 2000000);
assert.deepEqual(out.rows.map((r) => r.STT), [1, 2]);
assert.equal(out.totalKL, 4); assert.equal(out.totalTT, 8000000);
assert.deepEqual(rows, snapshot, 'không sửa dữ liệu đầu vào');
// Sắp theo ngày chuẩn hóa, không theo chuỗi: "9/1/2026" (Sep 1) đứng sau "2026-03-05".
const sorted = computePhieuNhapKho([{ 'Ngày cân 1': '9/1/2026', 'KL hàng (KG)': '1000', 'Thành tiền': '1' }, { 'Ngày cân 1': '2026-03-05', 'KL hàng (KG)': '1000', 'Thành tiền': '1' }], null, null);
assert.deepEqual(sorted.rows.map((r) => r['Số CT']), ['202603_5', '202609_1']);
// Ngày không parse được bị loại bởi inDateRange (hành vi cũ, giữ nguyên) và không làm hỏng các nhóm khác.
const bad = computePhieuNhapKho([{ 'Ngày cân 1': 'abc', 'KL hàng (KG)': '1000', 'Thành tiền': '5' }, { 'Ngày cân 1': 'abc', 'KL hàng (KG)': '1000', 'Thành tiền': '5' }, { 'Ngày cân 1': '2026-06-01', 'KL hàng (KG)': '1000', 'Thành tiền': '5' }], null, null);
assert.equal(bad.rows.length, 1, 'dòng "abc" bị loại như trước, chỉ còn ngày hợp lệ');
assert.equal(bad.rows[0]['Số CT'], '202606_1');
console.log('PASS: Phiếu nhập kho — nhóm theo ngày chuẩn hóa: cùng ngày khác định dạng gộp một dòng, Số CT không trùng, ngày hiển thị của dòng đầu nhóm.');
