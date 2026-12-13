// BC-30 / hồi quy nghiệp vụ trước–sau: chạy CÙNG bộ dữ liệu cố định qua mã nguồn của bản production liền trước (tag installer-v2.7.0-44.1)
// và qua mã nguồn hiện tại, rồi so sánh TỪNG DÒNG, từng đối tượng và tổng cộng của mọi báo cáo (nhập keo, xe chờ, thanh toán, công nợ,
// hỗ trợ/trợ giá, hoa hồng, tổng hợp ngày, BKLS chi tiết/tổng hợp, tàu, sổ tiền vay, tổng hợp thanh toán, TNDN, phiếu nhập kho) và mô hình khoản vay.
// Không sửa công thức/làm tròn để vượt kiểm thử: lệch bất kỳ là thất bại, in ra đường dẫn lệch đầu tiên.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import { jsPDF } from 'jspdf';
import { applyPlugin } from 'jspdf-autotable';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const appDir = fileURLToPath(new URL('..', import.meta.url));
const TAG = 'installer-v2.7.0-44.1';
const BASE_SHA = '2715777a03c978ce644d3c7bd82a0412f8ecffa0';
const cache = path.join(appDir, 'node_modules', '.cache', 'hak-baseline-prod');
rmSync(cache, { recursive: true, force: true });
mkdirSync(cache, { recursive: true });
const repoRoot = path.join(appDir, '..');
const git = (args, options = {}) => execFileSync('git', args, { cwd: repoRoot, encoding: 'buffer', maxBuffer: 256 * 1024 * 1024, ...options });
try { git(['cat-file', '-e', TAG + '^{commit}']); } catch {
  git(['fetch', '--depth=1', 'origin', 'tag', TAG, '--no-tags']);
}
assert.equal(git(['rev-parse', TAG + '^{commit}']).toString().trim(), BASE_SHA, 'mã nguồn baseline đúng commit của release production');
const archive = git(['archive', '--format=tar', BASE_SHA + ':app/src']);
mkdirSync(path.join(cache, 'src'), { recursive: true });
execFileSync('tar', ['-x', '-C', path.join(cache, 'src')], { input: archive });
assert.ok(existsSync(path.join(cache, 'src', 'services', 'report-service.js')));

// Dữ liệu cố định: Math.random có hạt giống (bộ sinh của fixtures.mjs dùng Math.random).
let seed = 20260702;
Math.random = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const { genPhieuCan, genDNTT, genHDNCC, genHosokeo } = await import('./fixtures.mjs');

const load = async (root) => ({
  batch: await import(pathToFileURL(path.join(root, 'src/services/report-batch.js')).href),
  loan: await import(pathToFileURL(path.join(root, 'src/services/loan-model.js')).href),
  config: (await import(pathToFileURL(path.join(root, 'src/config/config.js')).href)).CONFIG,
  dates: await import(pathToFileURL(path.join(root, 'src/utils/date-utils.js')).href),
  forestry: await import(pathToFileURL(path.join(root, 'src/services/forestry-report.js')).href),
  history: await import(pathToFileURL(path.join(root, 'src/services/forestry-history.js')).href),
  layout: await import(pathToFileURL(path.join(root, 'src/services/export/forestry-layout.js')).href),
  documents: await import(pathToFileURL(path.join(root, 'src/services/export/forestry-documents.js')).href),
  pdf: await import(pathToFileURL(path.join(root, 'src/services/export/forestry-pdf.js')).href),
  formats: await import(pathToFileURL(path.join(root, 'src/utils/display-format.js')).href),
});
const before = await load(cache);
const after = await load(appDir);

