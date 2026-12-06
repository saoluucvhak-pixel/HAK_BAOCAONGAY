// TC-26 — "Excel template A/B: Mapping/default tách biệt nếu áp dụng".
// Khảo sát tính áp dụng trên MÃ THẬT của app/ rồi kiểm phần áp dụng được:
//  (1) MAPPING cột Excel: không có mapping do người dùng/công ty định nghĩa; cột nhập là hằng số đóng băng trong mã (IMPORT_HEADER_SETS, LOAN_FIELDS,
//      SOPHU_FIELDS) đọc theo TÊN cột. Kiểm: hằng bị đóng băng, không có khóa lưu trữ nào tên mapping/template/cột, kết quả nhập không phụ thuộc
//      bất kỳ dữ liệu lưu trữ nào (công ty A hay B cho cùng một file ra cùng một kết quả).
//  (2) DEFAULT: tham số kiểm lâm có mặc định trong mã (FORESTRY_DEFAULT_ROWS) và ghi đè lưu theo công ty (Local Storage của từng hồ sơ công ty).
//      Kiểm: ghi đè của công ty A không rò sang B, mặc định trong mã không bị đổi khi đọc/ghi, B vẫn nhận mặc định.
// Chạy: node tests/test-excel-template-ab.mjs
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const src = path.join(here, '..', 'src');
let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log('OK   ' + name); };

// Giả lập Local Storage: mỗi "công ty" một kho riêng (đúng mô hình thư mục userData riêng của từng hồ sơ trong Electron).
const makeStore = (initial = {}) => {
  const map = new Map(Object.entries(initial));
  return { getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => { map.set(k, String(v)); }, removeItem: (k) => { map.delete(k); }, key: (i) => [...map.keys()][i] ?? null, get length() { return map.size; }, _map: map };
};
let storeA = makeStore(), storeB = makeStore();
globalThis.localStorage = {
  getItem: (k) => globalThis.__current.getItem(k), setItem: (k, v) => globalThis.__current.setItem(k, v), removeItem: (k) => globalThis.__current.removeItem(k),
  key: (i) => globalThis.__current.key(i), get length() { return globalThis.__current.length; }
};
const useCompany = (store) => { globalThis.__current = store; };
useCompany(storeA);

const { CONFIG } = await import('../src/config/config.js');
const loan = await import('../src/services/loan-model.js');
const { FORESTRY_DEFAULT_ROWS } = await import('../src/config/forestry-defaults.js');
const { readForestrySettings } = await import('../src/components/forestry-settings.js');
const { storageService } = await import('../src/services/storage-service.js');

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) yield* walk(full); else if (/\.js$/.test(name)) yield full;
  }
}

// ---------- (1) Mapping ----------
check('Cột nhập Excel là hằng đóng băng trong mã (không có mapping do người dùng định nghĩa)', () => {
  for (const [label, value] of [['IMPORT_HEADER_SETS', loan.IMPORT_HEADER_SETS], ['LOAN_FIELDS', loan.LOAN_FIELDS], ['SOPHU_FIELDS', loan.SOPHU_FIELDS], ['IMPORT_PREFER_SHEETS', loan.IMPORT_PREFER_SHEETS]]) {
    assert(Object.isFrozen(value), label + ' phải đóng băng');
    assert.throws(() => { 'use strict'; value.push(['x']); }, TypeError, label + ' không được thêm phần tử lúc chạy');
  }
});

