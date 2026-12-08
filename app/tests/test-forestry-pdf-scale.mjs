// PDF kiểm lâm theo quy mô tháng/quý/năm (xấp xỉ bằng số dòng Mẫu 04: 300 / 1.500 / 6.000), đo kích thước, thời gian, bộ nhớ;
// tái hiện lỗi cũ (jsPDF không nén) và chứng minh bản sửa compress:true cho CÙNG chữ/tọa độ nhưng nhỏ hơn nhiều.
// Giới hạn: không tạo PDF thật sát 50 MB (cần ~250.000 dòng, hàng chục GB RAM); sát/vượt 50 MB được kiểm ở mức lưu tệp trong desktop-app/tests/test-forestry-export-failures.js.
// Bằng chứng: kiểm thử mã nguồn (node). Chạy: node --expose-gc tests/test-forestry-pdf-scale.mjs   (cần pdftotext)
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { jsPDF } from 'jspdf';
import { applyPlugin } from 'jspdf-autotable';
import { setDisplayFormat } from '../src/utils/display-format.js';
import { forestryPrintPages } from '../src/services/export/forestry-layout.js';
import { forestryPdf } from '../src/services/export/forestry-pdf.js';

applyPlugin(jsPDF);
setDisplayFormat({ date: 'dd/mm/yyyy', number: 'vi-VN' });
const options = { from: '2026-01-01', to: '2026-12-31', company: 'CÔNG TY TEST', commodityCode: '4401220090', bookNumber: '01' };
const row04 = Array(18).fill('');
Object.assign(row04, { 0: 10, 1: '2026-11-05', 2: 'Dăm gỗ keo', 3: 'Acacia', 5: 'tấn', 6: 28.4, 9: '2026-11-06', 11: 12.5 });
const pagesFor = (n) => forestryPrintPages([{ name: 'RP_MAU04', rows: Array.from({ length: n }, (_, i) => { const r = [...row04]; r[0] = i + 1; return r; }) }], options);
// Bản "lỗi cũ": ép compress:false như trước commit 28106ed.
class UncompressedPdf extends jsPDF { constructor(o = {}) { super({ ...o, compress: false }); } }
const text = (file) => execFileSync('pdftotext', ['-bbox', file, '-'], { encoding: 'utf8', maxBuffer: 512 * 1024 * 1024 }).split('<doc>')[1];  // bỏ phần đầu có CreationDate

const dir = mkdtempSync(path.join(tmpdir(), 'hak-pdf-scale-'));
try {
  const report = [];
  for (const [label, rows] of [['tháng', 300], ['quý', 1500], ['năm', 6000]]) {
    const pages = pagesFor(rows);
    globalThis.gc?.(); const before = process.memoryUsage().heapUsed; const started = Date.now();
    const bytes = new Uint8Array(forestryPdf({ jsPDF }, pages));
    const elapsed = Date.now() - started; const heapMb = Math.max(0, (process.memoryUsage().heapUsed - before) / 1048576);
    assert.equal(new TextDecoder().decode(bytes.slice(0, 5)), '%PDF-');
    assert(new TextDecoder('latin1').decode(bytes).includes('/FlateDecode'), label + ': phải nén');
    const old = new Uint8Array(forestryPdf({ jsPDF: UncompressedPdf }, pages));
    assert(!new TextDecoder('latin1').decode(old).includes('/FlateDecode'), 'bản cũ tái hiện: không nén');
    assert(old.length > bytes.length * 3, `${label}: không nén (${old.length} B) phải lớn hơn nén (${bytes.length} B) trên 3 lần`);
    const a = path.join(dir, label + '-nen.pdf'), b = path.join(dir, label + '-cu.pdf');
    writeFileSync(a, bytes); writeFileSync(b, old);
    const pageCount = +/Pages:\s+(\d+)/.exec(execFileSync('pdfinfo', [a], { encoding: 'utf8' }))[1];
    assert(text(a) === text(b), label + ': nén không được đổi chữ/số/tọa độ');
    assert(bytes.length < 50 * 1024 * 1024 / 4, label + ': dưới 1/4 giới hạn 50 MB');
    report.push(`${label}=${rows} dòng, ${pageCount} trang, nén ${bytes.length} B (cũ ${old.length} B, x${(old.length / bytes.length).toFixed(1)}), ${elapsed} ms, heap +${heapMb.toFixed(0)} MB`);
  }
  console.log('PASS: PDF kiểm lâm theo quy mô — ' + report.join(' | '));
} finally { rmSync(dir, { recursive: true, force: true }); }
