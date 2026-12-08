// Bảo mật phụ thuộc (P0): unzipper (Zip Slip, GHSA-2756-j7rr-9464, ảnh hưởng ≤0.12.3) phải ở bản vá; đường đọc/ghi Excel của exceljs vẫn hoạt động với bản vá.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ExcelJS from 'exceljs';

const require = createRequire(import.meta.url);
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const atLeast = (version, minimum) => { const a = version.split('.').map(Number), b = minimum.split('.').map(Number); for (let i = 0; i < 3; i++) if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0); return true; };

const lock = JSON.parse(readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
const locked = Object.entries(lock.packages).filter(([name]) => /(^|\/)node_modules\/unzipper$/.test(name));
assert(locked.length > 0, 'unzipper có trong lockfile (qua exceljs)');
for (const [name, entry] of locked) assert(atLeast(entry.version, '0.12.4'), name + ' ' + entry.version + ' phải ≥ 0.12.4 (bản vá Zip Slip)');
const installed = require('unzipper/package.json').version;
assert(atLeast(installed, '0.12.4'), 'unzipper cài đặt ' + installed + ' phải ≥ 0.12.4');

// Đường dùng thật của sản phẩm: ghi sổ, đọc lại từ bộ đệm, từ tệp và bằng bộ đọc luồng (đường giải nén của unzipper).
const dir = mkdtempSync(path.join(tmpdir(), 'hak-depsec-'));
try {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Báo cáo');
  sheet.addRow(['Tên', 'Số tiền']); sheet.addRow(['Công ty ABC', 1234567.5]); sheet.getCell('B2').numFmt = '#,##0.00';
  const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
  const fromBuffer = new ExcelJS.Workbook(); await fromBuffer.xlsx.load(buffer);
  assert.equal(fromBuffer.getWorksheet('Báo cáo').getCell('A2').value, 'Công ty ABC');
  assert.equal(fromBuffer.getWorksheet('Báo cáo').getCell('B2').value, 1234567.5);
  const file = path.join(dir, 'a.xlsx'); writeFileSync(file, buffer);
  const fromFile = new ExcelJS.Workbook(); await fromFile.xlsx.readFile(file);
  assert.equal(fromFile.worksheets.length, 1);
  let rows = 0;
  for await (const worksheet of new ExcelJS.stream.xlsx.WorkbookReader(file, {})) for await (const row of worksheet) { assert(row); rows++; }
  assert.equal(rows, 2, 'bộ đọc luồng thấy đủ 2 dòng');
  // Tệp không phải zip phải bị từ chối, không treo.
  const bad = path.join(dir, 'bad.xlsx'); writeFileSync(bad, 'khong phai zip');
  await assert.rejects(() => new ExcelJS.Workbook().xlsx.readFile(bad));
} finally { rmSync(dir, { recursive: true, force: true }); }
console.log('PASS: phụ thuộc — unzipper ' + installed + ' (đã vá Zip Slip), exceljs ghi/đọc bộ đệm/tệp/luồng và từ chối tệp hỏng.');