check('Không có khóa lưu trữ nào cho mapping/template/cột (danh sách khóa và mọi chuỗi baocaongay_* trong mã)', () => {
  const declared = Object.values(CONFIG.STORAGE_KEYS);
  const literal = new Set(declared);
  for (const file of walk(src)) for (const match of readFileSync(file, 'utf8').matchAll(/['"`](baocaongay_[a-z0-9_]+)['"`]/g)) literal.add(match[1]);
  assert(literal.size >= declared.length && declared.length > 0);
  for (const key of literal) assert.doesNotMatch(key, /map|templ|column|cot_|header/i, 'khóa lưu trữ trông như mapping/template: ' + key);
});

check('Mã nguồn không đọc/ghi mapping từ kho lưu trữ (quét storageService/localStorage gắn từ khóa mapping|template|columnMap)', () => {
  for (const file of walk(src)) {
    const text = readFileSync(file, 'utf8');
    for (const line of text.split(/\r?\n/)) {
      if (/storageService\.(get|set)|localStorage\.(get|set)Item/.test(line)) assert.doesNotMatch(line, /mapping|template|columnMap/i, path.relative(src, file) + ': ' + line.trim());
    }
  }
});

check('Cùng một file Excel cho cùng kết quả ở công ty A và B dù kho lưu trữ khác nhau (nhập không phụ thuộc dữ liệu lưu)', () => {
  const rows = [
    { 'Ngày hạch toán': '2026-09-01', 'Ngày chứng từ': '2026-09-01', 'Tổng tiền vay': 500000000 },
    { 'Ngày hạch toán': '2026-09-03', 'Ngày chứng từ': 'PC0309', 'Tổng tiền vay': 1200000000 },
    { 'Ngày hạch toán': '2026-09-05', 'Ngày chứng từ': '2026-09-05', 'Tổng tiền vay': 0 }
  ];
  const sophu = [{ 'Ngày hạch toán': '2026-09-02', 'Ngày chứng từ': '2026-09-02', 'Số chứng từ': 'CT1', 'Diễn giải': CONFIG.DIEN_GIAI_TIEN_VAY[0], Thu: 300000000 }, { 'Ngày hạch toán': '2026-09-04', 'Diễn giải': 'Khác', Thu: 7 }];
  useCompany(storeA);
  storageService.set(CONFIG.STORAGE_KEYS.forestrySettings, { regulations: [], parameters: [], mark: 'A' });
  storageService.set(CONFIG.STORAGE_KEYS.PRECISION_SETTINGS, { mark: 'A' });
  const fromA = [loan.parseImportRows(rows, 'thvay'), loan.parseImportRows(sophu, 'sophu', CONFIG.DIEN_GIAI_TIEN_VAY)];
  useCompany(storeB);
  const fromB = [loan.parseImportRows(rows, 'thvay'), loan.parseImportRows(sophu, 'sophu', CONFIG.DIEN_GIAI_TIEN_VAY)];
  assert.deepEqual(fromA, fromB);
  assert.equal(fromA[0].values.length, 2);
  assert.equal(fromA[1].values.length, 1);
});

check('Tên cột tệp mẫu tải về bằng đúng tên cột bộ đọc (mẫu không phụ thuộc công ty)', () => {
  const source = readFileSync(path.join(src, 'services', 'export', 'bank-forms.js'), 'utf8');
  const fn = source.slice(source.indexOf('export async function downloadTienVayTemplate'), source.indexOf('export async function exportKhoanVayExcel'));
  assert.match(fn, /LOAN_FIELDS\.map\(function\(f\)\{ return f\[1\]; \}\)/, 'hàng tiêu đề mẫu lấy từ LOAN_FIELDS');
  assert.doesNotMatch(fn, /storageService|localStorage|CONFIG\.STORAGE_KEYS|company|congTy/i, 'tệp mẫu không đọc dữ liệu công ty');
  const thvay = loan.IMPORT_HEADER_SETS.find((set) => set.kind === 'thvay');
  for (const key of thvay.keys) assert(loan.LOAN_FIELDS.some((field) => field[1] === key), 'cột bắt buộc của bộ đọc có trong mẫu: ' + key);
});

// ---------- (2) Default ----------
const base = { regulations: [{ code: 'QD-001', effectiveFrom: '', effectiveTo: '' }], parameters: [] };
const snapshot = JSON.stringify(FORESTRY_DEFAULT_ROWS);

check('Mặc định tham số kiểm lâm: công ty chưa ghi đè nhận đúng mặc định trong mã', () => {
  useCompany(storeB);
  storageService.set(CONFIG.STORAGE_KEYS.forestrySettings, base);
  const result = readForestrySettings('2026-12-01', '2026-12-31');
  const mau04 = result.rows.find((row) => row['Mẫu'] === 'MAU04');
  assert.equal(mau04['Tiêu hao SX'], FORESTRY_DEFAULT_ROWS[0]['Tiêu hao SX']);
  assert.equal(mau04['Tên thông thường'], FORESTRY_DEFAULT_ROWS[0]['Tên thông thường']);
});

check('Ghi đè của công ty A không rò sang B; mặc định trong mã không bị đổi', () => {
  useCompany(storeA);
  storageService.set(CONFIG.STORAGE_KEYS.forestrySettings, {
    regulations: base.regulations,
    parameters: [{ 'Mẫu': 'CHUNG', regulationCode: 'QD-001', 'Tiêu hao SX': 0.07, 'Tên thông thường': 'Gỗ riêng của A' }]
  });
  const a = readForestrySettings('2026-12-01', '2026-12-31').rows.find((row) => row['Mẫu'] === 'MAU04');
  assert.equal(a['Tiêu hao SX'], 0.07);
  assert.equal(a['Tên thông thường'], 'Gỗ riêng của A');
  a['Tên thông thường'] = 'Sửa trên bản sao';   // sửa kết quả đọc không được làm bẩn mặc định dùng chung
  useCompany(storeB);
  const b = readForestrySettings('2026-12-01', '2026-12-31').rows.find((row) => row['Mẫu'] === 'MAU04');
  assert.equal(b['Tiêu hao SX'], FORESTRY_DEFAULT_ROWS[0]['Tiêu hao SX'], 'B không thấy ghi đè của A');
  assert.equal(b['Tên thông thường'], FORESTRY_DEFAULT_ROWS[0]['Tên thông thường']);
  useCompany(storeA);
  const again = readForestrySettings('2026-12-01', '2026-12-31').rows.find((row) => row['Mẫu'] === 'MAU04');
  assert.equal(again['Tên thông thường'], 'Gỗ riêng của A', 'A quay lại vẫn còn ghi đè của mình');
  assert.equal(JSON.stringify(FORESTRY_DEFAULT_ROWS), snapshot, 'mặc định trong mã không bị đổi');
  assert(!String(storeB.getItem(CONFIG.STORAGE_KEYS.forestrySettings)).includes('Gỗ riêng của A'), 'kho của B không chứa giá trị của A');
});

console.log('PASS: TC-26 — ' + passed + ' kiểm tra: mapping cột Excel là hằng trong mã (không có mapping/template theo công ty), kết quả nhập A=B; mặc định tham số kiểm lâm tách theo công ty và không bị đổi.');
