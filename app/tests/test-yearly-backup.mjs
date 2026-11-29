// Sao lưu và khôi phục THEO NĂM (Cấu hình → Sao lưu): chỉ lấy lịch sử kiểm lâm (theo ngày kết thúc kỳ) và khoản vay
// (theo ngày hạch toán) của năm đã nhập; khôi phục file năm thì GỘP vào dữ liệu hiện có, không xóa dữ liệu năm khác.
// Chạy: npm run test:yearly-backup  (cần `npm run build`)
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchChromium } from './browser-launcher.mjs';

const dist = 'file://' + fileURLToPath(new URL('../dist/index.html', import.meta.url));
const dir = mkdtempSync(path.join(tmpdir(), 'hak-yearly-backup-'));
const entry = (from, to, createdAt) => ({ source: 'SHEET1', company: 'CTY', intake: 'HK', createdAt, from, to, selected: ['M04'], opening: 1, closing: 2 });
const history = [entry('2025-10-01', '2025-10-31', '2025-11-01T01:00:00Z'), entry('2026-02-01', '2026-02-28', '2026-03-01T01:00:00Z'), entry('2026-11-01', '2026-11-30', '2026-12-01T01:00:00Z')];
const loan = (id, date) => ({ id, schema: 3, rev: 1, seq: 1, nguon: 'Nhập tay', createdAt: '2026-01-01T00:00:00Z', ngayHachToan: date, tongTienVay: 1000000 });
const browser = await launchChromium();
try {
  const page = await browser.newPage({ acceptDownloads: true, viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('dialog', (d) => d.accept());
  await page.route('https://docs.google.com/**', (route) => route.fulfill({ status: 200, contentType: 'text/csv', body: 'x\n' }));
  await page.goto(dist);
  await page.waitForFunction(() => window.app?.storageService);

  const restore = async (obj, name) => {
    const file = path.join(dir, name);
    writeFileSync(file, JSON.stringify(obj));
    await page.click('[data-target="cauhinh"]');
    await page.setInputFiles('#btnRestoreDataInput', file);
    await page.waitForFunction(() => /Đã khôi phục|không|Không|lỗi|Lỗi/.test(document.querySelector('#backupRestoreStatus').textContent));
    return page.locator('#backupRestoreStatus').innerText();
  };
  const download = async () => {
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#btnBackupData')]);
    return { name: dl.suggestedFilename(), json: JSON.parse(readFileSync(await dl.path(), 'utf8')) };
  };

  // Dữ liệu ban đầu: lịch sử 3 mục (2025, 2026, 2026) và 3 khoản vay (2025, 2026, 2026) nạp qua khôi phục đầy đủ.
  const full = { appVersion: 'test', exportedAt: '2026-12-01T00:00:00Z', data: { forestryHistory: history },
    khoanVay: { schema: 3, rows: [loan('a', '2025-12-31'), loan('b', '2026-03-10'), loan('c', '2026-07-01')] } };
  const fullStatus = await restore(full, 'full.json');
  assert.match(fullStatus, /Đã khôi phục/, 'nạp dữ liệu ban đầu: ' + fullStatus);

  await page.click('[data-target="cauhinh"]');
  assert(await page.locator('#backupYear').isVisible(), 'có ô "Năm sao lưu"');
  await page.fill('#backupYear', '2026');
  const yearly = await download();
  assert.match(yearly.name, /^BaoCaoNgay_Backup_Nam_2026_\d{4}-\d{2}-\d{2}\.json$/, 'tên file có năm: ' + yearly.name);
  assert.equal(yearly.json.year, '2026');
  assert.deepEqual(Object.keys(yearly.json.data), ['forestryHistory'], 'file năm chỉ có lịch sử kiểm lâm');
  assert.deepEqual(yearly.json.data.forestryHistory.map((row) => row.to).sort(), ['2026-02-28', '2026-11-30'], 'chỉ các mục kết thúc trong 2026');
  assert.deepEqual(yearly.json.khoanVay.rows.map((row) => row.id).sort(), ['b', 'c'], 'chỉ khoản vay hạch toán trong 2026');

  await page.fill('#backupYear', '12');
  const [bad] = await Promise.all([page.waitForEvent('download', { timeout: 1500 }).catch(() => null), page.click('#btnBackupData')]);
  assert.equal(bad, null, 'năm không hợp lệ (2 chữ số) thì không tải file');
  await page.fill('#backupYear', '');
  const everything = await download();
  assert.match(everything.name, /^BaoCaoNgay_Backup_\d{4}-/, 'bỏ trống năm = sao lưu toàn bộ');
  assert.equal(everything.json.khoanVay.rows.length, 3, 'sao lưu toàn bộ có đủ 3 khoản vay');

  // Mất dữ liệu 2026 rồi khôi phục từ file năm: dữ liệu năm 2025 phải còn nguyên, năm 2026 được gộp lại.
  const only2025 = { ...full, data: { forestryHistory: [history[0]] }, khoanVay: { schema: 3, rows: [loan('a', '2025-12-31')] } };
  assert.match(await restore(only2025, 'only2025.json'), /Đã khôi phục/);
  const merged = await restore(yearly.json, 'yearly.json');
  assert.match(merged, /Đã gộp dữ liệu năm 2026/, 'báo rõ là gộp: ' + merged);
  const afterHistory = await page.evaluate(() => window.app.storageService.get('baocaongay_forestry_history', []));
  assert.deepEqual(afterHistory.map((row) => row.to).sort(), ['2025-10-31', '2026-02-28', '2026-11-30'], 'lịch sử: giữ 2025 và gộp 2026');
  await page.fill('#backupYear', '');
  const afterLoans = (await download()).json.khoanVay.rows.map((row) => row.id).sort();
  assert.deepEqual(afterLoans, ['a', 'b', 'c'], 'khoản vay: giữ năm 2025 và gộp lại 2026');

  // File năm hỏng không làm thay đổi dữ liệu.
  const corrupt = { ...yearly.json, data: { forestryHistory: [entry('2025-10-01', '2025-10-31', '2025-11-01T01:00:00Z')] } };
  const rejected = await restore(corrupt, 'corrupt.json');
  assert.match(rejected, /không hợp lệ/, 'từ chối file năm lẫn mục ngoài năm: ' + rejected);
  const unchanged = await page.evaluate(() => window.app.storageService.get('baocaongay_forestry_history', []).length);
  assert.equal(unchanged, 3, 'dữ liệu không đổi sau khi từ chối');
  assert.deepEqual(errors, []);
  console.log('PASS: sao lưu và khôi phục theo năm — lọc, tên file, gộp, giữ năm khác, từ chối file hỏng.');
} finally {
  await browser.close();
  rmSync(dir, { recursive: true, force: true });
}
