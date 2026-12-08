// LC-01: fixture golden V4 CỐ ĐỊNH (HAK4 / HAKA4 / .haksetup haksetup-ed25519-v4) với khóa thử xác định.
// Ed25519 là xác định nên toàn bộ byte tái tạo được từ hạt giống; test kiểm: (1) tái tạo trùng từng byte với fixture đã commit
// (định dạng/canonical không trôi), (2) bên nhận mở đúng, (3) các biến thể sai bị từ chối, (4) hằng số khớp mã nguồn verifier C#,
// (5) khóa thử khác khóa HAK thật. KHÔNG dùng khóa production. `node tests/test-v4-golden.mjs --write` để sinh lại fixture.
// Giới hạn: người kiểm ở đây là bản tham chiếu Node (ed25519-fixtures.mjs); chưa nạp fixture này vào HAK-License.exe (cần runner Windows).
import assert from 'node:assert/strict';
import { createCipheriv, createHash, createPrivateKey, createPublicKey, diffieHellman, hkdfSync, sign, verify } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { openCompany } from '../../desktop-app/tests/ed25519-fixtures.mjs';

const fixturePath = new URL('../../desktop-app/tests/fixtures/v4-golden/golden.json', import.meta.url);
const root = new URL('../../desktop-app/', import.meta.url);
const b64 = (data) => Buffer.from(data).toString('base64url');
const seed = (label) => createHash('sha256').update('HAK-V4-GOLDEN-FIXTURE/' + label).digest();
const pkcs8 = (prefix, raw) => createPrivateKey({ key: Buffer.concat([Buffer.from(prefix, 'hex'), raw]), format: 'der', type: 'pkcs8' });
const ed25519 = (raw) => pkcs8('302e020100300506032b657004220420', raw);
const x25519 = (raw) => pkcs8('302e020100300506032b656e04220420', raw);
const rawPublic = (privateKey) => createPublicKey(privateKey).export({ format: 'jwk' }).x;

const PRODUCT = 'com.hakgroup.baocaongay';
const company = {
  TenCty: 'Công ty Golden V4', DiaChi: 'Đắk Lắk', MST: '0401447476', SDT: '0255 3 888 888', DiaChiThuMua: 'Krông Pắc', MaHS: '4401220090',
  PhieuCan: 'https://docs.google.com/spreadsheets/d/e/GOLDEN_PC/pub?output=csv', DNTT: 'https://docs.google.com/spreadsheets/d/e/GOLDEN_DN/pub?output=csv'
};

function build() {
  const issuer = ed25519(seed('issuer'));
  const recipient = x25519(seed('recipient'));
  const ephemeral = x25519(seed('ephemeral'));
  const wire = 'HAK4.' + b64(JSON.stringify({ product: PRODUCT, machine: b64(seed('machine').subarray(0, 16)), nonce: b64(seed('nonce').subarray(0, 16)), key: rawPublic(recipient) }));
  const shared = diffieHellman({ privateKey: ephemeral, publicKey: createPublicKey(recipient) });
  const key = Buffer.from(hkdfSync('sha256', shared, wire, 'hak-company-v4', 32));
  const iv = seed('iv').subarray(0, 12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(wire));
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(company)), cipher.final(), cipher.getAuthTag()]);
  const body = b64(JSON.stringify({ request: wire, issuedAt: 1790000000, expiresAt: 1800000000, ephemeral: rawPublic(ephemeral), iv: b64(iv), ciphertext: b64(ciphertext) }));
  return {
    note: 'Fixture golden V4 với KHÓA THỬ xác định (hạt giống = SHA-256 của nhãn). Không phải khóa HAK. Sinh bằng app/tests/test-v4-golden.mjs --write.',
    issuerPublicKey: createPublicKey(issuer).export({ format: 'jwk' }),
    recipientX25519Seed: seed('recipient').toString('hex'),
    request: wire,
    reply: 'HAKA4.' + b64(sign(null, Buffer.from('hak-unlock-v4\n' + wire), issuer)),
    setup: { format: 'haksetup-ed25519-v4', body, signature: b64(sign(null, Buffer.from('hak-setup-v4\n' + body), issuer)) },
    company
  };
}

const golden = build();
if (process.argv.includes('--write')) {
  writeFileSync(fixturePath, JSON.stringify(golden, null, 2) + '\n');
  console.log('Đã ghi', fixturePath.pathname);
  process.exit(0);
}
const committed = JSON.parse(readFileSync(fixturePath, 'utf8'));
assert.deepEqual(committed, golden, 'Fixture golden đã commit phải trùng từng byte với bản tái tạo (định dạng V4 không được trôi).');

const issuerPublic = createPublicKey({ key: committed.issuerPublicKey, format: 'jwk' });
const recipient = { wire: committed.request, privateKey: x25519(Buffer.from(committed.recipientX25519Seed, 'hex')) };
const text = JSON.stringify(committed.setup);

