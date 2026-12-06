// Báo cáo kiểm lâm trên giao diện desktop (window.api giả): các tình huống lỗi/hủy khi xuất không được làm treo giao diện, không tải tệp thay thế âm thầm,
// phải hiện thông báo tiếng Việt rõ và cho xuất lại: vượt 50 MB, hết dung lượng, mất quyền ghi, lệnh lưu bị ngắt (IPC từ chối), hủy chọn thư mục.
// Bằng chứng: kiểm thử mã nguồn trên bản dựng (Chromium Playwright, window.api giả lập), KHÔNG phải EXE production.
// Chạy: node tests/test-forestry-export-errors-ui.mjs  (cần `npm run build`)
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { launchChromium } from './browser-launcher.mjs';

const dir = await mkdtemp(path.join(tmpdir(), 'hak-forestry-err-'));
const browser = await launchChromium();
try {
  const company = {
    _hakCompanyProfile: true, TenCty: 'CÔNG TY TEST', MaHS: '4401220090',
    PhieuCan: 'https://docs.google.com/spreadsheets/d/e/PC/pub?output=csv', DNTT: 'https://docs.google.com/spreadsheets/d/e/DN/pub?output=csv',
    Hosokeo: 'https://docs.google.com/spreadsheets/d/e/HOSOKEO/pub?output=csv', XuatHang: 'https://docs.google.com/spreadsheets/d/TESTSHEET/edit',
  };
  const template = await readFile(new URL('../dist/index.html', import.meta.url), 'utf8');
  const file = path.join(dir, 'report.html');
  await writeFile(file, template.replace('<script id="hak-company-config" type="application/json">{}</script>',
    () => '<script id="hak-company-config" type="application/json">' + JSON.stringify(company) + '</script>'));
  const page = await browser.newPage({ acceptDownloads: true, viewport: { width: 1280, height: 900 } });
  const errors = [], downloads = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('download', (download) => downloads.push(download.suggestedFilename()));
  const sheets = (route) => {
    const url = decodeURIComponent(route.request().url());
    const body = url.includes('NL_PC_XH') ? 'Ngày xuất,Khối lượng (Tấn),SỐ TKHQ\n' : url.includes('NL_DH_XB') ? 'Ngày đơn hàng,SỐ TKHQ,KL_BDMT,ĐƠN GIÁ (USD)\n'
      : url.includes('HOSOKEO') ? 'Ngày nhập,Khối lượng (Tấn)\n' : 'x\n';
    return route.fulfill({ status: 200, contentType: 'text/csv', body });
  };
  await page.route('https://docs.google.com/**', sheets);
  const stub = (remembered) => {
    window.__mode = 'ok'; window.__saved = []; window.__chooseCalls = 0; window.__remembered = remembered;
    window.api = {
      forestryExportFolder: async () => window.__remembered,
      chooseForestryExportFolder: async () => { window.__chooseCalls++; return { ok: true, canceled: true }; },
      saveForestryExport: async (payload) => {
        window.__saved.push({ format: payload.format, bytes: payload.bytes.length });
        if (window.__mode === 'toolarge') return { ok: false, error: 'File quá lớn (tối đa 50 MB).' };
        if (window.__mode === 'enospc') return { ok: false, error: 'Không ghi được file: ENOSPC: no space left on device, write' };
        if (window.__mode === 'eacces') return { ok: false, error: 'Không ghi được file: EACCES: permission denied, open' };
        if (window.__mode === 'ipc') throw new Error('Error invoking remote method \'forestry-export-save\': Error: Nguồn yêu cầu không được phép.');
        return { ok: true, destination: 'D:\\Bao cao\\BaoCaoKiemLam_' + payload.from + '_' + payload.to + '.' + payload.format };
      },
    };
  };
  await page.addInitScript(stub, 'D:\\Bao cao');
  await page.goto(pathToFileURL(file).href);
  await page.locator('[data-target="kiemlam"]').click();
  await page.locator('input[name="opening"]').fill('0');
  await page.getByRole('button', { name: 'Lập báo cáo kiểm lâm' }).click();
  await page.waitForFunction(() => /Đã lập/.test(document.querySelector('#forestryStatus').textContent));
  const run = async (button, mode) => {
    await page.evaluate((value) => { window.__mode = value; document.querySelector('#forestryStatus').textContent = ''; }, mode);
    await page.locator('#' + button).click();
    await page.waitForFunction(() => /^(Đã lưu|Lỗi)/.test(document.querySelector('#forestryStatus').textContent));
    const status = (await page.locator('#forestryStatus').textContent()).trim();
    for (const id of ['forestryExport', 'forestryWord', 'forestryPdf']) assert(await page.locator('#' + id).isEnabled(), id + ' phải mở lại sau ' + mode);
    return status;
  };
  assert.match(await run('forestryPdf', 'toolarge'), /^Lỗi xuất PDF: File quá lớn \(tối đa 50 MB\)\.$/);
  assert.match(await run('forestryPdf', 'enospc'), /^Lỗi xuất PDF: Không ghi được file: ENOSPC/);
  assert.match(await run('forestryExport', 'eacces'), /^Lỗi xuất Excel: Không ghi được file: EACCES/);
  assert.match(await run('forestryWord', 'ipc'), /^Lỗi xuất Word: .*Nguồn yêu cầu không được phép/);
  assert.match(await run('forestryPdf', 'ok'), /^Đã lưu D:\\Bao cao\\BaoCaoKiemLam_\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}\.pdf$/, 'sau lỗi xuất lại được');
  const saved = await page.evaluate(() => window.__saved);
  assert.equal(saved.length, 5, 'mỗi lần bấm gọi lưu đúng một lần: ' + JSON.stringify(saved));
  assert(saved.every((item) => item.bytes > 500), 'mọi lần đều gửi nội dung thật: ' + JSON.stringify(saved));
  assert.deepEqual(downloads, [], 'Lỗi ghi không được tự tải tệp thay thế qua trình duyệt');

  // Hủy chọn thư mục: chưa có thư mục nhớ -> hộp thoại chọn -> hủy => không lưu, không báo lỗi, nút mở lại.
  const cancel = await browser.newPage({ acceptDownloads: true, viewport: { width: 1280, height: 900 } });
  cancel.on('pageerror', (error) => errors.push(error.message));
  cancel.on('download', (download) => downloads.push(download.suggestedFilename()));
  await cancel.route('https://docs.google.com/**', sheets);
  await cancel.addInitScript(stub, '');
  await cancel.goto(pathToFileURL(file).href);
  await cancel.locator('[data-target="kiemlam"]').click();
  await cancel.locator('input[name="opening"]').fill('0');
  await cancel.getByRole('button', { name: 'Lập báo cáo kiểm lâm' }).click();
  await cancel.waitForFunction(() => /Đã lập/.test(document.querySelector('#forestryStatus').textContent));
  await cancel.evaluate(() => { document.querySelector('#forestryStatus').textContent = ''; });
  await cancel.locator('#forestryPdf').click();
  await cancel.waitForFunction(() => window.__chooseCalls >= 1);
  await cancel.waitForTimeout(300);
  assert.deepEqual(await cancel.evaluate(() => ({ saved: window.__saved.length, choose: window.__chooseCalls })), { saved: 0, choose: 1 }, 'hủy chọn thư mục thì không lưu');
  assert.doesNotMatch(await cancel.locator('#forestryStatus').textContent(), /Lỗi/, 'hủy không phải lỗi');
  assert(await cancel.locator('#forestryPdf').isEnabled(), 'nút PDF mở lại sau khi hủy');
  assert.deepEqual(downloads, []);
  assert.deepEqual(errors, []);
  console.log('PASS: xuất kiểm lâm trên giao diện desktop — quá 50 MB, hết dung lượng, mất quyền ghi, IPC bị ngắt, hủy chọn thư mục đều báo rõ, không treo, không tải thay thế, xuất lại được.');
} finally {
  await browser.close();
  await rm(dir, { recursive: true, force: true });
}
