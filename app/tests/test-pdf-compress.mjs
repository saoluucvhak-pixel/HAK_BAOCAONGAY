// Hồi quy PDF không nén: MỌI bộ tạo PDF của app (báo cáo bảng, WO, 02/TNDN, Phiếu nhập kho, tổng hợp) phải nén luồng nội dung (FlateDecode).
// Lỗi cũ (đo ở báo cáo kiểm lâm): jsPDF mặc định KHÔNG nén -> ~85-100 KB/trang, 0 luồng FlateDecode -> báo cáo lớn vượt 50 MB. Kiểm lâm đã sửa (forestry-pdf.js); test này khóa nốt các bộ tạo còn lại.
// Bằng chứng: kiểm thử mã nguồn trên bản dựng dist/index.html (Chromium của Playwright), KHÔNG phải EXE production.
// Chạy: npm run build && node tests/test-pdf-compress.mjs [--dist <index.html>]
import { launchChromium } from './browser-launcher.mjs';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { genPhieuCan, genDNTT, genHDNCC, genHosokeo, toCSV } from './fixtures.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const dist = path.resolve(argv.includes('--dist') ? argv[argv.indexOf('--dist') + 1] : path.resolve(here, '../dist/index.html'));
function mulberry32(seed) { return function () { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
Math.random = mulberry32(777);
const pc = genPhieuCan(45), dn = genDNTT(pc, 20), hd = genHDNCC(dn), hk = genHosokeo(12);
const CSV = { tytjQLj: toCSV(pc), zPk2i: toCSV(dn), wW_a10: toCSV(hd), esmF7s: toCSV(hk) };

const ACTIONS = [
  ['nhapkeo.pdf', '[data-tools="nhapkeo"] [data-act="pdf"]'], ['congno.pdf', '[data-tools="congno"] [data-act="pdf"]'], ['tonghop.pdf', '[data-tools="tonghop"] [data-act="pdf"]'],
  ['WO.pdf', ['#btnWOModal', '#btnWOPdf']], ['TNDN.pdf', ['#btnTNDNModal', '#btnBankPdf']], ['PNK.pdf', ['#btnPNKModal', '#btnBankPdf']],
];
const MAX_BYTES_PER_PAGE = 60 * 1024; // chưa nén: ~85-270 KB/trang trong đo thực tế; nén: vài KB/trang

const browser = await launchChromium();
const page = await browser.newPage({ acceptDownloads: true, viewport: { width: 1440, height: 900 } });
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
page.on('dialog', (d) => d.accept());
await page.route('https://docs.google.com/**', (r) => { const k = Object.keys(CSV).find((x) => r.request().url().includes(x)); return r.fulfill({ status: 200, contentType: 'text/csv', body: k ? CSV[k] : '' }); });
await page.goto('file://' + dist);
await page.waitForFunction(() => /phiếu cân/.test(document.querySelector('#statusText').textContent), null, { timeout: 20000 });
await page.evaluate(() => { document.querySelector('#fFrom').value = '2024-01-01'; document.querySelector('#fTo').value = '2025-12-31'; document.querySelector('#btnLapBC').click(); });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pdfcmp-'));
let pass = 0, fail = 0;
for (const [name, sel] of ACTIONS) {
  const sels = Array.isArray(sel) ? sel : [sel];
  let verdict;
  try {
    const [dl] = await Promise.all([
      page.waitForEvent('download', { timeout: 60000 }),
      (async () => { for (const s of sels) { await page.evaluate((q) => document.querySelector(q).click(), s); await page.waitForTimeout(150); } })(),
    ]);
    const file = path.join(tmp, name);
    await dl.saveAs(file);
    const bytes = fs.readFileSync(file);
    const pages = +(execFileSync('pdfinfo', [file], { encoding: 'utf8' }).match(/Pages:\s+(\d+)/) || [])[1];
    const flate = bytes.includes('/FlateDecode');
    const perPage = bytes.length / pages;
    verdict = flate && perPage < MAX_BYTES_PER_PAGE ? null : `${name}: ${bytes.length} B / ${pages} trang = ${Math.round(perPage)} B/trang, FlateDecode=${flate}`;
    console.log((verdict ? 'FAIL ' : 'OK   ') + name.padEnd(14) + `${bytes.length} B, ${pages} trang, ${Math.round(perPage)} B/trang, FlateDecode=${flate}`);
  } catch (e) { verdict = name + ': ' + e.message.split('\n')[0]; console.log('FAIL ' + verdict); }
  verdict ? fail++ : pass++;
  await page.evaluate(() => { document.querySelectorAll('.modalOverlay.active').forEach((m) => m.classList.remove('active')); });
  await page.waitForTimeout(400);
}
await browser.close();
fs.rmSync(tmp, { recursive: true, force: true });
const noErr = errs.length === 0; noErr ? pass++ : fail++;
console.log((noErr ? 'OK   ' : 'FAIL ') + 'Không có lỗi JS' + (noErr ? '' : ' ' + JSON.stringify(errs)));
console.log('\n=== RESULT: ' + pass + ' passed, ' + fail + ' failed ===');
process.exit(fail ? 1 : 0);
