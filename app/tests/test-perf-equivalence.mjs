// [PERF-04/05 — 2026-09-23] Kiểm chứng các tối ưu tốc độ KHÔNG làm đổi 1 con số/1 ký tự nào.
//
// 1) Lớp tính báo cáo (services/report-service.js): chạy đúng trình tự runReport() trên dữ liệu
//    giả lập 10.000 & 30.000 phiếu cân (có cả giá trị "khó": giờ AM/PM, số kiểu "1.234,5", số âm
//    trong ngoặc, ô trống, ngày ISO...), băm (SHA-1) toàn bộ kết quả 15 báo cáo và so với mã băm
//    GỐC — mã băm gốc được tính từ code TRƯỚC KHI tối ưu (bản ngay trước Phase 3.12). Khớp mã băm
//    = kết quả giống hệt tới từng dòng, từng thứ tự, từng số lẻ.
// 2) Các hàm tiện ích đã thêm cache (parseNum, parseTimeParts, normalizeSearch, fmtMoney, fmtKL):
//    so với bản sao nguyên văn của code cũ (bên dưới) trên ~85.000 đầu vào, chạy 2 lượt (lượt 2
//    đi qua cache).
// 3) Trên chính Chromium (engine của app desktop): Intl.NumberFormat(...).format() khớp
//    toLocaleString() cũ, Intl.Collator('vi').compare khớp localeCompare(…,'vi') cũ.
//
// Chạy: npm run test:perf-equivalence
import crypto from 'crypto';
import { launchChromium } from './browser-launcher.mjs';
import { genPhieuCan, genDNTT, genHDNCC, genHosokeo, toCSV } from './fixtures.mjs';
import * as RS from '../src/services/report-service.js';
import { parseCSV, csvToObjects } from '../src/utils/csv-utils.js';
import { dateKey, parseTimeParts, toMinutes, fmtTime } from '../src/utils/date-utils.js';
import { parseNum, fmtMoney, fmtKL } from '../src/utils/number-utils.js';
import { normalizeSearch } from '../src/utils/fuzzy-search.js';

// Mã băm kết quả của code TRƯỚC tối ưu (đo ngày 23/09/2026 trên bản Phase 3.11).
// Tái lập mốc tổng hợp ngày 09/12/2026 DUY NHẤT vì mục B6 (Phiếu nhập kho nhóm theo ngày chuẩn hóa, hết trùng "Số CT" khi cùng ngày khác định dạng):
// mốc cũ là { 10000: '740f57c4cc39', 30000: '7bd5b7126bc8' }. Bằng chứng phạm vi: 14/15 báo cáo còn lại GIỮ NGUYÊN mã băm từng báo cáo (ghim bên dưới), chỉ `pnk` đổi.
// Tái lập mốc lần 2 ngày 13/12/2026 vì 2 sửa nghiệp vụ CHỦ REPO DUYỆT trong PR #64 (mốc ngay trước là { 10000: 'b971ae1dcc9d', 30000: '0d4a11fee098' }):
//   - Xe chờ (xecho): tách giờ/phút/giây từ tổng số giây nguyên, hết "x giờ y phút 60 giây".
//   - Tổng hợp nhập–xuất–thanh toán (tonghop): gộp theo ngày thật, cùng ngày khác định dạng không còn tách 2 dòng.
// Bằng chứng phạm vi: 12 báo cáo còn lại GIỮ NGUYÊN mã băm từng báo cáo (ghim bên dưới); xecho/tonghop ghim cả mã cũ lẫn mã mới.
// (Sửa ngưỡng TNCN "từ 2.000.000" và nhãn cột hoa hồng không làm đổi mã băm: dữ liệu mẫu không có tổng đúng 2.000.000, nhãn cột không nằm trong dữ liệu báo cáo.)
const GOLDEN = { 10000: '8d6814c36c83', 30000: '0aabd5d903b9' };
const GOLDEN_UNCHANGED = {"10000": {"nhap": "50e3b54209", "tt": "e9e665751e", "congno": "47caedc725", "hotro": "f561af52e9", "trogia": "25ee1934f8", "tonghoptro": "e66b201af5", "hoahong": "7e7bf4e4c1", "bklsct": "dfbf10f7a2", "bklsth": "214a2795b0", "bklsAll": "dfbf10f7a2", "tautonghop": "99bd14f57c", "tndn": "49b7840d57"}, "30000": {"nhap": "6b548adc46", "tt": "2a0fdfb382", "congno": "690b6585f8", "hotro": "3bd710f78e", "trogia": "4cebfd8530", "tonghoptro": "6fb3392a53", "hoahong": "3e2fc22301", "bklsct": "47e46197f9", "bklsth": "0553d2792a", "bklsAll": "47e46197f9", "tautonghop": "b45b61352b", "tndn": "e4f997087a"}};
const GOLDEN_CHANGED_2026_12 = {"10000": {"xecho": {"truoc": "64d0e1088a", "sau": "0418bb1fa4"}, "tonghop": {"truoc": "9a49150eb9", "sau": "1c7b521455"}}, "30000": {"xecho": {"truoc": "b5a51ef3f6", "sau": "75129596cf"}, "tonghop": {"truoc": "e34549dae8", "sau": "d1cd9f2876"}}};
const GOLDEN_PNK_BEFORE = { 10000: 'd5c3104ef3', 30000: '2d47c4085f' };
let lastHashes = null;