const phieucan = genPhieuCan(1500).map((row, index) => ({
  ...row,
  'Ngày cân 1': ['2026-06-0' + (1 + (index % 9)), '15/6/2026', '6/20/2026', '2026-07-03', '2026-05-30'][index % 5],
  'Ngày cân 2': '2026-06-10',
  ...(index % 97 === 0 ? { 'KL hàng (KG)': '1234.567', 'Thành tiền': '-1234.50' } : {}),
  ...(index % 131 === 0 ? { 'KL hàng (KG)': 'abc', 'Đơn giá_TC': '' } : {}),
}));
const dntt = genDNTT(phieucan, 400).map((row, index) => ({ ...row, 'Ngày thanh toán': ['2026-06-12', '6/21/2026', '', '2026-07-01'][index % 4] }));
const hdncc = genHDNCC(dntt);
const hosokeo = genHosokeo(120).map((row, index) => ({ ...row, 'Ngày nhập': ['2026-06-03', '2026-06-18', '2026-07-02'][index % 3] }));
const dmht = [
  { 'Nguồn gốc': 'NG01', 'Hình thức': 'Cuối tháng', 'Hỗ trợ': '20000', 'Ngày bắt đầu': '2026-06-01', 'Ngày kết thúc': '2026-06-15' },
  { 'Nguồn gốc': 'NG01', 'Hình thức': 'Cuối tháng', 'Hỗ trợ': '30000', 'Ngày bắt đầu': '2026-06-16', 'Ngày kết thúc': '' },
  { 'Nguồn gốc': 'NG02', 'Hình thức': 'Khi thanh toán', 'Hỗ trợ': '12000', 'Ngày bắt đầu': '', 'Ngày kết thúc': '' },
];
const dmdl = [
  { 'Đại lý': 'DL01', 'Tên Đại lý': 'Đại lý 1', 'Sản lượng Min': '10', 'Sản lượng max': '100', 'Hoa hồng': '5000' },
  { 'Đại lý': 'DL02', 'Tên Đại lý': 'Đại lý 2', 'Sản lượng Min': '50', 'Sản lượng max': '100', 'Hoa hồng': '4000' },
  { 'Đại lý': 'DL03', 'Tên Đại lý': 'Đại lý 3', 'Sản lượng Min': '', 'Sản lượng max': '', 'Hoa hồng': '1000' },
];
const tauAssignments = { BKLS1: { tau: 'TÀU A', khachHang: 'KH1', ngayGan: '2026-06-02T00:00:00.000Z' }, BKLS2: { tau: 'TÀU B', khachHang: 'KH2', ngayGan: '2026-06-05T00:00:00.000Z' } };
const loanRows = [];
for (let i = 0; i < 90; i++) loanRows.push({ 'Ngày hạch toán': '2026-06-' + String(1 + (i % 28)).padStart(2, '0'), 'Diễn giải': i % 3 === 0 ? before.config.DIEN_GIAI_TIEN_VAY[i % 3] : 'Thanh toán tiền mua gỗ keo', 'Thu': Math.round(Math.random() * 1e9), 'Chi': Math.round(Math.random() * 1e7) });

const phrases = before.config.DIEN_GIAI_TIEN_VAY;
const loansOld = before.loan.parseImportRows(loanRows, 'sophu', phrases).values;
const loansNew = after.loan.parseImportRows(loanRows, 'sophu', phrases).values;
assert.deepEqual(JSON.parse(JSON.stringify(loansNew)), JSON.parse(JSON.stringify(loansOld)), 'nhập sổ phụ: dữ liệu khoản vay giống bản production');
assert.deepEqual(after.loan.summarizeLoans(loansNew), before.loan.summarizeLoans(loansOld), 'tổng hợp khoản vay giống bản production');
assert.equal(after.loan.loanFingerprint(loansNew[0]), before.loan.loanFingerprint(loansOld[0]), 'vân tay khoản vay giống bản production');

