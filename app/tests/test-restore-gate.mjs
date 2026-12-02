// Cổng khôi phục bằng chọn file (desktop-app/preload.js, installRestoreGate) chạy trong Chromium thật: chạy đúng file preload.js với Electron giả,
// chọn file bằng sự kiện `change` thật. Kiểm tra: chỉ khi main xác minh hợp lệ thì app mới nhận sự kiện; lỗi/từ chối/không trả lời → chặn.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { launchChromium } from './browser-launcher.mjs';

const preloadSource = readFileSync(new URL('../../desktop-app/preload.js', import.meta.url), 'utf8');
const browser = await launchChromium();
try {
  const context = await browser.newContext();
  const page = await context.newPage();
  const verdicts = [];            // hàng đợi câu trả lời của "main" cho mỗi lần xác minh
  const asked = [];
  const holds = [];               // câu trả lời của lần xác minh tương ứng chỉ được trả sau khi hold được giải phóng
  await page.exposeFunction('__verify', async (filePath) => {
    asked.push(filePath);
    const next = verdicts.shift();
    const hold = holds.shift();
    if (hold) await hold;
    if (next === 'throw') throw new Error('main không trả lời');
    return next;
  });
  await page.setContent(`<!doctype html><meta charset="utf-8"><body>
    <input type="file" id="btnRestoreDataInput"><input type="file" id="tienVayFileInput"><p id="backupRestoreStatus"></p></body>`);
  await page.evaluate((source) => {
    window.__handled = [];
    const electron = {
      contextBridge: { exposeInMainWorld: (name, api) => { window[name] = api; } },
      ipcRenderer: {
        sendSync: () => ({ readOnly: false, guard: '' }),
        invoke: (channel, arg) => (channel === 'hak-verify-restore-file' ? window.__verify(arg) : Promise.resolve({ ok: true })),
        send: () => {},
        on: () => {},
      },
      webFrame: { executeJavaScript: () => Promise.resolve() },
      webUtils: { getPathForFile: (file) => 'C:\\Sao luu\\' + file.name },
    };
    new Function('require', 'module', source)((name) => (name === 'electron' ? electron : null), {});
    // Bộ nghe của "app", đăng ký SAU preload giống legacy-app.js: đọc e.target.files rồi reset ô chọn.
    for (const id of ['btnRestoreDataInput', 'tienVayFileInput']) {
      const input = document.getElementById(id);
      input.addEventListener('change', (e) => { window.__handled.push(id + ':' + (e.target.files[0] ? e.target.files[0].name : '')); });
    }
  }, preloadSource);

  const pick = (id, name, text = '{"data":{}}') => page.setInputFiles('#' + id, { name, mimeType: 'application/json', buffer: Buffer.from(text) });
  const settle = async () => { await page.waitForTimeout(150); };
  const handled = () => page.evaluate(() => window.__handled.slice());
  const status = () => page.evaluate(() => document.getElementById('backupRestoreStatus').textContent);
  const inputValue = () => page.evaluate(() => document.getElementById('btnRestoreDataInput').value);

  // 1) Hợp lệ: main xác minh đường dẫn thật → app nhận đúng một sự kiện, sau khi xác minh.
  verdicts.push({ ok: true });
  await pick('btnRestoreDataInput', 'BaoCaoNgay_Backup_2026-12-01.json');
  await page.waitForFunction(() => window.__handled.length === 1);
  assert.deepEqual(await handled(), ['btnRestoreDataInput:BaoCaoNgay_Backup_2026-12-01.json']);
  assert.deepEqual(asked, ['C:\\Sao luu\\BaoCaoNgay_Backup_2026-12-01.json'], 'main nhận đường dẫn thật của file');

  // 2) Chọn lại cùng file: vẫn phải xác minh lại (không "nhớ" lần trước).
  await page.evaluate(() => { document.getElementById('btnRestoreDataInput').value = ''; });
  verdicts.push({ ok: true });
  await pick('btnRestoreDataInput', 'BaoCaoNgay_Backup_2026-12-01.json');
  await page.waitForFunction(() => window.__handled.length === 2);
  assert.equal(asked.length, 2);

  // 3) Bị từ chối (khác MST...): app KHÔNG nhận sự kiện, ô chọn được xóa, người dùng thấy lý do.
  verdicts.push({ ok: false, code: 'MST_MISMATCH', error: 'Bản sao lưu thuộc công ty khác (MST 0100000001).' });
  await pick('btnRestoreDataInput', 'BaoCaoNgay_Backup_2026-11-01.json');
  await page.waitForFunction(() => document.getElementById('backupRestoreStatus').textContent.includes('MST 0100000001'));
  await settle();
  assert.equal((await handled()).length, 2, 'app không nhận file bị từ chối');
  assert.match(await status(), /Không khôi phục được: Bản sao lưu thuộc công ty khác/);
  assert.equal(await inputValue(), '', 'ô chọn file được xóa');

  // 4) Main lỗi/không trả lời → fail closed.
  verdicts.push('throw');
  await pick('btnRestoreDataInput', 'x.json');
  await page.waitForFunction(() => document.getElementById('backupRestoreStatus').textContent.includes('không xác minh được'));
  await settle();
  assert.equal((await handled()).length, 2);

  // 5) Trả lời sai định dạng (không có ok === true) → chặn.
  for (const bad of [undefined, null, 'ok', { ok: 'true' }, { ok: 1 }, {}]) {
    verdicts.push(bad);
    await pick('btnRestoreDataInput', 'y.json');
    await settle();
    assert.equal((await handled()).length, 2, 'trả lời không hợp lệ không được mở cổng: ' + JSON.stringify(bad));
    await page.evaluate(() => { document.getElementById('btnRestoreDataInput').value = ''; });
  }

  // 6) Trang tự phát sự kiện change giả khi đang có file bị từ chối: vẫn đi qua cổng, không vượt được.
  verdicts.push({ ok: false, error: 'từ chối' });
  await pick('btnRestoreDataInput', 'z.json');
  const before = asked.length;
  await page.waitForFunction(() => document.getElementById('backupRestoreStatus').textContent.includes('từ chối'));
  verdicts.push({ ok: false, error: 'từ chối lần hai' });
  await page.evaluate(() => {
    const input = document.getElementById('btnRestoreDataInput');
    const dt = new DataTransfer(); dt.items.add(new File(['{}'], 'gia.json'));
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await settle();
  assert(asked.length > before, 'sự kiện giả cũng bị đưa đi xác minh');
  assert.equal((await handled()).length, 2, 'sự kiện change giả không vượt được cổng');

  // 6b) Chọn file A rồi file B trước khi A có kết quả: kết quả "hợp lệ" của A không được phát lại cho app (app sẽ đọc file B chưa được xác minh).
  let releaseFirst;
  holds.push(new Promise((resolve) => { releaseFirst = resolve; }));
  verdicts.push({ ok: true });                      // dành cho A (đang bị giữ)
  verdicts.push({ ok: false, error: 'B bị từ chối' }); // dành cho B
  const handledBefore = (await handled()).length;
  await pick('btnRestoreDataInput', 'A.json');
  await pick('btnRestoreDataInput', 'B.json');
  await page.waitForFunction(() => document.getElementById('backupRestoreStatus').textContent.includes('B bị từ chối'));
  releaseFirst();
  await settle();
  assert.equal((await handled()).length, handledBefore, 'kết quả cũ của A không được mở cổng cho B');
  assert.equal(await inputValue(), '', 'ô chọn file vẫn trống sau khi B bị từ chối');

  // 7) Ô chọn file khác (nhập khoản vay...) không bị can thiệp: app nhận ngay, không hỏi main.
  const askedBefore = asked.length;
  await pick('tienVayFileInput', 'so-phu.xlsx', 'x');
  await page.waitForFunction(() => window.__handled.some((item) => item.startsWith('tienVayFileInput:')));
  assert.equal(asked.length, askedBefore, 'chỉ ô khôi phục dữ liệu đi qua cổng');

  // 8) API hẹp của preload vẫn được mở cho trang.
  assert.equal(await page.evaluate(() => typeof window.api.readBackupFile), 'function');
  console.log('PASS: cổng khôi phục chọn file — chạy preload.js thật trong Chromium: chỉ file đã xác minh tới được app, lỗi/từ chối/sự kiện giả bị chặn.');
} finally {
  await browser.close();
}
