// TC-47 (lớp trang): giấy phép hết hạn GIỮA PHIÊN. Main gửi khóa ghi (desktop-app/readonly-guard.js) vào trang đang chạy bằng
// executeJavaScript (lockRendererWrites), không phải trước khi tải trang. Kiểm trong Chromium thật, trên trang đã mở và đã có giao dịch IndexedDB đang chạy:
//  - giao dịch readwrite đã mở TRƯỚC khóa kết thúc nguyên vẹn (mọi thao tác ghi trước khóa được commit hoặc cùng bị hủy, không có trạng thái nửa chừng);
//  - mọi thao tác ghi MỚI sau khóa (trong cùng giao dịch cũ, giao dịch mới, localStorage, xóa CSDL) bị chặn, đọc vẫn dùng được;
//  - giao dịch đang chạy mà bị hủy trước/sau khóa thì dữ liệu giữ nguyên bản đã commit trước đó (rollback nguyên vẹn).
// Giới hạn: chỉ lớp trang (localStorage/IndexedDB của cửa sổ chính); tác vụ ở Worker, tiến trình main hoặc ghi tệp (sao lưu) không thuộc kiểm thử này.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { launchChromium } from './browser-launcher.mjs';

const require = createRequire(import.meta.url);
const { installReadOnlyGuard, READ_ONLY_CONFIG } = require('../../desktop-app/readonly-guard.js');
const guardSource = '(' + installReadOnlyGuard.toString() + ')(window, ' + JSON.stringify({ ...READ_ONLY_CONFIG, message: 'Giấy phép không còn hợp lệ. Không thể thay đổi dữ liệu.' }) + ')';

const dir = mkdtempSync(path.join(tmpdir(), 'hak-ro-mid-'));
const pageFile = path.join(dir, 'page.html');
writeFileSync(pageFile, '<!doctype html><meta charset="utf-8"><title>t</title><body>trang thử</body>');

