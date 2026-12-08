// Dữ liệu GIẢ hoàn toàn (không có dữ liệu công ty thật) cho ma trận kiểm nút xuất. Xác định (cùng hạt giống => cùng dữ liệu), hợp schema Google Sheet của app
// (PhieuCan, DNTT, HDNCC, Hosokeo) cộng khoản vay (TH_VAY, nhập qua giao diện) và số dư đầu kỳ.
// Có hai "công ty" (A và B) với dữ liệu khác nhau để kiểm phạm vi: mã chứng từ, tên chủ rừng, tên khách hàng mang tiền tố riêng.
// Kỳ: tháng 6/2026 có phát sinh, tháng 7/2026 KHÔNG phát sinh, quý 2/2026, cả năm 2026.
// `oracle(ds, from, to)` tính số liệu kỳ vọng ĐỘC LẬP từ dữ liệu nguồn (không dùng mã báo cáo của app) để đối chiếu nội dung tệp xuất.
export const COMPANIES = {
  A: { prefix: 'A', seed: 20260601, customers: ['Nhà máy Alpha', 'Nhà máy Beta', 'Đại lý Gamma'], forest: 'Hộ ông Alpha' },
  B: { prefix: 'B', seed: 20260707, customers: ['Xưởng Delta', 'Xưởng Epsilon'], forest: 'Hộ bà Beta' },
};

function prng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const pad = (n) => String(n).padStart(2, '0');
export const dmy = (y, m, d) => `${d}/${m}/${y}`;
export function keyOf(text) { const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(text || '')); return m ? Number(m[3]) * 10000 + Number(m[2]) * 100 + Number(m[1]) : null; }
export const isoKey = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso); return m ? Number(m[1]) * 10000 + Number(m[2]) * 100 + Number(m[3]) : null; };
const minutes = (date, time) => { const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(date); const t = /^(\d{2}):(\d{2})$/.exec(time); if (!m || !t) return null; return Math.floor(Date.UTC(+m[3], +m[2] - 1, +m[1]) / 60000) + Number(t[1]) * 60 + Number(t[2]); };

// Số phiếu cân theo tháng 2026: 7 (tháng 7) = 0 để có kỳ không phát sinh.
const PER_MONTH = { 1: 4, 2: 0, 3: 6, 4: 8, 5: 10, 6: 24, 7: 0, 8: 7, 9: 5, 10: 0, 11: 5, 12: 3 };

export function buildDataset(companyKey) {
  const company = COMPANIES[companyKey];
  const rnd = prng(company.seed);
  const P = company.prefix;
  const phieucan = [], dntt = [], hdncc = [], hosokeo = [];
  let seq = 0;
  for (const month of Object.keys(PER_MONTH).map(Number)) {
    const count = Math.round(PER_MONTH[month] * (companyKey === 'A' ? 1 : 0.5));
    for (let i = 0; i < count; i++) {
      seq++;
      const day = 1 + Math.floor(rnd() * 28);
      const hour1 = 6 + Math.floor(rnd() * 10), min1 = Math.floor(rnd() * 60);
      const wait = [15, 25, 40, 55, 75, 95, 130][Math.floor(rnd() * 7)];
      const total2 = hour1 * 60 + min1 + wait;
      const kl = 8000 + Math.floor(rnd() * 22000);                      // kg
      const price = i % 9 === 4 ? 0 : 1500 + Math.floor(rnd() * 900);    // một số phiếu đơn giá 0 (không vào công nợ)
      const id = `${P}CT${String(seq).padStart(4, '0')}`;
      phieucan.push({
        So_CT: id, 'Mã hàng': 'MH' + (seq % 3), 'Khách hàng': company.customers[seq % company.customers.length],
        'Ngày cân 1': dmy(2026, month, day), 'Giờ cân 1': `${pad(hour1)}:${pad(min1)}`,
        'Ngày cân 2': dmy(2026, month, day), 'Giờ cân 2': `${pad(Math.floor(total2 / 60) % 24)}:${pad(total2 % 60)}`,
        'Biển số 1': '43C-' + (10000 + (seq % 15)), 'Biển số 2': '43R-' + (20000 + (seq % 15)),
        'Cân lần 1': String(24000 + Math.floor(rnd() * 6000)), 'Cân lần 2': String(9000 + Math.floor(rnd() * 3000)),
        'KL hàng (KG)': String(kl), 'Đơn giá_TC': String(price), 'Thành tiền': String(Math.round(kl * price)),
        'ĐL': 'DL0' + (1 + (seq % 3)), 'NG': 'NG0' + (1 + (seq % 2)),
      });
      // Thanh toán: 70% phiếu có DNTT; ngày trả sau ngày cân 1-12 ngày (có phiếu trả sang kỳ sau => vào công nợ cuối kỳ); một phần trả thiếu.
      if (seq % 10 < 7) {
        const delay = [1, 2, 4, 7, 12][Math.floor(rnd() * 5)];
        const payDate = new Date(Date.UTC(2026, month - 1, day + delay));
        const hd = `${P}HD${String(seq).padStart(3, '0')}`;
        const owner = `${company.forest} ${seq}`;
        const pct = seq % 4 === 0 ? 0.7 : 1;
        dntt.push({
          'Ngày thanh toán': dmy(payDate.getUTCFullYear(), payDate.getUTCMonth() + 1, payDate.getUTCDate()), 'Số hợp đồng': hd, 'Họ tên Chủ rừng': owner,
          'Người nhận tiền': owner, 'Số TK nhận tiền': '9704' + String(100000 + seq), 'Số CT': id,
          'Khối lượng': String(Math.round(kl / 100) / 10), 'Đơn giá thanh toán': String(price), 'Thành tiền': String(Math.round(kl * price * pct)),
        });
        hdncc.push({ 'Số hợp đồng': hd, 'Họ tên Chủ rừng': owner, 'Địa chỉ thường trú': 'Thôn ' + (1 + (seq % 9)) + ', Xã Mẫu, Huyện Thử, Tỉnh Giả' });
      }
    }
  }
  const hosoMonths = [1, 3, 5, 6, 6, 6, 8, 9, 11, 12];
  hosoMonths.forEach((month, index) => hosokeo.push({
    'Mã hợp đồng': `${P}HK${index + 1}`, 'Ngày nhập': `2026-${pad(month)}-${pad(3 + index * 2)}`, 'Số BKLS': `${P}BKLS${index + 1}`,
    'Họ và tên chủ rừng': `${company.forest} ${index + 1}`, 'Mã khách hàng': `${P}KH${index + 1}`, 'ĐỊA CHỈ RỪNG': `Lô ${index + 1}, Xã Mẫu`,
    'Khối lượng (Tấn)': String(10 + index * 1.5), 'Đơn giá': String(1700000 + index * 1000), 'Thanh toán': String(Math.round((10 + index * 1.5) * (1700000 + index * 1000))),
  }));
  // Khoản vay (TH_VAY, 3 cột) và số dư đầu kỳ: nhập qua giao diện thật. Ngày dạng dd/MM/yyyy như ô nhập của app.
  const loans = companyKey === 'A'
    ? [{ ngay: '20/05/2026', tien: 150000000 }, { ngay: '05/06/2026', tien: 200000000 }, { ngay: '18/06/2026', tien: 120000000 }, { ngay: '09/08/2026', tien: 90000000 }]
    : [{ ngay: '12/06/2026', tien: 75000000 }];
  const opening = companyKey === 'A' ? { ngay: '01/06/2026', tien: 30000000 } : { ngay: '01/06/2026', tien: 10000000 };
  return { companyKey, phieucan, dntt, hdncc, hosokeo, loans, opening };
}

