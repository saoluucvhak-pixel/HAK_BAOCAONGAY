// Cổng cài đặt (TC-64) với helper C# thật trên runner Windows: bộ cài từ chối khi còn journal giao dịch chưa kết thúc/hỏng, khóa danh mục do tiến trình sống giữ, hoặc ứng dụng đang báo bận;
// cho phép khi mọi thứ đã xong; không xóa hay sửa dữ liệu của người dùng.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

if (process.env.GITHUB_ACTIONS !== 'true' || process.platform !== 'win32' || !process.env.HAK_QA_LICENSE_DIR) throw new Error('Chỉ dùng trên runner Windows của CI.');
const helper = fileURLToPath(new URL('../build/license-bin/HAK-License.exe', import.meta.url));
const root = mkdtempSync(path.join(tmpdir(), 'hak-guard-'));
const ops = path.join(root, 'system', 'operations');
const guard = () => spawnSync(helper, ['install-guard'], { encoding: 'utf8', timeout: 30000, env: { ...process.env, HAK_WORKSPACE_DIR: root } });
const snapshot = () => JSON.stringify(readdirSync(root, { recursive: true }).sort());
try {
  assert.equal(guard().status, 0, 'không có gì đang ghi: được cài');
  mkdirSync(ops, { recursive: true });
  writeFileSync(path.join(ops, 'a.json'), JSON.stringify({ phase: 'CLEANED' })); writeFileSync(path.join(ops, 'b.json'), JSON.stringify({ phase: 'FAILED' }));
  assert.equal(guard().status, 0, 'giao dịch đã kết thúc: được cài');
  for (const phase of ['PREPARED', 'STAGED', 'VERIFIED', 'COMMITTING', 'COMMITTED']) {
    writeFileSync(path.join(ops, 'pending.json'), JSON.stringify({ phase }));
    const blocked = guard();
    assert.equal(blocked.status, 33, 'journal ' + phase + ' chưa kết thúc: chặn cài');
    assert.match(blocked.stderr, /giao dịch/i);
  }
  const before = snapshot(), content = readFileSync(path.join(ops, 'pending.json'), 'utf8');
  guard();
  assert.equal(snapshot(), before); assert.equal(readFileSync(path.join(ops, 'pending.json'), 'utf8'), content, 'cổng không xóa/sửa journal');
  rmSync(path.join(ops, 'pending.json'));
  writeFileSync(path.join(ops, 'corrupt.json'), '{hỏng'); assert.equal(guard().status, 33, 'journal hỏng: chặn (fail closed)');
  writeFileSync(path.join(ops, 'corrupt.json'), JSON.stringify({ khong: 'co-phase' })); assert.equal(guard().status, 33, 'journal thiếu phase: chặn');
  rmSync(path.join(ops, 'corrupt.json'));
  assert.equal(guard().status, 0);
  // Khóa danh mục: tiến trình còn sống (chính test này) chặn; tiến trình đã chết thì không.
  writeFileSync(path.join(root, 'companies.json.lock'), JSON.stringify({ pid: process.pid, start: Date.now(), nonce: 'x' }));
  assert.equal(guard().status, 33, 'khóa danh mục do tiến trình còn sống giữ: chặn');
  writeFileSync(path.join(root, 'companies.json.lock'), JSON.stringify({ pid: 2147483646, start: 1, nonce: 'x' }));
  assert.equal(guard().status, 0, 'khóa của tiến trình đã chết: không chặn');
  rmSync(path.join(root, 'companies.json.lock'));
  // Ứng dụng báo bận (đang có tác vụ ghi).
  writeFileSync(path.join(root, 'system', 'app-busy.json'), JSON.stringify({ pid: process.pid, since: new Date().toISOString() }));
  assert.equal(guard().status, 33, 'ứng dụng đang bận: chặn');
  writeFileSync(path.join(root, 'system', 'app-busy.json'), JSON.stringify({ pid: 2147483646, since: 'cu' }));
  assert.equal(guard().status, 0, 'dấu bận của tiến trình đã chết: không chặn');
  // Hàng rào Setup↔APP (setup-fence): giữ lock bằng pid + thời điểm khởi chạy của tiến trình Setup.
  const { spawn } = await import('node:child_process');
  const sleeper = () => spawn(process.execPath, ['-e', 'setTimeout(()=>{},60000)'], { stdio: 'ignore' });
  const fence = (action, pid) => spawnSync(helper, ['setup-fence', action, String(pid)], { encoding: 'utf8', timeout: 30000, env: { ...process.env, HAK_WORKSPACE_DIR: root } });
  const lockFile = path.join(root, 'system', 'setup.lock');
  const one = sleeper(), two = sleeper();
  await new Promise((resolve) => setTimeout(resolve, 400));
  assert.equal(fence('acquire', one.pid).status, 0, 'Setup thứ nhất giữ hàng rào');
  assert.equal(JSON.parse(readFileSync(lockFile, 'utf8')).pid, one.pid);
  assert.equal(fence('acquire', two.pid).status, 34, 'Setup thứ hai đồng thời bị từ chối (mã 34)');
  assert.equal(guard().status, 33, 'install-guard từ chối khi Setup khác đang giữ hàng rào');
  assert.equal(fence('release', two.pid).status, 0); assert.equal(JSON.parse(readFileSync(lockFile, 'utf8')).pid, one.pid, 'Setup không phải chủ không nhả được lock');
  one.kill('SIGKILL'); await new Promise((resolve) => one.once('exit', resolve));   // Setup bị dừng cưỡng chế
  assert.equal(guard().status, 0, 'Setup chủ đã bị dừng: lock hết hiệu lực, không chặn mãi');
  assert.equal(fence('acquire', two.pid).status, 0, 'Setup khác giành được hàng rào sau khi chủ bị dừng');
  writeFileSync(lockFile, JSON.stringify({ pid: two.pid, startMs: 1000, at: 'cu' }));   // pid sống nhưng khác thời điểm khởi chạy = pid đã đổi chủ
  const three = sleeper(); await new Promise((resolve) => setTimeout(resolve, 400));
  assert.equal(fence('acquire', three.pid).status, 0, 'pid tái sử dụng (khác thời điểm khởi chạy) không giữ được hàng rào');
  assert.equal(fence('release', three.pid).status, 0); assert.equal(existsSync(lockFile), false, 'chủ nhả đúng lock');
  assert.notEqual(fence('acquire', 2147483646).status, 0, 'tiến trình không tồn tại không giữ được hàng rào');
  two.kill('SIGKILL'); three.kill('SIGKILL');
  console.log('PASS: cổng cài đặt — journal chưa xong/hỏng, khóa danh mục, ứng dụng bận chặn cài (mã 33); xong hoặc tiến trình đã chết thì cho; không xóa dữ liệu.');
} finally { rmSync(root, { recursive: true, force: true }); }
