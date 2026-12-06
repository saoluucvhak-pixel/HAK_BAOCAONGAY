// Sao lưu có manifest và khôi phục có kiểm tra định danh (V3.3 §10): MST/sản phẩm/databaseId, toàn vẹn, schema, bản cũ, ghi manifest lỗi.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createBackupFolder } = require('../backup-folder.js');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hak-backup-bind-'));
const userData = path.join(tmp, 'userData');
const chosen = path.join(tmp, 'Sao luu');
fs.mkdirSync(userData); fs.mkdirSync(chosen);

const events = [];
let answers = [];
const prompts = [];
const dialog = {
  showOpenDialog: async () => ({ canceled: false, filePaths: [chosen] }),
  showMessageBox: async (_window, options) => { prompts.push(options); return { response: answers.shift() ?? 0 }; },
};
let who = { productId: 'com.hakgroup.baocaongay', companyId: 'co-1', name: 'Cong ty A', mst: '0100000001', databaseId: 'db-A', appVersion: '2.6.1' };
let authAnswer = true; const authAsked = [];
const make = () => createBackupFolder({ dialog, getWindow: () => null, userDataDir: userData, identity: () => who, audit: (event) => events.push(event),
  installAuth: async (kind) => { authAsked.push(kind); return authAnswer; } });
const bytes = (text) => new TextEncoder().encode(text);
const NAME = 'BaoCaoNgay_Backup_2026-12-01.json';
const BODY = '{"data":{"DM_DL":[{"ten":"Dai ly A"}]},"secret":"KHONG-LOT-VAO-AUDIT"}';
const manifestPath = (file) => file + '.manifest.json';
const sha = (text) => crypto.createHash('sha256').update(text).digest('hex');

