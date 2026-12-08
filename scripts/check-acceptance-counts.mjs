#!/usr/bin/env node
// Đếm trạng thái tiêu chí trong HAK_ACCEPTANCE_MATRIX.md và so với
// mục "Tổng kết số liệu" + dòng "Ma trận:" của HAK_KCS_DOSSIER.md.
// Chỉ đọc. Thoát mã 1 nếu có lệch. Dùng: node scripts/check-acceptance-counts.mjs [thư-mục-gốc]
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.argv[2] || process.cwd();
const ST = ['PASS', 'PARTIAL', 'BLOCKED', 'FAIL', 'NOT_RUN', 'N/A'];
const read = (f) => readFileSync(join(root, f), 'utf8');
const matrix = read('HAK_ACCEPTANCE_MATRIX.md');
const dossier = read('HAK_KCS_DOSSIER.md');

// 1) Đếm từ bảng
const rows = new Map(); // id -> status
const dup = [];
for (const line of matrix.split(/\r?\n/)) {
  const m = line.match(/^\|\s*((?:TC|LC|BC|RC)-\d+|APP-\d+)\s*\|(.*)$/);
  if (!m) continue;
  const cells = m[2].split('|').map((s) => s.trim());
  const st = cells.find((c) => ST.includes(c));
  if (!st) { console.log(`CẢNH BÁO: ${m[1]} không có cột trạng thái hợp lệ`); continue; }
  if (rows.has(m[1])) dup.push(m[1]);
  rows.set(m[1], st);
}
const groups = ['TC', 'LC', 'BC', 'RC', 'APP'];
const counted = {};
for (const g of groups) counted[g] = {};
for (const [id, st] of rows) {
  const g = id.split('-')[0];
  counted[g][st] = (counted[g][st] || 0) + 1;
}
const total = {};
let n210 = 0;
for (const g of groups.slice(0, 4)) {
  for (const [s, c] of Object.entries(counted[g])) { total[s] = (total[s] || 0) + c; n210 += c; }
}
const fmt = (o) => ST.filter((s) => o[s]).map((s) => `${s} ${o[s]}`).join(', ') || '(trống)';
const parse = (str) => {
  const o = {};
  for (const m of str.matchAll(/(PASS|PARTIAL|BLOCKED|FAIL|NOT_RUN|N\/A)\s+(\d+)/g)) o[m[1]] = +m[2];
  return o;
};
const same = (a, b) => ST.every((s) => (a[s] || 0) === (b[s] || 0));

console.log('== Đếm từ bảng ==');
for (const g of groups) console.log(`${g} (${Object.values(counted[g]).reduce((a, b) => a + b, 0)}): ${fmt(counted[g])}`);
console.log(`Tổng 210 (TC+LC+BC+RC) = ${n210}: ${fmt(total)}`);
if (dup.length) console.log('ID trùng:', dup.join(', '));

const diffs = [];
const expectN = { TC: 72, LC: 48, BC: 30, RC: 60 };
for (const g of Object.keys(expectN)) {
  const n = Object.values(counted[g]).reduce((a, b) => a + b, 0);
  if (n !== expectN[g]) diffs.push(`${g}: số dòng trong bảng ${n} ≠ ${expectN[g]} kỳ vọng`);
}
if (n210 !== 210) diffs.push(`Tổng dòng ${n210} ≠ 210`);

// 2) Mục "Tổng kết số liệu"
const sec = matrix.split(/^## Tổng kết số liệu\s*$/m)[1]?.split(/^## /m)[0] || '';
console.log('\n== Tổng kết số liệu (ma trận) ==');
const sumGroups = {};
for (const g of ['TC', 'LC', 'BC', 'RC']) {
  const m = sec.match(new RegExp(`^- ${g} \\((\\d+)\\):\\s*(.*)$`, 'm'));
  if (!m) { diffs.push(`Tổng kết: thiếu dòng ${g}`); continue; }
  const claimed = parse(m[2]);
  for (const [s, c] of Object.entries(claimed)) sumGroups[s] = (sumGroups[s] || 0) + c;
  console.log(`${g} (${m[1]}): ${m[2]}`);
  if (!same(claimed, counted[g])) diffs.push(`Tổng kết ${g}: ghi [${fmt(claimed)}] ≠ đếm [${fmt(counted[g])}]`);
  if (+m[1] !== expectN[g]) diffs.push(`Tổng kết ${g}: ghi tổng ${m[1]} ≠ ${expectN[g]}`);
}
const t = sec.match(/^- \*\*Tổng (\d+) tiêu chí[^\n]*$/m);
if (t) {
  console.log(t[0]);
  const claimed = parse(t[0].replace(/^[^:]*:\*\*/, ''));
  if (+t[1] !== n210) diffs.push(`Tổng kết dòng tổng: ${t[1]} ≠ ${n210}`);
  if (!same(claimed, total)) diffs.push(`Tổng kết dòng tổng: ghi [${fmt(claimed)}] ≠ đếm [${fmt(total)}]`);
  if (!same(claimed, sumGroups)) diffs.push(`Tổng kết nội bộ: dòng tổng [${fmt(claimed)}] ≠ cộng 4 nhóm ghi [${fmt(sumGroups)}]`);
} else diffs.push('Tổng kết: thiếu dòng "Tổng 210 tiêu chí"');
const a = sec.match(/^- APP:\s*(.*)$/m);
if (a) {
  console.log(a[0]);
  if (!same(parse(a[1]), counted.APP)) diffs.push(`Tổng kết APP: ghi [${a[1]}] ≠ đếm [${fmt(counted.APP)}]`);
} else diffs.push('Tổng kết: thiếu dòng APP');

// 3) Dòng tổng kết đầu dossier
const dm = dossier.match(/Ma trận:\s*([^\n]*)/);
console.log('\n== Dossier ==');
if (dm) {
  console.log('Ma trận:', dm[1]);
  const claimed = parse(dm[1]);
  const all = { ...total };
  for (const [s, c] of Object.entries(counted.APP)) all[s] = (all[s] || 0) + c;
  const claimedSum = Object.values(claimed).reduce((x, y) => x + y, 0);
  console.log(`Dossier cộng = ${claimedSum}; đếm 210 = ${n210}; đếm 211 (kèm APP-01) = ${n210 + 1}`);
  if (!same(claimed, total) && !same(claimed, all))
    diffs.push(`Dossier: ghi [${fmt(claimed)}] ≠ đếm 210 [${fmt(total)}] và ≠ đếm 211 [${fmt(all)}]`);
  else if (!same(claimed, total)) console.log('(Dossier khớp bản đếm 211 gồm APP-01)');
} else diffs.push('Dossier: không tìm thấy dòng "Ma trận:"');

console.log('\n== Danh sách lệch ==');
if (!diffs.length) console.log('Không lệch.');
else diffs.forEach((d, i) => console.log(`${i + 1}. ${d}`));
process.exit(diffs.length ? 1 : 0);
