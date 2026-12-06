// Trao đổi mã hóa + XÁC THỰC HAI BÊN cho phiên nghiệm thu (v2) — KHÔNG đi qua kênh công khai.
// Mã hóa lai: X25519 (khóa tạm mỗi gói) + HKDF-SHA256 + AES-256-GCM; mỗi gói được KÝ Ed25519 bởi người gửi.
// Mỗi bên có "danh tính trao đổi" = (khóa mã hóa X25519, khóa ký Ed25519), fingerprint ghim ngoài kênh.
// Chỉ dùng crypto/fs/os/path của Node. Thư viện KHÔNG ghi log dữ liệu giải mã.
// Công cụ thử nghiệm: không đóng gói vào EXE production; khóa trao đổi KHÔNG phải khóa cấp phép HAK.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const VERSION = 2;
export const KINDS = ['request', 'response'];
export const DEFAULT_TTL_SECONDS = 300;
export const MAX_TTL_SECONDS = 900; // TTL gói trao đổi riêng: ngắn (không liên quan TTL giấy phép HAK V4)
export const MAX_PACKET_BYTES = 256 * 1024;
const ID_RE = /^[A-Za-z0-9._-]{1,64}$/;
const B64U_RE = /^[A-Za-z0-9_-]+$/;
const X25519_SPKI_PREFIX = Buffer.from('302a300506032b656e032100', 'hex');
const ED25519_SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex');
const ID_PREFIX = 'HAKID1';
const SIG_CTX = Buffer.from('hak-exchange-sig-v2\0', 'utf8');
const FP_CTX = Buffer.from('hak-exchange-id-v2\0', 'utf8');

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

// ---------- Danh tính ----------
// Công khai: "HAKID1.<enc 32B>.<sig 32B>" (base64url). Riêng: "<enc pkcs8>.<sig pkcs8>" (base64url).
export function generateIdentity() {
  const e = crypto.generateKeyPairSync('x25519'), s = crypto.generateKeyPairSync('ed25519');
  const raw = (k) => b64u(k.export({ type: 'spki', format: 'der' }).subarray(-32));
  const pk = (k) => b64u(k.export({ type: 'pkcs8', format: 'der' }));
  return { publicId: `${ID_PREFIX}.${raw(e.publicKey)}.${raw(s.publicKey)}`, privateKey: `${pk(e.privateKey)}.${pk(s.privateKey)}` };
}
export function parsePublicId(id) {
  const parts = String(id ?? '').trim().split('.');
  if (parts.length !== 3 || parts[0] !== ID_PREFIX) fail('MALFORMED', 'định danh công khai không hợp lệ');
  return { enc: fromB64u(parts[1], 32, 'khóa mã hóa'), sig: fromB64u(parts[2], 32, 'khóa ký') };
}
const encPub = (raw) => crypto.createPublicKey({ key: Buffer.concat([X25519_SPKI_PREFIX, raw]), format: 'der', type: 'spki' });
const sigPub = (raw) => crypto.createPublicKey({ key: Buffer.concat([ED25519_SPKI_PREFIX, raw]), format: 'der', type: 'spki' });
function parsePrivate(priv) {
  const parts = String(priv ?? '').trim().split('.');
  if (parts.length !== 2) fail('MALFORMED', 'khóa riêng không hợp lệ');
  try {
    const mk = (t, type) => { const k = crypto.createPrivateKey({ key: fromB64u(t, null, 'khóa riêng'), format: 'der', type: 'pkcs8' }); if (k.asymmetricKeyType !== type) throw new Error('loại khóa'); return k; };
    return { enc: mk(parts[0], 'x25519'), sig: mk(parts[1], 'ed25519') };
  } catch (e) { if (e instanceof ExchangeError) throw e; fail('MALFORMED', 'khóa riêng không hợp lệ'); }
}
export function publicIdFromPrivate(priv) {
  const k = parsePrivate(priv);
  const raw = (p) => b64u(crypto.createPublicKey(p).export({ type: 'spki', format: 'der' }).subarray(-32));
  return `${ID_PREFIX}.${raw(k.enc)}.${raw(k.sig)}`;
}
// Fingerprint = SHA-256("hak-exchange-id-v2\0" || enc || sig): bao trùm CẢ khóa mã hóa lẫn khóa ký, nên ghim
// một fingerprint là ghim cả hai. Người nhận công bố qua kênh NGOÀI (gọi điện/gặp trực tiếp).
export function fingerprint(publicId) {
  const { enc, sig } = parsePublicId(publicId);
  return crypto.createHash('sha256').update(FP_CTX).update(enc).update(sig).digest('hex');
}
export const formatFingerprint = (hex) => hex.match(/.{1,4}/g).join(' ');
const normFp = (fp) => String(fp ?? '').replace(/[\s:-]/g, '').toLowerCase();
const fpEqual = (a, b) => {
  const x = Buffer.from(normFp(a)), y = Buffer.from(normFp(b));
  return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y);
};

