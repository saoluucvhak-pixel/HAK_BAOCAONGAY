// P1-B5: chặn biên trang và ghim dòng "Số dư đầu kỳ" khi sắp xếp (hàm thuần utils/table-view.js + nối vào report-table.js).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { clampPage, pageCount, splitOpening } from '../src/utils/table-view.js';

// Biên trang
assert.equal(pageCount(0, 50), 1); assert.equal(pageCount(50, 50), 1); assert.equal(pageCount(51, 50), 2); assert.equal(pageCount(101, 50), 3);
assert.equal(clampPage(-1, 120, 50), 0, 'âm → trang đầu');
assert.equal(clampPage(0, 120, 50), 0);
assert.equal(clampPage(2, 120, 50), 2, 'trang cuối hợp lệ');
assert.equal(clampPage(3, 120, 50), 2, 'vượt cuối → trang cuối (bấm Sau ở trang cuối không đi quá)');
assert.equal(clampPage(99, 0, 50), 0, 'không có dòng → trang 0');
assert.equal(clampPage(NaN, 120, 50), 0); assert.equal(clampPage(undefined, 120, 50), 0); assert.equal(clampPage('2', 120, 50), 2);
assert(Number.isFinite(clampPage(5, 10, 0)) && clampPage(5, 10, 0) >= 0, 'pageSize 0 không sinh NaN/Infinity (coi như 1)');
// Mô phỏng nút: Sau liên tiếp không vượt quá trang cuối, Trước liên tiếp không âm; disabled đúng ở hai biên.
let page = 0; const total = 120, size = 50, pages = pageCount(total, size);
for (let i = 0; i < 10; i++) page = clampPage(page + 1, total, size);
assert.equal(page, pages - 1); assert.equal(page >= pages - 1, true, 'nextBtn.disabled ở trang cuối');
for (let i = 0; i < 10; i++) page = clampPage(page - 1, total, size);
assert.equal(page, 0); assert.equal(page <= 0, true, 'prevBtn.disabled ở trang đầu');

// Ghim dòng đầu kỳ: sắp xếp phần dữ liệu rồi đặt dòng đầu kỳ lên đầu, kể cả khi sắp xếp giảm dần.
const rows = [{ id: 'b', v: 2 }, { id: 'open', _opening: true, v: 0 }, { id: 'c', v: 3 }, { id: 'a', v: 1 }];
const { pinned, data } = splitOpening(rows);
assert.deepEqual(pinned.map((r) => r.id), ['open']); assert.deepEqual(data.map((r) => r.id), ['b', 'c', 'a']);
for (const dir of [1, -1]) {
  const sorted = pinned.concat(data.slice().sort((x, y) => (x.v - y.v) * dir));
  assert.equal(sorted[0].id, 'open', 'dòng đầu kỳ luôn đứng đầu (dir=' + dir + ')');
}
assert.deepEqual(splitOpening(null), { pinned: [], data: [] });
assert.deepEqual(splitOpening([{ _opening: 'true' }]).pinned, [], 'chỉ === true mới là dòng đầu kỳ');

// Nối vào report-table.js
const table = readFileSync(new URL('../src/components/report-table.js', import.meta.url), 'utf8');
for (const needle of ["from '../utils/table-view.js'", 'splitOpening(rows)', 'split.pinned.concat(sorted)', 'clampPage(st.page, view.length, st.pageSize)',
  'prevBtn.disabled = (st.page <= 0)', 'nextBtn.disabled = (st.page >= pages - 1)', 'export function changePage(key, delta)']) assert(table.includes(needle), 'report-table.js thiếu: ' + needle);
assert(!/prevBtn\.disabled = false/.test(table) && !/nextBtn\.disabled = false/.test(table), 'không còn đặt disabled=false cứng');
// Hồi quy: một lần bấm chỉ tăng đúng 1 trang — không còn listener trực tiếp trên nút Trước/Sau (chỉ bindPager ủy quyền qua changePage).
assert(!/querySelector\('\[data-(prev|next)\]'\)\.addEventListener/.test(table), 'không gắn listener trực tiếp lên nút phân trang');
assert.equal((table.match(/changePage\(t\.getAttribute/g) || []).length, 1, 'đúng một đường chuyển trang');
assert.equal((table.match(/addEventListener\('click'/g) || []).length >= 1, true);
{ // mô phỏng 1 click qua đường duy nhất trên bảng 3 trang: 0 → 1 → 2 → (chặn) 2
  let pg = 0; const step = (d) => { pg = clampPage(pg + d, 120, 50); return pg; };
  assert.deepEqual([step(1), step(1), step(1)], [1, 2, 2]); assert.deepEqual([step(-1), step(-1), step(-1)], [1, 0, 0]);
}
console.log('PASS: bảng báo cáo — trang bị chặn trong [0, cuối], nút Trước/Sau disabled đúng biên, dòng "Số dư đầu kỳ" luôn ghim đầu bảng khi sắp xếp.');