(async () => {
  const api = make();
  await api.choose();

  // ---- Lưu: file nguyên định dạng cũ + manifest đủ trường ----
  const saved = await api.save({ name: NAME, bytes: bytes(BODY) });
  assert.equal(saved.ok, true);
  assert.equal(fs.readFileSync(saved.destination, 'utf8'), BODY, 'file sao lưu giữ nguyên định dạng (bản web/bản cũ vẫn đọc được)');
  const manifest = JSON.parse(fs.readFileSync(manifestPath(saved.destination), 'utf8'));
  assert.equal(manifest.backupFormatVersion, 2);
  assert.equal(manifest.provenance.alg, 'HMAC-SHA256'); assert.match(manifest.provenance.keyId, /^[0-9a-f]{32}$/); assert.match(manifest.provenance.mac, /^[0-9a-f]{64}$/);
  assert.deepEqual([manifest.productId, manifest.companyId, manifest.mst, manifest.databaseId, manifest.appVersion, manifest.backupType],
    ['com.hakgroup.baocaongay', 'co-1', '0100000001', 'db-A', '2.6.1', 'manual']);
  assert.match(manifest.createdAt, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
  assert.deepEqual(manifest.files, [{ path: NAME, size: Buffer.byteLength(BODY), sha256: sha(BODY) }]);
  const yearly = await api.save({ name: 'BaoCaoNgay_Backup_Nam_2026_2026-12-01.json', bytes: bytes('{"y":1}') });
  assert.equal(JSON.parse(fs.readFileSync(manifestPath(yearly.destination), 'utf8')).backupType, 'yearly');
  const copy = await api.save({ name: NAME, bytes: bytes(BODY) });
  assert.equal(path.basename(copy.destination), 'BaoCaoNgay_Backup_2026-12-01 (2).json');
  assert.equal(JSON.parse(fs.readFileSync(manifestPath(copy.destination), 'utf8')).files[0].path, path.basename(copy.destination), 'manifest của bản trùng tên khớp tên file thật');

  // ---- Manifest mồ côi (người dùng xóa riêng file .json): vẫn sao lưu được bằng tên kế tiếp, không xóa gì ----
  {
    const orphanName = 'BaoCaoNgay_Backup_2026-12-05.json';
    fs.writeFileSync(path.join(chosen, orphanName + '.manifest.json'), 'manifest cũ mồ côi');
    const afterOrphan = await api.save({ name: orphanName, bytes: bytes(BODY) });
    assert.equal(afterOrphan.ok, true, 'Phải sao lưu được dù có manifest mồ côi cùng tên');
    assert.equal(path.basename(afterOrphan.destination), 'BaoCaoNgay_Backup_2026-12-05 (2).json');
    assert.equal(fs.readFileSync(path.join(chosen, orphanName + '.manifest.json'), 'utf8'), 'manifest cũ mồ côi', 'Không đụng manifest mồ côi');
    assert.equal(fs.existsSync(path.join(chosen, orphanName)), false, 'Không tạo file .json trùng tên manifest mồ côi');
    assert.equal(JSON.parse(fs.readFileSync(afterOrphan.destination + '.manifest.json', 'utf8')).files[0].path, 'BaoCaoNgay_Backup_2026-12-05 (2).json');
  }

  // ---- Đọc đúng công ty: được trả về, đã xác minh, không hỏi thay thế ----
  prompts.length = 0;
  assert.deepEqual(await api.read(NAME), { ok: true, text: BODY, verified: true });
  assert.equal(prompts.length, 0);

  // ---- TC-11: khác MST → từ chối, không trả nội dung ----
  who = { ...who, mst: '0200000002' };
  let denied = await api.read(NAME);
  assert.equal(denied.ok, false); assert.equal(denied.code, 'MST_MISMATCH'); assert.equal('text' in denied, false);
  assert.match(denied.error, /0100000001/);
  // MST chi nhánh khác 10 số gốc cũng là MST khác.
  who = { ...who, mst: '0100000001-001' };
  assert.equal((await api.read(NAME)).code, 'MST_MISMATCH');
  // Công ty đang mở không có MST xác định → không đối chiếu được.
  who = { ...who, mst: '' };
  assert.equal((await api.read(NAME)).code, 'BINDING_UNKNOWN');
  who = { ...who, mst: '0100000001' };

  // ---- TC-12: khác sản phẩm ----
  const file = saved.destination;
  const original = fs.readFileSync(manifestPath(file), 'utf8');
  const tamper = (change) => { const m = JSON.parse(original); change(m); fs.writeFileSync(manifestPath(file), JSON.stringify(m)); };
  tamper((m) => { m.productId = 'com.hakgroup.khac'; });
  assert.equal((await api.read(NAME)).code, 'PRODUCT_MISMATCH');

  // ---- TC-34: schema mới hơn, manifest hỏng/giả, traversal ----
  tamper((m) => { m.backupFormatVersion = 3; });
  assert.equal((await api.read(NAME)).code, 'SCHEMA_INCOMPATIBLE');
  tamper((m) => { m.backupFormatVersion = 0; });
  assert.equal((await api.read(NAME)).code, 'BACKUP_INVALID');
  tamper((m) => { m.files[0].path = '../' + NAME; });
  assert.equal((await api.read(NAME)).code, 'BACKUP_INVALID', 'đường dẫn trong manifest không được chứa thư mục');
  tamper((m) => { m.files[0].path = 'BaoCaoNgay_Backup_2099-01-01.json'; });
  assert.equal((await api.read(NAME)).code, 'BACKUP_INVALID', 'manifest của file khác');
  tamper((m) => { m.files = [m.files[0], m.files[0]]; });
  assert.equal((await api.read(NAME)).code, 'BACKUP_INVALID');
  tamper((m) => { m.files[0].sha256 = 'xyz'; });
  assert.equal((await api.read(NAME)).code, 'BACKUP_INVALID');
  tamper((m) => { delete m.mst; });
  assert.equal((await api.read(NAME)).code, 'BACKUP_INVALID');
  fs.writeFileSync(manifestPath(file), '{không phải json');
  assert.equal((await api.read(NAME)).code, 'BACKUP_INVALID');
  fs.writeFileSync(manifestPath(file), '[]');
  assert.equal((await api.read(NAME)).code, 'BACKUP_INVALID');
  fs.writeFileSync(manifestPath(file), 'x'.repeat(70 * 1024));
  assert.equal((await api.read(NAME)).code, 'BACKUP_INVALID', 'manifest quá giới hạn');
  fs.rmSync(manifestPath(file)); fs.mkdirSync(manifestPath(file));
  assert.equal((await api.read(NAME)).code, 'BACKUP_INVALID', 'manifest là thư mục');
  fs.rmSync(manifestPath(file), { recursive: true });
  fs.writeFileSync(manifestPath(file), original);
  assert.equal((await api.read(NAME)).ok, true, 'khôi phục manifest gốc thì đọc lại được');

  // ---- Toàn vẹn: sửa nội dung (cùng kích thước) hoặc cắt cụt ----
  fs.writeFileSync(file, BODY.replace('Dai ly A', 'Dai ly B'));
  assert.equal(Buffer.byteLength(BODY), fs.statSync(file).size);
  assert.equal((await api.read(NAME)).code, 'BACKUP_INVALID', 'sửa nội dung cùng kích thước vẫn bị phát hiện');
  fs.writeFileSync(file, BODY + ' ');
  assert.equal((await api.read(NAME)).code, 'BACKUP_INVALID');
  fs.writeFileSync(file, BODY);

  // ---- Bản cũ không có manifest: không tự nhận ----
  fs.writeFileSync(path.join(chosen, 'BaoCaoNgay_Backup_2025-01-01.json'), '{"data":{}}');
  denied = await api.read('BaoCaoNgay_Backup_2025-01-01.json');
  assert.equal(denied.code, 'BACKUP_UNVERIFIED'); assert.equal('text' in denied, false);

  // ---- Cùng MST, khác databaseId: phải xác nhận thay thế ----
  who = { ...who, databaseId: 'db-B' };
  prompts.length = 0; answers = [0];
  denied = await api.read(NAME);
  assert.equal(denied.code, 'OPERATION_CANCELLED'); assert.equal('text' in denied, false);
  assert.equal(prompts.length, 1);
  assert.match(prompts[0].detail, /THAY THẾ/);
  assert.deepEqual(prompts[0].buttons, ['Hủy', 'Thay thế dữ liệu']);
  assert.equal(prompts[0].defaultId, 0, 'mặc định là Hủy');
  answers = [1];
  assert.deepEqual(await api.read(NAME), { ok: true, text: BODY, verified: true });
  who = { ...who, databaseId: '' }; // chưa có databaseId hiện tại: không xác minh được dòng dữ liệu → cũng hỏi
  answers = [0];
  assert.equal((await api.read(NAME)).code, 'OPERATION_CANCELLED');
  who = { ...who, databaseId: 'db-A' };

  // ---- Đường khôi phục bằng CHỌN FILE (verifyPicked): xác minh theo đường dẫn thật ----
  who = { ...who, databaseId: 'db-A' };
  const usb = path.join(tmp, 'USB'); fs.mkdirSync(usb);
  fs.copyFileSync(saved.destination, path.join(usb, NAME));
  fs.copyFileSync(manifestPath(saved.destination), manifestPath(path.join(usb, NAME)));
  const picked = path.join(usb, NAME);
  prompts.length = 0;
  assert.deepEqual(await api.verifyPicked(picked), { ok: true, verified: true }, 'file + manifest chép sang nơi khác vẫn xác minh được');
  assert.equal(prompts.length, 0);
  // Đường dẫn không xác định (file tạo bằng mã/không nằm trên đĩa), tương đối, rỗng, thư mục, không phải JSON, quá lớn.
  for (const bad of ['', null, undefined, 42, 'BaoCaoNgay_Backup.json', 'C:relative.json', picked + '\0x']) {
    const result = await api.verifyPicked(bad);
    assert.equal(result.ok, false, 'từ chối đường dẫn: ' + JSON.stringify(bad));
    assert.equal(result.code, 'BACKUP_INVALID');
  }
  assert.equal((await api.verifyPicked(usb)).code, 'BACKUP_INVALID', 'thư mục');
  assert.equal((await api.verifyPicked(path.join(usb, 'khong-co.json'))).code, 'BACKUP_INVALID', 'không tồn tại');
  fs.writeFileSync(path.join(usb, 'hong.json'), '{"data":');
  assert.equal((await api.verifyPicked(path.join(usb, 'hong.json'))).code, 'BACKUP_INVALID', 'JSON hỏng không hỏi gì thêm');
  assert.equal(prompts.length, 0, 'file hỏng không làm hiện hộp thoại xác nhận');
  // Khác MST / sản phẩm / bị sửa.
  who = { ...who, mst: '0200000002' };
  assert.equal((await api.verifyPicked(picked)).code, 'MST_MISMATCH');
  who = { ...who, mst: '0100000001' };
  fs.writeFileSync(picked, BODY.replace('Dai ly A', 'Dai ly B'));
  assert.equal((await api.verifyPicked(picked)).code, 'BACKUP_INVALID', 'sửa nội dung file chọn');
  fs.writeFileSync(picked, BODY);
  // Đổi tên file sao lưu: manifest gắn với tên cũ nên không khớp.
  fs.copyFileSync(picked, path.join(usb, 'doi-ten.json'));
  fs.copyFileSync(manifestPath(picked), manifestPath(path.join(usb, 'doi-ten.json')));
  assert.equal((await api.verifyPicked(path.join(usb, 'doi-ten.json'))).code, 'BACKUP_INVALID', 'đổi tên file thì manifest không khớp');
  // Cùng MST khác databaseId: hỏi thay thế như đường nhật ký.
  who = { ...who, databaseId: 'db-Z' };
  answers = [0]; prompts.length = 0;
  assert.equal((await api.verifyPicked(picked)).code, 'OPERATION_CANCELLED');
  assert.equal(prompts.length, 1);
  who = { ...who, databaseId: 'db-A' };
  // Bản cũ không có manifest: KHÔNG tự nhận; chỉ khi người dùng xác nhận rõ ràng (mặc định Hủy), có ghi audit.
  const legacy = path.join(usb, 'BaoCaoNgay_Backup_2024-01-01.json');
  fs.writeFileSync(legacy, '{"data":{}}');
  answers = [0]; prompts.length = 0;
  const cancelled = await api.verifyPicked(legacy);
  assert.equal(cancelled.code, 'OPERATION_CANCELLED');
  assert.equal(prompts.length, 1);
  assert.equal(prompts[0].defaultId, 0, 'mặc định là Hủy');
  assert.deepEqual(prompts[0].buttons, ['Hủy', 'Tôi chắc chắn, tiếp tục']);
  assert.match(prompts[0].detail, /Cong ty A/); assert.match(prompts[0].detail, /MST 0100000001/);
  assert.equal(events.some((e) => e.action === 'LEGACY_BACKUP_ACCEPTED'), false, 'chưa xác nhận thì chưa ghi nhận');
  answers = [1]; authAnswer = false; authAsked.length = 0;
  assert.equal((await api.verifyPicked(legacy)).code, 'AUTH_REQUIRED', 'bản cũ không manifest: bấm xác nhận chưa đủ, phải qua xác thực quản trị bản cài');
  assert.deepEqual(authAsked, ['LEGACY']);
  assert.equal(events.some((e) => e.action === 'LEGACY_BACKUP_ACCEPTED'), false);
  answers = [1]; authAnswer = true;
  assert.deepEqual(await api.verifyPicked(legacy), { ok: true, verified: false });
  assert(events.some((e) => e.action === 'LEGACY_BACKUP_ACCEPTED'), 'xác nhận bản cũ được ghi audit');
  // Đường khôi phục từ nhật ký vẫn nghiêm: bản cũ không có manifest bị từ chối, không hỏi.
  fs.copyFileSync(legacy, path.join(chosen, 'BaoCaoNgay_Backup_2024-01-01.json'));
  prompts.length = 0;
  assert.equal((await api.read('BaoCaoNgay_Backup_2024-01-01.json')).code, 'BACKUP_UNVERIFIED');
  assert.equal(prompts.length, 0);
  // Không cấu hình định danh (chỉ cho kiểm thử cũ): không cản.
  assert.deepEqual(await createBackupFolder({ dialog, getWindow: () => null, userDataDir: userData }).verifyPicked(legacy), { ok: true });

  // ---- Ghi manifest lỗi: không để lại file sao lưu mồ côi (định danh lỗi → không tạo được manifest) ----
  const savedWho = who;
  who = null; // identity() trả null → dựng manifest lỗi sau khi file sao lưu đã được ghi
  const orphan = await api.save({ name: 'BaoCaoNgay_Backup_2026-12-02.json', bytes: bytes('{"o":1}') });
  who = savedWho;
  assert.equal(orphan.ok, false);
  assert.equal(fs.existsSync(path.join(chosen, 'BaoCaoNgay_Backup_2026-12-02.json')), false, 'không có sao lưu thiếu manifest');
  assert.equal(fs.existsSync(path.join(chosen, 'BaoCaoNgay_Backup_2026-12-02.json.manifest.json')), false, 'không để lại manifest dở');
  assert.deepEqual(fs.readdirSync(chosen).filter((n) => n.includes('.tmp-')), [], 'không để lại file tạm');

  // ---- Audit: có sự kiện, không chứa nội dung sao lưu ----
  const names = events.map((e) => e.action);
  for (const expected of ['BACKUP_CREATED', 'RESTORE_VERIFIED', 'RESTORE_REJECTED', 'RESTORE_REPLACE_CONFIRMED', 'LEGACY_BACKUP_ACCEPTED', 'OPERATION_FAILED']) assert(names.includes(expected), 'audit có ' + expected);
  assert.equal(JSON.stringify(events).includes('KHONG-LOT-VAO-AUDIT'), false, 'audit không chứa dữ liệu sao lưu');
  assert(events.some((e) => e.errorCode === 'MST_MISMATCH'));

  // ---- Audit lỗi không làm hỏng sao lưu/khôi phục ----
  const flaky = createBackupFolder({ dialog, getWindow: () => null, userDataDir: userData, identity: () => who, audit: () => { throw new Error('đĩa đầy'); } });
  assert.equal((await flaky.save({ name: 'BaoCaoNgay_Backup_2026-12-03.json', bytes: bytes('{"f":1}') })).ok, true);

  // ---- Thư mục sao lưu: kiểm chồng lấn khi chọn, ghi nhớ, và kiểm LẠI trước khi ghi/đọc (TC-20/21) ----
  {
    const stateDir = path.join(tmp, 'userData-folder'); fs.mkdirSync(stateDir);
    const good = path.join(tmp, 'Sao luu hop le'); fs.mkdirSync(good);
    const other = path.join(tmp, 'Sao luu cua cong ty khac'); fs.mkdirSync(other);
    let verdict = (dir) => { if (dir === other) { const e = new Error('x'); e.code = 'DATA_DIR_CONFLICT'; e.safeMessage = 'Thư mục này chồng lấn dữ liệu của công ty khác.'; throw e; } return dir; };
    const calls = [];
    const guarded = createBackupFolder({ dialog: { showOpenDialog: async () => ({ canceled: false, filePaths: [picks.shift()] }) }, getWindow: () => null, userDataDir: stateDir,
      identity: () => who, audit: (event) => events.push(event), validateFolder: (dir, persist) => { calls.push([dir, !!persist]); return verdict(dir); } });
    var picks = [other];
    const refused = await guarded.choose();
    assert.equal(refused.ok, false); assert.equal(refused.code, 'DATA_DIR_CONFLICT'); assert.match(refused.error, /chồng lấn/);
    assert.equal(guarded.folder(), '', 'thư mục bị từ chối không được ghi nhớ');
    picks = [good];
    assert.deepEqual(await guarded.choose(), { ok: true, folder: good });
    assert.deepEqual(calls.at(-1), [good, true], 'lúc chọn: kiểm và ghi vào hồ sơ');
    const savedGood = await guarded.save({ name: NAME, bytes: bytes(BODY) });
    assert.equal(savedGood.ok, true);
    assert.deepEqual(calls.at(-1), [good, false], 'trước khi ghi: kiểm lại, không ghi hồ sơ');
    assert.equal((await guarded.read(NAME)).ok, true);
    assert.deepEqual(calls.at(-1), [good, false], 'trước khi đọc: kiểm lại');
    // Thư mục đã lưu nay chồng lấn (bị thay bằng liên kết/trùng hồ sơ khác): cả ghi lẫn đọc bị từ chối, không ghi gì.
    verdict = () => { const e = new Error('x'); e.code = 'PATH_INVALID'; e.safeMessage = 'Đường dẫn đi qua liên kết (symlink/junction), chưa được hỗ trợ.'; throw e; };
    const filesBefore = fs.readdirSync(good).sort();
    const blockedSave = await guarded.save({ name: NAME, bytes: bytes('{"x":1}') });
    assert.equal(blockedSave.ok, false); assert.equal(blockedSave.code, 'PATH_INVALID'); assert.match(blockedSave.error, /chọn lại/);
    assert.equal((await guarded.read(NAME)).code, 'PATH_INVALID');
    assert.deepEqual(fs.readdirSync(good).sort(), filesBefore, 'không ghi gì khi thư mục không còn hợp lệ');
    assert(events.some((e) => e.action === 'OPERATION_FAILED' && e.errorCode === 'PATH_INVALID'), 'có audit');
  }

  // ---- main.js nối đúng định danh và audit ----
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  assert(main.includes('identity: currentBackupIdentity') && main.includes('audit: (event) => audit.append'), 'main truyền identity và audit cho thư mục sao lưu');
  assert(main.includes("guarded('hak-verify-restore-file', 'data.restore'"), 'cổng khôi phục chọn file cần quyền khôi phục');
  const preloadSource = fs.readFileSync(path.join(__dirname, '..', 'preload.js'), 'utf8');
  assert(preloadSource.includes("'hak-verify-restore-file'") && preloadSource.includes('webUtils.getPathForFile') && preloadSource.includes('}, true);'), 'preload nối cổng ở pha capture');

  // ---- BC-DATA01: nguồn gốc (provenance) v2 ----
  {
    const prov = await api.save({ name: 'BaoCaoNgay_Backup_2026-12-02.json', bytes: bytes('{"p":1}') });
    const pName = path.basename(prov.destination), pManifest = manifestPath(prov.destination);
    const pOriginal = fs.readFileSync(pManifest, 'utf8');
    fs.copyFileSync(prov.destination, path.join(chosen, pName)); if (prov.destination !== path.join(chosen, pName)) fs.copyFileSync(pManifest, manifestPath(path.join(chosen, pName)));
    const pm = JSON.parse(pOriginal);
    const restore = (m) => fs.writeFileSync(manifestPath(path.join(chosen, pName)), JSON.stringify(m));
    restore(pm);
    assert.equal((await api.read(pName)).ok, true, 'bản do kho này tạo: nguồn gốc xác minh được');
    authAsked.length = 0;
    // Sửa trường được ký (kể cả cùng hash dữ liệu) → mac sai → từ chối.
    for (const change of [(m) => { m.databaseId = 'db-A'; m.createdAt = '2020-01-01T00:00:00.000Z'; }, (m) => { m.backupType = 'yearly'; }, (m) => { m.companyId = 'co-khac'; }]) {
      const m = JSON.parse(pOriginal); change(m); restore(m);
      assert.equal((await api.read(pName)).code, 'BACKUP_INVALID', 'sửa manifest có chữ ký nguồn gốc bị từ chối');
    }
    const forged = JSON.parse(pOriginal); forged.provenance.mac = '0'.repeat(64); restore(forged);
    assert.equal((await api.read(pName)).code, 'BACKUP_INVALID');
    const noProv = JSON.parse(pOriginal); delete noProv.provenance; restore(noProv);
    assert.equal((await api.read(pName)).code, 'BACKUP_INVALID', 'manifest v2 thiếu nguồn gốc không được coi là v1');
    // Manifest v1 khi kho NÀY đã từng tạo v2 (khóa nguồn gốc tồn tại): không còn tự nhận (chống hạ cấp). Phải qua hộp xác nhận + Install Admin.
    const v1 = JSON.parse(pOriginal); v1.backupFormatVersion = 1; delete v1.provenance; restore(v1);
    {
      answers = []; authAsked.length = 0;
      const denied = await api.read(pName);
      assert.equal(denied.ok, false); assert.equal(denied.code, 'OPERATION_CANCELLED', 'v1 sau khi đã có v2: mặc định Hủy, không tự nhận');
      
      answers = [1]; authAnswer = false; authAsked.length = 0;
      assert.equal((await api.read(pName)).code, 'AUTH_REQUIRED', 'xác nhận nhưng không có Install Admin: từ chối');
      assert.deepEqual(authAsked, ['LEGACY']);
      answers = [1]; authAnswer = true; authAsked.length = 0;
      assert.equal((await api.read(pName)).ok, true, 'bản cũ thật khôi phục được khi có xác nhận + Install Admin');
      assert(events.some((e) => e.action === 'DOWNGRADED_BACKUP_ACCEPTED'));
      authAsked.length = 0;
    }
    // Kho CHƯA từng tạo v2 (không có khóa): CHÍNH SÁCH LEGACY V1 (chủ sở hữu chốt) — v1 KHÔNG còn tự nhận. Phải qua hộp xác nhận + Install Admin, rồi mới khôi phục được.
    // (Test cũ khẳng định "v1 thật đọc được không cần xác thực"; đổi vì checksum không chứng minh nguồn gốc.)
    {
      const freshUser = fs.mkdtempSync(path.join(os.tmpdir(), 'hak-backup-legacy-ud-'));
      const mk = () => createBackupFolder({ dialog, getWindow: () => null, userDataDir: freshUser, identity: () => who, audit: (event) => events.push(event), installAuth: async (kind) => { authAsked.push(kind); return authAnswer; } });
      const legacyApi = mk();
      await legacyApi.choose();
      assert.equal(fs.existsSync(path.join(freshUser, 'backup-provenance.key')), false);
      events.length = 0; authAsked.length = 0;
      answers = []; authAnswer = true;
      assert.equal((await legacyApi.read(pName)).code, 'OPERATION_CANCELLED', 'kho chưa từng có v2: v1 mặc định Hủy, không tự nhận');
      assert.deepEqual(authAsked, [], 'chưa xác nhận thì chưa hỏi xác thực');
      answers = [1]; authAnswer = false;
      assert.equal((await legacyApi.read(pName)).code, 'AUTH_REQUIRED', 'xác nhận nhưng xác thực sai/hủy: từ chối');
      answers = [1]; authAnswer = true; authAsked.length = 0;
      const okRead = await legacyApi.read(pName);
      assert.equal(okRead.ok, true, 'xác nhận + Install Admin thì v1 hợp lệ khôi phục được');
      assert.deepEqual(authAsked, ['LEGACY']);
      assert(events.some((e) => e.action === 'LEGACY_V1_BACKUP_ACCEPTED'));
      assert.equal(fs.existsSync(path.join(freshUser, 'backup-provenance.key')), false, 'đọc/khôi phục không tạo khóa');
      // Định danh vẫn bắt buộc: khác MST bị từ chối TRƯỚC khi hỏi xác nhận/xác thực.
      answers = [1]; authAsked.length = 0;
      who = { ...who, mst: '0100000009' };
      assert.equal((await legacyApi.read(pName)).code, 'MST_MISMATCH');
      assert.deepEqual(authAsked, []);
      who = { ...who, mst: '0100000001' };
      // Cùng MST khác databaseId: sau xác thực vẫn phải xác nhận THAY THẾ; Hủy ở bước này thì từ chối.
      who = { ...who, databaseId: 'db-KHAC' };
      answers = [1, 0]; authAnswer = true;
      assert.equal((await legacyApi.read(pName)).code, 'OPERATION_CANCELLED', 'khác databaseId: hủy thay thế thì từ chối');
      answers = [1, 1];
      assert.equal((await legacyApi.read(pName)).ok, true, 'khác databaseId: xác nhận thay thế + Install Admin thì khôi phục');
      who = { ...who, databaseId: 'db-A' };
      fs.rmSync(freshUser, { recursive: true, force: true });
    }
    // Bản của kho khác (khóa khác): chỉ khôi phục sau xác thực quản trị bản cài.
    restore(pm);
    const keyPath = path.join(userData, 'backup-provenance.key');
    const myKey = fs.readFileSync(keyPath, 'utf8');
    fs.writeFileSync(keyPath, JSON.stringify({ keyId: 'a'.repeat(32), key: 'b'.repeat(64) }));
    {
      authAnswer = true; authAsked.length = 0;
      who = { ...who, databaseId: 'db-KHAC-HIEN-TAI' };
      assert.equal((await api.read(pName)).code, 'ORIGIN_UNVERIFIED', 'nguồn ngoài kho + khác databaseId: xác thực Windows không biến thành hợp lệ');
      assert.deepEqual(authAsked, [], 'không đến bước hỏi xác thực');
      assert.equal(fs.existsSync(path.join(chosen, pName)), true, 'không xóa file bị từ chối');
      who = { ...who, databaseId: 'db-A' };
    }
    authAnswer = false;
    assert.equal((await api.read(pName)).code, 'AUTH_REQUIRED', 'nguồn gốc ngoài kho: bị từ chối khi không xác thực được');
    assert.deepEqual(authAsked, ['FOREIGN']);
    authAnswer = true;
    assert.equal((await api.read(pName)).ok, true, 'xác thực quản trị bản cài thì được khôi phục');
    assert(events.some((e) => e.action === 'RESTORE_FOREIGN_ORIGIN_AUTHORIZED'));
    // Không có installAuth (cấu hình thiếu) → fail closed.
    const noAuth = createBackupFolder({ dialog, getWindow: () => null, userDataDir: userData, identity: () => who, audit: () => {} });
    await noAuth.choose();
    assert.equal((await noAuth.read(pName)).code, 'AUTH_REQUIRED');
    fs.writeFileSync(keyPath, myKey);
    // Mọi trường manifest đều được ký (kể cả trường không thuộc quyền restore trước đây): sửa một ký tự là bị phát hiện.
    for (const change of [(m) => { m.appVersion = '9.9.9'; }, (m) => { m.scope = 'khac'; }, (m) => { m.schemaVersion = 2; }, (m) => { m.extra = 1; }, (m) => { m.provenance.alg = 'HMAC-SHA256 '; }]) {
      const m = JSON.parse(pOriginal); change(m); restore(m);
      assert((await api.read(pName)).ok === false, 'sửa trường manifest bất kỳ bị từ chối: ' + change);
    }
    restore(pm);
    // Khóa được bảo vệ (không nằm dạng rõ trên đĩa), ghi nguyên tử một lần; khóa hỏng không bị thay âm thầm.
    {
      const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'hak-key-'));
      const protect = (buf) => Buffer.from(buf.toString('utf8').split('').reverse().join('') + '#P', 'utf8');
      const unprotect = (buf) => { const t = buf.toString('utf8'); if (!t.endsWith('#P')) throw new Error('khong giai ma duoc'); return Buffer.from(t.slice(0, -2).split('').reverse().join(''), 'utf8'); };
      const protectedApi = createBackupFolder({ dialog, getWindow: () => null, userDataDir: dir2, identity: () => who, audit: () => {}, protect, unprotect });
      await protectedApi.choose();
      const first = await protectedApi.save({ name: NAME, bytes: bytes('{"k":1}') });
      assert.equal(first.ok, true);
      const keyFile = path.join(dir2, 'backup-provenance.key');
      const saved = JSON.parse(fs.readFileSync(keyFile, 'utf8'));
      assert.equal(saved.v, 2); assert.doesNotMatch(fs.readFileSync(keyFile, 'utf8'), /"key":"[0-9a-f]{64}"/, 'khóa không nằm dạng rõ');
      const second = await protectedApi.save({ name: NAME, bytes: bytes('{"k":2}') });
      assert.equal(second.ok, true);
      assert.equal(JSON.parse(fs.readFileSync(keyFile, 'utf8')).keyId, saved.keyId, 'không tạo khóa mới khi đã có');
      // Khóa hỏng: sao lưu mới bị từ chối, không để file mồ côi, khóa cũ không bị ghi đè.
      const brokenText = '{"v":2,"keyId":"' + saved.keyId + '","key":"hong"}';
      fs.writeFileSync(keyFile, brokenText);
      const before = fs.readdirSync(dir2).length;
      const refused = await protectedApi.save({ name: NAME, bytes: bytes('{"k":3}') });
      assert.equal(refused.ok, false); assert.match(refused.error, /BACKUP_KEY_UNAVAILABLE/);
      assert.equal(fs.readFileSync(keyFile, 'utf8'), brokenText, 'không thay khóa hỏng âm thầm');
      assert.equal(fs.readdirSync(dir2).length, before);
      // Di chuyển khóa sang máy khác: xuất mã hóa, nhập chỉ khi chưa có khóa; sau khi nhập, bản sao lưu của máy cũ có nguồn gốc xác minh được.
      fs.writeFileSync(keyFile, JSON.stringify(saved));   // phục hồi khóa tốt (sau thử nghiệm khóa hỏng)
      const exported = path.join(dir2, 'khoa.hakbackupkey');
      assert.equal(protectedApi.exportKey(exported, 'ngan').code, 'INVALID_PASSWORD');
      const out = protectedApi.exportKey(exported, 'Mat-khau-dai-12');
      assert.equal(out.ok, true);
      assert.doesNotMatch(fs.readFileSync(exported, 'utf8'), new RegExp(JSON.parse(fs.readFileSync(keyFile, 'utf8')).key.slice(0, 20)), 'tệp khóa không chứa khóa dạng rõ');
      assert.equal(protectedApi.exportKey(exported, 'Mat-khau-dai-12').code, 'WRITE_FAILED', 'không ghi đè tệp đích');
      const dir3 = fs.mkdtempSync(path.join(os.tmpdir(), 'hak-key2-'));
      const other = createBackupFolder({ dialog, getWindow: () => null, userDataDir: dir3, identity: () => who, audit: () => {}, protect, unprotect, installAuth: async () => false });
      await other.choose();
      assert.equal(other.importKey(exported, 'sai-mat-khau-12').code, 'KEY_INVALID', 'sai mật khẩu');
      const tamperedKey = JSON.parse(fs.readFileSync(exported, 'utf8')); tamperedKey.data = (tamperedKey.data[0] === 'A' ? 'B' : 'A') + tamperedKey.data.slice(1);
      fs.writeFileSync(path.join(dir2, 'sua.hakbackupkey'), JSON.stringify(tamperedKey));
      assert.equal(other.importKey(path.join(dir2, 'sua.hakbackupkey'), 'Mat-khau-dai-12').code, 'KEY_INVALID', 'tệp bị sửa');
      assert.equal(fs.existsSync(path.join(dir3, 'backup-provenance.key')), false, 'nhập lỗi không để lại khóa');
      assert.equal(other.importKey(exported, 'Mat-khau-dai-12').ok, true);
      assert.equal(other.importKey(exported, 'Mat-khau-dai-12').code, 'KEY_EXISTS', 'đã có khóa thì không nhập/thay');
      assert.equal(JSON.parse(fs.readFileSync(path.join(dir3, 'backup-provenance.key'), 'utf8')).keyId, saved.keyId);
      // Bản sao lưu do máy cũ ký: máy mới đọc được như nguồn gốc xác minh (không cần Install Admin).
      const moved = path.join(chosen, 'BaoCaoNgay_Backup_2026-12-03.json');
      const made = await protectedApi.save({ name: 'BaoCaoNgay_Backup_2026-12-03.json', bytes: bytes('{"m":1}') });
      for (const f of [made.destination, made.destination + '.manifest.json']) fs.copyFileSync(f, path.join(path.dirname(moved), path.basename(f)));
      authAsked.length = 0;
      assert.equal((await other.read(path.basename(made.destination))).ok, true, 'khóa đã nhập → nguồn gốc xác minh được');
      assert.deepEqual(authAsked, []);
      fs.rmSync(dir3, { recursive: true, force: true });
      fs.rmSync(dir2, { recursive: true, force: true });
    }
  }
  console.log('PASS: sao lưu có manifest, khôi phục kiểm tra sản phẩm/MST/databaseId/toàn vẹn/schema, từ chối bản cũ, không để file mồ côi.');
})().catch((error) => { console.error(error); process.exit(1); }).finally(() => fs.rmSync(tmp, { recursive: true, force: true }));
