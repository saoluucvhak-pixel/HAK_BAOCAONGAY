// Giao dịch khôi phục có nhật ký bền (src/services/restore-journal.js) trong Chromium thật với IndexedDB thật: chèn lỗi ở TỪNG pha, mô phỏng mất điện và kiểm tra lần mở sau.
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { launchChromium } from './browser-launcher.mjs';

const source = readFileSync(new URL('../src/services/restore-journal.js', import.meta.url), 'utf8')
  .replace(/^import \{ logger \} from '\.\/logger\.js';\r?\n/m, 'const logger = { warn() {} };\n').replace(/export class/g, 'class').replace(/export async function/g, 'async function').replace(/export const/g, 'const');
const dir = mkdtempSync(path.join(tmpdir(), 'hak-rj-'));
const file = path.join(dir, 'p.html');
writeFileSync(file, '<!doctype html><meta charset="utf-8"><body>t</body>');
const browser = await launchChromium();
try {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(pathToFileURL(file).href);
  await page.addScriptTag({ content: source + '\nwindow.RJ = { runRestore, recoverRestore, RestoreError, JOURNAL_DB_NAME };' });
  const result = await page.evaluate(async () => {
    const { runRestore, recoverRestore, JOURNAL_DB_NAME } = window.RJ;
    const wipe = () => new Promise((resolve) => { const r = indexedDB.deleteDatabase(JOURNAL_DB_NAME); r.onsuccess = r.onerror = r.onblocked = () => resolve(); });
    const out = {};
    // "Kho" giả: một giá trị cũ/mới; commit đổi sang mới; snapshot chụp giá trị hiện tại; rollback đặt lại.
    const make = (opts = {}) => {
      const store = { value: 'cu' };
      return { store, steps: {
        stage: async () => { if (opts.stageFail) throw new Error('hash sai'); return 'moi'; },
        snapshot: async () => ({ value: store.value }),
        commit: async (staged) => { if (opts.writeFail) { store.value = 'dang-do'; throw new Error('full disk'); } store.value = staged; return 'ok'; },
        postcheck: async () => { if (opts.postFail) throw new Error('postcheck'); },
        rollback: async (snap) => { if (opts.rollbackFail) throw new Error('rollback loi'); store.value = snap.value; },
      } };
    };
    const attempt = async (fn) => { try { return { ok: true, value: await fn() }; } catch (error) { return { ok: false, code: error.code || '', message: error.message, crash: !!error.simulatedCrash }; } };
    // 1) Lỗi nghiệp vụ: stage (trước mọi ghi), commit giữa chừng, postcheck → trạng thái cũ, không còn nhật ký.
    for (const [name, opts] of [['stage', { stageFail: true }], ['write', { writeFail: true }], ['postcheck', { postFail: true }], ['ok', {}]]) {
      await wipe();
      const { store, steps } = make(opts);
      const res = await attempt(() => runRestore(steps));
      out[name] = { ok: res.ok, value: store.value, recover: (await recoverRestore(steps)).state };
    }
    // 2) Mất điện tại từng pha: lần mở sau phục hồi đúng.
    for (const phase of ['PRECHECK', 'STAGED', 'SNAPSHOT', 'COMMITTING', 'COMMITTED_DATA', 'POSTCHECK', 'COMMITTED']) {
      await wipe();
      const { store, steps } = make();
      const crash = await attempt(() => runRestore(steps, (at) => { if (at === phase) { const e = new Error('mat dien'); e.simulatedCrash = true; throw e; } }));
      const afterCrash = store.value;
      const recovery = await recoverRestore(steps);
      const again = await recoverRestore(steps);
      out['crash-' + phase] = { crashed: crash.crash, afterCrash, state: recovery.state, finalValue: store.value, again: again.state };
    }
    // 3) Rollback lỗi: giữ nhật ký (RECOVERY_REQUIRED), lần mở sau thử lại được; nhật ký hỏng thì RECOVERY_REQUIRED, không tạo kho trắng.
    await wipe();
    {
      const { store, steps } = make({ writeFail: true, rollbackFail: true });
      const res = await attempt(() => runRestore(steps));
      const stuck = await recoverRestore(steps);
      const blocked = await attempt(() => runRestore(make().steps));   // còn giao dịch dở: không cho khôi phục tiếp
      const healed = await recoverRestore({ rollback: async (snap) => { store.value = snap.value; } });
      out.rollbackFail = { code: res.code, stuck: stuck.state, blocked: blocked.code, healed: healed.state, value: store.value };
    }
    await wipe();
    await new Promise((resolve, reject) => { const r = indexedDB.open(JOURNAL_DB_NAME, 1); r.onupgradeneeded = () => r.result.createObjectStore('journal'); r.onsuccess = () => { const tx = r.result.transaction('journal', 'readwrite'); tx.objectStore('journal').put('rac', 'current'); tx.oncomplete = () => { r.result.close(); resolve(); }; }; r.onerror = () => reject(r.error); });
    out.corrupt = (await recoverRestore({ rollback: async () => {} })).state;
    await wipe();
    // 4) Hai khôi phục đồng thời trên cùng kho (hai cửa sổ/tab/tiến trình): chỉ một chạy; cái còn lại bị từ chối; phục hồi khi khởi động không hoàn nguyên giao dịch đang chạy.
    {
      let release; const gate = new Promise((resolve) => { release = resolve; });
      const slow = make();
      slow.steps.commit = async (staged) => { await gate; slow.store.value = staged; return 'ok'; };
      const first = attempt(() => runRestore(slow.steps));
      await new Promise((resolve) => setTimeout(resolve, 300));
      const second = await attempt(() => runRestore(make().steps));
      const during = await recoverRestore(slow.steps);
      release();
      const done = await first;
      out.concurrent = { secondCode: second.code, during: during.state + ':' + during.reason, firstOk: done.ok, value: slow.store.value, after: (await recoverRestore(slow.steps)).state };
    }
    await wipe();
    // Inject failures at the IndexedDB journal boundary, including the atomic commit marker and post-commit cleanup.
    for (const code of ['ENOSPC', 'EIO', 'EACCES']) {
      for (const phase of ['read', 'SNAPSHOT', 'COMMITTING', 'COMMITTED', 'cleanup', 'stage', 'snapshot', 'cutover', 'rollback']) {
        await wipe();
        const { store, steps } = make();
        const diskError = () => Object.assign(new Error(code + ' at ' + phase), { code });
        const originals = Object.fromEntries(['get', 'put', 'delete'].map((name) => [name, IDBObjectStore.prototype[name]]));
        for (const [method, original] of Object.entries(originals)) {
          IDBObjectStore.prototype[method] = function (...args) {
            if (this.name === 'journal' && ((method === 'get' && phase === 'read') ||
              (method === 'put' && args[0].phase === phase) || (method === 'delete' && phase === 'cleanup'))) throw diskError();
            return original.apply(this, args);
          };
        }
        let commits = 0;
        const commit = steps.commit;
        const rollback = steps.rollback;
        steps.commit = async (data) => {
          commits++;
          if (phase === 'cutover' || phase === 'rollback') {
            store.value = 'dang-do';
            throw diskError();
          }
          return commit(data);
        };
        if (phase === 'stage') steps.stage = async () => { throw diskError(); };
        if (phase === 'snapshot') steps.snapshot = async () => { throw diskError(); };
        if (phase === 'rollback') steps.rollback = async () => { throw diskError(); };
        let res, blocked;
        try {
          res = await attempt(() => runRestore(steps));
          if (phase === 'cleanup' || phase === 'rollback') blocked = await recoverRestore(steps);
        } finally { Object.assign(IDBObjectStore.prototype, originals); }
        const beforeRecovery = store.value;
        const recovered = await recoverRestore({ rollback });
        out['fault-' + code + '-' + phase] = { ok: res.ok, code: res.code, commits, blocked: blocked?.state,
          beforeRecovery, recovered: recovered.state, value: store.value };
      }
    }
    await wipe();
    return out;
  });
  assert.deepEqual(result.stage, { ok: false, value: 'cu', recover: 'none' });
  assert.deepEqual(result.write, { ok: false, value: 'cu', recover: 'none' });
  assert.deepEqual(result.postcheck, { ok: false, value: 'cu', recover: 'none' });
  assert.deepEqual(result.ok, { ok: true, value: 'moi', recover: 'none' });
  // Trước SNAPSHOT chưa ghi nhật ký: không có gì để phục hồi, kho còn nguyên. Từ SNAPSHOT đến POSTCHECK: hoàn nguyên về cũ. Sau dấu COMMITTED: giữ mới.
  for (const phase of ['PRECHECK', 'STAGED']) assert.deepEqual(result['crash-' + phase], { crashed: true, afterCrash: 'cu', state: 'none', finalValue: 'cu', again: 'none' }, phase);
  assert.deepEqual(result['crash-SNAPSHOT'], { crashed: true, afterCrash: 'cu', state: 'rolled_back', finalValue: 'cu', again: 'none' });
  assert.deepEqual(result['crash-COMMITTING'], { crashed: true, afterCrash: 'cu', state: 'rolled_back', finalValue: 'cu', again: 'none' });
  for (const phase of ['COMMITTED_DATA', 'POSTCHECK']) assert.deepEqual(result['crash-' + phase], { crashed: true, afterCrash: 'moi', state: 'rolled_back', finalValue: 'cu', again: 'none' }, phase);
  assert.deepEqual(result['crash-COMMITTED'], { crashed: true, afterCrash: 'moi', state: 'cleaned', finalValue: 'moi', again: 'none' });
  assert.deepEqual(result.rollbackFail, { code: 'RECOVERY_REQUIRED', stuck: 'recovery_required', blocked: 'RECOVERY_REQUIRED', healed: 'rolled_back', value: 'cu' });
  assert.equal(result.corrupt, 'recovery_required');
  assert.deepEqual(result.concurrent, { secondCode: 'RESTORE_BUSY', during: 'recovery_required:restore-in-progress', firstOk: true, value: 'moi', after: 'none' }, 'hai khôi phục đồng thời');
  for (const code of ['ENOSPC', 'EIO', 'EACCES']) {
    for (const phase of ['read', 'SNAPSHOT', 'COMMITTING', 'COMMITTED', 'cleanup', 'stage', 'snapshot', 'cutover', 'rollback']) {
      const name = 'fault-' + code + '-' + phase;
      const row = result[name];
      assert.equal(row.ok, phase === 'cleanup', name);
      if (phase === 'read' || phase === 'rollback') assert.equal(row.code, 'RECOVERY_REQUIRED', name);
      if (['SNAPSHOT', 'COMMITTING'].includes(phase)) assert.equal(row.code, 'JOURNAL_WRITE_FAILED', name);
      assert.equal(row.commits, ['COMMITTED', 'cleanup', 'cutover', 'rollback'].includes(phase) ? 1 : 0, name);
      assert.equal(row.blocked, ['rollback', 'cleanup'].includes(phase) ? 'recovery_required' : undefined, name);
      assert.equal(row.beforeRecovery, phase === 'cleanup' ? 'moi' : phase === 'rollback' ? 'dang-do' : 'cu', name);
      assert.equal(row.recovered, phase === 'cleanup' ? 'cleaned' : phase === 'rollback' ? 'rolled_back' : 'none', name);
      assert.equal(row.value, phase === 'cleanup' ? 'moi' : 'cu', name);
    }
  }

  // Two renderer pages share the same origin and journal; no second stage starts while the first page holds its lock.
  const other = await context.newPage();
  await other.goto(pathToFileURL(file).href);
  await other.addScriptTag({ content: source + '\nwindow.RJ = { runRestore, recoverRestore };' });
  await page.evaluate(() => {
    localStorage.setItem('restore-race-data', 'original');
    window.firstRestore = window.RJ.runRestore({
      stage: () => 'winner',
      snapshot: () => ({ data: localStorage.getItem('restore-race-data') }),
      commit: (value) => new Promise((resolve) => {
        window.finishFirstRestore = () => { localStorage.setItem('restore-race-data', value); resolve('committed'); };
      }),
      postcheck: () => {},
      rollback: (snap) => localStorage.setItem('restore-race-data', snap.data),
    });
  });
  await page.waitForFunction(() => typeof window.finishFirstRestore === 'function');
  assert.deepEqual(await other.evaluate(async () => {
    let staged = false;
    let code;
    try { await window.RJ.runRestore({ stage: () => { staged = true; } }); } catch (error) { code = error.code; }
    const during = await window.RJ.recoverRestore({ rollback: () => { throw new Error('unexpected rollback'); } });
    return { code, staged, during, data: localStorage.getItem('restore-race-data') };
  }), { code: 'RESTORE_BUSY', staged: false, during: { state: 'recovery_required', reason: 'restore-in-progress' }, data: 'original' });
  assert.equal(await page.evaluate(() => { window.finishFirstRestore(); return window.firstRestore; }), 'committed');
  assert.deepEqual(await other.evaluate(async () => ({
    data: localStorage.getItem('restore-race-data'), state: (await window.RJ.recoverRestore({ rollback: () => {} })).state,
  })), { data: 'winner', state: 'none' });
  console.log('PASS: Chromium IndexedDB restore — 27 injected disk failures, crash boundaries, rollback and two competing renderer pages.');
} finally {
  await browser.close();
}
