// Journal gia hạn giấy phép (V3.3 §07/§11, TC-14/TC-46): crash từng pha, giấy phép thật quyết định tiến/lùi, hoàn nguyên cấu hình, không đụng file lạ.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createWorkspaces } = require('../workspaces');

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'hak-renew-')));
let n = 0;
const hex = () => crypto.randomBytes(16).toString('hex');
const crashAt = (name) => (phase) => { if (phase === name) throw Object.assign(new Error('crash ' + phase), { crash: true }); };

function setup(onPhase) {
  const base = path.join(tmp, 'case' + ++n);
  const root = path.join(base, 'local'), defaultData = path.join(base, 'roaming'), docs = path.join(base, 'docs');
  fs.mkdirSync(defaultData, { recursive: true });
  const src = path.join(base, 'seed.lic'); fs.writeFileSync(src, 'SEED');
  const open = (hook) => createWorkspaces({ rootDir: root, defaultDataDir: defaultData, documentsDir: docs, onPhase: hook });
  const ws = open(onPhase);
  const made = ws.create({ folder: path.join(docs, 'A'), licenseFile: src, company: { TenCty: 'Cty A', MST: '0100000001' } });
  assert.equal(made.ok, true, made.error);
  ws.confirmCreate(made.operationId);
  const item = made.entry;
  const files = {
    license: path.join(item.licenseDir, 'license.haklic'),
    config: path.join(item.dataDir, 'company-config.json'),
    pending: (session) => path.join(item.licenseDir, 'license.haklic.pending-' + session),
  };
  fs.writeFileSync(files.license, 'LICENSE-OLD');
  fs.writeFileSync(files.config, '{"TenCty":"Cty A cu"}');
  const session = hex();
  fs.writeFileSync(files.pending(session), 'LICENSE-NEW');
  return { base, root, docs, open, ws, item, files, session };
}
// Mô phỏng đúng những gì main.js + trợ giúp làm ở pha COMMITTING.
const writeConfig = (c) => fs.writeFileSync(c.files.config, '{"TenCty":"Cty A moi"}');
const replaceLicense = (c) => { fs.renameSync(c.files.pending(c.session), c.files.license); }; // ReplaceFile của trợ giúp: chuyển file chờ thành giấy phép
const read = (file) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null);
const ops = (c) => fs.readdirSync(c.ws.journal.dir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(path.join(c.ws.journal.dir, f), 'utf8'))).filter((o) => o.type === 'RENEW_LICENSE');
const dirs = (c) => fs.readdirSync(c.ws.journal.dir).filter((f) => f.endsWith('.d'));
const renewal = (c) => c.ws.renewal;

// ---- Thành công: đủ pha, giữ giấy phép mới, dọn sạch ----
{
  const phases = [];
  const c = setup((p) => phases.push(p));
  phases.length = 0;
  const op = renewal(c).begin({ companyId: c.item.id, session: c.session });
  assert.equal(op.phase, 'STAGED');
  assert.equal(dirs(c).length, 1, 'có bản chụp cấu hình cũ');
  renewal(c).advance(op, 'VERIFIED'); renewal(c).advance(op, 'COMMITTING');
  writeConfig(c); replaceLicense(c);
  renewal(c).committed(op);
  assert.throws(() => renewal(c).finish({ ...op, phase: 'STAGED' }), (e) => e.code === 'MIGRATION_FAILED', 'không hoàn tất khi chưa COMMITTED');
  renewal(c).finish(op);
  assert.deepEqual(phases, ['RENEW:PREPARED', 'RENEW:STAGED', 'RENEW:VERIFIED', 'RENEW:COMMITTING', 'RENEW:COMMITTED', 'RENEW:CLEANED']);
  assert.equal(ops(c)[0].phase, 'CLEANED');
  assert.equal(dirs(c).length, 0, 'bản chụp được dọn');
  assert.equal(read(c.files.license), 'LICENSE-NEW');
  assert.deepEqual(c.open().recover(), { ok: true, results: [] }, 'không còn gì để khôi phục');
  const journalText = JSON.stringify(ops(c));
  assert.equal(/LICENSE-(OLD|NEW)|Cty A/.test(journalText), false, 'journal chỉ chứa hash, không chứa nội dung giấy phép/cấu hình');
  assert.match(ops(c)[0].details.pendingSha, /^[0-9a-f]{64}$/);
}

