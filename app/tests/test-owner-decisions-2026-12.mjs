// Các sửa nghiệp vụ chủ repo duyệt ngày 13/12/2026 (PR #64): mỗi điểm một nhóm kiểm thử, số kỳ vọng tính tay.
//  2. Xe chờ: tách giờ/phút/giây từ tổng số giây nguyên (không còn "0 phút 60 giây").
//  3. Tổng hợp nhập–xuất–thanh toán: gộp theo ngày thật (dateKey), hai cách ghi của cùng một ngày là một dòng.
//  4a. Hoa hồng đại lý: tiêu đề cột khối lượng là "Khối lượng (tấn)".
//  5. Nhập Excel khoản vay: ngày dạng chữ đọc dd/MM/yyyy; ô ngày thật (worker đã đổi sang ISO) giữ nguyên.
//  6. TNCN hỗ trợ tài xế: khấu trừ 10% khi tổng tiền TỪ 2.000.000 trở lên.
// Chạy: node tests/test-owner-decisions-2026-12.mjs
import { computeXeCho1h, computeTongHopNgay, computeTongHopHoTro } from '../src/services/report-service.js';
import { HOAHONG_COLS } from '../src/constants/columns.js';
import { parseImportRows, validateLoan } from '../src/services/loan-model.js';
import { dateKey } from '../src/utils/date-utils.js';

let pass = 0, fail = 0;
const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'OK   ' : 'FAIL ') + n + (ok || x === undefined ? '' : '  [' + JSON.stringify(x) + ']')); };

// ---- 2. Xe chờ ----
const xe = (ct, g1, g2, d2 = '2026-06-10') => ({ So_CT: ct, 'Ngày cân 1': '2026-06-10', 'Giờ cân 1': g1, 'Ngày cân 2': d2, 'Giờ cân 2': g2 });
const xeRows = computeXeCho1h([
  xe('A', '08:00:00', '09:01:00'),   // 61 phút: cách cũ ra "1 giờ 0 phút 60 giây"
  xe('B', '07:00:00', '09:30:45'),   // 2 giờ 30 phút 45 giây
  xe('C', '08:00:00', '09:00:00'),   // đúng 1 giờ: không vào bảng (> 1 giờ)
  xe('D', '23:30:00', '01:00:01', '2026-06-11'), // qua nửa đêm: 1 giờ 30 phút 1 giây
]);
const tg = Object.fromEntries(xeRows.map((r) => [r.So_CT, r['Thời gian chờ']]));
check('Xe chờ 61 phút = "1 giờ 1 phút 0 giây"', tg.A === '1 giờ 1 phút 0 giây', tg.A);
check('Xe chờ 2:30:45', tg.B === '2 giờ 30 phút 45 giây', tg.B);
check('Xe chờ đúng 1 giờ không vào bảng', !('C' in tg), Object.keys(tg));
check('Xe chờ qua nửa đêm', tg.D === '1 giờ 30 phút 1 giây', tg.D);
check('Không dòng nào có "60 giây" hay "60 phút"', xeRows.every((r) => !/\b60 (giây|phút)/.test(r['Thời gian chờ'])));
// Quét rộng: mọi khoảng 61..600 phút ra giây = 0 và phút < 60.
let sweepOk = true;
for (let m = 61; m <= 600; m++) {
  const h2 = Math.floor((8 * 60 + m) / 60), mi2 = (8 * 60 + m) % 60;
  const r = computeXeCho1h([xe('S', '08:00:00', (h2 < 10 ? '0' : '') + h2 + ':' + (mi2 < 10 ? '0' : '') + mi2 + ':00')])[0];
  const want = Math.floor(m / 60) + ' giờ ' + (m % 60) + ' phút 0 giây';
  if (!r || r['Thời gian chờ'] !== want) { sweepOk = false; console.log('  lệch ở', m, r && r['Thời gian chờ']); break; }
}
check('Quét 61..600 phút: giờ/phút đúng, giây = 0', sweepOk);

