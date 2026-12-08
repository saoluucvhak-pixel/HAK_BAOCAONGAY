// Kiểm tra công cụ trao đổi (desktop-app/tests/exchange) KHÔNG lọt vào gói cài production (EXE/asar/extraFiles).
// Chạy: node desktop-app/tests/exchange/test-not-in-production.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const desktop = path.resolve(here, '../..');
const root = path.resolve(desktop, '..');
let pass = 0, failN = 0;
function t(name, fn) { try { fn(); pass++; console.log(`  ok   ${name}`); } catch (e) { failN++; console.log(`  FAIL ${name}: ${e.message}`); } }
console.log('Kiểm tra công cụ trao đổi không nằm trong gói production');

const pkg = JSON.parse(fs.readFileSync(path.join(desktop, 'package.json'), 'utf8'));
const build = pkg.build || {};
const trackedAll = (() => { try { return execFileSync('git', ['ls-files', '-z'], { cwd: desktop, encoding: 'utf8' }).split('\0').filter(Boolean); } catch { return null; } })();
const walk = (d, base = d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.name === 'node_modules' || e.name === 'release') ? [] : e.isDirectory() ? walk(path.join(d, e.name), base) : [path.relative(base, path.join(d, e.name)).split(path.sep).join('/')]);
const files = trackedAll ? trackedAll.map((f) => f.split(path.sep).join('/')) : walk(desktop);
const rel = (f) => f.replace(/^\.\//, '');
const globRe = (g) => new RegExp('^' + rel(g).replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*\*\/\*/g, '\u0001').replace(/\*\*/g, '\u0002').replace(/\*/g, '[^/]*').replace(/\u0001/g, '.*').replace(/\u0002/g, '.*') + '$');
const isExchange = (f) => /(^|\/)tests\/exchange(\/|$)/.test(f) || /hak-owner-exchange|exchange-cli|exchange\.mjs/.test(f);

t('có thư mục tests/exchange trong cây nguồn (để phép kiểm có nghĩa)', () => {
  assert.ok(files.some((f) => f.startsWith('tests/exchange/exchange.mjs')));
});
t('build.files là danh sách trắng không chứa tests/ hay exchange', () => {
  assert.ok(Array.isArray(build.files) && build.files.length > 0, 'build.files phải là danh sách trắng tường minh');
  for (const g of build.files) {
    assert.ok(!g.startsWith('!'), 'không dùng mẫu loại trừ');
    assert.ok(!/(^|\/)tests?(\/|$)|exchange/i.test(g), `mẫu ${g} chạm tests/exchange`);
  }
});
t('tập tệp thực sự khớp build.files (+ extraFiles/extraResources) không chứa tệp nào của công cụ trao đổi', () => {
  const res = build.files.map(globRe);
  const packaged = files.filter((f) => res.some((r) => r.test(f)));
  assert.ok(packaged.length > 10, 'phải khớp được các tệp sản phẩm (kiểm bộ so khớp hoạt động)');
  assert.ok(packaged.includes('main.js'), 'main.js phải nằm trong gói (bộ so khớp đúng)');
  assert.deepEqual(packaged.filter(isExchange), []);
  assert.deepEqual(packaged.filter((f) => /^tests\//.test(f)), [], 'không tệp tests/ nào vào gói');
  for (const e of [...(build.extraFiles || []), ...(build.extraResources || [])]) {
    const from = typeof e === 'string' ? e : e.from, to = typeof e === 'string' ? e : e.to;
    assert.ok(!/tests?\/|exchange/i.test(from) && !/exchange/i.test(to || ''), `extra ${from} chạm công cụ trao đổi`);
  }
});
t('không dùng asarUnpack/extraMetadata/directories trỏ vào tests; thư mục nguồn app là desktop-app/ (không phải gốc repo)', () => {
  for (const k of ['asarUnpack', 'extraMetadata', 'afterPack', 'beforePack']) assert.ok(!JSON.stringify(build[k] || '').match(/tests|exchange/i), `${k} chạm tests`);
  assert.equal(build.directories?.output, 'release');
  assert.notEqual(build.directories?.app, '..');
});
t('mã sản phẩm (main/preload/app) không require/import công cụ trao đổi', () => {
  const prod = files.filter((f) => /^[^/]+\.js$/.test(f) || /^app\//.test(f) || /^licensing\//.test(f) || /^scripts\//.test(f));
  assert.ok(prod.length > 5);
  for (const f of prod) {
    if (!/\.(js|mjs|cjs|html|cs|ps1|json)$/.test(f)) continue;
    const text = fs.readFileSync(path.join(desktop, f), 'utf8');
    assert.ok(!/tests[\\/]exchange|hak-owner-exchange|exchange\.mjs|exchange-cli/.test(text), `${f} tham chiếu công cụ trao đổi`);
  }
});
t('tập lệnh dựng/phát hành (scripts/*, release-installer.yml) không đóng gói hay sao chép tests/exchange', () => {
  const targets = [...files.filter((f) => /^scripts\//.test(f)).map((f) => path.join(desktop, f)), path.join(root, '.github/workflows/release-installer.yml')];
  for (const f of targets) {
    if (!fs.existsSync(f)) continue;
    const text = fs.readFileSync(f, 'utf8');
    assert.ok(!/tests[\\/]exchange/.test(text), `${path.relative(root, f)} tham chiếu tests/exchange`);
  }
});
t('nếu đã có gói dựng sẵn (release/win-unpacked) thì không chứa công cụ trao đổi', () => {
  const rel1 = path.join(desktop, 'release');
  if (!fs.existsSync(rel1)) { console.log('       (không có thư mục release: phép kiểm này không áp dụng, không tính là bằng chứng)'); return; }
  const all = walk(rel1);
  assert.deepEqual(all.filter(isExchange), []);
});

console.log(failN ? `THẤT BẠI: ${failN} lỗi, ${pass} đạt` : `TỔNG KẾT: ${pass}/${pass} ca kiểm tra không đóng gói công cụ trao đổi đạt`);
process.exit(failN ? 1 : 0);
