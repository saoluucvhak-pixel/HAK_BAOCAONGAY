// TC-41 (phía main): ma trận trường bắt buộc / tùy chọn của cấu hình công ty lấy từ giấy phép (validateCompanyConfig trong main.js, là hàm duy nhất
// ghi cấu hình công ty; không có IPC ghi cấu hình, xem test-template-refresh). Mỗi trường × {thiếu, rỗng, chỉ khoảng trắng, hợp lệ, URL sai}.
//  - Bắt buộc (TenCty, PhieuCan, DNTT): thiếu/rỗng → từ chối, nêu đúng trường; không trả cấu hình.
//  - Tùy chọn (MaHS, NhaMay, HDNCC, Hosokeo, XuatHang, MST, SDT, DiaChi, DiaChiThuMua): thiếu/rỗng → chấp nhận, chuẩn hóa thành chuỗi rỗng (app không tự điền
//    nguồn mặc định của HAK vào hồ sơ công ty: config.js dùng '' khi _hakCompanyProfile); có giá trị URL thì vẫn bị kiểm.
// Hàm được cắt nguyên văn từ main.js (không sao chép) để test luôn chạy đúng mã đang phát hành; thiếu mốc cắt thì test lỗi.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { validateUrl } = require('../app/source-validator.js');

const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
const start = main.indexOf('function validateCompanyConfig(');
const end = main.indexOf('function persistCompanyConfig(');
assert(start > 0 && end > start, 'tìm thấy validateCompanyConfig trong main.js');
const sandbox = { validateUrl, result: null };
vm.createContext(sandbox);
vm.runInContext(main.slice(start, end) + '\nresult = validateCompanyConfig;', sandbox);
const validate = sandbox.result;
assert.equal(typeof validate, 'function');

const sheet = (name) => 'https://docs.google.com/spreadsheets/d/e/' + name + '/pub?output=csv';
const base = { TenCty: 'Công ty Thử', PhieuCan: sheet('PC'), DNTT: sheet('DN') };
const without = (key) => { const copy = { ...base }; delete copy[key]; return copy; };
assert.equal(validate(base).ok, true, 'cấu hình tối thiểu (chỉ ba trường bắt buộc) hợp lệ');

// ---- Bắt buộc ----
const REQUIRED = { TenCty: /Tên công ty/, PhieuCan: /Phiếu cân/, DNTT: /Đề nghị thanh toán/ };
for (const [key, message] of Object.entries(REQUIRED)) {
  for (const [label, value] of [['thiếu', undefined], ['rỗng', ''], ['khoảng trắng', '   \t '], ['null', null]]) {
    const data = label === 'thiếu' ? without(key) : { ...base, [key]: value };
    const result = validate(data);
    assert.equal(result.ok, false, key + ' ' + label + ' phải bị từ chối');
    assert.match(result.error, message, key + ' ' + label + ': nêu đúng trường: ' + result.error);
    assert.equal(result.config, undefined, key + ' ' + label + ': không trả cấu hình');
  }
}

// ---- Tùy chọn: thiếu/rỗng được chấp nhận và chuẩn hóa thành rỗng ----
const OPTIONAL = ['MaHS', 'NhaMay', 'HDNCC', 'Hosokeo', 'XuatHang', 'MST', 'SDT', 'DiaChi', 'DiaChiThuMua'];
for (const key of OPTIONAL) {
  for (const [label, value] of [['thiếu', undefined], ['rỗng', ''], ['khoảng trắng', '  '], ['null', null]]) {
    const result = validate(label === 'thiếu' ? { ...base } : { ...base, [key]: value });
    assert.equal(result.ok, true, key + ' ' + label + ' phải được chấp nhận: ' + (result.error || ''));
    assert.equal(result.config[key], '', key + ' ' + label + ': chuẩn hóa thành rỗng, không tự điền giá trị mặc định');
  }
}
const allOptionalEmpty = validate({ ...base, ...Object.fromEntries(OPTIONAL.map((key) => [key, ''])) });
assert.equal(allOptionalEmpty.ok, true, 'mọi trường tùy chọn rỗng cùng lúc vẫn hợp lệ');
// Bí danh XUATHANG chỉ dùng khi XuatHang rỗng; XuatHang ưu tiên.
const wholeSheet = 'https://docs.google.com/spreadsheets/d/1AbCdEf_-123/edit?usp=sharing';
assert.equal(validate({ ...base, XUATHANG: wholeSheet }).config.XuatHang, wholeSheet, 'bí danh XUATHANG được nhận khi thiếu XuatHang');
assert.equal(validate({ ...base, XuatHang: wholeSheet, XUATHANG: 'https://evil.example/x' }).config.XuatHang, wholeSheet, 'XuatHang được ưu tiên hơn bí danh');

// ---- Có giá trị: vẫn bị kiểm (tùy chọn không có nghĩa là không kiểm) ----
const BAD_URLS = ['http://docs.google.com/spreadsheets/d/e/PC/pub?output=csv', 'https://evil.example/spreadsheets/d/e/PC/pub?output=csv', 'https://docs.google.com:8443/spreadsheets/d/e/PC/pub?output=csv',
  'https://user:pw@docs.google.com/spreadsheets/d/e/PC/pub?output=csv', 'https://docs.google.com/spreadsheets/d/e/PC/pub?output=csv"onerror=1', 'not a url', 'https://docs.google.com/spreadsheets/d/e/PC/pub?output=html'];