// ---------- Gói tin ----------
function checkBinding(b) {
  if (!ID_RE.test(b.productId ?? '')) fail('BAD_BINDING', 'productId không hợp lệ');
  if (!ID_RE.test(b.runId ?? '')) fail('BAD_BINDING', 'runId không hợp lệ');
  if (!Number.isInteger(b.attempt) || b.attempt < 1 || b.attempt > 1000) fail('BAD_BINDING', 'attempt không hợp lệ');
  if (!ID_RE.test(b.sessionId ?? '')) fail('BAD_BINDING', 'sessionId không hợp lệ');
  if (!ID_RE.test(b.purpose ?? '')) fail('BAD_BINDING', 'purpose không hợp lệ');
}
// AAD (cũng được ký): mọi trường ràng buộc + danh tính hai bên + khóa tạm. Thứ tự cố định.
const aadOf = (p) => Buffer.from(JSON.stringify([p.v, p.kind, p.productId, p.runId, p.attempt, p.sessionId, p.purpose, p.exp, p.nonce, p.ref, p.rfp, p.sid, p.eph]), 'utf8');
const sigMessage = (p, iv, tag, ct) => {
  const aad = aadOf(p), len = Buffer.alloc(4); len.writeUInt32BE(aad.length);
  return Buffer.concat([SIG_CTX, len, aad, iv, tag, ct]);
};
// HKDF-SHA256: salt = nonce 16B ngẫu nhiên của gói; info gắn loại + fingerprint người nhận + người gửi.
const hkdfInfo = (kind, rfp, sfp) => Buffer.from(`hak-exchange-v2|${kind}|${rfp}|${sfp}`, 'utf8');
const deriveKey = (shared, p, sfp) => Buffer.from(crypto.hkdfSync('sha256', shared, fromB64u(p.nonce, 16), hkdfInfo(p.kind, p.rfp, sfp), 32));

/**
 * Mã hóa + KÝ một gói.
 * @param {object} o {kind, senderPrivateKey, recipientPublicId, expectedRecipientFingerprint, productId, runId, attempt,
 *   sessionId, purpose, plaintext, ttlSeconds, ref?(bắt buộc với response), now?}
 * Người gửi PHẢI cung cấp fingerprint người nhận đã xác minh ngoài kênh; khác khóa công khai => từ chối.
 */
export function seal(o) {
  if (!KINDS.includes(o.kind)) fail('BAD_KIND', 'loại gói không hợp lệ');
  checkBinding(o);
  const rfp = fingerprint(o.recipientPublicId);
  if (!fpEqual(rfp, o.expectedRecipientFingerprint)) fail('FINGERPRINT_MISMATCH', 'danh tính công khai người nhận không khớp fingerprint đã xác minh ngoài kênh');
  const sk = parsePrivate(o.senderPrivateKey);
  const sid = publicIdFromPrivate(o.senderPrivateKey), sfp = fingerprint(sid);
  const now = o.now ?? Math.floor(Date.now() / 1000);
  const ttl = o.ttlSeconds ?? DEFAULT_TTL_SECONDS;
  if (!Number.isInteger(ttl) || ttl < 1 || ttl > MAX_TTL_SECONDS) fail('BAD_TTL', `ttl phải từ 1 đến ${MAX_TTL_SECONDS} giây`);
  if (o.kind === 'response') fromB64u(o.ref, 16, 'ref'); else if (o.ref != null) fail('BAD_BINDING', 'yêu cầu không có ref');
  const eph = crypto.generateKeyPairSync('x25519'); // khóa tạm MỖI GÓI => khóa AES không bao giờ dùng lại
  const p = {
    v: VERSION, kind: o.kind, productId: o.productId, runId: o.runId, attempt: o.attempt, sessionId: o.sessionId, purpose: o.purpose,
    exp: now + ttl, nonce: b64u(crypto.randomBytes(16)), ref: o.kind === 'response' ? o.ref : null, rfp, sid,
    eph: b64u(eph.publicKey.export({ type: 'spki', format: 'der' }).subarray(-32)),
  };
  const shared = crypto.diffieHellman({ privateKey: eph.privateKey, publicKey: encPub(parsePublicId(o.recipientPublicId).enc) });
  const key = deriveKey(shared, p, sfp);
  const iv = crypto.randomBytes(12); // nonce GCM 96-bit ngẫu nhiên
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  c.setAAD(aadOf(p));
  const ct = Buffer.concat([c.update(Buffer.isBuffer(o.plaintext) ? o.plaintext : Buffer.from(String(o.plaintext), 'utf8')), c.final()]);
  const tag = c.getAuthTag();
  p.iv = b64u(iv); p.ct = b64u(ct); p.tag = b64u(tag);
  p.sig = b64u(crypto.sign(null, sigMessage(p, iv, tag, ct), sk.sig));
  shared.fill(0); key.fill(0);
  return JSON.stringify(p);
}

