// Mọi khung nhập liệu (ô nhập, ô chọn, ô nhiều dòng) dùng CÙNG một kiểu: bo góc, viền, cỡ chữ, đệm, chiều cao tối thiểu.
// Hai cỡ chuẩn: thường (14px, đệm 7px 10px) và gọn cho ô trong bảng (13px, đệm 4px 8px). Ngoại lệ có chủ ý: ô chọn giao diện ở menu trái (nền tối).
// Chạy: npm run test:control-style  (cần `npm run build`)
import { launchChromium } from './browser-launcher.mjs';
import path from 'path';
import { fileURLToPath } from 'url';

const DIST = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist/index.html');
let pass = 0, fail = 0;
const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'OK   ' : 'FAIL ') + n + (x !== undefined ? '  [' + String(x).slice(0, 400) + ']' : '')); };

const browser = await launchChromium();
for (const skin of ['frost', 'luxe']) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.addInitScript((s) => localStorage.setItem('baocaongay_ui_theme', JSON.stringify({ skin: s, mode: 'light' })), skin);
  await page.route('https://docs.google.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/csv', body: 'x\n' }));
  await page.goto('file://' + DIST);
  await page.waitForTimeout(1200);
  const bad = await page.evaluate(() => {
    const out = [];
    const sizes = { normal: { font: '14px', pad: '7px 10px' }, dense: { font: '13px', pad: '4px 8px' } };
    for (const el of document.querySelectorAll('input, select, textarea')) {
      const type = (el.getAttribute('type') || el.tagName).toLowerCase();
      if (['checkbox', 'radio', 'file', 'hidden', 'range', 'color'].includes(type)) continue;
      if (el.closest('.themeBox')) continue;
      const cs = getComputedStyle(el);
      const dense = !!el.closest('table');
      const want = dense ? sizes.dense : sizes.normal;
      const problems = [];
      if (cs.borderTopLeftRadius !== '8px') problems.push('bo góc ' + cs.borderTopLeftRadius);
      if (cs.borderTopWidth !== '1px' || cs.borderTopStyle !== 'solid') problems.push('viền ' + cs.borderTopWidth + ' ' + cs.borderTopStyle);
      if (cs.fontSize !== want.font) problems.push('cỡ chữ ' + cs.fontSize + ' (cần ' + want.font + ')');
      if (cs.paddingTop + ' ' + cs.paddingLeft !== want.pad.split(' ')[0] + ' ' + want.pad.split(' ')[1]) problems.push('đệm ' + cs.paddingTop + '/' + cs.paddingLeft + ' (cần ' + want.pad + ')');
      if (cs.fontFamily !== getComputedStyle(document.body).fontFamily) problems.push('phông ' + cs.fontFamily.slice(0, 30));
      if (problems.length) {
        const host = el.closest('[id]:not(input):not(select):not(textarea)');
        out.push((host ? host.id : 'body') + '#' + (el.id || el.name || el.className || el.tagName) + ': ' + problems.join(', '));
      }
    }
    return out;
  });
  check('Giao diện ' + skin + ': mọi khung nhập cùng một kiểu (' + bad.length + ' ô lệch)', bad.length === 0, bad.slice(0, 6).join(' | '));
  await page.close();
}
await browser.close();
console.log(`\n=== RESULT: ${pass} passed, ${fail} failed ===`);
process.exit(fail ? 1 : 0);
