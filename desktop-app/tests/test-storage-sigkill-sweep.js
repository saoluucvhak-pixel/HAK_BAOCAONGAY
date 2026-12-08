'use strict';
// Rà soát nhóm A (docs/evidence/audit-A.md) — TC-13 với TIẾN TRÌNH CHẾT THẬT: tiến trình con tự nhận SIGKILL ngay TRƯỚC lần ghi thứ k (k = 1…N, quét hết) của
// CREATE_COMPANY / REMOVE_COMPANY / REATTACH_COMPANY (workspaces + journal + registry). Khác test-storage-journal-faults.js (ném lỗi trong cùng tiến trình, `finally` vẫn chạy):
// ở đây không có finally/catch/exit handler nào chạy, khóa danh mục và tệp tạm bị bỏ lại đúng như khi mất tiến trình. Không dọn khóa bằng tay.
// Sau mỗi lần chết, một đối tượng workspaces MỚI (như khởi động lại) chạy recover(): trạng thái chỉ là cũ HOẶC mới, dữ liệu/giấy phép người dùng nguyên byte,
// không công ty nửa vời, recover lần hai không còn việc. Giới hạn: SIGKILL giữa hai lệnh gọi hệ thống, không phải mất điện vật lý (cache ghi đĩa không bị mất).
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createWorkspaces } = require('../workspaces');

const WRITE_OPS = ['writeSync', 'writeFileSync', 'fsyncSync', 'renameSync', 'linkSync', 'mkdirSync', 'openSync', 'copyFileSync', 'rmSync', 'unlinkSync', 'rmdirSync'];

if (process.argv[2] === '--child') {
  // ---- tiến trình con: thực hiện thao tác, tự SIGKILL trước lần ghi thứ k (k=0: chỉ đếm) ----
  const [, , , scenario, kText, baseDir] = process.argv;
  const k = Number(kText);
  const root = path.join(baseDir, 'local'), defaultData = path.join(baseDir, 'roaming'), docs = path.join(baseDir, 'docs');
  const ws = createWorkspaces({ rootDir: root, defaultDataDir: defaultData, documentsDir: docs });
  const id = fs.existsSync(path.join(baseDir, 'id.txt')) ? fs.readFileSync(path.join(baseDir, 'id.txt'), 'utf8') : '';
  let count = 0;
  for (const method of WRITE_OPS) {
    const original = fs[method];
    fs[method] = function (...args) {
      if (method === 'openSync' && typeof args[1] === 'string' && args[1] === 'r') return original.apply(this, args);
      count++;
      if (k > 0 && count === k) process.kill(process.pid, 'SIGKILL');
      return original.apply(this, args);
    };
  }
  if (scenario === 'CREATE') { const r = ws.create({ folder: path.join(docs, 'N'), licenseFile: path.join(baseDir, 'p.lic'), company: { TenCty: 'Cty N (gia)', MST: '0100000061' } }); if (r.ok) ws.confirmCreate(r.operationId); }
  else if (scenario === 'REMOVE') ws.removeCompany(id, { confirmMst: '0100000062' });
  else if (scenario === 'REATTACH') ws.reattachCompany(id);
  else throw new Error('kịch bản lạ ' + scenario);
  process.stdout.write('COUNT=' + count + '\n');
  process.exit(0);
}

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'hak-sigkill-')));
let n = 0;
function prepare(scenario) {
  const baseDir = path.join(tmp, 'c' + ++n);
  const root = path.join(baseDir, 'local'), defaultData = path.join(baseDir, 'roaming'), docs = path.join(baseDir, 'docs');
  fs.mkdirSync(defaultData, { recursive: true });
  fs.writeFileSync(path.join(baseDir, 'p.lic'), 'LIC-' + n);
  const open = () => createWorkspaces({ rootDir: root, defaultDataDir: defaultData, documentsDir: docs });
  const c = { baseDir, root, docs, open };
  if (scenario !== 'CREATE') {
    const ws = open();
    const mst = scenario === 'REMOVE' ? '0100000062' : '0100000063';
    c.dir = path.join(docs, 'R');
    const made = ws.create({ folder: c.dir, licenseFile: path.join(baseDir, 'p.lic'), company: { TenCty: 'Cty R (gia)', MST: mst } });
    assert.equal(made.ok, true, made.error);
    ws.confirmCreate(made.operationId);
    fs.writeFileSync(path.join(c.dir, 'du-lieu.txt'), 'GIU-NGUYEN');
    c.id = made.entry.id; c.mst = mst;
    if (scenario === 'REATTACH') ws.removeCompany(c.id, { confirmMst: mst });
    fs.writeFileSync(path.join(baseDir, 'id.txt'), c.id);
  }
  return c;
}
const child = (scenario, k, c) => spawnSync(process.execPath, [__filename, '--child', scenario, String(k), c.baseDir], { encoding: 'utf8', timeout: 60000 });
const names = (ws) => ({ items: ws.registry.snapshot().items, removed: ws.registry.snapshot().removed });

