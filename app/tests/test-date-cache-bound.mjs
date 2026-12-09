// Hồi quy: _dateCache bị chặn kích thước và chỉ cache khóa chuỗi (không giữ Date/đối tượng).
import assert from 'node:assert/strict';
import { parseDateParts, dateKey, dateCacheSize } from '../src/utils/date-utils.js';
const before = dateCacheSize();
const d = new Date(2026, 5, 10);
parseDateParts(d); parseDateParts(12345); parseDateParts({ toString() { return '2026-06-10'; } });
assert.equal(dateCacheSize(), before, 'khóa không phải chuỗi không được cache');
assert.deepEqual(parseDateParts({ toString() { return '2026-06-10'; } }), { y: 2026, mo: 6, d: 10 }, 'vẫn parse đúng');
for (let i = 0; i < 120000; i++) parseDateParts('2026-01-' + String(1 + (i % 28)).padStart(2, '0') + ' ' + i);
assert.ok(dateCacheSize() <= 50001, 'cache bị chặn trên: ' + dateCacheSize());
assert.equal(dateKey('6/10/2026'), 20260610); assert.equal(dateKey('25/12/2026'), 20261225); assert.equal(dateKey('abc'), null);
assert.equal(dateKey('6/10/2026'), 20260610, 'sau khi cache bị xóa vẫn đúng');
console.log('PASS: date cache — chặn kích thước, chỉ cache chuỗi.');
