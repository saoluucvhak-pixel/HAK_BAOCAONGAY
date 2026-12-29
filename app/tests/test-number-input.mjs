// [2026-10-05] Ô nhập số kiểu VN trong Danh mục (yêu cầu: "ô nhập tiền có ngăn cách đơn vị, nhập
// khối lượng có ngăn cách đơn vị và thập phân 2 số"). Kiểm tra: hàm thuần + GÕ PHÍM THẬT trên trình
// duyệt (định dạng khi gõ, phím "." thành dấu thập phân, chặn chữ số lẻ thứ 3, giá trị lưu đúng, báo
// cáo dùng đúng giá trị). Chạy: npm run test:number-input
import { launchChromium } from './browser-launcher.mjs';
import path from 'path';
import { fileURLToPath } from 'url';
import { formatVNNumber as F, parseVNNumber as P, reformatTyping as R, pasteVNNumber as V } from '../src/components/number-input.js';
import { genPhieuCan, genDNTT, genHDNCC, genHosokeo, toCSV } from './fixtures.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../dist/index.html');
let pass = 0, fail = 0;
const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'OK   ' : 'FAIL ') + n + (x != null ? '  [' + x + ']' : '')); };

// ---- 1) Hàm thuần
const unit = [
  [F(10000, 0), '10.000'], [F(1250000, 0), '1.250.000'], [F(100000, 2), '100.000'], [F(1234.56, 2), '1.234,56'], [F(1234.5, 2), '1.234,5'], [F(NaN, 0), ''], [F(-5000, 0), '-5.000'],
  [P('10.000'), 10000], [P('1.234,56'), 1234.56], [P('1.234,'), 1234], [P('-5.000'), -5000],
  [JSON.stringify(R('1234567', 7, 0)), '{"value":"1.234.567","caret":9}'], [JSON.stringify(R('1234,567', 8, 2)), '{"value":"1.234,56","caret":8}'],
  [JSON.stringify(R('1.2345', 3, 0)), '{"value":"12.345","caret":2}'], [JSON.stringify(R('12,5', 4, 0)), '{"value":"125","caret":3}'],
  // DÁN vào ô: phần lẻ sau "," ở ô tiền bị bỏ (không nhân 100); số en-US được đổi dấu đúng.
  [JSON.stringify(R('12,5', 4, 0, true)), '{"value":"12","caret":2}'], [R('1.234,56', 8, 0, true).value, '1.234'], [R('1.234.567,89', 12, 0, true).value, '1.234.567'],
  [R('1,234.56', 8, 2, true).value, '1.234,56'], [R('1,234,567', 9, 0, true).value, '1.234.567'], [R('1,5', 3, 2, true).value, '1,5'], [R('1.2,34', 4, 0).value, '1.234'],
  // Dán số tiền có 1 nhóm ngăn hàng nghìn kiểu en-US: "12,500" là 12.500, không cắt còn 12.
  [R('12,500', 6, 0, true).value, '12.500'], [R('1,250', 5, 0, true).value, '1.250'], [R('-12,500', 7, 0, true).value, '-12.500'], [R('12,50', 5, 0, true).value, '12'],
  [R('12500.50', 8, 0, true).value, '12.500'], [R('-12500.50', 9, 0, true).value, '-12.500'],
  [R('12500.50', 8, 2, true).value, '12.500,50'], [R('12.500', 6, 0, true).value, '12.500'],
  [R('1.234.567', 9, 0, true).value, '1.234.567'], [R('12.500,50', 9, 2, true).value, '12.500,50'],
  // Dán số tiền có ký hiệu tiền tệ (₫, đ, $, VND) hoặc khoảng trắng: đọc như số trơn, không lệch x1000 hay x10.
  [R('₫12,500', 7, 0, true).value, '12.500'], [R('$12,500', 7, 0, true).value, '12.500'], [R('12.500 đ', 8, 0, true).value, '12.500'],
  [R('12.500,5', 8, 0, true).value, '12.500'], [R('12.500,5 đ', 10, 0, true).value, '12.500'], [R('12,500 VND', 10, 0, true).value, '12.500'],
  [R(' 1.234.567 ₫ ', 13, 0, true).value, '1.234.567'], [R('12.500,50 VNĐ', 13, 0, true).value, '12.500'], [R('12,500\u00a0USD', 10, 0, true).value, '12.500'],
  [R('-₫12,500', 8, 0, true).value, '-12.500'], [R('₫-12,500', 8, 0, true).value, '-12.500'], [R('-12.500 đ', 9, 0, true).value, '-12.500'],
  [R('12.500,5 đ', 10, 2, true).value, '12.500,5'], [R('$1,234.56', 9, 2, true).value, '1.234,56'], [R('1.234,56\u00a0₫', 10, 2, true).value, '1.234,56'],
  [JSON.stringify(R('₫12,500', 7, 0, true)), '{"value":"12.500","caret":6}'],
  // DÁN vào ô đang hiện "0" (dòng Danh mục mới): chỉ nhận dạng đoạn dán, đoạn dán thay số 0 dù con trỏ ở trước hay sau số 0.
  [JSON.stringify(V('0', 1, 1, '₫25,000', 0)), '{"value":"25.000","caret":6}'], [V('0', 1, 1, '$25,000', 0).value, '25.000'], [V('0', 1, 1, 'VND 25,000', 0).value, '25.000'],
  [V('0', 0, 0, '12,500', 0).value, '12.500'], [V('0', 0, 0, '25000', 0).value, '25.000'], [V('0', 0, 1, '12.500,5 đ', 0).value, '12.500'],
  [V('-', 1, 1, '12,500', 0).value, '-12.500'], [V('', 0, 0, '1,234,567', 0).value, '1.234.567'], [V('0', 1, 1, '17,475', 3).value, '17,475'],
  // Ô đã có số khác 0: chèn đoạn dán (đã nhận dạng) vào chỗ con trỏ / vùng chọn như gõ phím.
  [JSON.stringify(V('1.000', 5, 5, '25', 0)), '{"value":"100.025","caret":7}'], [V('1.000', 0, 5, '12,500', 0).value, '12.500'], [V('0,', 2, 2, '25', 3).value, '0,25'],
  [JSON.stringify(V('0', 1, 1, 'abc', 0)), '{"value":"0","caret":1}'],
];
check('Hàm định dạng/đọc số: ' + unit.length + ' ca', unit.every(([g, e]) => g === e), unit.filter(([g, e]) => g !== e).map(([g, e]) => g + '≠' + e).join(' ; ') || null);
check('Rỗng → NaN (giống ô số cũ để trống, không đổi cách tính)', isNaN(P('')) && isNaN(P('  ')));
let rt = 0; for (let i = 0; i < 20000; i++) { const x = Math.round(Math.random() * 1e9) / 100; if (P(F(x, 2)) !== x) rt++; const y = Math.round(Math.random() * 1e10); if (P(F(y, 0)) !== y) rt++; }
check('Hiển thị → đọc lại giữ nguyên giá trị (40.000 số ngẫu nhiên)', rt === 0, rt ? rt + ' lệch' : null);