// ---- TC-14: crash TRƯỚC khi thay giấy phép (kể cả sau khi đã ghi cấu hình mới) → lùi, cấu hình cũ được hoàn nguyên ----
for (const [label, steps] of [
  ['sau STAGED', () => {}],
  ['sau VERIFIED', (c, op) => { renewal(c).advance(op, 'VERIFIED'); }],
  ['sau COMMITTING, chưa ghi gì', (c, op) => { renewal(c).advance(op, 'VERIFIED'); renewal(c).advance(op, 'COMMITTING'); }],
  ['đã ghi cấu hình mới, chưa thay giấy phép', (c, op) => { renewal(c).advance(op, 'VERIFIED'); renewal(c).advance(op, 'COMMITTING'); writeConfig(c); }],
]) {
  const c = setup();
  const op = renewal(c).begin({ companyId: c.item.id, session: c.session });
  steps(c, op);
  const after = c.open();
  const result = after.recover();
  assert.equal(result.ok, true, label);
  assert.deepEqual(result.results.map((r) => [r.type, r.outcome]), [['RENEW_LICENSE', 'rolled_back']], label);
  assert.equal(read(c.files.license), 'LICENSE-OLD', 'giữ giấy phép cũ: ' + label);
  assert.equal(read(c.files.config), '{"TenCty":"Cty A cu"}', 'cấu hình cũ được hoàn nguyên: ' + label);
  assert.equal(fs.existsSync(c.files.pending(c.session)), false, 'file chờ được dọn: ' + label);
  assert.equal(dirs(c).length, 0);
  assert.equal(ops(c)[0].phase, 'FAILED');
  assert.deepEqual(after.recover().results, [], 'chạy lại không làm gì thêm: ' + label);
}

// ---- crash SAU khi thay giấy phép (cấu hình mới đã ghi; journal còn COMMITTING hoặc COMMITTED) → tiến, giữ giấy phép mới ----
for (const label of ['COMMITTING', 'COMMITTED']) {
  const c = setup();
  const op = renewal(c).begin({ companyId: c.item.id, session: c.session });
  renewal(c).advance(op, 'VERIFIED'); renewal(c).advance(op, 'COMMITTING');
  writeConfig(c); replaceLicense(c);
  if (label === 'COMMITTED') renewal(c).committed(op);
  const result = c.open().recover();
  assert.deepEqual(result.results.map((r) => r.outcome), ['rolled_forward'], label);
  assert.equal(read(c.files.license), 'LICENSE-NEW');
  assert.equal(read(c.files.config), '{"TenCty":"Cty A moi"}', 'không hoàn nguyên cấu hình khi giấy phép mới đã hiệu lực');
  assert.equal(ops(c)[0].phase, 'CLEANED');
  assert.equal(dirs(c).length, 0);
}

// ---- Crash bằng hook ngay trong begin (sau khi ghi STAGED) ----
{
  const c = setup(crashAt('RENEW:STAGED'));
  assert.throws(() => renewal(c).begin({ companyId: c.item.id, session: c.session }), (e) => e.crash);
  assert.deepEqual(c.open().recover().results.map((r) => r.outcome), ['rolled_back']);
  assert.equal(read(c.files.license), 'LICENSE-OLD');
}