const buildContext = (mod, vay) => {
  const dnttBySoCT = {};
  dntt.forEach((r) => { const k = r['Số CT']; if (!k) return; const cur = dnttBySoCT[k]; if (!cur || (mod.dates.dateKey(r['Ngày thanh toán']) || 0) >= (mod.dates.dateKey(cur['Ngày thanh toán']) || 0)) dnttBySoCT[k] = r; });
  const phieucanBySoCT = {}; phieucan.forEach((r) => { if (r['So_CT']) phieucanBySoCT[r['So_CT']] = r; });
  const hdmbByKey = {}; hdncc.forEach((r) => { hdmbByKey[(r['Số hợp đồng'] || '') + '||' + (r['Họ tên Chủ rừng'] || '')] = r; });
  const hdnccBySoHopDong = {}; hdncc.forEach((r) => { if (r['Số hợp đồng']) hdnccBySoHopDong[r['Số hợp đồng']] = r; });
  return { ctx: { phieucan, dntt, phieucanBySoCT, dnttBySoCT }, hdmbByKey, hdnccBySoHopDong, vayRecords: vay };
};
const periods = [['2026-06-01', '2026-06-30'], ['2026-06-10', '2026-06-20'], ['2026-06-15', '2026-06-15'], ['2026-01-01', '2026-12-31'], [null, null]];
const modes = [[null, null], [{ ngay: '2026-06-01', soTien: 1_000_000_000 }, 'dauSo'], [null, 'dauSo']];
// [13/12/2026] Sửa nghiệp vụ CHỦ REPO DUYỆT trong PR #64. Không nới so sánh: kết quả production được CHUYỂN ĐỔI TÍNH TAY theo đúng
// quy tắc mới (độc lập với mã nguồn mới) rồi mới so sánh từng đối tượng; mọi trường khác vẫn phải giống hệt production.
//   - xecho: "Thời gian chờ" tính lại từ tổng số giây nguyên của "Số giờ chênh lệch" (hết "x giờ y phút 60 giây").
//   - tonghop: các dòng cùng NGÀY THẬT (dateKey) gộp làm một; nhãn "Ngày" = dòng đầu tiên của ngày đó; số cộng dồn (sai số cộng ≤ 1e-6).
//   - tonghoptro: khấu trừ 10% TNCN khi tổng tiền TỪ 2.000.000 (trước là lớn hơn 2.000.000).
// Nhập Excel khoản vay (ngày chữ dd/MM/yyyy) không ảnh hưởng bộ dữ liệu này: ngày hạch toán đều dạng ISO như ô ngày thật.
const approvedXeCho = (rows) => rows.map((r) => {
  const s = Math.round(r['Số giờ chênh lệch'] * 3600);
  return { ...r, 'Thời gian chờ': Math.floor(s / 3600) + ' giờ ' + Math.floor((s % 3600) / 60) + ' phút ' + (s % 60) + ' giây' };
});
const approvedTongHopTro = (rows) => rows.map((r) => {
  if (r['Tiền hỗ trợ'] !== 2000000) return r;
  const khauTru = Math.round(r['Tiền hỗ trợ'] * 0.1);
  return { ...r, 'Khấu trừ thuế TNCN': khauTru, 'Còn thanh toán': r['Tiền hỗ trợ'] - khauTru };
});
const approvedTongHop = (mod, result) => {
  const groups = new Map();
  result.rows.forEach((r) => {
    const k = mod.dates.dateKey(r['Ngày']), key = k != null ? 'd' + k : 's' + r['Ngày'];
    const g = groups.get(key);
    if (!g) { groups.set(key, { ...r }); return; }
    Object.keys(r).forEach((c) => { if (c !== 'Ngày') g[c] += r[c]; });
  });
  return { ...result, rows: [...groups.values()] };
};
const nearDeep = (a, b, where) => {
  if (typeof a === 'number' && typeof b === 'number') { assert.ok(Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b)), where + ': ' + a + ' ≠ ' + b); return; }
  if (a && b && typeof a === 'object') {
    assert.deepEqual(Object.keys(a), Object.keys(b), where + ': cùng tập trường');
    Object.keys(a).forEach((k) => nearDeep(a[k], b[k], where + '.' + k));
    return;
  }
  assert.deepEqual(a, b, where);
};
let compared = 0, approvedDiffs = 0;
for (const [from, to] of periods) for (const [opening, mode] of modes) {
  const run = (mod, vay) => {
    const base = buildContext(mod, vay);
    const fromKey = from ? mod.dates.dateKey(from) : null, toKey = to ? mod.dates.dateKey(to) : null;
    return mod.batch.computeReports({ ...base, fromKey, toKey, reportKey: toKey ?? fromKey ?? 20260630, tauAssignments, dmht, dmdl, hosokeo,
      soDuDauSo: opening, tienVayLuyKe: mode, plantCode: before.config.NHA_MAY, hsCode: before.config.MA_HS, dntt });
  };
  const oldResult = run(before, loansOld), newResult = run(after, loansNew);
  if (from === '2026-01-01') for (const key of ['nhap', 'tt', 'tonghop', 'tienvay', 'bklsct', 'tndn', 'pnk']) assert.ok(JSON.stringify(oldResult[key]).length > 1000, `dữ liệu thử có nội dung thật ở báo cáo ${key} (không đối chiếu rỗng với rỗng)`);
  for (const key of Object.keys(oldResult)) {
    const label = `Báo cáo "${key}" lệch bản production (kỳ ${from}→${to}, số dư ${opening ? 'có' : 'không'}, chế độ ${mode})`;
    let expected = oldResult[key];
    if (key === 'xecho') expected = approvedXeCho(expected);
    if (key === 'tonghoptro') expected = approvedTongHopTro(expected);
    if (key === 'tonghop') {
      expected = approvedTongHop(before, expected);
      nearDeep(newResult[key], expected, label);
    } else {
      assert.deepEqual(newResult[key], expected, label);
    }
    if (JSON.stringify(expected) !== JSON.stringify(oldResult[key])) approvedDiffs++;
    compared += JSON.stringify(oldResult[key]).length;
  }
  assert.deepEqual(Object.keys(newResult), Object.keys(oldResult), 'cùng tập báo cáo');
}
// A ledger crosses a year boundary with fractional quantities and two dispatches keyed by distinct declarations.
const forestryData = {
  calendar: [],
  settings: [{ 'Mẫu': 'MAU04', 'Tiêu hao SX': 0.025 }, { 'Mẫu': 'MAU14', 'Mã số hàng hóa': '4401220090' }],
  intake: [
    { 'Ngày nhập': '2025-12-31', 'Khối lượng (Tấn)': 10.125, 'Số BKLS': 'BKLS-IN-2025' },
    { 'Ngày nhập': '2026-01-01', 'Khối lượng (Tấn)': 3.5, 'Số BKLS': 'BKLS-IN-2026' },
  ],
  dispatch: [
    { 'Ngày xuất': '2025-12-31', 'Khối lượng (Tấn)': 2.125, 'SỐ TKHQ': '000071' },
    { 'Ngày xuất': '2026-01-01', 'Khối lượng (Tấn)': 1.75, 'SỐ TKHQ': '000072' },
  ],
  orders: [
    { 'Ngày đơn hàng': '2025-12-31', 'SỐ TKHQ': '000071', 'ĐỘ KHÔ': 0.6, 'ĐỘ KHÔ NHÀ MÁY': 0.5, KL_BDMT: 1.125, 'ĐƠN GIÁ (USD)': 27.68 },
    { 'Ngày đơn hàng': '2026-01-01', 'SỐ TKHQ': '000072', 'ĐỘ KHÔ': 0.4, 'ĐỘ KHÔ NHÀ MÁY': 0.5, KL_BDMT: 0.625, 'ĐƠN GIÁ (USD)': 22.24 },
  ],
};
const forestryOptions = {
  from: '2025-12-31', to: '2026-01-01', opening: 12.25,
  selected: ['M04', 'M14', 'M', 'Q', '6T', 'Y', 'CUSTOM'],
  company: 'HAK & KCS', commodityCode: '4401220090', bookNumber: 'KC-71',
};
const originalForestry = before.forestry.buildForestryReports(forestryData, forestryOptions);
const candidateForestry = after.forestry.buildForestryReports(forestryData, forestryOptions);
assert.deepEqual(candidateForestry, originalForestry, 'Mẫu 04/14/29: từng dòng, tiêu đề và tổng phải bằng production');
assert.equal(candidateForestry.length, 7);
assert.deepEqual(candidateForestry[1].rows.map(row => [row[1], row[9], Number(row[10].toFixed(2))]), [
  ['000071', 1.125, 31.14], ['000072', 0.625, 13.90],
]);
const expectedClosing = 12.25 + 10.125 + 3.5 - 2.125 - 1.75 - (10.125 + 3.5) * 0.025 - 2.125 * 0.2 + 1.75 * 0.2;
assert.ok(Math.abs(after.history.closingStock(candidateForestry) - expectedClosing) < 1e-10, 'tồn cuối kỳ phải khớp số tính tay');
for (const report of candidateForestry.slice(2)) {
  assert.ok(Math.abs(report.rows.at(-1)[8] - expectedClosing) < 1e-10, report.name + ': tồn cuối kỳ');
  assert.equal(report.rows.reduce((total, row) => total + row[5], 0), 13.625, report.name + ': tổng nhập');
  assert.ok(Math.abs(report.rows.reduce((total, row) => total + row[7], 0) - 4.290625) < 1e-10, report.name + ': tổng xuất và hao hụt');
}

