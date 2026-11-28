// Báo cáo kiểm lâm trên giao diện: lập báo cáo (nguồn Google Sheet giả, chỉ có tiêu đề cột) rồi bấm Xuất PDF → tải về PDF hợp lệ.
// Chạy: npm run test:forestry-pdf-ui  (cần `npm run build`)
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { launchChromium } from './browser-launcher.mjs';

const dir = await mkdtemp(path.join(tmpdir(), 'hak-forestry-pdf-'));
const browser = await launchChromium();
try {
  const company = {
    _hakCompanyProfile: true, TenCty: 'CÔNG TY TEST', MaHS: '4401220090',
    PhieuCan: 'https://docs.google.com/spreadsheets/d/e/PC/pub?output=csv',
    DNTT: 'https://docs.google.com/spreadsheets/d/e/DN/pub?output=csv',
    Hosokeo: 'https://docs.google.com/spreadsheets/d/e/HOSOKEO/pub?output=csv',
    XuatHang: 'https://docs.google.com/spreadsheets/d/TESTSHEET/edit',
  };
  const template = await readFile(new URL('../dist/index.html', import.meta.url), 'utf8');
  const file = path.join(dir, 'report.html');
  await writeFile(file, template.replace('<script id="hak-company-config" type="application/json">{}</script>',
    () => '<script id="hak-company-config" type="application/json">' + JSON.stringify(company) + '</script>'));
  const page = await browser.newPage({ acceptDownloads: true, viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('https://docs.google.com/**', (route) => {
    const url = decodeURIComponent(route.request().url());
    const body = url.includes('NL_PC_XH') ? 'Ngày xuất,Khối lượng (Tấn),SỐ TKHQ\n'
      : url.includes('NL_DH_XB') ? 'Ngày đơn hàng,SỐ TKHQ,KL_BDMT,ĐƠN GIÁ (USD)\n'
      : url.includes('HOSOKEO') ? 'Ngày nhập,Khối lượng (Tấn)\n' : 'x\n';
    return route.fulfill({ status: 200, contentType: 'text/csv', body });
  });
  await page.goto(pathToFileURL(file).href);
  await page.locator('[data-target="kiemlam"]').click();
  const note = await page.locator('#forestryOpeningSource').textContent();
  assert.match(note, /nút "Lấy tồn cuối kỳ trước" đang khóa/, 'ghi chú nêu rõ nút đang khóa: ' + note);
  assert(await page.locator('#forestryUsePrior').isDisabled(), 'chưa có báo cáo nào thì nút tồn cuối kỳ trước khóa (điều kiện giữ nguyên)');
  assert(await page.locator('#forestryPdf').isVisible(), 'có nút Xuất PDF');
  assert(await page.locator('#forestryPdf').isDisabled(), 'chưa lập báo cáo thì nút PDF khóa');
  await page.locator('input[name="opening"]').fill('0');
  await page.getByRole('button', { name: 'Lập báo cáo kiểm lâm' }).click();
  await page.waitForFunction(() => /Đã lập|Lỗi lập/.test(document.querySelector('#forestryStatus').textContent));
  const status = await page.locator('#forestryStatus').textContent();
  assert.match(status, /Đã lập/, 'lập báo cáo được: ' + status);
  assert(await page.locator('#forestryPdf').isEnabled(), 'lập xong thì nút PDF mở');
  await page.waitForFunction(() => /Đã lập/.test(document.querySelector('#forestryStatus').textContent));
  assert.match(await page.locator('#forestryHistory').textContent(), /\d{4}/, 'báo cáo vừa lập có trong lịch sử');
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#forestryPdf').click()]);
  assert.match(download.suggestedFilename(), /^BaoCaoKiemLam_\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}\.pdf$/, 'tên file: ' + download.suggestedFilename());
  const content = await readFile(await download.path());
  assert.equal(content.subarray(0, 5).toString('latin1'), '%PDF-', 'file tải về là PDF');
  assert(content.length > 2000, 'PDF có nội dung: ' + content.length + ' byte');
  assert.deepEqual(errors, []);
  console.log('PASS: lập báo cáo kiểm lâm rồi xuất PDF tải về (' + content.length + ' byte).');
} finally {
  await browser.close();
  await rm(dir, { recursive: true, force: true });
}
