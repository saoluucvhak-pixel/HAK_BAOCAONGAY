// TC-45: phiếu cân mang MST đối tác KHÁC MST của đơn vị chủ (cấu hình công ty) vẫn hợp lệ trong đúng context:
// không bị lọc, không bị gắn/ghi đè bằng MST chủ, báo cáo giống hệt khi phiếu cân không có cột MST.
// Chạy: node tests/test-partner-mst.mjs  (cần `npm run build`). Chromium thật, dữ liệu CSV giả, cấu hình công ty "managed" có MST chủ.
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { launchChromium } from './browser-launcher.mjs';
import { toCSV } from './fixtures.mjs';

// Ngày dùng ngày > 12 để không phụ thuộc cách đọc ngày/tháng mơ hồ của dữ liệu nguồn.
const OWNER_MST = '0401000001';
const PARTNER_MST = ['0309999999', '0401000002', '5900123456'];   // khác MST chủ (một giá trị chỉ khác chữ số cuối)
const base = [
  { So_CT: 'PC001', 'Ngày cân 1': '17/6/2026', 'Giờ cân 1': '08:00:00', 'Ngày cân 2': '17/6/2026', 'Giờ cân 2': '09:00:00', 'KL hàng (KG)': '2000', 'Đơn giá_TC': '2000', 'Thành tiền': '4000000' },
  { So_CT: 'PC002', 'Ngày cân 1': '18/6/2026', 'Giờ cân 1': '08:00:00', 'Ngày cân 2': '18/6/2026', 'Giờ cân 2': '09:30:00', 'KL hàng (KG)': '1500', 'Đơn giá_TC': '2000', 'Thành tiền': '3000000' },
  { So_CT: 'PC003', 'Ngày cân 1': '19/6/2026', 'Giờ cân 1': '07:00:00', 'Ngày cân 2': '19/6/2026', 'Giờ cân 2': '07:30:00', 'KL hàng (KG)': '500', 'Đơn giá_TC': '2000', 'Thành tiền': '1000000' },
  { So_CT: 'PC004', 'Ngày cân 1': '20/6/2026', 'Giờ cân 1': '07:00:00', 'Ngày cân 2': '20/6/2026', 'Giờ cân 2': '07:40:00', 'KL hàng (KG)': '1000', 'Đơn giá_TC': '2000', 'Thành tiền': '2000000' },
  { So_CT: 'PC005', 'Ngày cân 1': '21/6/2026', 'Giờ cân 1': '07:00:00', 'Ngày cân 2': '21/6/2026', 'Giờ cân 2': '07:50:00', 'KL hàng (KG)': '1000', 'Đơn giá_TC': '2000', 'Thành tiền': '2000000' },
];
// Biến thể có cột MST: 3 phiếu MST đối tác khác chủ, 1 phiếu trùng MST chủ, 1 phiếu để trống.
const msts = [PARTNER_MST[0], PARTNER_MST[1], OWNER_MST, PARTNER_MST[2], ''];
const withMst = base.map((row, index) => ({ ...row, MST: msts[index], 'MST đối tác': msts[index] }));
const dntt = [
  { 'Ngày thanh toán': '22/6/2026', 'Số hợp đồng': 'HD1', 'Họ tên Chủ rừng': 'Nguyen Van A', 'Người nhận tiền': 'NT1', 'Số TK nhận tiền': '001', 'Số CT': 'PC001', 'Khối lượng': '2', 'Đơn giá thanh toán': '2000000', 'Thành tiền': '4000000' },
  { 'Ngày thanh toán': '23/6/2026', 'Số hợp đồng': 'HD2', 'Họ tên Chủ rừng': 'Tran Thi B', 'Người nhận tiền': 'NT2', 'Số TK nhận tiền': '002', 'Số CT': 'PC002', 'Khối lượng': '1.5', 'Đơn giá thanh toán': '2000000', 'Thành tiền': '3000000' },
];
const dnttWithMst = dntt.map((row, index) => ({ ...row, MST: msts[index] }));