const inRange = (key, from, to) => key != null && key >= from && key <= to;
const num = (text) => Number(String(text).replace(/[^\d.-]/g, '')) || 0;
const dmyKey = (text) => keyOf(text);
const loanKey = (text) => { const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text); return Number(m[3]) * 10000 + Number(m[2]) * 100 + Number(m[1]); };

/** Số liệu kỳ vọng từ dữ liệu nguồn, độc lập với mã báo cáo của app. from/to dạng 'YYYY-MM-DD'. */
export function oracle(ds, from, to) {
  const f = isoKey(from), t = isoKey(to);
  const nhap = ds.phieucan.filter((r) => inRange(dmyKey(r['Ngày cân 1']), f, t));
  const xe1h = nhap.filter((r) => minutes(r['Ngày cân 2'], r['Giờ cân 2']) - minutes(r['Ngày cân 1'], r['Giờ cân 1']) > 60);
  const pay = ds.dntt.filter((r) => inRange(dmyKey(r['Ngày thanh toán']), f, t));
  const payBySo = new Map(ds.dntt.map((r) => [r['Số CT'], r]));
  const congno = ds.phieucan.filter((r) => {
    if (num(r['Đơn giá_TC']) === 0) return false;
    const k = dmyKey(r['Ngày cân 1']); if (k == null || k > t) return false;
    const d = payBySo.get(r['So_CT']); const pk = d ? dmyKey(d['Ngày thanh toán']) : null;
    return pk == null || pk > t;
  });
  const loansIn = ds.loans.filter((l) => inRange(loanKey(l.ngay), f, t));
  const openKey = loanKey(ds.opening.ngay);
  const openIn = inRange(openKey, f, t);
  // Sổ tiền vay: khi số dư đầu kỳ nằm trong kỳ thì sổ bắt đầu từ ngày đó (dòng trước đó bị bỏ), có thêm 1 dòng "Số dư đầu kỳ".
  const ledgerLoans = loansIn.filter((l) => !openIn || loanKey(l.ngay) >= openKey);
  const ledgerPay = pay.filter((r) => !openIn || dmyKey(r['Ngày thanh toán']) >= openKey);
  const sum = (rows, col) => rows.reduce((s, r) => s + num(r[col]), 0);
  const vay = ledgerLoans.reduce((s, l) => s + l.tien, 0), chi = sum(ledgerPay, 'Thành tiền');
  return {
    nhapkeo: { rows: nhap.length, kg: sum(nhap, 'KL hàng (KG)'), tien: sum(nhap, 'Thành tiền') },
    xecho: { rows: xe1h.length },
    thanhtoan: { rows: pay.length, kl: sum(pay, 'Khối lượng'), tien: sum(pay, 'Thành tiền') },
    congno: { rows: congno.length, tien: sum(congno, 'Thành tiền') },
    tienvay: { rows: ledgerLoans.length + ledgerPay.length + (openIn ? 1 : 0), vay, chi, luyKe: (openIn ? ds.opening.tien : 0) + vay - chi },
    khoanvay: { rows: ds.loans.length, tien: ds.loans.reduce((s, l) => s + l.tien, 0) },
    pnk: { rows: nhap.length },
  };
}

/** Bảng CSV theo Google Sheet cho trình điều khiển (đường dẫn Sheet do cấu hình công ty quy định). */
export function csvSheets(ds, toCSV) {
  return { PhieuCan: toCSV(ds.phieucan), DNTT: toCSV(ds.dntt), HDNCC: toCSV(ds.hdncc), Hosokeo: toCSV(ds.hosokeo) };
}
