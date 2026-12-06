'use strict';
// Khóa danh mục công ty với NHIỀU TIẾN TRÌNH THẬT (BC-R01): chủ khóa còn sống không bị chiếm dù quá ngưỡng; chủ khóa chết thì được phục hồi;
// pid tái sử dụng (khởi chạy lệch thời điểm) và khóa hỏng được phục hồi; hai tiến trình cùng phục hồi không ghi trùng/mất; tiến trình mất khóa không được ghi.
const assert = require('node:assert/strict');
const { spawn, spawnSync } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createRegistry } = require('../registry');
const PRODUCT = 'com.hakgroup.baocaongay';
const STALE = 200;

if (process.argv[2] === 'hold' || process.argv[2] === 'add') {
  const [, , role, root, arg] = process.argv;
  const reg = createRegistry({ rootDir: root, productId: PRODUCT, lockStaleMs: STALE, lockWaitMs: Number(process.env.WAIT_MS || 1500) });
  try {
    if (role === 'hold') {
      reg.runLocked(() => {
        // Windows may spend up to 15 seconds inspecting the owner. Keep holding until
        // the parent explicitly terminates this process, regardless of runner speed.
        fs.writeSync(1, 'HELD\n');
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0);
      });
    } else {
      const dir = path.join(root, 'data-' + arg);
      fs.mkdirSync(dir, { recursive: true });
      reg.add({ mst: arg, ten: 'Cong ty ' + arg, dataDir: dir });
      process.stdout.write('OK\n');
    }
  } catch (error) { process.stdout.write('ERR ' + (error.code || error.message) + '\n'); process.exitCode = 3; }
  return;
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hak-lock-'));
const run = (root, mst, env = {}) => spawnSync(process.execPath, [__filename, 'add', root, mst], { encoding: 'utf8', env: { ...process.env, ...env }, timeout: 60000 });
const holders = new Set();
const hold = (root) => {
  const child = spawn(process.execPath, [__filename, 'hold', root], { stdio: ['ignore', 'pipe', 'inherit'] });
  holders.add(child);
  return child;
};
const waitLine = (child, text) => new Promise((resolve, reject) => {
  let buffer = '';
  const finish = (error) => {
    clearTimeout(timer);
    child.stdout.off('data', onData);
    child.off('exit', onExit);
    child.off('error', finish);
    if (error) reject(error); else resolve();
  };
  const onData = (chunk) => { buffer += chunk; if (buffer.includes(text)) finish(); };
  const onExit = (code, signal) => finish(new Error('Tiến trình dừng trước khi báo ' + text + ' (' + (code ?? signal) + '): ' + buffer));
  const timer = setTimeout(() => finish(new Error('Không thấy ' + text + ': ' + buffer)), 20000);
  child.stdout.on('data', onData);
  child.once('exit', onExit);
  child.once('error', finish);
});
const old = (file, ms) => { const t = new Date(Date.now() - ms); fs.utimesSync(file, t, t); };
const names = (root) => createRegistry({ rootDir: root, productId: PRODUCT }).snapshot().items.map((item) => item.mst).sort();

async function terminate(child) {
  if (child.pid && child.exitCode === null && child.signalCode === null) {
    const exited = once(child, 'exit');
    child.kill('SIGKILL');
    await exited;
  }
  holders.delete(child);
}