for (const key of ['PhieuCan', 'DNTT', 'HDNCC', 'Hosokeo']) {
  for (const bad of BAD_URLS) {
    const result = validate({ ...base, [key]: bad });
    assert.equal(result.ok, false, key + ' URL sai phải bị từ chối: ' + bad);
    assert(result.error.startsWith(key + ':'), 'nêu đúng trường ' + key + ': ' + result.error);
  }
  assert.equal(validate({ ...base, [key]: ' ' + sheet('OK-' + key) + ' ' }).config[key], sheet('OK-' + key), key + ': cắt khoảng trắng hai đầu');
}
for (const bad of [sheet('PC'), 'https://docs.google.com/spreadsheets/d/e/PC/pub?output=csv', 'http://docs.google.com/spreadsheets/d/1Abc/edit', 'https://evil.example/spreadsheets/d/1Abc/edit']) {
  assert.equal(validate({ ...base, XuatHang: bad }).ok, false, 'XuatHang cần link cả file Google Sheet: ' + bad);
}
assert.equal(validate({ ...base, XuatHang: wholeSheet }).ok, true);

// ---- Sai kiểu: không ép chuỗi ("[object Object]" không thành tên công ty), không ghi gì ----
for (const key of [...Object.keys(REQUIRED), ...OPTIONAL]) {
  for (const wrong of [123, 0, true, false, {}, { toString: () => 'x' }, [], ['a'], () => 'x']) {
    const result = validate({ ...base, [key]: wrong });
    assert.equal(result.ok, false, key + ' sai kiểu phải bị từ chối: ' + typeof wrong);
    assert.equal(result.config, undefined, key + ': không trả cấu hình khi sai kiểu');
    assert.match(result.error, new RegExp(key), 'nêu đúng trường ' + key);
  }
}

// ---- Dữ liệu không phải đối tượng ----
for (const bad of [null, undefined, 'chuỗi', 42, [], [base]]) assert.equal(validate(bad).ok, false, 'đầu vào không phải đối tượng bị từ chối: ' + JSON.stringify(bad));

// ---- TC-41: trường kế thừa prototype KHÔNG phải dữ liệu cấu hình thực sự ----
// Đây là trường hợp IPC nhận object do renderer cung cấp; không tin prototype như dữ liệu có chủ quyền.
for (const key of Object.keys(REQUIRED)) {
  const own = { ...base };
  delete own[key];
  const inherited = Object.create({ [key]: base[key] });
  Object.assign(inherited, own);
  const result = validate(inherited);
  assert.equal(result.ok, false, key + ': không chấp nhận trường bắt buộc chỉ có qua prototype');
}
const injected = Object.create({ MST: 'INHERITED-MST', HDNCC: sheet('EVIL'), XUATHANG: wholeSheet });
Object.assign(injected, base);
const sanitized = validate(injected);
assert.equal(sanitized.ok, true, 'trường tùy chọn kế thừa không được ghi');
assert.equal(sanitized.config.MST, '', 'không lấy MST từ prototype');
assert.equal(sanitized.config.HDNCC, '', 'không lấy HDNCC từ prototype');
assert.equal(sanitized.config.XuatHang, '', 'không lấy bí danh từ prototype');

// ---- Trường lạ không lọt vào cấu hình được ghi (danh sách trường là cố định) ----
const extra = validate({ ...base, Admin: true, __proto__: { x: 1 }, isAdmin: 'yes', _hakCompanyProfile: false });
assert.equal(extra.ok, true);
assert.deepEqual(Object.keys(extra.config).sort(), ['DNTT', 'DiaChi', 'DiaChiThuMua', 'HDNCC', 'Hosokeo', 'MST', 'MaHS', 'NhaMay', 'PhieuCan', 'SDT', 'TenCty', 'XuatHang'], 'chỉ 12 trường đã biết');
// ---- NoiLap: tùy chọn, tương thích ngược (vắng → không xuất hiện; có → chuẩn hóa; sai kiểu → từ chối) ----
assert.equal('NoiLap' in validate(base).config, false, 'không có NoiLap thì cấu hình giữ nguyên hình dạng cũ');
assert.equal(validate({ ...base, NoiLap: '  Quảng   Nam ' }).config.NoiLap, 'Quảng Nam');
assert.equal('NoiLap' in validate({ ...base, NoiLap: '   ' }).config, false, 'rỗng/khoảng trắng → bỏ qua');
assert.equal('NoiLap' in validate({ ...base, NoiLap: null }).config, false);
assert.equal(validate({ ...base, NoiLap: 'x'.repeat(200) }).config.NoiLap.length, 60);
for (const bad of [5, true, {}, ['a']]) assert.equal(validate({ ...base, NoiLap: bad }).ok, false, 'NoiLap sai kiểu bị từ chối');
assert.equal('NoiLap' in validate(Object.assign(Object.create({ NoiLap: 'Kế thừa' }), base)).config, false, 'không lấy NoiLap từ prototype');
console.log('PASS: ma trận cấu hình công ty (main) — 3 trường bắt buộc × {thiếu, rỗng, khoảng trắng, null}, 9 trường tùy chọn × cùng bộ, URL sai bị từ chối, bí danh XUATHANG, trường lạ bị loại.');
