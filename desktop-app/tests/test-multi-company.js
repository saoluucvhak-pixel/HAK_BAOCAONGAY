// Ba công ty trên một máy ở tầng mã (không thay thế E2E thử tay trên Windows, xem E2E_3_CONG_TY.md):
// tạo 3 công ty, trùng MST, cô lập dữ liệu/giấy phép, sao lưu riêng từng công ty và chặn khôi phục chéo công ty.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createWorkspaces } = require('../workspaces');
const { createBackupFolder } = require('../backup-folder.js');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hak-multi-'));
const root = path.join(tmp, 'local'), defaultData = path.join(tmp, 'roaming'), docs = path.join(tmp, 'docs');
fs.mkdirSync(defaultData, { recursive: true });
const ws = createWorkspaces({ rootDir: root, defaultDataDir: defaultData, documentsDir: docs });
const COMPANIES = [
  { key: 'A', TenCty: 'Công ty Thử A', MST: '0401000001' },
  { key: 'B', TenCty: 'Công ty Thử B', MST: '0401000002' },
  { key: 'C', TenCty: 'Công ty Thử C', MST: '0401000003-001' },
];
const made = {};
for (const company of COMPANIES) {
  const license = path.join(tmp, 'pending-' + company.key + '.lic');
  fs.writeFileSync(license, 'LICENSE-' + company.key);
  const result = ws.create({ folder: path.join(docs, company.key), licenseFile: license, company });
  assert.equal(result.ok, true, company.key + ': ' + result.error);
  made[company.key] = result.entry;
}
// Danh mục có đủ 3 công ty (cộng không gian mặc định), mỗi công ty một thư mục, một databaseId, một MST.
const items = ws.list().items.filter((item) => item.id !== 'default');
assert.equal(items.length, 3);
assert.equal(new Set(items.map((item) => item.dataDir)).size, 3);
assert.equal(new Set(items.map((item) => item.id)).size, 3);
for (const company of COMPANIES) {
  assert.equal(fs.readFileSync(path.join(docs, company.key, 'license.haklic'), 'utf8'), 'LICENSE-' + company.key, company.key + ': giấy phép riêng, không lẫn');
}
// Chi nhánh (13 số) khác công ty mẹ 10 số: là MST khác; còn MST trùng thì bị từ chối dù viết khác dạng.
const extra = path.join(tmp, 'extra.lic'); fs.writeFileSync(extra, 'LICENSE-X');
assert.equal(ws.create({ folder: path.join(docs, 'D'), licenseFile: extra, company: { TenCty: 'Trùng C', MST: '0401000003001' } }).ok, false, 'MST 13 số liền trùng 10 số-3 số');
assert.equal(ws.create({ folder: path.join(docs, 'D2'), licenseFile: extra, company: { TenCty: 'Trùng A', MST: '0401000001' } }).ok, false, 'MST trùng công ty A');
assert.equal(fs.existsSync(path.join(docs, 'D')), false, 'Từ chối thì không để lại thư mục');
assert.equal(fs.existsSync(path.join(docs, 'D2')), false);
assert.equal(ws.list().items.filter((item) => item.id !== 'default').length, 3, 'Danh mục không đổi sau khi từ chối');
// Thư mục dữ liệu nằm trong dữ liệu công ty khác bị từ chối.
assert.equal(ws.create({ folder: path.join(docs, 'A', 'con'), licenseFile: extra, company: { TenCty: 'Lồng', MST: '0401000009' } }).ok, false, 'Thư mục lồng trong công ty A');

// Sao lưu riêng từng công ty; mỗi công ty có thư mục sao lưu và định danh riêng.
const backups = {};
const identities = {};
const dialogFor = (folder) => ({ showOpenDialog: async () => ({ canceled: false, filePaths: [folder] }), showMessageBox: async () => ({ response: 0 }) });
const NAME = 'BaoCaoNgay_Backup_2026-12-01.json';
(async () => {
  for (const company of COMPANIES) {
    const key = company.key, entry = made[key];
    const folder = path.join(tmp, 'Sao luu ' + key), userData = path.join(tmp, 'ud-' + key);
    fs.mkdirSync(folder); fs.mkdirSync(userData);
    identities[key] = { productId: 'com.hakgroup.baocaongay', companyId: entry.id, name: company.TenCty, mst: company.MST.replace(/^(\d{10})(\d{3})$/, '$1-$2'), databaseId: 'db-' + key, appVersion: '2.6.1' };
    const events = [];
    backups[key] = { folder, userData, events, api: createBackupFolder({ dialog: dialogFor(folder), getWindow: () => null, userDataDir: userData, identity: () => identities[key], audit: (e) => events.push(e) }) };
    await backups[key].api.choose();
    const saved = await backups[key].api.save({ name: NAME, bytes: new TextEncoder().encode('{"data":"du lieu ' + key + '"}') });
    assert.equal(saved.ok, true, key + ': lưu sao lưu');
  }
  // Mỗi công ty đọc đúng sao lưu của mình.
  for (const key of ['A', 'B', 'C']) {
    const own = await backups[key].api.read(NAME);
    assert.equal(own.ok, true, key + ' đọc sao lưu của mình');
    assert.match(own.text, new RegExp('du lieu ' + key));
  }
  // Chép sao lưu (kèm manifest) của công ty này vào thư mục sao lưu của công ty khác: mọi cặp chéo đều bị từ chối, không lộ nội dung.
  for (const from of ['A', 'B', 'C']) for (const to of ['A', 'B', 'C']) {
    if (from === to) continue;
    const dest = path.join(tmp, 'Cheo ' + from + '-' + to);
    fs.mkdirSync(dest);
    for (const file of [NAME, NAME + '.manifest.json']) fs.copyFileSync(path.join(backups[from].folder, file), path.join(dest, file));
    const api = createBackupFolder({ dialog: dialogFor(dest), getWindow: () => null, userDataDir: (fs.mkdirSync(path.join(tmp, 'ud-cheo-' + from + to)), path.join(tmp, 'ud-cheo-' + from + to)), identity: () => identities[to], audit: () => {} });
    await api.choose();
    const denied = await api.read(NAME);
    assert.equal(denied.ok, false, from + '→' + to + ' phải bị từ chối');
    assert.equal(denied.code, 'MST_MISMATCH', from + '→' + to);
    assert.equal('text' in denied, false, 'Không trả nội dung khi bị từ chối');
  }
  // Sao lưu bị sửa 1 ký tự: từ chối cả với đúng công ty.
  const victim = path.join(backups.A.folder, NAME);
  fs.writeFileSync(victim, fs.readFileSync(victim, 'utf8').replace('du lieu A', 'du lieu X'));
  const tampered = await backups.A.api.read(NAME);
  assert.equal(tampered.ok, false);
  assert.equal(tampered.code, 'BACKUP_INVALID');
  // Dữ liệu và sao lưu của B, C không bị ảnh hưởng.
  assert.equal((await backups.B.api.read(NAME)).ok, true);
  assert.equal((await backups.C.api.read(NAME)).ok, true);
  console.log('OK test-multi-company');
})().catch((error) => { console.error(error); process.exit(1); });