const browser = await launchChromium();
try {
  const page = await browser.newPage();
  await page.goto(pathToFileURL(pageFile).href);
  const result = await page.evaluate(async (guardCode) => {
    const out = {};
    const open = () => new Promise((resolve, reject) => {
      const req = indexedDB.open('baocaongay-khoanvay', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('loans', { keyPath: 'id' });
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const finish = (tx) => new Promise((resolve) => { tx.oncomplete = () => resolve('complete'); tx.onabort = () => resolve('abort'); tx.onerror = () => {}; });
    const ids = (db) => new Promise((resolve) => { const r = db.transaction('loans').objectStore('loans').getAllKeys(); r.onsuccess = () => resolve(r.result.sort()); });
    const attempt = (fn) => { try { fn(); return 'ok'; } catch (error) { return error.name; } };
    const db = await open();

    // Trước khi hết hạn: ghi bình thường, chưa có khóa.
    await new Promise((resolve) => { const tx = db.transaction('loans', 'readwrite'); tx.objectStore('loans').put({ id: 'base-1' }); tx.oncomplete = resolve; });
    out.guardBefore = !!window.__hakReadOnlyGuard;
    out.baseline = await ids(db);

    // Giao dịch A: đã ghi 2 dòng và còn mở (giữ sống bằng chuỗi yêu cầu đọc) khi giấy phép hết hạn.
    const txA = db.transaction('loans', 'readwrite');
    const storeA = txA.objectStore('loans');
    storeA.put({ id: 'A-1' }); storeA.put({ id: 'A-2' });
    let keepAlive = true;
    const pump = () => { if (keepAlive) storeA.get('A-1').onsuccess = pump; };
    pump();
    const doneA = finish(txA);

    // Giao dịch B: đã ghi 1 dòng, sẽ bị hủy sau khi khóa.
    const txB = db.transaction('loans', 'readwrite');
    txB.objectStore('loans').put({ id: 'B-1' });
    const doneB = finish(txB);

    // Hết hạn giữa phiên: main chạy khóa ghi trên trang đang mở (đúng đường lockRendererWrites).
    (0, eval)(guardCode);
    out.guardAfter = !!window.__hakReadOnlyGuard;

    // Ghi MỚI sau khóa: trong chính giao dịch A đang mở, giao dịch mới, localStorage, xóa CSDL.
    out.putInOpenTx = attempt(() => storeA.put({ id: 'A-late' }));
    out.deleteInOpenTx = attempt(() => storeA.delete('A-1'));
    out.clearInOpenTx = attempt(() => storeA.clear());
    out.putNewTx = attempt(() => db.transaction('loans', 'readwrite').objectStore('loans').put({ id: 'new-1' }));
    out.lsBusiness = attempt(() => localStorage.setItem('baocaongay_dmdl', '[]'));
    out.lsTheme = attempt(() => localStorage.setItem('baocaongay_ui_theme', '{}'));
    out.deleteDb = attempt(() => indexedDB.deleteDatabase('baocaongay-khoanvay'));
    out.guardTwice = attempt(() => (0, eval)(guardCode));
    // Đọc vẫn dùng được trong giao dịch cũ.
    out.readInOpenTx = await new Promise((resolve) => { const r = storeA.get('A-2'); r.onsuccess = () => resolve(r.result && r.result.id); });

    // Giao dịch A kết thúc đúng cách: dừng giữ sống, chờ commit. Giao dịch B bị hủy.
    keepAlive = false;
    txB.abort();
    out.stateA = await doneA;
    out.stateB = await doneB;
    out.after = await ids(db);
    out.deleteDbStillThere = (await indexedDB.databases()).some((entry) => entry.name === 'baocaongay-khoanvay');
    out.lsBusinessValue = localStorage.getItem('baocaongay_dmdl');
    return out;
  }, guardSource);

  const denied = 'NotAllowedError';
  assert.equal(result.guardBefore, false, 'trước khi hết hạn chưa có khóa');
  assert.equal(result.guardAfter, true, 'khóa được cài vào trang đang chạy');
  assert.deepEqual(result.baseline, ['base-1']);
  for (const name of ['putInOpenTx', 'deleteInOpenTx', 'clearInOpenTx', 'putNewTx', 'lsBusiness', 'deleteDb']) assert.equal(result[name], denied, name + ' phải bị chặn sau khóa');
  assert.equal(result.lsTheme, 'ok', 'chủ đề màu vẫn đổi được (không phải dữ liệu nghiệp vụ)');
  assert.equal(result.guardTwice, 'ok', 'gửi khóa lần hai không lỗi, không phá khóa');
  assert.equal(result.readInOpenTx, 'A-2', 'đọc trong giao dịch cũ vẫn dùng được');
  assert.equal(result.stateA, 'complete', 'giao dịch đã mở trước khóa kết thúc bình thường');
  assert.equal(result.stateB, 'abort');
  // Nguyên vẹn: hai dòng của A (ghi trước khóa) cùng được commit; B bị hủy nên không có; không có dòng nào ghi sau khóa.
  assert.deepEqual(result.after, ['A-1', 'A-2', 'base-1'], 'chỉ dữ liệu ghi trước khóa, nguyên vẹn; không có ghi sau khóa; B đã hoàn nguyên');
  assert.equal(result.deleteDbStillThere, true, 'CSDL nghiệp vụ không bị xóa');
  assert.equal(result.lsBusinessValue, null, 'khóa nghiệp vụ trong localStorage không bị ghi');
  console.log('PASS: hết hạn giữa phiên (lớp trang) — giao dịch IndexedDB đang chạy kết thúc nguyên vẹn, ghi mới sau khóa bị chặn ở mọi đường, giao dịch bị hủy hoàn nguyên, đọc vẫn dùng được.');
} finally {
  await browser.close();
  rmSync(dir, { recursive: true, force: true });
}
