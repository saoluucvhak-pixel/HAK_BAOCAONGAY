'use strict';
// STORAGE: quét lỗi hệ tệp theo THỨ TỰ (lỗi ở lần gọi ghi thứ k, k = 1…N) cho CREATE_COMPANY / RELINK_COMPANY / REMOVE_COMPANY của workspaces+journal+registry:
// với MỌI k, sau lỗi và sau khi "khởi động lại" (recover trên đối tượng mới) trạng thái phải nhất quán: danh mục chỉ ở trạng thái cũ HOẶC mới, dữ liệu người dùng còn nguyên byte,
// không còn giao dịch treo (hoặc RECOVERY_REQUIRED giữ nguyên bằng chứng), không tạo công ty trắng, không ghi sang công ty khác. Bổ sung: lặp recover nhiều lần là bất biến (idempotent).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createWorkspaces } = require('../workspaces');

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'hak-jfault-')));
let n = 0;
const WRITE_OPS = ['writeSync', 'writeFileSync', 'fsyncSync', 'renameSync', 'linkSync', 'mkdirSync', 'openSync', 'copyFileSync', 'rmSync'];
let armed = null, count = 0, tripped = false, leaked = 0;
const originals = {};
for (const m of WRITE_OPS) {
  originals[m] = fs[m];
  fs[m] = function (...args) {
    if (armed) {
      if (m === 'openSync' && typeof args[1] === 'string' && args[1] === 'r') return originals[m].apply(this, args);   // chỉ mở để GHI
      if (++count === armed.k) { tripped = true; const e = new Error(armed.code + ': mô phỏng ' + m); e.code = armed.code; throw e; }
    }
    return originals[m].apply(this, args);
  };
}
const run = (k, code, fn) => { armed = { k, code }; count = 0; tripped = false; try { return { value: fn() }; } catch (error) { return { error }; } finally { armed = null; } };
const sweepOf = (sc) => {
  const results = [];
  for (let k = 1; k <= 400; k++) {
    const c = sc.make();
    const code = ['ENOSPC', 'EIO', 'EACCES'][k % 3];
    const r = run(k, code, () => sc.act(c));
    if (!tripped) { results.push({ k, completed: true }); break; }   // đã quét hết các lần gọi ghi của thao tác
    // "Khởi động lại" = tiến trình mới: khóa danh mục còn sót của tiến trình cũ (nhả khóa bị lỗi) tự hết hiệu lực khi chủ chết; ở đây ghi nhận rồi dọn thay cho bước đó.
    const lockPath = path.join(c.root, 'companies.json.lock');
    if (fs.existsSync(lockPath)) { leaked++; fs.rmSync(lockPath, { force: true }); }
    const reopened = c.open();
    let first, second;
    try { first = reopened.recover(); second = c.open().recover(); } catch (error) { assert.fail(sc.name + ' k=' + k + ': recover ném lỗi ' + error.message); }
    sc.check(c, r, first, k);
    assert.deepEqual(JSON.stringify(second.results ? second.results.map((x) => x.outcome) : second.code), JSON.stringify(second.results ? [] : second.code), sc.name + ' k=' + k + ': recover lần hai không còn việc (idempotent)');
    results.push({ k, error: r.error && r.error.code });
  }
  assert.ok(results.length > 3, sc.name + ': phải quét được nhiều điểm lỗi');
  assert.equal(results[results.length - 1].completed, true, sc.name + ': quét đến hết thao tác (không bị cắt ở 400)');
  return results.length - 1;
};
function base() {
  const b = path.join(tmp, 'c' + ++n), root = path.join(b, 'local'), data = path.join(b, 'roaming'), docs = path.join(b, 'docs');
  fs.mkdirSync(data, { recursive: true });
  const license = path.join(b, 'p.lic'); fs.writeFileSync(license, 'LIC-' + n);
  const open = () => createWorkspaces({ rootDir: root, defaultDataDir: data, documentsDir: docs });
  return { b, root, docs, license, open, ws: open() };
}
const items = (ws) => ws.registry.snapshot().items;

