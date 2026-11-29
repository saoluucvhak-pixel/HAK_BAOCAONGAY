// Định dạng ngày/số (Cài đặt → Định dạng ngày và số) áp dụng cho CÁC BÁO CÁO HẰNG NGÀY: bảng trên màn hình, thẻ tổng quan,
// bản in, file Excel (ô ngày thật) và PDF. Mặc định (dd/mm/yyyy, vi-VN) phải giữ nguyên như trước.
// Chạy: npm run test:format-everywhere  (cần `npm run build`)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import XLSX from 'xlsx';
import { launchChromium } from './browser-launcher.mjs';
import { genDNTT, genHDNCC, genHosokeo, genPhieuCan, toCSV } from './fixtures.mjs';

const url = new URL('../dist/index.html', import.meta.url).href;
const rows = genPhieuCan(30).map((row, index) => ({
  ...row, 'Ngày cân 1': '15/6/2026', 'Ngày cân 2': '15/6/2026',
  'KL hàng (KG)': index === 0 ? '1234.567' : '0', 'Thành tiền': index === 0 ? '1234567.50' : '0',
}));
const payments = genDNTT(rows, 4).map((row) => ({ ...row, 'Ngày thanh toán': '16/6/2026' }));
const shipments = genHosokeo(4).map((row) => ({ ...row, 'Ngày nhập': '16/6/2026' }));
const payloads = [['tytjQLj', toCSV(rows)], ['zPk2i', toCSV(payments)], ['wW_a10', toCSV(genHDNCC(payments))], ['esmF7s', toCSV(shipments)]];

const browser = await launchChromium();
try {
  const page = await browser.newPage({ acceptDownloads: true, colorScheme: 'light', viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(30_000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('https://docs.google.com/**', (route) => {
    const found = payloads.find(([match]) => route.request().url().includes(match));
    return route.fulfill({ status: 200, contentType: 'text/csv', body: found?.[1] || '' });
  });
  await page.goto(url);
  await page.waitForFunction(() => document.querySelector('#dashCards .card'));
  const runReport = async () => {
    await page.evaluate(() => {
      document.querySelector('#fFrom').value = '2026-06-01';
      document.querySelector('#fTo').value = '2026-06-30';
      document.querySelector('#btnLapBC').click();
    });
    await page.waitForFunction(() => !document.querySelector('#btnLapBC').hasAttribute('aria-busy'));
  };
  await runReport();
  await page.click('[data-target="baocao"]');
  const firstRow = () => page.locator('#tbl-nhapkeo tbody tr').first().innerText();
  const footer = () => page.locator('#tbl-nhapkeo tfoot').innerText();
  const defaultRow = await firstRow();
  assert.match(defaultRow, /15\/06\/2026/, 'mặc định ngày dd/mm/yyyy: ' + defaultRow);
  assert.match(await footer(), /1\.234\.568/, 'mặc định số vi-VN: ' + await footer());

  const setFormats = async (date, number) => {
    await page.click('[data-target="cauhinh"]');
    await page.selectOption('#settingsDateFormat', date);
    await page.selectOption('#settingsNumberFormat', number);
    await page.click('[data-target="baocao"]');
  };
  await setFormats('yyyy-mm-dd', 'en-US');
  assert.match(await firstRow(), /2026-06-15/, 'bảng đổi sang yyyy-mm-dd: ' + await firstRow());
  assert.match(await footer(), /1,234,568/, 'bảng đổi sang số en-US: ' + await footer());
  assert.doesNotMatch(await firstRow(), /15\/06\/2026/);

  await page.click('[data-target="dashboard"]');
  assert.match(await page.locator('#dashCards').innerText(), /\d+(,\d{3})* xe/, 'thẻ tổng quan dùng số en-US');

  await page.click('[data-target="baocao"]');
  const excelButton = '[data-tools="nhapkeo"] [data-act="excel"]';
  const [excel] = await Promise.all([page.waitForEvent('download'), page.click(excelButton)]);
  const book = XLSX.read(readFileSync(await excel.path()), { type: 'buffer', cellNF: true });
  const cells = Object.values(book.Sheets.nhapkeo);
  assert(cells.some(({ t, z }) => t === 'd' && z === 'yyyy-mm-dd') || cells.some(({ z }) => z === 'yyyy-mm-dd'), 'ô ngày Excel có định dạng yyyy-mm-dd');
  assert(!cells.some(({ z }) => z === 'dd/mm/yyyy'), 'không còn ô ngày dd/mm/yyyy cố định');
  await page.locator('#exportProgress').waitFor({ state: 'hidden' });

  await page.evaluate(() => { window.print = () => { window.printedText = document.querySelector('#printSheet').textContent; }; });
  await page.click('[data-tools="nhapkeo"] [data-act="print"]');
  const printed = await page.evaluate(() => window.printedText);
  assert.match(printed, /2026-06-15/, 'bản in theo ngày đã chọn');
  assert.match(printed, /Từ ngày 2026-06-01 đến ngày 2026-06-30/, 'dòng kỳ báo cáo theo ngày đã chọn: ' + printed.slice(0, 200));

  const [pdf] = await Promise.all([page.waitForEvent('download'), page.click('[data-tools="nhapkeo"] [data-act="pdf"]')]);
  const pdfText = execFileSync('pdftotext', [await pdf.path(), '-'], { encoding: 'utf8' });
  assert.match(pdfText, /2026-06-15/, 'PDF theo ngày đã chọn');
  assert.match(pdfText, /1,234,568/, 'PDF theo số đã chọn');

  await setFormats('dd/mm/yyyy', 'vi-VN');
  assert.equal(await firstRow(), defaultRow, 'trả về mặc định thì bảng y hệt ban đầu');
  assert.deepEqual(errors, []);
  console.log('PASS: định dạng ngày/số áp dụng cho bảng, thẻ tổng quan, bản in, Excel và PDF của báo cáo hằng ngày.');
} finally {
  await browser.close();
}
