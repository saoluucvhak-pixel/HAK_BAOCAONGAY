// Theo dõi tác vụ bất đồng bộ của trang (desktop-app/renderer-task-guard.js) trong Chromium thật: fetch, ghi IndexedDB, Web Worker.
// Mỗi tác vụ phải đăng ký (begin) khi bắt đầu, kết thúc (end) khi xong, và API gốc vẫn trả kết quả đúng. Đọc IndexedDB không tạo tác vụ.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { launchChromium } from './browser-launcher.mjs';

const require = createRequire(import.meta.url);
const { installTaskGuard } = require('../../desktop-app/renderer-task-guard.js');
const guardSource = '(' + installTaskGuard.toString() + ')(window)';
const dir = mkdtempSync(path.join(tmpdir(), 'hak-task-'));
const file = path.join(dir, 'page.html');
writeFileSync(file, '<!doctype html><meta charset="utf-8"><title>t</title><body>trang thử</body>');

const browser = await launchChromium();
try {
  const context = await browser.newContext();
  // Cầu nối giả của preload: ghi lại begin/end.
  await context.addInitScript(() => {
    window.__tasks = { open: new Map(), began: 0, ended: 0 };
    let n = 0;
    window.hakTask = {
      begin: (name) => { const id = ++n; window.__tasks.open.set(id, name); window.__tasks.began++; return id; },
      end: (id) => { if (window.__tasks.open.delete(id)) window.__tasks.ended++; }
    };
  });
  await context.addInitScript(guardSource);
  await context.route('https://docs.google.com/**', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 300));
    await route.fulfill({ status: 200, contentType: 'text/csv', body: 'a,b\n1,2\n' });
  });
  const page = await context.newPage();
  await page.goto(pathToFileURL(file).href);
  const open = () => page.evaluate(() => [...window.__tasks.open.values()]);

  // fetch: đang chạy thì có tác vụ; xong thì hết; kết quả đúng.
  const fetching = page.evaluate(async () => (await fetch('https://docs.google.com/spreadsheets/d/e/x/pub?output=csv')).text());
  await page.waitForFunction(() => window.__tasks.open.size === 1);
  assert.deepEqual(await open(), ['fetch']);
  assert.equal(await fetching, 'a,b\n1,2\n');
  assert.deepEqual(await open(), [], 'fetch xong thì không còn tác vụ');
  // fetch lỗi mạng vẫn kết thúc tác vụ.
  await page.evaluate(() => fetch('https://khong-ton-tai.invalid/x').catch(() => {}));
  assert.deepEqual(await open(), [], 'fetch lỗi vẫn kết thúc tác vụ');

  // IndexedDB: readwrite là tác vụ cho tới khi complete; readonly không phải.
  const idb = await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('task-guard-test', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('s');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const before = window.__tasks.began;
    const tx = db.transaction('s', 'readwrite');
    tx.objectStore('s').put(1, 'k');
    const during = [...window.__tasks.open.values()].includes('indexeddb');
    await new Promise((resolve) => { tx.oncomplete = resolve; });
    await new Promise((resolve) => setTimeout(resolve, 20));
    const afterWrite = [...window.__tasks.open.values()].includes('indexeddb');
    const read = db.transaction('s', 'readonly');
    const value = await new Promise((resolve) => { const r = read.objectStore('s').get('k'); r.onsuccess = () => resolve(r.result); });
    db.close();
    return { during, afterWrite, value, readStarted: window.__tasks.began - before };
  });
  assert.equal(idb.during, true, 'ghi IndexedDB đang chạy là tác vụ');
  assert.equal(idb.afterWrite, false, 'ghi xong thì hết tác vụ');
  assert.equal(idb.value, 1, 'API gốc trả đúng dữ liệu');
  assert.equal(idb.readStarted, 1, 'chỉ giao dịch ghi được đăng ký, giao dịch đọc không');
  assert.deepEqual(await open(), []);

  // Worker: từ lúc postMessage đến khi nhận phản hồi.
  const worker = await page.evaluate(async () => {
    const url = URL.createObjectURL(new Blob(['onmessage = (e) => setTimeout(() => postMessage(e.data * 2), 200);']));
    const w = new Worker(url);
    const answer = new Promise((resolve) => { w.onmessage = (e) => resolve(e.data); });
    w.postMessage(21);
    const during = [...window.__tasks.open.values()].includes('worker');
    const value = await answer;
    await new Promise((resolve) => setTimeout(resolve, 20));
    return { during, value, after: [...window.__tasks.open.values()].includes('worker') };
  });
  assert.equal(worker.during, true);
  assert.equal(worker.value, 42);
  assert.equal(worker.after, false);
  const totals = await page.evaluate(() => ({ began: window.__tasks.began, ended: window.__tasks.ended, open: window.__tasks.open.size }));
  assert.equal(totals.open, 0);
  assert.equal(totals.began, totals.ended, 'mọi tác vụ đều được kết thúc');
  // Cài hai lần không bọc hai lần.
  await page.evaluate((source) => { (0, eval)(source); }, guardSource);
  await page.evaluate(() => fetch('https://docs.google.com/spreadsheets/d/e/y/pub?output=csv').then((r) => r.text()));
  const again = await page.evaluate(() => window.__tasks.began);
  assert.equal(again, totals.began + 1, 'cài lại guard không nhân đôi tác vụ');
  console.log('PASS: theo dõi tác vụ trang — fetch, ghi IndexedDB, Web Worker đăng ký/kết thúc đúng; đọc không là tác vụ.');
} finally {
  await browser.close();
}
