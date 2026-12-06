'use strict';
// STORAGE / UX-01 ở tầng mã: chuyển công ty A→B→C→A có tác vụ ghi dở dang, hủy/chờ/bỏ thay đổi; mỗi "phiên" (một tiến trình mỗi công ty trong sản phẩm) chỉ ghi vào
// thư mục của công ty mình (so sánh băm toàn bộ cây thư mục trước/sau), journal không còn giao dịch treo, khôi phục chéo bị từ chối.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createWorkspaces } = require('../workspaces');
const { createBackupFolder } = require('../backup-folder.js');
const { createTaskRegistry, decideSwitch } = require('../task-registry');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hak-switch-seq-'));
const root = path.join(tmp, 'local'), defaultData = path.join(tmp, 'roaming'), docs = path.join(tmp, 'docs');
fs.mkdirSync(defaultData, { recursive: true });
const ws = createWorkspaces({ rootDir: root, defaultDataDir: defaultData, documentsDir: docs });
const KEYS = ['A', 'B', 'C'], MST = { A: '0401000001', B: '0401000002', C: '0401000003' };
const entry = {};
for (const k of KEYS) {
  const lic = path.join(tmp, k + '.lic'); fs.writeFileSync(lic, 'LIC-' + k);
  const r = ws.create({ folder: path.join(docs, k), licenseFile: lic, company: { TenCty: 'Cong ty ' + k + ' (gia)', MST: MST[k] } });
  assert.equal(r.ok, true, k); entry[k] = r.entry;
  fs.writeFileSync(path.join(docs, k, 'du-lieu.txt'), 'DATA-' + k);
}
const tree = (d) => { const out = []; (function walk(p) { for (const n of fs.readdirSync(p).sort()) { const f = path.join(p, n); fs.statSync(f).isDirectory() ? walk(f) : out.push(path.relative(d, f) + ':' + crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex')); } })(d); return out.join('\n'); };
const dirs = (k) => [path.join(docs, k), path.join(tmp, 'bk-' + k), path.join(tmp, 'ud-' + k)];
for (const k of KEYS) { fs.mkdirSync(path.join(tmp, 'bk-' + k)); fs.mkdirSync(path.join(tmp, 'ud-' + k)); }
const snapAll = () => Object.fromEntries(KEYS.map((k) => [k, dirs(k).map(tree).join('\n--\n')]));
const NAME = 'BaoCaoNgay_Backup_2026-12-01.json';
const bytes = (t) => new TextEncoder().encode(t);

/** Một "phiên" = một tiến trình của công ty đó (sản phẩm mở lại tiến trình khi đổi công ty). */
const session = (k, askAnswers = []) => {
  const e = entry[k], id = { productId: 'com.hakgroup.baocaongay', companyId: e.id, name: 'Cong ty ' + k + ' (gia)', mst: MST[k], databaseId: e.databaseId || 'db-' + k, appVersion: '2.7.0' };
  const api = createBackupFolder({ dialog: { showOpenDialog: async () => ({ canceled: false, filePaths: [path.join(tmp, 'bk-' + k)] }), showMessageBox: async () => ({ response: 0 }) },
    getWindow: () => null, userDataDir: path.join(tmp, 'ud-' + k), identity: () => id, audit: () => {}, installAuth: async () => false });
  return { k, api, tasks: createTaskRegistry(), dirty: false, asked: [], answers: askAnswers, id };
};
const trySwitch = (s, timeoutMs = 200) => decideSwitch({ tasks: s.tasks, isDirty: () => s.dirty, timeoutMs, ask: async (q) => { s.asked.push(q.kind); return s.answers.shift(); } });

(async () => {
  // Phiên A: có tác vụ sao lưu đang chạy khi bấm đổi công ty; người dùng chọn CHỜ rồi tác vụ xong → mới đổi.
  let s = session('A'); await s.api.choose();
  const before = snapAll();
  const end = s.tasks.begin('backup');
  s.answers = ['wait', 'wait', 'wait', 'wait', 'wait'];
  const waiting = trySwitch(s, 50);
  await new Promise((r) => setTimeout(r, 120));
  assert.equal((await s.api.save({ name: NAME, bytes: bytes('{"A":1}') })).ok, true, 'tác vụ của A ghi vào A');
  end();
  assert.deepEqual(await waiting, { proceed: true, discarded: false });
  assert.ok(s.asked.length >= 1 && s.asked.every((q) => q === 'tasks'), 'chỉ hỏi về tác vụ đang chạy (không hỏi form)');
  let after = snapAll();
  assert.equal(after.B, before.B, 'ghi của A không động tới B'); assert.equal(after.C, before.C, 'ghi của A không động tới C');
  assert.notEqual(after.A, before.A);

  // Phiên B: còn tác vụ, người dùng HỦY đổi → ở lại B, B tiếp tục ghi vào B; A, C không đổi.
  ws.setLast(entry.B.id);
  s = session('B'); await s.api.choose();
  const beforeB = snapAll();
  const endB = s.tasks.begin('import'); s.answers = ['cancel'];
  const verdict = await trySwitch(s, 30);
  assert.equal(verdict.proceed, false); assert.equal(verdict.reason, 'TASKS_RUNNING'); assert.deepEqual(verdict.active, ['import']);
  assert.equal((await s.api.save({ name: NAME, bytes: bytes('{"B":1}') })).ok, true); endB();
  after = snapAll(); assert.equal(after.A, beforeB.A); assert.equal(after.C, beforeB.C);
  // Có form chưa lưu: 'stay' → không đổi; 'discard' → đổi và ghi nhận đã bỏ.
  s.dirty = true; s.answers = ['stay'];
  assert.deepEqual(await trySwitch(s), { proceed: false, reason: 'UNSAVED_CHANGES' });
  s.answers = ['discard']; assert.deepEqual(await trySwitch(s), { proceed: true, discarded: true });

  // Phiên C rồi quay lại A: A đọc đúng sao lưu của A; không đọc được sao lưu của B/C chép vào thư mục sao lưu của A.
  ws.setLast(entry.C.id);
  const c = session('C'); await c.api.choose();
  assert.equal((await c.api.save({ name: NAME, bytes: bytes('{"C":1}') })).ok, true);
  ws.setLast(entry.A.id);
  const a2 = session('A'); await a2.api.choose();
  assert.match((await a2.api.read(NAME)).text, /"A":1/, 'quay lại A: đúng sao lưu của A');
  const snapA = snapAll();
  const crossDir = path.join(tmp, 'cheo'); fs.mkdirSync(crossDir);
  for (const from of ['B', 'C']) {
    const d = path.join(crossDir, from); fs.mkdirSync(d);
    for (const suffix of ['', '.manifest.json']) fs.copyFileSync(path.join(tmp, 'bk-' + from, NAME + suffix), path.join(d, NAME + suffix));
    const x = createBackupFolder({ dialog: { showOpenDialog: async () => ({ canceled: false, filePaths: [d] }), showMessageBox: async () => ({ response: 0 }) }, getWindow: () => null,
      userDataDir: (fs.mkdirSync(path.join(tmp, 'ud-x' + from)), path.join(tmp, 'ud-x' + from)), identity: () => a2.id, audit: () => {}, installAuth: async () => false });
    await x.choose();
    const denied = await x.read(NAME); assert.equal(denied.ok, false); assert.equal(denied.code, 'MST_MISMATCH'); assert.equal('text' in denied, false);
  }
  assert.equal(snapAll().B, after.B, 'B không đổi sau vòng A→B→C→A');
  assert.equal(snapAll().A, snapA.A, 'đọc/từ chối khôi phục chéo không ghi vào A');
  // Journal: không còn giao dịch treo; hồ sơ dữ liệu vẫn đúng binding sau vòng chuyển.
  assert.deepEqual(ws.recover().ok, true); assert.equal(ws.journal.pending().ops.length, 0);
  for (const k of KEYS) assert.notEqual(ws.verifyBinding({ ...entry[k], dataDir: path.join(docs, k) }).ok, false, k + ' binding hợp lệ');
  assert.equal(ws.read().lastId, entry.A.id, 'lastUsed = A sau vòng A→B→C→A');
  console.log('PASS: STORAGE switch sequence — A→B→C→A, chờ/hủy/ở lại/bỏ thay đổi, mỗi phiên chỉ ghi vào công ty mình, khôi phục chéo bị từ chối, không giao dịch treo.');
})().catch((e) => { console.error(e); process.exit(1); }).finally(() => fs.rmSync(tmp, { recursive: true, force: true }));
