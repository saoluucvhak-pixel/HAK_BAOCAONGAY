// Theme kính (frost/forest/night): chữ/nền đạt WCAG AA (≥ 4,5:1) ở cả sáng và tối.
// Đọc trực tiếp src/styles/glass-themes.css, giải light-dark(sáng, tối) và var(--token).
// Chạy: npm run test:glass-themes
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const css = readFileSync(fileURLToPath(new URL('../src/styles/glass-themes.css', import.meta.url)), 'utf8');
let pass = 0, fail = 0;
const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'OK   ' : 'FAIL ') + n + (x !== undefined ? '  [' + x + ']' : '')); };

function declarations(selectorStart) {
  const start = css.indexOf(selectorStart);
  if (start < 0) return {};
  const open = css.indexOf('{', start);
  const body = css.slice(open + 1, css.indexOf('\n}', open));
  const tokens = {};
  for (const [, name, value] of body.matchAll(/--([\w-]+):\s*([^;]+);/g)) tokens[name] = value.trim();
  return tokens;
}
const common = declarations(':root:is([data-skin="frost"], [data-skin="forest"], [data-skin="night"]) {');
function resolve(tokens, name, mode, seen = []) {
  let value = tokens[name];
  if (value === undefined || seen.includes(name)) return undefined;
  const pair = value.match(/^light-dark\(\s*([^,]+?)\s*,\s*([^)]+?)\s*\)$/);
  if (pair) value = mode === 'light' ? pair[1] : pair[2];
  const ref = value.match(/^var\(--([\w-]+)\)$/);
  return ref ? resolve(tokens, ref[1], mode, [...seen, name]) : value;
}
const channel = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
function luminance(hex) {
  const n = parseInt(hex.slice(1), 16);
  return 0.2126 * channel(n >> 16) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
}
const ratio = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

const PAIRS = [['ink', 'bg'], ['ink', 'panel'], ['muted', 'panel'], ['muted', 'bg'], ['accent-ink', 'accent'],
  ['side-ink', 'side'], ['side-ink', 'side-top'], ['err', 'panel'], ['ok', 'panel'], ['warn', 'panel'],
  ['accent', 'panel'], ['ink', 'head'], ['ink', 'hover'], ['ink', 'accent-soft'], ['accent', 'accent-soft']];
for (const skin of ['frost', 'forest', 'night']) {
  const tokens = { ...common, ...declarations(':root[data-skin="' + skin + '"] {') };
  check(skin + ': có khai báo token riêng', Object.keys(tokens).length > Object.keys(common).length);
  for (const mode of ['light', 'dark']) {
    const bad = [];
    for (const [fg, bg] of PAIRS) {
      const a = resolve(tokens, fg, mode), b = resolve(tokens, bg, mode);
      if (!/^#[0-9a-f]{6}$/i.test(a || '') || !/^#[0-9a-f]{6}$/i.test(b || '')) { bad.push(fg + '/' + bg + '=không đọc được'); continue; }
      const r = ratio(a, b);
      if (r < 4.5) bad.push(fg + '/' + bg + '=' + r.toFixed(2));
    }
    check(skin + ' ' + (mode === 'light' ? 'sáng' : 'tối') + ': mọi cặp chữ/nền ≥ 4,5:1', !bad.length, bad.join(' '));
  }
}
check('Kính Sương dùng nút chính #175c9c, Kính Lục #20653e, Kính Đêm tối #59dcea',
  resolve({ ...common, ...declarations(':root[data-skin="frost"] {') }, 'accent', 'light') === '#175c9c' &&
  resolve({ ...common, ...declarations(':root[data-skin="forest"] {') }, 'accent', 'light') === '#20653e' &&
  resolve({ ...common, ...declarations(':root[data-skin="night"] {') }, 'accent', 'dark') === '#59dcea');
console.log(`\n=== RESULT: ${pass} passed, ${fail} failed ===`);
process.exit(fail ? 1 : 0);