// ---- 3. Tổng hợp theo ngày thật ----
const pc = [
  { So_CT: 'P1', 'Ngày cân 1': '2026-06-15', 'KL hàng (KG)': '10000', 'Thành tiền': '10000000', 'ĐL': 'DT', 'NG': 'D1' },
  { So_CT: 'P2', 'Ngày cân 1': '6/15/2026', 'KL hàng (KG)': '5000', 'Thành tiền': '5000000', 'ĐL': 'DT', 'NG': 'D1' },
  { So_CT: 'P3', 'Ngày cân 1': '2026-06-16', 'KL hàng (KG)': '2000', 'Thành tiền': '2000000', 'ĐL': 'QT', 'NG': 'D2' },
];
const bySoCT = Object.fromEntries(pc.map((r) => [r.So_CT, r]));
const dntt = [
  { 'Số CT': 'P1', 'Ngày thanh toán': '6/16/2026', 'Khối lượng': '10', 'Thành tiền': '10000000' },
  { 'Số CT': 'P3', 'Ngày thanh toán': '2026-06-16', 'Khối lượng': '2', 'Thành tiền': '2000000' },
];
const th = computeTongHopNgay(pc, dntt, bySoCT, dateKey('2026-06-01'), dateKey('2026-06-30'));
const thRows = th.rows || th;
check('Tổng hợp: 2 ngày → 2 dòng (không tách 15/6 hai cách ghi)', thRows.length === 2, thRows.map((r) => r['Ngày']));
const d15 = thRows.find((r) => dateKey(r['Ngày']) === 20260615), d16 = thRows.find((r) => dateKey(r['Ngày']) === 20260616);
check('15/6: khối lượng nhập 15 tấn, giá trị 15.000.000', d15 && Math.abs(d15['Khối lượng nhập'] - 15) < 1e-9 && d15['Giá trị nhập'] === 15000000, d15);
check('15/6: tách ĐL DT = 15 tấn', d15 && Math.abs(d15['NHAP_DL.DT'] - 15) < 1e-9, d15);
check('16/6: thanh toán hai cách ghi gộp 12 tấn, 12.000.000', d16 && Math.abs(d16['Khối lượng thanh toán'] - 12) < 1e-9 && d16['Giá trị thanh toán'] === 12000000, d16);
check('Thứ tự dòng theo ngày tăng dần', thRows.length === 2 && dateKey(thRows[0]['Ngày']) < dateKey(thRows[1]['Ngày']));

// ---- 4a. Tiêu đề cột hoa hồng ----
const klCol = HOAHONG_COLS.find((c) => c[0] === 'Khối lượng thanh toán');
check('Hoa hồng: cột khối lượng ghi "Khối lượng (tấn)"', klCol && klCol[1] === 'Khối lượng (tấn)', klCol);
check('Hoa hồng: không còn nhãn "(KG)"', !HOAHONG_COLS.some((c) => /\(KG\)/i.test(c[1])));

// ---- 5. Nhập Excel khoản vay ----
const imp = parseImportRows([
  { 'Ngày hạch toán': '05/12/2026', 'Ngày chứng từ': '1/2/2026', 'Tổng tiền vay': 1000000 },
  { 'Ngày hạch toán': '2026-03-04', 'Ngày chứng từ': '', 'Tổng tiền vay': 2000000 },   // ô ngày thật (worker đổi sẵn ISO)
  { 'Ngày hạch toán': '25/12/2026', 'Ngày chứng từ': 'PC-01', 'Tổng tiền vay': 3000000 },
  { 'Ngày hạch toán': '31/02/2026', 'Ngày chứng từ': '', 'Tổng tiền vay': 4000000 },  // ngày không có thật
], 'thvay');
check('Nhập file: "05/12/2026" = 5 tháng 12', imp.values[0] && imp.values[0].ngayHachToan === '2026-12-05', imp.values[0]);
check('Nhập file: Ngày chứng từ "1/2/2026" = 1 tháng 2', imp.values[0] && imp.values[0].ngayChungTu === '2026-02-01', imp.values[0]);
check('Nhập file: ô ngày thật ISO giữ nguyên', imp.values[1] && imp.values[1].ngayHachToan === '2026-03-04', imp.values[1]);
check('Nhập file: "25/12/2026" vẫn đúng', imp.values[2] && imp.values[2].ngayHachToan === '2026-12-25', imp.values[2]);
check('Nhập file: Ngày chứng từ dạng chữ giữ nguyên + cảnh báo', imp.values[2] && imp.values[2].ngayChungTu === 'PC-01' && imp.warnings.length === 1, imp.warnings);
check('Nhập file: 31/02 báo lỗi, không thêm', imp.values.length === 3 && imp.errors.length === 1, imp.errors);
const stored = validateLoan({ ngayHachToan: '2026-12-05', ngayChungTu: '', tongTienVay: 5 });
check('Dữ liệu đã lưu (ISO) đọc như cũ', stored.ok && stored.value.ngayHachToan === '2026-12-05', stored);

// ---- 6. TNCN ----
const ht = (bs, tien) => ({ 'Biển số 1': bs, 'Ngày cân 1': '2026-06-10', 'Khối lượng_Tấn': 1, 'Hỗ trợ': tien, 'Tiền hỗ trợ': tien });
const tncn = Object.fromEntries(computeTongHopHoTro([ht('A', 2000000), ht('B', 1999999), ht('C', 2000001), ht('D', 1000000), ht('D', 1000000)]).map((r) => [r['Biển số 1'], r]));
check('TNCN: đúng 2.000.000 bị khấu trừ 200.000', tncn.A['Khấu trừ thuế TNCN'] === 200000 && tncn.A['Còn thanh toán'] === 1800000, tncn.A);
check('TNCN: 1.999.999 không khấu trừ', tncn.B['Khấu trừ thuế TNCN'] === 0, tncn.B);
check('TNCN: 2.000.001 khấu trừ 200.000', tncn.C['Khấu trừ thuế TNCN'] === 200000, tncn.C);
check('TNCN: cộng dồn hai chuyến đủ 2.000.000 bị khấu trừ', tncn.D['Khấu trừ thuế TNCN'] === 200000, tncn.D);

console.log(`\n${pass} OK, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
