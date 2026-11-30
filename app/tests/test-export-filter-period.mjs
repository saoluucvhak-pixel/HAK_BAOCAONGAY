// Xuất/In khi đang lọc hoặc đã đổi ô ngày: dòng Tổng cộng tính trên toàn kỳ nên bảng xuất phải đủ dòng của kỳ,
// và tiêu đề kỳ phải là kỳ của số liệu đang hiển thị (không phải ô ngày bị đổi sau khi lập báo cáo).
// Chạy: node tests/test-export-filter-period.mjs  (cần `npm run build`)
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { launchChromium } from './browser-launcher.mjs';
import { genPhieuCan, genDNTT, genHosokeo, genHDNCC, toCSV } from './fixtures.mjs';

const dist = 'file://' + fileURLToPath(new URL('../dist/index.html', import.meta.url));
const phieucan = genPhieuCan(60), dntt = genDNTT(phieucan, 25), hosokeo = genHosokeo(120), hdncc = genHDNCC(dntt);
const browser = await launchChromium();
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('https://docs.google.com/**', (route) => {
    const url = route.request().url();
    const body = url.includes('2PACX-1vTj7PHtJtv1iBaF9tCKJ9zgnTyc4j6Hbt9CEYX36sVIDXwJDQUvMGd-O_bc8E-N6iEh5JqH9tytjQLj') ? phieucan
      : url.includes('2PACX-1vSqRW3Yk2MBgXp1qi29tQZQyn1R-opTUjE5PqBFIH7knAOcr1YvthP_AuXa_10knbaprgtM4i_zPk2i') ? dntt
      : url.includes('2PACX-1vT0mcMT2TsD7lOLSNrTqZPVjJJ395kI54SxSri5-n_VxrfAcC74IKkgCnesT30d1bhx59gJC4esmF7s') ? hosokeo : hdncc;
    return route.fulfill({ status: 200, contentType: 'text/csv', body: toCSV(body) });
  });
  await page.goto(dist);
  await page.waitForFunction(() => document.querySelector('#statusText')?.textContent?.includes('phiếu cân'), { timeout: 15000 });
  await page.fill('#fFrom', '2024-01-01');
  await page.fill('#fTo', '2025-12-31');
  await page.click('#btnLapBC');
  await page.waitForTimeout(600);
  await page.click('[data-target="lamsan"]');
  await page.click('[data-rtab="bklsct"]');
  await page.evaluate(() => { window.__prints = []; window.print = () => { window.__prints.push(document.querySelector('#printSheet').innerHTML); }; });
  const printNow = async () => { await page.click('[data-tools="bklsct"] [data-act="print"]'); return page.evaluate(() => window.__prints.at(-1)); };
  const rowsOf = (html) => (html.match(/<tr(?![^>]*psTotalRow)[^>]*>/g) || []).length - 1; // trừ dòng tiêu đề cột
  const totalOf = (html) => (html.match(/<tr class="psTotalRow">[\s\S]*?<\/tr>/) || [''])[0];

  const full = await printNow();
  const fullRows = rowsOf(full);
  assert(fullRows > 30, 'có nhiều dòng để lọc: ' + fullRows);
  assert(totalOf(full).includes('Tổng cộng'));

  // Lọc bằng ô tìm kiếm: màn hình ít dòng nhưng bản in phải đủ dòng vì Tổng cộng là của cả kỳ.
  const search = page.locator('[data-toolbar="bklsct"] input[type=search]');
  await search.fill('zzzkhongcodongnaokhop');
  await page.waitForTimeout(300);
  assert.match(await page.locator('[data-count="bklsct"]').innerText(), /^0 dòng/, 'màn hình đã lọc còn 0 dòng');
  const filtered = await printNow();
  assert.equal(rowsOf(filtered), fullRows, 'bản in giữ đủ dòng của kỳ khi đang lọc');
  assert.equal(totalOf(filtered), totalOf(full), 'dòng Tổng cộng không đổi');
  await search.fill('');

  // Đổi ô ngày mà chưa lập lại: tiêu đề kỳ vẫn là kỳ của số liệu.
  assert.match(full, /Từ ngày 01\/01\/2024 đến ngày 31\/12\/2025/);
  await page.fill('#fFrom', '2026-03-01');
  await page.fill('#fTo', '2026-03-31');
  const stale = await printNow();
  assert.match(stale, /Từ ngày 01\/01\/2024 đến ngày 31\/12\/2025/, 'tiêu đề vẫn theo kỳ đã lập');
  assert(!/2026/.test((stale.match(/psDate">[^<]*/) || [''])[0]), 'không dùng ngày mới chưa lập');
  await page.click('#btnLapBC');
  await page.waitForTimeout(600);
  assert.match(await printNow(), /Từ ngày 01\/03\/2026 đến ngày 31\/03\/2026/, 'lập lại thì tiêu đề đổi theo');
  assert.deepEqual(errors, []);
  console.log('PASS: xuất/in khi đang lọc và đổi ngày — đủ dòng khớp Tổng cộng, tiêu đề đúng kỳ đã lập.');
} finally { await browser.close(); }
