// STORAGE / TC-64 trên Windows thật (CHỈ CI Windows; CHƯA chạy được trên máy Linux của nhóm này): tranh chấp hàng rào Setup↔APP bằng helper C# thật.
// 1) N Setup (tiến trình thật) cùng giành hàng rào một lúc, nhiều vòng: ĐÚNG MỘT bên thành công (mã 0), các bên còn lại mã 34 (không bên nào giữ hai lần).
// 2) Lock CŨ (chủ đã bị dừng) + N Setup cùng giành: vẫn đúng một bên thắng (TOCTOU "xóa lock mới của người khác" bị kiểm tra ở đây).
// 3) install-guard khi hàng rào do Setup sống giữ → 33; check-only không đổi/xóa bất kỳ tệp nào (so sánh ảnh chụp thư mục).
// Lệnh CI cần thêm (không sửa workflow trong PR này): node desktop-app/tests/test-storage-windows-fence-race.mjs  (sau bước build helper, cùng điều kiện với test-install-guard.mjs).
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

if (process.env.GITHUB_ACTIONS !== 'true' || process.platform !== 'win32' || !process.env.HAK_QA_LICENSE_DIR) throw new Error('Chỉ dùng trên runner Windows của CI.');
const helper = fileURLToPath(new URL('../build/license-bin/HAK-License.exe', import.meta.url));
const root = mkdtempSync(path.join(tmpdir(), 'hak-fencerace-'));
const lockFile = path.join(root, 'system', 'setup.lock');
const env = { ...process.env, HAK_WORKSPACE_DIR: root };
const run = (args) => new Promise((resolve) => { const c = spawn(helper, args, { env, stdio: ['ignore', 'ignore', 'pipe'] }); let err = ''; c.stderr.on('data', (d) => { err += d; }); c.on('exit', (code) => resolve({ code, err })); });
const sleeper = () => spawn(process.execPath, ['-e', 'setTimeout(()=>{},120000)'], { stdio: 'ignore' });
const snapshot = () => JSON.stringify(readdirSync(root, { recursive: true }).sort().map((f) => { try { return f + ':' + readFileSync(path.join(root, f), 'utf8'); } catch { return f; } }));
const N = 6, ROUNDS = 8, procs = [];
try {
  mkdirSync(path.join(root, 'system'), { recursive: true });
  for (let round = 0; round < ROUNDS; round++) {
    const setups = Array.from({ length: N }, sleeper); procs.push(...setups);
    await new Promise((r) => setTimeout(r, 400));
    if (round % 2 === 1) writeFileSync(lockFile, JSON.stringify({ pid: 2147483646, startMs: 1000, at: 'cu' }));   // lock cũ của Setup đã chết
    const results = await Promise.all(setups.map((s) => run(['setup-fence', 'acquire', String(s.pid)])));
    const winners = results.map((r, i) => (r.code === 0 ? i : -1)).filter((i) => i >= 0);
    assert.equal(winners.length, 1, 'vòng ' + round + ': đúng một Setup giữ hàng rào, thực tế ' + winners.length + ' (mã: ' + results.map((r) => r.code).join(',') + ')');
    assert.ok(results.every((r, i) => i === winners[0] || r.code === 34), 'vòng ' + round + ': các Setup còn lại bị từ chối mã 34');
    assert.equal(JSON.parse(readFileSync(lockFile, 'utf8')).pid, setups[winners[0]].pid, 'lock mang pid của bên thắng');
    const before = snapshot();
    assert.equal((await run(['install-guard'])).code, 33, 'Setup sống giữ hàng rào: install-guard chặn');
    assert.equal(snapshot(), before, 'install-guard (check-only) không sửa/xóa gì');
    assert.equal((await run(['setup-fence', 'release', String(setups[winners[0]].pid)])).code, 0);
    for (const s of setups) s.kill('SIGKILL');
  }
  // 4) Dấu app-busy.json và khóa danh mục: pid TÁI SỬ DỤNG (pid sống nhưng khởi chạy lệch thời điểm ghi) không chặn cài mãi; chủ thật (đúng thời điểm) và dấu định dạng cũ (không startMs) vẫn chặn.
  {
    const live = sleeper(); procs.push(live);
    await new Promise((r) => setTimeout(r, 400));
    const busy = path.join(root, 'system', 'app-busy.json'), companies = path.join(root, 'companies.json.lock');
    const nowStart = Date.now() - 400;
    writeFileSync(busy, JSON.stringify({ pid: live.pid, startMs: 1000, since: 'cu' }));
    assert.equal((await run(['install-guard'])).code, 0, 'app-busy: pid sống nhưng khởi chạy lệch (pid tái sử dụng) không chặn');
    writeFileSync(busy, JSON.stringify({ pid: live.pid, startMs: nowStart, since: 'now' }));
    assert.equal((await run(['install-guard'])).code, 33, 'app-busy: chủ thật còn sống chặn');
    writeFileSync(busy, JSON.stringify({ pid: live.pid, since: 'dinh-dang-cu' }));
    assert.equal((await run(['install-guard'])).code, 33, 'app-busy định dạng cũ (không startMs), pid sống: chặn');
    rmSync(busy, { force: true });
    writeFileSync(companies, JSON.stringify({ pid: live.pid, start: 1000, nonce: 'aa' }));
    assert.equal((await run(['install-guard'])).code, 0, 'khóa danh mục: pid tái sử dụng không chặn');
    writeFileSync(companies, JSON.stringify({ pid: live.pid, start: nowStart, nonce: 'bb' }));
    assert.equal((await run(['install-guard'])).code, 33, 'khóa danh mục: chủ thật chặn');
    rmSync(companies, { force: true });
    // Lock Setup do pid tái sử dụng (sống nhưng lệch thời điểm) bị thu hồi; lock hỏng/rỗng cũng thu hồi; không để lại tệp .stale-* chứa lock sống.
    for (const stale of [JSON.stringify({ pid: live.pid, startMs: 1000, at: 'cu' }), '', '{hong']) {
      writeFileSync(lockFile, stale);
      const winner = sleeper(); procs.push(winner);
      await new Promise((r) => setTimeout(r, 300));
      assert.equal((await run(['setup-fence', 'acquire', String(winner.pid)])).code, 0, 'thu hồi lock cũ (' + stale.slice(0, 12) + ')');
      assert.equal(JSON.parse(readFileSync(lockFile, 'utf8')).pid, winner.pid);
      assert.deepEqual(readdirSync(path.join(root, 'system')).filter((f) => f.includes('.stale-')), [], 'không để lại tệp .stale-*');
      assert.equal((await run(['setup-fence', 'release', String(winner.pid)])).code, 0);
    }
    // Lock Setup của chủ thật còn sống: Setup khác không thu hồi, không đổi nội dung.
    const owner = sleeper(), other = sleeper(); procs.push(owner, other);
    await new Promise((r) => setTimeout(r, 400));
    assert.equal((await run(['setup-fence', 'acquire', String(owner.pid)])).code, 0);
    const held = readFileSync(lockFile, 'utf8');
    assert.equal((await run(['setup-fence', 'acquire', String(other.pid)])).code, 34);
    assert.equal(readFileSync(lockFile, 'utf8'), held, 'lock của chủ sống không bị đổi');
  }
  console.log('PASS: STORAGE Windows fence race — ' + ROUNDS + ' vòng x ' + N + ' Setup đồng thời (kể cả lock cũ): đúng một bên thắng, install-guard chặn và không mutate.');
} finally { for (const p of procs) { try { p.kill('SIGKILL'); } catch { /* đã thoát */ } } rmSync(root, { recursive: true, force: true }); }
