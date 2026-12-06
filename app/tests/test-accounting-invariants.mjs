// Bất biến kế toán của báo cáo (BC-06/07/10/11/16/17/18, TC-29): kiểm chứng hàm thuần, KHÔNG dùng trình duyệt,
// dữ liệu giả sinh cố định (PRNG có hạt giống) nên chạy lại cho đúng kết quả cũ. Không đổi công thức.
//  1. Tổng chi tiết = tổng hợp (Nhập keo ↔ Tổng hợp ngày; Thanh toán ↔ Tổng hợp thanh toán).
//  2. Phân hoạch kỳ: tổng các kỳ liền kề không giao nhau = tổng kỳ gộp; kỳ rỗng = 0.
//  3. Đảo thứ tự dữ liệu đầu vào không đổi tổng (làm tròn/cộng dồn ổn định với số nguyên đồng).
//  4. Chạy lại nhiều lần / nạp lại cùng dữ liệu: kết quả giống từng byte, không sửa mảng đầu vào.
//  5. Số 0, số âm (điều chỉnh), dòng thiếu ngày/ngoài kỳ không làm sai tổng.
//  6. Sổ tiền vay: cuối kỳ = đầu kỳ + vay − chi; nối kỳ (cuối kỳ trước = đầu kỳ sau); số dư đầu kỳ nhập tay;
//     khoản vay bằng 0/âm không vào sổ; nhập lại cùng file khoản vay → cùng dấu vân tay (không nhân đôi).
//  7. Công nợ: mỗi phiếu cân đủ điều kiện nằm đúng một nơi (công nợ hoặc đã thanh toán trước ngày báo cáo).
// Chạy: node tests/test-accounting-invariants.mjs
import {
  computeNhapKeo, computeThanhToan, computeCongNo, computeTongHopNgay, computeSoTienVay, computeTongHopThanhToan,
} from '../src/services/report-service.js';
import { loanFingerprint, parseImportRows, validateOpening } from '../src/services/loan-model.js';
import { dateKey } from '../src/utils/date-utils.js';

let pass = 0, fail = 0;
const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'OK   ' : 'FAIL ') + n + (ok || x === undefined ? '' : '  [' + JSON.stringify(x) + ']')); };
const K = dateKey;
const J = (v) => JSON.stringify(v);
const deepClone = (v) => JSON.parse(JSON.stringify(v));

// PRNG xác định (mulberry32)
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const R = rng(20261206);
const ri = (a, b) => a + Math.floor(R() * (b - a + 1));
const day = (m, d) => '2026-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0');
const shuffle = (arr, r) => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// ---- Dữ liệu giả: 400 phiếu cân tháng 6–8/2026, gồm KL 0, thành tiền âm (điều chỉnh), thiếu giá ----
const DL = ['DT', 'QT', 'KL'], NG = ['D1', 'D2', 'D3'];
const pc = [];
for (let i = 0; i < 400; i++) {
  const m = 6 + (i % 3), d = ri(1, 28), kl = i % 37 === 0 ? 0 : ri(500, 30000), gia = i % 53 === 0 ? 0 : ri(1000, 2500);
  const tien = i % 41 === 0 ? -ri(1000, 900000) : kl * gia;
  pc.push({ So_CT: 'PC' + String(i).padStart(4, '0'), 'Khách hàng': 'KH' + (i % 17), 'Ngày cân 1': day(m, d), 'Giờ cân 1': '0' + (i % 9) + ':00:00',
    'Ngày cân 2': day(m, d), 'Giờ cân 2': '1' + (i % 9) + ':00:00', 'Biển số 1': 'B' + i, 'Cân lần 1': String(kl + 15000), 'Cân lần 2': '15000',
    'KL hàng (KG)': String(kl), 'Đơn giá_TC': String(gia), 'Thành tiền': String(tien), 'ĐL': DL[i % 3], 'NG': NG[i % 3] });
}
// Đề nghị thanh toán cho ~70% phiếu: ngày thanh toán = ngày cân + 0..40 ngày (một phần rơi sau kỳ), số tiền nguyên đồng
const dntt = [];
pc.forEach((p, i) => {
  if (i % 10 >= 7) return;
  const k0 = K(p['Ngày cân 1']); const mm = Math.floor(k0 / 100) % 100, dd = k0 % 100;
  let m2 = mm, d2 = dd + ri(0, 40); while (d2 > 28) { d2 -= 28; m2++; }
  const kg = Number(p['KL hàng (KG)']), tan = kg / 1000, dg = Number(p['Đơn giá_TC']) * 1000;
  dntt.push({ 'Ngày thanh toán': day(m2, d2), 'Số hợp đồng': 'HD' + (i % 50), 'Họ tên Chủ rừng': 'Chủ ' + (i % 23), 'Số CT': p.So_CT,
    'Khối lượng': String(tan), 'Đơn giá thanh toán': String(dg), 'Thành tiền': String(i % 29 === 0 ? -ri(1000, 500000) : Math.round(tan * dg)), 'Người nhận tiền': 'N', 'Số TK nhận tiền': '1' });
});
const bySoCT = (arr, key) => Object.fromEntries(arr.map((r) => [r[key], r]));
const pcBy = bySoCT(pc, 'So_CT');
const dnBy = bySoCT(dntt, 'Số CT');
const snapshot = J([pc, dntt]);