let pass = 0, fail = 0;
const check = (name, ok, extra) => { if (ok) pass++; else fail++; console.log((ok ? 'OK   ' : 'FAIL ') + name + (extra ? ' — ' + extra : '')); };

function mulberry32(seed) { return function () { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

function computeHash(N) {
  Math.random = mulberry32(99);
  const pcRaw = genPhieuCan(N); const dnRaw = genDNTT(pcRaw, Math.round(N * 0.8)); const hdRaw = genHDNCC(dnRaw); const hkRaw = genHosokeo(Math.round(N * 0.3));
  pcRaw.forEach((r, i) => {
    if (i % 7 === 0) r['Giờ cân 1'] = (1 + (i % 12)) + ':0' + (i % 6) + ' ' + (i % 2 ? 'PM' : 'AM');
    if (i % 11 === 0) r['KL hàng (KG)'] = '1.234,5';
    if (i % 13 === 0) r['Thành tiền'] = '(12.345)';
    if (i % 17 === 0) r['Giờ cân 2'] = '';
    if (i % 19 === 0) r['Ngày cân 1'] = '2025-0' + (1 + (i % 9)) + '-1' + (i % 9);
    if (i % 23 === 0) r['Giờ cân 1'] = '07:15:42';
  });
  const T = (rows) => csvToObjects(parseCSV(toCSV(rows)));
  const phieucan = T(pcRaw), dntt = T(dnRaw), hdncc = T(hdRaw), hosokeo = T(hkRaw);
  const phieucanBySoCT = {}; phieucan.forEach((r) => { if (r['So_CT']) phieucanBySoCT[r['So_CT']] = r; });
  const dnttBySoCT = {}; dntt.forEach((r) => { const k = r['Số CT']; if (!k) return; const cur = dnttBySoCT[k]; if (!cur || (dateKey(r['Ngày thanh toán']) || 0) >= (dateKey(cur['Ngày thanh toán']) || 0)) dnttBySoCT[k] = r; });
  const hdmbByKey = {}; hdncc.forEach((r) => { hdmbByKey[(r['Số hợp đồng'] || '') + '||' + (r['Họ tên Chủ rừng'] || '')] = r; });
  const hdnccBySoHopDong = {}; hdncc.forEach((r) => { const k = r['Số hợp đồng'] || ''; if (k) hdnccBySoHopDong[k] = r; });
  const dmht = [{ 'Nguồn gốc': 'NG01', 'Hỗ trợ': 10000, 'Hình thức': 'Cuối tháng', 'Ngày bắt đầu': '2024-01-01', 'Ngày kết thúc': '2025-12-31' }, { 'Nguồn gốc': 'NG02', 'Hỗ trợ': 12000, 'Hình thức': 'Khi thanh toán', 'Ngày bắt đầu': '2024-01-01', 'Ngày kết thúc': '2025-12-31' }];
  const dmdl = [{ 'Đại lý': 'DL01', 'Tên Đại lý': 'A', 'Sản lượng Min': 0, 'Sản lượng max': 1e9, 'Hoa hồng': 10000 }, { 'Đại lý': 'DL02', 'Tên Đại lý': 'B', 'Sản lượng Min': 0, 'Sản lượng max': 1e9, 'Hoa hồng': 8000 }];
  const tau = {}; hosokeo.slice(0, 50).forEach((r, i) => { tau[r['Số BKLS']] = { tau: 'TAU' + (i % 3), khachHang: 'KH' + (i % 2), ngayGan: '2025-0' + (1 + i % 9) + '-01T00:00:00Z' }; });
  const fromKey = 20240101, toKey = 20251231;
  const r = {};
  r.nhap = RS.computeNhapKeo(phieucan, fromKey, toKey);
  r.xecho = RS.computeXeCho1h(r.nhap.rows);
  r.tt = RS.computeThanhToan(dntt, phieucanBySoCT, fromKey, toKey);
  r.congno = RS.computeCongNo(phieucan, dnttBySoCT, toKey);
  r.hotro = RS.computeHoTroOrTroGia(phieucan, dmht, fromKey, toKey, 'Cuối tháng', 'Tiền hỗ trợ');
  r.trogia = RS.computeHoTroOrTroGia(phieucan, dmht, fromKey, toKey, 'Khi thanh toán', 'Tiền trợ giá');
  r.tonghoptro = RS.computeTongHopHoTro(r.hotro.rows);
  r.hoahong = RS.computeHoaHongDL(dntt, phieucanBySoCT, dmdl, fromKey, toKey);
  r.tonghop = RS.computeTongHopNgay(phieucan, dntt, phieucanBySoCT, fromKey, toKey);
  r.bklsct = RS.computeXuatHang01(hosokeo, hdmbByKey, fromKey, toKey, tau);
  r.bklsth = RS.computeXuatHang02(r.bklsct.rows);
  r.bklsAll = RS.computeXuatHang01(hosokeo, hdmbByKey, null, null, tau);
  r.tautonghop = RS.computeTauTongHop(r.bklsAll.rows, tau);
  r.tndn = RS.computeBankTNDN(dntt, phieucanBySoCT, hdnccBySoHopDong, fromKey, toKey);
  r.pnk = RS.computePhieuNhapKho(phieucan, fromKey, toKey);
  const rep = (k, v) => (typeof v === 'number' && !isFinite(v) ? 'NUM:' + String(v) : v === undefined ? '__undef__' : v);
  const hashes = {}; Object.keys(r).forEach((n) => { hashes[n] = crypto.createHash('sha1').update(JSON.stringify(r[n], rep)).digest('hex').slice(0, 10); });
  lastHashes = hashes;
  return crypto.createHash('sha1').update(JSON.stringify(hashes)).digest('hex').slice(0, 12);
}

const realRandom = Math.random;
for (const N of [10000, 30000]) {
  const h = computeHash(N);
  check('15 báo cáo khớp tuyệt đối với code trước tối ưu (N=' + N + ')', h === GOLDEN[N], 'hash ' + h + (h === GOLDEN[N] ? '' : ' ≠ ' + GOLDEN[N]));
  const unchanged = Object.keys(GOLDEN_UNCHANGED[N]).every((k) => lastHashes[k] === GOLDEN_UNCHANGED[N][k]);
  check('12 báo cáo ngoài Phiếu nhập kho, Xe chờ, Tổng hợp ngày giữ NGUYÊN mã băm (N=' + N + ')', unchanged && Object.keys(GOLDEN_UNCHANGED[N]).length === 12, unchanged ? '' : 'có báo cáo ngoài phạm vi sửa bị đổi');
  Object.keys(GOLDEN_CHANGED_2026_12[N]).forEach((k) => {
    const g = GOLDEN_CHANGED_2026_12[N][k];
    check(k + ' đổi đúng theo sửa đã duyệt 13/12/2026 (N=' + N + ')', lastHashes[k] === g.sau && lastHashes[k] !== g.truoc, lastHashes[k]);
  });
  check('Phiếu nhập kho đổi (B6 đã có hiệu lực: gộp cùng ngày khác định dạng) (N=' + N + ')', lastHashes.pnk !== GOLDEN_PNK_BEFORE[N]);
}
Math.random = realRandom;

// ---- 2) Tiện ích: so với bản sao NGUYÊN VĂN code cũ ----
function oldParseNum(v) {
  if (v == null) return NaN;
  if (typeof v === 'number') return v;
  let s = String(v).trim();
  if (!s) return NaN;
  let neg = false;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
  s = s.replace(/[\s ₫đ$€£%]|VND|VNĐ/gi, '');
  if (!/^[-+]?[\d.,]+$/.test(s)) return NaN;
  const hasDot = s.indexOf('.') >= 0, hasComma = s.indexOf(',') >= 0;
  if (hasDot && hasComma) {
    if (s.lastIndexOf('.') > s.lastIndexOf(',')) s = s.replace(/,/g, '');
    else s = s.replace(/\./g, '').replace(',', '.');
  } else if (hasComma) {
    if (/^[-+]?\d{1,3}(,\d{3})+$/.test(s)) s = s.replace(/,/g, '');
    else s = s.replace(',', '.');
  } else if (hasDot) {
    if (/^[-+]?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  }
  const n = parseFloat(s);
  if (isNaN(n)) return NaN;
  return neg ? -n : n;
}
function oldParseTimeParts(str) {
  if (str == null) return { h: 0, mi: 0, s: 0 };
  const s = String(str).trim();
  const m = s.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM|am|pm)?/);
  if (!m) return { h: 0, mi: 0, s: 0 };
  let h = +m[1];
  const mi = +m[2], sec = m[3] ? +m[3] : 0;
  const ap = m[4] ? m[4].toUpperCase() : null;
  if (ap === 'PM' && h < 12) h += 12;
  if (ap === 'AM' && h === 12) h = 0;
  return { h, mi, s: sec };
}
const ACCENT_MAP = [
  [/[àáạảãâầấậẩẫăằắặẳẵ]/g, 'a'], [/[ÀÁẠẢÃÂẦẤẬẨẪĂẰẮẶẲẴ]/g, 'A'], [/[èéẹẻẽêềếệểễ]/g, 'e'], [/[ÈÉẸẺẼÊỀẾỆỂỄ]/g, 'E'],
  [/[ìíịỉĩ]/g, 'i'], [/[ÌÍỊỈĨ]/g, 'I'], [/[òóọỏõôồốộổỗơờớợởỡ]/g, 'o'], [/[ÒÓỌỎÕÔỒỐỘỔỖƠỜỚỢỞỠ]/g, 'O'],
  [/[ùúụủũưừứựửữ]/g, 'u'], [/[ÙÚỤỦŨƯỪỨỰỬỮ]/g, 'U'], [/[ỳýỵỷỹ]/g, 'y'], [/[ỲÝỴỶỸ]/g, 'Y'], [/đ/g, 'd'], [/Đ/g, 'D'],
];
function oldNormalize(s) { let out = String(s == null ? '' : s); for (const [re, p] of ACCENT_MAP) out = out.replace(re, p); return out.toLowerCase(); }
function oldFmtMoney(n) { if (n == null || isNaN(n)) return ''; const neg = n < 0; n = Math.abs(Math.round(n)); return (neg ? '-' : '') + n.toLocaleString('vi-VN') + ' đ'; }
function oldFmtKL(n) { if (n == null || isNaN(n)) return ''; return n.toLocaleString('vi-VN', { maximumFractionDigits: 2 }); }
// [2026-10-29 — CHUẨN HAK, thay đổi CHỦ ĐỘNG] Kết quả mong đợi = đúng kết quả code cũ, chỉ đổi đúng 2
// điểm của chuẩn định dạng: tiền bỏ " đ" (và "-0" → "0"); khối lượng luôn đủ 2 chữ số lẻ; ±vô cực
// (dữ liệu hỏng) hiện ô trống thay vì "∞". Mọi khác
// biệt ngoài 2 điểm này (vd lệch làm tròn 1 đồng) vẫn bị phát hiện.
function expectMoney(n) { if (typeof n === 'number' && !isFinite(n)) return ''; const s = oldFmtMoney(n).replace(/ đ$/, ''); return s === '-0' ? '0' : s; }
function expectKL(n) { if (n == null || isNaN(n) || (typeof n === 'number' && !isFinite(n))) return ''; if (typeof n !== 'number') return oldFmtKL(n); const t = n.toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); return /^-0,0+$/.test(t) ? t.slice(1) : t; } // số âm tròn về 0 không còn "-0,00" (chuẩn mới); mọi giá trị khác giữ y như code cũ

