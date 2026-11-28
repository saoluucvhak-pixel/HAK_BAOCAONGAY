// Cấu hình có 3 tab: Cài đặt và định dạng | Tham số báo cáo | Thông tin công ty.
// App desktop (hồ sơ công ty HAK): hiện tab, mỗi lần một bảng. Web thường: không có tab, hai bảng đầu cùng hiện.
// Chạy: npm run test:config-tabs  (cần `npm run build`)
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { launchChromium } from './browser-launcher.mjs';

const dir = await mkdtemp(path.join(tmpdir(), 'hak-config-tabs-'));
const browser = await launchChromium();
try {
  const template = await readFile(new URL('../dist/index.html', import.meta.url), 'utf8');
  const company = {
    _hakCompanyProfile: true, TenCty: 'CÔNG TY TEST',
    PhieuCan: 'https://docs.google.com/spreadsheets/d/e/PRIVATE_PC/pub?output=csv',
    DNTT: 'https://docs.google.com/spreadsheets/d/e/PRIVATE_DN/pub?output=csv'
  };
  const file = path.join(dir, 'report.html');
  await writeFile(file, template.replace('<script id="hak-company-config" type="application/json">{}</script>',
    () => '<script id="hak-company-config" type="application/json">' + JSON.stringify(company) + '</script>'));
  const desktop = await browser.newPage();
  const errors = [];
  desktop.on('pageerror', (error) => errors.push(error.message));
  await desktop.addInitScript(() => {
    window.api = { openConfig: async () => ({ ok: true, canceled: true }), getAccountMode: async () => ({ ok: true, mode: 'direct' }), configureAccount: async () => ({ ok: true, mode: 'direct' }) };
    window.fetch = async (url) => { throw new Error('Failed to fetch ' + url); };
  });
  await desktop.goto(pathToFileURL(file).href);
  await desktop.locator('[data-target="cauhinh"]').click();
  const names = await desktop.getByRole('tab').allInnerTexts();
  assert.deepEqual(names.filter((n) => /Cài đặt và định dạng|Tham số báo cáo|Thông tin công ty/.test(n)),
    ['Cài đặt và định dạng', 'Tham số báo cáo', 'Thông tin công ty'], 'đủ 3 tab đúng thứ tự: ' + names.join(' | '));
  const general = desktop.getByRole('tabpanel', { name: 'Cài đặt và định dạng' });
  assert(await general.isVisible(), 'mở đầu hiện Cài đặt và định dạng');
  assert.match(await general.innerText(), /Định dạng ngày và số/);
  assert.equal(await general.locator('#forestrySettings').count(), 0, 'Tham số báo cáo không còn nằm trong tab chung');
  assert(!(await desktop.locator('#forestrySettings').isVisible()), 'form tham số ẩn khi ở tab chung');
  await desktop.getByRole('tab', { name: 'Tham số báo cáo' }).click();
  assert(await desktop.locator('#forestrySettings').isVisible(), 'form tham số hiện ở tab Tham số báo cáo');
  assert(!(await general.isVisible()), 'tab chung ẩn khi chọn Tham số báo cáo');
  const tabs = desktop.getByRole('tab');
  await desktop.getByRole('tab', { name: 'Tham số báo cáo' }).focus();
  await desktop.keyboard.press('ArrowRight');
  assert.equal(await desktop.getByRole('tab', { name: 'Thông tin công ty' }).getAttribute('aria-selected'), 'true', 'ArrowRight → tab công ty');
  await desktop.keyboard.press('Home');
  assert.equal(await desktop.getByRole('tab', { name: 'Cài đặt và định dạng' }).getAttribute('aria-selected'), 'true', 'Home → tab đầu');
  await desktop.keyboard.press('End');
  assert.equal(await desktop.getByRole('tab', { name: 'Thông tin công ty' }).getAttribute('aria-selected'), 'true', 'End → tab cuối');
  assert.equal(await tabs.filter({ hasText: 'Thông tin công ty' }).count(), 1);

  const web = await browser.newPage();
  web.on('pageerror', (error) => errors.push(error.message));
  await web.route('https://docs.google.com/**', (route) => route.fulfill({ status: 200, contentType: 'text/csv', body: 'x\n' }));
  await web.goto(pathToFileURL(path.join(import.meta.dirname, '../dist/index.html')).href);
  await web.locator('[data-target="cauhinh"]').click();
  assert(!(await web.locator('#configurationTabs').isVisible()), 'web thường không có thanh tab');
  assert(await web.locator('#settingsGeneral').isVisible() && await web.locator('#forestrySettings').isVisible(), 'web thường: cả cài đặt chung và tham số báo cáo cùng hiện');
  assert.deepEqual(errors, []);
  console.log('PASS: 3 tab cấu hình, bàn phím, và chế độ web thường.');
} finally {
  await browser.close();
  await rm(dir, { recursive: true, force: true });
}
