// Thăm dò: bản PRODUCTION (cờ --inspect của Node đã tắt) có điều khiển được giao diện (renderer) qua cổng gỡ lỗi của Chromium không?
// Chạy trên runner CI sau khi đã cài bản production-mode: node desktop-app/tests/probe-production-cdp.mjs <cổng>
// Không dùng Playwright _electron.launch (cần --inspect). Chỉ gắn vào Chromium bằng connectOverCDP.
import { createRequire } from 'node:module';
import path from 'node:path';

const port = Number(process.argv[2]);
if (!Number.isInteger(port) || port < 1024) throw new Error('Cần số cổng hợp lệ.');
const { chromium } = createRequire(path.resolve('app/package.json'))('playwright');
const deadline = Date.now() + 90_000;
let browser = null;
let lastError = null;
while (Date.now() < deadline && !browser) {
  try { browser = await chromium.connectOverCDP('http://127.0.0.1:' + port, { timeout: 5_000 }); }
  catch (error) { lastError = error; await new Promise((resolve) => setTimeout(resolve, 1_500)); }
}
if (!browser) throw new Error('Không gắn được vào cổng gỡ lỗi Chromium ' + port + ': ' + (lastError && lastError.message));
try {
  const contexts = browser.contexts();
  console.log('Số context:', contexts.length);
  let pages = contexts.flatMap((context) => context.pages());
  const waitUntil = Date.now() + 60_000;
  while (!pages.length && Date.now() < waitUntil) {
    await new Promise((resolve) => setTimeout(resolve, 1_000));
    pages = browser.contexts().flatMap((context) => context.pages());
  }
  if (!pages.length) throw new Error('Không có trang nào.');
  for (const page of pages) console.log('Trang:', JSON.stringify({ url: page.url().slice(0, 120), title: await page.title().catch(() => '?') }));
  const page = pages.find((candidate) => /report\.html|index\.html/.test(candidate.url())) || pages[0];
  await page.waitForSelector('#statusText', { timeout: 60_000 });
  console.log('statusText:', JSON.stringify(await page.locator('#statusText').innerText()));
  console.log('PASS: điều khiển được giao diện bản production qua CDP (Playwright không cần --inspect).');
} finally {
  await browser.close().catch(() => {});
}