let seed = 7; const R = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const nums = [0, -0, 1, -1, 0.5, -0.5, 1.005, 2.675, 1e15, -1e15, 123456789.987, NaN, Infinity, -Infinity, null, undefined, '12', '1234.5', 'abc', '', 0.004999, 0.995, 99.995];
for (let i = 0; i < 20000; i++) nums.push((R() - 0.3) * Math.pow(10, Math.floor(R() * 13)));
const strs = ['', ' ', '1.234,5', '(12.345)', '1,234.56', '12,5', '1.234.567 đ', '₫1,000', '$ 99', '12%', '-7', '+3', 'VND 5', 'abc', '1,234', '1.234', '1.2.3', ' 42 ', '0012', '(0)'];
for (let i = 0; i < 20000; i++) strs.push(String(Math.round(R() * 1e9)), (R() * 1e4).toFixed(2), (R() * 1e6).toLocaleString('vi-VN'));
const times = ['', '7:05', '07:05:09', '12:00 AM', '12:30 PM', '1:05 pm', '23:59', 'x', '10:5', '9:07 AM', ' 08:15 ', '2025-01-01 10:20:30', null, undefined];
for (let i = 0; i < 5000; i++) times.push(Math.floor(R() * 24) + ':' + String(Math.floor(R() * 60)).padStart(2, '0') + (R() < 0.3 ? ' PM' : ''));
const texts = ['Nguyễn Văn A', 'ĐẶNG THỊ HỒNG', 'Thôn Kong Năng, xã Phước Năng', '', 12345, null, undefined, 'ỳýỵỷỹ ỲÝỴỶỸ', 'Đà Nẵng'].concat(strs.slice(0, 3000));
const same = (a, b) => Object.is(a, b) || (Number.isNaN(a) && Number.isNaN(b)) || JSON.stringify(a) === JSON.stringify(b);
const cnt = { parseNum: 0, parseTimeParts: 0, normalizeSearch: 0, fmtMoney: 0, fmtKL: 0 };
for (let lap = 0; lap < 2; lap++) {
  for (const x of strs.concat(nums)) {
    const actual = parseNum(x), prior = oldParseNum(x);
    // Thay đổi bảo vệ dữ liệu có chủ đích: code cũ parseFloat nhận một phần
    // chuỗi hỏng (vd '1.2.3'), còn code mới từ chối toàn bộ chuỗi với NaN.
    // Với mọi giá trị hợp lệ, kết quả vẫn bắt buộc khớp tuyệt đối.
    const deliberateRejection = typeof x === 'string' && Number.isNaN(actual) &&
      Number.isFinite(prior) && /[\d]/.test(x) && /[.,]/.test(x);
    if (!same(actual, prior) && !deliberateRejection) cnt.parseNum++;
  }
  for (const x of times) { if (!same(parseTimeParts(x), oldParseTimeParts(x))) cnt.parseTimeParts++; }
  for (const x of texts) if (normalizeSearch(x) !== oldNormalize(x)) cnt.normalizeSearch++;
  for (const x of nums) { if (fmtMoney(x) !== expectMoney(x)) cnt.fmtMoney++; if (fmtKL(x) !== expectKL(x)) cnt.fmtKL++; }
}
Object.keys(cnt).forEach((k) => check(k + ' khớp code cũ trên toàn bộ đầu vào (2 lượt, lượt 2 qua cache)', cnt[k] === 0, cnt[k] ? cnt[k] + ' chỗ lệch' : ''));
// toMinutes/fmtTime dùng parseTimeParts đã cache — kiểm tra thêm 1 vòng qua 2 hàm này
let tmBad = 0;
for (const t of times.slice(0, 500)) {
  const tp = oldParseTimeParts(t);
  if (fmtTime(t) !== String(tp.h).padStart(2, '0') + ':' + String(tp.mi).padStart(2, '0')) tmBad++;
  if (toMinutes('5/6/2024', t) !== Date.UTC(2024, 4, 6, tp.h, tp.mi, tp.s) / 60000) tmBad++;
}
check('toMinutes/fmtTime khớp khi đi qua cache giờ', tmBad === 0, tmBad ? tmBad + ' chỗ lệch' : '');
let frozenOk = false; try { parseTimeParts('10:20').h = 99; } catch { frozenOk = true; }
check('Object giờ trong cache bị khoá (không nơi nào sửa được làm hỏng cache)', frozenOk && parseTimeParts('10:20').h === 10);

