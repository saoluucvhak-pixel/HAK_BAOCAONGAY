// [2026-10-29] Chọn giao diện (menu trái): 5 chủ đề × Sáng / Tối / Theo máy. Kiểm tra trên bản build:
// đổi màu đúng, lưu lại khi tải trang (áp ngay trong <head>, không chớp màu), không đụng dữ liệu/sao lưu.
// Chạy: npm run test:theme-picker   (tuỳ chọn: node tests/test-theme-picker.mjs <đường dẫn index.html>)
import { launchChromium } from './browser-launcher.mjs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../dist/index.html');
let pass = 0, fail = 0;
const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'OK   ' : 'FAIL ') + n + (x !== undefined ? '  [' + x + ']' : '')); };
const EXPECT = { // --accent mong đợi (sáng / tối) — khớp bảng màu trong main.css
  frost: ['#175c9c', '#9ed3ff'], forest: ['#20653e', '#9ce3b3'], night: ['#176277', '#59dcea'],
  luxe: ['#1d3a63', '#d4b06a'], classic: ['#0e7c86', '#21b5c0'], navy: ['#1e3a8a', '#7aa2ff'], ngoc: ['#047857', '#34d399'], neutral: ['#334155', '#cbd5e1'],
};
const browser = await launchChromium();
const ctx = await browser.newContext({ colorScheme: 'light' });
const page = await ctx.newPage();
const errors = []; page.on('pageerror', (e) => errors.push(e.message));
await page.route('https://docs.google.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/csv', body: 'x\n' }));
await page.goto('file://' + DIST); await page.waitForTimeout(1200);
const accent = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim().toLowerCase());
check('Mặc định: Kính Sương, theo máy (máy đang sáng)', (await page.inputValue('#themeSkin')) === 'frost' && (await page.inputValue('#themeMode')) === 'auto' && (await accent()) === EXPECT.frost[0], await accent());
for (const [skin, [light, dark]] of Object.entries(EXPECT)) {
  await page.selectOption('#themeSkin', skin);
  await page.selectOption('#themeMode', 'light'); const a1 = await accent();
  await page.selectOption('#themeMode', 'dark'); const a2 = await accent();
  check(skin + ': sáng ' + light + ', tối ' + dark, a1 === light && a2 === dark, a1 + ' / ' + a2);
}
// Theo máy: máy chuyển sang tối thì tự tối
await page.selectOption('#themeSkin', 'navy'); await page.selectOption('#themeMode', 'auto');
await page.emulateMedia({ colorScheme: 'dark' });
check('Theo máy: máy tối → Navy tối', (await accent()) === EXPECT.navy[1], await accent());
await page.emulateMedia({ colorScheme: 'light' });
// Lưu khi tải lại trang — áp trong <head> trước khi app chạy
await page.selectOption('#themeSkin', 'ngoc'); await page.selectOption('#themeMode', 'dark');
await page.reload({ waitUntil: 'domcontentloaded' });
const early = await page.evaluate(() => [document.documentElement.getAttribute('data-skin'), document.documentElement.getAttribute('data-theme')]);
check('Tải lại trang: Ngọc bích tối được áp ngay từ <head>', early[0] === 'ngoc' && early[1] === 'dark', early.join(','));
await page.waitForTimeout(1000);
check('Tải lại trang: 2 ô chọn hiện đúng lựa chọn đã lưu', (await page.inputValue('#themeSkin')) === 'ngoc' && (await page.inputValue('#themeMode')) === 'dark');
// Không nằm trong file sao lưu dữ liệu
const backupKeys = await page.evaluate(() => Object.keys(window.app.storageService.exportAll().data));
check('Lựa chọn giao diện KHÔNG nằm trong file sao lưu dữ liệu', !backupKeys.some((k) => /theme/i.test(k)), backupKeys.join(','));
// Hỏng dữ liệu đã lưu → về mặc định, không lỗi
await page.evaluate(() => localStorage.setItem('baocaongay_ui_theme', '{hỏng'));
await page.reload(); await page.waitForTimeout(1000);
check('Dữ liệu chọn giao diện hỏng → về Kính Sương mặc định, không lỗi', (await page.inputValue('#themeSkin')) === 'frost' && errors.length === 0, errors.join(' | '));
// Đã lưu Luxe → vẫn Luxe sau khi tải lại
await page.evaluate(() => localStorage.setItem('baocaongay_ui_theme', JSON.stringify({ skin: 'luxe', mode: 'auto' })));
await page.reload(); await page.waitForTimeout(1000);
check('Đã lưu Luxe → vẫn Luxe sau khi tải lại', (await page.inputValue('#themeSkin')) === 'luxe' && (await accent()) === EXPECT.luxe[0], await accent());
// Khóa lưu có skin lạ → Kính Sương
await page.evaluate(() => localStorage.setItem('baocaongay_ui_theme', JSON.stringify({ skin: 'khonghople', mode: 'auto' })));
await page.reload(); await page.waitForTimeout(1000);
check('Skin lạ → Kính Sương', (await page.inputValue('#themeSkin')) === 'frost');
// Chọn Kính Đêm → tự chuyển chế độ tối
await page.selectOption('#themeMode', 'light'); await page.selectOption('#themeSkin', 'night');
check('Chọn Kính Đêm → chế độ tối tự bật', (await page.inputValue('#themeMode')) === 'dark' && (await accent()) === EXPECT.night[1], await accent());
// Cài đặt → Giao diện đồng bộ với bộ chọn nhanh
await page.evaluate(() => localStorage.removeItem('baocaongay_ui_theme'));
await page.reload(); await page.waitForTimeout(1000);
await page.click('.item[data-target="cauhinh"]');
await page.selectOption('#settingsThemeSkin', 'forest');
check('Cài đặt: chọn Kính Lục → bộ chọn nhanh và màu đổi theo', (await page.inputValue('#themeSkin')) === 'forest' && (await accent()) === EXPECT.forest[0], await page.inputValue('#themeSkin'));
await page.reload(); await page.waitForTimeout(1000);
await page.click('.item[data-target="cauhinh"]');
check('Cài đặt: lựa chọn được nhớ sau khi mở lại', (await page.inputValue('#settingsThemeSkin')) === 'forest' && (await page.inputValue('#themeSkin')) === 'forest');
await page.selectOption('#themeMode', 'dark');
check('Bộ chọn nhanh: đổi chế độ → ô trong Cài đặt đổi theo', (await page.inputValue('#settingsThemeMode')) === 'dark');
await page.selectOption('#settingsThemeSkin', 'night');
check('Cài đặt: chọn Kính Đêm → chế độ tối ở cả hai nơi', (await page.inputValue('#themeMode')) === 'dark' && (await page.inputValue('#settingsThemeMode')) === 'dark');
// Cửa sổ hẹp / phóng 150% (1280×720 ÷ 1,5 ≈ 853×480): không tràn ngang, mục menu vẫn bấm được
for (const skin of ['frost', 'forest', 'night']) {
  for (const [w, h] of [[853, 480], [400, 800]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.selectOption('#themeSkin', skin);
    await page.waitForTimeout(150);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    check(skin + ' ' + w + '×' + h + ': không tràn ngang', overflow <= 0, 'dư ' + overflow + 'px');
    let reachable = true;
    for (const target of ['danhmuc', 'cauhinh']) {
      // Cửa sổ ≤ 880px: menu trái thu thành ngăn kéo, mở bằng nút .side-toggle
      if (await page.locator('.side-toggle').isVisible()) await page.click('.side-toggle');
      try { await page.click('.side .item[data-target="' + target + '"]', { timeout: 3000 }); }
      catch { reachable = false; }
      if (reachable) reachable = await page.evaluate((t) => !document.getElementById('sec-' + t).hidden && getComputedStyle(document.getElementById('sec-' + t)).display !== 'none', target);
    }
    check(skin + ' ' + w + '×' + h + ': bấm được mục Danh mục và Cấu hình', reachable);
  }
}
// localStorage bị chặn (chế độ riêng tư): vẫn áp Kính Sương ngay từ <head>, không chớp màu Luxe
const blocked = await browser.newContext({ colorScheme: 'light' });
const blockedPage = await blocked.newPage();
await blockedPage.addInitScript(() => {
  Object.defineProperty(window, 'localStorage', { get() { throw new Error('storage blocked'); } });
  // Ghi lại skin tại thời điểm <body> vừa xuất hiện (trước khi mã module của app chạy và trước khi vẽ lần đầu)
  window.__skinAtBody = 'chưa có body';
  new MutationObserver((records, observer) => {
    if (document.body) { window.__skinAtBody = String(document.documentElement.getAttribute('data-skin')); observer.disconnect(); }
  }).observe(document, { childList: true, subtree: true });
});
await blockedPage.route('https://docs.google.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/csv', body: 'x\n' }));
await blockedPage.goto('file://' + DIST, { waitUntil: 'domcontentloaded' });
const earlySkin = await blockedPage.evaluate(() => window.__skinAtBody);
check('localStorage bị chặn: <head> áp Kính Sương ngay (không chớp Luxe)', earlySkin === 'frost', String(earlySkin));
await blockedPage.close(); await blocked.close();
await browser.close();
console.log(`\n=== RESULT: ${pass} passed, ${fail} failed ===`);
process.exit(fail ? 1 : 0);
