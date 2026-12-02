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
      overdue: (id) => { window.__tasks.overdue = (window.__tasks.overdue || []).concat(id); },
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

  // ---- Vòng đời mở rộng (BC-R02/R03) ----
  {
    const ctx = await browser.newContext();
    await ctx.addInitScript(() => {
      window.__tasks = { open: new Map(), began: 0, ended: 0, overdue: [] };
      let n = 0;
      window.hakTask = {
        begin: (name) => { const id = ++n; window.__tasks.open.set(id, name); window.__tasks.began++; return id; },
        overdue: (id) => { window.__tasks.overdue.push(window.__tasks.open.get(id)); },
        end: (id) => { if (window.__tasks.open.delete(id)) window.__tasks.ended++; }
      };
    });
    await ctx.addInitScript(guardSource);
    const releaseHang = [];
    await ctx.route('https://docs.google.com/**', async (route) => {
      if (route.request().url().includes('hang')) { await new Promise((resolve) => releaseHang.push(resolve)); return route.abort().catch(() => {}); }
      return route.fulfill({ status: 200, contentType: 'text/csv', body: 'x,y\n' + 'z'.repeat(1000) });
    });
    const p = await ctx.newPage();
    await p.clock.install();
    await p.goto(pathToFileURL(file).href);
    const openNames = () => p.evaluate(() => [...window.__tasks.open.values()]);

    // fetch: nhận header KHÔNG phải hoàn thành; đọc xong body mới kết thúc.
    const response = await p.evaluateHandle(() => fetch('https://docs.google.com/spreadsheets/d/e/x/pub?output=csv'));
    assert.deepEqual(await openNames(), ['fetch'], 'đã nhận response nhưng chưa đọc body thì vẫn là tác vụ');
    await p.evaluate((r) => r.text(), response);
    assert.deepEqual(await openNames(), [], 'đọc xong body thì kết thúc');

    // Quá hạn KHÔNG phải hoàn thành: fetch POST treo không bị hủy/ngắt, chỉ bị đánh dấu quá hạn.
    p.evaluate(() => { window.__postDone = false; fetch('https://docs.google.com/hang-post', { method: 'POST', body: 'x' }).catch(() => {}).finally(() => { window.__postDone = true; }); });
    await p.waitForFunction(() => window.__tasks.open.size === 1);
    await p.clock.fastForward(121000);
    assert.deepEqual(await openNames(), ['fetch'], 'POST quá hạn vẫn còn trong danh sách (không tự xóa)');
    assert.deepEqual(await p.evaluate(() => window.__tasks.overdue), ['fetch'], 'đánh dấu quá hạn');
    assert.equal(await p.evaluate(() => window.__postDone), false, 'POST không bị ép hủy');
    // fetch GET treo: quá hạn thì hủy; hủy được xác nhận (fetch bị từ chối) mới kết thúc.
    const getResult = p.evaluate(() => fetch('https://docs.google.com/hang-get').then(() => 'ok', (e) => e.name));
    await p.waitForFunction(() => window.__tasks.open.size === 2);
    await p.clock.fastForward(121000);
    assert.equal(await getResult, 'AbortError', 'GET quá hạn bị hủy');
    await p.waitForFunction(() => window.__tasks.open.size === 1);
    releaseHang.splice(0).forEach((resolve) => resolve());
    await p.waitForFunction(() => window.__postDone === true);
    assert.deepEqual(await openNames(), [], 'POST xong thật thì mới kết thúc');

    // Worker có id: tin nhắn tiến độ không kết thúc; phản hồi cùng id mới kết thúc; phản hồi id khác không; nhiều tác vụ song song.
    const workerResult = await p.evaluate(async () => {
      const url = URL.createObjectURL(new Blob([`onmessage = (e) => { const id = e.data.id; postMessage({ id, progress: 50 }); setTimeout(() => postMessage({ id, result: id }), id === 1 ? 300 : 100); };`]));
      const w = new Worker(url);
      const seen = [];
      w.onmessage = (e) => seen.push(e.data);
      w.postMessage({ id: 1 }); w.postMessage({ id: 2 });
      await new Promise((resolve) => setTimeout(resolve, 0));
      await new Promise((resolve) => { const t = setInterval(() => { if (seen.some((m) => m.id === 2 && m.result)) { clearInterval(t); resolve(); } }, 5); });
      const afterFast = window.__tasks.open.size;   // id 2 xong, id 1 còn chạy
      await new Promise((resolve) => { const t = setInterval(() => { if (seen.some((m) => m.id === 1 && m.result)) { clearInterval(t); resolve(); } }, 5); });
      await new Promise((resolve) => setTimeout(resolve, 20));
      const idle = window.__tasks.open.size;
      w.postMessage({ id: 3 });
      const running = window.__tasks.open.size;
      w.terminate();
      return { afterFast, idle, running, afterTerminate: window.__tasks.open.size };
    });
    assert.deepEqual(workerResult, { afterFast: 1, idle: 0, running: 1, afterTerminate: 0 }, 'tương quan theo id, tiến độ không kết thúc, terminate kết thúc: ' + JSON.stringify(workerResult));

    // Nâng cấp schema IndexedDB là tác vụ; hakTrack bao cả chuỗi xử lý nghiệp vụ.
    const upgrade = await p.evaluate(async () => {
      let during = false;
      await new Promise((resolve, reject) => {
        const request = indexedDB.open('guard-upgrade', 1);
        request.onupgradeneeded = () => { during = [...window.__tasks.open.values()].includes('indexeddb-schema'); request.result.createObjectStore('s'); };
        request.onsuccess = () => { request.result.close(); resolve(); };
        request.onerror = () => reject(request.error);
      });
      await new Promise((resolve) => setTimeout(resolve, 20));
      return { during, after: [...window.__tasks.open.values()].includes('indexeddb-schema') };
    });
    assert.deepEqual(upgrade, { during: true, after: false });
    const tracked = await p.evaluate(async () => {
      const promise = window.hakTrack('nghiep-vu', async () => { await new Promise((resolve) => setTimeout(resolve, 5)); return 7; });
      const during = [...window.__tasks.open.values()].includes('nghiep-vu');
      const value = await promise;
      let failed = false;
      await window.hakTrack('loi', () => Promise.reject(new Error('x'))).catch(() => { failed = true; });
      return { during, value, failed, open: window.__tasks.open.size };
    });
    assert.deepEqual(tracked, { during: true, value: 7, failed: true, open: 0 });
    // Đang đóng công ty: yêu cầu hủy tác vụ ĐỌC → fetch GET treo bị hủy, fetch đọc mới bị từ chối ngay (không tạo tác vụ), POST không bị ép; nối lại thì fetch bình thường.
    {
      const pending = p.evaluate(() => fetch('https://docs.google.com/hang-get-2').then(() => 'ok', (e) => e.name));
      await p.waitForFunction(() => [...window.__tasks.open.values()].filter((n) => n === 'fetch').length >= 1);
      const before = await p.evaluate(() => window.__tasks.began);
      await p.evaluate(() => window.__hakAbortReads());
      assert.equal(await pending, 'AbortError', 'tác vụ đọc đang chạy bị hủy khi đóng công ty');
      const refused = await p.evaluate(() => fetch('https://docs.google.com/spreadsheets/d/e/x/pub?output=csv').then(() => 'ok', (e) => e.name));
      assert.equal(refused, 'AbortError', 'đang đóng: fetch đọc mới bị từ chối');
      assert.equal(await p.evaluate(() => window.__tasks.began), before, 'fetch bị từ chối không tạo tác vụ');
      await p.evaluate(() => window.__hakResumeReads());
      assert.equal(await p.evaluate(() => fetch('https://docs.google.com/spreadsheets/d/e/x/pub?output=csv').then((r) => r.text()).then((t) => t.length > 0)), true, 'nối lại: fetch bình thường');
    }
    await ctx.close();
  }
  console.log('PASS: theo dõi tác vụ trang — fetch, ghi IndexedDB, Web Worker đăng ký/kết thúc đúng; đọc không là tác vụ.');
} finally {
  await browser.close();
}