const dir = await mkdtemp(path.join(tmpdir(), 'hak-mst-'));
const browser = await launchChromium();
try {
  const company = {
    _hakCompanyProfile: true, TenCty: 'CÔNG TY TEST', MST: OWNER_MST, MaHS: '4401220090',
    PhieuCan: 'https://docs.google.com/spreadsheets/d/e/TC45-PC/pub?output=csv',
    DNTT: 'https://docs.google.com/spreadsheets/d/e/TC45-DN/pub?output=csv',
  };
  const template = await readFile(new URL('../dist/index.html', import.meta.url), 'utf8');
  const file = path.join(dir, 'report.html');
  await writeFile(file, template.replace('<script id="hak-company-config" type="application/json">{}</script>',
    () => '<script id="hak-company-config" type="application/json">' + JSON.stringify(company) + '</script>'));

  async function runReport(phieuCan, payments) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.route('https://docs.google.com/**', (route) => {
      const url = route.request().url();
      const body = url.includes('TC45-PC') ? toCSV(phieuCan) : url.includes('TC45-DN') ? toCSV(payments) : '';
      return route.fulfill({ status: 200, contentType: 'text/csv', body });
    });
    await page.goto(pathToFileURL(file).href);
    await page.waitForFunction(() => document.querySelector('#dashCards .card'));
    await page.evaluate(() => {
      document.querySelector('#fFrom').value = '2026-06-01';
      document.querySelector('#fTo').value = '2026-06-30';
      document.querySelector('#btnLapBC').click();
    });
    await page.waitForFunction(() => !document.querySelector('#btnLapBC').hasAttribute('aria-busy'));
    const result = {
      nhapkeoRows: await page.locator('#tbl-nhapkeo tbody tr').count(),
      nhapkeoFoot: (await page.locator('#tbl-nhapkeo tfoot').textContent()).replace(/\s+/g, ' ').trim(),
      nhapkeoBody: (await page.locator('#tbl-nhapkeo tbody').textContent()).replace(/\s+/g, ' ').trim(),
      thanhtoanRows: await page.locator('#tbl-thanhtoan tbody tr').count(),
      thanhtoanFoot: (await page.locator('#tbl-thanhtoan tfoot').textContent()).replace(/\s+/g, ' ').trim(),
      ownerShown: await page.evaluate((mst) => document.body.innerText.includes(mst), OWNER_MST),
      // TC-45: MST chủ sở hữu (cấu hình/biểu mẫu ngân hàng) không bị đổi bởi MST đối tác trong phiếu cân; dữ liệu được lưu theo công ty đang mở.
      ownerBank: await page.evaluate(() => document.querySelector('#bankMST')?.value ?? null),
      ownerConfig: await page.evaluate(() => JSON.parse(document.getElementById('hak-company-config').textContent).MST),
      partnerLeaked: await page.evaluate((list) => list.filter((mst) => (document.querySelector('#bankMST')?.value || '').includes(mst)), PARTNER_MST),
      errors,
    };
    // Lập báo cáo lại lần hai (nhập lại cùng dữ liệu): không nhân đôi dòng, số liệu không đổi.
    await page.evaluate(() => document.querySelector('#btnLapBC').click());
    await page.waitForFunction(() => !document.querySelector('#btnLapBC').hasAttribute('aria-busy'));
    result.reRunRows = await page.locator('#tbl-nhapkeo tbody tr').count();
    result.reRunFoot = (await page.locator('#tbl-nhapkeo tfoot').textContent()).replace(/\s+/g, ' ').trim();
    await page.close();
    return result;
  }

  const plain = await runReport(base, dntt);
  const partner = await runReport(withMst, dnttWithMst);
  assert.deepEqual(plain.errors, []);
  assert.deepEqual(partner.errors, []);
  // Cả 5 phiếu trong kỳ đều có mặt, kể cả phiếu có MST đối tác khác chủ và phiếu MST trống: không bị lọc theo MST chủ.
  assert.equal(plain.nhapkeoRows, 5, 'báo cáo nền: 5 phiếu');
  assert.equal(partner.nhapkeoRows, 5, 'MST đối tác khác MST chủ: vẫn đủ 5 phiếu, không bị lọc');
  assert.equal(partner.thanhtoanRows, 2, 'đề nghị thanh toán có MST đối tác: đủ 2 dòng');
  assert.match(partner.nhapkeoFoot, /6\.000.*12\.000\.000/, 'tổng KL 6.000 kg và tiền 12.000.000 tính tay: ' + partner.nhapkeoFoot);
  // Kết quả giống hệt khi không có cột MST: MST đối tác không làm đổi số liệu và không bị nhầm với MST của chủ.
  assert.equal(partner.nhapkeoBody, plain.nhapkeoBody, 'nội dung bảng nhập keo không đổi vì cột MST');
  assert.equal(partner.nhapkeoFoot, plain.nhapkeoFoot);
  assert.equal(partner.thanhtoanFoot, plain.thanhtoanFoot);
  assert.equal(partner.ownerConfig, OWNER_MST, 'cấu hình công ty giữ MST chủ');
  assert.deepEqual(partner.partnerLeaked, [], 'MST đối tác không rò vào thông tin chủ sở hữu');
  assert.equal(partner.reRunRows, 5, 'nhập/lập lại cùng dữ liệu không nhân đôi phiếu');
  assert.equal(partner.reRunFoot, partner.nhapkeoFoot, 'tổng KL/tiền không đổi sau khi lập lại');
  // MST đối tác không bị thay bằng MST chủ ở bất kỳ ô nào (MST chủ không tự xuất hiện trong bảng báo cáo).
  assert.equal(partner.nhapkeoBody.includes(OWNER_MST), false, 'MST chủ không bị gắn vào dòng phiếu cân');
  console.log('PASS: phiếu cân MST đối tác khác MST chủ — không bị lọc, số liệu giống hệt khi không có cột MST, không bị gắn MST chủ (Chromium thật, cấu hình công ty managed).');
} finally {
  await browser.close();
  await rm(dir, { recursive: true, force: true });
}