// ---- Giấy phép không khớp cũ cũng không khớp mới (bị sửa/mất): RECOVERY_REQUIRED, KHÔNG đụng gì, fail closed ----
for (const mutate of [(c) => fs.writeFileSync(c.files.license, 'LICENSE-LA'), (c) => fs.rmSync(c.files.license)]) {
  const c = setup();
  const op = renewal(c).begin({ companyId: c.item.id, session: c.session });
  renewal(c).advance(op, 'VERIFIED'); renewal(c).advance(op, 'COMMITTING'); writeConfig(c);
  mutate(c);
  const result = c.open().recover();
  assert.equal(result.ok, false);
  assert.equal(result.code, 'RECOVERY_REQUIRED');
  assert.equal(read(c.files.config), '{"TenCty":"Cty A moi"}', 'không hoàn nguyên khi chưa biết giấy phép nào đúng');
  assert.equal(read(c.files.pending(c.session)), 'LICENSE-NEW', 'file chờ giữ nguyên');
  assert.equal(ops(c)[0].phase, 'RECOVERY_REQUIRED');
  assert.equal(dirs(c).length, 1, 'giữ bản chụp làm bằng chứng');
  assert.equal(c.open().recover().ok, false, 'lần khởi động sau vẫn báo, không tự bỏ qua');
}

// ---- File chờ không phải của giao dịch (hash khác): lùi nhưng KHÔNG xóa file lạ ----
{
  const c = setup();
  const op = renewal(c).begin({ companyId: c.item.id, session: c.session });
  fs.writeFileSync(c.files.pending(c.session), 'FILE-CUA-NGUOI-KHAC');
  assert.deepEqual(c.open().recover().results.map((r) => r.outcome), ['rolled_back']);
  assert.equal(read(c.files.pending(c.session)), 'FILE-CUA-NGUOI-KHAC');
  void op;
}

// ---- Mất bản chụp khi cấu hình đã đổi: cần phục hồi, không báo rollback thành công ----
{
  const c = setup();
  const op = renewal(c).begin({ companyId: c.item.id, session: c.session });
  renewal(c).advance(op, 'VERIFIED'); renewal(c).advance(op, 'COMMITTING'); writeConfig(c);
  fs.rmSync(c.ws.journal.filesDir(op), { recursive: true });
  assert.deepEqual(c.open().recover().results.map((r) => r.outcome), ['recovery_required']);
  assert.equal(read(c.files.config), '{"TenCty":"Cty A moi"}');
  assert.equal(ops(c)[0].phase, 'RECOVERY_REQUIRED');
  assert.equal(read(c.files.pending(c.session)), 'LICENSE-NEW');
}

// ---- Danh tính/đường dẫn trong journal không đáng tin ----
{
  const c = setup();
  const decoy = path.join(c.base, 'decoy'); fs.mkdirSync(decoy);
  fs.writeFileSync(path.join(decoy, 'license.haklic'), 'KHONG-DUOC-DUNG');
  for (const target of [{ session: '../../decoy' }, { session: 'zz' }, { session: undefined }, { session: hex() + 'x' }]) {
    const op = c.ws.journal.begin('RENEW_LICENSE', { identity: { companyId: c.item.id, databaseId: c.item.databaseId, mst: '0100000001' }, target, details: { prevLicenseSha: 'a'.repeat(64), pendingSha: 'b'.repeat(64), prevConfigSha: '' } });
    const result = c.open().recover();
    assert.equal(result.ok, false, JSON.stringify(target));
    c.ws.journal.close(op, 'FAILED', 'test'); // dọn để thử trường hợp kế tiếp
  }
  assert.equal(read(path.join(decoy, 'license.haklic')), 'KHONG-DUOC-DUNG');
  // Hồ sơ không còn trong danh mục / databaseId khác.
  const op2 = c.ws.journal.begin('RENEW_LICENSE', { identity: { companyId: 'co-khong-co', databaseId: 'db', mst: '' }, target: { session: hex() }, details: { prevLicenseSha: '', pendingSha: 'b'.repeat(64), prevConfigSha: '' } });
  assert.equal(c.open().recover().ok, false);
  c.ws.journal.close(op2, 'FAILED', 'test');
  const op3 = c.ws.journal.begin('RENEW_LICENSE', { identity: { companyId: c.item.id, databaseId: 'db-khac', mst: '' }, target: { session: hex() }, details: { prevLicenseSha: '', pendingSha: 'b'.repeat(64), prevConfigSha: '' } });
  assert.equal(c.open().recover().ok, false, 'databaseId khác: không phải hồ sơ này');
  c.ws.journal.close(op3, 'FAILED', 'test');
  assert.equal(read(c.files.license), 'LICENSE-OLD');
}

