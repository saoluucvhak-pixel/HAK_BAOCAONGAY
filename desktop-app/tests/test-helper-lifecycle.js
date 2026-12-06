'use strict';
// Bằng chứng hành vi (không phải regex tĩnh) cho BKX-29: main.js thật được nạp với electron giả; runLicense đăng ký tiến trình helper
// (tiến trình node thật chạy mãi), 'will-quit' và móc 'exit' của tiến trình phải giết nó, hoàn thành bình thường thì tự rút khỏi tập.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');
const cp = require('node:child_process');
const { promisify } = require('node:util');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hak-lifecycle-'));
const handlers = {};            // sự kiện app đã đăng ký
const calls = [];               // mọi lần runLicense gọi execFile: { file, args, opts }
const noop = () => {};
const electron = {
  app: new Proxy({
    isPackaged: false, commandLine: { appendSwitch: noop },
    getPath: (n) => path.join(tmp, n), setPath: noop, getName: () => 'test', getVersion: () => '0.0.0',
    on(name, fn) { (handlers[name] = handlers[name] || []).push(fn); }, once: noop, whenReady: () => new Promise(noop),
    requestSingleInstanceLock: () => true, quit: noop, exit: noop,
  }, { get: (t, k) => (k in t ? t[k] : noop) }),
  BrowserWindow: class { constructor() {} static getAllWindows() { return []; } },
  Menu: { buildFromTemplate: noop, setApplicationMenu: noop },
  shell: {}, ipcMain: { handle: noop, on: noop }, dialog: {}, safeStorage: { isEncryptionAvailable: () => false },
};

// execFile giả: ghi lại lời gọi, nhưng chạy tiến trình node THẬT. Lệnh 'hang' chạy mãi, lệnh khác thoát ngay.
const realExecFile = cp.execFile;
function fakeExecFile(file, args, opts, cb) {
  calls.push({ file, args: [...args], opts: { ...opts } });
  const code = args[0] === 'hang' ? 'setInterval(() => {}, 1000)' : 'process.stdout.write("ok")';
  return realExecFile(process.execPath, ['-e', code], { windowsHide: true }, cb);
}
fakeExecFile[promisify.custom] = (file, args, opts) => {
  let child;
  const p = new Promise((resolve, reject) => {
    child = fakeExecFile(file, args, opts, (err, stdout, stderr) => (err ? reject(err) : resolve({ stdout, stderr })));
  });
  p.child = child;
  return p;
};
const fakeCp = new Proxy(cp, { get: (t, k) => (k === 'execFile' ? fakeExecFile : t[k]) });

// verifiedHelper() đọc tệp thật trong process.resourcesPath: giả hóa tệp tham chiếu + băm cho tệp tạm.
const crypto = require('node:crypto');
fs.writeFileSync(path.join(tmp, 'HAK-License-runtime.exe'), 'x');
fs.writeFileSync(path.join(tmp, 'BouncyCastle.Cryptography.dll'), 'y');
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
process.resourcesPath = tmp;
const realRead = fs.readFileSync;
fs.readFileSync = function (p, ...rest) {
  if (String(p).endsWith('license-verifier.json')) return JSON.stringify({ sha256: sha('x'), cryptoSha256: sha('y') });
  return realRead.call(this, p, ...rest);
};

const mainPath = path.join(__dirname, '..', 'main.js');
const originalLoad = Module._load;
Module._load = function (name, parent) {
  if (name === 'electron') return electron;
  if (name === 'node:child_process' || name === 'child_process') return fakeCp;
  return originalLoad.apply(this, arguments);
};
const exitListenersBefore = process.listeners('exit').length;
const m = new Module(mainPath, module);
m.filename = mainPath; m.paths = Module._nodeModulePaths(path.dirname(mainPath));
m._compile(realRead(mainPath, 'utf8') + '\n;module.exports.__t = { runLicense, liveHelpers };', mainPath);
Module._load = originalLoad;
const { runLicense, liveHelpers } = m.exports.__t;

