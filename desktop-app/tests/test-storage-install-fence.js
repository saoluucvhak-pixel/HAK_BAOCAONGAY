'use strict';
// STORAGE / TC-64 phía Node: (1) dấu app-busy.json do main.js ghi (hàm THẬT trích từ main.js) gắn đúng với sổ tác vụ; lỗi ghi dấu không làm hỏng tác vụ;
// dấu của tiến trình bị dừng cưỡng chế để lại có pid đã chết và bị ghi đè khi khởi động lại; (2) setup-fence.isLive: biên dung sai, lock dạng lạ, thiếu thư mục.
// Phần C# (install-guard, setup-fence acquire) chỉ chạy được trên Windows: test-install-guard.mjs và test-storage-windows-fence-race.mjs.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { createTaskRegistry } = require('../task-registry');
const { isLive } = require('../setup-fence');
const { processStartMs } = require('../registry');

const src = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
const start = src.indexOf('function setBusyMarker(busy)');
assert(start > 0, 'main.js còn hàm setBusyMarker');
let depth = 0, end = -1;
for (let i = src.indexOf('{', start); i < src.length; i++) { if (src[i] === '{') depth++; else if (src[i] === '}' && --depth === 0) { end = i + 1; break; } }
const fnText = src.slice(start, end);
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hak-fence-node-'));
const sandbox = { path, fs, process, workspaceRoot: root };
vm.createContext(sandbox);
vm.runInContext(fnText + '\nthis.setBusyMarker = setBusyMarker;', sandbox);
const busyFile = path.join(root, 'system', 'app-busy.json');

(async () => {
  // (1) Dấu bận theo sổ tác vụ: một dấu cho nhiều tác vụ chồng nhau, xóa khi hết tác vụ cuối.
  const tasks = createTaskRegistry({ onBusyChange: sandbox.setBusyMarker });
  assert.equal(fs.existsSync(busyFile), false);
  const end1 = tasks.begin('backup'), end2 = tasks.begin('restore');
  const marker = JSON.parse(fs.readFileSync(busyFile, 'utf8'));
  assert.equal(marker.pid, process.pid); assert.ok(!Number.isNaN(Date.parse(marker.since)));
  end1(); assert.equal(fs.existsSync(busyFile), true, 'còn một tác vụ: còn dấu bận');
  end1(); assert.equal(fs.existsSync(busyFile), true, 'kết thúc hai lần không làm mất dấu của tác vụ còn lại');
  end2(); assert.equal(fs.existsSync(busyFile), false, 'hết tác vụ: xóa dấu');
  // Lỗi ghi dấu (system là một FILE → mkdir/ghi thất bại): tác vụ vẫn chạy và kết thúc bình thường, drain vẫn đúng.
  fs.rmSync(path.join(root, 'system'), { recursive: true, force: true });
  fs.writeFileSync(path.join(root, 'system'), 'khong phai thu muc');
  const endX = tasks.begin('nhap-excel');
  assert.equal(tasks.count(), 1); endX();
  assert.deepEqual(await tasks.drain({ timeoutMs: 50 }), { drained: true, active: [] });
  fs.rmSync(path.join(root, 'system'), { force: true });

  // Tiến trình bị dừng cưỡng chế khi đang bận: dấu còn lại mang pid đã chết (bộ cài xem là không chặn); khởi động lại ghi đè bằng pid mới rồi xóa khi rảnh.
  const child = spawn(process.execPath, ['-e', `
    const fs=require('fs'),path=require('path');const f=process.argv[1];
    fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,JSON.stringify({pid:process.pid,since:new Date().toISOString()}));
    process.stdout.write('ready');setTimeout(()=>{},60000);`, busyFile], { stdio: ['ignore', 'pipe', 'ignore'] });
  await new Promise((resolve) => child.stdout.once('data', resolve));
  const childPid = child.pid;
  child.kill('SIGKILL'); await new Promise((resolve) => child.once('exit', resolve));
  const stale = JSON.parse(fs.readFileSync(busyFile, 'utf8'));
  assert.equal(stale.pid, childPid, 'dấu cũ còn lại sau khi bị dừng');
  assert.equal(processStartMs(childPid), null, 'pid của dấu cũ không còn sống ⇒ không chứng minh được chủ');
  const restartTasks = createTaskRegistry({ onBusyChange: sandbox.setBusyMarker });
  const endR = restartTasks.begin('sao-luu-sau-khoi-dong-lai');
  assert.equal(JSON.parse(fs.readFileSync(busyFile, 'utf8')).pid, process.pid, 'khởi động lại ghi đè bằng pid hiện tại');
  endR(); assert.equal(fs.existsSync(busyFile), false);

  // (2) setup-fence.isLive: biên dung sai 10 giây, lock dạng lạ, thiếu thư mục/lock là thư mục, pid không hợp lệ.
  const fence = fs.mkdtempSync(path.join(os.tmpdir(), 'hak-fence-node2-'));
  const lockFile = path.join(fence, 'system', 'setup.lock');
  assert.equal(isLive(fence), false, 'không có thư mục system');
  fs.mkdirSync(lockFile, { recursive: true });
  assert.equal(isLive(fence), false, 'lock là thư mục: không chủ nào chứng minh được'); fs.rmSync(lockFile, { recursive: true });
  const setup = spawn(process.execPath, ['-e', 'setTimeout(()=>{},30000)'], { stdio: 'ignore' });
  await new Promise((resolve) => setTimeout(resolve, 300));
  const s = processStartMs(setup.pid), put = (v) => fs.writeFileSync(lockFile, JSON.stringify(v));
  put({ pid: setup.pid, startMs: s + 9000 }); assert.equal(isLive(fence), true, 'lệch 9 giây trong dung sai');
  put({ pid: setup.pid, startMs: s - 11000 }); assert.equal(isLive(fence), false, 'lệch 11 giây vượt dung sai');
  for (const pid of [0, -1, 1.5, '12', null, 2147483646]) { put({ pid, startMs: s }); assert.equal(isLive(fence), false, 'pid không hợp lệ/không tồn tại: ' + JSON.stringify(pid)); }
  put({ pid: setup.pid, startMs: 'x' }); assert.equal(isLive(fence), false, 'startMs không phải số');
  fs.writeFileSync(lockFile, JSON.stringify({ pid: setup.pid, startMs: s, pad: 'x'.repeat(2e6) })); assert.equal(isLive(fence), true, 'lock lớn nhưng hợp lệ vẫn đọc đúng (không ném)');
  put({ pid: setup.pid, startMs: s });
  const before = fs.readFileSync(lockFile, 'utf8'); isLive(fence); assert.equal(fs.readFileSync(lockFile, 'utf8'), before, 'kiểm tra không sửa lock (check-only)');
  setup.kill('SIGKILL');
  fs.rmSync(fence, { recursive: true, force: true });
  console.log('PASS: STORAGE install fence (Node) — dấu app-busy theo sổ tác vụ, lỗi ghi dấu không hỏng tác vụ, dấu cũ sau SIGKILL bị ghi đè, setup-fence biên dung sai/lock lạ/check-only.');
})().catch((e) => { console.error(e); process.exit(1); }).finally(() => fs.rmSync(root, { recursive: true, force: true }));
