// Danh mục nút xuất (export-catalog.mjs) phải khớp mã thật (app/index.html) và tài liệu docs/BAO_CAO_DANH_MUC_NUT_XUAT.md.
// Tĩnh, không cần Electron/Chromium: nếu ai thêm/bớt một bảng báo cáo hay nút xuất mà không cập nhật danh mục và tài liệu thì test này lỗi.
// (Việc BẤM từng nút và bắt tệp do `production-upgrade-data.mjs xexp` làm trong rehearsal Windows; ở đây chỉ kiểm danh mục.)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GROUPS, GROUP_NAMES, NOT_COVERED, TABLE_KEYS } from './export-catalog.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const html = fs.readFileSync(path.join(root, 'app', 'index.html'), 'utf8');
const doc = fs.readFileSync(path.join(root, 'docs', 'BAO_CAO_DANH_MUC_NUT_XUAT.md'), 'utf8');

const entries = GROUP_NAMES.flatMap((name) => GROUPS[name].map((entry) => ({ ...entry, group: name })));
const counts = Object.fromEntries(GROUP_NAMES.map((name) => [name, GROUPS[name].length]));
assert.deepEqual(counts, { bang: 28, tonghop: 3, nganhang: 3, wo: 2, tndn: 5 }, 'số tệp theo nhóm: ' + JSON.stringify(counts));
assert.equal(entries.length, 41, 'danh mục có đúng 41 tệp');
assert.equal(new Set(entries.map((entry) => entry.id)).size, 41, 'mã tệp ra không trùng');
assert(entries.some((entry) => entry.id === 'thtt.xlsx') && entries.some((entry) => entry.id === 'thtt.pdf'), 'có thtt.xlsx và thtt.pdf');
assert.equal(TABLE_KEYS.length, 14);

// 1) Mọi bảng báo cáo trong giao diện ([data-tools]) đều có trong danh mục: 14 bảng đủ Excel + PDF; tndn/pnk chỉ Excel của bảng
//    (nút In/PDF chung của hai bảng này mở hộp thoại mẫu chính thức nên được tính ở #btnTNDNModal/#btnPNKModal).
const panels = [...html.matchAll(/data-tools="([a-z]+)"/g)].map((match) => match[1]);
assert.deepEqual([...new Set(panels)].sort(), [...TABLE_KEYS, 'tndn', 'pnk'].sort(), 'bảng trong giao diện = TABLE_KEYS + tndn + pnk: ' + panels.join(','));
const reportTable = fs.readFileSync(path.join(root, 'app', 'src', 'components', 'report-table.js'), 'utf8');
assert(/isOfficialForm = \(key === 'tndn' \|\| key === 'pnk'\)/.test(reportTable), 'nút PDF chung của tndn/pnk mở hộp thoại mẫu chính thức');
for (const key of TABLE_KEYS) {
  assert(entries.some((entry) => entry.id === key + '.xlsx' && entry.steps[0] === `[data-tools="${key}"] [data-act="excel"]`), key + '.xlsx');
  assert(entries.some((entry) => entry.id === key + '.pdf' && entry.steps[0] === `[data-tools="${key}"] [data-act="pdf"]`), key + '.pdf');
}
for (const key of ['tndn', 'pnk']) assert(entries.some((entry) => entry.id === key + '-bang.xlsx'), key + '-bang.xlsx');

// 2) Mọi bộ chọn trong danh mục trỏ tới phần tử có thật trong app/index.html.
for (const entry of entries) {
  for (const step of entry.steps) {
    const id = /^#([A-Za-z0-9_]+)$/.exec(step);
    if (id) assert(html.includes('id="' + id[1] + '"'), entry.id + ': không có phần tử ' + step);
    const tools = /^\[data-tools="([a-z]+)"\]/.exec(step);
    if (tools) assert(html.includes('data-tools="' + tools[1] + '"'), entry.id + ': không có bảng ' + tools[1]);
  }
}

// 3) Mọi nút trong giao diện trông như nút xuất đều thuộc danh mục hoặc danh sách loại trừ có chủ đích (không có nút xuất "mồ côi").
const catalogIds = new Set(entries.flatMap((entry) => entry.steps.map((step) => /^#([A-Za-z0-9_]+)$/.exec(step)?.[1]).filter(Boolean)));
const notCoveredText = NOT_COVERED.join(' ');
const NOT_EXPORT = new Set(['btnTauModal', 'btnLoanAdd', 'btnChooseBackupFolder', 'btnImportBackupKey', 'btnClearBackupLog', 'btnLoanCancel', 'btnLoanSave', 'btnWOCancel', 'btnTauCancel', 'btnTauUnassign', 'btnTauAssignConfirm', 'btnBankCancel', 'btnLoanDeleteSel', 'btnLoanClearFilter', 'btnLoanImportCancel', 'btnLoanImportReplace', 'btnLoanImportAppend']);
const buttons = [...html.matchAll(/<button\b[^>]*\bid="([A-Za-z0-9_]+)"/g)].map((match) => match[1]);
const exportLike = buttons.filter((id) => /pdf|excel|export|word|template|backup|^btn(WO|TNDN|PNK)Modal$/i.test(id) && !NOT_EXPORT.has(id));
const orphans = exportLike.filter((id) => !catalogIds.has(id) && !notCoveredText.includes('#' + id));
assert.deepEqual(orphans, [], 'nút xuất chưa có trong danh mục/danh sách loại trừ: ' + orphans.join(', '));

// 4) Tài liệu liệt kê đủ từng tệp của danh mục và nêu đúng tổng.
for (const entry of entries) assert(doc.includes('`' + entry.id + '`'), 'tài liệu thiếu mục ' + entry.id);
assert(/41 tệp/.test(doc), 'tài liệu nêu tổng 41 tệp');
const tableText = doc.split('## Danh mục 41 tệp')[1].split('## Các nút xuất ngoài danh mục')[0];
for (const id of ['thtt.xlsx', 'thtt.pdf', 'khoanvay.xlsx', 'tndn-bang.xlsx', 'pnk-bang.xlsx']) {
  const line = tableText.split('\n').find((row) => row.includes('`' + id + '`'));
  assert(line && !line.includes('[CHƯA]'), id + ': không còn nhãn [CHƯA] (đã bắt được ở lượt rehearsal)');
}

console.log('PASS: danh mục nút xuất — 41 tệp (bang 28, tonghop 3, nganhang 3, wo 2, tndn 5), khớp 14 bảng + tndn/pnk trong giao diện, mọi bộ chọn có thật, không có nút xuất mồ côi, tài liệu liệt kê đủ.');
