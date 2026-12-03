// Journal giao dịch (V3.3 §11): crash từng pha tạo/gỡ/đăng ký lại, rollback/roll-forward, journal hỏng/ngoài phạm vi, replay.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createWorkspaces } = require('../workspaces');

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'hak-jrnl-')));
let n = 0;
const crashAt = (phase) => (current) => { if (current === phase) throw Object.assign(new Error('crash ' + phase), { crash: true }); };
function setup(onPhase) {
  const base = path.join(tmp, 'case' + ++n);
  const root = path.join(base, 'local'), defaultData = path.join(base, 'roaming'), docs = path.join(base, 'docs');
  fs.mkdirSync(defaultData, { recursive: true });
  const license = path.join(base, 'pending.lic'); fs.writeFileSync(license, 'LICENSE-' + n);
  const open = (hook) => createWorkspaces({ rootDir: root, defaultDataDir: defaultData, documentsDir: docs, onPhase: hook });
  return { base, root, docs, license, open, ws: open(onPhase) };
}
const company = (mst, ten = 'Cty ' + mst) => ({ TenCty: ten, MST: mst });
const files = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir).sort() : null);
const opsOf = (ws) => fs.readdirSync(ws.journal.dir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(path.join(ws.journal.dir, f), 'utf8')));

// ---- Thành công: đủ pha, registry commit cuối, confirm → CLEANED ----
{
  const phases = [];
  const c = setup((p) => phases.push(p));
  const target = path.join(c.docs, 'A');
  const made = c.ws.create({ folder: target, licenseFile: c.license, company: company('0100000001') });
  assert.equal(made.ok, true, made.error);
  assert.deepEqual(phases, ['PREPARED', 'STAGED', 'VERIFIED', 'COMMITTING', 'REGISTRY_COMMITTED', 'COMMITTED']);
  assert.deepEqual(files(target), ['hak-binding.json', 'license.haklic']);
  assert.equal(opsOf(c.ws)[0].phase, 'COMMITTED');
  c.ws.confirmCreate(made.operationId);
  assert.equal(opsOf(c.ws)[0].phase, 'CLEANED');
  assert.deepEqual(c.ws.recover(), { ok: true, results: [] }, 'không còn gì để phục hồi');
  assert.equal(JSON.stringify(opsOf(c.ws)).includes('LICENSE-'), false, 'journal không chứa nội dung giấy phép');
}

// ---- TC-13/58: crash TRƯỚC commit registry → rollback sạch, tạo lại cùng MST được ----
for (const phase of ['PREPARED', 'STAGED', 'VERIFIED', 'COMMITTING']) {
  const c = setup(crashAt(phase));
  const target = path.join(c.docs, 'B');
  assert.throws(() => c.ws.create({ folder: target, licenseFile: c.license, company: company('0100000002') }), (e) => e.crash);
  const after = c.open();
  const result = after.recover();
  assert.equal(result.ok, true, phase);
  assert.deepEqual(result.results.map((r) => r.outcome), ['rolled_back'], phase);
  assert.equal(after.list().items.some((i) => i.mst === '0100000002'), false, 'không có hồ sơ nửa vời: ' + phase);
  assert.equal(fs.existsSync(target), false, 'thư mục do giao dịch tạo đã dọn: ' + phase);
  assert.equal(fs.readFileSync(c.license, 'utf8'), 'LICENSE-' + n, 'file nguồn nguyên vẹn');
  const again = after.create({ folder: target, licenseFile: c.license, company: company('0100000002') });
  assert.equal(again.ok, true, 'tạo lại cùng MST sau rollback: ' + phase);
  after.confirmCreate(again.operationId);
  assert.deepEqual(after.recover().results, [], 'recover lặp lại không làm gì thêm (idempotent): ' + phase);
}

// ---- crash SAU commit registry (journal còn COMMITTING / COMMITTED) → roll-forward, giữ dữ liệu ----
for (const phase of ['REGISTRY_COMMITTED', 'COMMITTED']) {
  const c = setup(crashAt(phase));
  const target = path.join(c.docs, 'C');
  assert.throws(() => c.ws.create({ folder: target, licenseFile: c.license, company: company('0100000003') }), (e) => e.crash);
  const after = c.open();
  const result = after.recover();
  assert.deepEqual(result.results.map((r) => r.outcome), ['rolled_forward'], phase);
  const item = after.list().items.find((i) => i.mst === '0100000003');
  assert.ok(item, 'hồ sơ được giữ: ' + phase);
  assert.deepEqual(files(target), ['hak-binding.json', 'license.haklic']);
  assert.equal(JSON.parse(fs.readFileSync(path.join(target, 'hak-binding.json'), 'utf8')).databaseId, item.databaseId, 'binding khớp registry');
  assert.deepEqual(after.recover().results, []);
}

