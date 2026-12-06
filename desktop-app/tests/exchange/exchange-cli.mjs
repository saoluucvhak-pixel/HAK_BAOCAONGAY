#!/usr/bin/env node
// CLI trao đổi mã hóa. Không bao giờ in dữ liệu đã giải mã: open-* chỉ ghi ra tệp --out (quyền 0600).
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
const bind = (a) => ({ runId: a.run, attempt: Number(a.attempt), sessionId: a.session });
const readKey = (f) => fs.readFileSync(f, 'utf8').trim();
const writeOut = (f, data) => { fs.mkdirSync(path.dirname(path.resolve(f)), { recursive: true, mode: 0o700 }); fs.writeFileSync(f, data, { mode: 0o600 }); };

const [cmd, ...rest] = process.argv.slice(2);
try {
  const a = parse(rest);
  switch (cmd) {
    case 'keygen': { // --dir D --name owner|runner
      need(a, 'dir', 'name');
      const kp = X.generateKeyPair();
      X.writeSecretFile(path.join(a.dir, `${a.name}.key`), kp.privateKey + '\n');
      fs.writeFileSync(path.join(a.dir, `${a.name}.pub`), kp.publicKey + '\n', { mode: 0o644 });
      console.log(`Đã tạo ${a.name}.pub / ${a.name}.key trong ${a.dir}`);
      console.log(`Fingerprint (công bố qua kênh NGOÀI để đối chiếu): ${X.formatFingerprint(X.fingerprint(kp.publicKey))}`);
      break;
    }
    case 'fingerprint': { need(a, 'pub'); console.log(X.formatFingerprint(X.fingerprint(readKey(a.pub)))); break; }
    case 'seal-request': { // runner -> chủ sở hữu. --to ownerPub --expect-fp FP --reply-pub runnerPub --in plaintext --out packet --meta-out meta
      need(a, 'to', 'expect-fp', 'reply-pub', 'in', 'out', 'meta-out', 'run', 'attempt', 'session');
      const replyKey = readKey(a['reply-pub']);
      X.fromB64u(replyKey, 32, 'khóa trả lời');
      const body = fs.readFileSync(a.in);
      const pkt = X.seal({ kind: 'request', recipientPublicKey: readKey(a.to), expectedRecipientFingerprint: a['expect-fp'], ...bind(a),
        plaintext: JSON.stringify({ replyKey, body: body.toString('base64') }), ttlSeconds: a.ttl ? Number(a.ttl) : 900 });
      const meta = JSON.parse(pkt);
      X.writePacketFile(a.out, pkt);
      writeOut(a['meta-out'], JSON.stringify({ nonce: meta.nonce, exp: meta.exp, runId: meta.runId, attempt: meta.attempt, sessionId: meta.sessionId }));
      console.log(`Đã tạo gói yêu cầu: ${a.out} (hết hạn ${new Date(meta.exp * 1000).toISOString()})`);
      break;
    }
    case 'open-request': { // chủ sở hữu. --key ownerKey --expect-fp FP --ledger L --in packet --out plaintext --meta-out meta
      need(a, 'key', 'expect-fp', 'ledger', 'in', 'out', 'meta-out', 'run', 'attempt', 'session');
      const r = X.open({ packet: X.readPacketFile(a.in), recipientPrivateKey: readKey(a.key), expectedRecipientFingerprint: a['expect-fp'],
        expectedKind: 'request', ...bind(a), ledgerPath: a.ledger });
      const inner = JSON.parse(r.plaintext.toString('utf8'));
      writeOut(a.out, Buffer.from(inner.body, 'base64'));
      writeOut(a['meta-out'], JSON.stringify({ nonce: r.nonce, replyKey: inner.replyKey, ...bind(a) }));
      r.plaintext.fill(0);
      console.log(`Đã mở yêu cầu, nội dung ghi vào ${a.out} (không in ra màn hình).`);
      break;
    }
    case 'seal-response': { // chủ sở hữu. --meta (từ open-request) --expect-fp <fingerprint khóa trả lời đã xác minh> --in --out
      need(a, 'meta', 'expect-fp', 'in', 'out');
      const m = JSON.parse(fs.readFileSync(a.meta, 'utf8'));
      const pkt = X.seal({ kind: 'response', recipientPublicKey: m.replyKey, expectedRecipientFingerprint: a['expect-fp'],
        runId: m.runId, attempt: m.attempt, sessionId: m.sessionId, ref: m.nonce, plaintext: fs.readFileSync(a.in), ttlSeconds: a.ttl ? Number(a.ttl) : 900 });
      X.writePacketFile(a.out, pkt);
      console.log(`Đã tạo gói phản hồi: ${a.out}`);
      break;
    }
    case 'open-response': { // runner. --key runnerKey --expect-fp (fingerprint khóa runner) --meta (từ seal-request) --ledger --in --out
      need(a, 'key', 'expect-fp', 'meta', 'ledger', 'in', 'out');
      const m = JSON.parse(fs.readFileSync(a.meta, 'utf8'));
      const r = X.open({ packet: X.readPacketFile(a.in), recipientPrivateKey: readKey(a.key), expectedRecipientFingerprint: a['expect-fp'],
        expectedKind: 'response', runId: m.runId, attempt: m.attempt, sessionId: m.sessionId, ref: m.nonce, ledgerPath: a.ledger });
      writeOut(a.out, r.plaintext); r.plaintext.fill(0);
      console.log(`Đã mở phản hồi, nội dung ghi vào ${a.out} (không in ra màn hình).`);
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
