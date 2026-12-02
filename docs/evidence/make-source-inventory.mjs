// Sinh docs/evidence/SOURCE_INVENTORY.json: toàn bộ tệp theo cây Git của commit đang đứng (blob SHA, kích thước, nhóm) và so với main.
// Chạy: node docs/evidence/make-source-inventory.mjs   (từ thư mục gốc repo). Tệp này mô tả cây của HEAD tại lúc chạy, không gồm chính nó nếu chưa commit.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 1 << 28 });
const tree = (rev) => new Map(git('ls-tree', '-r', '-l', rev).trim().split('\n').map((line) => {
  const [meta, file] = line.split('\t'); const [mode, , blob, size] = meta.trim().split(/\s+/);
  return [file, { mode, blob, size: Number(size) }];
}));
const group = (p) => p.startsWith('.github/') ? 'ci' : p.startsWith('docs/') ? 'docs' : p.startsWith('app/tests/') || p.startsWith('desktop-app/tests/') ? 'tests'
  : p.startsWith('app/') ? 'web-app' : p.startsWith('desktop-app/licensing/') ? 'csharp-helper' : p.startsWith('desktop-app/') ? 'electron' : /\.(md|json)$/.test(p) ? 'root-docs' : 'other';
const head = git('rev-parse', 'HEAD').trim(), main = git('rev-parse', 'origin/main').trim();
const now = tree('HEAD'), base = tree(main);
const files = [...now].sort(([a], [b]) => a.localeCompare(b)).map(([path, v]) => ({
  path, blob: v.blob, size: v.size, group: group(path),
  vsMain: !base.has(path) ? 'added' : base.get(path).blob === v.blob ? 'same' : 'modified'
}));
const deleted = [...base.keys()].filter((p) => !now.has(p));
const count = (key) => files.reduce((m, f) => (m[f[key]] = (m[f[key]] || 0) + 1, m), {});
writeFileSync(new URL('./SOURCE_INVENTORY.json', import.meta.url), JSON.stringify({
  generatedFrom: { headCommit: head, mainCommit: main, note: 'Cây Git của headCommit; không phải audit nội dung hay test.' },
  totals: { files: files.length, mainFiles: base.size, deletedVsMain: deleted.length }, byGroup: count('group'), vsMain: count('vsMain'), deleted, files
}, null, 1));
console.log(JSON.stringify({ head, files: files.length, vsMain: count('vsMain'), byGroup: count('group') }));