// ---- Rollback không xóa file lạ: file của người dùng, license bị sửa → giữ nguyên, RECOVERY_REQUIRED ----
{
  const c = setup(crashAt('VERIFIED'));
  const target = path.join(c.docs, 'D');
  assert.throws(() => c.ws.create({ folder: target, licenseFile: c.license, company: company('0100000004') }), (e) => e.crash);
  fs.writeFileSync(path.join(target, 'cua-nguoi-dung.txt'), 'giữ');
  const after = c.open();
  const result = after.recover();
  assert.equal(result.ok, true, 'file lạ không chặn rollback phần của giao dịch');
  assert.deepEqual(files(target), ['cua-nguoi-dung.txt'], 'chỉ xóa file của giao dịch, giữ file người dùng');

  const d = setup(crashAt('VERIFIED'));
  const t2 = path.join(d.docs, 'D2');
  assert.throws(() => d.ws.create({ folder: t2, licenseFile: d.license, company: company('0100000005') }), (e) => e.crash);
  fs.writeFileSync(path.join(t2, 'license.haklic'), 'DA-BI-SUA');
  const out = d.open().recover();
  assert.equal(out.ok, false);
  assert.equal(out.code, 'RECOVERY_REQUIRED');
  assert.equal(fs.readFileSync(path.join(t2, 'license.haklic'), 'utf8'), 'DA-BI-SUA', 'không xóa file đã bị sửa');
  assert.equal(d.open().recover().ok, false, 'fail closed: lần khởi động sau vẫn báo');
}

// ---- TC-68: journal hỏng / quá giới hạn / sai id / đường dẫn ngoài phạm vi → fail closed, không đụng dữ liệu ----
{
  const c = setup();
  const keep = path.join(c.docs, 'KEEP');
  assert.equal(c.ws.create({ folder: keep, licenseFile: c.license, company: company('0100000006') }).ok, true);
  const dir = c.ws.journal.dir;
  const sentinel = JSON.stringify(opsOf(c.ws));
  for (const [name, content] of [['rac.json', '{không phải json'], ['x'.repeat(8) + '.json', 'x'.repeat(70000)],
    ['11111111-1111-4111-8111-111111111111.json', JSON.stringify({ operationId: 'khac', type: 'CREATE_COMPANY' })]]) {
    fs.writeFileSync(path.join(dir, name), content);
    const out = c.open().recover();
    assert.equal(out.ok, false, name);
    assert.equal(out.code, 'RECOVERY_REQUIRED');
    assert.equal(fs.readFileSync(path.join(dir, name), 'utf8'), content, 'giữ bằng chứng');
    fs.rmSync(path.join(dir, name));
  }
  assert.equal(JSON.stringify(opsOf(c.ws)), sentinel, 'journal hợp lệ không bị đổi');
  assert.equal(c.open().recover().ok, true);

  // Giao dịch giả trỏ vào thư mục của hồ sơ khác: từ chối xóa.
  const op = c.ws.journal.begin('CREATE_COMPANY', {
    identity: { companyId: 'co-gia', databaseId: 'db-gia', mst: '0100000099' },
    target: { dataDir: keep, createdDir: true }, details: { licenseSha256: 'x' },
  });
  const out = c.open().recover();
  assert.equal(out.ok, false);
  assert.deepEqual(files(keep), ['hak-binding.json', 'license.haklic'], 'dữ liệu hồ sơ khác nguyên vẹn');
  assert.equal(c.open().list().items.length, 1, 'registry không bị đụng (chỉ hồ sơ KEEP)');
  fs.rmSync(path.join(c.ws.journal.dir, op.operationId + '.json'));
  // Đường dẫn chứa '..' / tương đối trong journal cũng bị từ chối.
  const bad = c.ws.journal.begin('CREATE_COMPANY', {
    identity: { companyId: 'co-gia2', databaseId: 'db-gia2', mst: '0100000098' }, target: { dataDir: keep + path.sep + '..' + path.sep + 'KEEP', createdDir: true }, details: {},
  });
  assert.equal(c.open().recover().ok, false);
  assert.deepEqual(files(keep), ['hak-binding.json', 'license.haklic']);
  fs.rmSync(path.join(c.ws.journal.dir, bad.operationId + '.json'));
}

