// Điều khiển giao diện bản PRODUCTION (không có --inspect) qua cổng gỡ lỗi Chromium để tạo dữ liệu thử, sao lưu, chụp bảng báo cáo và so trước/sau nâng cấp.
//   node production-upgrade-data.mjs seed <cổng> [--fixtures]            tạo khoản vay + số dư đầu kỳ, rồi bấm "Chọn thư mục sao lưu" (không chờ: hộp thoại Windows do UI Automation xử lý)
//   node production-upgrade-data.mjs backup <cổng> [--fixtures]          bấm "Sao lưu dữ liệu" và in đường dẫn file đã lưu
//   node production-upgrade-data.mjs snapshot <cổng> <ra.json> [--fixtures] [--period 2020-01-01..2030-12-31]
//   node production-upgrade-data.mjs fgen <cổng> [--choose] [--year 2026]  lập báo cáo kiểm lâm (cả năm); --choose bấm "Chọn thư mục" (không chờ: hộp thoại do UI Automation xử lý)
//   node production-upgrade-data.mjs fexp <cổng> <thư mục ra>             bấm xuất Excel, Word, PDF kiểm lâm rồi chép ra <thư mục>/forestry.{xlsx,docx,pdf}
//   node production-upgrade-data.mjs xlist <cổng>                         liệt kê mọi nút xuất thật đang có trong DOM và đối chiếu với export-catalog.mjs (nút thiếu/thừa)
//   node production-upgrade-data.mjs xexp <cổng> <thư mục ra> [--group bang,tonghop,nganhang,wo,tndn|all] [--fixtures | --source-fixtures] [--period a..b]
//        --source-fixtures: dùng khi chạy Electron từ mã nguồn (cấu hình công ty trong repo): chặn Sheet bằng CSV giả cố định
//        bấm từng nút xuất ngoài kiểm lâm và BẮT tệp tải xuống bằng CDP Browser.setDownloadBehavior (Electron tải thẳng vào thư mục chỉ định, KHÔNG hiện hộp thoại Lưu native), rồi ghi <thư mục ra>/<tên>.<đuôi> và manifest.json (tên, byte, trạng thái)
//        Chạy được trên Electron chạy từ mã nguồn (không đóng gói). Trên EXE đóng gói: cùng cơ chế CDP nhưng CHƯA kiểm chứng ở đây.
//   node production-upgrade-data.mjs compare <truoc.json> <sau.json> [--exact]   so từng dòng và từng tổng; thoát 1 nếu khác
//        --exact: so nguyên vẹn, KHÔNG áp các sửa đã duyệt (dùng khi so với chính bản nền, ví dụ sau khi cài lại bản nền để phục hồi)
// --fixtures: chặn các địa chỉ Google Sheet thử và trả CSV cố định (chỉ khi tập dượt bằng khóa thử). Không có cờ này thì app tải Sheet thật của công ty trong giấy phép.
import { createRequire } from 'node:module';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expectedAfterUpgrade } from '../../app/tests/approved-report-changes.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const [command, ...rest] = process.argv.slice(2);
const flags = new Set(rest.filter((item) => item.startsWith('--') && !item.includes('..')));
const positional = rest.filter((item) => !item.startsWith('--'));
const periodArg = rest.find((item, index) => rest[index - 1] === '--period') || '2020-01-01..2030-12-31';
const [periodFrom, periodTo] = periodArg.split('..');

