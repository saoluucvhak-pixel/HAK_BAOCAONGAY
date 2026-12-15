// So NỘI DUNG HIỂN THỊ của Excel, Word và PDF báo cáo kiểm lâm xuất trước và sau nâng cấp (không so băm tệp vì siêu dữ liệu đổi).
//   node compare-exports.mjs <thư mục trước> <thư mục sau> [ra.json]
// Mỗi thư mục có forestry.xlsx, forestry.docx, forestry.pdf. Chạy từ gốc repo (cần app/node_modules: exceljs, jszip) và `pdftotext` (poppler).
// Kết quả chỉ gồm số liệu tổng hợp (số trang/dòng/tổng) và kết luận, KHÔNG in nội dung dữ liệu công ty.
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { approveExportBefore } from '../../app/tests/approved-report-changes.mjs';

const requireApp = createRequire(path.resolve('app/package.json'));
const ExcelJS = requireApp('exceljs');
const JSZip = requireApp('jszip');

const SIGN = /(Người lập|Người ký|Thủ trưởng|Ký, ghi rõ|Giám đốc|Kế toán|Chủ rừng|Người đại diện|Thủ kho|Người nhận|Người giao)/i;
const num = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : null);

export async function readXlsx(file) {
  const book = new ExcelJS.Workbook();
  await book.xlsx.readFile(file);
  const sheets = [];
  const zip = await JSZip.loadAsync(readFileSync(file));
  const xmls = {};
  for (const name of Object.keys(zip.files)) if (/^xl\/worksheets\/sheet\d+\.xml$/.test(name)) xmls[name] = await zip.file(name).async('string');
  book.eachSheet((sheet, index) => {
    // ExcelJS không đọc lại ngắt trang: lấy thẳng từ XML của sheet.
    const xml = xmls[`xl/worksheets/sheet${index}.xml`] || '';
    sheet.__breaks = [...xml.matchAll(/<brk id="(\d+)"/g)].map((m) => Number(m[1]));

    const cells = [];
    let total = 0, numeric = 0;
    sheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
      row.eachCell({ includeEmpty: false }, (cell, col) => {
        let value = cell.value;
        const formula = value && typeof value === 'object' && (value.formula || value.sharedFormula) ? String(value.formula || value.sharedFormula) : '';
        if (value && typeof value === 'object') value = value.richText ? value.richText.map((part) => part.text).join('') : value.result ?? value.text ?? JSON.stringify(value);
        if (value instanceof Date) value = value.toISOString();
        cells.push([rowNumber, col, value, cell.numFmt || '', cell.font?.bold ? 1 : 0, cell.alignment?.horizontal || '', formula]);
        if (num(value) !== null) { total += value; numeric++; }
      });
    });
    sheets.push({
      name: sheet.name, rows: sheet.actualRowCount, cols: sheet.actualColumnCount, numericCells: numeric, sum: Math.round(total * 1000) / 1000,
      merges: [...(sheet.model.merges || [])].sort(),
      pageSetup: JSON.stringify(sheet.pageSetup || {}), views: JSON.stringify(sheet.views || []), autoFilter: JSON.stringify(sheet.autoFilter || null),
      headerFooter: JSON.stringify(sheet.headerFooter || {}), rowBreaks: JSON.stringify(sheet.__breaks),
      rowHeights: (() => { const heights = []; sheet.eachRow({ includeEmpty: false }, (row, n) => { if (row.height) heights.push([n, row.height]); }); return heights; })(),
      signatureCells: cells.filter((cell) => typeof cell[2] === 'string' && SIGN.test(cell[2])).map((cell) => [cell[0], cell[1], cell[2]]),
      formulas: cells.filter((cell) => cell[6]).length,
      widths: (sheet.columns || []).map((column) => (column && column.width ? Math.round(column.width * 10) / 10 : 0)),
      cells,
    });
  });
  return { sheets };
}

export async function readDocx(file) {
  const zip = await JSZip.loadAsync(readFileSync(file));
  const xml = await zip.file('word/document.xml').async('string');
  const paragraphs = [...xml.matchAll(/<w:p[ >][\s\S]*?<\/w:p>/g)].map((match) => {
    const text = [...match[0].matchAll(/<w:t(?: [^>]*)?>([\s\S]*?)<\/w:t>/g)].map((part) => part[1]).join('');
    const breaks = (match[0].match(/<w:br [^>]*w:type="page"/g) || []).length + (match[0].match(/<w:pageBreakBefore/g) || []).length;
    return { text, breaks };
  });
  const sections = [...xml.matchAll(/<w:sectPr[\s\S]*?<\/w:sectPr>/g)].map((match) => match[0].replace(/\s+/g, ' '));
  return {
    paragraphs, tables: (xml.match(/<w:tbl>/g) || []).length, tableRows: (xml.match(/<w:tr[ >]/g) || []).length,
    pageBreaks: paragraphs.reduce((sum, p) => sum + p.breaks, 0), sections,
  };
}

