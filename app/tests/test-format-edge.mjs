// Ca biên định dạng số (hak-format.js): NaN, ±Infinity, -0, số âm làm tròn về 0, dấu trừ so với ngoặc, vi-VN so với en-US.
// Không bao giờ được ra "NaN", "-0", "-0,00", "(0)", "(0,00)".
import assert from 'node:assert/strict';
const memory = new Map();
globalThis.localStorage = { getItem: (k) => (memory.has(k) ? memory.get(k) : null), setItem: (k, v) => memory.set(k, String(v)), removeItem: (k) => memory.delete(k) };
const { setDisplayFormat } = await import('../src/utils/display-format.js');
const { CONFIG } = await import('../src/config/config.js');
const { storageService } = await import('../src/services/storage-service.js');
const f = await import('../src/utils/hak-format.js');

function configure(number, negative, moneyDigits = 0, quantityDigits = 2) {
  setDisplayFormat({ number, date: 'dd/mm/yyyy' });
  storageService.set(CONFIG.STORAGE_KEYS.PRECISION_SETTINGS, { moneyDigits, quantityDigits, negative });
  f.loadPrecisionSettings();
}
const BAD = /NaN|Infinity|-0(?![.,]?[1-9])|\(0[.,]?0*\)|-0[.,]0+$/;
const all = [NaN, Infinity, -Infinity, undefined, null, '12', {}];

for (const number of ['vi-VN', 'en-US']) for (const negative of ['minus', 'parentheses']) for (const [money, qty] of [[0, 1], [1, 2], [2, 3]]) {
  configure(number, negative, money, qty);
  const tag = `[${number}/${negative}/tiền ${money}/kl ${qty}]`;
  // Không phải số hữu hạn → rỗng, ở mọi hàm.
  for (const v of all) for (const fn of ['formatInteger', 'formatWeightKg', 'formatMoney', 'formatQuantity']) {
    assert.equal(f[fn](v), '', `${tag} ${fn}(${String(v)}) phải rỗng`);
  }
  // -0 và số âm nhỏ làm tròn về 0 → "0" dương, không dấu trừ, không ngoặc.
  for (const v of [-0, 0, -0.0004, -0.0001, 0.0004]) {
    for (const fn of ['formatInteger', 'formatWeightKg', 'formatMoney', 'formatQuantity']) {
      const out = f[fn](v);
      assert.ok(out !== '' && !BAD.test(out), `${tag} ${fn}(${v}) = "${out}" không được có -0/NaN/(0)`);
      assert.ok(!out.startsWith('-') && !out.startsWith('('), `${tag} ${fn}(${v}) = "${out}" không được mang dấu âm`);
    }
  }
}

// Dấu trừ so với ngoặc, vi-VN so với en-US, trên số âm thật.
configure('vi-VN', 'minus', 0, 2);
assert.equal(f.formatMoney(-1234), '-1.234');
assert.equal(f.formatInteger(-1234), '-1.234');
assert.equal(f.formatQuantity(-1234.5), '-1.234,50');
configure('vi-VN', 'parentheses', 0, 2);
assert.equal(f.formatMoney(-1234), '(1.234)');
assert.equal(f.formatInteger(-1234), '(1.234)');
assert.equal(f.formatQuantity(-1234.5), '(1.234,50)');
configure('en-US', 'minus', 2, 3);
assert.equal(f.formatMoney(-1234.5), '-1,234.50');
assert.equal(f.formatQuantity(-1234.5678), '-1,234.568');
configure('en-US', 'parentheses', 2, 3);
assert.equal(f.formatMoney(-1234.5), '(1,234.50)');
assert.equal(f.formatMoney(-0.005), '(0.01)', 'đúng nửa đơn vị làm tròn ra xa 0 theo thư viện chuẩn, không bị nuốt thành 0');
assert.equal(f.formatMoney(-0.004), '0.00');

// Kg: có/không chữ số lẻ; số nguyên.
configure('vi-VN', 'minus', 0, 3);
assert.equal(f.formatWeightKg(-0.0004), '0,000');
assert.equal(f.formatWeightKg(1234.5), '1.234,500');
configure('vi-VN', 'minus', 0, 2);
assert.equal(f.formatInteger(-0.4), '0');
assert.equal(f.formatInteger(1234567), '1.234.567');
console.log('PASS: định dạng số — NaN/Infinity/-0/số âm làm tròn về 0, dấu trừ và ngoặc, vi-VN và en-US.');