function sweep(scenario, check) {
  const probe = prepare(scenario);
  const dry = child(scenario, 0, probe);
  assert.equal(dry.status, 0, scenario + ' đếm: ' + dry.stderr);
  const total = Number(/COUNT=(\d+)/.exec(dry.stdout)[1]);
  assert.ok(total >= 8, scenario + ': phải có nhiều lần ghi để quét: ' + total);
  let killed = 0;
  for (let k = 1; k <= total; k++) {
    const c = prepare(scenario);
    const r = child(scenario, k, c);
    assert.equal(r.signal, 'SIGKILL', scenario + ' k=' + k + ': tiến trình con phải chết bởi SIGKILL (nhận ' + r.signal + '/' + r.status + ' ' + r.stderr + ')');
    killed++;
    // Khóa danh mục bị bỏ lại chỉ bị chiếm lại khi QUÁ HẠN (registry.js: LOCK_STALE_MS = 30 s) và chủ khóa đã chết thật. Không xóa khóa bằng tay: chỉ lùi mốc thời gian của khóa
    // 31 giây (như thể đã đợi), để logic nhận diện khóa mồ côi (pid đã chết) chạy thật. Người dùng thật sẽ gặp DATA_LOCKED (có thể thử lại) tối đa 30 giây sau khi tiến trình chết giữa lúc ghi danh mục.
    const lock = path.join(c.root, 'companies.json.lock');
    if (fs.existsSync(lock)) { leftLock++; const past = new Date(Date.now() - 31000); fs.utimesSync(lock, past, past); }
    const reopened = c.open();
    let first, second;
    try { first = reopened.recover(); second = c.open().recover(); } catch (error) { assert.fail(scenario + ' k=' + k + ': recover ném lỗi ' + error.message); }
    assert.equal(first.ok, true, scenario + ' k=' + k + ': recover phải ok sau SIGKILL: ' + JSON.stringify(first));
    assert.deepEqual(second.results, [], scenario + ' k=' + k + ': recover lần hai không còn việc');
    assert.equal(c.open().journal.pending().ops.length, 0, scenario + ' k=' + k + ': không giao dịch treo');
    check(c, k);
  }
  return { total, killed };
}

let leftLock = 0;
const results = {};
results.CREATE = sweep('CREATE', (c, k) => {
  const { items } = names(c.open());
  assert.ok(items.length <= 1, 'CREATE k=' + k + ': không quá một công ty');
  const dir = path.join(c.docs, 'N');
  if (items.length === 1) {
    assert.equal(items[0].mst, '0100000061');
    assert.equal(fs.readFileSync(path.join(dir, 'license.haklic'), 'utf8'), fs.readFileSync(path.join(c.baseDir, 'p.lic'), 'utf8'), 'CREATE k=' + k + ': giấy phép trong hồ sơ trùng nguồn');
    assert.deepEqual(c.open().verifyBinding(c.open().list().items[0]), { ok: true, state: 'verified' }, 'CREATE k=' + k);
  } else assert.equal(fs.existsSync(path.join(dir, 'license.haklic')), false, 'CREATE k=' + k + ': không công ty mà vẫn còn giấy phép mồ côi');
  assert.ok(fs.readFileSync(path.join(c.baseDir, 'p.lic'), 'utf8').startsWith('LIC-'), 'CREATE k=' + k + ': giấy phép nguồn nguyên vẹn');
  const again = c.open().create({ folder: path.join(c.docs, 'N2'), licenseFile: path.join(c.baseDir, 'p.lic'), company: { TenCty: 'Cty N (gia)', MST: '0100000061' } });
  assert.ok(items.length === 1 ? again.code === 'DUPLICATE_MST' : again.ok === true, 'CREATE k=' + k + ': sau khi phục hồi, tạo lại cùng MST chỉ được khi chưa có hồ sơ: ' + JSON.stringify(again).slice(0, 120));
});
for (const scenario of ['REMOVE', 'REATTACH']) {
  results[scenario] = sweep(scenario, (c, k) => {
    const state = names(c.open());
    const inItems = state.items.some((i) => i.id === c.id), inRemoved = state.removed.some((g) => g.id === c.id);
    assert.equal(inItems !== inRemoved, true, scenario + ' k=' + k + ': hồ sơ ở đúng MỘT nơi (danh mục HOẶC tombstone)');
    assert.equal(fs.readFileSync(path.join(c.dir, 'du-lieu.txt'), 'utf8'), 'GIU-NGUYEN', scenario + ' k=' + k + ': dữ liệu người dùng nguyên byte');
    assert.equal(fs.existsSync(path.join(c.dir, 'license.haklic')), true, scenario + ' k=' + k + ': giấy phép còn');
    const held = [...state.items, ...state.removed].find((x) => x.id === c.id);
    assert.equal(held.mst, c.mst, scenario + ' k=' + k + ': MST giữ nguyên');
    assert.equal(c.open().list().items.length >= 1, true);
  });
}
fs.rmSync(tmp, { recursive: true, force: true });
console.log('PASS: SIGKILL sweep — ' + Object.entries(results).map(([name, r]) => name + ' ' + r.killed + '/' + r.total + ' điểm chết').join(', ') + '; ' + leftLock + ' điểm chết để lại khóa danh mục (được nhận diện mồ côi, không xóa tay); recover idempotent, dữ liệu/giấy phép nguyên byte, không công ty nửa vời, không dọn khóa bằng tay.');