// ---- 1. Chi tiết = tổng hợp ----
{
  const a = K('2026-06-01'), b = K('2026-08-31');
  const nk = computeNhapKeo(pc, a, b);
  const th = computeTongHopNgay(pc, dntt, pcBy, a, b);
  const sumKgTan = pc.reduce((s, r) => s + Number(r['KL hàng (KG)']), 0) / 1000;
  const sumTien = pc.reduce((s, r) => s + Number(r['Thành tiền']), 0);
  check('Nhập keo: số dòng = số phiếu trong kỳ (400), tổng tiền = tổng độc lập (kể cả âm/0)', nk.rows.length === 400 && nk.totalTien === sumTien, [nk.rows.length, nk.totalTien, sumTien]);
  check('Nhập keo: tổng KL kg = tổng độc lập', nk.totalKL === sumKgTan * 1000, [nk.totalKL, sumKgTan * 1000]);
  check('Tổng hợp ngày: Giá trị nhập = tổng tiền Nhập keo (chi tiết = tổng hợp)', th.totals['Giá trị nhập'] === nk.totalTien, [th.totals['Giá trị nhập'], nk.totalTien]);
  check('Tổng hợp ngày: Khối lượng nhập (tấn) = tổng KL Nhập keo / 1000 (sai số cộng dồn < 1e-6)', Math.abs(th.totals['Khối lượng nhập'] - nk.totalKL / 1000) < 1e-6, [th.totals['Khối lượng nhập'], nk.totalKL / 1000]);
  const sumDL = DL.reduce((s, c) => s + (th.totals['NHAP_DL.' + c] || 0), 0), sumNG = NG.reduce((s, c) => s + (th.totals['NHAP_NG.' + c] || 0), 0);
  check('Tổng hợp ngày: tổng các cột ĐL = tổng các cột NG = Khối lượng nhập (mọi phiếu đều có ĐL/NG)', Math.abs(sumDL - th.totals['Khối lượng nhập']) < 1e-6 && Math.abs(sumNG - th.totals['Khối lượng nhập']) < 1e-6, [sumDL, sumNG]);
  const tt = computeThanhToan(dntt, pcBy, a, b);
  const ht = computeTongHopThanhToan(dntt, a, b);
  const sumPay = dntt.filter((r) => K(r['Ngày thanh toán']) <= b).reduce((s, r) => s + Number(r['Thành tiền']), 0);
  check('Thanh toán: tổng tiền chi tiết = tổng hợp thanh toán = tổng độc lập trong kỳ (kể cả âm)', tt.totalTien === ht.totalTien && ht.totalTien === sumPay, [tt.totalTien, ht.totalTien, sumPay]);
  check('Thanh toán: số dòng chi tiết = số dòng tổng hợp; tổng hợp ngày (Giá trị thanh toán) khớp', tt.rows.length === ht.rows.length && th.totals['Giá trị thanh toán'] === ht.totalTien, [tt.rows.length, ht.rows.length, th.totals['Giá trị thanh toán'], ht.totalTien]);
  const sumDLtt = DL.reduce((s, c) => s + (th.totals['TT_DL.' + c] || 0), 0);
  check('Tổng hợp ngày: tổng cột TT_DL = Khối lượng thanh toán (mọi thanh toán ghép được phiếu cân)', Math.abs(sumDLtt - th.totals['Khối lượng thanh toán']) < 1e-6, [sumDLtt, th.totals['Khối lượng thanh toán']]);
  check('Ghi chú dữ liệu giả: có dòng KL 0, thành tiền âm, thanh toán âm (không phải dữ liệu "đẹp")',
    pc.some((r) => r['KL hàng (KG)'] === '0') && pc.some((r) => Number(r['Thành tiền']) < 0) && dntt.some((r) => Number(r['Thành tiền']) < 0));
}

