// Lỗi khi ghi báo cáo kiểm lâm ra thư mục: hết dung lượng, mất quyền ghi, tiến trình bị giết giữa chừng, vượt 50 MB, hủy chọn thư mục, đổi công ty giữa lúc xuất.
// Nguyên tắc cần giữ: KHÔNG BAO GIỜ để lại tệp .pdf/.xlsx/.docx dở dang (cụt) trong thư mục báo cáo; lỗi phải có thông báo tiếng Việt rõ.
// Bằng chứng: kiểm thử mã nguồn (node), mô phỏng lỗi ghi bằng cách thay fs.writeFileSync; KHÔNG phải EXE production.
// Chạy: node desktop-app/tests/test-forestry-export-failures.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { createTaskRegistry } = require('../task-registry.js');

const forestryPath = path.resolve(__dirname, '..', 'forestry-export.js');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hak-forestry-fail-'));
const make = (root, extra = {}) => {
  const userData = path.join(root, 'userData'); const folder = path.join(root, 'Bao cao');
  fs.mkdirSync(userData, { recursive: true }); fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(userData, 'forestry-export-folder.json'), JSON.stringify({ folder }));
  const { createForestryExport } = require(forestryPath);
  return { folder, userData, api: createForestryExport({ dialog: { showOpenDialog: async () => ({ canceled: true, filePaths: [] }) }, getWindow: () => null, userDataDir: userData, ...extra }) };
};
const payload = (bytes, format = 'pdf') => ({ from: '2026-11-01', to: '2026-11-30', format, bytes });
const listing = (dir) => fs.readdirSync(dir).sort();
const pdfBytes = () => new Uint8Array(Buffer.from('%PDF-1.3\n' + 'x'.repeat(4000) + '\n%%EOF'));
const real = fs.writeFileSync;
function patchWrite(behaviour) {
  fs.writeFileSync = function (file, data, options) {
    const target = String(file);
    if (!target.includes('Bao cao')) return real.apply(this, arguments);
    return behaviour(target, data, options, real);
  };
}
const unpatch = () => { fs.writeFileSync = real; };
const results = [];
const check = async (name, fn) => { await fn(); results.push(name); };

