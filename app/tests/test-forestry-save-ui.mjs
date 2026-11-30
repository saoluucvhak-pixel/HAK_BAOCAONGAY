// Báo cáo kiểm lâm: lập xong CHƯA lưu; bấm "Lưu báo cáo" mới vào "Báo cáo đã tạo" (và mới được dùng làm tồn cuối kỳ trước);
// "Lập lại" nạp kỳ/mẫu/tồn đầu của báo cáo đã lưu vào biểu mẫu và lập lại; lưu lại cùng kỳ không tạo dòng trùng.
// Chạy: node tests/test-forestry-save-ui.mjs  (cần `npm run build`)
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { launchChromium } from './browser-launcher.mjs';

const dir = await mkdtemp(path.join(tmpdir(), 'hak-forestry-save-'));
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
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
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
  const form = page.locator('#forestryForm');
  const history = page.locator('#forestryHistory');
  const generate = async () => {
    await page.getByRole('button', { name: 'Lập báo cáo kiểm lâm' }).click();
    await page.waitForFunction(() => /Đã lập|Lỗi lập/.test(document.querySelector('#forestryStatus').textContent));
  };

  assert(await page.locator('#forestrySave').isDisabled(), 'chưa lập thì nút Lưu khóa');
  await form.locator('select[name="periodType"]').selectOption('M');
  await form.locator('input[name="year"]').fill('2026');
  await form.locator('select[name="periodIndex"]').selectOption('3');
  await form.locator('input[name="opening"]').fill('12.5');
  await generate();
  assert.match(await page.locator('#forestryStatus').textContent(), /chưa được lưu/, 'báo trạng thái chưa lưu');
  assert(await page.locator('#forestrySave').isEnabled(), 'lập xong thì mở nút Lưu');
  assert.match(await history.textContent(), /Chưa có báo cáo đã tạo/, 'chưa bấm Lưu thì không vào danh sách');

  // Đổi biểu mẫu sau khi lập: kết quả cũ bị bỏ, không lưu được bản chưa lập lại.
  await form.locator('input[name="opening"]').fill('13');
  assert(await page.locator('#forestrySave').isDisabled(), 'đổi dữ liệu thì không lưu được kết quả cũ');
  await form.locator('input[name="opening"]').fill('12.5');
  await generate();

  await page.locator('#forestrySave').click();
  assert.equal(await history.locator('tr').count(), 1, 'một dòng sau khi lưu');
  assert(await page.locator('#forestrySave').isDisabled(), 'đã lưu thì khóa nút Lưu');
  assert.match(await page.locator('#forestryStatus').textContent(), /Đã lưu báo cáo/);

  // Tồn cuối kỳ trước chỉ lấy từ báo cáo đã lưu: kỳ liền sau (tháng 4) nhận số này.
  await form.locator('select[name="periodIndex"]').selectOption('4');
  assert.match(await page.locator('#forestryOpeningSource').textContent(), /Tồn cuối ngày 31\/03\/2026/, 'tháng 4 thấy báo cáo tháng 3 đã lưu');
  assert(await page.locator('#forestryUsePrior').isEnabled());

  // Lập lại từ danh sách: nạp lại kỳ tháng 3, tồn đầu 12.5, và lập ngay.
  await form.locator('input[name="opening"]').fill('99');
  await history.getByRole('button', { name: /Lập lại/ }).click();
  await page.waitForFunction(() => /Đã lập|Lỗi lập/.test(document.querySelector('#forestryStatus').textContent));
  assert.equal(await form.locator('select[name="periodType"]').inputValue(), 'M');
  assert.equal(await form.locator('select[name="periodIndex"]').inputValue(), '3');
  assert.equal(await form.locator('input[name="opening"]').inputValue(), '12.5');
  assert.match(await page.locator('#forestryStatus').textContent(), /Đã lập/);
  assert(await page.locator('#forestrySave').isEnabled(), 'bản lập lại chưa lưu');

  // Lưu bản lập lại thay bản cũ cùng kỳ và cùng mẫu, không trùng dòng.
  await page.locator('#forestrySave').click();
  assert.equal(await history.locator('tr').count(), 1, 'lưu lại cùng kỳ không tạo dòng trùng');

  // Kỳ tùy chọn không khớp tháng/quý: lập lại dùng kỳ tùy chọn.
  await form.locator('select[name="periodType"]').selectOption('CUSTOM');
  await form.locator('input[name="customFrom"]').fill('2026-05-05');
  await form.locator('input[name="customTo"]').fill('2026-05-20');
  await form.locator('input[name="opening"]').fill('7');
  await generate();
  await page.locator('#forestrySave').click();
  assert.equal(await history.locator('tr').count(), 2);
  await history.locator('tr').first().getByRole('button', { name: /Lập lại/ }).click();
  await page.waitForFunction(() => /Đã lập|Lỗi lập/.test(document.querySelector('#forestryStatus').textContent));
  assert.equal(await form.locator('select[name="periodType"]').inputValue(), 'CUSTOM');
  assert.equal(await form.locator('input[name="customFrom"]').inputValue(), '2026-05-05');
  assert.equal(await form.locator('input[name="opening"]').inputValue(), '7');

  assert.deepEqual(errors, []);
  console.log('PASS: báo cáo kiểm lâm — lập chưa lưu, lưu thủ công, tồn cuối kỳ trước từ báo cáo đã lưu, lập lại, không trùng dòng.');
} finally {
  await browser.close();
  await rm(dir, { recursive: true, force: true });
}
