// RC-58: quét ĐÚNG thành phần đã đóng gói của bản production (win-unpacked) — không chỉ tệp chính sách trong cây nguồn.
//  - helper HAK-License (.NET): chính sách nhúng phải là qa=false, recovery=false, khóa công khai = khóa HAK chính thức;
//  - toàn bộ cây đóng gói: không có khóa riêng (PEM/JWK có thành phần "d"), không có TỆP issuer-qa.pem / *.pem.
// Ghi chú: chuỗi HAK_QA_* và lệnh *-qa có trong mã nguồn production (main.js, Program.cs) nhưng bị cổng policy.qa=false; vì vậy KHÔNG quét theo chuỗi mà kiểm chính sách nhúng.
// Dùng: node scan-release-artifact.mjs <thư mục win-unpacked> [khóa công khai x mong đợi]
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

export const OFFICIAL_KEY_X = 'aS9Vy_CfraLPjzI_TEcJWjDoccAnhxdN_E54iPQOE_E';
const FORBIDDEN = [
  [/-----BEGIN (?:ED25519 |EC |RSA |ENCRYPTED )?PRIVATE KEY-----/, 'khóa riêng PEM'],
  [/"d"\s*:\s*"[A-Za-z0-9_-]{40,}"/, 'JWK có thành phần bí mật d'],
];

function* walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(full);
    else if (entry.isFile()) yield full;
  }
}

export function scanArtifact(dir, expectedX = OFFICIAL_KEY_X) {
  const problems = [];
  let helpers = 0;
  for (const file of walk(dir)) {
    if (/(^|[\\/])issuer-qa\.pem$|\.pem$/i.test(file)) problems.push(path.relative(dir, file) + ': có tệp khóa .pem trong cây đóng gói');
    const size = statSync(file).size;
    if (size > 400 * 1024 * 1024) continue;
    const bytes = readFileSync(file);
    const latin = bytes.toString('latin1');
    const utf16 = bytes.toString('utf16le');
    for (const [pattern, label] of FORBIDDEN) {
      if (pattern.test(latin) || pattern.test(utf16)) problems.push(path.relative(dir, file) + ': ' + label);
    }
    if (/HAK-License(?:-runtime)?\.exe$/i.test(file)) {
      helpers++;
      const policy = latin.match(/\{"publicKey":"([A-Za-z0-9_-]+)","qa":(true|false),"recovery":(true|false)\}/);
      if (!policy) problems.push(path.relative(dir, file) + ': không tìm thấy chính sách nhúng');
      else {
        if (policy[2] !== 'false') problems.push(path.relative(dir, file) + ': chính sách nhúng qa=' + policy[2]);
        if (policy[3] !== 'false') problems.push(path.relative(dir, file) + ': chính sách nhúng recovery=' + policy[3]);
        if (policy[1] !== expectedX) problems.push(path.relative(dir, file) + ': khóa công khai nhúng không phải khóa HAK chính thức');
      }
    }
  }
  if (helpers === 0) problems.push('không có HAK-License(.exe) trong cây đóng gói');
  return problems;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))) {
  const dir = process.argv[2];
  if (!dir) { console.error('Thiếu thư mục win-unpacked.'); process.exit(2); }
  const problems = scanArtifact(dir, process.argv[3] || OFFICIAL_KEY_X);
  if (problems.length) { console.error('RC-58 THẤT BẠI:\n- ' + problems.join('\n- ')); process.exit(1); }
  console.log('RC-58: cây đóng gói production sạch (chính sách nhúng qa=false, recovery=false, khóa công khai chính thức; không có khóa riêng/khóa thử/cờ QA).');
}
