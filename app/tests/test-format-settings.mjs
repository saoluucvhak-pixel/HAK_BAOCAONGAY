// Cài đặt → Định dạng ngày / số: đổi được, xem trước đúng, nhớ sau khi mở lại.
// Chạy: npm run test:format-settings  (cần `npm run build`)
import { launchChromium } from './browser-launcher.mjs';
import { fileURLToPath } from 'node:url';

let pass = 0, fail = 0;
const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'OK   ' : 'FAIL ') + n + (x !== undefined ? '  [' + x + ']' : '')); };
const browser = await launchChromium();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = []; page.on('pageerror', (e) => errors.push(e.message));
await page.route('https://docs.google.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/csv', body: 'x\n' }));
const url = 'file://' + fileURLToPath(new URL('../dist/index.html', import.meta.url));
await page.goto(url); await page.waitForTimeout(1000);
await page.click('.item[data-target="cauhinh"]');
const preview = async () => page.textContent('#settingsFormatPreview');
const negativeLabels = async () => page.$$eval('#precisionForm select[name="negative"] option', (o) => o.map((x) => x.textContent));
check('Mặc định: ngày dd/mm/yyyy, số vi-VN, xem trước đủ tiền · khối lượng · số âm · ngày',
  (await page.inputValue('#settingsDateFormat')) === 'dd/mm/yyyy' && (await page.inputValue('#settingsNumberFormat')) === 'vi-VN' &&
  (await preview()) === 'Tiền 1.234.568 · Khối lượng 1.234,57 · Số âm -1.234 · Ngày 27/11/2026', await preview());
check('Nhãn số âm theo vi-VN: -1.234 / (1.234)', JSON.stringify(await negativeLabels()) === JSON.stringify(['-1.234', '(1.234)']), JSON.stringify(await negativeLabels()));
await page.selectOption('#settingsDateFormat', 'yyyy-mm-dd');
check('Đổi ngày độc lập với số: chỉ phần Ngày đổi', (await preview()) === 'Tiền 1.234.568 · Khối lượng 1.234,57 · Số âm -1.234 · Ngày 2026-11-27', await preview());
await page.selectOption('#settingsNumberFormat', 'en-US');
check('Đổi số độc lập với ngày: phần số đổi sang kiểu Mỹ', (await preview()) === 'Tiền 1,234,568 · Khối lượng 1,234.57 · Số âm -1,234 · Ngày 2026-11-27', await preview());
check('Nhãn số âm theo en-US: -1,234 / (1,234)', JSON.stringify(await negativeLabels()) === JSON.stringify(['-1,234', '(1,234)']), JSON.stringify(await negativeLabels()));
await page.click('#btnPrecisionSettings');
await page.selectOption('#precisionForm select[name="moneyDigits"]', '2');
await page.selectOption('#precisionForm select[name="quantityDigits"]', '3');
await page.selectOption('#precisionForm select[name="negative"]', 'parentheses');
await page.click('#btnPrecisionSave');
check('Đổi chữ số lẻ/số âm: xem trước cập nhật theo precisionSettings', (await preview()) === 'Tiền 1,234,567.89 · Khối lượng 1,234.567 · Số âm (1,234.00) · Ngày 2026-11-27', await preview());
await page.reload(); await page.waitForTimeout(1000);
await page.click('.item[data-target="cauhinh"]');
check('Mở lại vẫn giữ yyyy-mm-dd và en-US', (await page.inputValue('#settingsDateFormat')) === 'yyyy-mm-dd' && (await page.inputValue('#settingsNumberFormat')) === 'en-US');
const scope = await page.textContent('#displayFormatSettings');
check('Thẻ nói đúng phạm vi: mọi báo cáo; ô nhập số giữ kiểu Việt Nam; không còn nói "chưa theo"', /mọi báo cáo/i.test(scope) && /Ô nhập số[^.]*giữ kiểu Việt Nam/.test(scope) && !/chưa theo cài đặt này/.test(scope), scope.slice(0, 200));
check('Thẻ báo Excel hiện dấu số theo cài đặt vùng của máy mở file', /Excel[^.]*vùng của máy/.test(scope));
check('Không có lỗi script', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(`\n=== RESULT: ${pass} passed, ${fail} failed ===`);
process.exit(fail ? 1 : 0);