// ---- 2) Gõ phím thật
const pc = genPhieuCan(60), dn = genDNTT(pc, 30);
const CSV = { tytjQLj: toCSV(pc), zPk2i: toCSV(dn), wW_a10: toCSV(genHDNCC(dn)), esmF7s: toCSV(genHosokeo(5)) };
const browser = await launchChromium();
const page = await browser.newPage({ viewport: { width: 1366, height: 800 } });
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.route('https://docs.google.com/**', (r) => { const k = Object.keys(CSV).find((x) => r.request().url().includes(x)); return r.fulfill({ status: 200, contentType: 'text/csv', body: k ? CSV[k] : '' }); });
await page.goto('file://' + DIST);
await page.waitForFunction(() => /phiếu cân/.test(document.querySelector('#statusText').textContent));
await page.evaluate(() => { document.querySelector('#fFrom').value = '2024-01-01'; document.querySelector('#fTo').value = '2025-12-31'; document.querySelector('#btnLapBC').click(); });
await page.click('[data-target="danhmuc"]');

const HH = '#dmDLTable tbody tr:first-child td:nth-child(5) input';   // Hoa hồng/tấn (tiền)
const SLMAX = '#dmDLTable tbody tr:first-child td:nth-child(4) input'; // SL Max (khối lượng)
const HT = '#dmHTTable tbody tr:first-child td:nth-child(2) input';   // Hỗ trợ/tấn (tiền)
const val = (sel) => page.$eval(sel, (e) => e.value);

