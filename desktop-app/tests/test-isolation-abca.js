'use strict';
// Cách ly ba công ty A→B→C→A ở tầng mã (module thật: workspaces, backup-folder, forestry-export, authz, task-registry), dữ liệu KHÁC NHAU từng công ty.
// Mỗi "phiên" mô phỏng một tiến trình mới của sản phẩm (userData, thư mục tạm, authz, sổ tác vụ riêng). Kiểm:
//   1) dữ liệu nghiệp vụ, tài khoản, cache, bản nháp, tệp tạm, sao lưu, báo cáo xuất, giấy phép của công ty X KHÔNG xuất hiện trong thư mục sở hữu của công ty khác
//      (quét toàn bộ cây thư mục theo dấu riêng của từng công ty, cả khi lồng vào JSON/base64);
//   2) token phiên (sessionId): phiên của công ty khác/phiên cũ không dùng được; phiên mới sau mỗi lần quay lại có token mới;
//   3) chuyển công ty KHI đang xuất báo cáo / ghi sao lưu nền: chờ, hủy đổi, ghi muộn của A vẫn chỉ vào A, tệp tạm mồ côi của A không bị B dọn.
// Giới hạn: cache/bản nháp của renderer (Local Storage, IndexedDB) được mô phỏng bằng tệp trong userData; cách ly thật của renderer do
// app/tests/e2e-three-companies.mjs kiểm trên Electron thật (CI Windows). Chạy: node desktop-app/tests/test-isolation-abca.js
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createWorkspaces } = require('../workspaces');
const { createBackupFolder } = require('../backup-folder.js');
const { createForestryExport, sweepOrphanParts } = require('../forestry-export.js');
const { createAuthz } = require('../authz.js');
const { createTaskRegistry, decideSwitch } = require('../task-registry');

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'hak-abca-')));
const root = path.join(tmp, 'local'), defaultData = path.join(tmp, 'roaming'), docs = path.join(tmp, 'docs');
fs.mkdirSync(defaultData, { recursive: true });
const ws = createWorkspaces({ rootDir: root, defaultDataDir: defaultData, documentsDir: docs });
const KEYS = ['A', 'B', 'C'];
const MST = { A: '0401000001', B: '0401000002', C: '0401000003' };
// Dấu riêng của từng công ty: ngẫu nhiên mỗi lần chạy và đủ dài để không trùng ngẫu nhiên; không chứa trong danh mục (danh mục chỉ giữ tên/MST).
const nonce = crypto.randomBytes(6).toString('hex');
const canary = Object.fromEntries(KEYS.map((k) => [k, 'CANARY-' + k + '-' + nonce]));
const entry = {};
for (const k of KEYS) {
  const license = path.join(tmp, 'pending-' + k + '.lic');
  fs.writeFileSync(license, 'LICENSE-' + canary[k]);
  const made = ws.create({ folder: path.join(docs, k), licenseFile: license, company: { TenCty: 'Cong ty ' + k + ' (gia)', MST: MST[k] } });
  assert.equal(made.ok, true, k + ': ' + made.error);
  entry[k] = made.entry;
  fs.rmSync(license); // tệp nguồn của người dùng nằm ngoài các thư mục sở hữu: bỏ để phép quét không coi là rò
}

// Thư mục SỞ HỮU của từng công ty: dữ liệu (= userData), sao lưu, báo cáo xuất, thư mục tạm của tiến trình.
const owned = (k) => ({ data: path.join(docs, k), backup: path.join(tmp, 'bk-' + k), exportDir: path.join(tmp, 'xuat-' + k), temp: path.join(tmp, 'temp-' + k) });
for (const k of KEYS) { const o = owned(k); for (const d of [o.backup, o.exportDir, o.temp]) fs.mkdirSync(d); }
const ownerOf = (file) => KEYS.find((k) => Object.values(owned(k)).some((d) => file === d || file.startsWith(d + path.sep))) || null;

