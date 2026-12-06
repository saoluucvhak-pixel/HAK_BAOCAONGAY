#!/usr/bin/env node
// CLI trao đổi mã hóa + xác thực hai bên (v2). Không bao giờ in dữ liệu đã giải mã: open-* chỉ ghi ra tệp --out (0600).
// Dùng: node exchange-cli.mjs <lệnh> [--tham-số giá-trị]   (xem README.md)
import fs from 'node:fs';
import path from 'node:path';
import * as X from './exchange.mjs';

function parse(argv) {
  const a = {};
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) throw new Error(`tham số lạ: ${argv[i]}`);
    const k = argv[i].slice(2), v = argv[i + 1];
    if (v === undefined || v.startsWith('--')) throw new Error(`thiếu giá trị cho --${k}`);
    a[k] = v; i++;
  }
  return a;
}
const need = (a, ...ks) => { for (const k of ks) if (!a[k]) throw new Error(`thiếu --${k}`); };
const bind = (a) => ({ productId: a.product, runId: a.run, attempt: Number(a.attempt), sessionId: a.session, purpose: a.purpose });
const BIND_KEYS = ['product', 'run', 'attempt', 'session', 'purpose'];
const readKey = (f) => fs.readFileSync(f, 'utf8').trim();
const writeOut = (f, data) => { fs.mkdirSync(path.dirname(path.resolve(f)), { recursive: true, mode: 0o700 }); fs.writeFileSync(f, data, { mode: 0o600 }); };
const ttlOf = (a) => (a.ttl ? Number(a.ttl) : undefined);

const [cmd, ...rest] = process.argv.slice(2);
try {
  const a = parse(rest);
  switch (cmd) {
    case 'keygen': { // --dir D --name owner|runner  -> <name>.id (công khai) + <name>.key (riêng, 0600)
      need(a, 'dir', 'name');
      const id = X.generateIdentity();
      X.writeSecretFile(path.join(a.dir, `${a.name}.key`), id.privateKey + '\n');
      fs.writeFileSync(path.join(a.dir, `${a.name}.id`), id.publicId + '\n', { mode: 0o644 });
      console.log(`Đã tạo ${a.name}.id (công khai) / ${a.name}.key (RIÊNG, không chia sẻ) trong ${a.dir}`);
      console.log(`Fingerprint (công bố qua kênh NGOÀI để đối chiếu): ${X.formatFingerprint(X.fingerprint(id.publicId))}`);
      break;
    }
    case 'fingerprint': { need(a, 'id'); console.log(X.formatFingerprint(X.fingerprint(readKey(a.id)))); break; }
    case 'seal-request': { // runner -> chủ sở hữu (ký bằng khóa runner)
      need(a, 'to', 'expect-fp', 'key', 'in', 'out', 'meta-out', ...BIND_KEYS);
      const pkt = X.seal({ kind: 'request', senderPrivateKey: readKey(a.key), recipientPublicId: readKey(a.to), expectedRecipientFingerprint: a['expect-fp'],
        ...bind(a), plaintext: fs.readFileSync(a.in), ttlSeconds: ttlOf(a) });
      const meta = JSON.parse(pkt);
      X.writePacketFile(a.out, pkt);
      writeOut(a['meta-out'], JSON.stringify({ nonce: meta.nonce, exp: meta.exp, ...bind(a) }));
      console.log(`Đã tạo gói yêu cầu: ${a.out} (hết hạn ${new Date(meta.exp * 1000).toISOString()})`);
      console.log(`Fingerprint khóa phiên của runner (đọc cho người cấp phép qua kênh KHÁC): ${X.formatFingerprint(X.fingerprint(meta.sid))}`);
      break;
    }
    case 'open-request': { // chủ sở hữu. Phải ghim fingerprint runner (--expect-sender-fp) đã xác minh ngoài kênh
      need(a, 'key', 'expect-fp', 'expect-sender-fp', 'ledger', 'in', 'out', 'meta-out', ...BIND_KEYS);
      const r = X.open({ packet: X.readPacketFile(a.in), recipientPrivateKey: readKey(a.key), expectedRecipientFingerprint: a['expect-fp'],
        expectedSenderFingerprint: a['expect-sender-fp'], expectedKind: 'request', ...bind(a), ledgerPath: a.ledger });
      writeOut(a.out, r.plaintext);
      writeOut(a['meta-out'], JSON.stringify({ nonce: r.nonce, senderId: r.senderId, ...bind(a) }));
      r.plaintext.fill(0);
      console.log(`Đã mở yêu cầu (chữ ký runner hợp lệ), nội dung ghi vào ${a.out} (không in ra màn hình).`);
      break;
    }
    case 'seal-response': { // chủ sở hữu, KÝ bằng khóa ký trao đổi của chủ sở hữu
      need(a, 'key', 'meta', 'expect-fp', 'in', 'out');
      const m = JSON.parse(fs.readFileSync(a.meta, 'utf8'));
      const pkt = X.seal({ kind: 'response', senderPrivateKey: readKey(a.key), recipientPublicId: m.senderId, expectedRecipientFingerprint: a['expect-fp'],
        productId: m.productId, runId: m.runId, attempt: m.attempt, sessionId: m.sessionId, purpose: m.purpose,
        ref: m.nonce, plaintext: fs.readFileSync(a.in), ttlSeconds: ttlOf(a) });
      X.writePacketFile(a.out, pkt);
      console.log(`Đã tạo gói phản hồi (đã ký): ${a.out}`);
      break;
    }
    case 'open-response': { // runner. Phải ghim fingerprint chủ sở hữu (--expect-sender-fp)
      need(a, 'key', 'expect-fp', 'expect-sender-fp', 'meta', 'ledger', 'in', 'out');
      const m = JSON.parse(fs.readFileSync(a.meta, 'utf8'));
      const r = X.open({ packet: X.readPacketFile(a.in), recipientPrivateKey: readKey(a.key), expectedRecipientFingerprint: a['expect-fp'],
        expectedSenderFingerprint: a['expect-sender-fp'], expectedKind: 'response', productId: m.productId, runId: m.runId, attempt: m.attempt,
        sessionId: m.sessionId, purpose: m.purpose, ref: m.nonce, ledgerPath: a.ledger });
      writeOut(a.out, r.plaintext); r.plaintext.fill(0);
      console.log(`Đã mở phản hồi (chữ ký người cấp phép hợp lệ), nội dung ghi vào ${a.out} (không in ra màn hình).`);
      break;
    }
    case 'cleanup': { need(a, 'dir'); console.log(`Đã dọn ${X.cleanupSessionDir(a.dir)} tệp trong ${a.dir}`); break; }
    default:
      console.error('Lệnh: keygen | fingerprint | seal-request | open-request | seal-response | open-response | cleanup');
      process.exit(2);
  }
} catch (e) {
  console.error(`LỖI${e.code ? ' [' + e.code + ']' : ''}: ${e.message}`); // thông điệp lỗi không chứa dữ liệu bí mật
  process.exit(1);
}
