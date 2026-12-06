// Thư viện kiểm KHÓA NGUỒN GỐC SAO LƯU (.hakbackupkey) cho ca BKX: đọc cấu trúc, giải mã bằng mật khẩu, chứng minh khóa là khóa thật đang ký bản sao lưu.
// Cài ĐỘC LẬP với backup-folder.js (không import mã sản phẩm) để làm "bên đối chiếu": định dạng sai ở sản phẩm sẽ lộ ra.
// Mọi hàm trả metadata/kết quả đạt-hỏng; KHÔNG bao giờ in khóa, mật khẩu hay băm của khóa.
import crypto from 'node:crypto';

export const FORMAT = 'hak-backup-provenance-key-v1';
const SCRYPT = { N: 1 << 15, r: 8, p: 1, maxmem: 128 * 1024 * 1024 };
const ENVELOPE_FIELDS = ['data', 'format', 'iv', 'keyId', 'salt', 'tag'];

/** Kiểm cấu trúc tệp khóa (không cần mật khẩu). Trả { ok, problems[], sizes{}, envelope } — sizes chỉ là số byte, không phải nội dung. */
export function inspectEnvelope(buffer) {
  const problems = [];
  let envelope = null;
  try { envelope = JSON.parse(buffer.toString('utf8')); } catch { return { ok: false, problems: ['không phải JSON hợp lệ'], sizes: {}, envelope: null }; }
  if (!envelope || typeof envelope !== 'object' || Array.isArray(envelope)) return { ok: false, problems: ['gốc JSON không phải đối tượng'], sizes: {}, envelope: null };
  const fields = Object.keys(envelope).sort();
  if (JSON.stringify(fields) !== JSON.stringify(ENVELOPE_FIELDS)) problems.push('tập trường khác mong đợi: ' + fields.join(','));
  if (envelope.format !== FORMAT) problems.push('format sai');
  if (!/^[0-9a-f]{32}$/.test(String(envelope.keyId))) problems.push('keyId không phải 32 ký tự hex');
  const sizes = {};
  for (const [name, want] of [['salt', 16], ['iv', 12], ['tag', 16]]) {
    const raw = typeof envelope[name] === 'string' ? Buffer.from(envelope[name], 'base64') : Buffer.alloc(0);
    sizes[name] = raw.length;
    if (raw.length !== want || raw.toString('base64') !== envelope[name]) problems.push(name + ' không phải base64 đúng ' + want + ' byte');
  }
  const data = typeof envelope.data === 'string' ? Buffer.from(envelope.data, 'base64') : Buffer.alloc(0);
  sizes.data = data.length;
  if (!data.length || data.toString('base64') !== envelope.data) problems.push('data rỗng hoặc không phải base64');
  // JSON của {keyId,key(64 hex)} dài 12+32+9+64+2...: dưới 100 byte nghĩa là thiếu khóa, trên 200 là có thứ thừa.
  if (data.length < 100 || data.length > 200) problems.push('kích thước data bất thường (' + data.length + ' byte)');
  sizes.file = buffer.length;
  return { ok: problems.length === 0, problems, sizes, envelope };
}

/** Giải mã bằng mật khẩu (scrypt + AES-256-GCM, AAD = keyId). Ném lỗi nếu mật khẩu sai/tệp bị sửa. Trả { keyId, key } — người gọi KHÔNG được ghi ra log. */
export function decryptEnvelope(envelope, password) {
  const decipher = crypto.createDecipheriv('aes-256-gcm', crypto.scryptSync(String(password), Buffer.from(envelope.salt, 'base64'), 32, SCRYPT), Buffer.from(envelope.iv, 'base64'));
  decipher.setAAD(Buffer.from(envelope.keyId));
  decipher.setAuthTag(Buffer.from(envelope.tag, 'base64'));
  const plain = JSON.parse(Buffer.concat([decipher.update(Buffer.from(envelope.data, 'base64')), decipher.final()]).toString('utf8'));
  if (plain.keyId !== envelope.keyId || !/^[0-9a-f]{64}$/.test(String(plain.key))) throw new Error('nội dung giải mã sai cấu trúc');
  return plain;
}

/** Tạo tệp khóa cùng định dạng với khóa NGẪU NHIÊN khác (dùng làm "khóa của công ty khác/khóa sai"). Trả { buffer, keyId }. */
export function craftEnvelope(password, { keyId = crypto.randomBytes(16).toString('hex'), key = crypto.randomBytes(32).toString('hex') } = {}) {
  const salt = crypto.randomBytes(16), iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', crypto.scryptSync(password, salt, 32, SCRYPT), iv);
  cipher.setAAD(Buffer.from(keyId));
  const data = Buffer.concat([cipher.update(Buffer.from(JSON.stringify({ keyId, key }), 'utf8')), cipher.final()]);
  const envelope = { format: FORMAT, keyId, salt: salt.toString('base64'), iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), data: data.toString('base64') };
  return { buffer: Buffer.from(JSON.stringify(envelope), 'utf8'), keyId };
}

const sortKeys = (value) => Array.isArray(value) ? value.map(sortKeys)
  : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, sortKeys(value[key])])) : value;
/** HMAC nguồn gốc của manifest (cùng công thức với backup-folder.js macOf/canonicalManifest, viết lại độc lập). */
export function manifestMac(keyHex, manifest) {
  const canonical = JSON.stringify(sortKeys({ ...manifest, provenance: { alg: manifest.provenance.alg, keyId: manifest.provenance.keyId } }));
  return crypto.createHmac('sha256', Buffer.from(keyHex, 'hex')).update('hak-backup-manifest-v2\n' + canonical).digest('hex');
}

/** true nếu khóa này đúng là khóa đã ký manifest (so thời gian cố định). */
export function keySignsManifest(keyHex, manifest) {
  try { return crypto.timingSafeEqual(Buffer.from(manifestMac(keyHex, manifest), 'hex'), Buffer.from(manifest.provenance.mac, 'hex')); } catch { return false; }
}

/** Có chuỗi bí mật nào (khóa hex, mật khẩu) xuất hiện trong văn bản không? Trả số bí mật bị lộ (không trả bí mật). */
export function leaks(text, secrets) {
  let count = 0;
  for (const secret of secrets) if (secret && text.includes(secret)) count++;
  return count;
}
