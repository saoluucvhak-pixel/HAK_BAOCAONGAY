// Lưu thất bại phải báo rõ (không im lặng báo "đã lưu"), và khôi phục file hỏng không được ghi đè dữ liệu.
// Chạy: node tests/test-save-failure-ui.mjs  (cần `npm run build`)
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { launchChromium } from './browser-launcher.mjs';

const dist = 'file://' + fileURLToPath(new URL('../dist/index.html', import.meta.url));
const browser = await launchChromium();
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => d.accept());
  await page.route('https://docs.google.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/csv', body: 'x\n' }));
  await page.goto(dist);
  await page.waitForFunction(() => window.app?.storageService);
  await page.click('[data-target="cauhinh"]');

  // 1) Khôi phục file có mục sai kiểu: báo lỗi và KHÔNG đổi dữ liệu hiện tại.
  await page.evaluate(() => window.app.storageService.set('baocaongay_dmdl', [{ 'Đại lý': 'GIU-NGUYEN' }]));
  const bad = { appVersion: 't', exportedAt: '2026-11-30T00:00:00Z', data: { DM_DL: 'abc', BANK_INFO: { ghi: 'khong' } } };
  await page.setInputFiles('#btnRestoreDataInput', { name: 'hong.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(bad)) });
  await page.waitForFunction(() => /Lỗi khôi phục/.test(document.querySelector('#backupRestoreStatus').textContent));
  assert.match(await page.locator('#backupRestoreStatus').innerText(), /sai định dạng \(DM_DL\)/);
  assert.equal(await page.evaluate(() => JSON.stringify(window.app.storageService.get('baocaongay_dmdl'))), '[{"Đại lý":"GIU-NGUYEN"}]', 'dữ liệu cũ còn nguyên');
  assert.equal(await page.evaluate(() => window.app.storageService.get('baocaongay_bank_info', null)), null, 'không ghi mục hợp lệ đi kèm mục hỏng');

  // 2) Bộ nhớ đầy khi sửa danh mục: phải có thông báo lỗi.
  await page.evaluate(() => { Storage.prototype.setItem = function () { throw new DOMException('quota', 'QuotaExceededError'); }; });
  await page.click('[data-target="danhmuc"]');
  await page.click('#btnAddDL');
  await page.waitForSelector('#toastStack >> text=Không lưu được danh mục');
  assert.deepEqual(errors, []);
  console.log('PASS: khôi phục file sai định dạng không đổi dữ liệu; lưu danh mục thất bại có báo lỗi.');
} finally { await browser.close(); }