// ---- abortCreate: hoàn tác hồ sơ vừa tạo (giấy phép trong thư mục mới không khớp) ----
{
  const c = setup();
  const target = path.join(c.docs, 'E');
  const made = c.ws.create({ folder: target, licenseFile: c.license, company: company('0100000007') });
  assert.equal(c.ws.abortCreate(made.operationId), 'rolled_back');
  assert.equal(fs.existsSync(target), false);
  assert.equal(c.ws.list().items.some((i) => i.mst === '0100000007'), false);
  assert.equal(c.ws.create({ folder: target, licenseFile: c.license, company: company('0100000007') }).ok, true, 'không để tombstone chặn MST');
}

// ---- MST trùng/sai: từ chối trước mọi tác dụng phụ (không journal, không thư mục) ----
{
  const c = setup();
  assert.equal(c.ws.create({ folder: path.join(c.docs, 'F'), licenseFile: c.license, company: company('0100000008') }).ok, true);
  const before = opsOf(c.ws).length;
  const dup = c.ws.create({ folder: path.join(c.docs, 'F2'), licenseFile: c.license, company: company('0100000008') });
  assert.equal(dup.code, 'DUPLICATE_MST');
  const bad = c.ws.create({ folder: path.join(c.docs, 'F3'), licenseFile: c.license, company: company('sai') });
  assert.equal(bad.code, 'INVALID_MST');
  assert.equal(opsOf(c.ws).length, before, 'không tạo journal');
  assert.equal(fs.existsSync(path.join(c.docs, 'F2')) || fs.existsSync(path.join(c.docs, 'F3')), false);
}

// ---- Gỡ / đăng ký lại theo giao dịch; crash từng pha ----
for (const [phase, expectRemoved, outcome] of [['COMMITTING', false, 'rolled_back'], ['REGISTRY_COMMITTED', true, 'rolled_forward']]) {
  const c = setup();
  const dir = path.join(c.docs, 'G');
  const made = c.ws.create({ folder: dir, licenseFile: c.license, company: company('0100000009') });
  c.ws.confirmCreate(made.operationId);
  fs.writeFileSync(path.join(dir, 'du-lieu.txt'), 'giữ');
  const crashing = c.open(crashAt(phase));
  assert.throws(() => crashing.removeCompany(made.entry.id, { confirmMst: '0100000009' }), (e) => e.crash);
  const after = c.open();
  assert.deepEqual(after.recover().results.map((r) => r.outcome), [outcome], phase);
  assert.equal(after.registry.snapshot().removed.length, expectRemoved ? 1 : 0, phase);
  assert.equal(fs.readFileSync(path.join(dir, 'du-lieu.txt'), 'utf8'), 'giữ', 'gỡ không xóa dữ liệu');
}
{
  const c = setup();
  const dir = path.join(c.docs, 'H');
  const made = c.ws.create({ folder: dir, licenseFile: c.license, company: company('0100000010') });
  c.ws.confirmCreate(made.operationId);
  assert.throws(() => c.ws.removeCompany(made.entry.id, { confirmMst: '0999999999' }), (e) => e.code === 'MST_MISMATCH');
  assert.equal(c.ws.registry.snapshot().items.some((i) => i.id === made.entry.id), true, 'sai MST: không gỡ');
  assert.equal(opsOf(c.ws).filter((o) => o.phase === 'FAILED').length, 1, 'giao dịch hỏng được đóng FAILED');
  c.ws.removeCompany(made.entry.id, { confirmMst: '0100000010' });
  assert.equal(c.ws.create({ folder: path.join(c.docs, 'H2'), licenseFile: c.license, company: company('0100000010') }).code, 'DUPLICATE_MST', 'tombstone giữ MST');
  // reattach: crash trước/sau commit
  const crashPre = c.open(crashAt('COMMITTING'));
  assert.throws(() => crashPre.reattachCompany(made.entry.id), (e) => e.crash);
  assert.deepEqual(c.open().recover().results.map((r) => r.outcome), ['rolled_back']);
  assert.equal(c.open().registry.snapshot().removed.length, 1);
  const crashPost = c.open(crashAt('REGISTRY_COMMITTED'));
  assert.throws(() => crashPost.reattachCompany(made.entry.id), (e) => e.crash);
  assert.deepEqual(c.open().recover().results.map((r) => r.outcome), ['rolled_forward']);
  const state = c.open().registry.snapshot();
  assert.deepEqual([state.items.some((i) => i.id === made.entry.id), state.removed.length], [true, 0]);
  assert.equal(state.items.find((i) => i.id === made.entry.id).databaseId, made.entry.databaseId, 'giữ identity');
}

