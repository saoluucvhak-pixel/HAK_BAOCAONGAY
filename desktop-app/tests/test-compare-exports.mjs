// Tự kiểm công cụ so Excel/Word/PDF: bản giống nhau → không khác biệt; sửa một ô / một chữ / thêm một trang → phải báo.
// Chạy từ gốc repo (cần app/node_modules và pdftotext): node desktop-app/tests/test-compare-exports.mjs
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readSet, diffExports, summarize } from './compare-exports.mjs';

const requireApp = createRequire(path.resolve('app/package.json'));
const ExcelJS = requireApp('exceljs');
const JSZip = requireApp('jszip');
const { jsPDF } = requireApp('jspdf');

async function make(dir, { cell = 1234567, word = 'Nguoi lap', extraPage = false } = {}) {
  mkdirSync(dir, { recursive: true });
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet('Mau04');
  sheet.addRow(['STT', 'Khoi luong']); sheet.addRow([1, cell]); sheet.addRow([2, 765]);
  await book.xlsx.writeFile(path.join(dir, 'forestry.xlsx'));
  const zip = new JSZip();
  zip.file('word/document.xml', `<w:document><w:body><w:p><w:r><w:t>Bao cao</w:t></w:r></w:p><w:tbl><w:tr><w:tc><w:p><w:r><w:t>${cell}</w:t></w:r></w:p></w:tc></w:tr></w:tbl><w:p><w:r><w:t>${word}</w:t></w:r></w:p><w:sectPr><w:pgSz w:w="16838" w:h="11906"/></w:sectPr></w:body></w:document>`);
  writeFileSync(path.join(dir, 'forestry.docx'), await zip.generateAsync({ type: 'nodebuffer' }));
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  pdf.text('Bao cao ' + cell, 20, 20); pdf.text(word, 20, 40);
  if (extraPage) { pdf.addPage(); pdf.text('Trang them', 20, 20); }
  writeFileSync(path.join(dir, 'forestry.pdf'), Buffer.from(pdf.output('arraybuffer')));
}

const root = mkdtempSync(path.join(os.tmpdir(), 'hak-cmp-'));
try {
  await make(path.join(root, 'a'));
  await make(path.join(root, 'b'));
  const a = await readSet(path.join(root, 'a')), b = await readSet(path.join(root, 'b'));
  assert.deepEqual(diffExports(a, b), [], 'hai bộ giống nhau không được báo khác biệt');
  const info = summarize(a);
  assert.equal(info.pdf.trang, 1); assert.equal(info.excel.sheets[0].tong, 1234567 + 765 + 3); assert.equal(info.word.bang, 1);
  await make(path.join(root, 'c'), { cell: 1234568 });
  assert(diffExports(a, await readSet(path.join(root, 'c'))).length >= 3, 'đổi một số phải bị bắt ở cả Excel, Word và PDF');
  await make(path.join(root, 'd'), { word: 'Nguoi ky' });
  assert(diffExports(a, await readSet(path.join(root, 'd'))).some((line) => /Word|PDF/.test(line)), 'đổi chữ khối chữ ký phải bị bắt');
  await make(path.join(root, 'e'), { extraPage: true });
  assert(diffExports(a, await readSet(path.join(root, 'e'))).some((line) => /số trang/.test(line)), 'thêm trang (phân trang) phải bị bắt');
  console.log('PASS: công cụ so xuất Excel/Word/PDF bắt đúng đổi số, đổi chữ, thêm trang và không báo oan.');
} finally { rmSync(root, { recursive: true, force: true }); }
