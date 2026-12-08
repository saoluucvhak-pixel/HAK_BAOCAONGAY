// BC-06: nhập/tải lại cùng dữ liệu phiếu cân KHÔNG nhân đôi: bấm CẬP NHẬT nhiều lần với cùng nguồn (kể cả nguồn có sẵn dòng trùng Số CT) cho đúng cùng số dòng và tổng ở cả 13 báo cáo;
// số dòng trùng trong nguồn được cảnh báo, không bị cộng thêm sau mỗi lần tải. Chromium thật, dữ liệu giả lập cố định.
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchChromium } from './browser-launcher.mjs';
import { genPhieuCan, genDNTT, genHDNCC, genHosokeo, toCSV } from './fixtures.mjs';

const DIST = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist/index.html');
let seed = 7;
Math.random = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const ID = { PC: 'tytjQLj', DN: 'zPk2i', HD: 'wW_a10', HK: 'esmF7s' };
const REPORTS = ['nhapkeo', 'xecho', 'thanhtoan', 'congno', 'hotro', 'trogia', 'tonghoptro', 'hoahong', 'tonghop', 'bklsct', 'bklsth', 'tndn', 'pnk'];
const pc = genPhieuCan(40), dn = genDNTT(pc, 15), hd = genHDNCC(dn), hk = genHosokeo(10);
const clean = { PC: toCSV(pc), DN: toCSV(dn), HD: toCSV(hd), HK: toCSV(hk) };
const duplicated = { ...clean, PC: toCSV([...pc, pc[0], pc[1]]) };   // nguồn có sẵn 2 phiếu trùng Số CT
const which = (url) => Object.keys(ID).find((key) => url.includes(ID[key]));
const browser = await launchChromium();
async function run(data, expectedStatus) {
  const page = await (await browser.newContext()).newPage();
  await page.route('https://docs.google.com/**', (route) => route.fulfill({ status: 200, contentType: 'text/csv', body: data[which(route.request().url())] }));
  await page.goto('file://' + DIST);
  const loaded = () => page.waitForFunction(() => /Đã tải|Lỗi tải/.test(document.querySelector('#statusText').textContent), null, { timeout: 20000 });
  await loaded();
  const snapshot = async () => {
    await page.evaluate(() => { document.querySelector('#fFrom').value = '2024-01-01'; document.querySelector('#fTo').value = '2025-12-31'; document.querySelector('#btnLapBC').click(); });
    return page.evaluate((keys) => keys.map((k) => k + ':' + (document.querySelector('[data-count="' + k + '"]')?.textContent || '') + ':' + (document.querySelector('#tbl-' + k + ' tfoot')?.textContent || '')).join('\n'), REPORTS);
  };
  const first = await snapshot();
  const statuses = [await page.locator('#statusText').textContent()];
  for (let n = 0; n < 3; n++) {
    await page.click('#btnReload');
    await page.waitForTimeout(400); await loaded();
    statuses.push(await page.locator('#statusText').textContent());
    assert.equal(await snapshot(), first, 'tải lại lần ' + (n + 1) + ': 13 báo cáo giống hệt lần đầu (không nhân đôi)');
  }
  assert(statuses.every((text) => text.includes(expectedStatus)), 'trạng thái ổn định qua các lần tải: ' + statuses.join(' | '));
  await page.context().close();
  return first;
}
try {
  await run(clean, 'Đã tải 40 phiếu cân');
  await run(duplicated, 'Đã tải 42 phiếu cân');
  console.log('PASS: tải lại phiếu cân nhiều lần không nhân đôi dữ liệu (nguồn sạch và nguồn có dòng trùng).');
} finally { await browser.close(); }