// ---- 2. Phân hoạch kỳ ----
{
  const cuts = [[K('2026-06-01'), K('2026-06-30')], [K('2026-07-01'), K('2026-07-31')], [K('2026-08-01'), K('2026-08-31')]];
  const whole = [K('2026-06-01'), K('2026-08-31')];
  const sum = (f) => cuts.reduce((s, [a, b]) => s + f(a, b), 0);
  check('Nhập keo: tổng tiền 3 tháng = tổng quý; số dòng cộng đúng', sum((a, b) => computeNhapKeo(pc, a, b).totalTien) === computeNhapKeo(pc, ...whole).totalTien
    && sum((a, b) => computeNhapKeo(pc, a, b).rows.length) === computeNhapKeo(pc, ...whole).rows.length);
  check('Thanh toán: tổng tiền 3 tháng = tổng quý', sum((a, b) => computeThanhToan(dntt, pcBy, a, b).totalTien) === computeThanhToan(dntt, pcBy, ...whole).totalTien);
  check('Tổng hợp thanh toán: tổng 3 tháng = tổng quý', sum((a, b) => computeTongHopThanhToan(dntt, a, b).totalTien) === computeTongHopThanhToan(dntt, ...whole).totalTien);
  const e = [K('2025-01-01'), K('2025-01-31')];
  const enk = computeNhapKeo(pc, ...e), ett = computeThanhToan(dntt, pcBy, ...e), eth = computeTongHopThanhToan(dntt, ...e), etn = computeTongHopNgay(pc, dntt, pcBy, ...e);
  check('Kỳ rỗng: Nhập keo/Thanh toán/Tổng hợp = 0 dòng, tổng 0, không NaN',
    enk.rows.length === 0 && enk.totalTien === 0 && enk.totalKL === 0 && ett.rows.length === 0 && ett.totalTien === 0 && eth.totalTien === 0 && eth.rows.length === 0 && etn.rows.length === 0 && etn.totals['Giá trị nhập'] === 0);
  check('Kỳ rỗng: Công nợ ngày trước mọi phiếu = 0 dòng', computeCongNo(pc, dnBy, K('2025-01-01')).rows.length === 0);
  check('Dữ liệu rỗng: mảng rỗng cho kết quả 0 (không ném lỗi)', computeNhapKeo([], null, null).rows.length === 0 && computeTongHopThanhToan([], null, null).totalTien === 0
    && computeCongNo([], {}, K('2026-06-30')).rows.length === 0 && computeSoTienVay([], [], null, null, null, 'ky').rows.length === 0);
}

