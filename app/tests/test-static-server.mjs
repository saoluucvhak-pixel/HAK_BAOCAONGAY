// P0-A4: server tĩnh — chỉ bind 127.0.0.1, URL mã hóa lỗi trả 400 (không sập), chặn thoát khỏi dist kể cả thư mục anh em cùng tiền tố.
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createStaticServer, resolveRequest } from '../server.mjs';

const root = mkdtempSync(path.join(tmpdir(), 'hak-static-'));
const dist = path.join(root, 'dist'), evil = path.join(root, 'dist-evil');
mkdirSync(path.join(dist, 'sub'), { recursive: true }); mkdirSync(evil);
writeFileSync(path.join(dist, 'index.html'), '<h1>ok</h1>'); writeFileSync(path.join(dist, 'sub', 'a.js'), 'x=1');
writeFileSync(path.join(evil, 'secret.txt'), 'BÍ MẬT'); writeFileSync(path.join(root, 'outside.txt'), 'NGOÀI');

// Hàm thuần: trước/sau
assert.equal(resolveRequest('/', dist).filePath, path.join(dist, 'index.html'));
assert.equal(resolveRequest('/sub/a.js?x=1', dist).filePath, path.join(dist, 'sub', 'a.js'));
assert.equal(resolveRequest('/%E0%A4%A', dist).status, 400, 'URL mã hóa lỗi → 400 (trước đây decodeURIComponent ném lỗi làm sập tiến trình)');
assert.equal(resolveRequest('/a%00b', dist).status, 400, 'byte NUL → 400');
for (const bad of ['/../outside.txt', '/%2e%2e/outside.txt', '/..%2foutside.txt', '/../dist-evil/secret.txt', '/sub/../../outside.txt', '//..//outside.txt'])
  assert.equal(resolveRequest(bad, dist).status, 403, bad + ' phải bị chặn');
// Dấu \\ chỉ là dấu phân cách trên Windows: ở đó phải bị chặn; ở nền tảng khác nó chỉ là một ký tự trong tên tệp NẰM TRONG dist (an toàn).
const backslash = resolveRequest('/..\\outside.txt', dist);
if (process.platform === 'win32') assert.equal(backslash.status, 403, '..\\ phải bị chặn trên Windows');
else assert(backslash.status === 403 || backslash.filePath.startsWith(dist + path.sep), '..\\ không được thoát khỏi dist');
// Thư mục anh em có cùng tiền tố "dist": startsWith(DIST_DIR) thuần túy sẽ cho qua; so với DIST_DIR + sep thì chặn.
assert.equal(resolveRequest('/../dist-evil/secret.txt', dist).status, 403);

// Máy chủ thật: bind loopback, trả mã đúng, không rò rỉ.
const server = createStaticServer(dist);
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const { port, address } = server.address();
assert.equal(address, '127.0.0.1', 'chỉ lắng nghe 127.0.0.1');
const get = (url) => new Promise((resolve, reject) => http.get({ host: '127.0.0.1', port, path: url }, (res) => { let body = ''; res.on('data', (c) => { body += c; }); res.on('end', () => resolve({ status: res.statusCode, body })); }).on('error', reject));
try {
  assert.deepEqual(await get('/'), { status: 200, body: '<h1>ok</h1>' });
  assert.equal((await get('/sub/a.js')).status, 200);
  assert.equal((await get('/nope.html')).status, 404);
  assert.equal((await get('/%E0%A4%A')).status, 400);
  for (const bad of ['/../outside.txt', '/%2e%2e/outside.txt', '/../dist-evil/secret.txt']) { const r = await get(bad); assert.equal(r.status, 403, bad); assert(!r.body.includes('BÍ MẬT') && !r.body.includes('NGOÀI'), 'không rò rỉ nội dung'); }
  assert.equal((await get('/')).status, 200, 'server vẫn sống sau các yêu cầu xấu');
} finally { server.close(); rmSync(root, { recursive: true, force: true }); }
const source = readFileSync(new URL('../server.mjs', import.meta.url), 'utf8');
assert(/server\.listen\(PORT, HOST,/.test(source) && /const HOST = '127\.0\.0\.1'/.test(source), 'server.mjs bind tường minh 127.0.0.1');
console.log('PASS: server tĩnh — bind 127.0.0.1, 400 cho URL lỗi, 403 cho mọi thoát khỏi dist (kể cả dist-evil), vẫn sống sau yêu cầu xấu.');
