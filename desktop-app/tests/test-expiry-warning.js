// Cảnh báo giấy phép sắp hết hạn (V3.3 §07.1): ngưỡng 30/15/7/3/1, tối đa một lần/ngày/hồ sơ, không nhắc lặp trong cùng ngưỡng, giấy phép mới đặt lại.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { decide, createExpiryWarner, vietnamDay } = require('../expiry-warning');

const DAY = 86400;
const base = Date.UTC(2026, 11, 1, 3, 0, 0) / 1000; // 01/12/2026 10:00 giờ Việt Nam
const at = (days, extra = 0) => base + days * DAY + extra;

// Ngưỡng theo số ngày còn lại (làm tròn lên).
for (const [left, bucket] of [[31, null], [30, 30], [16, 30], [15, 15], [8, 15], [7, 7], [4, 7], [3, 3], [2, 3], [1, 1]]) {
  const result = decide({ nowSeconds: base, expiresAtSeconds: at(left), state: null });
  assert.equal(result.warn, bucket !== null, left + ' ngày');
  if (bucket) assert.equal(result.bucket, bucket, left + ' ngày → ngưỡng ' + bucket);
}
assert.equal(decide({ nowSeconds: base, expiresAtSeconds: base + 3600, state: null }).days, 1, 'còn vài giờ = 1 ngày (làm tròn lên)');
assert.deepEqual(decide({ nowSeconds: base, expiresAtSeconds: base, state: null }), { warn: false, expired: true }, 'đã hết hạn: không báo ở đây');
assert.deepEqual(decide({ nowSeconds: base, expiresAtSeconds: base - 5, state: null }), { warn: false, expired: true });
for (const bad of [NaN, 0, -1, undefined, Infinity]) assert.equal(decide({ nowSeconds: base, expiresAtSeconds: bad, state: null }).warn, false, 'giá trị lạ: ' + bad);
assert.equal(decide({ nowSeconds: NaN, expiresAtSeconds: at(5), state: null }).warn, false);

// Tối đa một lần/ngày; không nhắc lặp trong cùng ngưỡng của cùng giấy phép; vào ngưỡng mới thì báo.
const expires = at(30);
let first = decide({ nowSeconds: base, expiresAtSeconds: expires, state: null });
assert.equal(first.warn, true);
assert.deepEqual(Object.keys(first.next).sort(), ['bucket', 'date', 'expiresAt']);
assert.equal(first.next.date, '2026-12-01');
assert.equal(decide({ nowSeconds: base + 3600, expiresAtSeconds: expires, state: first.next }).warn, false, 'cùng ngày: không báo lại');
assert.equal(decide({ nowSeconds: at(1), expiresAtSeconds: expires, state: first.next }).warn, false, 'hôm sau, vẫn ngưỡng 30: không nhắc lặp');
const entering15 = decide({ nowSeconds: at(15, 7200), expiresAtSeconds: expires, state: first.next });
assert.equal(entering15.warn, true); assert.equal(entering15.bucket, 15);
assert.equal(decide({ nowSeconds: at(15, 9000), expiresAtSeconds: expires, state: entering15.next }).warn, false, 'một lần/ngày');
const skipped = decide({ nowSeconds: at(27, 7200), expiresAtSeconds: expires, state: first.next });
assert.equal(skipped.warn, true, 'bỏ qua một số ngưỡng (không mở app): báo ngưỡng hiện tại'); assert.equal(skipped.bucket, 3);
// Giấy phép mới (hạn khác) đặt lại: báo lại dù cùng ngưỡng/cùng ngày khác.
const renewed = decide({ nowSeconds: at(1), expiresAtSeconds: expires + DAY, state: first.next });
assert.equal(renewed.warn, true, 'giấy phép mới là giấy phép khác'); assert.equal(renewed.bucket, 30);
// Ngày theo giờ Việt Nam (UTC+7): 18:00 UTC đã sang ngày hôm sau ở Việt Nam.
assert.equal(vietnamDay(Date.UTC(2026, 11, 1, 18, 0, 0) / 1000), '2026-12-02');
assert.equal(vietnamDay(Date.UTC(2026, 11, 1, 16, 59, 0) / 1000), '2026-12-01');

// Bộ nhớ trạng thái theo hồ sơ: ghi atomic, file hỏng = chưa báo, không ghi khi không cần.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hak-expiry-'));
try {
  let now = base;
  const file = path.join(tmp, 'expiry-warned.json');
  const warner = createExpiryWarner({ file, now: () => now });
  assert.equal(warner.read(), null);
  const decision = warner.check(at(10));
  assert.equal(decision.warn, true);
  warner.record(decision.next);
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), decision.next);
  assert.equal(warner.check(at(10)).warn, false, 'đã báo hôm nay');
  now = at(1);
  assert.equal(createExpiryWarner({ file, now: () => now }).check(at(10)).warn, false, 'khởi động lại, ngày khác, cùng ngưỡng: không báo');
  for (const garbage of ['{hỏng', '[]', '{"date":5}', '{"date":"2026-12-01","bucket":"x","expiresAt":1}']) {
    fs.writeFileSync(file, garbage);
    assert.equal(warner.read(), null, 'file hỏng coi như chưa báo: ' + garbage);
    assert.equal(warner.check(at(10)).warn, true);
  }
  assert.deepEqual(fs.readdirSync(tmp).filter((name) => name.includes('.tmp-')), [], 'không để lại file tạm');
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }
console.log('PASS: cảnh báo hết hạn — ngưỡng 30/15/7/3/1, một lần/ngày, không nhắc lặp, giấy phép mới đặt lại, trạng thái theo hồ sơ.');