(async () => {
  await check('ghi bình thường: có đúng một tệp, không tệp tạm sót lại', async () => {
    const ctx = make(path.join(tmp, 'ok'));
    const saved = await ctx.api.save(payload(pdfBytes()));
    assert.equal(saved.ok, true);
    assert.deepEqual(listing(ctx.folder), ['BaoCaoKiemLam_2026-11-01_2026-11-30.pdf']);
    assert.deepEqual(fs.readFileSync(saved.destination), Buffer.from(pdfBytes()));
  });

  await check('hết dung lượng giữa chừng (ENOSPC sau nửa tệp): báo lỗi rõ, thư mục KHÔNG còn tệp dở dang', async () => {
    const ctx = make(path.join(tmp, 'enospc'));
    patchWrite((target, data, options, write) => {
      write(target, Buffer.from(data).subarray(0, Math.floor(data.length / 2)), options); // nửa tệp đã xuống đĩa
      const error = new Error('ENOSPC: no space left on device, write'); error.code = 'ENOSPC'; throw error;
    });
    let saved;
    try { saved = await ctx.api.save(payload(pdfBytes())); } finally { unpatch(); }
    assert.equal(saved.ok, false);
    assert.match(saved.error, /^Không ghi được file: /);
    assert.deepEqual(listing(ctx.folder), [], 'không được để lại tệp cụt: ' + JSON.stringify(listing(ctx.folder)));
  });

  await check('mất quyền ghi (EACCES/EPERM): báo lỗi rõ, không tạo tệp', async () => {
    for (const code of ['EACCES', 'EPERM', 'EROFS']) {
      const ctx = make(path.join(tmp, 'perm-' + code));
      patchWrite(() => { const error = new Error(code + ': permission denied'); error.code = code; throw error; });
      let saved;
      try { saved = await ctx.api.save(payload(pdfBytes('x'), 'xlsx')); } finally { unpatch(); }
      assert.equal(saved.ok, false, code);
      assert.match(saved.error, /^Không ghi được file: /, code);
      assert.deepEqual(listing(ctx.folder), [], code);
    }
  });

  await check('thư mục bị xóa sau khi chọn: mã no-folder để giao diện cho chọn lại, không tạo gì', async () => {
    const ctx = make(path.join(tmp, 'gone'));
    fs.rmSync(ctx.folder, { recursive: true });
    const saved = await ctx.api.save(payload(pdfBytes()));
    assert.deepEqual(saved, { ok: false, code: 'no-folder', error: 'Chưa chọn thư mục lưu.' });
  });

  await check('tiến trình bị giết (SIGKILL) giữa lúc ghi: không có tệp .pdf/.xlsx/.docx dở dang', async () => {
    const ctx = make(path.join(tmp, 'kill'));
    const child = `
      const fs = require('node:fs');
      const real = fs.writeFileSync;
      fs.writeFileSync = function (file, data, options) {
        if (!String(file).includes('Bao cao')) return real.apply(this, arguments);
        real(file, Buffer.from(data).subarray(0, Math.floor(data.length / 2)), options); // nửa tệp rồi bị giết
        process.kill(process.pid, 'SIGKILL');
      };
      const { createForestryExport } = require(${JSON.stringify(forestryPath)});
      const api = createForestryExport({ dialog: {}, getWindow: () => null, userDataDir: ${JSON.stringify(ctx.userData)} });
      api.save({ from: '2026-11-01', to: '2026-11-30', format: 'pdf', bytes: new Uint8Array(Buffer.from('%PDF-1.3\\n' + 'x'.repeat(4000))) });
    `;
    const run = spawnSync(process.execPath, ['-e', child], { encoding: 'utf8' });
    assert(run.signal === 'SIGKILL' || run.status !== 0, 'tiến trình con phải bị giết: ' + run.signal + '/' + run.status);
    const visible = listing(ctx.folder).filter((name) => /\.(pdf|xlsx|docx)$/i.test(name));
    assert.deepEqual(visible, [], 'sau khi bị giết, không có tệp báo cáo giả: ' + JSON.stringify(listing(ctx.folder)));
  });

  await check('tệp .part mồ côi sau SIGKILL được dọn ở lần lưu sau (chỉ tệp mồ côi, không đụng tệp báo cáo hay tệp lạ)', async () => {
    const ctx = make(path.join(tmp, 'orphan'));
    const old = new Date(Date.now() - 10 * 60_000);
    const orphan = path.join(ctx.folder, '.BaoCaoKiemLam_2026-11-01_2026-11-30.99999999.deadbeef.part'); // pid không tồn tại
    const fresh = path.join(ctx.folder, '.BaoCaoKiemLam_2026-11-01_2026-11-30.99999998.cafebabe.part'); // mới ghi < 60 giây: giữ
    const alive = path.join(ctx.folder, '.BaoCaoKiemLam_2026-11-01_2026-11-30.' + process.ppid + '.0badf00d.part'); // tiến trình khác còn sống: giữ
    const stranger = path.join(ctx.folder, 'ghi-chu.part'); const report = path.join(ctx.folder, 'BaoCaoKiemLam_2026-10-01_2026-10-31.pdf');
    for (const file of [orphan, fresh, alive, stranger, report]) fs.writeFileSync(file, 'x');
    for (const file of [orphan, alive, stranger, report]) fs.utimesSync(file, old, old);
    const saved = await ctx.api.save(payload(pdfBytes()));
    assert.equal(saved.ok, true);
    assert.deepEqual(listing(ctx.folder), [path.basename(alive), path.basename(fresh), 'BaoCaoKiemLam_2026-10-01_2026-10-31.pdf', 'BaoCaoKiemLam_2026-11-01_2026-11-30.pdf', 'ghi-chu.part'].sort());
  });

  await check('đúng 50 MB ghi được, quá 50 MB bị từ chối rõ ràng và không tạo tệp', async () => {
    const ctx = make(path.join(tmp, 'limit'));
    const exactly = new Uint8Array(50 * 1024 * 1024); exactly.set([0x25, 0x50, 0x44, 0x46]);
    const ok = await ctx.api.save(payload(exactly));
    assert.equal(ok.ok, true);
    assert.equal(fs.statSync(ok.destination).size, 50 * 1024 * 1024);
    fs.rmSync(ok.destination);
    const over = new Uint8Array(50 * 1024 * 1024 + 1);
    const rejected = await ctx.api.save(payload(over));
    assert.deepEqual(rejected, { ok: false, error: 'File quá lớn (tối đa 50 MB).' });
    assert.deepEqual(listing(ctx.folder), [], 'vượt giới hạn: không ghi tệp nào');
  });

  await check('nội dung/định dạng/ngày không hợp lệ bị từ chối, không tạo tệp', async () => {
    const ctx = make(path.join(tmp, 'bad'));
    for (const bad of [payload(new Uint8Array(0)), payload([1, 2, 3]), payload(pdfBytes(), 'exe'), { ...payload(pdfBytes()), from: '2026-02-30' }, { ...payload(pdfBytes()), to: '../x' }, null, 'x']) {
      assert.equal((await ctx.api.save(bad)).ok, false);
    }
    assert.deepEqual(listing(ctx.folder), []);
  });

  await check('hủy hộp thoại chọn thư mục: không phải lỗi, không đổi thư mục đã nhớ', async () => {
    const ctx = make(path.join(tmp, 'cancel'));
    assert.deepEqual(await ctx.api.choose(), { ok: true, canceled: true });
    assert.equal(ctx.api.folder(), ctx.folder);
  });

  await check('đổi công ty giữa lúc xuất: thư mục trùng dữ liệu công ty khác bị chặn ngay trước khi ghi', async () => {
    let conflict = false;
    const ctx = make(path.join(tmp, 'switch'), { validateFolder: (dir) => { if (conflict) { const error = new Error('x'); error.code = 'DATA_DIR_CONFLICT'; error.safeMessage = 'Thư mục này đang chứa dữ liệu của công ty khác.'; throw error; } return dir; } });
    assert.equal((await ctx.api.save(payload(pdfBytes()))).ok, true);
    fs.rmSync(path.join(ctx.folder, 'BaoCaoKiemLam_2026-11-01_2026-11-30.pdf'));
    conflict = true; // công ty đang mở đã đổi: thư mục đã nhớ nay thuộc ranh giới dữ liệu khác
    const blocked = await ctx.api.save(payload(pdfBytes()));
    assert.equal(blocked.ok, false);
    assert.equal(blocked.code, 'DATA_DIR_CONFLICT');
    assert.match(blocked.error, /Hãy chọn lại thư mục lưu\.$/);
    assert.deepEqual(listing(ctx.folder), []);
  });

  await check('đổi công ty chờ lệnh lưu đang chạy xong (sổ tác vụ), không cắt ngang', async () => {
    const tasks = createTaskRegistry();
    const ctx = make(path.join(tmp, 'drain'));
    let release; const gate = new Promise((resolve) => { release = resolve; });
    const end = tasks.begin('forestry-export-save');
    const handler = (async () => { await gate; return ctx.api.save(payload(pdfBytes())); })().finally(end);
    let drained = false;
    const drain = tasks.drain({ timeoutMs: 5000 }).then((result) => { drained = true; return result; });
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.equal(drained, false, 'còn lệnh lưu đang chạy thì chưa được đổi công ty');
    release();
    assert.equal((await handler).ok, true);
    assert.deepEqual(await drain, { drained: true, active: [] });
    assert.deepEqual(listing(ctx.folder), ['BaoCaoKiemLam_2026-11-01_2026-11-30.pdf']);
  });

  await check('ổ không hỗ trợ liên kết cứng (EPERM): vẫn lưu được bằng đổi tên, không ghi đè tệp có sẵn', async () => {
    const ctx = make(path.join(tmp, 'nolink'));
    fs.writeFileSync(path.join(ctx.folder, 'BaoCaoKiemLam_2026-11-01_2026-11-30.pdf'), 'cu');
    const realLink = fs.linkSync;
    fs.linkSync = () => { const error = new Error('EPERM: operation not permitted, link'); error.code = 'EPERM'; throw error; };
    let saved;
    try { saved = await ctx.api.save(payload(pdfBytes())); } finally { fs.linkSync = realLink; }
    assert.equal(saved.ok, true);
    assert.equal(path.basename(saved.destination), 'BaoCaoKiemLam_2026-11-01_2026-11-30 (2).pdf');
    assert.equal(fs.readFileSync(path.join(ctx.folder, 'BaoCaoKiemLam_2026-11-01_2026-11-30.pdf'), 'utf8'), 'cu');
    assert.equal(listing(ctx.folder).length, 2);
  });

  await check('hai lệnh lưu cùng khoảng ngày không ghi đè nhau và không để tệp tạm', async () => {
    const ctx = make(path.join(tmp, 'twice'));
    const [a, b] = await Promise.all([ctx.api.save(payload(pdfBytes())), ctx.api.save(payload(pdfBytes()))]);
    assert.equal(a.ok && b.ok, true);
    assert.notEqual(a.destination, b.destination);
    assert.equal(listing(ctx.folder).length, 2);
  });
})().then(() => {
  console.log('PASS: lỗi ghi báo cáo kiểm lâm — ' + results.length + ' tình huống (' + results.join('; ') + ').');
}).catch((error) => { unpatch(); console.error('FAIL sau các bước: ' + results.join(' | ')); console.error(error); process.exitCode = 1; }).finally(() => { unpatch(); fs.rmSync(tmp, { recursive: true, force: true }); });
