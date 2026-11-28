// Logo cây thông: dùng ở menu trái, tab trình duyệt và biểu tượng Windows (icon.png / icon.ico).
// Chạy: npm run test:logo   (cần đã `npm run build`)
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { launchChromium } from './browser-launcher.mjs';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
let pass = 0, fail = 0;
const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'OK   ' : 'FAIL ') + n + (x !== undefined ? '  [' + x + ']' : '')); };

const svgPath = here('../src/assets/logo-pine.svg');
check('Có src/assets/logo-pine.svg hợp lệ (viewBox 64×64, có thân + 3 tầng tán)', existsSync(svgPath) &&
  /viewBox="0 0 64 64"/.test(readFileSync(svgPath, 'utf8')) && (readFileSync(svgPath, 'utf8').match(/<polygon/g) || []).length >= 3);

const png = here('../../desktop-app/build/icon.png');
const ico = here('../../desktop-app/build/icon.ico');
const pngBytes = readFileSync(png);
check('icon.png rộng 1024 px', pngBytes.readUInt32BE(16) === 1024 && pngBytes.readUInt32BE(20) === 1024);
const icoBytes = readFileSync(ico);
const sizes = Array.from({ length: icoBytes.readUInt16LE(4) }, (_, i) => icoBytes[6 + i * 16] || 256);
check('icon.ico có đủ cỡ 16, 24, 32, 48, 64, 128, 256', [16, 24, 32, 48, 64, 128, 256].every((s) => sizes.includes(s)), sizes.join(','));

const browser = await launchChromium();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
await page.route('https://docs.google.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/csv', body: 'x\n' }));
await page.goto('file://' + here('../dist/index.html')); await page.waitForTimeout(1000);
const brand = await page.evaluate(() => getComputedStyle(document.querySelector('.side .brand'), '::before').backgroundImage);
check('Menu trái: logo là hình SVG cây thông (không còn ô vuông vàng)', /url\(.*svg/.test(brand) && !/file:/.test(brand), brand.slice(0, 60));
const favicon = await page.evaluate(() => document.querySelector('link[rel="icon"]')?.getAttribute('href') || '');
check('Tab trình duyệt có favicon SVG', /svg/.test(favicon), favicon.slice(0, 50));
const iconPixel = await page.evaluate(async (b64) => {
  const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
  const c = document.createElement('canvas'); c.width = c.height = 1024; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
  return [...g.getImageData(512, 620, 1, 1).data];
}, pngBytes.toString('base64'));
check('icon.png: giữa thân tán cây là xanh lá đậm của cây thông', iconPixel[1] > iconPixel[0] + 30 && iconPixel[1] > iconPixel[2] + 30 && iconPixel[1] < 140, iconPixel.join(','));
const { readdirSync } = await import('node:fs');
check('Bản build vẫn là 1 file HTML duy nhất (logo nhúng sẵn)', readdirSync(here('../dist')).join(',') === 'index.html', readdirSync(here('../dist')).join(','));
await browser.close();
console.log(`\n=== RESULT: ${pass} passed, ${fail} failed ===`);
process.exit(fail ? 1 : 0);
