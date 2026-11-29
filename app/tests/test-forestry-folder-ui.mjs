// Báo cáo kiểm lâm: nút "Chọn thư mục lưu" chỉ hiện khi chạy trong app desktop (có window.api) và bấm được.
// Chạy: npm run test:forestry-folder-ui  (cần `npm run build`)
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { launchChromium } from './browser-launcher.mjs';

const url = 'file://' + fileURLToPath(new URL('../dist/index.html', import.meta.url));
const browser = await launchChromium();
try {
  const errors = [];
  const web = await browser.newPage();
  web.on('pageerror', (error) => errors.push(error.message));
  await web.route('https://docs.google.com/**', (route) => route.fulfill({ status: 200, contentType: 'text/csv', body: 'x\n' }));
  await web.goto(url);
  await web.locator('[data-target="kiemlam"]').click();
  assert(!(await web.locator('#forestryChooseFolder').isVisible()), 'web thường: nút thư mục phải ẩn');

  const desktop = await browser.newPage();
  desktop.on('pageerror', (error) => errors.push(error.message));
  await desktop.route('https://docs.google.com/**', (route) => route.fulfill({ status: 200, contentType: 'text/csv', body: 'x\n' }));
  await desktop.addInitScript(() => {
    window.__chosen = 0;
    window.api = {
      forestryExportFolder: async () => '',
      chooseForestryExportFolder: async () => { window.__chosen++; return { ok: true, folder: 'D:\\Bao cao kiem lam' }; },
      saveForestryExport: async () => ({ ok: true, destination: 'D:\\Bao cao kiem lam\\x.xlsx' }),
    };
  });
  await desktop.goto(url);
  await desktop.locator('[data-target="kiemlam"]').click();
  const button = desktop.locator('#forestryChooseFolder');
  assert(await button.isVisible(), 'app desktop: nút thư mục hiện');
  await button.click();
  await desktop.waitForFunction(() => document.querySelector('#forestryFolderPath').textContent.includes('Bao cao kiem lam'));
  assert.equal(await desktop.evaluate(() => window.__chosen), 1, 'bấm nút gọi chooseForestryExportFolder một lần');
  assert.deepEqual(errors, []);
  console.log('PASS: nút thư mục kiểm lâm ẩn trên web, hoạt động trong app desktop.');
} finally {
  await browser.close();
}
