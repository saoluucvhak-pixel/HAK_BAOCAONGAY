// BC-08: quy đổi khối lượng KG → tấn (÷1000) cho mọi định dạng số hiện có, làm tròn xuống 1.000 đồng theo công thức hiện hành; không đổi công thức.
// Mọi số kỳ vọng tính tay.
import assert from 'node:assert/strict';
import { computeHoTroOrTroGia, computeNhapKeo } from '../src/services/report-service.js';
import { parseNum } from '../src/utils/number-utils.js';
import { dateKey } from '../src/utils/date-utils.js';

const dm = [{ 'Hình thức': 'Cuối tháng', 'Nguồn gốc': 'D3', 'Hỗ trợ': '10000', 'Ngày bắt đầu': '', 'Ngày kết thúc': '' }];
const phieu = (kg, so) => ({ So_CT: so, 'Ngày cân 1': '2026-09-10', 'Giờ cân 1': '08:00:00', 'KL hàng (KG)': kg, NG: 'D3', ĐL: 'X', 'Cân lần 1': '0' });
// [chuỗi KG, tấn kỳ vọng]
const cases = [['12500', 12.5], ['12.500', 12.5], ['12,500', 12.5], ['12500.5', 12.5005], ['1.234.567', 1234.567], ['0', 0], ['500', 0.5], [' 7 000 ', 7], [20000, 20], ['', 0]];
const rows = cases.map(([kg], i) => phieu(kg, 'S' + i));
const result = computeHoTroOrTroGia(rows, dm, dateKey('2026-09-01'), dateKey('2026-09-30'), 'Cuối tháng', 'Tiền hỗ trợ');
assert.equal(result.rows.length, cases.length);
const bySo = new Map(result.rows.map((row) => [row.So_CT, row]));
for (const [index, [kg, ton]] of cases.entries()) {
  const row = bySo.get('S' + index);
  assert(Math.abs(row['Khối lượng_Tấn'] - ton) < 1e-9, `KG ${JSON.stringify(kg)} → ${row['Khối lượng_Tấn']} tấn (kỳ vọng ${ton})`);
  // Công thức hiện hành: tiền = làm tròn XUỐNG 1.000 đ của (hỗ trợ × tấn).
  assert.equal(row['Tiền hỗ trợ'], Math.floor(10000 * ton / 1000 + 1e-9) * 1000, 'tiền hỗ trợ theo công thức hiện hành cho ' + JSON.stringify(kg));
}
assert(Math.abs(result.totalKL - cases.reduce((sum, [, ton]) => sum + ton, 0)) < 1e-9, 'tổng tấn = tổng từng dòng');
// Nhập keo giữ đơn vị KG — chỉ báo cáo hỗ trợ/trợ giá đổi sang tấn.
const nk = computeNhapKeo([{ ...phieu('12.500', 'N1'), 'Thành tiền': '100000' }], dateKey('2026-09-01'), dateKey('2026-09-30'));
assert.equal(nk.rows[0]['KL hàng (KG)'], 12500, 'Nhập keo giữ đơn vị KG (đã đọc số theo cách chung), không tự đổi sang tấn');
assert.equal(parseNum('12.500'), 12500); assert.equal(parseNum('12,500'), 12500, 'cùng cách đọc số với các báo cáo khác');
console.log('PASS: quy đổi KG→tấn (BC-08): ' + cases.length + ' định dạng số, công thức làm tròn hiện hành, tổng khớp, Nhập keo giữ KG.');