// Chữ "In lúc hh:mm:ss" trên PDF luôn đổi theo giờ xuất: cờ --ignore-print-time che các mốc giờ này (chỉ che chữ giờ hh:mm[:ss], không che số liệu).
export const options = { ignorePrintTime: false };
const maskTime = (text) => (options.ignorePrintTime && /^\d{1,2}:\d{2}(:\d{2})?$/.test(text) ? '<GIO>' : text);

export function readPdf(file) {
  const out = execFileSync('pdftotext', ['-bbox', file, '-'], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  const pages = [...out.matchAll(/<page width="([\d.]+)" height="([\d.]+)">([\s\S]*?)<\/page>/g)].map((match) => ({
    size: [Math.round(Number(match[1])), Math.round(Number(match[2]))],
    words: [...match[3].matchAll(/<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([\s\S]*?)<\/word>/g)].map((word) =>
      [Math.round(Number(word[1]) * 10) / 10, Math.round(Number(word[2]) * 10) / 10, maskTime(word[5])]),
  }));
  const info = execFileSync('pdfinfo', [file], { encoding: 'utf8' });
  const bytes = readFileSync(file);
  const extents = pages.map((page) => page.words.length ? [Math.min(...page.words.map((w) => w[0])), Math.min(...page.words.map((w) => w[1]))] : [0, 0]);
  return { pages, bytes: bytes.length, flate: bytes.includes('/FlateDecode'), pageSizeText: (/Page size:\s*(.+)/.exec(info) || [])[1] || '', extents };
}

export function diffExports(before, after, { pdfXTol = 0 } = {}) {
  const problems = [];
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  // Excel
  if (before.xlsx.sheets.length !== after.xlsx.sheets.length) problems.push(`Excel: số sheet ${before.xlsx.sheets.length} → ${after.xlsx.sheets.length}`);
  before.xlsx.sheets.forEach((sheet, i) => {
    const other = after.xlsx.sheets[i];
    if (!other) return;
    for (const key of ['name', 'rows', 'cols', 'numericCells', 'sum', 'formulas', 'pageSetup', 'views', 'autoFilter', 'headerFooter', 'rowBreaks']) if (sheet[key] !== other[key]) problems.push(`Excel sheet ${i + 1}: ${key} ${sheet[key]} → ${other[key]}`);
    if (!same(sheet.merges, other.merges)) problems.push(`Excel sheet ${i + 1}: ô gộp khác`);
    if (!same(sheet.rowHeights, other.rowHeights)) problems.push(`Excel sheet ${i + 1}: chiều cao dòng khác`);
    if (!same(sheet.signatureCells, other.signatureCells)) problems.push(`Excel sheet ${i + 1}: khối chữ ký khác`);
    if (!same(sheet.widths, other.widths)) problems.push(`Excel sheet ${i + 1}: độ rộng cột khác`);
    if (!same(sheet.cells, other.cells)) {
      const at = sheet.cells.findIndex((cell, index) => !same(cell, other.cells[index]));
      problems.push(`Excel sheet ${i + 1}: nội dung/định dạng ô khác (ô thứ ${at + 1} trong ${sheet.cells.length}); trước=${JSON.stringify(sheet.cells[at]).slice(0, 160)} sau=${JSON.stringify(other.cells[at]).slice(0, 160)}`);
    }
  });
  // Word
  const wb = before.docx, wa = after.docx;
  for (const key of ['tables', 'tableRows', 'pageBreaks']) if (wb[key] !== wa[key]) problems.push(`Word: ${key} ${wb[key]} → ${wa[key]}`);
  if (wb.paragraphs.length !== wa.paragraphs.length) problems.push(`Word: số đoạn ${wb.paragraphs.length} → ${wa.paragraphs.length}`);
  else if (!same(wb.paragraphs, wa.paragraphs)) problems.push('Word: nội dung chữ khác');
  if (!same(wb.sections, wa.sections)) problems.push('Word: khổ giấy/lề khác');
  // PDF
  const pb = before.pdf.pages, pa = after.pdf.pages;
  if (!same(before.pdf.extents, after.pdf.extents)) problems.push('PDF: lề/vùng chữ (góc trên trái từng trang) khác');
  if (pb.length !== pa.length) problems.push(`PDF: số trang ${pb.length} → ${pa.length}`);
  pb.forEach((page, i) => {
    const other = pa[i];
    if (!other) return;
    if (!same(page.size, other.size)) problems.push(`PDF trang ${i + 1}: khổ giấy khác`);
    if (page.words.length !== other.words.length) problems.push(`PDF trang ${i + 1}: số chữ ${page.words.length} → ${other.words.length}`);
    else if (!same(page.words, other.words)) {
      // Dung sai ngang chỉ bật cho tệp có thay đổi bố cục đã duyệt (xem approveExportBefore): chữ và toạ độ dọc vẫn phải khớp tuyệt đối.
      if (pdfXTol > 0 && page.words.every((word, index) => word[1] === other.words[index][1] && word[2] === other.words[index][2] && Math.abs(word[0] - other.words[index][0]) <= pdfXTol)) return;
      const at = page.words.findIndex((word, index) => !same(word, other.words[index]));
      problems.push(`PDF trang ${i + 1}: chữ/vị trí khác (từ thứ ${at + 1}: trước=${JSON.stringify(page.words[at])} sau=${JSON.stringify(other.words[at])})`);
    }
  });
  return problems;
}

export function summarize(set) {
  const words = set.pdf.pages.flatMap((page) => page.words.map((word) => word[2]));
  return {
    excel: { sheets: set.xlsx.sheets.map((sheet) => ({ dong: sheet.rows, cot: sheet.cols, oSo: sheet.numericCells, tong: sheet.sum })) },
    word: { doan: set.docx.paragraphs.length, bang: set.docx.tables, dongBang: set.docx.tableRows, ngatTrang: set.docx.pageBreaks,
      khoiChuKy: set.docx.paragraphs.filter((p) => SIGN.test(p.text)).length },
    pdf: { trang: set.pdf.pages.length, chu: words.length, khoiChuKy: words.filter((word) => SIGN.test(word)).length },
  };
}

export async function readSet(dir) {
  for (const name of ['forestry.xlsx', 'forestry.docx', 'forestry.pdf']) if (!existsSync(path.join(dir, name))) throw new Error(`Thiếu ${name} trong ${dir}`);
  return { xlsx: await readXlsx(path.join(dir, 'forestry.xlsx')), docx: await readDocx(path.join(dir, 'forestry.docx')), pdf: readPdf(path.join(dir, 'forestry.pdf')) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const [beforeDir, afterDir, outFile] = process.argv.slice(2).filter((a) => a !== '--dirs' && a !== '--ignore-print-time');
  if (!beforeDir || !afterDir) { console.error('Dùng: compare-exports.mjs <trước> <sau> [ra.json]'); process.exit(2); }
  if (process.argv.includes('--ignore-print-time')) options.ignorePrintTime = true;
  if (process.argv.includes('--dirs')) {
    const { files, problems } = await compareDirs(beforeDir, afterDir);
    const result = { soTep: Object.keys(files).length, tep: files, vanDe: problems, ketQua: problems.length || !Object.keys(files).length ? 'FAIL' : 'PASS' };
    console.log(JSON.stringify(result, null, 2));
    if (outFile && !outFile.startsWith('--')) writeFileSync(outFile, JSON.stringify(result, null, 2), 'utf8');
    process.exit(result.ketQua === 'PASS' ? 0 : 1);
  }
  const before = await readSet(beforeDir), after = await readSet(afterDir);
  const problems = diffExports(before, after);
  const summary = summarize(before);
  const empty = !summary.excel.sheets.some((sheet) => sheet.oSo > 0) && summary.pdf.chu < 30;
  const result = { tomTat: summary, vanDe: problems, ketQua: problems.length ? 'FAIL' : 'PASS', canhBao: empty ? 'Báo cáo gần như không có số liệu: so sánh có giá trị thấp.' : '' };
  console.log(JSON.stringify(result, null, 2));
  if (outFile) writeFileSync(outFile, JSON.stringify(result, null, 2), 'utf8');
  process.exit(problems.length ? 1 : 0);
}

// ---- So cả thư mục xuất bất kỳ (mọi nút xuất): ghép theo tên tệp, so từng loại .xlsx/.docx/.pdf ----
export async function readAny(file) {
  if (/\.xlsx$/i.test(file)) return { kind: 'xlsx', xlsx: await readXlsx(file) };
  if (/\.docx$/i.test(file)) return { kind: 'docx', docx: await readDocx(file) };
  if (/\.pdf$/i.test(file)) return { kind: 'pdf', pdf: readPdf(file) };
  return null;
}
export async function compareDirs(beforeDir, afterDir) {
  const { readdirSync } = await import('node:fs');
  const list = (dir) => readdirSync(dir).filter((name) => /\.(xlsx|docx|pdf)$/i.test(name)).sort();
  const names = [...new Set([...list(beforeDir), ...list(afterDir)])];
  const problems = [], files = {};
  for (const name of names) {
    const a = path.join(beforeDir, name), b = path.join(afterDir, name);
    if (!existsSync(a) || !existsSync(b)) { problems.push(`${name}: chỉ có ở ${existsSync(a) ? 'trước' : 'sau'} nâng cấp`); continue; }
    const before = await readAny(a), after = await readAny(b);
    const stub = { xlsx: { sheets: [] }, docx: { paragraphs: [], tables: 0, tableRows: 0, pageBreaks: 0, sections: [] }, pdf: { pages: [], extents: [] } };
    const approved = approveExportBefore(name, { ...stub, ...before });
    const issues = diffExports(approved.fingerprint, { ...stub, ...after }, { pdfXTol: approved.pdfXTol }).map((item) => `${name}: ${item}`);
    problems.push(...issues);
    files[name] = { loai: before.kind, ...(before.kind === 'xlsx' ? { sheet: before.xlsx.sheets.length, congThuc: before.xlsx.sheets.reduce((n, sh) => n + sh.formulas, 0) } : {}), ...(before.kind === 'pdf' ? { trang: before.pdf.pages.length, byte: before.pdf.bytes, nen: before.pdf.flate } : {}) };
  }
  return { files, problems };
}
