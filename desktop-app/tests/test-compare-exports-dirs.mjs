// Tự kiểm công cụ so thư mục xuất bất kỳ (compare-exports.mjs --dirs): phải bắt tên sheet, số sheet, công thức, định dạng số, ô gộp, độ rộng cột, khổ giấy/hướng/lề, ngắt trang, chữ ký, và PDF từng chữ + tọa độ; không báo oan khi chỉ khác nén/siêu dữ liệu.
// Chạy từ gốc repo: node desktop-app/tests/test-compare-exports-dirs.mjs   (cần app/node_modules và pdftotext)
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { compareDirs } from './compare-exports.mjs';

const requireApp = createRequire(path.resolve('app/package.json'));
const ExcelJS = requireApp('exceljs');
const { jsPDF } = requireApp('jspdf');

async function xlsx(file, o = {}) {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet(o.name || 'BaoCao', { pageSetup: { orientation: o.orientation || 'landscape', paperSize: o.paper || 9, margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 }, fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
  sheet.columns = [{ width: o.width || 12 }, { width: 14 }];
  sheet.addRow(['Tên', 'Tiền']); sheet.addRow(['A', 1000]); sheet.addRow(['B', 2000]);
  sheet.addRow(['Tổng', { formula: o.formula || 'SUM(B2:B3)', result: 3000 }]);
  sheet.getCell('B2').numFmt = o.numFmt || '#,##0';
  sheet.addRow(['Người lập', o.signer || 'Kế toán']);
  if (o.merge !== false) sheet.mergeCells('A1:B1');
  if (o.break) sheet.getRow(3).addPageBreak();
  if (o.extraSheet) book.addWorksheet('Phu');
  await book.xlsx.writeFile(file);
}
function pdf(file, o = {}) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: o.compress !== false });
  doc.text(o.text || 'Báo cáo tong 1000', o.x || 20, 30);
  doc.text('Người lập', 30, 100);
  if (o.page2) { doc.addPage(); doc.text('Trang hai', 20, 30); }
  writeFileSync(file, Buffer.from(doc.output('arraybuffer')));
}
const root = mkdtempSync(path.join(tmpdir(), 'cmp-dirs-'));
const make = async (name, xo, po) => { const d = path.join(root, name); mkdirSync(d); await xlsx(path.join(d, 'a.xlsx'), xo); pdf(path.join(d, 'b.pdf'), po); return d; };
try {
  const base = await make('base', {}, {});
  const same = await make('same', {}, { compress: false });
  const r0 = await compareDirs(base, same);
  assert.deepEqual(r0.problems, [], 'chỉ khác nén PDF thì không được báo: ' + JSON.stringify(r0.problems));
  assert.equal(Object.keys(r0.files).length, 2);
  const cases = [
    ['tên sheet', { name: 'Khac' }, {}, /name/], ['số sheet', { extraSheet: true }, {}, /số sheet/], ['công thức', { formula: 'SUM(B2:B2)' }, {}, /formulas|nội dung\/định dạng/],
    ['định dạng số', { numFmt: '0.00' }, {}, /nội dung\/định dạng/], ['ô gộp', { merge: false }, {}, /ô gộp/], ['độ rộng cột', { width: 20 }, {}, /độ rộng cột/],
    ['hướng giấy', { orientation: 'portrait' }, {}, /pageSetup/], ['khổ giấy', { paper: 8 }, {}, /pageSetup/], ['ngắt trang Excel', { break: true }, {}, /rowBreaks/],
    ['chữ ký Excel', { signer: 'Giám đốc' }, {}, /nội dung|khối chữ ký/], ['chữ PDF', {}, { text: 'Báo cáo tong 2000' }, /PDF trang 1/], ['tọa độ PDF', {}, { x: 25 }, /PDF trang 1|lề/], ['số trang PDF', {}, { page2: true }, /số trang/],
  ];
  for (const [label, xo, po, pattern] of cases) {
    const changed = await make('c' + label.replace(/\W/g, ''), xo, po);
    const r = await compareDirs(base, changed);
    assert(r.problems.length && r.problems.some((p) => pattern.test(p)), `phải bắt được "${label}": ${JSON.stringify(r.problems)}`);
  }
  const missing = await make('missing', {}, {}); rmSync(path.join(missing, 'b.pdf'));
  assert((await compareDirs(base, missing)).problems.some((p) => /chỉ có ở trước/.test(p)), 'thiếu tệp phải báo');
  console.log('PASS: so thư mục xuất bắt đủ ' + cases.length + ' loại khác biệt (sheet, công thức, định dạng số, ô gộp, độ rộng, khổ/hướng giấy, ngắt trang, chữ ký, chữ/tọa độ/số trang PDF, thiếu tệp) và không báo oan khi chỉ khác nén.');
} finally { rmSync(root, { recursive: true, force: true }); }
