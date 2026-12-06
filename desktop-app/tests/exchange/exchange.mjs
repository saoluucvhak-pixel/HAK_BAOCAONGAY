// Trao đổi mã hóa hai chiều cho phiên nghiệm thu — KHÔNG đi qua kênh công khai.
// Mã hóa lai: X25519 ECDH (khóa tạm của người gửi) + HKDF-SHA256 + AES-256-GCM.
// Chỉ dùng module crypto/fs/os/path có sẵn của Node. Thư viện này KHÔNG ghi log dữ liệu giải mã.
// Công cụ thử nghiệm: không tích hợp vào sản phẩm production, không dùng khóa cấp phép HAK làm khóa trao đổi.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const VERSION = 1;
export const KINDS = ['request', 'response'];
export const MAX_TTL_SECONDS = 3600;
export const MAX_PACKET_BYTES = 256 * 1024;
const ID_RE = /^[A-Za-z0-9._-]{1,64}$/;
const B64U_RE = /^[A-Za-z0-9_-]+$/;
const X25519_SPKI_PREFIX = Buffer.from('302a300506032b656e032100', 'hex');

export class ExchangeError extends Error {
  constructor(code, message) { super(message); this.name = 'ExchangeError'; this.code = code; }
}
const fail = (code, msg) => { throw new ExchangeError(code, msg); };

export const b64u = (buf) => Buffer.from(buf).toString('base64url');
export function fromB64u(text, len, what = 'dữ liệu') {
  if (typeof text !== 'string' || !text || !B64U_RE.test(text)) fail('MALFORMED', `${what} không hợp lệ`);
  const buf = Buffer.from(text, 'base64url');
  if (buf.toString('base64url') !== text || (len && buf.length !== len)) fail('MALFORMED', `${what} không hợp lệ`);
  return buf;
}

// ---------- Khóa ----------
export function generateKeyPair() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('x25519');
  return {
    publicKey: b64u(publicKey.export({ type: 'spki', format: 'der' }).subarray(-32)),
    privateKey: b64u(privateKey.export({ type: 'pkcs8', format: 'der' })),
  };
}
const pubObject = (pub) => crypto.createPublicKey({ key: Buffer.concat([X25519_SPKI_PREFIX, fromB64u(pub, 32, 'khóa công khai')]), format: 'der', type: 'spki' });
const privObject = (priv) => crypto.createPrivateKey({ key: fromB64u(priv, null, 'khóa riêng'), format: 'der', type: 'pkcs8' });
export function publicFromPrivate(priv) {
  return b64u(crypto.createPublicKey(privObject(priv)).export({ type: 'spki', format: 'der' }).subarray(-32));
}
// Fingerprint = SHA-256 của 32 byte khóa công khai thô; người nhận công bố qua kênh NGOÀI (gọi điện/gặp trực tiếp).
export function fingerprint(pub) {
  return crypto.createHash('sha256').update(fromB64u(pub, 32, 'khóa công khai')).digest('hex');
}
export const formatFingerprint = (hex) => hex.match(/.{1,4}/g).join(' ');
const normFp = (fp) => String(fp ?? '').replace(/[\s:-]/g, '').toLowerCase();
const fpEqual = (a, b) => {
  const x = Buffer.from(normFp(a)), y = Buffer.from(normFp(b));
  return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y);
};

// ---------- Gói tin ----------
function checkBinding({ runId, attempt, sessionId }) {
  if (!ID_RE.test(runId ?? '')) fail('BAD_BINDING', 'runId không hợp lệ');
  if (!Number.isInteger(attempt) || attempt < 1 || attempt > 1000) fail('BAD_BINDING', 'attempt không hợp lệ');
  if (!ID_RE.test(sessionId ?? '')) fail('BAD_BINDING', 'sessionId không hợp lệ');
}
const aadOf = (p) => Buffer.from(JSON.stringify([p.v, p.kind, p.runId, p.attempt, p.sessionId, p.exp, p.nonce, p.ref, p.rfp, p.eph]), 'utf8');
const deriveKey = (shared, p) => Buffer.from(crypto.hkdfSync('sha256', shared, fromB64u(p.nonce, 16), Buffer.from('hak-exchange-v1|' + p.kind, 'utf8'), 32));

/**
 * Mã hóa một gói cho người nhận.
 * @param {object} o {kind, recipientPublicKey, expectedRecipientFingerprint, runId, attempt, sessionId, plaintext(Buffer|string), ttlSeconds, ref?, now?}
 * Người gửi PHẢI cung cấp fingerprint đã xác minh ngoài kênh; khác khóa công khai => từ chối.
 */