// Mỗi công ty có dữ liệu nghiệp vụ, tài khoản, cache, bản nháp RIÊNG (nội dung chứa dấu công ty đó), kể cả dạng base64 như khi nhúng vào bản sao lưu.
const b64 = (text) => Buffer.from(text, 'utf8').toString('base64');
function seedCompany(k) {
  const d = owned(k).data, c = canary[k];
  const write = (rel, content) => { const f = path.join(d, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, content); };
  write('Local Storage/leveldb/000003.log', 'nghiep-vu ' + c + ' tong=' + (1000 + k.charCodeAt(0)));
  write('IndexedDB/file__0.indexeddb.leveldb/000005.ldb', 'khoan-vay ' + c);
  write('account.hakaccount', JSON.stringify({ users: [{ name: 'admin-' + k, secretRef: c }] }));
  write('Cache/Cache_Data/f_000001', 'cache-sheets ' + c);
  write('draft.json', JSON.stringify({ form: 'khoanvay', unsaved: 'ban-nhap ' + c }));
  write('company-config.json', JSON.stringify({ TenCty: 'Cong ty ' + k + ' (gia)', MST: MST[k], note: c }));
}
for (const k of KEYS) seedCompany(k);

// Quét toàn bộ cây thư mục: tệp nào chứa dấu của công ty X (dạng thô hoặc base64, hoặc cả hai) phải nằm trong thư mục sở hữu của X.
function walk(dir, out = []) {
  for (const name of fs.readdirSync(dir)) {
    const f = path.join(dir, name);
    const st = fs.lstatSync(f);
    if (st.isDirectory()) walk(f, out); else if (st.isFile()) out.push(f);
  }
  return out;
}
function assertIsolated(label) {
  const files = walk(tmp);
  for (const file of files) {
    const text = fs.readFileSync(file).toString('latin1');
    for (const k of KEYS) {
      // Dạng thô, hex, và base64 ở ba độ lệch byte (khi nhúng vào nội dung khác).
      const forms = [canary[k], Buffer.from(canary[k], 'utf8').toString('hex'), ...[0, 1, 2].map((shift) => b64('x'.repeat(shift) + canary[k]).slice(4, -4))];
      if (!forms.some((f) => f.length > 8 && text.includes(f))) continue;
      const rel = path.relative(tmp, file);
      const own = ownerOf(file);
      assert.equal(own, k, label + ': dấu công ty ' + k + ' xuất hiện ở ' + rel + ' (thuộc ' + (own || 'không công ty nào') + ')');
    }
  }
}
// Băm từng thư mục sở hữu để bắt "ghi nhầm vào công ty khác" (nội dung đổi dù không chứa dấu).
const tree = (d) => walk(d).sort().map((f) => path.relative(d, f) + ':' + crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex')).join('\n');
const treeOf = (k) => Object.values(owned(k)).map(tree).join('\n--\n');
const snapAll = () => Object.fromEntries(KEYS.map((k) => [k, treeOf(k)]));
const bytes = (t) => new TextEncoder().encode(t);
const NAME = 'BaoCaoNgay_Backup_2026-12-01.json';

/** Một phiên = một tiến trình mới của công ty k. */
function openSession(k, role = 'admin') {
  const e = entry[k], o = owned(k);
  ws.setLast(e.id);
  const id = { productId: 'com.hakgroup.baocaongay', companyId: e.id, name: 'Cong ty ' + k + ' (gia)', mst: MST[k], databaseId: e.databaseId, appVersion: '2.7.1' };
  const authz = createAuthz();
  const sessionId = authz.openSession({ mode: 'account', role, actorId: 'admin-' + k, companyId: e.id });
  const tasks = createTaskRegistry();
  const dialogFor = (dir) => ({ showOpenDialog: async () => ({ canceled: false, filePaths: [dir] }), showMessageBox: async () => ({ response: 0 }) });
  const backup = createBackupFolder({ dialog: dialogFor(o.backup), getWindow: () => null, userDataDir: o.data, identity: () => id, audit: () => {}, installAuth: async () => false });
  const exporter = createForestryExport({ dialog: dialogFor(o.exportDir), getWindow: () => null, userDataDir: o.data,
    validateFolder: (dir) => ws.registry.checkBackupFolder(e.id, dir, { persist: false }) });
  // Tệp tạm của tiến trình (như hak-ps-/hak-nw- trong main.js) nằm trong thư mục tạm riêng của phiên.
  const tempDir = fs.mkdtempSync(path.join(o.temp, 'hak-ps-'));
  fs.writeFileSync(path.join(tempDir, 'scratch.bin'), 'tam ' + canary[k]);
  return { k, e, id, authz, sessionId, tasks, backup, exporter, tempDir, dirty: false };
}
function closeSession(s) { s.authz.revoke('CLOSED'); fs.rmSync(s.tempDir, { recursive: true, force: true }); }
const ask = (answers, log = []) => async (q) => { log.push(q.kind); return answers.shift(); };

(async () => {
  const baseline = snapAll();
  assertIsolated('ban đầu');
  // Đối chứng: phép quét PHẢI bắt được rò rỉ (dấu của A nằm trong thư mục sao lưu/tạm/dữ liệu của B, thô hoặc base64), nếu không các khẳng định bên dưới vô nghĩa.
  for (const [where, content] of [[owned('B').backup, canary.A], [owned('B').temp, b64('xx' + canary.A)], [owned('C').data, 'x' + canary.A + 'y']]) {
    const leak = path.join(where, 'ro-ri.tmp'); fs.writeFileSync(leak, content);
    assert.throws(() => assertIsolated('đối chứng'), /dấu công ty A xuất hiện/, 'phép quét phải bắt rò rỉ');
    fs.rmSync(leak);
  }
  assert.equal(snapAll().B, baseline.B, 'đối chứng dọn sạch');
  const tokens = {};

  // ===== Vòng A→B→C→A, mỗi bước công ty làm việc thật rồi đóng phiên. =====
  const work = async (s, label) => {
    // Tác vụ thật: sao lưu (kèm dấu công ty trong nội dung), xuất báo cáo, ghi dữ liệu.
    const before = snapAll();
    assert.equal((await s.authz.authorize(s.sessionId, 'data.write')).ok, true, label + ': ghi dữ liệu được phép');
    await s.backup.choose();
    const saved = await s.backup.save({ name: NAME, bytes: bytes(JSON.stringify({ data: 'sao-luu ' + canary[s.k], rows: [s.k, 1, 2, 3] })) });
    assert.equal(saved.ok, true, label + ': sao lưu');
    assert.equal((await s.exporter.choose()).ok, true);
    for (const format of ['xlsx', 'docx', 'pdf']) {
      const out = await s.exporter.save({ from: '2026-11-01', to: '2026-11-30', format, bytes: bytes('bao-cao-' + format + ' ' + canary[s.k]) });
      assert.equal(out.ok, true, label + ': xuất ' + format);
      assert.equal(ownerOf(out.destination), s.k, label + ': báo cáo ' + format + ' vào thư mục xuất của chính công ty');
    }
    fs.writeFileSync(path.join(owned(s.k).data, 'draft.json'), JSON.stringify({ form: 'khoanvay', unsaved: 'ban-nhap-moi ' + canary[s.k] }));
    const after = snapAll();
    for (const other of KEYS.filter((x) => x !== s.k)) assert.equal(after[other], before[other], label + ': việc của ' + s.k + ' không đụng ' + other);
    assert.notEqual(after[s.k], before[s.k]);
    assertIsolated(label);
  };

  const sessions = [];
  for (const [index, k] of ['A', 'B', 'C', 'A'].entries()) {
    const s = openSession(k, index === 1 ? 'entry' : 'admin');
    sessions.push(s);
    // Token: mỗi phiên token riêng, không trùng bất kỳ phiên nào trước đó (kể cả quay lại A).
    for (const prev of sessions.slice(0, -1)) {
      assert.notEqual(s.sessionId, prev.sessionId, 'token phiên mới khác mọi phiên trước');
      // Token cũ/khác công ty bị từ chối trên authz của phiên hiện tại (không "mượn" quyền).
      assert.equal(s.authz.can(prev.sessionId, 'report.view'), false, k + ': token phiên ' + prev.k + ' không dùng được');
      const denied = await s.authz.authorize(prev.sessionId, 'data.write');
      assert.equal(denied.ok, false); assert.equal(denied.code, 'AUTH_REQUIRED');
    }
    assert.equal(s.authz.current().companyId, entry[k].id, 'phiên gắn đúng công ty');
    if (index === 1) assert.equal((await s.authz.authorize(s.sessionId, 'data.write')).ok, true, 'Entry ghi được');
    if (index === 1) assert.equal((await s.authz.authorize(s.sessionId, 'data.restore')).ok, false, 'vai trò B không thừa hưởng quyền admin của A');
    if (index === 3) assert.equal(s.authz.current().role, 'admin', 'A quay lại: vai trò theo phiên mới, không nhớ vai trò Entry của B');
    tokens[k + index] = s.sessionId;
    await work(s, 'phiên ' + (index + 1) + ' (' + k + ')');
    // Phiên đóng: token cũ không còn hiệu lực; thư mục tạm của phiên đã dọn, không còn dấu của công ty đó ngoài thư mục sở hữu.
    closeSession(s);
    assert.equal(s.authz.can(s.sessionId, 'report.view'), false, 'token phiên đã đóng bị thu hồi');
    assert.equal(fs.existsSync(s.tempDir), false, 'thư mục tạm của phiên đã dọn');
    assert.equal(walk(owned(k).temp).length, 0, 'không còn tệp tạm của ' + k);
  }
  assert.equal(new Set(Object.values(tokens)).size, 4, 'bốn phiên, bốn token khác nhau');

  // Sau vòng: A quay lại thấy đúng dữ liệu của A (cả nháp mới), B/C giữ nguyên dữ liệu riêng; không dấu nào lẫn.
  assert.match(fs.readFileSync(path.join(owned('A').data, 'draft.json'), 'utf8'), new RegExp('ban-nhap-moi ' + canary.A));
  assert.equal(fs.readFileSync(path.join(owned('A').data, 'license.haklic'), 'utf8'), 'LICENSE-' + canary.A, 'giấy phép của A nguyên vẹn');
  for (const k of KEYS) {
    assert.equal(fs.readFileSync(path.join(owned(k).data, 'license.haklic'), 'utf8'), 'LICENSE-' + canary[k], k + ': giấy phép riêng');
    assert.match(fs.readFileSync(path.join(owned(k).data, 'account.hakaccount'), 'utf8'), new RegExp('admin-' + k + '.*' + canary[k]), k + ': tài khoản riêng');
    assert.match(fs.readFileSync(path.join(owned(k).data, 'Cache/Cache_Data/f_000001'), 'utf8'), new RegExp(canary[k]), k + ': cache riêng');
    const files = fs.readdirSync(owned(k).exportDir).filter((n) => /\.(xlsx|docx|pdf)$/.test(n));
    assert.equal(files.length, k === 'A' ? 6 : 3, k + ': số báo cáo xuất (A làm việc hai phiên: lần hai thêm "(2)", không ghi đè)');
  }
  assertIsolated('sau vòng A→B→C→A');
  assert.equal(walk(owned('A').exportDir).filter((f) => /\(2\)\.(xlsx|docx|pdf)$/.test(f)).length, 3, 'A xuất lần hai: thêm số, không ghi đè');
  for (const k of KEYS) assert.equal(walk(owned(k).exportDir).filter((f) => path.basename(f).startsWith('.')).length, 0, k + ': không còn tệp .part');

  // Xuất/sao lưu qua thư mục của công ty khác bị từ chối: B không chọn được thư mục xuất/sao lưu của A hay dữ liệu của A.
  {
    const s = openSession('B');
    const pick = (dir) => ({ showOpenDialog: async () => ({ canceled: false, filePaths: [dir] }) });
    for (const target of [owned('A').data, path.join(owned('A').data, 'Cache')]) {
      const x = createForestryExport({ dialog: pick(target), getWindow: () => null, userDataDir: path.join(tmp, 'ud-x'),
        validateFolder: (dir) => ws.registry.checkBackupFolder(entry.B.id, dir, { persist: false }) });
      fs.mkdirSync(path.join(tmp, 'ud-x'), { recursive: true });
      const picked = await x.choose();
      assert.equal(picked.ok, false, 'B không chọn được thư mục dữ liệu của A làm nơi xuất: ' + target);
      assert.equal(x.folder(), '', 'không nhớ thư mục bị từ chối');
      assert.equal((await x.save({ from: '2026-11-01', to: '2026-11-30', format: 'pdf', bytes: bytes('x') })).ok, false);
    }
    closeSession(s);
    assertIsolated('B thử chọn thư mục của A');
  }

  // ===== Chuyển công ty KHI đang xuất báo cáo / sao lưu nền. =====
  // (1) A đang xuất; người dùng bấm đổi sang B; chọn CHỜ; xuất xong rồi mới đổi. Ghi muộn vẫn chỉ vào A.
  {
    const before = snapAll();
    const a = openSession('A');
    await a.exporter.choose(); await a.backup.choose();
    const end = a.tasks.begin('export');
    const asked = [];
    const verdict = decideSwitch({ tasks: a.tasks, isDirty: () => false, timeoutMs: 40, ask: ask(['wait', 'wait', 'wait', 'wait', 'wait'], asked) });
    a.authz.drain();   // main chuyển sang DRAINING khi bắt đầu đổi công ty
    // Đang drain: không nhận việc ghi mới, nhưng tác vụ xuất đang chạy vẫn hoàn tất.
    const refused = await a.authz.authorize(a.sessionId, 'data.write');
    assert.equal(refused.ok, false); assert.equal(refused.code, 'PERMISSION_DENIED'); assert.match(refused.safeMessage, /đóng tác vụ/);
    await new Promise((r) => setTimeout(r, 120));
    const exported = await a.exporter.save({ from: '2026-12-01', to: '2026-12-05', format: 'xlsx', bytes: bytes('xuat-dang-chay ' + canary.A) });
    assert.equal(exported.ok, true); assert.equal(ownerOf(exported.destination), 'A');
    end();
    assert.deepEqual(await verdict, { proceed: true, discarded: false });
    assert.ok(asked.length >= 1 && asked.every((q) => q === 'tasks'));
    const mid = snapAll();
    assert.equal(mid.B, before.B, 'xuất của A khi đang đổi sang B không đụng B'); assert.equal(mid.C, before.C);
    closeSession(a);
    const b = openSession('B');
    assert.equal(b.authz.can(a.sessionId, 'report.view'), false, 'token A (đã drain/đóng) không dùng được trong B');
    const own = await b.exporter.save({ from: '2026-12-02', to: '2026-12-06', format: 'pdf', bytes: bytes('B-xuat ' + canary.B) });
    assert.equal(own.ok, true); assert.equal(ownerOf(own.destination), 'B', 'xuất của B chỉ vào thư mục B dù A vừa xuất cùng lúc');
    closeSession(b);
    assertIsolated('đổi A→B khi xuất');
  }
  // (2) Xuất đang chạy ở C, người dùng HỦY đổi → ở lại C, phiên C hoạt động lại (resume), xuất tiếp vào C; A, B không đổi.
  {
    const before = snapAll();
    const c = openSession('C');
    await c.exporter.choose();
    const end = c.tasks.begin('export');
    const verdictPromise = decideSwitch({ tasks: c.tasks, isDirty: () => false, timeoutMs: 30, ask: ask(['cancel']) });
    c.authz.drain();
    const verdict = await verdictPromise;
    assert.equal(verdict.proceed, false); assert.equal(verdict.reason, 'TASKS_RUNNING'); assert.deepEqual(verdict.active, ['export']);
    c.authz.resume();
    assert.equal((await c.authz.authorize(c.sessionId, 'data.write')).ok, true, 'hủy đổi: phiên C trở lại hoạt động');
    const out = await c.exporter.save({ from: '2026-12-03', to: '2026-12-07', format: 'docx', bytes: bytes('C-tiep-tuc ' + canary.C) });
    assert.equal(ownerOf(out.destination), 'C'); end();
    const after = snapAll();
    assert.equal(after.A, before.A); assert.equal(after.B, before.B);
    closeSession(c);
    assertIsolated('hủy đổi khi đang xuất');
  }

  // (3) Tiến trình A bị dừng giữa lúc xuất: để lại .part mồ côi trong thư mục xuất của A. B đổi vào và xuất: KHÔNG dọn/đụng .part của A,
  //     và không có .part nào xuất hiện trong thư mục xuất của B. Khi A quay lại thì tự dọn đúng tệp của mình.
  {
    const dead = spawnDeadPid();
    const orphan = path.join(owned('A').exportDir, '.BaoCaoKiemLam_2026-12-01_2026-12-05.' + dead + '.deadbeef.part');
    fs.writeFileSync(orphan, 'cut-dut ' + canary.A);
    const old = new Date(Date.now() - 3 * 3600_000); fs.utimesSync(orphan, old, old);
    const b = openSession('B');
    const bBefore = tree(owned('B').exportDir);
    assert.equal(sweepOrphanParts(owned('B').exportDir), 0, 'dọn thư mục B không có gì để dọn');
    const out = await b.exporter.save({ from: '2026-12-04', to: '2026-12-08', format: 'xlsx', bytes: bytes('B3 ' + canary.B) });
    assert.equal(out.ok, true);
    assert.equal(fs.existsSync(orphan), true, 'phiên B không xóa tệp tạm mồ côi của A');
    assert.notEqual(tree(owned('B').exportDir), bBefore);
    assert.equal(walk(owned('B').exportDir).filter((f) => path.basename(f).endsWith('.part')).length, 0);
    closeSession(b);
    assertIsolated('tệp tạm mồ côi của A khi B làm việc');
    const a = openSession('A');
    await a.exporter.save({ from: '2026-12-09', to: '2026-12-10', format: 'pdf', bytes: bytes('A-lai ' + canary.A) });
    assert.equal(fs.existsSync(orphan), false, 'A quay lại dọn đúng tệp tạm mồ côi của mình');
    closeSession(a);
  }

  // (4) Tác vụ NỀN của A (sao lưu ghi muộn) hoàn tất SAU KHI B đã mở: ghi vào A, B không đổi. Phiên A bị thu hồi khi đóng nhưng tác vụ ghi
  //     đã được cấp phép trước đó vẫn chỉ trỏ vào thư mục A (không có đường ghi sang công ty khác).
  {
    const a = openSession('A');
    await a.backup.choose();
    const end = a.tasks.begin('backup');
    const late = (async () => { await new Promise((r) => setTimeout(r, 150)); return a.backup.save({ name: 'BaoCaoNgay_Backup_2026-12-10.json', bytes: bytes('{"muon":"' + canary.A + '"}') }); })();
    const verdict = await decideSwitch({ tasks: a.tasks, isDirty: () => false, timeoutMs: 20, ask: async () => { setTimeout(end, 0); return 'wait'; } });
    assert.deepEqual(verdict, { proceed: true, discarded: false }, 'hết hạn chờ → hỏi → chờ tiếp → tác vụ xong → mới đổi');
    // Ghi muộn (mô phỏng tác vụ ghi đã bắt đầu từ trước và hoàn tất sau khi B mở): phiên A bị thu hồi nhưng đường ghi vẫn chỉ trỏ vào A.
    closeSession(a);
    const b = openSession('B');
    await b.backup.choose();
    const bBefore = treeOf('B'), cBefore = treeOf('C');
    const lateResult = await late;
    assert.equal(lateResult.ok, true);
    assert.equal(treeOf('B'), bBefore, 'ghi muộn của A không đổi B'); assert.equal(treeOf('C'), cBefore);
    assert.equal(fs.existsSync(path.join(owned('A').backup, 'BaoCaoNgay_Backup_2026-12-10.json')), true);
    assert.equal(fs.existsSync(path.join(owned('B').backup, 'BaoCaoNgay_Backup_2026-12-10.json')), false);
    closeSession(b);
    assertIsolated('ghi nền muộn của A khi B đã mở');
  }

  // (5) Sao lưu của một công ty chép sang thư mục sao lưu của công ty khác: mọi cặp chéo bị từ chối (không lộ nội dung), sau cả vòng A→B→C→A.
  for (const from of KEYS) for (const to of KEYS) {
    if (from === to) continue;
    const dest = path.join(tmp, 'cheo-' + from + to); fs.mkdirSync(dest);
    for (const suffix of ['', '.manifest.json']) fs.copyFileSync(path.join(owned(from).backup, NAME + suffix), path.join(dest, NAME + suffix));
    const ud = path.join(tmp, 'ud-cheo-' + from + to); fs.mkdirSync(ud);
    const x = createBackupFolder({ dialog: { showOpenDialog: async () => ({ canceled: false, filePaths: [dest] }), showMessageBox: async () => ({ response: 0 }) },
      getWindow: () => null, userDataDir: ud, identity: () => ({ productId: 'com.hakgroup.baocaongay', companyId: entry[to].id, name: 'Cong ty ' + to + ' (gia)', mst: MST[to], databaseId: entry[to].databaseId, appVersion: '2.7.1' }),
      audit: () => {}, installAuth: async () => false });
    await x.choose();
    const denied = await x.read(NAME);
    assert.equal(denied.ok, false, from + '→' + to); assert.equal('text' in denied, false);
    fs.rmSync(dest, { recursive: true, force: true }); // bản chép thử là dữ liệu của kịch bản, không phải thư mục sở hữu của ai
  }
  // Công ty đúng đọc được sao lưu của chính mình.
  for (const k of KEYS) {
    const s = openSession(k); await s.backup.choose();
    const own = await s.backup.read(NAME);
    assert.equal(own.ok, true, k + ' đọc sao lưu của mình'); assert.match(own.text, new RegExp(canary[k]));
    for (const other of KEYS.filter((x) => x !== k)) assert.doesNotMatch(own.text, new RegExp(canary[other]));
    closeSession(s);
  }
  // Danh mục: ba hồ sơ độc lập, lastUsed hợp lệ, không giao dịch treo.
  assert.equal(ws.recover().ok, true); assert.equal(ws.journal.pending().ops.length, 0);
  const items = ws.list().items.filter((i) => i.id !== 'default');
  assert.equal(new Set(items.map((i) => i.databaseId)).size, 3, 'ba databaseId khác nhau');
  assert.equal(new Set(items.map((i) => i.dataDir)).size, 3);
  for (const k of KEYS) assert.notEqual(ws.verifyBinding({ ...entry[k], dataDir: owned(k).data }).ok, false, k + ' binding hợp lệ');
  assertIsolated('cuối cùng');
  assert.notDeepEqual(baseline, snapAll());
  console.log('PASS: cách ly A→B→C→A — dữ liệu, tài khoản, token phiên, cache, bản nháp, tệp tạm, sao lưu, báo cáo xuất không lẫn; đổi công ty khi đang xuất/ghi nền (chờ, hủy, ghi muộn, tệp .part mồ côi) vẫn đúng công ty.');
})().catch((error) => { console.error(error); process.exitCode = 1; }).finally(() => fs.rmSync(tmp, { recursive: true, force: true }));

/** Một PID chắc chắn không còn sống (tiến trình con đã thoát). */
function spawnDeadPid() {
  const result = require('node:child_process').spawnSync(process.execPath, ['-e', 'process.stdout.write(String(process.pid))'], { encoding: 'utf8' });
  return Number(result.stdout);
}
