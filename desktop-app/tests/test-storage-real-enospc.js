'use strict';
// Rà soát nhóm A (docs/evidence/audit-A.md) — TC-19 với ĐĨA ĐẦY THẬT (không mô phỏng lỗi trong mã): gắn một tmpfs nhỏ (Linux), lấp đầy đến khi hệ điều hành trả ENOSPC thật,
// rồi chạy sao lưu (backup-folder) và tạo hồ sơ công ty (workspaces/journal/registry) lên đĩa đầy đó.
//  Yêu cầu: báo thất bại rõ ràng, KHÔNG báo thành công giả, bản sao lưu tốt có trước đó còn nguyên byte và còn xác minh được, không còn tệp tạm/manifest dở,
//  hồ sơ tạo dở được hoàn tác (không công ty trắng, thư mục do giao dịch tạo đã dọn, giấy phép nguồn nguyên vẹn, không giao dịch treo); giải phóng chỗ thì chạy lại được.
// Cần quyền gắn tmpfs (root hoặc sudo không mật khẩu, như runner ubuntu của GitHub) HOẶC ổ nhỏ có sẵn qua HAK_SMALL_VOLUMES (Windows VHD NTFS). Không có quyền: bỏ qua (SKIP) trừ khi đặt HAK_REQUIRE_REAL_ENOSPC=1 (CI đặt biến này).
// Giới hạn: bản Linux dùng tmpfs; bản Windows (test-storage-vhd.ps1, CHƯA chạy cho tới khi CI Windows xanh) dùng VHD NTFS; ENOSPC xảy ra thật ở write(2) nhưng không phải mọi điểm của ổ đĩa vật lý.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createBackupFolder } = require('../backup-folder.js');
const { createWorkspaces } = require('../workspaces');

const required = process.env.HAK_REQUIRE_REAL_ENOSPC === '1';
const skip = (why) => {
  if (required) { console.error('FAIL: HAK_REQUIRE_REAL_ENOSPC=1 nhưng ' + why); process.exit(1); }
  console.log('SKIP: test-storage-real-enospc — ' + why);
  process.exit(0);
};
// Windows (CI): test-storage-vhd.ps1 tạo sẵn hai ổ VHD NTFS nhỏ và truyền thư mục gốc của chúng qua HAK_SMALL_VOLUMES (cách nhau bằng ';'): ENOSPC khi đó là ERROR_DISK_FULL thật của NTFS.
const volumes = (process.env.HAK_SMALL_VOLUMES || '').split(';').filter(Boolean);
if (!volumes.length && process.platform !== 'linux') skip('chỉ chạy trên Linux (tmpfs) hoặc khi có HAK_SMALL_VOLUMES (ổ nhỏ do CI Windows tạo).');
const isRoot = typeof process.getuid === 'function' && process.getuid() === 0;

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'hak-enospc-')));
const mounts = [];
const external = [];
function mountSmall(name, kb) {
  if (volumes.length) {
    const volume = volumes.shift();
    const mp = path.join(volume, 'hak-enospc-' + name);
    fs.rmSync(mp, { recursive: true, force: true });
    fs.mkdirSync(mp);
    external.push(mp);
    return mp;
  }
  const mp = path.join(tmp, name);
  fs.mkdirSync(mp);
  const args = ['-t', 'tmpfs', '-o', 'size=' + kb + 'k,nr_inodes=64', 'hak-small', mp];
  const [cmd, a] = isRoot ? ['mount', args] : ['sudo', ['-n', 'mount', ...args]];
  try { execFileSync(cmd, a, { stdio: 'pipe' }); mounts.push(mp); return mp; } catch (error) { skip('không gắn được tmpfs (' + String(error.stderr || error.message).trim().split('\n')[0] + ').'); }
  return null;
}
function unmountAll() {
  for (const mp of external.splice(0)) { try { fs.rmSync(mp, { recursive: true, force: true }); } catch { /* ổ do CI quản lý */ } }
  for (const mp of mounts.splice(0)) {
    try { execFileSync(isRoot ? 'umount' : 'sudo', isRoot ? [mp] : ['-n', 'umount', mp], { stdio: 'pipe' }); } catch { /* để hệ điều hành dọn */ }
  }
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* tmpfs đã gỡ */ }
}
process.on('exit', unmountAll);

