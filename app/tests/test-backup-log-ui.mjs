// Nhật ký sao lưu/khôi phục + thư mục sao lưu (Cấu hình → Sao lưu).
// Web: ghi nhật ký, không có nút chọn thư mục và nút khôi phục từ nhật ký, có ghi chú rõ lý do.
// Desktop (window.api giả): lưu vào thư mục đã chọn, khôi phục từ nhật ký (bấm 2 lần), nhật ký không bị file sao lưu ghi đè.
// Chạy: node tests/test-backup-log-ui.mjs  (cần `npm run build`)
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { launchChromium } from './browser-launcher.mjs';

const dist = 'file://' + fileURLToPath(new URL('../dist/index.html', import.meta.url));
const browser = await launchChromium();
const entry = (from, to, createdAt) => ({ source: 'SHEET1', company: 'CTY', intake: 'HK', createdAt, from, to, selected: ['M04'], opening: 1, closing: 2 });

async function open(desktop) {
  const page = await browser.newPage({ acceptDownloads: true, viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  if (desktop) await page.addInitScript(() => {
    const files = {}; let folder = '';
    window.__files = files;
    window.api = {
      backupFolder: async () => folder,
      chooseBackupFolder: async () => { folder = 'C:\\Sao luu'; return { ok: true, folder }; },
      saveBackupFile: async ({ name, bytes }) => {
        if (!folder) return { ok: false, code: 'no-folder', error: 'Chưa chọn thư mục sao lưu.' };
        let n = name, i = 1; while (files[n]) n = name.replace('.json', ' (' + (++i) + ').json');
        files[n] = new TextDecoder().decode(bytes);
        return { ok: true, destination: folder + '\\' + n };
      },
      readBackupFile: async (name) => files[name] ? { ok: true, text: files[name] } : { ok: false, code: 'missing', error: 'Không thấy file trong thư mục sao lưu hiện tại.' },
    };
  });
  await page.route('https://docs.google.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/csv', body: 'x\n' }));
  await page.goto(dist);
  await page.waitForFunction(() => window.app?.storageService);
  await page.click('[data-target="cauhinh"]');
  return { page, errors };
}