if (command === 'compare') {
  const [beforeFile, afterFile] = positional;
  const before = JSON.parse(readFileSync(beforeFile, 'utf8'));
  const after = JSON.parse(readFileSync(afterFile, 'utf8'));
  const problems = [];
  const keys = new Set([...Object.keys(before.tables), ...Object.keys(after.tables)]);
  for (const key of keys) {
    // Bản trước được chuyển đổi đúng theo các sửa chủ repo đã duyệt 13/12/2026 (app/tests/approved-report-changes.mjs) rồi so nguyên vẹn.
    let a = before.tables[key];
    const b = after.tables[key];
    // Riêng --exact (bản sau là chính bản nền cài lại) thì so nguyên vẹn, không chuyển đổi.
    if (!flags.has('--exact')) try { a = expectedAfterUpgrade(key, a); } catch (error) { problems.push(`Bảng ${key}: ${error.message}`); }
    if (!a || !b) { problems.push(`Bảng ${key}: thiếu ở ${a ? 'sau' : 'trước'} nâng cấp.`); continue; }
    if (JSON.stringify(a.head) !== JSON.stringify(b.head)) problems.push(`Bảng ${key}: tiêu đề cột khác.`);
    if (a.rows.length !== b.rows.length) problems.push(`Bảng ${key}: số dòng ${a.rows.length} → ${b.rows.length}.`);
    for (let i = 0; i < Math.max(a.rows.length, b.rows.length); i++) {
      if (JSON.stringify(a.rows[i]) !== JSON.stringify(b.rows[i])) { problems.push(`Bảng ${key}: dòng ${i + 1} khác: ${JSON.stringify(a.rows[i])} → ${JSON.stringify(b.rows[i])}`); break; }
    }
    if (JSON.stringify(a.totals) !== JSON.stringify(b.totals)) problems.push(`Bảng ${key}: dòng tổng khác: ${JSON.stringify(a.totals)} → ${JSON.stringify(b.totals)}`);
  }
  for (const field of ['loanSummary', 'openingCurrent', 'company', 'status']) {
    if (before[field] !== after[field]) problems.push(`${field}: "${before[field]}" → "${after[field]}"`);
  }
  const rows = Object.values(before.tables).reduce((sum, table) => sum + table.rows.length, 0);
  console.log(JSON.stringify({ bang: keys.size, tongSoDong: rows, vanDe: problems }, null, 2));
  if (!rows) { console.error('Không có dòng báo cáo nào để so sánh (dữ liệu trống).'); process.exit(1); }
  process.exit(problems.length ? 1 : 0);
}

const port = Number(positional[0]);
if (!['seed', 'backup', 'snapshot', 'status', 'fgen', 'fexp', 'xlist', 'xexp'].includes(command) || !Number.isInteger(port) || port < 1024) {
  console.error('Dùng: seed|backup|snapshot <cổng> … hoặc compare <truoc> <sau>'); process.exit(2);
}
const { chromium } = createRequire(path.resolve('app/package.json'))('playwright');
const { genDNTT, genHosokeo, genHDNCC, genPhieuCan, toCSV } = await import(new URL('../../app/tests/fixtures.mjs', import.meta.url));

async function connect() {
  const deadline = Date.now() + 90_000;
  let last = null;
  while (Date.now() < deadline) {
    try {
      const browser = await chromium.connectOverCDP('http://127.0.0.1:' + port, { timeout: 5_000 });
      let pages = browser.contexts().flatMap((context) => context.pages());
      for (let i = 0; i < 60 && !pages.length; i++) { await new Promise((r) => setTimeout(r, 1_000)); pages = browser.contexts().flatMap((context) => context.pages()); }
      const page = pages.find((candidate) => /report\.html|index\.html/.test(candidate.url())) || pages[0];
      if (!page) throw new Error('Không có trang nào.');
      page.setDefaultTimeout(30_000);
      return { browser, page };
    } catch (error) { last = error; await new Promise((r) => setTimeout(r, 1_500)); }
  }
  throw new Error('Không gắn được vào cổng ' + port + ': ' + (last && last.message));
}

