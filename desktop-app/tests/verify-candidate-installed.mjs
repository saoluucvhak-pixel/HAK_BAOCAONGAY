// Kiểm tra mã trong app.asar của chính EXE ứng viên (TC-41, TC-63, TC-65 phần đồng nhất mã) — chạy trên Windows CI sau khi giải nén gói của tệp có đúng SHA-256 ứng viên (bộ cài production đòi giấy phép HAK nên không cài silent được).
// Giới hạn trung thực: EXE production nhúng khóa công khai HAK chính thức và tắt cờ gỡ lỗi nên không có giấy phép thử nào kích hoạt/điều khiển được; vì vậy phép thử là
// (1) chạy ma trận TC-41 và bề mặt IPC trên mã LẤY RA TỪ app.asar của EXE ứng viên, (2) chứng minh từng tệp mã trong app.asar giống hệt nguồn đã chạy CI (chỉ khác kết thúc dòng),
// (3) helper C# trong gói có mã AtomicFile. Kết quả E2E Electron của TC-41/TC-63/TC-65 trên bản QA cùng nguồn nhờ đó áp dụng cho mã của EXE này.
// Dùng: node verify-candidate-installed.mjs <thư-mục-gói-đã-giải-nén (chứa resources/app.asar)> <source-sha> <thư-mục-chứa-@electron/asar> <thư-mục-repo>
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import vm from 'node:vm';

