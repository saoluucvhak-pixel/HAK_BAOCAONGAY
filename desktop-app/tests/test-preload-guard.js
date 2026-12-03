// preload.js: chỉ khi main trả readOnly + mã khóa thì mới chạy mã khóa ở trang; mọi trường hợp lỗi không làm sập preload.
const assert = require('node:assert/strict');
const Module = require('node:module');
const path = require('node:path');

const preload = path.join(__dirname, '..', 'preload.js');
function load(sendSync) {
  const executed = [];
  const exposed = {};
  const listeners = [];
  const sent = [];
  const ipcHandlers = {};
  global.document = { addEventListener: (type, fn, capture) => listeners.push({ type, fn, capture }), getElementById: () => null };
  const electron = {
    contextBridge: { exposeInMainWorld: (name, api) => { exposed[name] = api; } },
    ipcRenderer: { sendSync, invoke: () => Promise.resolve(), send: (channel, value) => sent.push([channel, value]), on: (channel, fn) => { ipcHandlers[channel] = fn; } },
    webFrame: { executeJavaScript: (code) => { executed.push(code); return Promise.resolve(); } },
    webUtils: { getPathForFile: () => '' },
  };
  const original = Module._load;
  Module._load = function (name) { return name === 'electron' ? electron : original.apply(this, arguments); };
  delete require.cache[preload];
  try { require(preload); } finally { Module._load = original; }
  return { executed, exposed, listeners, sent, ipcHandlers };
}

const asked = [];
let run = load((channel) => { asked.push(channel); return { readOnly: true, guard: 'GUARD_SOURCE()' }; });
assert.deepEqual(asked, ['hak-session-role'], 'hỏi đúng kênh, đồng bộ, trước khi trang chạy');
assert.deepEqual(run.executed, ['GUARD_SOURCE()'], 'view: mã khóa chạy ở trang');
assert.equal(typeof run.exposed.api.saveBackupFile, 'function', 'API hẹp vẫn được mở');
assert.deepEqual(run.listeners.map((l) => [l.type, l.capture]), [['change', true], ['input', true], ['submit', true], ['reset', true], ['close', true], ['click', true], ['keydown', true], ['keyup', true]],
  'cổng khôi phục (change) và bộ theo dõi form chưa lưu cài ở pha capture của document');

// Form chưa lưu (TC-17): gõ thật trong <form>/<dialog> = chưa lưu; submit/reset/close = đã xong; ô ngoài form và sự kiện giả lập không tính.
{
  const fire = (type, target, isTrusted = true) => run.listeners.filter((l) => l.type === type).forEach((l) => l.fn({ type, target, isTrusted }));
  const form = { closest: () => form }, loose = { closest: () => null };
  fire('input', loose);
  fire('input', form, false);
  assert.deepEqual(run.sent, [], 'ô ngoài form và sự kiện giả lập không làm form bẩn');
  fire('input', form);
  fire('input', form);
  assert.deepEqual(run.sent, [['hak-form-dirty', true]], 'chỉ báo main khi trạng thái đổi');
  fire('submit', form);
  assert.deepEqual(run.sent, [['hak-form-dirty', true], ['hak-form-dirty', false]], 'lưu (submit) xong thì sạch');
  fire('input', form); fire('close', form);
  assert.deepEqual(run.sent.slice(-2), [['hak-form-dirty', true], ['hak-form-dirty', false]], 'đóng hộp thoại xong thì sạch');
}

run = load(() => ({ readOnly: false, guard: '' }));
assert.deepEqual(run.executed, [], 'admin/entry/single: không khóa');
run = load(() => ({ readOnly: true, guard: '' }));
assert.deepEqual(run.executed, [], 'không có mã thì không chạy gì');
for (const bad of [undefined, null, 'x', 42, { readOnly: 'true', guard: 'G()' }, { readOnly: true, guard: 5 }]) {
  run = load(() => bad);
  assert.deepEqual(run.executed, [], 'trả lời sai định dạng không chạy mã: ' + JSON.stringify(bad));
  assert.equal(typeof run.exposed.api.openConfig, 'function');
}
run = load(() => { throw new Error('main không trả lời'); });
assert.deepEqual(run.executed, [], 'lỗi IPC không làm sập preload');
assert.equal(typeof run.exposed.api.switchCompany, 'function');
assert.equal(run.listeners.length, 8, 'cổng khôi phục và bộ theo dõi form vẫn được cài khi IPC vai trò lỗi');
delete global.document;
console.log('PASS: preload — chạy mã khóa chỉ xem đúng điều kiện, chịu được trả lời sai/lỗi IPC, vẫn mở API hẹp.');

// Hủy/nối lại tác vụ ĐỌC của trang theo yêu cầu của main khi đóng/đổi công ty.
{
  const run2 = load(() => ({ readOnly: false, guard: '', taskGuard: 'TASK_GUARD()' }));
  assert(run2.executed.includes('TASK_GUARD()'), 'guard theo dõi tác vụ chạy ở trang');
  assert.equal(typeof run2.ipcHandlers['hak-task-abort'], 'function'); assert.equal(typeof run2.ipcHandlers['hak-task-resume'], 'function');
  const before = run2.executed.length;
  run2.ipcHandlers['hak-task-abort'](); run2.ipcHandlers['hak-task-resume']();
  assert.deepEqual(run2.executed.slice(before), ['window.__hakAbortReads && window.__hakAbortReads()', 'window.__hakResumeReads && window.__hakResumeReads()']);
  assert.equal(typeof run2.exposed.hakTask.overdue, 'function'); assert.equal(typeof run2.exposed.hakTask.begin, 'function');
}
console.log('PASS: preload — hủy/nối lại tác vụ đọc, cầu nối hakTask.');
