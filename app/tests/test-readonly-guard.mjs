// Khóa "Chỉ xem" ở lớp lưu trữ (desktop-app/readonly-guard.js) chạy trong Chromium thật: localStorage, IndexedDB, nâng cấp lược đồ,
// ghi kiểu thuộc tính, đọc vẫn dùng được, và vai trò không bị khóa (không cài guard) ghi bình thường.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { launchChromium } from './browser-launcher.mjs';

const require = createRequire(import.meta.url);
const { installReadOnlyGuard } = require('../../desktop-app/readonly-guard.js');

// Cùng cấu hình main.js dùng cho vai trò view (các khóa/CSDL lấy từ mã nguồn app).
const config = {
  allowLocalStorageKeys: ['baocaongay_ui_theme', 'baocaongay_log_level'],
  allowDatabases: ['baocaongay-offline'],
  message: 'Chế độ chỉ xem: không thể thay đổi dữ liệu.'
};
const guardSource = '(' + installReadOnlyGuard.toString() + ')(window, ' + JSON.stringify(config) + ')';

const dir = mkdtempSync(path.join(tmpdir(), 'hak-ro-'));
const pageFile = path.join(dir, 'page.html');
writeFileSync(pageFile, '<!doctype html><meta charset="utf-8"><title>t</title><body>trang thử</body>');
const url = pathToFileURL(pageFile).href;