check('Hiển thị sẵn có ngăn cách: Hoa hồng "10.000", SL Max "100.000", Hỗ trợ "10.000"', (await val(HH)) === '10.000' && (await val(SLMAX)) === '100.000' && (await val(HT)) === '10.000', [await val(HH), await val(SLMAX), await val(HT)].join(' | '));

await page.click(HH, { clickCount: 3 }); await page.keyboard.type('1250000');
check('Gõ tiền "1250000" → hiện "1.250.000" ngay khi gõ', (await val(HH)) === '1.250.000', await val(HH));
await page.keyboard.type('abc,5');
check('Ô tiền: chữ cái và dấu phẩy bị bỏ qua', (await val(HH)) === '12.500.005', await val(HH));
await page.keyboard.press('Backspace');
await page.keyboard.press('Tab');
const stored1 = await page.evaluate(() => JSON.parse(localStorage.getItem('baocaongay_dmdl')).data[0]['Hoa hồng']);
check('Rời ô: lưu đúng SỐ 1250000 vào Danh mục (không lưu chuỗi có dấu chấm)', stored1 === 1250000, JSON.stringify(stored1));

// Sửa ở giữa chuỗi: con trỏ giữ đúng chỗ
await page.click(HH); await page.$eval(HH, (e) => e.setSelectionRange(1, 1)); await page.keyboard.type('9');
check('Chèn số ở giữa: "1.250.000" + gõ "9" sau số 1 → "19.250.000", con trỏ đứng sau số 9', (await val(HH)) === '19.250.000' && (await page.$eval(HH, (e) => e.selectionStart)) === 2, (await val(HH)) + ' @' + (await page.$eval(HH, (e) => e.selectionStart)));
await page.keyboard.press('Escape'); await page.keyboard.press('Tab');

await page.click(HH);
await page.$eval(HH, (input) => {
  input.value = '12500.50';
  input.setSelectionRange(input.value.length, input.value.length);
  input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste', data: '12500.50' }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
});
await page.keyboard.press('Tab');
const storedPaste = await page.evaluate(() => JSON.parse(localStorage.getItem('baocaongay_dmdl')).data[0]['Hoa hồng']);
check('Dán 12500.50 vào Hoa hồng: hiển thị 12.500, lưu 12500', (await val(HH)) === '12.500' && storedPaste === 12500, storedPaste);

await page.click(SLMAX, { clickCount: 3 }); await page.keyboard.type('1234.5678');
check('Sản lượng (tấn): gõ "1234.5678" (dấu chấm) → "1.234,567" (chấm thành phẩy, tối đa 3 số lẻ như khối lượng tấn)', (await val(SLMAX)) === '1.234,567', await val(SLMAX));
await page.keyboard.press('Enter');
const stored2 = await page.evaluate(() => JSON.parse(localStorage.getItem('baocaongay_dmdl')).data[0]['Sản lượng max']);
check('Sản lượng (tấn): lưu đúng SỐ 1234.567', stored2 === 1234.567, JSON.stringify(stored2));
await page.click(SLMAX, { clickCount: 3 }); await page.keyboard.type('100000,5'); await page.keyboard.press('Tab');
check('Khối lượng: gõ "100000,5" (dấu phẩy) → "100.000,5"', (await val(SLMAX)) === '100.000,5', await val(SLMAX));

