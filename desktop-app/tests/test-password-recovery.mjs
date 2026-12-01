// Quên mật khẩu đăng nhập app: đặt lại bằng giấy phép HAK (mã HAKA4 + file .haksetup) trên runner Windows.
// Dùng bộ xác minh thật (HAK-License.exe bản QA): chữ ký HAK, yêu cầu đang chờ, đúng yêu cầu/máy, còn hạn.
// Chạy trong CI sau bước đóng bộ cài: node desktop-app/tests/test-password-recovery.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash, createPrivateKey, generateKeyPairSync } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { newRequest, packSetup, response } from './ed25519-fixtures.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const qaDir = process.env.HAK_QA_LICENSE_DIR;
if (process.env.GITHUB_ACTIONS !== 'true' || process.platform !== 'win32' || !qaDir)
  throw new Error('Chỉ dùng để thử trên runner Windows của CI.');
const helper = path.join(root, 'build', 'license-bin', 'HAK-License.exe');
const issuer = createPrivateKey(readFileSync(path.join(qaDir, 'issuer-qa.pem')));
const dataDir = path.join(process.env.LOCALAPPDATA, 'HAK', 'BaoCaoNgay');
const accountFile = path.join(dataDir, 'account.hakaccount');
const auditFile = path.join(dataDir, 'auth-audit.log');
const work = mkdtempSync(path.join(tmpdir(), 'hak-recovery-'));
const keep = path.join(work, 'keep');
mkdirSync(dataDir, { recursive: true });
mkdirSync(keep);

// Giữ nguyên trạng thái của các bước kiểm tra khác trong cùng job.
const saved = [accountFile, auditFile].filter((file) => existsSync(file));
for (const file of saved) renameSync(file, path.join(keep, path.basename(file)));

const run = (args) => spawnSync(helper, args, { encoding: 'utf8', timeout: 60_000 });
const ok = (args, label) => {
  const result = run(args);
  assert.equal(result.status, 0, label + ': ' + result.stderr + result.stdout);
};
const fails = (args, label) => assert.notEqual(run(args).status, 0, label);
const company = {
  TenCty: 'Công ty HAK QA', DiaChi: 'Đắk Lắk',
  PhieuCan: 'https://docs.google.com/spreadsheets/d/e/hak-windows-qa-PhieuCan/pub?output=csv',
  DNTT: 'https://docs.google.com/spreadsheets/d/e/hak-windows-qa-DNTT/pub?output=csv'
};
let counter = 0;
function pendingRequest(...extra) {
  const file = path.join(work, 'request-' + (++counter) + '.json');
  ok(['prepare-reset-qa', file, ...extra], 'tạo yêu cầu khôi phục');
  return JSON.parse(readFileSync(file, 'utf8')).device;
}
function attempt({ setup, reply, password }, expectOk, label, purpose = '') {
  const setupFile = path.join(work, 'approved-' + counter + '.haksetup');
  const replyFile = path.join(work, 'reply-' + counter + '.txt');
  writeFileSync(setupFile, JSON.stringify(setup));
  writeFileSync(replyFile, reply);
  const args = ['accept-reset-qa', setupFile, replyFile, password, ...(purpose ? [purpose] : [])];
  if (expectOk) ok(args, label); else fails(args, label);
}
const auditText = () => (existsSync(auditFile) ? readFileSync(auditFile, 'utf8') : '');

