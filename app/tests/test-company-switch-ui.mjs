// Nút "Đổi công ty" trong thanh bên: chỉ hiện ở app desktop, bấm thì gọi window.api.switchCompany.
// Chạy: node tests/test-company-switch-ui.mjs  (cần `npm run build`)
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { launchChromium } from './browser-launcher.mjs';

const dir = await mkdtemp(path.join(tmpdir(), 'hak-switch-'));
const browser = await launchChromium();
try {
  const company = {
    _hakCompanyProfile: true, TenCty: 'CÔNG TY TEST', MaHS: '4401220090',
    PhieuCan: 'https://docs.google.com/spreadsheets/d/e/PC/pub?output=csv',
    DNTT: 'https://docs.google.com/spreadsheets/d/e/DN/pub?output=csv',
  };
  const template = await readFile(new URL('../dist/index.html', import.meta.url), 'utf8');
  const file = path.join(dir, 'report.html');
  await writeFile(file, template.replace('<script id="hak-company-config" type="application/json">{}</script>',
    () => '<script id="hak-company-config" type="application/json">' + JSON.stringify(company) + '</script>'));

  const web = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await web.goto(pathToFileURL(file).href);
  assert(await web.locator('#companySwitch').isHidden(), 'bản web (không có app desktop) không hiện nút đổi công ty');

  const desktop = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  desktop.on('pageerror', (error) => errors.push(error.message));
  await desktop.addInitScript(() => {
    window.__switch = 0;
    window.api = {
      openConfig: async () => ({ ok: true }),
      switchCompany: async () => { window.__switch++; return { ok: true }; },
    };
  });
  await desktop.goto(pathToFileURL(file).href);
  const button = desktop.locator('#btnSwitchCompany');
  // Nút do JS bật sau khi tải trang: chờ hiện thay vì kiểm tra ngay (tránh lỗi đua thời gian).
  await button.waitFor({ state: 'visible', timeout: 10_000 });
  assert(await button.isVisible(), 'app desktop có nút Đổi công ty ở thanh bên');
  assert.match(await desktop.locator('#brandCompanyName').textContent(), /CÔNG TY TEST/, 'tên công ty hiện ngay trên nút');
  await button.click();
  assert.equal(await desktop.evaluate(() => window.__switch), 1);
  assert.deepEqual(errors, []);
  console.log('PASS: nút Đổi công ty trong thanh bên — ẩn ở bản web, hiện và gọi switchCompany ở app desktop.');
} finally {
  await browser.close();
  await rm(dir, { recursive: true, force: true });
}