/**
 * Mở gói. Thứ tự kiểm: định dạng -> loại -> ràng buộc (product/run/attempt/session/purpose) -> fingerprint người nhận
 * -> fingerprint NGƯỜI GỬI (ghim) -> chữ ký Ed25519 -> hạn -> sổ nonce (chỉ đọc) -> giải mã GCM -> ghi nonce.
 * Gói bị sửa/giả mạo bị loại trước khi giải mã và không đốt nonce.
 * @param {object} o {packet, recipientPrivateKey, expectedRecipientFingerprint, expectedSenderFingerprint, expectedKind,
 *   productId, runId, attempt, sessionId, purpose, ref?, ledgerPath, now?}
 * @returns {{plaintext:Buffer, nonce:string, exp:number, senderId:string, senderFingerprint:string}}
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
  fromB64u(p.nonce, 16, 'nonce'); fromB64u(p.eph, 32, 'eph'); fromB64u(p.iv, 12, 'iv'); fromB64u(p.tag, 16, 'tag'); fromB64u(p.ct, null, 'ct'); fromB64u(p.sig, 64, 'sig');
  if (typeof p.rfp !== 'string' || !/^[0-9a-f]{64}$/.test(p.rfp)) fail('MALFORMED', 'rfp không hợp lệ');
  if (!Number.isInteger(p.exp)) fail('MALFORMED', 'exp không hợp lệ');
  const sender = parsePublicId(p.sid); // ném MALFORMED nếu sai
  checkBinding(o);
  if (p.productId !== o.productId || p.runId !== o.runId || p.attempt !== o.attempt || p.sessionId !== o.sessionId) fail('BAD_BINDING', 'sai productId/runId/attempt/sessionId');
  if (p.purpose !== o.purpose) fail('BAD_BINDING', 'sai mục đích yêu cầu (purpose)');
  if (p.kind === 'response') { if (p.ref !== o.ref) fail('BAD_BINDING', 'phản hồi không thuộc yêu cầu này'); }
  else if (p.ref !== null) fail('BAD_BINDING', 'yêu cầu không được có ref');

  const myId = publicIdFromPrivate(o.recipientPrivateKey);
  if (!fpEqual(fingerprint(myId), o.expectedRecipientFingerprint) || !fpEqual(p.rfp, o.expectedRecipientFingerprint)) {
    fail('FINGERPRINT_MISMATCH', 'gói không dành cho khóa/fingerprint đã xác minh');
  }
  const sfp = fingerprint(p.sid);
  if (!o.expectedSenderFingerprint || !fpEqual(sfp, o.expectedSenderFingerprint)) fail('SENDER_MISMATCH', 'người gửi không khớp fingerprint đã xác minh ngoài kênh');
  const iv = fromB64u(p.iv, 12), tag = fromB64u(p.tag, 16), ct = fromB64u(p.ct);
  let sigOk = false;
  try { sigOk = crypto.verify(null, sigMessage(p, iv, tag, ct), sigPub(sender.sig), fromB64u(p.sig, 64)); } catch { sigOk = false; }
  if (!sigOk) fail('BAD_SIGNATURE', 'chữ ký người gửi không hợp lệ (gói bị sửa hoặc giả mạo)');
  const now = o.now ?? Math.floor(Date.now() / 1000);
  if (p.exp <= now) fail('EXPIRED', 'gói đã hết hạn');
  if (p.exp > now + MAX_TTL_SECONDS) fail('BAD_TTL', 'hạn hiệu lực vượt mức cho phép');

  const ledgerKey = `${p.kind}:${p.nonce}`;
  if (ledgerHas(o.ledgerPath, ledgerKey)) fail('REPLAY', 'gói đã được dùng');

  let plaintext;
  try {
    const shared = crypto.diffieHellman({ privateKey: parsePrivate(o.recipientPrivateKey).enc, publicKey: encPub(fromB64u(p.eph, 32)) });
    const key = deriveKey(shared, p, sfp);
    const d = crypto.createDecipheriv('aes-256-gcm', key, iv);
    d.setAAD(aadOf(p)); d.setAuthTag(tag);
    plaintext = Buffer.concat([d.update(ct), d.final()]);
    shared.fill(0); key.fill(0);
  } catch { fail('TAMPERED', 'gói bị sửa hoặc không giải mã được'); }

  if (!ledgerConsume(o.ledgerPath, ledgerKey, p.exp)) { plaintext.fill(0); fail('REPLAY', 'gói đã được dùng'); }
  return { plaintext, nonce: p.nonce, exp: p.exp, senderId: p.sid, senderFingerprint: sfp };
}

// Chỉ để test: dựng lại thông điệp ký/AAD/info, không dùng trong luồng thật.
export const _internals = { aadOf, sigMessage, hkdfInfo };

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
