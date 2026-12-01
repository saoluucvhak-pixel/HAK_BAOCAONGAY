// Thư mục lưu báo cáo kiểm lâm ở app desktop: chọn, nhớ, lưu file; từ chối dữ liệu bất thường.
// Chạy: node desktop-app/tests/test-forestry-export-folder.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createForestryExport } = require('../forestry-export.js');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hak-forestry-export-'));
const userData = path.join(tmp, 'userData');
const chosen = path.join(tmp, 'Bao cao');
fs.mkdirSync(userData);
fs.mkdirSync(chosen);

let picks = [];
let lastOptions;
const dialog = { showOpenDialog: async (_window, options) => { lastOptions = options; return picks.shift(); } };
const make = () => createForestryExport({ dialog, getWindow: () => null, userDataDir: userData });
(async () => {
  let api = make();
  assert.equal(api.folder(), '', 'chưa chọn thì thư mục rỗng');
  assert.deepEqual(await api.save({ from: '2026-11-01', to: '2026-11-30', format: 'xlsx', bytes: new Uint8Array([1]) }),
    { ok: false, code: 'no-folder', error: 'Chưa chọn thư mục lưu.' }, 'chưa chọn thư mục thì không ghi, kèm mã no-folder để giao diện chọn lại');

  picks.push({ canceled: true, filePaths: [] });
  assert.deepEqual(await api.choose(), { ok: true, canceled: true }, 'hủy hộp thoại không phải lỗi');
  assert.equal(api.folder(), '', 'hủy thì không nhớ gì');

  picks.push({ canceled: false, filePaths: [chosen] });
  assert.deepEqual(await api.choose(), { ok: true, folder: chosen });
  assert(lastOptions.properties.includes('openDirectory'), 'hộp thoại chọn thư mục');
  assert.equal(make().folder(), chosen, 'thư mục được nhớ cho lần mở app sau');

  const bytes = new Uint8Array([80, 75, 3, 4]);
  const saved = await api.save({ from: '2026-11-01', to: '2026-11-30', format: 'xlsx', bytes });
  const target = path.join(chosen, 'BaoCaoKiemLam_2026-11-01_2026-11-30.xlsx');
  assert.deepEqual(saved, { ok: true, destination: target });
  assert.deepEqual([...fs.readFileSync(target)], [80, 75, 3, 4], 'nội dung file được ghi nguyên vẹn');
  const second = await api.save({ from: '2026-11-01', to: '2026-11-30', format: 'xlsx', bytes: new Uint8Array([9, 9]) });
  assert.deepEqual(second, { ok: true, destination: path.join(chosen, 'BaoCaoKiemLam_2026-11-01_2026-11-30 (2).xlsx') }, 'cùng khoảng ngày: thêm số, không ghi đè');
  assert.deepEqual([...fs.readFileSync(target)], [80, 75, 3, 4], 'file đầu giữ nguyên');
  assert.deepEqual([...fs.readFileSync(second.destination)], [9, 9]);
  const third = await api.save({ from: '2026-11-01', to: '2026-11-30', format: 'xlsx', bytes: new Uint8Array([7]) });
  assert.equal(path.basename(third.destination), 'BaoCaoKiemLam_2026-11-01_2026-11-30 (3).xlsx');
  for (const format of ['docx', 'pdf']) {
    assert.equal((await api.save({ from: '2026-11-01', to: '2026-11-30', format, bytes })).ok, true, 'cho phép ' + format);
  }

  const bad = [
    [{ from: '../2026-11-01', to: '2026-11-30', format: 'xlsx', bytes }, 'from có ../'],
    [{ from: '2026-11-01', to: '2026-11-30\\x', format: 'xlsx', bytes }, 'to có ký tự lạ'],
    [{ from: '2026-13-01', to: '2026-11-30', format: 'xlsx', bytes }, 'tháng 13 không có thật'],
    [{ from: '2026-11-01', to: '2026-11-30', format: 'exe', bytes }, 'định dạng exe'],
    [{ from: '2026-11-01', to: '2026-11-30', bytes }, 'thiếu format'],
    [{ from: '2026-11-01', to: '2026-11-30', format: 'xlsx', bytes: 'chuỗi' }, 'bytes không phải Uint8Array'],
    [{ from: '2026-11-01', to: '2026-11-30', format: 'xlsx', bytes: new Uint8Array(0) }, 'file rỗng'],
    [{ from: '2026-11-01', to: '2026-11-30', format: 'xlsx', bytes: new Uint8Array(50 * 1024 * 1024 + 1) }, 'quá 50 MB'],
    [null, 'không có dữ liệu'],
  ];
  const before = fs.readdirSync(chosen).sort();
  for (const [payload, label] of bad) {
    const result = await api.save(payload);
    assert.equal(result.ok, false, 'phải từ chối: ' + label);
    assert.equal(typeof result.error, 'string', 'có lời báo lỗi: ' + label);
  }
  assert.deepEqual(fs.readdirSync(chosen).sort(), before, 'không file nào được tạo từ dữ liệu xấu');
  assert.deepEqual(fs.readdirSync(tmp).sort(), ['Bao cao', 'userData'], 'không ghi ra ngoài thư mục đã chọn');

  fs.rmSync(chosen, { recursive: true });
  assert.equal(make().folder(), '', 'thư mục đã nhớ bị xóa → coi như chưa chọn');
  assert.equal((await make().save({ from: '2026-11-01', to: '2026-11-30', format: 'pdf', bytes })).ok, false);

  const preload = fs.readFileSync(path.join(__dirname, '..', 'preload.js'), 'utf8');
  // Thư mục xuất không chồng lấn dữ liệu công ty nào: kiểm khi chọn (bị từ chối thì không nhớ) và kiểm LẠI trước khi ghi.
  {
    const guardedState = path.join(tmp, 'userData-guarded'); fs.mkdirSync(guardedState);
    const okFolder = path.join(tmp, 'Xuat hop le'); fs.mkdirSync(okFolder);
    const badFolder = path.join(tmp, 'Trong du lieu cong ty khac'); fs.mkdirSync(badFolder);
    let verdict = (dir) => { if (dir === badFolder) { const e = new Error('x'); e.code = 'DATA_DIR_CONFLICT'; e.safeMessage = 'Thư mục này chồng lấn dữ liệu của công ty khác.'; throw e; } return dir; };
    const seen = [];
    const queue = [badFolder];
    const guarded = createForestryExport({ dialog: { showOpenDialog: async () => ({ canceled: false, filePaths: [queue.shift()] }) }, getWindow: () => null,
      userDataDir: guardedState, validateFolder: (dir) => { seen.push(dir); return verdict(dir); } });
    const refused = await guarded.choose();
    assert.equal(refused.ok, false); assert.equal(refused.code, 'DATA_DIR_CONFLICT'); assert.match(refused.error, /chồng lấn/);
    assert.equal(guarded.folder(), '', 'thư mục bị từ chối không được ghi nhớ');
    queue.push(okFolder);
    assert.deepEqual(await guarded.choose(), { ok: true, folder: okFolder });
    const request = { from: '2026-11-01', to: '2026-11-30', format: 'pdf', bytes: new Uint8Array([1, 2]) };
    assert.equal((await guarded.save(request)).ok, true);
    assert.equal(seen.at(-1), okFolder, 'kiểm lại thư mục ngay trước khi ghi');
    verdict = () => { const e = new Error('x'); e.code = 'PATH_INVALID'; e.safeMessage = 'Đường dẫn đi qua liên kết (symlink/junction), chưa được hỗ trợ.'; throw e; };
    const before = fs.readdirSync(okFolder).sort();
    const blocked = await guarded.save({ ...request, format: 'xlsx' });
    assert.equal(blocked.ok, false); assert.equal(blocked.code, 'PATH_INVALID'); assert.match(blocked.error, /chọn lại/);
    assert.deepEqual(fs.readdirSync(okFolder).sort(), before, 'không ghi gì khi thư mục không còn hợp lệ');
  }
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  for (const name of ['chooseForestryExportFolder', 'forestryExportFolder', 'saveForestryExport']) {
    assert(preload.includes(name), 'preload mở ' + name);
  }
  for (const channel of ['forestry-export-choose', 'forestry-export-folder', 'forestry-export-save']) {
    assert(preload.includes(channel) && main.includes(channel), 'kênh ' + channel + ' có ở preload và main');
  }
  assert(main.includes("require('./forestry-export')"), 'main.js nạp forestry-export');
  const builder = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8')).build.files;
  assert(builder.includes('forestry-export.js'), 'forestry-export.js nằm trong build.files của electron-builder');
  console.log('PASS: thư mục lưu kiểm lâm — chọn, nhớ, lưu, từ chối dữ liệu xấu, nối preload/main/build.');
})().catch((error) => { console.error(error); process.exit(1); }).finally(() => fs.rmSync(tmp, { recursive: true, force: true }));