const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const waitDead = async (pid) => { for (let i = 0; i < 100 && alive(pid); i++) await new Promise((r) => setTimeout(r, 50)); return !alive(pid); };
const swallow = (p) => p.then(() => 'ok', (e) => e);

(async () => {
  try {
    assert.equal(liveHelpers.size, 0);
    assert.equal(handlers['will-quit'].length >= 1, true, 'will-quit phải có móc');

    // 1) will-quit giết helper đang chạy và xóa tập.
    const p1 = runLicense('hang');
    const c1 = [...liveHelpers][0];
    assert.equal(liveHelpers.size, 1, 'helper đang chạy phải nằm trong liveHelpers');
    assert(alive(c1.pid));
    for (const fn of handlers['will-quit']) fn();
    assert.equal(liveHelpers.size, 0, 'will-quit phải xóa tập');
    assert(await waitDead(c1.pid), 'will-quit phải giết helper');
    const r1 = await swallow(p1);
    assert(r1 instanceof Error && (r1.killed || r1.signal), 'lời hứa của helper bị giết phải bị từ chối với killed/signal');

    // 2) móc 'exit' của tiến trình (app.exit() bỏ qua will-quit).
    const exitListeners = process.listeners('exit');
    assert(exitListeners.length > exitListenersBefore, "main.js phải đăng ký móc 'exit'");
    const p2 = runLicense('hang');
    const c2 = [...liveHelpers][0];
    assert(alive(c2.pid));
    const hook = exitListeners[exitListeners.length - 1];
    hook();     // đúng hàm đã đăng ký, gọi trực tiếp (không thoát tiến trình test)
    assert(await waitDead(c2.pid), "móc 'exit' phải giết helper");
    await swallow(p2);
    assert.equal(liveHelpers.size, 0, 'helper bị giết phải tự rút khỏi tập');

    // 3) hoàn thành bình thường thì rút khỏi tập.
    const p3 = runLicense('check');
    assert.equal(liveHelpers.size, 1);
    assert.equal((await p3).stdout, 'ok');
    await new Promise((r) => setImmediate(r));
    assert.equal(liveHelpers.size, 0, 'hoàn thành bình thường phải rút khỏi liveHelpers');

    // 4) timeout truyền cho execFile.
    calls.length = 0;
    const expected = { 'prompt-text': 600000, 'choose-removed': 600000, 'enroll': 0, 'login': 0, 'new-workspace': 0, 'step-up': 0, 'check': 45000, 'expiry': 45000, 'session-check': 45000, 'account-mode': 45000 };
    for (const [command, timeout] of Object.entries(expected)) await swallow(runLicense(command, ['a']));
    for (const [command, timeout] of Object.entries(expected)) {
      const call = calls.find((c) => c.args[0] === command);
      assert(call, command + ' phải gọi execFile');
      assert.equal(call.opts.timeout, timeout, command + ' timeout phải là ' + timeout);
      assert.equal(call.opts.windowsHide, timeout === 45000, command + ' windowsHide');
    }

    // 5) args ghi lại chỉ gồm lệnh + tham số do gọi truyền; không có mật khẩu/bí mật; env không mang khóa bí mật thêm.
    calls.length = 0;
    await swallow(runLicense('prompt-text', ['C:\\tmp\\prompt.json']));
    const serialized = JSON.stringify(calls.map((c) => ({ file: c.file, args: c.args })));
    assert(!/password|passwd|secret|mật khẩu/i.test(serialized), 'args không được chứa mật khẩu/bí mật');
    assert.deepEqual(calls[0].args, ['prompt-text', 'C:\\tmp\\prompt.json']);
    const extraEnv = Object.keys(calls[0].opts.env).filter((k) => !(k in process.env));
    assert.deepEqual(extraEnv.sort(), ['HAK_COMPANY_ID', 'HAK_WORKSPACE_DIR'].sort());

    console.log('PASS test-helper-lifecycle: will-quit và exit giết helper thật, tập được dọn, timeout đúng, args sạch');
  } finally {
    fs.readFileSync = realRead;
    for (const c of [...liveHelpers]) { try { c.kill(); } catch {} }
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
