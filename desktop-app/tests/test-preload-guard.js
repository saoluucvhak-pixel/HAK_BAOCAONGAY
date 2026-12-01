// preload.js: chỉ khi main trả readOnly + mã khóa thì mới chạy mã khóa ở trang; mọi trường hợp lỗi không làm sập preload.
const assert = require('node:assert/strict');
const Module = require('node:module');
const path = require('node:path');

const preload = path.join(__dirname, '..', 'preload.js');
function load(sendSync) {
  const executed = [];
  const exposed = {};
  const listeners = [];
  global.document = { addEventListener: (type, fn, capture) => listeners.push({ type, fn, capture }), getElementById: () => null };
  const electron = {
    contextBridge: { exposeInMainWorld: (name, api) => { exposed[name] = api; } },
    ipcRenderer: { sendSync, invoke: () => Promise.resolve() },
    webFrame: { executeJavaScript: (code) => { executed.push(code); return Promise.resolve(); } },
    webUtils: { getPathForFile: () => '' },
  };
  const original = Module._load;
  Module._load = function (name) { return name === 'electron' ? electron : original.apply(this, arguments); };
  delete require.cache[preload];
  try { require(preload); } finally { Module._load = original; }
  return { executed, exposed, listeners };
}

const asked = [];
let run = load((channel) => { asked.push(channel); return { readOnly: true, guard: 'GUARD_SOURCE()' }; });
assert.deepEqual(asked, ['hak-session-role'], 'hỏi đúng kênh, đồng bộ, trước khi trang chạy');
assert.deepEqual(run.executed, ['GUARD_SOURCE()'], 'view: mã khóa chạy ở trang');
assert.equal(typeof run.exposed.api.saveBackupFile, 'function', 'API hẹp vẫn được mở');
assert.deepEqual(run.listeners.map((l) => [l.type, l.capture]), [['change', true]], 'cổng khôi phục bằng chọn file cài ở pha capture của document');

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
assert.equal(run.listeners.length, 1, 'cổng khôi phục vẫn được cài khi IPC vai trò lỗi');
delete global.document;
console.log('PASS: preload — chạy mã khóa chỉ xem đúng điều kiện, chịu được trả lời sai/lỗi IPC, vẫn mở API hẹp.');
