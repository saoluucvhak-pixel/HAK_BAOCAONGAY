// So NỘI DUNG HIỂN THỊ của Excel, Word và PDF báo cáo kiểm lâm xuất trước và sau nâng cấp (không so băm tệp vì siêu dữ liệu đổi).
//   node compare-exports.mjs <thư mục trước> <thư mục sau> [ra.json]
// Mỗi thư mục có forestry.xlsx, forestry.docx, forestry.pdf. Chạy từ gốc repo (cần app/node_modules: exceljs, jszip) và `pdftotext` (poppler).
// Kết quả chỉ gồm số liệu tổng hợp (số trang/dòng/tổng) và kết luận, KHÔNG in nội dung dữ liệu công ty.
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const requireApp = createRequire(path.resolve('app/package.json'));
const ExcelJS = requireApp('exceljs');
const JSZip = requireApp('jszip');

const num = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : null);

export async function readXlsx(file) {
  const book = new ExcelJS.Workbook();
  await book.xlsx.readFile(file);
  const sheets = [];
  book.eachSheet((sheet) => {
    const cells = [];
    let total = 0, numeric = 0;
    sheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
      row.eachCell({ includeEmpty: false }, (cell, col) => {
        let value = cell.value;
        if (value && typeof value === 'object') value = value.richText ? value.richText.map((part) => part.text).join('') : value.result ?? value.text ?? JSON.stringify(value);
        if (value instanceof Date) value = value.toISOString();
        cells.push([rowNumber, col, value, cell.numFmt || '', cell.font?.bold ? 1 : 0, cell.alignment?.horizontal || '']);
        if (num(value) !== null) { total += value; numeric++; }
      });
    });
    sheets.push({
      name: sheet.name, rows: sheet.actualRowCount, cols: sheet.actualColumnCount, numericCells: numeric, sum: Math.round(total * 1000) / 1000,
      merges: [...(sheet.model.merges || [])].sort(),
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

export function readPdf(file) {
  const out = execFileSync('pdftotext', ['-bbox', file, '-'], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  const pages = [...out.matchAll(/<page width="([\d.]+)" height="([\d.]+)">([\s\S]*?)<\/page>/g)].map((match) => ({
    size: [Math.round(Number(match[1])), Math.round(Number(match[2]))],
    words: [...match[3].matchAll(/<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([\s\S]*?)<\/word>/g)].map((word) =>
      [Math.round(Number(word[1]) * 10) / 10, Math.round(Number(word[2]) * 10) / 10, word[5]]),
  }));
  return { pages };
}

const SIGN = /(Người lập|Người ký|Thủ trưởng|Ký, ghi rõ|Giám đốc|Kế toán|Chủ rừng|Người đại diện)/i;

export function diffExports(before, after) {
  const problems = [];
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  // Excel
  if (before.xlsx.sheets.length !== after.xlsx.sheets.length) problems.push(`Excel: số sheet ${before.xlsx.sheets.length} → ${after.xlsx.sheets.length}`);
  before.xlsx.sheets.forEach((sheet, i) => {
    const other = after.xlsx.sheets[i];
    if (!other) return;
    for (const key of ['name', 'rows', 'cols', 'numericCells', 'sum']) if (sheet[key] !== other[key]) problems.push(`Excel sheet ${i + 1}: ${key} ${sheet[key]} → ${other[key]}`);
    if (!same(sheet.merges, other.merges)) problems.push(`Excel sheet ${i + 1}: ô gộp khác`);
    if (!same(sheet.widths, other.widths)) problems.push(`Excel sheet ${i + 1}: độ rộng cột khác`);
    if (!same(sheet.cells, other.cells)) {
      const at = sheet.cells.findIndex((cell, index) => !same(cell, other.cells[index]));
      problems.push(`Excel sheet ${i + 1}: nội dung/định dạng ô khác (ô thứ ${at + 1} trong ${sheet.cells.length})`);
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
  if (pb.length !== pa.length) problems.push(`PDF: số trang ${pb.length} → ${pa.length}`);
  pb.forEach((page, i) => {
    const other = pa[i];
    if (!other) return;
    if (!same(page.size, other.size)) problems.push(`PDF trang ${i + 1}: khổ giấy khác`);
    if (page.words.length !== other.words.length) problems.push(`PDF trang ${i + 1}: số chữ ${page.words.length} → ${other.words.length}`);
    else if (!same(page.words, other.words)) problems.push(`PDF trang ${i + 1}: chữ/vị trí khác`);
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
  const [beforeDir, afterDir, outFile] = process.argv.slice(2);
  if (!beforeDir || !afterDir) { console.error('Dùng: compare-exports.mjs <trước> <sau> [ra.json]'); process.exit(2); }
  const before = await readSet(beforeDir), after = await readSet(afterDir);
  const problems = diffExports(before, after);
  const summary = summarize(before);
  const empty = !summary.excel.sheets.some((sheet) => sheet.oSo > 0) && summary.pdf.chu < 30;
  const result = { tomTat: summary, vanDe: problems, ketQua: problems.length ? 'FAIL' : 'PASS', canhBao: empty ? 'Báo cáo gần như không có số liệu: so sánh có giá trị thấp.' : '' };
  console.log(JSON.stringify(result, null, 2));
  if (outFile) writeFileSync(outFile, JSON.stringify(result, null, 2), 'utf8');
  process.exit(problems.length ? 1 : 0);
}