try {
  // ---- Web
  {
    const { page, errors } = await open(false);
    assert(await page.locator('#btnChooseBackupFolder').isHidden(), 'web: không có nút chọn thư mục');
    assert(await page.locator('#backupLogWebNote').isVisible(), 'web: có ghi chú giải thích');
    assert.match(await page.locator('#backupLogList').innerText(), /Chưa có lần sao lưu/);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#btnBackupData')]);
    assert.match(dl.suggestedFilename(), /^BaoCaoNgay_Backup_/);
    await page.waitForSelector('#backupLogList tbody tr');
    const text = await page.locator('#backupLogList').innerText();
    assert.match(text, /Sao lưu/); assert.match(text, /Thành công/);
    assert.equal(await page.locator('[data-log-restore]').count(), 0, 'web: không có nút khôi phục từ nhật ký');
    await page.evaluate(() => { document.querySelector('#btnRestoreDataInput'); });
    await page.setInputFiles('#btnRestoreDataInput', { name: 'hong.json', mimeType: 'application/json', buffer: Buffer.from('không phải json') });
    await page.waitForFunction(() => /Lỗi khôi phục/.test(document.querySelector('#backupRestoreStatus').textContent));
    assert.match(await page.locator('#backupLogList').innerText(), /Khôi phục[\s\S]*hong\.json[\s\S]*Lỗi/, 'lỗi khôi phục cũng vào nhật ký');
    // nhật ký còn sau khi tải lại trang
    await page.reload(); await page.waitForFunction(() => window.app?.storageService); await page.click('[data-target="cauhinh"]');
    assert.equal(await page.locator('#backupLogList tbody tr').count(), 2, 'nhật ký giữ sau khi tải lại');
    // nhật ký không nằm trong file sao lưu
    const exported = await page.evaluate(() => JSON.stringify(window.app.storageService.exportAll()));
    assert(!exported.includes('backup_log'), 'nhật ký không vào file sao lưu');
    // xóa nhật ký cần bấm 2 lần
    await page.click('#btnClearBackupLog');
    assert.equal(await page.locator('#backupLogList tbody tr').count(), 2, 'bấm 1 lần chưa xóa');
    await page.click('#btnClearBackupLog');
    assert.match(await page.locator('#backupLogList').innerText(), /Chưa có lần sao lưu/);
    assert.deepEqual(errors, []);
    await page.close();
  }
  // ---- Desktop
  {
    const { page, errors } = await open(true);
    assert(await page.locator('#btnChooseBackupFolder').isVisible(), 'desktop: có nút chọn thư mục');
    assert(await page.locator('#backupLogWebNote').isHidden(), 'desktop: ẩn ghi chú của web');
    assert.match(await page.locator('#backupFolderPath').innerText(), /Chưa chọn/);
    // chưa chọn thư mục: tải xuống như web
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#btnBackupData')]);
    assert(dl);
    assert.equal(await page.locator('[data-log-restore]').count(), 0, 'file tải xuống không khôi phục được từ nhật ký');
    await page.click('#btnChooseBackupFolder');
    await page.waitForFunction(() => /Sao luu/.test(document.querySelector('#backupFolderPath').textContent));
    // nạp dữ liệu, sao lưu vào thư mục
    const full = { appVersion: 't', exportedAt: '2026-12-01T00:00:00Z', data: { forestryHistory: [entry('2026-02-01', '2026-02-28', '2026-03-01T01:00:00Z')] } };
    await page.setInputFiles('#btnRestoreDataInput', { name: 'nap.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(full)) });
    await page.waitForFunction(() => /Đã khôi phục/.test(document.querySelector('#backupRestoreStatus').textContent));
    await page.click('#btnBackupData');
    await page.waitForFunction(() => Object.keys(window.__files).length === 1);
    const names = await page.evaluate(() => Object.keys(window.__files));
    assert.match(names[0], /^BaoCaoNgay_Backup_\d{4}-\d{2}-\d{2}\.json$/);
    assert.match(await page.locator('#backupRestoreStatus').innerText(), /Đã lưu file sao lưu "C:\\Sao luu\\/);
    await page.click('#btnBackupData');
    await page.waitForFunction(() => Object.keys(window.__files).length === 2);
    assert((await page.evaluate(() => Object.keys(window.__files))).some((n) => / \(2\)\.json$/.test(n)), 'trùng tên thì thêm số');
    // xóa dữ liệu rồi khôi phục từ nhật ký
    await page.evaluate(() => { localStorage.removeItem('forestryHistory'); localStorage.removeItem('baocaongay_forestryHistory'); });
    const buttons = page.locator('[data-log-restore]');
    assert.equal(await buttons.count(), 2, 'mỗi lần sao lưu vào thư mục có nút Khôi phục');
    await buttons.first().click();
    assert.match(await buttons.first().innerText(), /Bấm lần nữa/, 'bấm lần 1 chỉ xin xác nhận');
    assert.equal(await page.locator('#backupLogList tbody tr').count(), 4, 'chưa khôi phục thì chưa thêm dòng');
    await buttons.first().click();
    await page.waitForFunction(() => /Đã khôi phục/.test(document.querySelector('#backupRestoreStatus').textContent) && document.querySelector('#backupLogList').innerText.includes('Khôi phục'));
    assert.equal(await page.locator('#backupLogList tbody tr').count(), 5, 'có thêm đúng một dòng khôi phục');
    assert.match(await page.evaluate(() => localStorage.getItem('baocaongay_forestry_history')), /2026-02-28/, 'dữ liệu thật sự được khôi phục từ file trong thư mục');
    assert.match(await page.locator('#backupLogList tbody tr').first().innerText(), /Khôi phục[\s\S]*Thành công/, 'dòng mới nhất là khôi phục thành công');
    assert.equal(await page.locator('[data-log-restore]').count(), 2, 'nhật ký còn nguyên sau khi khôi phục (không bị ghi đè)');
    // file đã bị xóa khỏi thư mục: báo lỗi rõ
    await page.evaluate(() => { for (const k of Object.keys(window.__files)) delete window.__files[k]; });
    await page.locator('[data-log-restore]').first().click(); await page.locator('[data-log-restore]').first().click();
    await page.waitForFunction(() => /Không khôi phục được từ nhật ký/.test(document.querySelector('#backupRestoreStatus').textContent));
    assert.match(await page.locator('#backupRestoreStatus').innerText(), /Không thấy file/);
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log('PASS: nhật ký sao lưu/khôi phục — web và desktop.');
} finally { await browser.close(); }