async function verify() {
  const root = path.join(tmp, 'a');
  fs.mkdirSync(root, { recursive: true });
  const lock = path.join(root, 'companies.json.lock');
  // 1) A giữ khóa quá ngưỡng (stale = 200 ms) nhưng còn sống: B KHÔNG được chiếm/ghi.
  const holder = hold(root);
  await waitLine(holder, 'HELD');
  const heldToken = fs.readFileSync(lock, 'utf8');
  old(lock, 5000);
  const blocked = run(root, '0100000001', { WAIT_MS: '1500' });
  assert.match(blocked.stdout, /ERR DATA_LOCKED/, 'chủ khóa còn sống thì tiến trình khác không được chiếm: ' + blocked.stdout);
  assert.equal(fs.readFileSync(lock, 'utf8'), heldToken, 'khóa của chủ còn sống giữ nguyên');
  // 2) A bị kill: B phục hồi và ghi an toàn.
  await terminate(holder);
  const recovered = run(root, '0100000001', { WAIT_MS: '5000' });
  assert.match(recovered.stdout, /OK/, 'chủ khóa đã chết: phục hồi khóa và ghi: ' + recovered.stdout + recovered.stderr);
  assert.deepEqual(names(root), ['0100000001']);
  assert(!fs.existsSync(lock), 'khóa được nhả');

  // 3) Hai tiến trình CÙNG phục hồi một khóa bỏ rơi: cả hai ghi, không mất bản ghi nào, không còn khóa.
  const dead = hold(root);
  await waitLine(dead, 'HELD');
  await terminate(dead);
  old(lock, 5000);
  const both = await Promise.all(['0100000002', '0100000003'].map((mst) => new Promise((resolve) => {
    const child = spawn(process.execPath, [__filename, 'add', root, mst], { env: { ...process.env, WAIT_MS: '15000' }, stdio: ['ignore', 'pipe', 'inherit'] });
    let out = ''; child.stdout.on('data', (c) => { out += c; }); child.on('exit', () => resolve(out));
  })));
  assert(both.every((out) => /OK/.test(out)), 'hai tiến trình cùng phục hồi đều thành công: ' + both.join('|'));
  assert.deepEqual(names(root), ['0100000001', '0100000002', '0100000003']);
  assert(!fs.existsSync(lock));

  // 4) pid bị tái sử dụng: khóa mang pid của một tiến trình CÒN SỐNG nhưng khởi chạy lệch xa thời điểm ghi trong khóa → bỏ rơi.
  fs.writeFileSync(lock, JSON.stringify({ pid: process.pid, start: Date.now() - 3 * 3600 * 1000, nonce: 'cu' }));
  old(lock, 5000);
  const reused = run(root, '0100000004', { WAIT_MS: '5000' });
  assert.match(reused.stdout, /OK/, 'pid tái sử dụng: ' + reused.stdout);
  // Nhưng chủ khóa còn sống VÀ đúng thời điểm khởi chạy thì không bị chiếm dù cũ.
  const probeRoot = path.join(tmp, 'probe');
  const sleeper = hold(probeRoot);
  await waitLine(sleeper, 'HELD');
  const { isStaleLock: started } = require('../registry');
  assert.equal(typeof started, 'function');
  fs.copyFileSync(path.join(probeRoot, 'companies.json.lock'), lock);
  old(lock, 5000);
  assert.equal(started(lock, STALE), false, 'tiến trình còn sống đúng thời điểm khởi chạy: không bị chiếm');
  await terminate(sleeper);
  assert.equal(started(lock, STALE), true, 'sau khi chết thì bỏ rơi');
  fs.rmSync(lock, { force: true });

  // 5) Khóa hỏng/rỗng quá hạn được phục hồi; khóa mới tạo (chưa quá hạn) không bị chiếm.
  fs.writeFileSync(lock, '');
  old(lock, 5000);
  assert.match(run(root, '0100000005', { WAIT_MS: '5000' }).stdout, /OK/, 'khóa rỗng/hỏng');
  fs.writeFileSync(lock, 'rac{{');
  old(lock, 5000);
  assert.match(run(root, '0100000006', { WAIT_MS: '5000' }).stdout, /OK/, 'khóa hỏng');
  assert.deepEqual(names(root).length, 6);

  // 6) Tiến trình mất khóa không được commit (fencing).
  let lockPath = '';
  const stolen = createRegistry({ rootDir: path.join(tmp, 'b'), productId: PRODUCT, reserved: () => { fs.writeFileSync(lockPath, JSON.stringify({ pid: 1, start: 1, nonce: 'khac' })); return []; } });
  lockPath = path.join(tmp, 'b', 'companies.json.lock');
  fs.mkdirSync(path.join(tmp, 'b', 'd'), { recursive: true });
  assert.throws(() => stolen.add({ mst: '0100000007', ten: 'X', dataDir: path.join(tmp, 'b', 'd') }), (error) => error.code === 'LOCK_LOST');
  assert.equal(JSON.parse(fs.readFileSync(lockPath, 'utf8')).nonce, 'khac', 'không xóa khóa của chủ mới');
  assert.equal(fs.existsSync(path.join(tmp, 'b', 'companies.json')), false, 'không ghi danh mục khi đã mất khóa');
  console.log('PASS: khóa danh mục nhiều tiến trình — chủ còn sống không bị chiếm, chủ chết/pid tái sử dụng/khóa hỏng được phục hồi, đồng thời phục hồi an toàn, mất khóa thì không ghi.');
}

verify().finally(async () => {
  await Promise.all([...holders].map(terminate));
  fs.rmSync(tmp, { recursive: true, force: true });
}).catch((error) => { console.error(error); process.exitCode = 1; });