// Bên nhận mở đúng, mã trả lời ký đúng miền.
assert.deepEqual(openCompany(text, issuerPublic, recipient), company);
assert(verify(null, Buffer.from('hak-unlock-v4\n' + committed.request), issuerPublic, Buffer.from(committed.reply.slice(6), 'base64url')));
assert.match(committed.reply, /^HAKA4\.[A-Za-z0-9_-]{86}$/);
assert.match(committed.request, /^HAK4\.[A-Za-z0-9_-]+$/);
assert(committed.request.length <= 1024);
const body = JSON.parse(Buffer.from(committed.setup.body, 'base64url'));
assert.deepEqual(Object.keys(body), ['request', 'issuedAt', 'expiresAt', 'ephemeral', 'iv', 'ciphertext'], 'Thứ tự trường body V4.');
assert.deepEqual(Object.keys(committed.setup), ['format', 'body', 'signature']);
assert(Buffer.byteLength(text) <= 32768, 'Dưới giới hạn 32 KB của issuer.');

// Biến thể sai: bên tham chiếu phải từ chối.
const flip = (value) => (value[0] === 'A' ? 'B' : 'A') + value.slice(1);
const resign = (changes) => {
  const issuer = ed25519(seed('issuer'));
  const newBody = b64(JSON.stringify({ ...body, ...changes }));
  return JSON.stringify({ ...committed.setup, body: newBody, signature: b64(sign(null, Buffer.from('hak-setup-v4\n' + newBody), issuer)) });
};
const wrong = [
  ['chữ ký bị lật', JSON.stringify({ ...committed.setup, signature: flip(committed.setup.signature) }), /Invalid signature/],
  ['chữ ký bị cắt', JSON.stringify({ ...committed.setup, signature: committed.setup.signature.slice(0, -4) }), /Invalid signature/],
  ['body bị sửa', JSON.stringify({ ...committed.setup, body: flip(committed.setup.body) }), /Invalid signature/],
  ['sai format', JSON.stringify({ ...committed.setup, format: 'haksetup-ed25519-v3' }), /Invalid signature/],
  ['ký bằng khóa khác', JSON.stringify({ ...committed.setup, signature: b64(sign(null, Buffer.from('hak-setup-v4\n' + committed.setup.body), ed25519(seed('khac')))) }), /Invalid signature/],
  ['ký sai miền', JSON.stringify({ ...committed.setup, signature: b64(sign(null, Buffer.from('hak-setup-v3\n' + committed.setup.body), ed25519(seed('issuer')))) }), /Invalid signature/],
  ['ciphertext bị sửa (ký lại)', resign({ ciphertext: flip(body.ciphertext) }), /auth|Unsupported|decrypt/i],
  ['iv bị sửa (ký lại)', resign({ iv: flip(body.iv) }), /auth|Unsupported|decrypt/i],
  ['ephemeral bị sửa (ký lại)', resign({ ephemeral: rawPublic(x25519(seed('khac'))) }), /auth|Unsupported|decrypt/i],
  ['yêu cầu khác (ký lại)', resign({ request: 'HAK4.' + b64(JSON.stringify({ ...JSON.parse(Buffer.from(body.request.slice(5), 'base64url')), nonce: b64(seed('n2').subarray(0, 16)) })) }), /Wrong recipient/]
];
for (const [name, file, pattern] of wrong) assert.throws(() => openCompany(file, issuerPublic, recipient), pattern, name);
assert.throws(() => openCompany(text, createPublicKey(ed25519(seed('khac'))), recipient), /Invalid signature/, 'khóa công khai khác');
assert.throws(() => openCompany(text, issuerPublic, { ...recipient, wire: recipient.wire.replace(/.$/, (c) => (c === 'A' ? 'B' : 'A')) }), /Wrong recipient/);

// Hằng số khớp mã nguồn verifier C# thật.
const csharp = readFileSync(new URL('licensing/LicenseProtocol.cs', root), 'utf8');
for (const constant of ['hak-unlock-v4', 'hak-setup-v4', 'hak-company-v4', 'haksetup-ed25519-v4', 'HAK4.', 'HAKA4.']) assert(csharp.includes(constant), 'LicenseProtocol.cs thiếu hằng số ' + constant);
assert(csharp.includes('com.hakgroup.baocaongay'), 'Product ID trong verifier C#.');

// Khóa thử không phải khóa HAK thật.
const production = JSON.parse(readFileSync(new URL('licensing/HAK-PublicKey.jwk', root), 'utf8'));
assert.notEqual(committed.issuerPublicKey.x, production.x, 'Fixture golden không được dùng khóa HAK thật.');
assert(!readFileSync(fixturePath, 'utf8').includes(production.x));

console.log('PASS: golden V4 cố định — tái tạo trùng byte, bên nhận mở đúng, ' + (wrong.length + 2) + ' biến thể sai bị từ chối, hằng số khớp LicenseProtocol.cs, khóa thử khác khóa HAK.');