// ---- 3 + 4. Đảo thứ tự, chạy lại, không sửa đầu vào ----
{
  const a = K('2026-06-01'), b = K('2026-08-31'), r2 = rng(7);
  const sp = shuffle(pc, r2), sd = shuffle(dntt, r2);
  check('Đảo thứ tự phiếu cân: tổng tiền/KL Nhập keo không đổi', computeNhapKeo(sp, a, b).totalTien === computeNhapKeo(pc, a, b).totalTien && computeNhapKeo(sp, a, b).totalKL === computeNhapKeo(pc, a, b).totalKL);
  check('Đảo thứ tự đề nghị thanh toán: tổng thanh toán không đổi', computeTongHopThanhToan(sd, a, b).totalTien === computeTongHopThanhToan(dntt, a, b).totalTien
    && computeThanhToan(sd, bySoCT(sp, 'So_CT'), a, b).totalTien === computeThanhToan(dntt, pcBy, a, b).totalTien);
  check('Tổng hợp ngày: đảo thứ tự không đổi giá trị nhập/thanh toán', computeTongHopNgay(sp, sd, bySoCT(sp, 'So_CT'), a, b).totals['Giá trị nhập'] === computeTongHopNgay(pc, dntt, pcBy, a, b).totals['Giá trị nhập']);
  const x1 = J([computeNhapKeo(pc, a, b), computeThanhToan(dntt, pcBy, a, b), computeCongNo(pc, dnBy, b), computeTongHopNgay(pc, dntt, pcBy, a, b), computeTongHopThanhToan(dntt, a, b)]);
  const x2 = J([computeNhapKeo(deepClone(pc), a, b), computeThanhToan(deepClone(dntt), bySoCT(deepClone(pc), 'So_CT'), a, b), computeCongNo(deepClone(pc), bySoCT(deepClone(dntt), 'Số CT'), b),
    computeTongHopNgay(deepClone(pc), deepClone(dntt), bySoCT(deepClone(pc), 'So_CT'), a, b), computeTongHopThanhToan(deepClone(dntt), a, b)]);
  check('Nạp lại (bản sao dữ liệu như sau reload/restore): mọi báo cáo giống từng byte', x1 === x2);
  check('Không sửa mảng đầu vào sau khi tính mọi báo cáo', J([pc, dntt]) === snapshot);
}

// ---- 5. Làm tròn ổn định ----
{
  const frac = [{ So_CT: 'F1', 'Ngày cân 1': '2026-06-02', 'KL hàng (KG)': '1234.567', 'Thành tiền': '-1234.5', 'Đơn giá_TC': '1', 'Giờ cân 1': '' }, { So_CT: 'F2', 'Ngày cân 1': '2026-06-02', 'KL hàng (KG)': '0', 'Thành tiền': '0', 'Đơn giá_TC': '1', 'Giờ cân 1': '' }];
  const nk = computeNhapKeo(frac, K('2026-06-01'), K('2026-06-30'));
  check('Số lẻ/âm/0: tổng không làm tròn ngầm (1234,567 kg; −1234,5 đ); dòng 0 vẫn có mặt', nk.rows.length === 2 && nk.totalKL === 1234.567 && nk.totalTien === -1234.5, [nk.totalKL, nk.totalTien]);
  const nk2 = computeNhapKeo([...frac].reverse(), K('2026-06-01'), K('2026-06-30'));
  check('Số lẻ: đảo thứ tự cho cùng tổng', nk2.totalKL === nk.totalKL && nk2.totalTien === nk.totalTien);
}