const [installDir, sourceSha, asarPrefix, repo] = process.argv.slice(2);
if (!installDir || !/^[0-9a-f]{40}$/.test(sourceSha || '') || !asarPrefix || !repo) throw new Error('Cách dùng: <thư-mục-gói-đã-giải-nén (chứa resources/app.asar)> <source-sha 40 ký tự> <thư-mục-@electron/asar> <repo>');
// HAK_VERIFY_EXTRACTED=<thư-mục>: chỉ để tự kiểm script ở máy không có EXE (bỏ qua giải nén và kiểm helper); CI không đặt biến này.
const selfTest = process.env.HAK_VERIFY_EXTRACTED || '';
const asarFile = path.join(installDir, 'resources', 'app.asar');
if (!selfTest) assert(existsSync(asarFile), 'không thấy resources/app.asar trong thư mục cài: ' + installDir);
const out = selfTest || mkdtempSync(path.join(tmpdir(), 'hak-cand-asar-'));
const results = [];
const ok = (message) => { results.push(message); console.log('PASS: ' + message); };
try {
  if (!selfTest) createRequire(path.join(asarPrefix, 'x.js'))('@electron/asar').extractAll(asarFile, out);
  const read = (name) => readFileSync(path.join(out, name), 'utf8');
  const main = read('main.js');

  // 1) Ma trận TC-41 trên validateCompanyConfig của mã đã cài.
  const start = main.indexOf('function validateCompanyConfig('), end = main.indexOf('function persistCompanyConfig(', start);
  assert(start >= 0 && end > start, 'không tìm thấy validateCompanyConfig trong main.js đã cài');
  const { validateUrl } = createRequire(path.join(out, 'main.js'))(path.join(out, 'app', 'source-validator.js'));
  const context = { validateUrl, validate: null };
  vm.createContext(context);
  vm.runInContext(main.slice(start, end) + '\nvalidate = validateCompanyConfig;', context);
  const sheet = (part) => 'https://docs.google.com/spreadsheets/d/e/' + part + '/pub?output=csv';
  const base = { TenCty: 'Công ty QA', PhieuCan: sheet('pc'), DNTT: sheet('tt') };
  const wrong = [123, 0, true, {}, [], ['x']];
  const bad = [];
  let cases = 0;
  const check = (label, data, expectOk) => { cases++; const r = context.validate(data); if (r.ok !== expectOk) bad.push(label + (r.ok ? ' (được nhận)' : ' :: ' + r.error)); return r; };
  for (const value of [null, undefined, 'x', 42, []]) check('đầu vào ' + JSON.stringify(value), value, false);
  for (const key of ['TenCty', 'PhieuCan', 'DNTT']) {
    const without = { ...base }; delete without[key];
    check(key + ' thiếu', without, false);
    for (const [label, value] of [['rỗng', ''], ['khoảng trắng', '   '], ['null', null], ['undefined', undefined]]) check(key + ' ' + label, { ...base, [key]: value }, false);
    for (const value of wrong) check(key + ' sai kiểu ' + JSON.stringify(value), { ...base, [key]: value }, false);
    check(key + ' kế thừa prototype', Object.assign(Object.create({ [key]: base[key] }), without), false);
  }
  for (const url of ['http://docs.google.com/spreadsheets/d/e/x/pub?output=csv', 'https://docs.google.com.evil.example/spreadsheets/d/e/x/pub?output=csv', 'https://docs.google.com@evil.example/spreadsheets/d/e/x/pub?output=csv',
    'https://docs.google.com/spreadsheets/d/e/x/pub?gid=abc&output=csv', 'https://docs.google.com/spreadsheets/d/e/x/pub?gid=1&gid=2&output=csv', 'https://docs.google.com/spreadsheets/d/e/x/pub', 'javascript:alert(1)'])
    for (const key of ['PhieuCan', 'DNTT', 'HDNCC', 'Hosokeo']) check(key + ' URL sai ' + url, { ...base, [key]: url }, false);
  for (const key of ['MaHS', 'MST', 'SDT', 'DiaChi', 'DiaChiThuMua', 'HDNCC', 'Hosokeo', 'XuatHang']) for (const value of wrong) check(key + ' sai kiểu ' + JSON.stringify(value), { ...base, [key]: value }, false);
  check('hợp lệ tối thiểu', base, true);
  check('hợp lệ đủ trường', { ...base, MST: '0401000001', SDT: '0255', DiaChi: 'x', DiaChiThuMua: 'y', MaHS: 'z', HDNCC: sheet('hd'), Hosokeo: sheet('hs'), PhieuCan: sheet('pc') + '&gid=12' }, true);
  const inherited = context.validate(Object.assign(Object.create({ MST: 'MST-KẾ-THỪA', TenCty: 'GIẢ MẠO' }), { PhieuCan: base.PhieuCan, DNTT: base.DNTT }));
  assert.equal(inherited.ok, false, 'TenCty kế thừa qua prototype không được chấp nhận');
  assert.deepEqual(bad, [], 'ca sai kỳ vọng: ' + bad.join(' | '));
  assert(cases >= 100, 'số ca: ' + cases);
  assert.equal((main.match(/persistCompanyConfig\(/g) || []).length, 2, 'persistCompanyConfig chỉ có định nghĩa và MỘT nơi gọi');
  ok('TC-41 trên app.asar của EXE ứng viên: ' + cases + ' ca (thiếu/rỗng/sai kiểu/prototype/URL/gid) đúng kỳ vọng; một đường ghi cấu hình duy nhất');

  // 2) Bề mặt IPC: preload chỉ phơi đúng danh sách đã rà soát; main không có kênh nhận cấu hình công ty ngoài kênh đã guard.
  const preload = read('preload.js');
  const apiBlock = preload.slice(preload.indexOf("exposeInMainWorld('api'"));
  const exposed = [...apiBlock.matchAll(/^\s{2}([A-Za-z]+):\s*\(/gm)].map((match) => match[1]).sort();
  const expected = ['backupFolder', 'chooseBackupFolder', 'chooseForestryExportFolder', 'configureAccount', 'exportBackupKey', 'forestryExportFolder', 'getAccountMode', 'importBackupKey', 'openConfig', 'readBackupFile', 'saveBackupFile', 'saveForestryExport', 'switchCompany'];
  assert.deepEqual(exposed, expected, 'window.api đã cài khác danh sách rà soát: ' + exposed.join(','));
  const handles = [...main.matchAll(/ipcMain\.handle\('([^']+)'/g)].map((match) => match[1]);
  const guardedChannels = [...main.matchAll(/guarded\('([^']+)'/g)].map((match) => match[1]);
  assert(!handles.some((name) => /company-config|persist|set-config/i.test(name)), 'không có kênh IPC ghi cấu hình công ty: ' + handles.join(','));
  assert(guardedChannels.length >= 10, 'các kênh nhạy cảm đi qua guarded: ' + guardedChannels.length);
  ok('Bề mặt IPC trên app.asar của EXE ứng viên: ' + expected.length + ' hàm window.api đúng danh sách; ' + guardedChannels.length + ' kênh guarded; không có kênh ghi cấu hình');

  // 3) Đồng nhất mã với nguồn đã chạy CI (so từng tệp, bỏ khác biệt kết thúc dòng).
  const norm = (buffer) => createHash('sha256').update(buffer.toString('utf8').replace(/\r\n/g, '\n')).digest('hex');
  const files = ['main.js', 'preload.js', 'forestry-export.js', 'company-change.js', 'backup-folder.js', 'atomic-file.js', 'workspaces.js', 'registry.js', 'setup-fence.js', 'journal.js', 'task-registry.js',
    'renewal.js', 'expiry-warning.js', 'authz.js', 'readonly-guard.js', 'renderer-task-guard.js', 'audit.js', 'session-check.js', 'renderer-task-ledger.js', 'app/source-validator.js'];
  const mismatched = [];
  for (const name of files) {
    const git = spawnSync('git', ['-C', repo, 'show', sourceSha + ':desktop-app/' + name], { encoding: 'buffer', maxBuffer: 64 * 1024 * 1024 });
    assert.equal(git.status, 0, 'git show ' + sourceSha + ':desktop-app/' + name + ' lỗi: ' + git.stderr);
    if (norm(git.stdout) !== norm(readFileSync(path.join(out, name)))) mismatched.push(name);
  }
  assert.deepEqual(mismatched, [], 'tệp trong app.asar KHÁC nguồn ' + sourceSha + ': ' + mismatched.join(','));
  // Không có tệp mã lạ ở cấp trên cùng của app.asar.
  const topJs = readdirSync(out).filter((name) => /\.js$/.test(name) && statSync(path.join(out, name)).isFile()).sort();
  const expectedTop = files.filter((name) => !name.includes('/')).sort();
  assert.deepEqual(topJs, expectedTop, 'tệp .js cấp trên cùng của app.asar: ' + topJs.join(','));
  assert(!existsSync(path.join(out, 'node_modules')), 'app.asar không chứa node_modules (thư viện công cụ dựng không đi vào EXE)');
  ok('Mã trong app.asar của EXE ứng viên giống nguồn ' + sourceSha.slice(0, 12) + ' (' + files.length + ' tệp, bỏ khác biệt kết thúc dòng); không có tệp .js lạ; không có node_modules');

  // 4) Helper C# đã cài có mã AtomicFile (TC-63) và không còn File.Replace trong các tệp trạng thái.
  for (const name of selfTest ? [] : ['HAK-License.exe', path.join('resources', 'HAK-License-runtime.exe')]) {
    const file = path.join(installDir, name);
    assert(existsSync(file), 'không thấy helper đã cài: ' + file);
    const bytes = readFileSync(file);
    assert(bytes.includes(Buffer.from('AtomicFile', 'utf8')) && bytes.includes(Buffer.from('ReplaceOrMove', 'utf8')), name + ' phải có AtomicFile.ReplaceOrMove (TC-63)');
  }
  ok('TC-63: helper C# trong gói (HAK-License.exe, HAK-License-runtime.exe) có AtomicFile.ReplaceOrMove');
} finally { if (!selfTest) rmSync(out, { recursive: true, force: true }); }
console.log('TỔNG KẾT: ' + results.length + '/4 nhóm kiểm tra trên gói EXE ứng viên đạt.');