export function seal(o) {
  if (!KINDS.includes(o.kind)) fail('BAD_KIND', 'loại gói không hợp lệ');
  checkBinding(o);
  const rfp = fingerprint(o.recipientPublicKey);
  if (!fpEqual(rfp, o.expectedRecipientFingerprint)) fail('FINGERPRINT_MISMATCH', 'khóa công khai người nhận không khớp fingerprint đã xác minh ngoài kênh');
  const now = o.now ?? Math.floor(Date.now() / 1000);
  const ttl = o.ttlSeconds ?? 900;
  if (!Number.isInteger(ttl) || ttl < 1 || ttl > MAX_TTL_SECONDS) fail('BAD_TTL', `ttl phải từ 1 đến ${MAX_TTL_SECONDS} giây`);
  if (o.kind === 'response') fromB64u(o.ref, 16, 'ref'); else if (o.ref != null) fail('BAD_BINDING', 'yêu cầu không có ref');
  const eph = crypto.generateKeyPairSync('x25519');
  const p = {
    v: VERSION, kind: o.kind, runId: o.runId, attempt: o.attempt, sessionId: o.sessionId,
    exp: now + ttl, nonce: b64u(crypto.randomBytes(16)), ref: o.kind === 'response' ? o.ref : null, rfp,
    eph: b64u(eph.publicKey.export({ type: 'spki', format: 'der' }).subarray(-32)),
  };
  const shared = crypto.diffieHellman({ privateKey: eph.privateKey, publicKey: pubObject(o.recipientPublicKey) });
  const key = deriveKey(shared, p);
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  c.setAAD(aadOf(p));
  const ct = Buffer.concat([c.update(Buffer.isBuffer(o.plaintext) ? o.plaintext : Buffer.from(String(o.plaintext), 'utf8')), c.final()]);
  p.iv = b64u(iv); p.ct = b64u(ct); p.tag = b64u(c.getAuthTag());
  shared.fill(0); key.fill(0);
  return JSON.stringify(p);
}

/**
 * Mở gói. Thứ tự kiểm: định dạng -> loại -> fingerprint -> ràng buộc -> hạn -> sổ nonce (chỉ đọc)
 * -> giải mã/xác thực GCM -> ghi nonce vào sổ (chỉ khi giải mã thành công, gói bị sửa không đốt nonce).
 * @param {object} o {packet, recipientPrivateKey, expectedRecipientFingerprint, expectedKind, runId, attempt, sessionId, ref?, ledgerPath, now?}
 * @returns {{plaintext:Buffer, nonce:string, exp:number}}
 */
export function open(o) {
  let raw = o.packet;
  if (Buffer.isBuffer(raw)) raw = raw.toString('utf8');
  if (typeof raw !== 'string' || raw.length > MAX_PACKET_BYTES) fail('MALFORMED', 'gói tin không hợp lệ');
  let p;
  try { p = JSON.parse(raw); } catch { fail('MALFORMED', 'gói tin không phải JSON hợp lệ'); }
  if (!p || typeof p !== 'object' || p.v !== VERSION) fail('MALFORMED', 'phiên bản gói không hỗ trợ');
  if (!KINDS.includes(p.kind)) fail('BAD_KIND', 'loại gói không hợp lệ');
  if (p.kind !== o.expectedKind) fail('BAD_KIND', 'sai loại gói (yêu cầu/phản hồi)');
  fromB64u(p.nonce, 16, 'nonce'); fromB64u(p.eph, 32, 'eph'); fromB64u(p.iv, 12, 'iv'); fromB64u(p.tag, 16, 'tag'); fromB64u(p.ct, null, 'ct');
  if (typeof p.rfp !== 'string' || !/^[0-9a-f]{64}$/.test(p.rfp)) fail('MALFORMED', 'rfp không hợp lệ');
  if (!Number.isInteger(p.exp)) fail('MALFORMED', 'exp không hợp lệ');

  const myPub = publicFromPrivate(o.recipientPrivateKey);
  if (!fpEqual(fingerprint(myPub), o.expectedRecipientFingerprint) || !fpEqual(p.rfp, o.expectedRecipientFingerprint)) {
    fail('FINGERPRINT_MISMATCH', 'gói không dành cho khóa/fingerprint đã xác minh');
  }
  checkBinding(o);
  if (p.runId !== o.runId || p.attempt !== o.attempt || p.sessionId !== o.sessionId) fail('BAD_BINDING', 'sai runId/attempt/sessionId');
  if (p.kind === 'response') { if (p.ref !== o.ref) fail('BAD_BINDING', 'phản hồi không thuộc yêu cầu này'); }
  else if (p.ref !== null) fail('BAD_BINDING', 'yêu cầu không được có ref');
  const now = o.now ?? Math.floor(Date.now() / 1000);
  if (p.exp <= now) fail('EXPIRED', 'gói đã hết hạn');
  if (p.exp > now + MAX_TTL_SECONDS) fail('BAD_TTL', 'hạn hiệu lực vượt mức cho phép');

  const ledgerKey = `${p.kind}:${p.nonce}`;
  if (ledgerHas(o.ledgerPath, ledgerKey)) fail('REPLAY', 'gói đã được dùng');

  let plaintext;
  try {
    const shared = crypto.diffieHellman({ privateKey: privObject(o.recipientPrivateKey), publicKey: pubObject(p.eph) });
    const key = deriveKey(shared, p);
    const d = crypto.createDecipheriv('aes-256-gcm', key, fromB64u(p.iv, 12));
    d.setAAD(aadOf(p)); d.setAuthTag(fromB64u(p.tag, 16));
    plaintext = Buffer.concat([d.update(fromB64u(p.ct)), d.final()]);
    shared.fill(0); key.fill(0);
  } catch { fail('TAMPERED', 'gói bị sửa hoặc không giải mã được'); }

  if (!ledgerConsume(o.ledgerPath, ledgerKey, p.exp)) { plaintext.fill(0); fail('REPLAY', 'gói đã được dùng'); }
  return { plaintext, nonce: p.nonce, exp: p.exp };
}