// ---- 6. Sổ tiền vay ----
{
  const D = (m, d) => day(m, d);
  const vay = [{ ngayHachToan: D(6, 5), ngayChungTu: D(6, 5), tongTienVay: 1000000000 }, { ngayHachToan: D(7, 3), ngayChungTu: D(7, 3), tongTienVay: 500000000 },
    { ngayHachToan: D(7, 20), ngayChungTu: D(7, 20), tongTienVay: 0 }, { ngayHachToan: D(7, 21), ngayChungTu: D(7, 21), tongTienVay: -100 }];
  const chi = dntt.filter((r) => K(r['Ngày thanh toán']) >= K('2026-06-05'));
  const f = (a, b, op, mode) => computeSoTienVay(vay, chi, a ? K(a) : null, b ? K(b) : null, op, mode);
  const all = f(D(6, 1), D(9, 30), null, 'dauSo');
  check('Sổ vay: cuối kỳ = đầu kỳ + vay − chi', all.luyKeCuoi === all.soDuDauKy + all.totalVay - all.totalChi, [all.luyKeCuoi, all.soDuDauKy, all.totalVay, all.totalChi]);
  check('Sổ vay: khoản vay bằng 0 hoặc âm không vào sổ (chỉ 2 lần vay)', all.soLanVay === 2 && all.totalVay === 1500000000, [all.soLanVay, all.totalVay]);
  const chiTong = chi.filter((r) => K(r['Ngày thanh toán']) <= K('2026-09-30')).reduce((s, r) => s + Number(r['Thành tiền']), 0);
  check('Sổ vay: tổng chi (kể cả điều chỉnh âm) = tổng độc lập; lũy kế dòng cuối = luyKeCuoi', all.totalChi === chiTong && all.rows[all.rows.length - 1]['Lũy kế tiền vay chi'] === all.luyKeCuoi, [all.totalChi, chiTong]);
  // nối kỳ chế độ lũy kế từ đầu sổ
  const m1 = f(D(6, 1), D(6, 30), null, 'dauSo'), m2 = f(D(7, 1), D(7, 31), null, 'dauSo'), m3 = f(D(8, 1), D(9, 30), null, 'dauSo');
  check('Sổ vay (dauSo): cuối kỳ tháng 6 = đầu kỳ tháng 7; cuối tháng 7 = đầu kỳ tháng 8; cuối cùng = cả kỳ',
    m1.luyKeCuoi === m2.soDuDauKy && m2.luyKeCuoi === m3.soDuDauKy && m3.luyKeCuoi === all.luyKeCuoi, [m1.luyKeCuoi, m2.soDuDauKy, m2.luyKeCuoi, m3.soDuDauKy, m3.luyKeCuoi, all.luyKeCuoi]);
  check('Sổ vay (dauSo): tổng vay/chi các kỳ cộng lại = cả kỳ', m1.totalVay + m2.totalVay + m3.totalVay === all.totalVay && m1.totalChi + m2.totalChi + m3.totalChi === all.totalChi);
  // chế độ 'ky': không mang số dư trước kỳ, nhưng vẫn cuối = đầu(0 hoặc nhập) + vay − chi
  const k2 = f(D(7, 1), D(7, 31), null, 'ky');
  check('Sổ vay (ky): không mang số dư trước kỳ; cuối = đầu + vay − chi', k2.soDuDauKy === 0 && k2.luyKeCuoi === k2.totalVay - k2.totalChi, [k2.soDuDauKy, k2.luyKeCuoi]);
  // số dư đầu kỳ nhập tay (kể cả 0 và âm)
  [250000000, 0, -75000000].forEach((so) => {
    const op = { ngay: D(7, 1), soTien: so };
    const o = f(D(7, 1), D(7, 31), op, 'ky');
    check('Số dư đầu kỳ nhập tay ' + so + ': cuối kỳ = số dư + vay − chi; dòng "Số dư đầu kỳ" không bị cộng hai lần',
      o.luyKeCuoi === so + o.totalVay - o.totalChi && !o.boQuaSoDu, [o.luyKeCuoi, so, o.totalVay, o.totalChi]);
    const o2 = f(D(7, 1), D(7, 31), op, 'ky');
    check('Số dư đầu kỳ ' + so + ': tính lại (như sau reload) cho cùng kết quả', J(o) === J(o2));
  });
  const ngoai = f(D(7, 1), D(7, 31), { ngay: D(5, 1), soTien: 999 }, 'ky');
  check('Số dư nhập tay có ngày NGOÀI kỳ bị bỏ qua và báo boQuaSoDu (không âm thầm cộng)', ngoai.boQuaSoDu === true && ngoai.luyKeCuoi === k2.luyKeCuoi);
  const ky0 = f(D(1, 1), D(1, 31), null, 'ky');
  check('Kỳ rỗng (không giao dịch): 0 dòng, tổng 0, cuối kỳ 0', ky0.rows.length === 0 && ky0.totalVay === 0 && ky0.totalChi === 0 && ky0.luyKeCuoi === 0);
  check('validateOpening: nhận 0 và số âm; từ chối ngày sai / thiếu số tiền', validateOpening({ ngay: '01/07/2026', soTien: 0 }).ok && validateOpening({ ngay: '01/07/2026', soTien: -5 }).ok
    && !validateOpening({ ngay: '31/02/2026', soTien: 1 }).ok && !validateOpening({ ngay: '01/07/2026', soTien: '' }).ok);
  // nhập lại cùng file khoản vay không nhân đôi: dấu vân tay giống nhau, khác nhau khi khác nội dung
  const rows3 = [{ 'Ngày hạch toán': '2026-06-09', 'Ngày chứng từ': '2026-06-09', 'Tổng tiền vay': '999.999.929' }, { 'Ngày hạch toán': '2026-07-03', 'Ngày chứng từ': '2026-07-03', 'Tổng tiền vay': '500000000' }];
  const i1 = parseImportRows(rows3, 'thvay').values, i2 = parseImportRows(deepClone(rows3), 'thvay').values;
  const fp1 = i1.map(loanFingerprint), fp2 = i2.map(loanFingerprint);
  check('Nhập lại cùng file khoản vay: dấu vân tay từng dòng giống nhau (cơ sở bỏ trùng), 2 dòng khác nhau', J(fp1) === J(fp2) && new Set(fp1).size === 2);
  const seen = new Set();
  const merged = [...i1, ...i2].filter((v) => { const k = loanFingerprint(v); if (seen.has(k)) return false; seen.add(k); return true; });
  check('Gộp hai lần nhập cùng file theo dấu vân tay → vẫn 2 khoản, tổng vay không đổi', merged.length === 2 && merged.reduce((s, v) => s + v.tongTienVay, 0) === 1499999929, merged.length);
}