const historical = {
  createdAt: '2026-01-02T10:00:00Z', company: 'HAK & KCS', source: 'xuat-hak', intake: 'nhap-hak',
  from: forestryOptions.from, to: forestryOptions.to, selected: ['M04', 'M14', 'CUSTOM'],
  opening: forestryOptions.opening, closing: originalForestry.at(-1).rows.at(-1)[8], regulationCode: 'QD-271',
};
const history = JSON.parse(JSON.stringify([historical, { ...historical, company: 'Công ty khác', closing: 1000 }]));
const historicalScope = { company: historical.company, source: historical.source, intake: historical.intake };
assert(after.history.isForestryHistoryEntry(history[0]));
assert.deepEqual(after.history.latestForestryClosing(history, '2026-01-02', historicalScope), historical);
assert.deepEqual(after.history.latestForestryClosing(history, '2026-01-02', historicalScope),
  before.history.latestForestryClosing(history, '2026-01-02', historicalScope));

applyPlugin(jsPDF);
before.formats.setDisplayFormat({ date: 'dd/mm/yyyy', number: 'vi-VN' });
after.formats.setDisplayFormat({ date: 'dd/mm/yyyy', number: 'vi-VN' });
const originalPages = before.layout.forestryPrintPages(originalForestry, forestryOptions);
const candidatePages = after.layout.forestryPrintPages(candidateForestry, forestryOptions);
assert.deepEqual(candidatePages, originalPages, 'Dữ liệu và biểu mẫu in lịch sử phải bằng production');
for (const [index, page] of candidatePages.entries()) {
  const workbook = new ExcelJS.Workbook();
  const built = after.documents.forestryWorkbook(ExcelJS, [page]);
  await workbook.xlsx.load(await built.xlsx.writeBuffer());
  const sheet = workbook.getWorksheet(page.name);
  assert(sheet, 'Excel chứa từng biểu mẫu lịch sử');
  const rowStart = 9 + page.headers.length;
  for (const [row, values] of originalPages[index].rows.entries()) {
    for (const [column, value] of values.entries()) {
      const cell = sheet.getCell(rowStart + row, column + 1);
      assert.equal(cell.value ?? '', value ?? '', page.name + ': giá trị ô ' + cell.address + ' trong Excel');
      if (typeof value === 'number' && (column !== 0 || page.number === '04')) {
        assert.equal(cell.numFmt, page.number === '14' ? '#,##0.00' : '#,##0.000', page.name + ': độ chính xác Excel');
      }
    }
  }
}

