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
check('Mặc định: ngày dd/mm/yyyy, số vi-VN, xem trước 1.234,56 · 27/11/2026',
  (await page.inputValue('#settingsDateFormat')) === 'dd/mm/yyyy' && (await page.inputValue('#settingsNumberFormat')) === 'vi-VN' &&
  (await page.textContent('#settingsFormatPreview')) === '1.234,56 · 27/11/2026', await page.textContent('#settingsFormatPreview'));
await page.selectOption('#settingsDateFormat', 'yyyy-mm-dd');
check('Đổi ngày độc lập với số: xem trước 1.234,56 · 2026-11-27', (await page.textContent('#settingsFormatPreview')) === '1.234,56 · 2026-11-27', await page.textContent('#settingsFormatPreview'));
await page.selectOption('#settingsNumberFormat', 'en-US');
check('Đổi số độc lập với ngày: xem trước 1,234.56 · 2026-11-27', (await page.textContent('#settingsFormatPreview')) === '1,234.56 · 2026-11-27', await page.textContent('#settingsFormatPreview'));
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