// ---- 7. Công nợ: mỗi phiếu đủ điều kiện nằm đúng một nơi ----
{
  const rk = K('2026-07-28');
  const cn = computeCongNo(pc, dnBy, rk);
  const dieuKien = pc.filter((r) => Number(r['Đơn giá_TC']) !== 0 && K(r['Ngày cân 1']) <= rk);
  const daTra = dieuKien.filter((r) => { const d = dnBy[r.So_CT]; return d && K(d['Ngày thanh toán']) <= rk; });
  check('Công nợ: (còn nợ) + (đã thanh toán đến ngày báo cáo) = tất cả phiếu đủ điều kiện, không trùng/không sót', cn.rows.length + daTra.length === dieuKien.length, [cn.rows.length, daTra.length, dieuKien.length]);
  const soCT = cn.rows.map((r) => r.So_CT);
  check('Công nợ: không phiếu nào xuất hiện hai lần; không chứa phiếu đã thanh toán đến ngày báo cáo', new Set(soCT).size === soCT.length && !soCT.some((s) => daTra.some((r) => r.So_CT === s)));
  check('Công nợ: tổng tiền = tổng độc lập các phiếu còn nợ (kể cả âm)', cn.totalTien === cn.rows.reduce((s, r) => s + r['Thành tiền'], 0) && cn.totalTien === dieuKien.filter((r) => !daTra.includes(r)).reduce((s, r) => s + Number(r['Thành tiền']), 0), cn.totalTien);
  const rk2 = K('2026-08-28'), cn2 = computeCongNo(pc, dnBy, rk2);
  const nhap2 = pc.filter((r) => Number(r['Đơn giá_TC']) !== 0 && K(r['Ngày cân 1']) <= rk2).length;
  const daTra2 = pc.filter((r) => Number(r['Đơn giá_TC']) !== 0 && K(r['Ngày cân 1']) <= rk2 && dnBy[r.So_CT] && K(dnBy[r.So_CT]['Ngày thanh toán']) <= rk2).length;
  check('Công nợ ngày 28/08 (có thanh toán đúng ngày báo cáo) cũng khớp phân hoạch', cn2.rows.length + daTra2 === nhap2);
  check('Công nợ: phiếu không có đơn giá (0) không bị tính vào công nợ', !cn.rows.some((r) => r['Đơn giá_TC'] === 0));
}

console.log('\n' + pass + '/' + (pass + fail) + ' kiểm tra đạt');
process.exit(fail ? 1 : 0);