// ---------- Sổ nonce đã dùng (ghi bền, có khóa tệp) ----------
function withLock(ledgerPath, fn) {
  const lock = ledgerPath + '.lock';
  fs.mkdirSync(path.dirname(ledgerPath), { recursive: true, mode: 0o700 });
  const start = Date.now();
  for (;;) {
    try { fs.closeSync(fs.openSync(lock, 'wx', 0o600)); break; }
    catch (e) {
      if (e.code !== 'EEXIST') throw e;
      try { if (Date.now() - fs.statSync(lock).mtimeMs > 30000) fs.rmSync(lock, { force: true }); } catch {}
      if (Date.now() - start > 10000) fail('LEDGER_BUSY', 'không khóa được sổ nonce');
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
    }
  }
  try { return fn(); } finally { fs.rmSync(lock, { force: true }); }
}
const readLedger = (p) => { try { return new Set(fs.readFileSync(p, 'utf8').split('\n').map((l) => l.split(' ')[0]).filter(Boolean)); } catch (e) { if (e.code === 'ENOENT') return new Set(); throw e; } };
function ledgerHas(p, key) { if (!p) fail('LEDGER_REQUIRED', 'thiếu đường dẫn sổ nonce'); return readLedger(p).has(key); }
function ledgerConsume(p, key, exp) {
  return withLock(p, () => {
    if (readLedger(p).has(key)) return false;
    const fd = fs.openSync(p, 'a', 0o600);
    try { fs.writeSync(fd, `${key} ${exp}\n`); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    return true;
  });
}

// ---------- Thư mục phiên tạm & dọn dẹp ----------
/** Tạo thư mục phiên quyền 0700 (trên Windows: dùng icacls hạn chế người dùng hiện tại — xem README). */
export function createSessionDir(prefix = 'hak-exchange-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix)); // mkdtemp tạo với quyền 0700 trên POSIX
}
export function writeSecretFile(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  fs.writeFileSync(file, content, { mode: 0o600, flag: 'wx' });
}
/** Ghi đè bằng số 0 rồi xóa mọi tệp trong thư mục phiên; trả về số tệp đã xóa. */
export function cleanupSessionDir(dir) {
  if (!dir || !fs.existsSync(dir)) return 0;
  let n = 0;
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const f = path.join(d, e.name);
      if (e.isDirectory()) walk(f);
      else {
        try { const sz = fs.statSync(f).size; fs.writeFileSync(f, Buffer.alloc(sz)); } catch {}
        fs.rmSync(f, { force: true }); n++;
      }
    }
  };
  walk(dir);
  fs.rmSync(dir, { recursive: true, force: true });
  return n;
}

// ---------- Vận chuyển tệp cục bộ (không qua GitHub) ----------
export function writePacketFile(file, packet) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, packet, { mode: 0o600 });
  fs.renameSync(tmp, file);
}
export function readPacketFile(file) {
  const st = fs.statSync(file);
  if (!st.isFile() || st.size > MAX_PACKET_BYTES) fail('MALFORMED', 'tệp gói không hợp lệ hoặc quá lớn');
  return fs.readFileSync(file, 'utf8');
}