try {
  ok(['enable-account-qa', 'HAK', 'Old-password-1'], 'tạo tài khoản');
  ok(['login-qa', 'hak', 'Old-password-1'], 'đăng nhập bằng mật khẩu cũ');

  // Mọi trường hợp không hợp lệ: mật khẩu cũ giữ nguyên, mật khẩu mới không dùng được, không có dòng nhật ký.
  const wrongIssuer = generateKeyPairSync('ed25519').privateKey;
  const now = Math.floor(Date.now() / 1000);
  const bad = {
    'file cho yêu cầu khác': (device) => ({ setup: packSetup(issuer, newRequest().wire, company), reply: response(issuer, device) }),
    'file bị sửa': (device) => {
      const valid = packSetup(issuer, device, company);
      return { setup: { ...valid, body: (valid.body[0] === 'A' ? 'B' : 'A') + valid.body.slice(1) }, reply: response(issuer, device) };
    },
    'file hết hạn': (device) => ({ setup: packSetup(issuer, device, company, { issuedAt: now - 60, expiresAt: now - 1 }), reply: response(issuer, device) }),
    'mã phản hồi do khóa lạ ký': (device) => ({ setup: packSetup(issuer, device, company), reply: response(wrongIssuer, device) }),
    'mã phản hồi của yêu cầu khác': (device) => ({ setup: packSetup(issuer, device, company), reply: response(issuer, newRequest().wire) }),
    'mã phản hồi bị bỏ trống': (device) => ({ setup: packSetup(issuer, device, company), reply: '' })
  };
  for (const [label, build] of Object.entries(bad)) {
    const device = pendingRequest();
    attempt({ ...build(device), password: 'New-password-2' }, false, label);
    ok(['login-qa', 'HAK', 'Old-password-1'], label + ': mật khẩu cũ phải còn dùng được');
    fails(['login-qa', 'HAK', 'New-password-2'], label + ': mật khẩu mới không được có hiệu lực');
    assert.doesNotMatch(auditText(), /AUTH_RESET_BY_LICENSE/, label + ': không được có dòng nhật ký');
  }
  // Phản hồi chỉ dùng đúng mục đích và còn trong 15 phút: yêu cầu kích hoạt thường hoặc yêu cầu khôi phục quá cũ bị từ chối dù chữ ký đúng.
  for (const [label, extra] of [['yêu cầu không có mục đích khôi phục', ['no-purpose']], ['yêu cầu khôi phục quá 15 phút', ['901']], ['yêu cầu khôi phục tạo từ tương lai', ['-600']]]) {
    const device = pendingRequest(...extra);
    attempt({ setup: packSetup(issuer, device, company), reply: response(issuer, device), password: 'New-password-2' }, false, label);
    ok(['login-qa', 'HAK', 'Old-password-1'], label + ': mật khẩu cũ phải còn dùng được');
    fails(['login-qa', 'HAK', 'New-password-2'], label + ': mật khẩu mới không được có hiệu lực');
    assert.doesNotMatch(auditText(), /AUTH_RESET_BY_LICENSE/, label + ': không được có dòng nhật ký');
  }
  {
    const device = pendingRequest();
    attempt({ setup: packSetup(issuer, device, company), reply: response(issuer, device), password: 'short' }, false, 'mật khẩu mới quá ngắn');
    ok(['login-qa', 'HAK', 'Old-password-1'], 'mật khẩu quá ngắn: mật khẩu cũ giữ nguyên');
    assert.doesNotMatch(auditText(), /AUTH_RESET_BY_LICENSE/, 'mật khẩu quá ngắn: không ghi nhật ký');
  }

  // Trường hợp hợp lệ.
  const device = pendingRequest('840'); // 14 phút trước: còn trong hạn 15 phút
  const requestBody = JSON.parse(Buffer.from(device.slice(5), 'base64url'));
  assert.equal(requestBody.purpose, 'COMPANY_ADMIN_RESET', 'Yêu cầu khôi phục phải mang mục đích.');
  assert.match(requestBody.id, /^[A-Za-z0-9_-]{22}$/);
  assert(requestBody.scope, 'Yêu cầu khôi phục phải ghi tài khoản cần đặt lại.');
  const good = { setup: packSetup(issuer, device, company), reply: response(issuer, device) };
  attempt({ ...good, password: 'New-password-2' }, true, 'đặt lại bằng giấy phép hợp lệ');
  ok(['login-qa', 'hak', 'New-password-2'], 'đăng nhập bằng mật khẩu mới (tên tài khoản giữ nguyên)');
  fails(['login-qa', 'HAK', 'Old-password-1'], 'mật khẩu cũ không còn dùng được');
  const log = auditText();
  const fingerprint = createHash('sha256').update(device).digest('hex').slice(0, 12);
  // Nhật ký tài khoản còn có sự kiện đổi chế độ khi bật đăng nhập (AUTH_MODE_CHANGED): mọi dòng phải là sự kiện đã biết,
  // và đúng MỘT dòng đặt lại bằng giấy phép cho mỗi lần đặt lại thành công.
  const allLines = log.trim().split(/\r?\n/);
  for (const line of allLines) assert.match(line, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ (AUTH_RESET_BY_LICENSE|AUTH_MODE_CHANGED) /, 'sự kiện nhật ký lạ: ' + line);
  const lines = allLines.filter((line) => / AUTH_RESET_BY_LICENSE /.test(line));
  assert.equal(lines.length, 1, 'đúng một dòng đặt lại trong nhật ký: ' + log);
  assert.match(lines[0], /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ AUTH_RESET_BY_LICENSE user=HAK request=[0-9a-f]{12}$/);
  assert(lines[0].endsWith('request=' + fingerprint), 'nhật ký ghi dấu vân tay của yêu cầu');
  for (const secret of ['Old-password-1', 'New-password-2', good.reply]) assert(!log.includes(secret), 'nhật ký không chứa bí mật');

  // Dùng lại đúng bộ trả lời cũ: yêu cầu đã dùng một lần nên bị từ chối.
  attempt({ ...good, password: 'Third-password-3' }, false, 'dùng lại bộ trả lời cũ');
  ok(['login-qa', 'HAK', 'New-password-2'], 'sau khi bị từ chối, mật khẩu mới vẫn đúng');
  fails(['login-qa', 'HAK', 'Third-password-3'], 'mật khẩu của lần dùng lại không có hiệu lực');
  assert.equal(auditText().trim().split(/\r?\n/).filter((line) => / AUTH_RESET_BY_LICENSE /.test(line)).length, 1, 'lần dùng lại không thêm dòng đặt lại');
  // ---- Quản trị cài đặt đặt lại mật khẩu quản trị (INSTALL_ADMIN_RESET): phản hồi không dùng chéo với khôi phục thường ----
  const installAttempts = [
    ['yêu cầu khôi phục thường bị dùng như quản trị cài đặt', [], 'install-admin'],
    ['yêu cầu quản trị cài đặt bị dùng như khôi phục thường', ['install-admin'], ''],
    ['yêu cầu kích hoạt (không mục đích) bị dùng như quản trị cài đặt', ['no-purpose'], 'install-admin'],
  ];
  for (const [label, extra, expected] of installAttempts) {
    const device = pendingRequest(...extra);
    attempt({ setup: packSetup(issuer, device, company), reply: response(issuer, device), password: 'Inst-password-4' }, false, label, expected);
    ok(['login-qa', 'HAK', 'New-password-2'], label + ': mật khẩu hiện tại giữ nguyên');
    fails(['login-qa', 'HAK', 'Inst-password-4'], label + ': mật khẩu mới không có hiệu lực');
  }
  assert.doesNotMatch(auditText(), /AUTH_RESET_BY_INSTALL_ADMIN/, 'bị từ chối thì không có dòng nhật ký của quản trị cài đặt');
  {
    const device = pendingRequest('install-admin');
    const requestBody = JSON.parse(Buffer.from(device.slice(5), 'base64url'));
    assert.equal(requestBody.purpose, 'INSTALL_ADMIN_RESET');
    attempt({ setup: packSetup(issuer, device, company), reply: response(issuer, device), password: 'Inst-password-4' }, true, 'quản trị cài đặt đặt lại hợp lệ', 'install-admin');
    ok(['login-qa', 'HAK', 'Inst-password-4'], 'đăng nhập bằng mật khẩu do quản trị cài đặt đặt');
    fails(['login-qa', 'HAK', 'New-password-2'], 'mật khẩu cũ hết hiệu lực');
    const installLines = auditText().trim().split(/\r?\n/).filter((line) => / AUTH_RESET_BY_INSTALL_ADMIN /.test(line));
    assert.equal(installLines.length, 1);
    assert.match(installLines[0], /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ AUTH_RESET_BY_INSTALL_ADMIN user=HAK request=[0-9a-f]{12}$/);
    assert.equal(auditText().trim().split(/\r?\n/).filter((line) => / AUTH_RESET_BY_LICENSE /.test(line)).length, 1, 'khôi phục thường không bị đếm thêm');
    attempt({ setup: packSetup(issuer, device, company), reply: response(issuer, device), password: 'Fifth-password-5' }, false, 'dùng lại bộ trả lời của quản trị cài đặt', 'install-admin');
    fails(['login-qa', 'HAK', 'Fifth-password-5'], 'lần dùng lại không có hiệu lực');
  }
  console.log('PASS: quên mật khẩu — đặt lại bằng giấy phép hợp lệ; sai chữ ký, sai yêu cầu, hết hạn, thiếu mã, dùng lại và mật khẩu ngắn đều bị từ chối.');
} finally {
  for (const file of [accountFile, auditFile]) rmSync(file, { force: true });
  for (const file of saved) copyFileSync(path.join(keep, path.basename(file)), file);
  rmSync(work, { recursive: true, force: true });
}
