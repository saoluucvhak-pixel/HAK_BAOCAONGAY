// CSP của giao diện: các luồng chính (tải dữ liệu, lập báo cáo bằng Worker, Excel, PDF, In, sao lưu) không bị CSP chặn,
// và trang không gọi được ra máy chủ lạ hay nhúng ảnh/khung ngoài.
// Chạy: node tests/test-csp.mjs  (cần `npm run build`)
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { launchChromium } from './browser-launcher.mjs';
import { genPhieuCan, genDNTT, genHosokeo, genHDNCC, toCSV } from './fixtures.mjs';

const dist = 'file://' + fileURLToPath(new URL('../dist/index.html', import.meta.url));
const browser = await launchChromium();

async function open(rows) {
  const phieucan = genPhieuCan(rows), dntt = genDNTT(phieucan, 25), hosokeo = genHosokeo(50), hdncc = genHDNCC(dntt);
  const page = await browser.newPage({ acceptDownloads: true, viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    window.__csp = [];
    document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(e.violatedDirective + ' ' + e.blockedURI));
  });
  await page.route('https://docs.google.com/**', (route) => {
    const url = route.request().url();
    const body = url.includes('2PACX-1vTj7PHtJtv1iBaF9tCKJ9zgnTyc4j6Hbt9CEYX36sVIDXwJDQUvMGd-O_bc8E-N6iEh5JqH9tytjQLj') ? phieucan
      : url.includes('2PACX-1vSqRW3Yk2MBgXp1qi29tQZQyn1R-opTUjE5PqBFIH7knAOcr1YvthP_AuXa_10knbaprgtM4i_zPk2i') ? dntt
      : url.includes('2PACX-1vT0mcMT2TsD7lOLSNrTqZPVjJJ395kI54SxSri5-n_VxrfAcC74IKkgCnesT30d1bhx59gJC4esmF7s') ? hosokeo : hdncc;
    return route.fulfill({ status: 200, contentType: 'text/csv', body: toCSV(body) });
  });
  await page.goto(dist);
  await page.waitForFunction(() => document.querySelector('#statusText')?.textContent?.includes('phiếu cân'), { timeout: 30000 });
  await page.fill('#fFrom', '2024-01-01');
  await page.fill('#fTo', '2025-12-31');
  await page.click('#btnLapBC');
  await page.waitForFunction(() => document.querySelector('[data-count="nhapkeo"]')?.textContent !== '0 dòng', { timeout: 60000 });
  await page.click('[data-target="baocao"]');
  return { page, errors };
}
const violations = (page) => page.evaluate(() => window.__csp);

try {
  // Dữ liệu lớn (>10.000 dòng): lập báo cáo bằng Web Worker nhúng (blob:), Excel, In, sao lưu.
  {
    const { page, errors } = await open(10500);
    const [excel] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), page.click('[data-tools="nhapkeo"] [data-act="excel"]')]);
    assert.match(excel.suggestedFilename(), /\.xlsx$/);
    await page.evaluate(() => { window.print = () => {}; });
    await page.click('[data-tools="nhapkeo"] [data-act="print"]');
    await page.click('[data-target="cauhinh"]');
    const [backup] = await Promise.all([page.waitForEvent('download'), page.click('#btnBackupData')]);
    assert.match(backup.suggestedFilename(), /^BaoCaoNgay_Backup_/);
    assert.deepEqual(await violations(page), [], 'luồng dữ liệu lớn không bị CSP chặn');
    assert.deepEqual(errors, []);
    await page.close();
  }
  // Dữ liệu nhỏ: PDF (nạp phông nhúng), rồi thử chặn.
  {
    const { page, errors } = await open(60);
    const [pdf] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('[data-tools="nhapkeo"] [data-act="pdf"]')]);
    assert.match(pdf.suggestedFilename(), /\.pdf$/);
    assert.deepEqual(await violations(page), [], 'PDF không bị CSP chặn');
    const blocked = await page.evaluate(async () => {
      const out = {};
      out.fetch = await fetch('https://example.com/x').then(() => 'ĐƯỢC', () => 'chặn');
      const img = new Image();
      out.img = await new Promise((r) => { img.onload = () => r('ĐƯỢC'); img.onerror = () => r('chặn'); img.src = 'https://example.com/a.png'; });
      const frame = document.createElement('iframe'); frame.src = 'https://example.com/'; document.body.append(frame);
      await new Promise((r) => setTimeout(r, 300));
      return out;
    });
    assert.deepEqual(blocked, { fetch: 'chặn', img: 'chặn' });
    const seen = await violations(page);
    assert(seen.length >= 3 && seen.every((v) => /example\.com/.test(v)), 'chỉ các yêu cầu thử nghiệm ra ngoài bị chặn: ' + seen.join(' | '));
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log('PASS: CSP — luồng chính không bị chặn; yêu cầu ra máy chủ lạ bị chặn.');
} finally { await browser.close(); }
