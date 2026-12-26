// Khối lượng TÍNH BẰNG TẤN có 3 chữ số lẻ ("17,475" / "17.475" = 17,475 tấn) và hoa hồng đại lý nhiều bậc sản lượng.
// Số kỳ vọng tính tay. Chạy: node tests/test-khoi-luong-tan.mjs
import assert from 'node:assert/strict';
import { parseNum, parseTon } from '../src/utils/number-utils.js';
import { summarizeOversizeTons } from '../src/utils/data-integrity.js';
import { forestryCsvTon } from '../src/services/forestry-report.js';
import { computeThanhToan, computeTongHopNgay, computeTongHopThanhToan, computeBankTNDN, computeSoTienVay, computeXuatHang01, computeHoaHongDL } from '../src/services/report-service.js';

for (const v of ['17,475', '17.475', ' 17,475 ']) assert.equal(parseTon(v), 17.475, v);
assert.equal(parseTon('-2,500'), -2.5); assert.equal(parseTon('0,500'), 0.5);
assert.equal(parseTon('17,47'), 17.47); assert.equal(parseTon('17.5'), 17.5); assert.equal(parseTon('20'), 20); assert.equal(parseTon(17.475), 17.475);
assert.equal(parseTon('1.234,56'), 1234.56); assert.equal(parseTon('1,234.56'), 1234.56);
for (const bad of ['', null, undefined, 'abc', '12.3,4']) assert.ok(Number.isNaN(parseTon(bad)), String(bad));
// Tiền và KG không đổi cách đọc
assert.equal(parseNum('17,475'), 17475); assert.equal(parseNum('17.475'), 17475); assert.equal(parseNum('1.500'), 1500);
assert.equal(forestryCsvTon('17,475'), 17.475); assert.equal(forestryCsvTon('17.475'), 17.475); assert.equal(forestryCsvTon('1,234.56'), 1234.56);

const F = 20260601, T = 20260630;
const dn = (ct, kl, tien) => ({ 'Số CT': ct, 'Ngày thanh toán': '2026-06-10', 'Khối lượng': kl, 'Đơn giá thanh toán': '1.500.000', 'Thành tiền': tien, 'Họ tên Chủ rừng': 'A' });
const dntt = [dn('1', '17,475', '26.212.500'), dn('2', '10.250', '15.375.000')];
const pc = { 1: { 'Ngày cân 1': '2026-06-09', 'ĐL': 'DL', NG: 'D1' }, 2: { 'Ngày cân 1': '2026-06-09', 'ĐL': 'DL', NG: 'D1' } };
const near = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-9, m + ': ' + a);
const tt = computeThanhToan(dntt, pc, F, T);
near(tt.totalKL, 27.725, 'Thanh toán'); assert.equal(tt.totalTien, 41587500); assert.equal(tt.rows[0]['Đơn giá thanh toán'], 1500000);
near(computeTongHopNgay([], dntt, pc, F, T).totals['Khối lượng thanh toán'], 27.725, 'Tổng hợp ngày');
near(computeTongHopThanhToan(dntt, F, T).totalKL, 27.725, 'Tổng hợp thanh toán');
near(computeBankTNDN(dntt, pc, {}, F, T).totalSL, 27.725, '02/TNDN');
near(computeSoTienVay([], dntt, F, T).totalSoTan, 27.725, 'Sổ tiền vay');
near(computeXuatHang01([{ 'Mã hợp đồng': 'H', 'Ngày nhập': '2026-06-09', 'Khối lượng (Tấn)': '17,475' }], {}, F, T, {}).totalKL, 17.475, 'BKLS');

assert.deepEqual(summarizeOversizeTons([dn('1', '17,475'), dn('2', '17475')], 'Khối lượng', 'Số CT'), { count: 1, samples: ['2 (17475)'] });

// Hoa hồng nhiều bậc: 0–100 tấn 5.000đ; trên 100 đến 500 tấn 8.000đ
const bac = (min, max, hh, them) => ({ 'Đại lý': 'DL', 'Tên Đại lý': 'Dai ly', 'Sản lượng Min': min, 'Sản lượng max': max, 'Hoa hồng': hh, ...them });
const hh = (kl, dm) => computeHoaHongDL([dn('1', String(kl))], pc, dm, F, T)[0];
const dm2 = [bac(0, 100, 5000), bac(100.001, 500, 8000)];
assert.equal(hh(50, dm2)['Tiền hoa hồng'], 250000); assert.equal(hh(100, dm2)['Tiền hoa hồng'], 500000);
assert.equal(hh(200, dm2)['Tiền hoa hồng'], 1600000); assert.equal(hh(200, dm2)['Hoa hồng'], 8000);
assert.equal(hh(900, dm2)['Tiền hoa hồng'], 0); assert.equal(hh(900, dm2)['Hoa hồng'], 5000, 'ngoài mọi bậc: như trước, dòng đầu, tiền 0');
// Hai dòng cùng chứa sản lượng: vẫn lấy dòng đầu như trước
assert.equal(hh(50, [bac(0, 100, 5000), bac(0, 500, 8000)])['Tiền hoa hồng'], 250000);
// Bậc sau đã hết hiệu lực trước kỳ báo cáo thì không dùng
assert.equal(hh(200, [bac(0, 100, 5000), bac(100, 500, 8000, { 'Ngày kết thúc': '2026-05-31' })])['Tiền hoa hồng'], 0);
console.log('PASS: khối lượng tấn 3 chữ số lẻ, cảnh báo dòng quá lớn, hoa hồng nhiều bậc.');
