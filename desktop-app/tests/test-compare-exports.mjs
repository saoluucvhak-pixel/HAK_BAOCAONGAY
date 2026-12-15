// Tự kiểm công cụ so Excel/Word/PDF: bản giống nhau → không khác biệt; sửa một ô / một chữ / thêm một trang → phải báo.
// Chạy từ gốc repo (cần app/node_modules và pdftotext): node desktop-app/tests/test-compare-exports.mjs
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readSet, diffExports, summarize } from './compare-exports.mjs';
import { approveExportBefore } from '../../app/tests/approved-report-changes.mjs';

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
  // Thay đổi đã duyệt 13/12/2026 (PR #64): chỉ đúng tệp + đúng chữ được chuyển đổi; mọi khác biệt khác vẫn bị bắt.
  const stub = { xlsx: { sheets: [] }, docx: { paragraphs: [], tables: 0, tableRows: 0, pageBreaks: 0, sections: [] }, pdf: { pages: [], extents: [] } };
  const sheetOf = (texts, name = 'hoahong', widths = []) => ({ name, rows: 1, cols: texts.length, numericCells: 0, sum: 0, formulas: 0, merges: [], rowHeights: [], signatureCells: [], widths, cells: texts.map((t, i) => [1, i + 1, t, '', '{}']) });
  const xBefore = { ...stub, xlsx: { sheets: [sheetOf(['STT', 'Khối lượng (KG)'])] } }, xAfter = { ...stub, xlsx: { sheets: [sheetOf(['STT', 'Khối lượng (tấn)'])] } };
  const viaGate = (name, before, after) => { const ok = approveExportBefore(name, before); return diffExports(ok.fingerprint, after, { pdfXTol: ok.pdfXTol }); };
  assert.deepEqual(viaGate('hoahong.xlsx', xBefore, xAfter), [], 'hoahong.xlsx: đổi tiêu đề đã duyệt phải qua');
  assert.deepEqual(viaGate('tonghop-ngay.xlsx', { ...stub, xlsx: { sheets: [sheetOf(['STT', 'Khối lượng (KG)'], 'TH_HHDL')] } }, { ...stub, xlsx: { sheets: [sheetOf(['STT', 'Khối lượng (tấn)'], 'TH_HHDL')] } }), [], 'tonghop-ngay.xlsx: sheet TH_HHDL đổi tiêu đề đã duyệt phải qua');
  assert(viaGate('tonghop-ngay.xlsx', { ...stub, xlsx: { sheets: [sheetOf(['STT', 'Khối lượng (KG)'], 'BK_NHAPKEO')] } }, { ...stub, xlsx: { sheets: [sheetOf(['STT', 'Khối lượng (tấn)'], 'BK_NHAPKEO')] } }).length, 'sheet khác có cột kg thật: đổi tiêu đề vẫn phải bị bắt');
  assert(viaGate('nhapkeo.xlsx', xBefore, xAfter).length, 'tệp khác đổi chữ vẫn phải bị bắt');
  assert(viaGate('hoahong.xlsx', xBefore, { ...stub, xlsx: { sheets: [sheetOf(['STT', 'Khối lượng (tấn) '])] } }).length, 'chữ sau khác kỳ vọng phải bị bắt');
  const waitSheet = (t, width, name = 'xecho') => ({ name, rows: 2, cols: 1, numericCells: 0, sum: 0, formulas: 0, merges: [], rowHeights: [], signatureCells: [], widths: [width], cells: [[5, 1, 'Thời gian chờ', '', '{}'], [6, 1, t, '', '{}']] });
  const wait = (t, width = 24, name) => ({ ...stub, xlsx: { sheets: [waitSheet(t, width, name)] } });
  assert.deepEqual(viaGate('xecho.xlsx', wait('100 giờ 24 phút 60 giây', 25), wait('100 giờ 25 phút 0 giây', 24)), [], 'xecho.xlsx: chữ ngắn lại thì độ rộng cột tính lại đúng công thức');
  assert(viaGate('xecho.xlsx', wait('100 giờ 24 phút 60 giây', 25), wait('100 giờ 25 phút 0 giây', 20)).length, 'xecho.xlsx: độ rộng sai công thức vẫn phải bị bắt');
  assert.deepEqual(viaGate('tonghop-thang.xlsx', wait('10 giờ 24 phút 60 giây', 24, 'BK_NHAPKEO_1H'), wait('10 giờ 25 phút 0 giây', 23, 'BK_NHAPKEO_1H')), [], 'tonghop-thang.xlsx: sheet Xe chờ quy đổi đã duyệt phải qua');
  assert.deepEqual(viaGate('xecho.xlsx', wait('10 giờ 24 phút 60 giây'), wait('10 giờ 25 phút 0 giây', 23)), [], 'xecho.xlsx: 60 giây quy đổi đã duyệt phải qua');
  assert(viaGate('xecho.xlsx', wait('10 giờ 24 phút 59 giây'), wait('10 giờ 25 phút 0 giây', 23)).length, 'xecho.xlsx: đổi thời gian thật vẫn phải bị bắt');
  const pdfOf = (words) => ({ ...stub, pdf: { pages: [{ size: [842, 595], words }], extents: [[10, 10]] } });
  const pBefore = pdfOf([[10, 10, 'Bảng'], [79, 91.8, 'STT'], [300, 91.8, '(KG)'], [79, 110, '1']]);
  assert.deepEqual(viaGate('hoahong.pdf', pBefore, pdfOf([[10, 10, 'Bảng'], [78.8, 91.8, 'STT'], [299, 91.8, '(tấn)'], [78.8, 110, '1']])), [], 'hoahong.pdf: đổi chữ + căn cột nhẹ đã duyệt phải qua');
  assert(viaGate('hoahong.pdf', pBefore, pdfOf([[10, 10, 'Bảng'], [78.8, 91.8, 'STT'], [299, 91.8, '(tấn)'], [78.8, 110, '2']])).length, 'hoahong.pdf: đổi số liệu vẫn phải bị bắt');
  assert(viaGate('hoahong.pdf', pBefore, pdfOf([[10, 10, 'Bảng'], [78.8, 92, 'STT'], [299, 91.8, '(tấn)'], [78.8, 110, '1']])).length, 'hoahong.pdf: lệch dọc vẫn phải bị bắt');
  assert(viaGate('hoahong.pdf', pBefore, pdfOf([[10, 10, 'Bảng'], [60, 91.8, 'STT'], [299, 91.8, '(tấn)'], [78.8, 110, '1']])).length, 'hoahong.pdf: lệch ngang quá dung sai vẫn phải bị bắt');
  const wBefore = pdfOf([[31.8, 91.8, 'TT'], [500, 120, '10'], [510, 120, 'giờ'], [520, 120, '24'], [530, 120, 'phút'], [540, 120, '60'], [550, 120, 'giây']]);
  assert.deepEqual(viaGate('xecho.pdf', wBefore, pdfOf([[31.9, 91.8, 'TT'], [500, 120, '10'], [510, 120, 'giờ'], [520, 120, '25'], [530, 120, 'phút'], [540, 120, '0'], [550, 120, 'giây']])), [], 'xecho.pdf: quy đổi 60 giây đã duyệt phải qua');
  assert(viaGate('xecho.pdf', wBefore, pdfOf([[31.9, 91.8, 'TT'], [500, 120, '10'], [510, 120, 'giờ'], [520, 120, '25'], [530, 120, 'phút'], [540, 120, '1'], [550, 120, 'giây']])).length, 'xecho.pdf: thời gian sai vẫn phải bị bắt');
  // Lỗi CI 13/12/2026 (main d2655d2): dữ liệu thử không có dòng chờ nào đổi chữ nhưng bảng Xe chờ vẫn căn lại cột 0,1 điểm.
  const wNoChange = pdfOf([[31.8, 91.8, 'TT'], [500, 120, '1'], [510, 120, 'giờ'], [520, 120, '25'], [530, 120, 'phút'], [540, 120, '0'], [550, 120, 'giây']]);
  assert.deepEqual(viaGate('xecho.pdf', wNoChange, pdfOf([[31.9, 91.8, 'TT'], [500, 120, '1'], [510, 120, 'giờ'], [520, 120, '25'], [530, 120, 'phút'], [540, 120, '0'], [550, 120, 'giây']])), [], 'xecho.pdf: không có chữ đổi, căn cột lệch ngang nhẹ vẫn phải qua');
  assert(viaGate('xecho.pdf', wNoChange, pdfOf([[31.9, 92, 'TT'], [500, 120, '1'], [510, 120, 'giờ'], [520, 120, '25'], [530, 120, 'phút'], [540, 120, '0'], [550, 120, 'giây']])).length, 'xecho.pdf: lệch dọc vẫn phải bị bắt');
  assert(viaGate('xecho.pdf', wNoChange, pdfOf([[40, 91.8, 'TT'], [500, 120, '1'], [510, 120, 'giờ'], [520, 120, '25'], [530, 120, 'phút'], [540, 120, '0'], [550, 120, 'giây']])).length, 'xecho.pdf: lệch ngang quá dung sai vẫn phải bị bắt');
  assert(viaGate('xecho.pdf', wNoChange, pdfOf([[31.9, 91.8, 'TT'], [500, 120, '1'], [510, 120, 'giờ'], [520, 120, '26'], [530, 120, 'phút'], [540, 120, '0'], [550, 120, 'giây']])).length, 'xecho.pdf: đổi số liệu vẫn phải bị bắt');
  assert(viaGate('thanhtoan.pdf', pdfOf([[79, 91.8, 'STT']]), pdfOf([[78.8, 91.8, 'STT']])).length, 'tệp PDF khác lệch ngang vẫn phải bị bắt');
  console.log('PASS: công cụ so xuất Excel/Word/PDF bắt đúng đổi số, đổi chữ, thêm trang và không báo oan.');
} finally { rmSync(root, { recursive: true, force: true }); }