const browser = await launchChromium();
try {
  // ---------- Vai trò view: có guard ----------
  const context = await browser.newContext();
  await context.addInitScript(guardSource);
  const page = await context.newPage();
  await page.goto(url);
  const result = await page.evaluate(async () => {
    const out = {};
    const attempt = async (name, fn) => { try { await fn(); out[name] = 'ok'; } catch (e) { out[name] = e.name; } };
    const open = (name, version, upgrade) => new Promise((resolve, reject) => {
      const req = indexedDB.open(name, version);
      req.onupgradeneeded = () => upgrade && upgrade(req.result, req.transaction);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const done = (tx) => new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error || new Error('abort')); });

    // localStorage
    await attempt('ls-business-set', () => localStorage.setItem('baocaongay_dmdl', '[]'));
    await attempt('ls-theme-set', () => localStorage.setItem('baocaongay_ui_theme', '{"a":1}'));
    await attempt('ls-property-write', () => { localStorage.baocaongay_bank_info = 'x'; });
    await attempt('ls-property-delete', () => { delete localStorage.baocaongay_ui_theme_zzz; });
    await attempt('ls-remove-business', () => localStorage.removeItem('baocaongay_dmdl'));
    await attempt('ls-clear', () => localStorage.clear());
    await attempt('ls-prototype-call', () => Storage.prototype.setItem.call(localStorage, 'baocaongay_tau_assign', '{}'));
    out.lsBusinessValue = localStorage.getItem('baocaongay_dmdl');
    out.lsThemeValue = localStorage.getItem('baocaongay_ui_theme');
    out.lsLength = localStorage.length;
    out.lsReadByProperty = localStorage.baocaongay_ui_theme;

    // IndexedDB: CSDL nghiệp vụ (nâng cấp lược đồ + migration được phép, ghi của người dùng thì không)
    const loan = await open('baocaongay-khoanvay', 1, (db) => { const s = db.createObjectStore('loans', { keyPath: 'id' }); s.put({ id: 'seed', v: 1 }); });
    out.schemaSeedAllowed = await new Promise((resolve) => { const r = loan.transaction('loans').objectStore('loans').get('seed'); r.onsuccess = () => resolve(r.result && r.result.v); });
    await attempt('idb-add', () => loan.transaction('loans', 'readwrite').objectStore('loans').add({ id: 'a' }));
    await attempt('idb-put', () => loan.transaction('loans', 'readwrite').objectStore('loans').put({ id: 'seed', v: 2 }));
    await attempt('idb-delete', () => loan.transaction('loans', 'readwrite').objectStore('loans').delete('seed'));
    await attempt('idb-clear', () => loan.transaction('loans', 'readwrite').objectStore('loans').clear());
    await attempt('idb-cursor-update', () => new Promise((resolve, reject) => {
      const req = loan.transaction('loans', 'readwrite').objectStore('loans').openCursor();
      req.onsuccess = () => { const c = req.result; if (!c) return resolve(); try { c.update({ id: 'seed', v: 9 }); resolve(); } catch (e) { reject(e); } };
      req.onerror = () => reject(req.error);
    }));
    await attempt('idb-cursor-delete', () => new Promise((resolve, reject) => {
      const req = loan.transaction('loans', 'readwrite').objectStore('loans').openCursor();
      req.onsuccess = () => { const c = req.result; if (!c) return resolve(); try { c.delete(); resolve(); } catch (e) { reject(e); } };
      req.onerror = () => reject(req.error);
    }));
    await attempt('idb-delete-database', () => indexedDB.deleteDatabase('baocaongay-khoanvay'));
    out.idbAfter = await new Promise((resolve) => { const r = loan.transaction('loans').objectStore('loans').getAll(); r.onsuccess = () => resolve(r.result); });
    loan.close();

    // IndexedDB: bộ nhớ đệm offline vẫn ghi được (để xem được báo cáo khi mất mạng)
    const cache = await open('baocaongay-offline', 1, (db) => db.createObjectStore('sheets', { keyPath: 'url' }));
    await attempt('cache-put', async () => { const tx = cache.transaction('sheets', 'readwrite'); tx.objectStore('sheets').put({ url: 'u', text: 't' }); await done(tx); });
    out.cacheValue = await new Promise((resolve) => { const r = cache.transaction('sheets').objectStore('sheets').get('u'); r.onsuccess = () => resolve(r.result && r.result.text); });
    cache.close();

    out.toastShown = document.body.innerText.includes('Chế độ chỉ xem') || !!document.querySelector('[role="alert"]');
    out.ribbon = !!document.getElementById('hakReadOnlyRibbon');
    return out;
  });

  const denied = 'NotAllowedError';
  assert.equal(result['ls-business-set'], denied, 'view không ghi khóa nghiệp vụ');
  assert.equal(result['ls-theme-set'], 'ok', 'view vẫn đổi được chủ đề màu');
  assert.equal(result['ls-property-write'], denied, 'ghi kiểu thuộc tính cũng bị chặn');
  assert.equal(result['ls-remove-business'], denied);
  assert.equal(result['ls-clear'], denied);
  assert.equal(result['ls-prototype-call'], denied, 'gọi thẳng nguyên mẫu không vượt được');
  assert.equal(result.lsBusinessValue, null);
  assert.equal(result.lsThemeValue, '{"a":1}');
  assert.equal(result.lsReadByProperty, '{"a":1}', 'đọc kiểu thuộc tính vẫn dùng được');
  assert.equal(result.lsLength, 1, 'chỉ có khóa giao diện');
  assert.equal(result.schemaSeedAllowed, 1, 'nâng cấp lược đồ do app khởi tạo vẫn chạy');
  for (const name of ['idb-add', 'idb-put', 'idb-delete', 'idb-clear', 'idb-cursor-update', 'idb-cursor-delete', 'idb-delete-database']) {
    assert.equal(result[name], denied, name + ' phải bị chặn');
  }
  assert.deepEqual(result.idbAfter, [{ id: 'seed', v: 1 }], 'dữ liệu nghiệp vụ không đổi');
  assert.equal(result['cache-put'], 'ok');
  assert.equal(result.cacheValue, 't', 'bộ nhớ đệm offline vẫn ghi được');
  assert.equal(result.ribbon, true, 'có dải thông báo Chỉ xem');
  assert.equal(result.toastShown, true, 'có thông báo khi bị chặn');

  // Tải lại trang: guard cài lại, dữ liệu nghiệp vụ vẫn nguyên, không treo.
  await page.reload();
  assert.equal(await page.evaluate(() => localStorage.getItem('baocaongay_dmdl')), null);
  await context.close();

  // ---------- Vai trò không bị khóa (admin/single/entry): không cài guard → ghi bình thường ----------
  const free = await browser.newContext();
  const freePage = await free.newPage();
  await freePage.goto(url);
  const freeResult = await freePage.evaluate(async () => {
    localStorage.setItem('baocaongay_dmdl', '[1]');
    const db = await new Promise((resolve, reject) => { const r = indexedDB.open('baocaongay-khoanvay', 1); r.onupgradeneeded = () => r.result.createObjectStore('loans', { keyPath: 'id' }); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
    await new Promise((resolve, reject) => { const tx = db.transaction('loans', 'readwrite'); tx.objectStore('loans').put({ id: 'a' }); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); });
    return { ls: localStorage.getItem('baocaongay_dmdl'), guard: !!window.__hakReadOnlyGuard };
  });
  assert.deepEqual(freeResult, { ls: '[1]', guard: false });
  await free.close();

  // ---------- Cài hai lần không làm hỏng trang ----------
  const twice = await browser.newContext();
  await twice.addInitScript(guardSource);
  await twice.addInitScript(guardSource);
  const twicePage = await twice.newPage();
  await twicePage.goto(url);
  assert.equal(await twicePage.evaluate(() => { try { localStorage.setItem('k', 'v'); return 'ok'; } catch (e) { return e.name; } }), denied);
  await twice.close();
  console.log('PASS: khóa chỉ xem ở lớp lưu trữ — localStorage, IndexedDB, nâng cấp lược đồ, cache offline, ghi thuộc tính, cài hai lần.');
} finally {
  await browser.close();
  rmSync(dir, { recursive: true, force: true });
}
