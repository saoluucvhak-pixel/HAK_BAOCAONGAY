// Xuất PDF báo cáo kiểm lâm: mẫu 04, 14, 29 (và báo cáo không có dòng dữ liệu) tạo ra PDF hợp lệ.
// Chạy: npm run test:forestry-pdf
import assert from 'node:assert/strict';
import { jsPDF } from 'jspdf';
import { applyPlugin } from 'jspdf-autotable';
import { setDisplayFormat } from '../src/utils/display-format.js';
import { forestryPrintPages } from '../src/services/export/forestry-layout.js';
import { forestryPdf } from '../src/services/export/forestry-pdf.js';

applyPlugin(jsPDF);
setDisplayFormat({ date: 'dd/mm/yyyy', number: 'vi-VN' });
const options = { from: '2026-11-01', to: '2026-11-30', company: 'CÔNG TY TEST', commodityCode: '4401220090', bookNumber: '01' };

const row04 = Array(18).fill('');
Object.assign(row04, { 0: 10, 1: '2026-11-05', 2: 'Dăm gỗ keo', 3: 'Acacia', 5: 'tấn', 6: 28.4, 9: '2026-11-06', 11: 12.5 });
const row14 = Array(12).fill('');
Object.assign(row14, { 2: 'Dăm gỗ', 3: 'Keo', 4: 'Acacia', 5: 'tấn', 8: 'tấn', 6: 100.5, 7: 20000, 9: 80.25, 10: 16000, 11: '4401220090' });
const row29 = [0, 'Dăm gỗ', 'Keo', 'Acacia', 'tấn', 28.4, 31.6, 26.8, 5, '11'];

const reports = [
  { name: 'RP_MAU04', rows: [row04] },
  { name: 'RP_MAU14', rows: [row14] },
  { name: 'RP_MAU29_M', rows: [row29] },
  { name: 'RP_MAU04', rows: [] },
];
const pages = forestryPrintPages(reports, options);
assert(pages.length >= 4, 'đủ trang mẫu 04, 14, 29 và trang rỗng: ' + pages.length);

const bytes = new Uint8Array(forestryPdf({ jsPDF }, pages));
assert.equal(new TextDecoder().decode(bytes.slice(0, 5)), '%PDF-', 'bắt đầu bằng %PDF-');
const pageCount = (new TextDecoder('latin1').decode(bytes).match(/\/Type\s*\/Page[^s]/g) || []).length;
assert(pageCount >= pages.length, 'số trang PDF ≥ số biểu mẫu: ' + pageCount + ' vs ' + pages.length);

const only04 = new Uint8Array(forestryPdf({ jsPDF }, forestryPrintPages([{ name: 'RP_MAU04', rows: [] }], options)));
assert.equal(new TextDecoder().decode(only04.slice(0, 5)), '%PDF-', 'báo cáo không có dòng dữ liệu vẫn tạo được PDF');
const empty = new Uint8Array(forestryPdf({ jsPDF }, []));
assert.equal(new TextDecoder().decode(empty.slice(0, 5)), '%PDF-', 'không có trang nào vẫn tạo được PDF hợp lệ');
// Hồi quy PDF 50 MB: PDF phải được nén, và báo cáo cỡ cả năm (nhiều nghìn dòng Mẫu 04) phải còn xa giới hạn 50 MB của desktop.
assert(new TextDecoder('latin1').decode(bytes).includes('/FlateDecode'), 'PDF kiểm lâm phải nén luồng nội dung (FlateDecode)');
const manyRows = Array.from({ length: 6000 }, (_, i) => { const r = [...row04]; r[0] = i + 1; return r; });
const bigPages = forestryPrintPages([{ name: 'RP_MAU04', rows: manyRows }], options);
const bigBytes = new Uint8Array(forestryPdf({ jsPDF }, bigPages));
const bigPageCount = (new TextDecoder('latin1').decode(bigBytes).match(/\/Type\s*\/Page[^s]/g) || []).length;
assert(bigPageCount >= 100, 'báo cáo thử đủ lớn (nhiều trang): ' + bigPageCount);
assert(bigBytes.length / bigPageCount < 30 * 1024, 'mỗi trang PDF phải nhỏ hơn 30 KB sau khi nén: ' + Math.round(bigBytes.length / bigPageCount) + ' B');
assert(bigBytes.length < 25 * 1024 * 1024, 'PDF cỡ cả năm phải dưới nửa giới hạn 50 MB: ' + bigBytes.length);
console.log('PASS: PDF kiểm lâm — mẫu 04, 14, 29, trang rỗng, ' + pageCount + ' trang.');
