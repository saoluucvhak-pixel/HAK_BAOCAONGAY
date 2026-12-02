// Sổ tác vụ + cổng đổi công ty (V3.3 §12; TC-16 switch khi có tác vụ, TC-17 form chưa lưu, TC-43 hết thời gian chờ không ép thoát).
const assert = require('node:assert/strict');
const { createTaskRegistry, decideSwitch } = require('../task-registry');

(async () => {
  // Không có tác vụ: drain xong ngay.
  let tasks = createTaskRegistry();
  assert.deepEqual(await tasks.drain({ timeoutMs: 50 }), { drained: true, active: [] });

  // Tác vụ đang chạy: drain chờ, tác vụ xong thì drained = true.
  const end = tasks.begin('backup-folder-save');
  assert.equal(tasks.count(), 1);
  let finished = false;
  const waiting = tasks.drain({ timeoutMs: 5000 }).then((result) => { finished = true; return result; });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(finished, false, 'còn tác vụ thì chưa được coi là xong');
  end(); end();   // gọi end hai lần không làm hỏng sổ
  assert.deepEqual(await waiting, { drained: true, active: [] });

  // Hết thời gian chờ: KHÔNG báo xong, trả đúng tên tác vụ còn chạy, tác vụ vẫn chạy (không bị ép dừng).
  tasks = createTaskRegistry();
  const endExport = tasks.begin('forestry-export-save'); tasks.begin('open-config');
  let fire; const timeout = tasks.drain({ timeoutMs: 1, schedule: (fn) => { fire = fn; return 1; }, cancel: () => {} });
  fire();
  const timedOut = await timeout;
  assert.equal(timedOut.drained, false);
  assert.deepEqual(timedOut.active.sort(), ['forestry-export-save', 'open-config']);
  assert.equal(tasks.count(), 2, 'tác vụ không bị dừng khi hết thời gian chờ');
  endExport();

  // decideSwitch: sạch → cho đổi.
  const clean = createTaskRegistry();
  assert.deepEqual(await decideSwitch({ tasks: clean, isDirty: () => false, ask: async () => { throw new Error('không được hỏi'); }, timeoutMs: 10 }), { proceed: true, discarded: false });

  // Còn tác vụ, người dùng hủy: không đổi, nêu rõ lý do và danh sách tác vụ.
  const busy = createTaskRegistry(); busy.begin('backup-folder-save');
  const asked = [];
  const refused = await decideSwitch({ tasks: busy, isDirty: () => false, timeoutMs: 1,
    ask: async (q) => { asked.push(q.kind); return 'cancel'; } });
  assert.deepEqual(refused, { proceed: false, reason: 'TASKS_RUNNING', active: ['backup-folder-save'] });
  assert.deepEqual(asked, ['tasks']);

  // Còn tác vụ, người dùng chọn chờ tiếp rồi tác vụ xong: sau đó mới xét form.
  const slow = createTaskRegistry(); const endSlow = slow.begin('restore');
  let answers = 0;
  const proceeding = await decideSwitch({ tasks: slow, isDirty: () => false, timeoutMs: 1, ask: async () => { answers++; if (answers === 1) endSlow(); return 'wait'; } });
  assert.deepEqual(proceeding, { proceed: true, discarded: false });

  // Form chưa lưu: ở lại → không đổi; bỏ thay đổi → đổi và ghi nhận đã bỏ.
  const stay = await decideSwitch({ tasks: clean, isDirty: () => true, timeoutMs: 10, ask: async (q) => (q.kind === 'dirty' ? 'stay' : 'wait') });
  assert.deepEqual(stay, { proceed: false, reason: 'UNSAVED_CHANGES' });
  const discard = await decideSwitch({ tasks: clean, isDirty: () => true, timeoutMs: 10, ask: async () => 'discard' });
  assert.deepEqual(discard, { proceed: true, discarded: true });
  // Dấu bận cho bộ cài: chỉ báo ở chuyển trạng thái rảnh↔bận.
  {
    const events = [];
    const reg = createTaskRegistry({ onBusyChange: (busy) => events.push(busy) });
    const endA = reg.begin('a'), endB = reg.begin('b');
    endA(); endA();
    assert.deepEqual(events, [true], 'còn tác vụ b: vẫn bận');
    endB();
    assert.deepEqual(events, [true, false]);
    const throwing = createTaskRegistry({ onBusyChange: () => { throw new Error('lỗi phụ'); } });
    throwing.begin('x')();   // lỗi của dấu bận không làm hỏng tác vụ
  }
  // Hủy tác vụ ĐỌC khi hết hạn chờ: tác vụ đọc kết thúc sau khi bị hủy → không cần hỏi; tác vụ ghi không bị ép → vẫn hỏi.
  {
    const reg = createTaskRegistry();
    const endRead = reg.begin('trang:fetch');
    let aborted = 0;
    const verdict = await decideSwitch({ tasks: reg, isDirty: () => false, ask: async () => { throw new Error('không được hỏi'); }, timeoutMs: 20, abortGraceMs: 200,
      abortReads: async () => { aborted++; setTimeout(endRead, 10); } });
    assert.deepEqual(verdict, { proceed: true, discarded: false }); assert.equal(aborted, 1);
    const reg2 = createTaskRegistry();
    reg2.begin('trang:indexeddb');   // tác vụ ghi: không bị ép dừng
    const asked2 = [];
    const blocked = await decideSwitch({ tasks: reg2, isDirty: () => false, ask: async (q) => { asked2.push(q.kind); return 'cancel'; }, timeoutMs: 20, abortGraceMs: 30, abortReads: async () => {} });
    assert.equal(blocked.proceed, false); assert.equal(blocked.reason, 'TASKS_RUNNING'); assert.deepEqual(asked2, ['tasks']);
  }
  console.log('PASS: sổ tác vụ, drain có thời hạn không ép dừng, cổng đổi công ty (tác vụ nền, form chưa lưu, hủy/chờ/bỏ).');
})().catch((error) => { console.error(error); process.exit(1); });
