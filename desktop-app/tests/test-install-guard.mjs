// Cổng cài đặt (TC-64) với helper C# thật trên runner Windows: bộ cài từ chối khi còn journal giao dịch chưa kết thúc/hỏng, khóa danh mục do tiến trình sống giữ, hoặc ứng dụng đang báo bận;
// cho phép khi mọi thứ đã xong; không xóa hay sửa dữ liệu của người dùng.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, readdirSync } from 'node:fs';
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
  console.log('PASS: cổng cài đặt — journal chưa xong/hỏng, khóa danh mục, ứng dụng bận chặn cài (mã 33); xong hoặc tiến trình đã chết thì cho; không xóa dữ liệu.');
} finally { rmSync(root, { recursive: true, force: true }); }
