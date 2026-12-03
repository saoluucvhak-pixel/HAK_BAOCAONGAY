'use strict';
// Sổ tác vụ đang chạy ở main process (V3.3 §12). Mỗi IPC handler đang xử lý là một tác vụ; đổi công ty phải chờ chúng xong (drain).
// Không bao giờ ép dừng tác vụ và không báo "đã xong" khi còn tác vụ chạy: hết thời gian chờ thì trả về danh sách tác vụ còn lại.
function createTaskRegistry({ onBusyChange = null } = {}) {
  const active = new Map();
  const notify = (busy) => { if (onBusyChange) { try { onBusyChange(busy); } catch { /* theo dõi phụ: không đổi hành vi tác vụ */ } } };
  const waiters = [];
  let sequence = 0;
  const names = () => [...active.values()];
  function begin(name) {
    const id = ++sequence;
    const wasIdle = active.size === 0;
    active.set(id, String(name));
    if (wasIdle) notify(true);
    let ended = false;
    return function end() {
      if (ended) return;
      ended = true;
      active.delete(id);
      if (!active.size) { notify(false); for (const wake of waiters.splice(0)) wake(); }
    };
  }
  /** Chờ đến khi không còn tác vụ. Trả { drained: true } hoặc, khi hết hạn, { drained: false, active: [tên…] } (tác vụ vẫn chạy). */
  function drain({ timeoutMs = 15000, schedule = setTimeout, cancel = clearTimeout } = {}) {
    if (!active.size) return Promise.resolve({ drained: true, active: [] });
    return new Promise((resolve) => {
      let timer;
      const done = () => { cancel(timer); resolve({ drained: true, active: [] }); };
      waiters.push(done);
      timer = schedule(() => {
        const index = waiters.indexOf(done);
        if (index >= 0) waiters.splice(index, 1);
        resolve(active.size ? { drained: false, active: names() } : { drained: true, active: [] });
      }, timeoutMs);
    });
  }
  return { begin, drain, names, count: () => active.size };
}

/**
 * Quyết định có được đổi công ty không (TC-16/17/43): 1) chờ tác vụ nền xong, hết hạn thì hỏi "chờ tiếp" hoặc "hủy đổi" (không ép thoát);
 * 2) còn form chưa lưu thì hỏi "ở lại" hoặc "bỏ thay đổi". `ask({kind, active})` trả 'wait' | 'cancel' (tasks) hoặc 'stay' | 'discard' (dirty).
 */
async function decideSwitch({ tasks, isDirty, ask, timeoutMs, abortReads = null, abortGraceMs = 5000 }) {
  let aborted = false;
  for (;;) {
    let result = await tasks.drain({ timeoutMs });
    if (!result.drained && abortReads && !aborted) {
      // Hết hạn chờ: yêu cầu hủy các tác vụ ĐỌC (đồng bộ mạng) rồi chờ thêm một lúc ngắn; tác vụ ghi không bị ép dừng.
      aborted = true;
      try { await abortReads(); } catch { /* không đổi kết quả */ }
      result = await tasks.drain({ timeoutMs: abortGraceMs });
    }
    if (result.drained) break;
    if ((await ask({ kind: 'tasks', active: result.active })) !== 'wait') return { proceed: false, reason: 'TASKS_RUNNING', active: result.active };
  }
  if (isDirty()) {
    if ((await ask({ kind: 'dirty' })) !== 'discard') return { proceed: false, reason: 'UNSAVED_CHANGES' };
    return { proceed: true, discarded: true };
  }
  return { proceed: true, discarded: false };
}
module.exports = { createTaskRegistry, decideSwitch };