// ---- Tìm lại thư mục dữ liệu bị di chuyển (RELINK_COMPANY) ----
{
  const c = setup();
  const dir = path.join(c.docs, 'R');
  const made = c.ws.create({ folder: dir, licenseFile: c.license, company: company('0100000020') });
  c.ws.confirmCreate(made.operationId);
  fs.writeFileSync(path.join(dir, 'du-lieu.txt'), 'giữ');
  const moved = path.join(c.base, 'o-moi', 'R-chuyen');
  fs.mkdirSync(path.dirname(moved), { recursive: true });
  fs.renameSync(dir, moved);   // người dùng di chuyển thư mục
  assert.equal(c.ws.list().items.find((i) => i.id === made.entry.id).missing, true, 'thư mục cũ mất: đánh dấu thiếu');
  // Thư mục sai (không có file định danh) hoặc thuộc công ty khác bị từ chối, danh mục không đổi.
  const empty = path.join(c.base, 'o-moi', 'trong'); fs.mkdirSync(empty);
  assert.throws(() => c.ws.relinkCompany(made.entry.id, empty), (e) => e.code === 'BINDING_UNVERIFIED');
  const other = c.ws.create({ folder: path.join(c.docs, 'R2'), licenseFile: c.license, company: company('0100000021') });
  c.ws.confirmCreate(other.operationId);
  assert.throws(() => c.ws.relinkCompany(made.entry.id, path.join(c.docs, 'R2')), (e) => ['BINDING_MISMATCH', 'DATA_DIR_CONFLICT'].includes(e.code), 'dữ liệu công ty khác bị từ chối');
  assert.equal(c.ws.registry.snapshot().items.find((i) => i.id === made.entry.id).dataDir, dir, 'sai thư mục: danh mục giữ nguyên');
  // Đúng thư mục: crash trước/sau commit rồi phục hồi; cuối cùng thành công, giữ nguyên identity và dữ liệu.
  const crashPre = c.open(crashAt('COMMITTING'));
  assert.throws(() => crashPre.relinkCompany(made.entry.id, moved), (e) => e.crash);
  assert.deepEqual(c.open().recover().results.map((r) => r.outcome), ['rolled_back']);
  assert.equal(c.open().registry.snapshot().items.find((i) => i.id === made.entry.id).dataDir, dir);
  const crashPost = c.open(crashAt('REGISTRY_COMMITTED'));
  assert.throws(() => crashPost.relinkCompany(made.entry.id, moved), (e) => e.crash);
  assert.deepEqual(c.open().recover().results.map((r) => r.outcome), ['rolled_forward']);
  const item = c.open().registry.snapshot().items.find((i) => i.id === made.entry.id);
  assert.deepEqual([item.dataDir, item.databaseId, item.mst], [moved, made.entry.databaseId, made.entry.mst]);
  assert.equal(c.ws.list().items.find((i) => i.id === made.entry.id).missing, false);
  assert.equal(fs.readFileSync(path.join(moved, 'du-lieu.txt'), 'utf8'), 'giữ');
  assert.equal(c.open().verifyBinding(item).state, 'verified');
}
// ---- Gắn MST cho dữ liệu legacy (BIND_LEGACY_MST): crash giữa chừng hoàn nguyên đúng cấu hình cũ; registry đã ghi MST thì tiến tới ----
{
  const c = setup();
  const dataDir = path.join(c.base, 'roaming');
  const config = path.join(dataDir, 'company-config.json');
  fs.writeFileSync(config, JSON.stringify({ TenCty: 'Cty cũ', MST: '' }));
  const op = c.ws.beginLegacyBind({ companyId: 'default', mst: '0100000030', dataDir, evidence: 'ten+dia chi' });
  fs.writeFileSync(config, JSON.stringify({ TenCty: 'Cty cũ', MST: '0100000030' }));   // đã đổi cấu hình rồi bị ngắt trước khi ghi registry
  const result = c.open().recover();
  assert.deepEqual(result.results.map((r) => r.outcome), ['rolled_back']);
  assert.equal(JSON.parse(fs.readFileSync(config, 'utf8')).MST, '', 'cấu hình cũ được hoàn nguyên');
  assert.equal(opsOf(c.ws).find((o) => o.operationId === op.operationId).phase, 'FAILED');
  // Registry đã ghi MST (ngắt sau commit): tiến tới, giữ cấu hình mới.
  const second = setup();
  const dir2 = path.join(second.docs, 'L');
  const made = second.ws.create({ folder: dir2, licenseFile: second.license, company: company('0100000031') }); second.ws.confirmCreate(made.operationId);
  const op2 = second.ws.beginLegacyBind({ companyId: made.entry.id, mst: '0100000031', dataDir: dir2, evidence: 'x' });
  fs.writeFileSync(path.join(dir2, 'company-config.json'), '{"MST":"0100000031"}');
  assert.deepEqual(second.open().recover().results.map((r) => r.outcome), ['rolled_forward']);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir2, 'company-config.json'), 'utf8')).MST, '0100000031');
  assert.equal(opsOf(second.ws).find((o) => o.operationId === op2.operationId).phase, 'CLEANED');
  // Hoàn tất bình thường.
  const third = setup();
  fs.writeFileSync(path.join(third.base, 'roaming', 'company-config.json'), '{"MST":""}');
  const op3 = third.ws.beginLegacyBind({ companyId: 'default', mst: '0100000032', dataDir: path.join(third.base, 'roaming') });
  third.ws.finishLegacyBind(op3);
  assert.equal(opsOf(third.ws).find((o) => o.operationId === op3.operationId).phase, 'CLEANED');
  assert.deepEqual(third.ws.recover(), { ok: true, results: [] });
}