// ---- begin: từ chối đầu vào xấu, không để lại journal ----
{
  const c = setup();
  const before = ops(c).length;
  for (const bad of [{ companyId: c.item.id, session: 'zz' }, { companyId: c.item.id, session: hex() }, { companyId: 'co-khong-co', session: c.session }]) {
    assert.throws(() => renewal(c).begin(bad), (e) => ['MIGRATION_FAILED', 'RECOVERY_REQUIRED'].includes(e.code));
  }
  assert.equal(ops(c).length, before, 'không tạo journal khi đầu vào sai/chưa có file chờ');
}

// ---- abort trong phiên: giấy phép thật quyết định ----
{
  const c = setup();
  const op = renewal(c).begin({ companyId: c.item.id, session: c.session });
  renewal(c).advance(op, 'VERIFIED'); renewal(c).advance(op, 'COMMITTING'); writeConfig(c);
  assert.equal(renewal(c).abort(op), 'rolled_back', 'lệnh thay giấy phép lỗi, giấy phép cũ còn nguyên');
  assert.equal(read(c.files.config), '{"TenCty":"Cty A cu"}');
  const d = setup();
  const op2 = renewal(d).begin({ companyId: d.item.id, session: d.session });
  renewal(d).advance(op2, 'VERIFIED'); renewal(d).advance(op2, 'COMMITTING'); writeConfig(d); replaceLicense(d);
  assert.equal(renewal(d).abort(op2), 'rolled_forward', 'lệnh báo lỗi nhưng giấy phép mới đã vào: không lùi giấy phép');
  assert.equal(read(d.files.license), 'LICENSE-NEW');
}

// ---- TC-06 (phía Node): giấy phép mới mang MST khác hồ sơ đang gia hạn → assertCompatible ném MST_MISMATCH TRƯỚC khi ghi; mô phỏng đúng thứ tự của main.js (begin → assertCompatible → abort) ----
{
  const c = setup();
  const licenseBefore = read(c.files.license), configBefore = read(c.files.config);
  const registryBefore = JSON.stringify(c.ws.list());
  const op = renewal(c).begin({ companyId: c.item.id, session: c.session });
  for (const other of [{ TenCty: 'Cty A', MST: '0100000002' }, { TenCty: 'Cty A', MST: '0999999999' }]) {
    assert.throws(() => c.ws.assertCompatible(c.item, other), (e) => e.code === 'MST_MISMATCH', 'MST khác bị từ chối: ' + other.MST);
  }
  assert.equal(c.ws.assertCompatible(c.item, { TenCty: 'Cty A đổi tên', MST: '0100000001' }), undefined, 'cùng MST (đổi tên) vẫn hợp lệ');
  assert.equal(read(c.files.license), licenseBefore, 'chưa ghi giấy phép khi MST sai');
  assert.equal(read(c.files.config), configBefore, 'chưa ghi cấu hình khi MST sai');
  assert.equal(renewal(c).abort(op), 'rolled_back', 'hủy sau khi từ chối: lùi sạch');
  assert.equal(read(c.files.license), licenseBefore);
  assert.equal(read(c.files.config), configBefore);
  assert.equal(fs.existsSync(c.files.pending(c.session)), false, 'file chờ được dọn');
  assert.equal(ops(c).some((o) => o.phase === 'COMMITTED' || o.phase === 'CLEANED'), false, 'không sinh giao dịch gia hạn thành công');
  assert.equal(ops(c)[0].phase, 'FAILED');
  assert.equal(JSON.stringify(c.ws.list()), registryBefore, 'danh mục công ty (MST, tên, databaseId) không đổi');
  assert(!/0100000002|0999999999/.test(JSON.stringify(ops(c))), 'nhật ký không chứa MST bị từ chối');
}

fs.rmSync(tmp, { recursive: true, force: true });
console.log('PASS: journal gia hạn — crash từng pha, giấy phép thật quyết định tiến/lùi, hoàn nguyên cấu hình, journal không đáng tin bị từ chối, không đụng file lạ.');