const wordXml = async (mod, pages) => {
  const docx = await JSZip.loadAsync(await mod.documents.forestryWord(pages));
  return docx.file('word/document.xml').async('string');
};
const candidateWord = await wordXml(after, candidatePages);
assert.equal(candidateWord, await wordXml(before, originalPages), 'Word giữ nguyên thứ tự và nội dung từng ô so với production');
const pdfText = (mod, pages) => execFileSync('pdftotext', ['-layout', '-', '-'], {
  input: Buffer.from(mod.pdf.forestryPdf({ jsPDF }, pages)), encoding: 'utf8',
});
const candidatePdf = pdfText(after, candidatePages);
assert.equal(candidatePdf, pdfText(before, originalPages), 'PDF giữ nguyên từng dòng văn bản bố trí như production');
for (const expected of ['45,04', '1,75', 'HAK & KCS']) {
  assert(candidatePdf.includes(expected), 'PDF phải chứa dữ liệu đối chiếu: ' + expected);
  assert(candidateWord.includes(expected.replaceAll('&', '&amp;')), 'Word phải chứa dữ liệu đối chiếu: ' + expected);
}
console.log('PASS: 7 mẫu kiểm lâm, số tồn và tổng tính tay, lịch sử chuyển kỳ, từng ô Excel, DOCX XML và nội dung PDF so với production.');

rmSync(cache, { recursive: true, force: true });
assert.ok(approvedDiffs > 0, 'bộ dữ liệu thử phải chạm tới ít nhất một sửa đã duyệt (xe chờ / tổng hợp ngày), nếu không phép chuyển đổi không được kiểm');
console.log(`PASS: hồi quy trước–sau so với production ${TAG} (${BASE_SHA.slice(0, 7)}) — ${periods.length * modes.length} tổ hợp kỳ × số dư, mọi báo cáo giống từng đối tượng (${compared} ký tự JSON đối chiếu; ${approvedDiffs} báo cáo khác production đúng theo sửa đã duyệt 13/12/2026), mô hình khoản vay giống.`);