// Dán vào dòng Danh mục mới (Hoa hồng hiện "0"): con trỏ sau số 0 dán "₫25,000", con trỏ trước số 0 dán "12,500".
const nDL = await page.$$eval('#dmDLTable tbody tr', (t) => t.length);
await page.click('#btnAddDL');
const HHNEW = '#dmDLTable tbody tr:nth-child(' + (nDL + 1) + ') td:nth-child(5) input';
const pasteAt = (sel, pos, text) => page.$eval(sel, (input, a) => {
  input.focus(); input.setSelectionRange(a.pos, a.pos);
  const dt = new DataTransfer(); dt.setData('text/plain', a.text);
  input.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
}, { pos, text });
const storedNew = () => page.evaluate((i) => JSON.parse(localStorage.getItem('baocaongay_dmdl')).data[i]['Hoa hồng'], nDL);
check('Dòng mới: ô Hoa hồng hiện "0"', (await val(HHNEW)) === '0', await val(HHNEW));
await pasteAt(HHNEW, 1, '₫25,000'); await page.keyboard.press('Tab');
check('Dán "₫25,000" sau số 0: hiện 25.000, lưu 25000 (trước đây 25)', (await val(HHNEW)) === '25.000' && (await storedNew()) === 25000, (await val(HHNEW)) + ' / ' + (await storedNew()));
await page.click('#btnAddDL');
const HHNEW2 = '#dmDLTable tbody tr:nth-child(' + (nDL + 2) + ') td:nth-child(5) input';
const storedNew2 = () => page.evaluate((i) => JSON.parse(localStorage.getItem('baocaongay_dmdl')).data[i]['Hoa hồng'], nDL + 1);
await pasteAt(HHNEW2, 0, '12,500'); await page.keyboard.press('Tab');
check('Dán "12,500" trước số 0: hiện 12.500, lưu 12500 (trước đây 12)', (await val(HHNEW2)) === '12.500' && (await storedNew2()) === 12500, (await val(HHNEW2)) + ' / ' + (await storedNew2()));

// Báo cáo dùng đúng giá trị: Hỗ trợ — dùng dữ liệu NG01 + khoảng ngày 2024–2025
const setDate = async (sel, v) => { await page.fill(sel, v); await page.$eval(sel, (e) => e.dispatchEvent(new Event('change', { bubbles: true }))); };
await setDate('#dmHTTable tbody tr:first-child td:nth-child(4) input', '2024-01-01');
await setDate('#dmHTTable tbody tr:first-child td:nth-child(5) input', '2025-12-31');
await page.click('#dmHTTable tbody tr:first-child td:nth-child(1) input', { clickCount: 3 }); await page.keyboard.type('NG01'); await page.keyboard.press('Tab');
const tot = () => page.evaluate(() => { const ths = [...document.querySelectorAll('#tbl-hotro thead th')].map((t) => t.textContent.replace(/[▲▼]/g, '').trim()); return document.querySelectorAll('#tbl-hotro tfoot td')[ths.indexOf('Tiền hỗ trợ')].textContent; });
const t1 = await tot();
await page.click(HT, { clickCount: 3 }); await page.keyboard.type('30000'); await page.keyboard.press('Tab');
const t3 = await tot();
const n = (s) => +s.replace(/[^\d]/g, '');
check('Hỗ trợ gõ "30000" → hiện "30.000", báo cáo tính lại ≈ 3 lần mức 10.000 (lệch nhỏ do làm tròn xuống hàng nghìn từng dòng)', (await val(HT)) === '30.000' && Math.abs(n(t3) / n(t1) - 3) < 0.05, t1 + ' → ' + t3);
check('Không có lỗi JS', errs.length === 0, JSON.stringify(errs));
await browser.close();
console.log('\n=== RESULT: ' + pass + ' passed, ' + fail + ' failed ===');
process.exit(fail ? 1 : 0);