(async () => {
  const counts = {};
  // CREATE
  counts.create = sweepOf({
    name: 'CREATE', make: () => base(),
    act: (c) => { c.dir = path.join(c.docs, 'N'); const r = c.ws.create({ folder: c.dir, licenseFile: c.license, company: { TenCty: 'Cty Moi (gia)', MST: '0100000031' } }); if (r.ok) c.ws.confirmCreate(r.operationId); return r; },
    check: (c, r, rec) => {
      const list = items(c.open());
      assert.ok(list.length <= 1, 'không quá một công ty');
      if (list.length === 1) assert.equal(list[0].mst, '0100000031');
      else assert.ok(!fs.existsSync(path.join(c.dir, 'license.haklic')) || rec.ok === false, 'không có công ty mà vẫn để lại giấy phép mồ côi (trừ khi RECOVERY_REQUIRED giữ bằng chứng)');
      assert.equal(fs.readFileSync(c.license, 'utf8').startsWith('LIC-'), true, 'giấy phép nguồn của người dùng còn nguyên');
      const pending = c.open().journal.pending();
      assert.ok(rec.ok === true ? pending.ops.length === 0 : true, 'recover ok ⇒ không giao dịch treo');
    },
  });
  // RELINK (thư mục dữ liệu bị di chuyển)
  const prep = () => {
    const c = base(); c.dir = path.join(c.docs, 'R');
    const made = c.ws.create({ folder: c.dir, licenseFile: c.license, company: { TenCty: 'Cty R (gia)', MST: '0100000032' } }); c.ws.confirmCreate(made.operationId);
    fs.writeFileSync(path.join(c.dir, 'du-lieu.txt'), 'GIU-NGUYEN'); c.id = made.entry.id; c.moved = path.join(c.b, 'moi', 'R2');
    fs.mkdirSync(path.dirname(c.moved), { recursive: true }); fs.renameSync(c.dir, c.moved); return c;
  };
  counts.relink = sweepOf({
    name: 'RELINK', make: prep, act: (c) => c.ws.relinkCompany(c.id, c.moved),
    check: (c, r, rec) => {
      const item = items(c.open()).find((i) => i.id === c.id);
      assert.ok(item && [c.dir, c.moved].includes(item.dataDir), 'dataDir chỉ là cũ hoặc mới: ' + (item && item.dataDir));
      assert.equal(fs.readFileSync(path.join(c.moved, 'du-lieu.txt'), 'utf8'), 'GIU-NGUYEN', 'dữ liệu nguyên byte, không bị nhân bản/ghi chéo');
      assert.equal(fs.existsSync(c.dir), false, 'không tạo lại thư mục cũ trắng');
      assert.equal(items(c.open()).length, 1);
    },
  });
  // REMOVE
  counts.remove = sweepOf({
    name: 'REMOVE', make: () => { const c = prep(); fs.renameSync(c.moved, c.dir); return c; }, act: (c) => c.ws.removeCompany(c.id),
    check: (c) => {
      const left = items(c.open());
      assert.ok(left.length <= 1);
      assert.equal(fs.readFileSync(path.join(c.dir, 'du-lieu.txt'), 'utf8'), 'GIU-NGUYEN', 'gỡ khỏi danh mục KHÔNG xóa dữ liệu người dùng');
    },
  });
  // RENEW_LICENSE: mô phỏng đúng thứ tự của main.js ở pha COMMITTING (ghi cấu hình mới rồi thay giấy phép bằng đổi tên file chờ). Sau lỗi (+ abort trong phiên như main.js làm) và "khởi động lại":
  // giấy phép + cấu hình luôn CÙNG một thế hệ (cũ-cũ hoặc mới-mới), không để lại file chờ khi recover ok, nguồn sự thật là file giấy phép.
  const prepRenew = () => {
    const c = base(); c.dir = path.join(c.docs, 'N');
    const made = c.ws.create({ folder: c.dir, licenseFile: c.license, company: { TenCty: 'Cty N (gia)', MST: '0100000033' } }); c.ws.confirmCreate(made.operationId);
    c.item = made.entry; c.lic = path.join(c.item.licenseDir, 'license.haklic'); c.cfg = path.join(c.item.dataDir, 'company-config.json');
    c.session = 'ab'.repeat(16); c.pending = c.lic + '.pending-' + c.session;
    fs.writeFileSync(c.lic, 'LICENSE-OLD'); fs.writeFileSync(c.cfg, '{"TenCty":"cu"}'); fs.writeFileSync(c.pending, 'LICENSE-NEW');
    return c;
  };
  counts.renew = sweepOf({
    name: 'RENEW_LICENSE', make: prepRenew,
    act: (c) => {
      const r = c.ws.renewal; let op = null;
      try {
        op = r.begin({ companyId: c.item.id, session: c.session });
        r.advance(op, 'VERIFIED'); r.advance(op, 'COMMITTING');
        fs.writeFileSync(c.cfg, '{"TenCty":"moi"}'); fs.renameSync(c.pending, c.lic);
        r.committed(op); r.finish(op);
      } catch (error) { if (op) { try { r.abort(op); } catch { /* ổ vẫn lỗi: để khởi động lại phục hồi */ } } throw error; }
    },
    check: (c, r, rec) => {
      const lic = fs.readFileSync(c.lic, 'utf8'), cfg = JSON.parse(fs.readFileSync(c.cfg, 'utf8')).TenCty;
      assert.ok((lic === 'LICENSE-OLD' && cfg === 'cu') || (lic === 'LICENSE-NEW' && cfg === 'moi'), 'giấy phép và cấu hình cùng thế hệ: ' + lic + '/' + cfg);
      if (lic === 'LICENSE-NEW') assert.equal(fs.existsSync(c.pending), false, 'giấy phép mới đã có hiệu lực ⇒ không còn file chờ (giấy phép cũ: file chờ có thể còn vì luồng chưa/không bắt đầu giao dịch)');
      if (rec.ok === true) assert.equal(c.open().journal.pending().ops.length, 0, 'recover ok ⇒ không giao dịch treo');
      assert.equal(items(c.open()).length, 1);
    },
  });
  // BIND_LEGACY_MST (gắn MST cho dữ liệu legacy): cấu hình chỉ là bản CŨ nguyên vẹn hoặc bản MỚI nguyên vẹn; hoàn tất (CLEANED) ⇒ cấu hình mới, FAILED/không có giao dịch ⇒ cấu hình cũ.
  const prepBind = () => { const c = base(); c.cfg = path.join(c.b, 'roaming', 'company-config.json'); fs.writeFileSync(c.cfg, JSON.stringify({ TenCty: 'Cty cu', MST: '' })); return c; };
  counts.bind = sweepOf({
    name: 'BIND_LEGACY_MST', make: prepBind,
    act: (c) => {
      let op = null;
      try {
        op = c.ws.beginLegacyBind({ companyId: 'default', mst: '0100000034', dataDir: path.join(c.b, 'roaming'), evidence: 'ten+dia chi' });
        fs.writeFileSync(c.cfg, JSON.stringify({ TenCty: 'Cty cu', MST: '0100000034' }));
        c.ws.finishLegacyBind(op);
      } catch (error) { if (op) { try { c.ws.abortLegacyBind(op); } catch { /* ổ vẫn lỗi: để khởi động lại phục hồi */ } } throw error; }
    },
    check: (c, r, rec) => {
      let cfg; try { cfg = JSON.parse(fs.readFileSync(c.cfg, 'utf8')); } catch { assert.fail('cấu hình bị cắt cụt/hỏng sau lỗi ghi'); }
      assert.ok(cfg.MST === '' || cfg.MST === '0100000034', 'MST chỉ là cũ hoặc mới: ' + cfg.MST);
      const phases = (c.open().journal.pending().ops || []).map((o) => o.phase);
      if (rec.ok === true) assert.equal(phases.length, 0, 'recover ok ⇒ không giao dịch treo');
      const jdir = c.open().journal.dir;
      const final = !fs.existsSync(jdir) ? [] : fs.readdirSync(jdir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(path.join(jdir, f), 'utf8')).phase);
      if (cfg.MST === '0100000034' && rec.ok === true) assert.ok(final.length === 0 || final.every((x) => x === 'CLEANED'), 'cấu hình mới chỉ khi giao dịch đã CLEANED: ' + final + ' k=' + (r.error && r.error.message));
    },
  });
  for (const m of WRITE_OPS) fs[m] = originals[m];
  console.log('PASS: STORAGE journal fault sweep — lỗi ghi ở từng lần gọi (CREATE ' + counts.create + ', RELINK ' + counts.relink + ', REMOVE ' + counts.remove + ', RENEW_LICENSE ' + counts.renew + ', BIND_LEGACY_MST ' + counts.bind + ' điểm), recover idempotent, dữ liệu nguyên, không công ty trắng; ' + leaked + ' lần khóa danh mục còn sót khi nhả khóa lỗi (tự hết hiệu lực khi khởi động lại).');
})().catch((e) => { for (const m of WRITE_OPS) fs[m] = originals[m]; console.error(e); process.exit(1); }).finally(() => { for (const m of WRITE_OPS) fs[m] = originals[m]; fs.rmSync(tmp, { recursive: true, force: true }); });