// Bộ sinh số giả ngẫu nhiên có hạt giống (mulberry32), cùng thuật toán với test-export-golden.
function seededRandom(seed) {
  return () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
// Giờ cân cố định của 3 phiếu thử (cùng ngày 15/6/2026): phiếu 1 chờ 1 giờ 25 phút và phiếu 3 chờ 2 giờ 15 phút (bảng Xe chờ luôn có dòng),
// phiếu 2 chờ 40 phút (không vào bảng Xe chờ). Trước đây giờ cân lấy ngẫu nhiên mỗi lượt CI nên bảng Xe chờ lúc có lúc không, lúc dài lúc ngắn.
const FIXTURE_TIMES = [['07:10', '08:35'], ['09:00', '09:40'], ['13:05', '15:20']];
const FIXTURE_SEED = 20260615;
function buildFixtureSheets() {
  // Sinh bằng hạt giống cố định: mọi lượt CI có cùng bộ dữ liệu, kết quả so trước/sau nâng cấp lặp lại được.
  const random = Math.random;
  Math.random = seededRandom(FIXTURE_SEED);
  try {
    const csvRows = genPhieuCan(3).map((row, index) => ({ ...row, 'Ngày cân 1': '15/6/2026', 'Giờ cân 1': FIXTURE_TIMES[index][0], 'Ngày cân 2': '15/6/2026', 'Giờ cân 2': FIXTURE_TIMES[index][1], 'Thành tiền': '1200000', 'KL hàng (KG)': '1000' }));
    // Tối đa 30 tấn mỗi dòng như thực tế: trên 1.000 tấn thì bản mới cảnh báo và dòng trạng thái khác bản nền.
    const payments = genDNTT(csvRows, 2, 30).map((row) => ({ ...row, 'Ngày thanh toán': '16/6/2026', 'Thành tiền': '500000' }));
    const sources = { PhieuCan: csvRows, DNTT: payments, HDNCC: genHDNCC(payments), Hosokeo: genHosokeo(2).map((row, index) => ({ ...row, 'Ngày nhập': index ? '2026-06-12' : '2026-06-03', 'Khối lượng (Tấn)': index ? '18.5' : '25' })) };
    return Object.fromEntries(Object.entries(sources).map(([key, rows]) => [`https://docs.google.com/spreadsheets/d/e/hak-prodmode-${key}/pub?output=csv`, toCSV(rows)]));
  } finally {
    Math.random = random;
  }
}

async function fixtureRoutes(page) {
  // Bộ dữ liệu thử sinh bằng số ngẫu nhiên: PHẢI cố định giữa các lần gọi (trước/sau nâng cấp), nên sinh một lần rồi lưu vào HAK_FIXTURE_FILE.
  const file = process.env.HAK_FIXTURE_FILE;
  let sheets;
  if (file && existsSync(file)) sheets = JSON.parse(readFileSync(file, 'utf8'));
  else { sheets = buildFixtureSheets(); if (file) writeFileSync(file, JSON.stringify(sheets), 'utf8'); }
  const forestry = {
    NL_PC_XH: toCSV([{ 'Ngày xuất': '2026-06-10', 'Khối lượng (Tấn)': '12.5', 'SỐ TKHQ': 'TK001' }, { 'Ngày xuất': '2026-06-20', 'Khối lượng (Tấn)': '8.25', 'SỐ TKHQ': 'TK002' }]),
    NL_DH_XB: toCSV([{ 'Ngày đơn hàng': '2026-06-05', 'SỐ TKHQ': 'TK001', KL_BDMT: '6', 'ĐƠN GIÁ (USD)': '150' }, { 'Ngày đơn hàng': '2026-06-18', 'SỐ TKHQ': 'TK002', KL_BDMT: '4', 'ĐƠN GIÁ (USD)': '155' }]),
  };
  await page.context().route('https://docs.google.com/**', (route) => {
    const url = route.request().url();
    if (url.includes('/hakprodmodexh/')) {
      const sheet = new URL(url).searchParams.get('sheet');
      return forestry[sheet] === undefined ? route.abort('internetdisconnected') : route.fulfill({ status: 200, contentType: 'text/csv; charset=utf-8', body: forestry[sheet] });
    }
    const body = sheets[url];
    return body === undefined ? route.abort('internetdisconnected') : route.fulfill({ status: 200, contentType: 'text/csv; charset=utf-8', body });
  });
}

// Bản chạy từ mã nguồn dùng cấu hình công ty có sẵn trong repo (địa chỉ Sheet thật): chặn đúng bốn mã Sheet đó và trả CSV giả cố định (hạt giống 777 như test-export-golden). KHÔNG chạm Internet.
async function sourceFixtureRoutes(page) {
  Math.random = seededRandom(777);
  const pc = genPhieuCan(45), dn = genDNTT(pc, 20), hd = genHDNCC(dn), hk = genHosokeo(12);
  const csv = { tytjQLj: toCSV(pc), zPk2i: toCSV(dn), wW_a10: toCSV(hd), esmF7s: toCSV(hk) };
  await page.context().route('https://docs.google.com/**', (route) => {
    const key = Object.keys(csv).find((id) => route.request().url().includes(id));
    return route.fulfill({ status: 200, contentType: 'text/csv; charset=utf-8', body: key ? csv[key] : '' });
  });
}

async function waitForData(page) {
  try {
    await page.waitForFunction(() => {
      const text = document.querySelector('#statusText')?.textContent || '';
      return /Đã tải [\d.]+ phiếu cân/.test(text) && !/Lỗi/.test(text);
    }, null, { timeout: 90_000 });
  } catch (error) {
    // Chẩn đoán: in thông báo thật đang hiện để biết app kẹt ở đâu (không đổi dữ liệu).
    const seen = await page.evaluate(() => ({
      url: location.href.slice(0, 120),
      status: document.querySelector('#statusText')?.textContent?.trim() || '',
      toasts: [...document.querySelectorAll('#toastStack > *')].map((node) => node.textContent.trim().slice(0, 200)),
      body: (document.body?.innerText || '').replace(/\s+/g, ' ').slice(0, 400),
    })).catch((e) => ({ loi: String(e && e.message) }));
    console.error('CHẨN ĐOÁN không tải được dữ liệu: ' + JSON.stringify(seen));
    throw error;
  }
}

const { browser, page } = await connect();
try {
  if (command === 'status') {
    // Chẩn đoán: in các dòng thông báo đang hiện trên giao diện (không đổi dữ liệu).
    const texts = await page.evaluate(() => ({
      backupStatus: document.querySelector('#backupRestoreStatus')?.textContent?.trim() || '',
      backupFolder: document.querySelector('#backupFolderPath')?.textContent?.trim() || '',
      status: document.querySelector('#statusText')?.textContent?.trim() || '',
      toasts: [...document.querySelectorAll('#toastStack > *')].map((node) => node.textContent.trim()),
    }));
    console.log('status: ' + JSON.stringify(texts));
    process.exit(0);
  }
  // fexp dùng lại báo cáo vừa lập trong cùng lần chạy app: nạp lại trang sẽ làm mất kết quả.
  if (flags.has('--source-fixtures')) { await sourceFixtureRoutes(page); await page.reload(); }
  else if (flags.has('--fixtures') && command !== 'fexp' && command !== 'xlist') { await fixtureRoutes(page); await page.reload(); }
  if (command === 'xlist') {
    const found = await page.evaluate(() => [...document.querySelectorAll('button[id], button[data-act]')].map((b) => (b.id ? '#' + b.id : '[data-act="' + b.dataset.act + '"]')).filter((x) => /pdf|excel|export|word|backup|template|print|tau|wo|tndn|pnk|loan/i.test(x)));
    console.log('xlist: ' + JSON.stringify([...new Set(found)]));
    process.exit(0);
  }
  await waitForData(page);

  if (command === 'seed') {
    await page.locator('[data-target="nganhang"]').click();
    await page.locator('[data-rtab="khoanvay"]').click();
    await page.locator('#btnLoanAdd').click();
    await page.locator('#loan_ngayHachToan').fill('15/06/2026');
    await page.locator('#loan_tongTienVay').fill('200000000');
    await page.locator('#btnLoanSave').click();
    await page.waitForFunction(() => document.querySelector('#loanSummary').textContent.includes('1 khoản vay'));
    await page.locator('[data-rtab="tienvay"]').click();
    await page.locator('#tvOpening summary').click();
    await page.locator('#tvOpNgay').fill('01/06/2026');
    await page.locator('#tvOpTien').fill('3000000');
    await page.locator('#btnTvOpSave').click();
    await page.waitForFunction(() => document.querySelector('#tvOpCurrent').textContent.includes('3.000.000'));
    await page.locator('[data-target="cauhinh"]').click();
    // Không chờ: hộp thoại chọn thư mục của Windows mở ra và do UI Automation điều khiển ở tiến trình PowerShell.
    await page.evaluate(() => { setTimeout(() => document.querySelector('#btnChooseBackupFolder').click(), 50); });
    console.log('seed: đã tạo khoản vay + số dư đầu kỳ và bấm Chọn thư mục sao lưu');
  }

  if (command === 'backup') {
    await page.locator('[data-target="cauhinh"]').click();
    const folder = await page.locator('#backupFolderPath').innerText();
    if (!folder || /Chưa chọn/.test(folder)) throw new Error('Chưa có thư mục sao lưu: ' + folder);
    await page.locator('#btnBackupData').click();
    await page.waitForFunction(() => /Đã lưu file sao lưu|Lỗi|Không lưu được/.test(document.querySelector('#backupRestoreStatus').textContent), null, { timeout: 60_000 });
    const status = await page.locator('#backupRestoreStatus').innerText();
    if (!/Đã lưu file sao lưu/.test(status)) throw new Error('Sao lưu không vào thư mục: ' + status);
    console.log('backup: ' + status);
  }

  if (command === 'fgen') {
    // Cả năm sinh PDF vượt giới hạn 50 MB của app trên dữ liệu thật, nên lập theo THÁNG. --month auto: chọn tháng gần nhất (12→1) có từ 20 dòng bảng trở lên, không có thì tháng nhiều dòng nhất.
    const valueOf = (name, fallback) => { const index = rest.indexOf(name); return index >= 0 ? rest[index + 1] : fallback; };
    const year = valueOf('--year', String(new Date().getFullYear()));
    const monthArg = valueOf('--month', 'auto');
    const ptypeArg = valueOf('--ptype', 'M');
    const candidates = ptypeArg === 'Y' ? [1] : monthArg === 'auto' ? (ptypeArg === 'Q' ? [4, 3, 2, 1] : [12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1]) : [Number(monthArg)];
    await page.locator('[data-target="kiemlam"]').click();
    const ptype = valueOf('--ptype', 'M');
    await page.locator('#forestryForm select[name="periodType"]').selectOption(ptype);
    await page.locator('#forestryForm input[name="year"]').fill(year);
    await page.locator('#forestryForm input[name="opening"]').fill('0');
    async function generate(month) {
      if (ptype !== 'Y') await page.locator('#forestryForm select[name="periodIndex"]').selectOption(String(month));
      await page.evaluate(() => { document.querySelector('#forestryStatus').textContent = ''; });
      await page.locator('#forestryForm [type="submit"]').click();
      await page.waitForFunction(() => /^(Đã lập|Lỗi)/.test(document.querySelector('#forestryStatus')?.textContent || ''), null, { timeout: 120_000 });
      const status = (await page.locator('#forestryStatus').innerText()).trim();
      if (/^Lỗi/.test(status)) throw new Error('Không lập được báo cáo kiểm lâm: ' + status);
      return { status, rows: await page.locator('#forestryResults tbody tr').count() };
    }
    let chosen = null, best = null;
    for (const month of candidates) {
      const made = await generate(month);
      if (!best || made.rows > best.rows) best = { month, ...made };
      if (made.rows >= 20) { chosen = { month, ...made }; break; }
    }
    if (!chosen) { chosen = best; if (candidates.length > 1 && best.month !== candidates[candidates.length - 1]) chosen = { ...best, ...(await generate(best.month)) , month: best.month }; }
    const tables = await page.locator('#forestryResults table').count();
    console.log(`fgen: tháng ${chosen.month}/${year}: ${chosen.status.slice(0, 40)} | ${tables} bảng, ${chosen.rows} dòng`);
    if (flags.has('--choose')) await page.evaluate(() => { setTimeout(() => document.querySelector('#forestryChooseFolder').click(), 50); });
  }

  if (command === 'fexp') {
    const out = positional[1];
    if (!out) throw new Error('Thiếu thư mục ra.');
    const prefixIdx = rest.indexOf('--prefix');
    const prefix = prefixIdx >= 0 && rest[prefixIdx + 1] ? rest[prefixIdx + 1] : 'forestry';
    mkdirSync(out, { recursive: true });
    await page.locator('[data-target="kiemlam"]').click();
    const folder = (await page.locator('#forestryFolderPath').innerText()).trim();
    if (!folder || /^Chọn thư mục/.test(folder)) throw new Error('Chưa chọn thư mục lưu báo cáo kiểm lâm: ' + folder);
    for (const [id, ext] of [['forestryExport', 'xlsx'], ['forestryWord', 'docx'], ['forestryPdf', 'pdf']]) {
      await page.evaluate(() => { document.querySelector('#forestryStatus').textContent = ''; });
      await page.locator('#' + id).click();
      await page.waitForFunction(() => /^(Đã lưu|Lỗi xuất)/.test(document.querySelector('#forestryStatus')?.textContent || ''), null, { timeout: 120_000 });
      const status = (await page.locator('#forestryStatus').innerText()).trim();
      const saved = /^Đã lưu (.+)$/.exec(status);
      if (!saved) throw new Error('Xuất ' + ext + ' không thành công: ' + status);
      copyFileSync(saved[1], path.join(out, prefix + '.' + ext));
    }
    console.log(`fexp (${prefix}): đã chép Excel, Word, PDF vào ` + out);
  }

  if (command === 'xexp') {
    const out = positional[1];
    if (!out) throw new Error('Thiếu thư mục ra.');
    mkdirSync(out, { recursive: true });
    const { GROUPS, GROUP_NAMES } = await import('./export-catalog.mjs');
    const groupArg = rest[rest.indexOf('--group') + 1];
    const wanted = rest.includes('--group') && groupArg !== 'all' ? groupArg.split(',') : GROUP_NAMES;
    for (const name of wanted) if (!GROUPS[name]) throw new Error('Nhóm không có: ' + name + ' (có: ' + GROUP_NAMES.join(', ') + ')');
    await page.locator('[data-target="baocao"]').click();
    await page.locator('#fFrom').fill(periodFrom);
    await page.locator('#fTo').fill(periodTo);
    await page.locator('#btnLapBC').click();
    await page.waitForFunction(() => document.querySelector('#tbl-nhapkeo')?.tHead, null, { timeout: 60_000 });
    await page.waitForTimeout(1500);
    const cdp = await page.context().newCDPSession(page);
    const events = [];
    cdp.on('Browser.downloadWillBegin', (e) => events.push({ type: 'begin', name: e.suggestedFilename, guid: e.guid }));
    cdp.on('Browser.downloadProgress', (e) => events.push({ type: 'progress', state: e.state, guid: e.guid, bytes: e.receivedBytes }));
    const manifest = [];
    for (const name of wanted) {
      for (const action of GROUPS[name]) {
        const dir = path.join(out, '.dl-' + action.id.replace(/\W/g, '_'));
        mkdirSync(dir, { recursive: true });
        // allow + downloadPath: Chromium ghi thẳng vào thư mục này, nên hộp thoại Lưu của Electron (will-download → setSaveDialogOptions) không bao giờ hiện.
        await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: path.resolve(dir), eventsEnabled: true });
        events.length = 0;
        const entry = { id: action.id, group: name, ok: false };
        try {
          for (const selector of action.steps) { await page.evaluate((q) => document.querySelector(q).click(), selector); await page.waitForTimeout(150); }
          await page.waitForFunction(() => true);
          const deadline = Date.now() + 90_000;
          while (Date.now() < deadline && !events.some((e) => e.type === 'progress' && (e.state === 'completed' || e.state === 'canceled'))) await new Promise((r) => setTimeout(r, 200));
          const begin = events.find((e) => e.type === 'begin');
          const end = events.find((e) => e.type === 'progress' && (e.state === 'completed' || e.state === 'canceled'));
          if (!begin || !end || end.state !== 'completed') throw new Error(!begin ? 'không có tệp tải xuống (nút lỗi hoặc không có dữ liệu): ' + (await page.locator('#statusText').innerText()).slice(0, 160) : 'tải xuống ' + (end ? end.state : 'quá hạn'));
          const saved = path.join(dir, begin.name);
          copyFileSync(saved, path.join(out, action.id));
          Object.assign(entry, { ok: true, suggested: begin.name, bytes: end.bytes });
        } catch (error) { entry.error = String(error.message).slice(0, 200); }
        manifest.push(entry);
        console.log((entry.ok ? 'OK   ' : 'FAIL ') + action.id.padEnd(20) + (entry.ok ? entry.bytes + ' B  ' + entry.suggested : entry.error));
        await page.evaluate(() => { document.querySelectorAll('.modalOverlay.active').forEach((m) => m.classList.remove('active')); });
        await page.waitForTimeout(400);
      }
    }
    writeFileSync(path.join(out, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
    const failed = manifest.filter((m) => !m.ok);
    console.log(`xexp: ${manifest.length - failed.length}/${manifest.length} tệp bắt được → ${out}`);
    if (failed.length) process.exitCode = 1;
  }

  if (command === 'snapshot') {
    const out = positional[1];
    if (!out) throw new Error('Thiếu đường dẫn tệp ra.');
    await page.locator('[data-target="baocao"]').click();
    await page.locator('#fFrom').fill(periodFrom);
    await page.locator('#fTo').fill(periodTo);
    await page.locator('#btnLapBC').click();
    await page.waitForFunction(() => document.querySelector('#tbl-nhapkeo')?.tHead, null, { timeout: 60_000 });
    await page.waitForTimeout(1500);
    const tables = await page.evaluate(() => {
      const keys = ['nhapkeo', 'xecho', 'thanhtoan', 'congno', 'hotro', 'trogia', 'tonghoptro', 'hoahong', 'tonghop', 'bklsct', 'bklsth', 'tautonghop', 'tienvay', 'thtt', 'tndn', 'pnk'];
      const text = (table, selector) => [...table.querySelectorAll(selector)].map((row) => [...row.cells].map((cell) => cell.textContent.trim()));
      return Object.fromEntries(keys.map((key) => {
        const table = document.querySelector(`#tbl-${key}`);
        if (!table?.tHead) throw new Error('Thiếu bảng báo cáo ' + key);
        return [key, { head: text(table, 'thead tr'), rows: text(table, 'tbody tr'), totals: text(table, 'tfoot tr') }];
      }));
    });
    await page.locator('[data-target="nganhang"]').click();
    await page.locator('[data-rtab="khoanvay"]').click();
    const loanSummary = (await page.locator('#loanSummary').innerText()).trim();
    await page.locator('[data-rtab="tienvay"]').click();
    const openingCurrent = (await page.locator('#tvOpCurrent').innerText()).trim();
    const result = {
      period: periodArg, company: await page.title(), status: (await page.locator('#statusText').innerText()).replace(/\d{2}:\d{2}[^|]*$/, '').trim(),
      loanSummary, openingCurrent, tables,
    };
    writeFileSync(out, JSON.stringify(result, null, 2), 'utf8');
    console.log(`snapshot: ${Object.keys(tables).length} bảng, ${Object.values(tables).reduce((n, t) => n + t.rows.length, 0)} dòng, "${loanSummary}", đầu kỳ "${openingCurrent}" → ${out}`);
  }
} finally {
  await browser.close().catch(() => {});
}
