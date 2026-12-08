// Hồi quy (Node, IndexedDB/navigator giả): openDb có timeout + onblocked; không có navigator.locks thì khôi phục vẫn chạy (cảnh báo), không bị chặn cứng.
import assert from 'node:assert/strict';
const realSetTimeout = globalThis.setTimeout;
globalThis.setTimeout = (fn, ms, ...a) => realSetTimeout(fn, ms > 1000 ? 20 : ms, ...a); // rút ngắn hạn chờ 8s cho test
const warns = []; const realWarn = console.warn; console.warn = (...a) => warns.push(a.join(' '));
const mem = new Map();
const fakeDb = () => ({ close() {}, transaction() {
  const tx = { objectStore: () => ({ put: (v, k) => { mem.set(k, v); return req(); }, get: (k) => req(mem.get(k)), delete: (k) => { mem.delete(k); return req(); } }) };
  realSetTimeout(() => tx.oncomplete && tx.oncomplete(), 0); return tx; } });
function req(result) { const r = { result }; realSetTimeout(() => r.onsuccess && r.onsuccess(), 0); return r; }
const modes = ['hang', 'blocked', 'ok'];
let mode = 'ok';
globalThis.indexedDB = { open() {
  const r = {};
  realSetTimeout(() => {
    if (mode === 'blocked') r.onblocked && r.onblocked();
    else if (mode === 'ok') { r.result = fakeDb(); r.onsuccess && r.onsuccess(); }
  }, 0);
  return r; } };
const { runRestore, RestoreError } = await import('../src/services/restore-journal.js');
const steps = (log) => ({ stage: async () => 'new', snapshot: async () => ({ v: 'old' }), commit: async () => { log.push('commit'); return 'ok'; }, verify: async () => true, postcheck: async () => true, rollback: async () => { log.push('rollback'); } });
// 1) Treo (không bao giờ trả lời) → lỗi có hạn chờ, không treo vô hạn.
mode = 'hang';
await assert.rejects(runRestore(steps([])), (e) => /RECOVERY_REQUIRED|quá thời gian chờ/.test(e.code + ' ' + (e.cause?.message || e.message)), 'timeout');
// 2) onblocked → lỗi rõ ràng, nhanh.
mode = 'blocked';
await assert.rejects(runRestore(steps([])), (e) => /đang bị cửa sổ khác giữ/.test(e.cause?.message || e.message), 'blocked');
// 3) Không có navigator.locks → vẫn chạy khôi phục + cảnh báo (trước đây ném RESTORE_LOCK_UNAVAILABLE).
mode = 'ok';
Object.defineProperty(globalThis, 'navigator', { value: {}, configurable: true });
const log = []; const phases = [];
try { await runRestore(steps(log), (p) => phases.push(p)); } catch (e) { assert.notEqual(e.code, 'RESTORE_LOCK_UNAVAILABLE', 'không còn chặn cứng khi thiếu Web Locks'); }
assert.ok(phases.includes('NO_WEB_LOCKS'), 'báo pha NO_WEB_LOCKS');
assert.ok(warns.some((w) => /Web Locks/.test(w)), 'có cảnh báo rõ ràng');
console.warn = realWarn;
console.log('PASS: restore-journal — timeout/onblocked của openDb, fallback khi thiếu navigator.locks.');
