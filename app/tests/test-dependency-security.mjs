// Bảo mật phụ thuộc (P0): unzipper (Zip Slip, GHSA-2756-j7rr-9464, ảnh hưởng ≤0.12.3) phải ở bản vá; đường đọc/ghi Excel của exceljs vẫn hoạt động với bản vá.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ExcelJS from 'exceljs';

const require = createRequire(import.meta.url);
const unzipper = require('unzipper');
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const atLeast = (version, minimum) => { const a = version.split('.').map(Number), b = minimum.split('.').map(Number); for (let i = 0; i < 3; i++) if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0); return true; };

const lock = JSON.parse(readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
const locked = Object.entries(lock.packages).filter(([name]) => /(^|\/)node_modules\/unzipper$/.test(name));
assert(locked.length > 0, 'unzipper có trong lockfile (qua exceljs)');
for (const [name, entry] of locked) assert(atLeast(entry.version, '0.12.4'), name + ' ' + entry.version + ' phải ≥ 0.12.4 (bản vá Zip Slip)');
const installed = require('unzipper/package.json').version;
assert(atLeast(installed, '0.12.4'), 'unzipper cài đặt ' + installed + ' phải ≥ 0.12.4');
// glob (GHSA-c6wh-w8c3-cv3g, ảnh hưởng ≤14.0.5) chỉ đi vào qua archiver-utils của exceljs: mọi bản trong lockfile và bản cài phải ≥ 14.0.6; uuid ≥ 11.1.1.
for (const [name, entry] of Object.entries(lock.packages).filter(([key]) => /(^|\/)node_modules\/glob$/.test(key))) assert(atLeast(entry.version, '14.0.6'), name + ' ' + entry.version + ' phải ≥ 14.0.6');
const globVersion = require('glob/package.json').version;
assert(atLeast(globVersion, '14.0.6'), 'glob cài đặt ' + globVersion + ' phải ≥ 14.0.6');
assert.equal(typeof require('glob').sync, 'function', 'glob.sync còn tồn tại (archiver-utils gọi API này)');
assert.equal(typeof require('archiver-utils').file.normalizeFilesArray, 'function', 'archiver-utils nạp được với glob mới');

// Đường dùng thật của sản phẩm: ghi sổ, đọc lại từ bộ đệm và từ tệp; kiểm tra trực tiếp archive XLSX bằng unzipper.
const dir = mkdtempSync(path.join(tmpdir(), 'hak-depsec-'));
try {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Báo cáo');
  sheet.addRow(['Tên', 'Số tiền']); sheet.addRow(['Công ty ABC', 1234567.5]); sheet.getCell('B2').numFmt = '#,##0.00';
  // Nhiều sheet, ngày, số, công thức, Unicode, ô gộp, định dạng: đúng các dạng dữ liệu báo cáo dùng.
  const second = workbook.addWorksheet('Tổng hợp — Đắk Lắk');
  const when = new Date(Date.UTC(2026, 11, 8, 0, 0, 0));
  second.addRow(['Ngày', 'SL', 'Đơn giá', 'Thành tiền', 'Ghi chú']);
  second.addRow([when, 12.345, 1000.5, { formula: 'B2*C2', result: 12351.7 }, 'Trần Thị Bích — 日本語 — 😀']);
  second.getCell('A2').numFmt = 'dd/mm/yyyy'; second.mergeCells('A4:C4'); second.getCell('A4').value = 'Ô gộp';
  const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
  const check = new ExcelJS.Workbook(); await check.xlsx.load(buffer);
  const sheet2 = check.getWorksheet('Tổng hợp — Đắk Lắk');
  assert.equal(check.worksheets.length, 2);
  assert.equal(sheet2.getCell('A2').value.toISOString(), when.toISOString(), 'ngày giữ nguyên');
  assert.equal(sheet2.getCell('B2').value, 12.345); assert.equal(sheet2.getCell('C2').value, 1000.5);
  assert.equal(sheet2.getCell('D2').value.formula, 'B2*C2', 'công thức giữ nguyên');
  assert.equal(sheet2.getCell('E2').value, 'Trần Thị Bích — 日本語 — 😀', 'Unicode giữ nguyên');
  assert.equal(sheet2.getCell('A4').value, 'Ô gộp');
  const fromBuffer = new ExcelJS.Workbook(); await fromBuffer.xlsx.load(buffer);
  assert.equal(fromBuffer.getWorksheet('Báo cáo').getCell('A2').value, 'Công ty ABC');
  assert.equal(fromBuffer.getWorksheet('Báo cáo').getCell('B2').value, 1234567.5);
  const file = path.join(dir, 'a.xlsx'); writeFileSync(file, buffer);
  const fromFile = new ExcelJS.Workbook(); await fromFile.xlsx.readFile(file);
  assert.equal(fromFile.worksheets.length, 2);
  const archive = await unzipper.Open.file(file);
  const archiveFiles = new Set(archive.files.map(entry => entry.path));
  assert(archiveFiles.has('xl/workbook.xml'), 'archive có xl/workbook.xml');
  assert(archiveFiles.has('xl/worksheets/sheet1.xml'), 'archive có xl/worksheets/sheet1.xml');
  assert(archiveFiles.has('xl/worksheets/sheet2.xml'), 'archive có xl/worksheets/sheet2.xml');
  // Tệp không phải zip phải bị từ chối, không treo.
  const bad = path.join(dir, 'bad.xlsx'); writeFileSync(bad, 'khong phai zip');
  await assert.rejects(() => new ExcelJS.Workbook().xlsx.readFile(bad));
} finally { rmSync(dir, { recursive: true, force: true }); }
console.log('PASS: phụ thuộc — unzipper ' + installed + ' (đã vá Zip Slip), glob ' + globVersion + ', exceljs ghi/đọc bộ đệm/tệp, unzipper kiểm tra archive và từ chối tệp hỏng.');
