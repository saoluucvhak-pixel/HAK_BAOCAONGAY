// Sinh vector kiểm chéo HAKR1 giữa prototype Node và bộ kiểm tra C# (HAK-License.exe hakr1-vector-qa).
// KHÓA THỬ cố định (seed công khai trong tệp này) — KHÔNG phải khóa HAK. Chỉ dùng để tái lập vector.
import { createPrivateKey, createPublicKey, sign } from 'node:crypto';
import { DOMAIN, canonicalize, createRequest, issueGrant, keyId, newStore } from './hakr1-prototype.mjs';

const SEED = Buffer.alloc(32, 7);                                   // seed thử
const PKCS8 = Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), SEED]);
export const testPrivateKey = createPrivateKey({ key: PKCS8, format: 'der', type: 'pkcs8' });
export const testPublicKey = createPublicKey(testPrivateKey);
const b64 = (bytes) => Buffer.from(bytes).toString('base64url');

export function buildVectors() {
  const inputs = [
    { b: 1, a: 'x' }, { z: [3, 1, { y: 'b', x: 'a' }], a: 0 }, { n: -42, big: 9007199254740991 },
    { ten: 'Công ty Thử Nghiệm', diaChi: 'Đắk Lắk' },
    { q: 'a"b\\c', nl: 'dòng 1\ndòng 2', tab: 'a\tb', ctl: '\u0001\u001f', slash: 'a/b' },
    { empty: '', arr: [], obj: {} },
  ];
  const canonical = inputs.map((input) => ({ input, expected: canonicalize(input) }));
  const rejectCanonical = ['{"b":1,"a":2}', '{"a":1,"a":2}', '{ "a":1 }', '{"a":1.0}', '{"a":1.5}', '{"a":null}', '{"a":true}', '{"a":"é"}', '[1,2'];

  const store = newStore({ 'a1b2c3d4e5f60718293a4b5c6d7e8f90': { hash: 'x' } }, { sha256: 'x' });
  const fixed = (n) => Buffer.alloc(16, n);
  let counter = 0;
  const request = createRequest({
    product: 'com.hakgroup.baocaongay', machine: b64(fixed(1)), installationId: b64(fixed(2)),
    scope: { kind: 'COMPANY_ADMIN', accountId: 'a1b2c3d4e5f60718293a4b5c6d7e8f90', companyId: 'co-11111111-2222-4333-8444-666666666666', databaseId: '11111111-2222-4333-8444-555555555555', mst: '0401000001' },
    now: 1_800_000_000, store, rng: () => fixed(10 + (counter++)),
  });
  const wire = issueGrant({ privateKey: testPrivateKey, now: 1_800_000_100, ledger: new Map(), approvedProducts: ['com.hakgroup.baocaongay'], requester: { verified: true, reason: 'vector', channel: 'test' }, rng: () => fixed(99) }, request.wire);
  const [head, body, signature] = wire.split('.');
  const payloadText = Buffer.from(body, 'base64url').toString('utf8');
  const tamperedText = payloadText.replace('"a1b2', '"b1b2');
  const spaced = JSON.stringify(JSON.parse(payloadText), null, 1);
  const wrongDomain = b64(sign(null, Buffer.from('hak-unlock-v4\n' + payloadText, 'utf8'), testPrivateKey));
  const signedSpaced = b64(sign(null, Buffer.from(DOMAIN + spaced, 'utf8'), testPrivateKey));
  const grants = [
    { wire, valid: true, canonical: payloadText },
    { wire: wire.replace('HAKRA1.', 'HAKR1.'), valid: false },                                    // sai tiền tố
    { wire: [head, b64(Buffer.from(tamperedText)), signature].join('.'), valid: false },
    { wire: [head, body, wrongDomain].join('.'), valid: false },
    { wire: [head, b64(Buffer.from(spaced)), signedSpaced].join('.'), valid: false },     // chữ ký đúng nhưng payload không chuẩn tắc
  ];
  return {
    note: 'Vector HAKR1/HAKRA1 (Recovery V1.0) sinh bởi make-vectors.mjs bằng khóa thử cố định; không chứa khóa HAK thật.',
    publicKey: testPublicKey.export({ format: 'jwk' }).x, keyId: keyId(testPublicKey), canonical, rejectCanonical, grants,
  };
}

if (process.argv[1] && process.argv[1].endsWith('make-vectors.mjs')) {
  const { writeFileSync } = await import('node:fs');
  const text = JSON.stringify(buildVectors(), null, 2) + '\n';
  writeFileSync(new URL('./vectors.json', import.meta.url), text);
  writeFileSync(new URL('../../HAK_RECOVERY_TEST_VECTORS.json', import.meta.url), text);
  console.log('Đã ghi vectors.json');
}