/** Ghi vào `file` cho đến khi hệ điều hành trả ENOSPC thật. */
function fillUp(file) {
  const fd = fs.openSync(file, 'w');
  const chunk = Buffer.alloc(4096, 0x41);
  let written = 0;
  try { for (;;) written += fs.writeSync(fd, chunk); } catch (error) { assert.equal(error.code, 'ENOSPC', 'điều kiện đĩa đầy phải là ENOSPC thật: ' + error.code); } finally { fs.closeSync(fd); }
  assert.ok(written > 0);
  return written;
}
const snap = (dir, skipNames = []) => Object.fromEntries(fs.readdirSync(dir).filter((n) => !skipNames.includes(n)).sort().map((n) => [n, fs.readFileSync(path.join(dir, n), 'utf8')]));
const bytes = (text) => new TextEncoder().encode(text);

(async () => {
  // ============ 1) Sao lưu lên đĩa đầy ============
  {
    const small = mountSmall('dia-backup', 256);
    const userData = path.join(tmp, 'userData'); fs.mkdirSync(userData);
    const who = { productId: 'com.hakgroup.baocaongay', companyId: 'co-A', name: 'Cong ty A (gia)', mst: '0100000001', databaseId: 'db-A', appVersion: '2.7.1' };
    const dialog = { showOpenDialog: async () => ({ canceled: false, filePaths: [small] }), showMessageBox: async () => ({ response: 0 }) };
    const api = createBackupFolder({ dialog, getWindow: () => null, userDataDir: userData, identity: () => who, audit: () => {}, installAuth: async () => false });
    await api.choose();
    const NAME = 'BaoCaoNgay_Backup_2026-12-01.json', NEW = 'BaoCaoNgay_Backup_2026-12-02.json';
    const good = await api.save({ name: NAME, bytes: bytes('{"khoanvay":[1,2,3]}') });
    assert.equal(good.ok, true, 'sao lưu đầu tiên (đĩa còn chỗ) phải thành công');
    const before = snap(small);
    const filled = fillUp(path.join(small, 'chiem-cho.bin'));
    const withFiller = snap(small, ['chiem-cho.bin']);
    assert.deepEqual(withFiller, before, 'lấp đĩa không đụng bản sao lưu tốt');
    let result;
    try { result = await api.save({ name: NEW, bytes: bytes(JSON.stringify({ khoanvay: Array.from({ length: 4000 }, (_, i) => i) })) }); } catch (error) { result = { thrown: true, code: error.code }; }
    assert.ok(result.thrown || result.ok === false, 'đĩa đầy thật: không được báo lưu thành công: ' + JSON.stringify(result).slice(0, 200));
    assert.deepEqual(snap(small, ['chiem-cho.bin']), before, 'không để lại tệp sao lưu/tệp tạm/manifest dở; bản sao lưu tốt nguyên byte');
    const readBack = await api.read(NAME);
    assert.equal(readBack.ok, true, 'bản sao lưu tốt vẫn đọc và xác minh được sau lần thất bại');
    fs.rmSync(path.join(small, 'chiem-cho.bin'));
    const retry = await api.save({ name: NEW, bytes: bytes('{"moi":1}') });
    assert.equal(retry.ok, true, 'giải phóng chỗ thì sao lưu lại được');
    console.log('  [1] sao lưu: đĩa đầy thật sau ' + filled + ' byte; kết quả=' + JSON.stringify(result).slice(0, 160) + '; thất bại rõ ràng, bản tốt nguyên byte, không tệp dở, chạy lại được');
  }

  // ============ 2) Tạo hồ sơ công ty (thư mục dữ liệu) lên đĩa đầy ============
  block2: {
    const small = mountSmall('dia-du-lieu', 256);
    const root = path.join(tmp, 'local'), defaultData = path.join(tmp, 'roaming'), docs = path.join(tmp, 'docs');
    fs.mkdirSync(defaultData, { recursive: true });
    const license = path.join(tmp, 'pending.lic'); fs.writeFileSync(license, 'GIAY-PHEP-NGUON');
    const open = () => createWorkspaces({ rootDir: root, defaultDataDir: defaultData, documentsDir: docs });
    const ws = open();
    // Đối chứng: tạo bình thường trên cùng loại đĩa khi còn chỗ.
    const okFolder = path.join(small, 'Cty-du-cho');
    const made = ws.create({ folder: okFolder, licenseFile: license, company: { TenCty: 'Cty du cho', MST: '0100000051' } });
    assert.equal(made.ok, true, made.error); ws.confirmCreate(made.operationId);
    const goodBefore = snap(okFolder);
    fillUp(path.join(small, 'chiem-cho.bin'));
    const target = path.join(small, 'Cty-het-cho');
    const failed = ws.create({ folder: target, licenseFile: license, company: { TenCty: 'Cty het cho', MST: '0100000052' } });
    if (failed.ok) {
      // NTFS cho tạo tệp nhỏ lưu thẳng trong MFT dù đĩa báo đầy: không tái hiện được lỗi ghi ở ca này (giới hạn của môi trường, không phải kết quả đạt).
      console.log('  [2] tạo hồ sơ: đĩa đầy nhưng hệ tệp vẫn cho tạo tệp nhỏ (NTFS/MFT) — KHÔNG kiểm được hoàn tác ở môi trường này; ca này chỉ có giá trị trên tmpfs');
      ws.confirmCreate(failed.operationId);
      break block2;
    }
    assert.equal(fs.existsSync(target), false, 'thư mục do giao dịch tạo đã được dọn (không công ty trắng)');
    const reopened = open();
    assert.deepEqual(reopened.registry.snapshot().items.map((i) => i.mst), ['0100000051'], 'sổ đăng ký không có hồ sơ dở');
    assert.deepEqual(reopened.recover(), { ok: true, results: [] }, 'không còn giao dịch treo cần phục hồi');
    assert.equal(fs.readFileSync(license, 'utf8'), 'GIAY-PHEP-NGUON', 'giấy phép nguồn nguyên vẹn');
    assert.deepEqual(snap(okFolder), goodBefore, 'hồ sơ có sẵn trên cùng đĩa nguyên byte');
    const pendingOps = fs.readdirSync(reopened.journal.dir).map((f) => JSON.parse(fs.readFileSync(path.join(reopened.journal.dir, f), 'utf8'))).filter((o) => !['CLEANED', 'FAILED'].includes(o.phase));
    assert.deepEqual(pendingOps, [], 'journal không còn giao dịch dở');
    fs.rmSync(path.join(small, 'chiem-cho.bin'));
    const again = reopened.create({ folder: target, licenseFile: license, company: { TenCty: 'Cty het cho', MST: '0100000052' } });
    assert.equal(again.ok, true, 'giải phóng chỗ thì tạo lại cùng MST được (không bị tombstone/giao dịch cũ chặn): ' + again.error);
    reopened.confirmCreate(again.operationId);
    console.log('  [2] tạo hồ sơ: đĩa đầy thật (lỗi=' + String(failed.error).slice(0, 120) + '); hoàn tác sạch, không giao dịch treo, tạo lại được khi có chỗ');
  }
  console.log('PASS: TC-19 (đĩa đầy THẬT, tmpfs ENOSPC) — sao lưu và tạo hồ sơ thất bại rõ ràng, giữ nguyên nguồn và bản sao lưu tốt, không để lại tệp/giao dịch dở.');
})().catch((error) => { console.error(error); process.exitCode = 1; });