// ---- 3) Trên Chromium thật ----
const browser = await launchChromium();
const page = await browser.newPage();
const br = await page.evaluate((sample) => {
  const nf0 = new Intl.NumberFormat('vi-VN'), nf2 = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });
  let badNum = 0;
  for (const x of sample) {
    if (nf0.format(Math.abs(Math.round(x))) !== Math.abs(Math.round(x)).toLocaleString('vi-VN')) badNum++;
    if (nf2.format(x) !== x.toLocaleString('vi-VN', { maximumFractionDigits: 2 })) badNum++;
  }
  const words = ['Nguyễn', 'Nguyen', 'nguyễn', 'Đặng', 'Dặng', 'Anh', 'Ánh', 'ảnh', 'A', 'a', 'Ă', 'Â', 'B', 'Z', '', '10', '9', 'Bùi', 'Buôn', 'Trần', 'Tran', 'ĐL01', 'DL01', 'Hồ Chí Minh', 'Huế'];
  const col = new Intl.Collator('vi'); let badCmp = 0;
  for (const a of words) for (const b of words) if (Math.sign(col.compare(a, b)) !== Math.sign(a.localeCompare(b, 'vi'))) badCmp++;
  return { badNum, badCmp, n: sample.length, pairs: words.length * words.length };
}, nums.filter((x) => typeof x === 'number' && isFinite(x)).slice(0, 5000));
await browser.close();
check('Chromium: Intl.NumberFormat khớp toLocaleString (' + br.n + ' số × 2 kiểu)', br.badNum === 0, br.badNum ? br.badNum + ' chỗ lệch' : '');
check('Chromium: Intl.Collator("vi") khớp localeCompare(…,"vi") (' + br.pairs + ' cặp)', br.badCmp === 0, br.badCmp ? br.badCmp + ' chỗ lệch' : '');

console.log('\n=== RESULT: ' + pass + ' passed, ' + fail + ' failed ===');
process.exit(fail ? 1 : 0);
