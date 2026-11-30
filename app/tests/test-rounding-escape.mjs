// roundDown3 không mất 1.000đ vì sai số số thực; esc() chặn cả dấu nháy đơn.
// Chạy: node tests/test-rounding-escape.mjs
import assert from 'node:assert/strict';
import { roundDown3 } from '../src/utils/number-utils.js';
globalThis.document = { querySelector() { return null; }, querySelectorAll() { return []; } };
const { esc } = await import('../src/utils/dom-utils.js');
assert.equal(roundDown3(4999999.999999999), 5000000, 'sai số số thực');
assert.equal(roundDown3(4999999.5), 4999000, 'số lẻ thật vẫn làm tròn xuống');
assert.equal(roundDown3(5000000), 5000000);
assert.equal(roundDown3(999), 0);
assert.equal(roundDown3(0), 0);
assert.equal(esc(`a'b"c<d>&`), 'a&#39;b&quot;c&lt;d&gt;&amp;');
assert.equal(esc(null), '');
console.log('PASS: roundDown3 và esc.');