function injectDiskFault(method, code, matches, test) {
  const original = fs[method];
  let hits = 0;
  fs[method] = function (...args) {
    if (matches(args)) {
      hits++;
      // Mô phỏng ghi dở thực tế trước khi hệ điều hành báo hết dung lượng/lỗi ghi.
      if (method === 'writeFileSync') original.call(this, args[0], args[1].slice(0, 5));
      throw Object.assign(new Error('Injected ' + code + ' in ' + method), { code });
    }
    return original.apply(this, args);
  };
  try { test(); } finally { fs[method] = original; }
  assert.ok(hits > 0, 'fault did not hit ' + method + '/' + code);
}

for (const code of ['ENOSPC', 'EIO', 'EACCES']) {
  // Không có ảnh chụp bền thì không đổi hồ sơ. Kể cả lỗi ghi dở, tệp/dữ liệu gốc phải còn đúng byte.
  for (const boundary of ['journal', 'snapshot', 'cutover-marker']) {
    const c = setup();
    const dataDir = path.join(c.base, 'roaming');
    const config = path.join(dataDir, 'company-config.json');
    const old = Buffer.from('{"TenCty":"Công ty cũ","MST":""}\r\n');
    fs.writeFileSync(config, old);
    const bind = () => c.ws.beginLegacyBind({ companyId: 'default', mst: '0100000040', dataDir });
    if (boundary === 'journal') {
      injectDiskFault('writeFileSync', code, ([fd, data]) =>
        typeof fd === 'number' && typeof data === 'string' && data.includes('"type": "BIND_LEGACY_MST"'),
      () => assert.throws(bind, { code }));
    } else {
      injectDiskFault('renameSync', code, ([from, to]) => boundary === 'snapshot'
        ? path.basename(to) === 'company-config.json' && to.startsWith(c.ws.journal.dir + path.sep)
        : to.startsWith(c.ws.journal.dir + path.sep) && path.extname(to) === '.json' &&
          JSON.parse(fs.readFileSync(from, 'utf8')).phase === 'COMMITTING',
      () => assert.throws(bind, { code }));
    }
    assert.deepEqual(fs.readFileSync(config), old, code + '/' + boundary);
    assert.equal(fs.readdirSync(c.ws.journal.dir).filter((name) => name.includes('.tmp-')).length, 0);
    assert.equal(c.open().recover().ok, true);
    assert.deepEqual(fs.readFileSync(config), old, 'pre-cutover replay must not overwrite the live configuration');
    assert.deepEqual(c.open().recover().results, []);
  }

  // Migration v1 và cắt chuyển v2: lỗi khi công bố danh mục mới không đụng tệp nguồn hoặc kho nghiệp vụ.
  {
    const c = setup();
    const dataDir = path.join(c.base, 'roaming');
    const business = path.join(dataDir, 'business.json');
    const original = Buffer.from('{"records":[{"tons":10.125},{"tons":20.625}],"total":30.75}');
    fs.writeFileSync(business, original);
    fs.mkdirSync(c.root, { recursive: true });
    const legacy = path.join(c.root, 'workspaces.json');
    const v2 = path.join(c.root, 'companies.json');
    const legacyData = Buffer.from(JSON.stringify({ lastId: 'default', items: [
      { id: 'default', name: 'Công ty cũ', mst: '0100000041', dataDir, licenseDir: c.root },
    ] }));
    fs.writeFileSync(legacy, legacyData);
    injectDiskFault('renameSync', code, ([, to]) => to === v2,
      () => assert.throws(() => c.ws.registry.snapshot(), { code }));
    assert.equal(fs.existsSync(v2), false);
    assert.deepEqual(fs.readFileSync(legacy), legacyData);
    assert.deepEqual(fs.readFileSync(business), original);
    assert.equal(fs.readdirSync(c.root).some((name) => name.includes('.tmp-')), false);
    const migrated = c.open().registry.snapshot();
    assert.equal(migrated.items.length, 1);
    assert.equal(migrated.items[0].dataDir, dataDir);
    const before = fs.readFileSync(v2);
    injectDiskFault('readFileSync', code, ([target]) => target === v2,
      () => assert.throws(() => c.ws.registry.snapshot(), { code }));
    assert.deepEqual(fs.readFileSync(v2), before);
    assert.deepEqual(fs.readFileSync(legacy), legacyData);
  }

  // Lỗi ở cutover danh mục sau staging: giấy phép nguồn không mất, không để công ty trắng trong danh mục.
  {
    const c = setup();
    const folder = path.join(c.docs, 'Target');
    const src = fs.readFileSync(c.license);
    const v2 = path.join(c.root, 'companies.json');
    injectDiskFault('renameSync', code, ([, to]) => to === v2, () => {
      const result = c.ws.create({ folder, licenseFile: c.license, company: company('0100000042') });
      assert.equal(result.ok, false, result.error);
    });
    assert.deepEqual(fs.readFileSync(c.license), src);
    assert.equal(fs.existsSync(v2), false);
    assert.equal(fs.existsSync(folder), false);
    assert.deepEqual(c.open().recover().results, []);
  }

  // Rollback gia hạn bị lỗi tiếp: giữ bản chụp và giấy phép gốc, báo RECOVERY_REQUIRED, rồi thử lại được.
  {
    const c = setup();
    const made = c.ws.create({ folder: path.join(c.docs, 'Renew'), licenseFile: c.license, company: company('0100000043') });
    assert.equal(made.ok, true, made.error);
    c.ws.confirmCreate(made.operationId);
    const config = path.join(made.entry.dataDir, 'company-config.json');
    const license = path.join(made.entry.licenseDir, 'license.haklic');
    const session = 'b'.repeat(32);
    const pending = license + '.pending-' + session;
    const oldConfig = Buffer.from('{"TenCty":"Công ty cũ","MST":"0100000043"}\r\n');
    const newConfig = Buffer.from('{"TenCty":"Mới"}');
    const oldLicense = fs.readFileSync(license);
    fs.writeFileSync(config, oldConfig);
    fs.writeFileSync(pending, 'NEW-LICENSE');
    const op = c.ws.renewal.begin({ companyId: made.entry.id, session });
    assert.equal(c.ws.renewal.advance(op, 'COMMITTING').phase, 'COMMITTING');
    fs.writeFileSync(config, newConfig);
    injectDiskFault('renameSync', code, ([, to]) => to === config, () => {
      const result = c.open().recover();
      assert.equal(result.ok, false);
      assert.equal(result.code, 'RECOVERY_REQUIRED');
      assert.equal(result.results[0].outcome, 'recovery_required');
    });
    assert.deepEqual(fs.readFileSync(config), newConfig);
    assert.deepEqual(fs.readFileSync(license), oldLicense);
    assert.deepEqual(fs.readFileSync(path.join(c.ws.journal.filesDir(op), 'company-config.json')), oldConfig);
    assert.equal(fs.readFileSync(pending, 'utf8'), 'NEW-LICENSE');
    assert.deepEqual(c.open().recover().results.map((result) => result.outcome), ['rolled_back']);
    assert.deepEqual(fs.readFileSync(config), oldConfig);
    assert.deepEqual(fs.readFileSync(license), oldLicense);
    assert.equal(fs.existsSync(pending), false);
    assert.deepEqual(c.open().recover().results, []);
  }
}

fs.rmSync(tmp, { recursive: true, force: true });
console.log('PASS: journal — crash/replay and 21 ENOSPC/EIO/EACCES cases across journal writes, staging, v1 migration, cutover and rollback.');
