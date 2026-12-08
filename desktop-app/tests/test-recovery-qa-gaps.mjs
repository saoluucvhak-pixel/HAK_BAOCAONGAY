// Khôi phục mật khẩu quản trị (Recovery V1.0, HAKR1/HAKRA1, chỉ bản QA) — phần còn thiếu của Recovery QA trên runner Windows của CI:
//  RC-26 lùi đồng hồ (theo chính sách ClockGuard: từ chối, không đổi gì, tự hết khi đồng hồ đúng trở lại),
//  RC-27 mất/hỏng file mốc đồng hồ (không bỏ qua kiểm tra khôi phục: phản hồi sai/hết hạn vẫn bị từ chối; chính sách đã chọn: khởi tạo lại + audit),
//  RC-44 khôi phục khi giấy phép hết hạn (không gia hạn, không bypass; đường production từ chối).
// Bên KIỂM TRA là helper C# thật (HAK-License.exe bản QA) với ClockGuard thật (file mốc DPAPI thật, ghi/đọc bằng DPAPI của Windows).
// Chạy trong CI sau bước đóng bộ cài: node desktop-app/tests/test-recovery-qa-gaps.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash, createPrivateKey, generateKeyPairSync } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { issueGrant } from '../../docs/recovery-protocol-draft/hakr1-prototype.mjs';
import { packSetup, response } from './ed25519-fixtures.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const qaDir = process.env.HAK_QA_LICENSE_DIR;
if (process.env.GITHUB_ACTIONS !== 'true' || process.platform !== 'win32' || !qaDir)
  throw new Error('Chỉ dùng để thử trên runner Windows của CI.');
const helper = path.join(root, 'build', 'license-bin', 'HAK-License.exe');
const issuer = createPrivateKey(readFileSync(path.join(qaDir, 'issuer-qa.pem')));
const wrongIssuer = generateKeyPairSync('ed25519').privateKey;
const dataDir = path.join(process.env.LOCALAPPDATA, 'HAK', 'BaoCaoNgay');
const clockPath = path.join(dataDir, 'license', 'clock.json');
const clockAuditPath = path.join(dataDir, 'clock-audit.log');
const stateFiles = ['account.hakaccount', 'auth-audit.log', 'recovery-pending.hak', 'recovery-journal.hak', 'install-id.hak', 'license\\clock.json', 'clock-audit.log'];
const work = mkdtempSync(path.join(tmpdir(), 'hak-recovery-gaps-'));
const keep = path.join(work, 'keep');
mkdirSync(path.join(keep, 'license'), { recursive: true });
mkdirSync(path.join(dataDir, 'license'), { recursive: true });

const saved = stateFiles.filter((name) => existsSync(path.join(dataDir, name)));
for (const name of saved) copyFileSync(path.join(dataDir, name), path.join(keep, name));
for (const name of stateFiles) rmSync(path.join(dataDir, name), { force: true });

const PRODUCT = 'com.hakgroup.baocaongay';
const MST = '0401000001';
const DATABASE = '11111111-2222-4333-8444-555555555555';
const COMPANY = 'co-11111111-2222-4333-8444-666666666666';
const KIND = 'COMPANY_ADMIN';
const baseEnv = { ...process.env, HAK_DATABASE_ID: DATABASE, HAK_COMPANY_ID: COMPANY, HAK_QA_COMPANY_MST: MST };
delete baseEnv.HAK_QA_CRASH_AT; delete baseEnv.HAK_QA_APPLY_DELAY_S; delete baseEnv.HAK_WORKSPACE_DIR;
const run = (args, extraEnv = {}) => spawnSync(helper, args, { encoding: 'utf8', timeout: 60_000, env: { ...baseEnv, ...extraEnv } });
const ok = (args, label, extraEnv) => {
  const result = run(args, extraEnv);
  assert.equal(result.status, 0, label + ': ' + result.stderr + result.stdout);
  return result;
};
const fails = (args, label, extraEnv) => assert.notEqual(run(args, extraEnv).status, 0, label);
const now = () => Math.floor(Date.now() / 1000);
const auditPath = path.join(dataDir, 'auth-audit.log');
const readText = (file) => (existsSync(file) ? readFileSync(file, 'utf8') : '');
const lines = (text, event) => text.trim().split(/\r?\n/).filter((line) => new RegExp(' ' + event + ' ').test(line));
const authLines = (event) => lines(readText(auditPath), event);
const clockLines = (event) => lines(readText(clockAuditPath), event);

// Mốc đồng hồ thật của ClockGuard: DPAPI (CurrentUser), ngữ cảnh "com.hakgroup.baocaongay.clock-v1", JSON {"Version":1,"MaxSeen":<giây UTC>}.
const powershell = (script, env) => {
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  const result = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded], { encoding: 'utf8', timeout: 60_000, env: { ...process.env, ...env } });
  assert.equal(result.status, 0, 'PowerShell DPAPI: ' + result.stderr + result.stdout);
  return result.stdout.trim();
};
const DPAPI = "Add-Type -AssemblyName System.Security; $ctx = [Text.Encoding]::UTF8.GetBytes('com.hakgroup.baocaongay.clock-v1'); $scope = [Security.Cryptography.DataProtectionScope]::CurrentUser;";
const setClock = (maxSeen) => powershell(DPAPI + " $json = '{\"Version\":1,\"MaxSeen\":' + $env:HAK_CLK_VALUE + '}'; [IO.File]::WriteAllBytes($env:HAK_CLK_PATH, [Security.Cryptography.ProtectedData]::Protect([Text.Encoding]::UTF8.GetBytes($json), $ctx, $scope))",
  { HAK_CLK_PATH: clockPath, HAK_CLK_VALUE: String(maxSeen) });
const readClock = () => Number(JSON.parse(powershell(DPAPI + " [Text.Encoding]::UTF8.GetString([Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($env:HAK_CLK_PATH), $ctx, $scope))", { HAK_CLK_PATH: clockPath })).MaxSeen);

let counter = 0;
let current = 'Old-password-1';
const VERIFIED = { verified: true, reason: 'CI: đã xác minh người yêu cầu (kiểm thử)', channel: 'ci' };
function prepare(backdate, extraEnv) {
  const file = path.join(work, 'request-' + (++counter) + '.txt');
  ok(['prepare-reset-qa', file, KIND, ...(backdate ? [String(backdate)] : [])], 'tạo yêu cầu', extraEnv);
  return readFileSync(file, 'utf8');
}
const grantFor = (wire, options = {}) => issueGrant({ privateKey: options.key ?? issuer, now: options.now ?? now(), ledger: new Map(), approvedProducts: [PRODUCT], requester: VERIFIED }, wire);
const writeGrant = (grant) => { const file = path.join(work, 'grant-' + (++counter) + '.txt'); writeFileSync(file, grant); return file; };
const accept = (grant, password, extraEnv) => run(['accept-reset-qa', writeGrant(grant), password, KIND], extraEnv);
const LIVE = /(RECOVERY_RESET_AUTHORIZED|RECOVERY_RESET_COMMITTED) /;
const liveCount = () => readText(auditPath).split(/\r?\n/).filter((line) => LIVE.test(line)).length;
// Từ chối: mật khẩu hiện hành còn nguyên, mật khẩu thử không có hiệu lực, không có dòng đặt lại.
const rejects = (grant, label, extraEnv) => {
  const before = liveCount();
  const attempted = 'Thu-bi-tu-choi-9';
  const result = accept(grant, attempted, extraEnv);
  assert.notEqual(result.status, 0, label + ': phải bị từ chối');
  ok(['login-qa', 'HAK', current], label + ': mật khẩu hiện tại giữ nguyên');
  fails(['login-qa', 'HAK', attempted], label + ': mật khẩu thử không có hiệu lực');
  assert.equal(liveCount(), before, label + ': không được ghi nhận đặt lại');
  return result;
};

try {
  ok(['enable-account-qa', 'HAK', current], 'tạo tài khoản');

  // ================= RC-26: lùi đồng hồ =================
  {
    const DAY = 86400;
    // (a) Đồng hồ máy lùi 2 ngày so với mốc đã xác minh: không tạo được yêu cầu mới, không đổi gì.
    setClock(now() + 2 * DAY);
    const mark = readClock();
    const requestFile = path.join(work, 'rc26-request.txt');
    const createdBefore = authLines('RECOVERY_REQUEST_CREATED').length;
    const refused = run(['prepare-reset-qa', requestFile, KIND]);
    assert.notEqual(refused.status, 0, 'RC-26: lùi đồng hồ phải chặn tạo yêu cầu');
    assert.match(refused.stderr, /Đồng hồ máy không đúng/, 'RC-26: thông báo lỗi đồng hồ: ' + refused.stderr);
    assert(!existsSync(requestFile), 'RC-26: không ghi mã yêu cầu ra tệp');
    assert(!existsSync(path.join(dataDir, 'recovery-pending.hak')), 'RC-26: không tạo yêu cầu đang chờ');
    assert.equal(authLines('RECOVERY_REQUEST_CREATED').length, createdBefore, 'RC-26: không ghi nhận tạo yêu cầu');
    assert.equal(readClock(), mark, 'RC-26: mốc đồng hồ không bị hạ');
    ok(['login-qa', 'HAK', current], 'RC-26: mật khẩu cũ giữ nguyên');

    // (b) Yêu cầu và phản hồi hợp lệ có sẵn, rồi đồng hồ lùi: xác minh/đặt lại bị chặn trước khi chạm vào bất kỳ thứ gì.
    rmSync(clockPath, { force: true });
    const wire = prepare();
    const grant = grantFor(wire);
    const verifiedBefore = authLines('RECOVERY_RESPONSE_VERIFIED').length;
    const rejectedBefore = authLines('RECOVERY_REJECTED').length;
    for (const [label, ahead] of [['lùi 2 ngày', 2 * DAY], ['lùi quá dung sai 10 phút (khoảng 11 phút)', 660]]) {
      setClock(now() + ahead);
      const before = readClock();
      const result = rejects(grant, 'RC-26 ' + label);
      assert.match(result.stderr, /Đồng hồ máy không đúng/, 'RC-26 ' + label + ': lỗi đồng hồ');
      assert.equal(readClock(), before, 'RC-26 ' + label + ': mốc không bị hạ');
      assert.equal(authLines('RECOVERY_RESPONSE_VERIFIED').length, verifiedBefore, 'RC-26 ' + label + ': chưa tới bước xác minh phản hồi');
      assert.equal(authLines('RECOVERY_REJECTED').length, rejectedBefore, 'RC-26 ' + label + ': lỗi đồng hồ không tính là lần xác minh sai');
    }
    assert.equal(run(['recover-reset-qa']).stdout.trim(), 'none', 'RC-26: không có journal dở sau khi bị chặn');

    // (c) Chính sách: chỉnh lại trong dung sai thì tự hết (không cần thao tác tay); cùng phản hồi dùng được vì yêu cầu chưa bị tiêu thụ và không bị tính lần sai.
    const within = now() + 300;
    setClock(within);
    const accepted = accept(grant, 'Dong-ho-dung-pw2');
    assert.equal(accepted.status, 0, 'RC-26: đồng hồ trong dung sai thì đặt lại được: ' + accepted.stderr + accepted.stdout);
    ok(['login-qa', 'HAK', 'Dong-ho-dung-pw2'], 'RC-26: mật khẩu mới có hiệu lực');
    fails(['login-qa', 'HAK', current], 'RC-26: mật khẩu cũ hết hiệu lực');
    current = 'Dong-ho-dung-pw2';
    assert(readClock() >= within, 'RC-26: mốc không bao giờ bị hạ');
  }

  // ================= RC-27: mất / hỏng file mốc đồng hồ =================
  {
    // (a) Mất file: luồng khôi phục khởi tạo lại mốc từ giờ hiện tại và ghi audit CLOCK_INITIALIZED (chính sách chủ dự án 2026-12-01, TC-71).
    rmSync(clockPath, { force: true });
    const initializedBefore = clockLines('CLOCK_INITIALIZED').length;
    const wire = prepare();
    assert(existsSync(clockPath), 'RC-27: file mốc được tạo lại');
    assert.equal(clockLines('CLOCK_INITIALIZED').length, initializedBefore + 1, 'RC-27: audit CLOCK_INITIALIZED');
    const mark = readClock();
    assert(Math.abs(mark - now()) < 300, 'RC-27: mốc khởi tạo từ giờ hiện tại, không phải giá trị tùy ý: ' + mark);

    // (b) KHÔNG bypass: khi file mốc mất, mọi kiểm tra khôi phục khác vẫn chạy đủ — phản hồi sai/hết hạn/yêu cầu hết hạn vẫn bị từ chối.
    rmSync(clockPath, { force: true });
    rejects(grantFor(wire, { key: wrongIssuer }), 'RC-27 mất file mốc + khóa lạ ký');
    rmSync(clockPath, { force: true });
    const stale = prepare(2000);
    rmSync(clockPath, { force: true });
    rejects(grantFor(stale, { now: now() - 2000 + 10 }), 'RC-27 mất file mốc + phản hồi hết hạn');
    rmSync(clockPath, { force: true });
    rejects(grantFor(wire), 'RC-27 mất file mốc + yêu cầu đã bị thay bằng yêu cầu mới', undefined);   // `stale` là yêu cầu mới hơn nên `wire` đã SUPERSEDED
    assert(existsSync(clockPath), 'RC-27: sau mỗi lần chạy file mốc lại có');

    // (c) File mốc hỏng (không giải mã được): sửa lại + audit CLOCK_STATE_REPAIRED, vẫn không nới kiểm tra khác.
    const repairedBefore = clockLines('CLOCK_STATE_REPAIRED').length;
    writeFileSync(clockPath, 'rac-khong-giai-ma-duoc-bang-dpapi');
    const fresh = prepare();
    assert.equal(clockLines('CLOCK_STATE_REPAIRED').length, repairedBefore + 1, 'RC-27: audit CLOCK_STATE_REPAIRED');
    assert(Math.abs(readClock() - now()) < 300, 'RC-27: mốc được khởi tạo lại từ giờ hiện tại sau khi hỏng');
    writeFileSync(clockPath, 'rac-lan-hai');
    rejects(grantFor(fresh, { key: wrongIssuer }), 'RC-27 file mốc hỏng + khóa lạ ký');

    // (d) Phản hồi hợp lệ vẫn dùng được khi file mốc mất (đúng chính sách đã chọn; không phải fail-closed).
    rmSync(clockPath, { force: true });
    const accepted = accept(grantFor(fresh), 'Mat-mocpw-3');
    assert.equal(accepted.status, 0, 'RC-27: phản hồi hợp lệ khi mất file mốc: ' + accepted.stderr + accepted.stdout);
    ok(['login-qa', 'HAK', 'Mat-mocpw-3'], 'RC-27: mật khẩu mới có hiệu lực');
    fails(['login-qa', 'HAK', current], 'RC-27: mật khẩu cũ hết hiệu lực');
    current = 'Mat-mocpw-3';
  }

  // ================= RC-44: khôi phục khi giấy phép hết hạn =================
  {
    const ws = path.join(work, 'ws-expired');
    mkdirSync(ws, { recursive: true });
    const wsEnv = { HAK_WORKSPACE_DIR: ws };
    const noOverride = { ...wsEnv, HAK_QA_COMPANY_MST: '' };   // đường production: MST lấy từ GIẤY PHÉP đã xác minh
    ok(['enable-account-qa', 'HAK', 'Het-han-pw1'], 'RC-44: tạo tài khoản trong hồ sơ thử', wsEnv);
    const request = path.join(work, 'device-expired.json');
    ok(['prepare-install-qa', request], 'RC-44: yêu cầu cài giấy phép', wsEnv);
    const { device } = JSON.parse(readFileSync(request, 'utf8'));
    const company = { TenCty: 'Cong ty het han', MST, DiaChi: 'Dak Lak', PhieuCan: 'https://docs.google.com/spreadsheets/d/e/x-PC/pub?output=csv', DNTT: 'https://docs.google.com/spreadsheets/d/e/x-DN/pub?output=csv' };
    const issuedAt = now();
    const setup = path.join(work, 'expired.haksetup');
    writeFileSync(setup, JSON.stringify(packSetup(issuer, device, company, { issuedAt, expiresAt: issuedAt + 60 })));
    const reply = path.join(work, 'expired-reply.txt');
    writeFileSync(reply, response(issuer, device));
    ok(['accept-install-qa', setup, reply], 'RC-44: cài giấy phép ngắn hạn', wsEnv);
    const licensePath = path.join(ws, 'license.haklic');
    assert(existsSync(licensePath));
    ok(['check'], 'RC-44: giấy phép còn hạn lúc đầu', wsEnv);

    const prepareIn = (envExtra, label) => {
      const file = path.join(work, 'req-ws-' + (++counter) + '.txt');
      const result = run(['prepare-reset-qa', file, KIND], envExtra);
      return { result, file, label };
    };
    // Khi còn hạn: đường production (MST từ giấy phép) tạo được yêu cầu.
    const live = prepareIn(noOverride, 'còn hạn');
    assert.equal(live.result.status, 0, 'RC-44: còn hạn thì tạo được yêu cầu: ' + live.result.stderr);
    const wire = readFileSync(live.file, 'utf8');
    const grant = grantFor(wire);

    // Chờ giấy phép hết hạn thật (đồng hồ thật, không giả lập).
    const deadline = Date.now() + 90_000;
    while (run(['expiry'], wsEnv).status === 0 && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 2000));
    assert.notEqual(run(['expiry'], wsEnv).status, 0, 'RC-44: giấy phép phải hết hạn');
    assert.notEqual(run(['check'], wsEnv).status, 0, 'RC-44: kiểm tra giấy phép báo hết hạn');
    const sha = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');
    const licenseBefore = sha(licensePath);
    const wsAuth = path.join(ws, 'auth-audit.log');
    const wsLive = () => readText(wsAuth).split(/\r?\n/).filter((line) => LIVE.test(line)).length;
    const wsLogin = (user, password) => run(['login-qa', user, password], wsEnv).status;

    // Đường production: giấy phép hết hạn thì từ chối cả tạo yêu cầu mới lẫn đặt lại bằng phản hồi đã ký, không đổi gì.
    const newRequest = prepareIn(noOverride, 'hết hạn');
    assert.notEqual(newRequest.result.status, 0, 'RC-44: hết hạn thì không tạo yêu cầu mới');
    assert.match(newRequest.result.stderr, /hết hạn/, 'RC-44: lý do là giấy phép hết hạn: ' + newRequest.result.stderr);
    assert(!existsSync(newRequest.file), 'RC-44: không ghi mã yêu cầu');
    const grantFile = writeGrant(grant);
    const refused = run(['accept-reset-qa', grantFile, 'Het-han-pw2', KIND], noOverride);
    assert.notEqual(refused.status, 0, 'RC-44: hết hạn thì không đặt lại được bằng phản hồi hợp lệ');
    assert.match(refused.stderr, /hết hạn/, 'RC-44: lý do là giấy phép hết hạn: ' + refused.stderr);
    assert.equal(wsLogin('HAK', 'Het-han-pw1'), 0, 'RC-44: mật khẩu cũ giữ nguyên');
    assert.notEqual(wsLogin('HAK', 'Het-han-pw2'), 0, 'RC-44: mật khẩu mới không có hiệu lực');
    assert.equal(wsLive(), 0, 'RC-44: không có dòng đặt lại');
    assert.equal(sha(licensePath), licenseBefore, 'RC-44: giấy phép không bị đổi');
    assert.notEqual(run(['check'], wsEnv).status, 0, 'RC-44: giấy phép vẫn hết hạn');

    // Đối chứng: CÙNG phản hồi (chưa bị tiêu thụ, không bị tính lần sai) dùng được ở đường QA (MST ghi đè, không đọc giấy phép) ⇒ lý do từ chối ở trên đúng là giấy phép hết hạn.
    // Dù vậy đặt lại mật khẩu KHÔNG gia hạn giấy phép và KHÔNG mở khóa việc dùng ứng dụng.
    ok(['accept-reset-qa', grantFile, 'Het-han-pw2', KIND], 'RC-44: đặt lại ở đường QA bằng đúng phản hồi đã bị từ chối khi hết hạn', wsEnv);
    assert.equal(wsLogin('HAK', 'Het-han-pw2'), 0, 'RC-44: mật khẩu mới dùng được (chỉ credential đổi)');
    assert.equal(sha(licensePath), licenseBefore, 'RC-44: sau reset giấy phép vẫn nguyên byte');
    assert.notEqual(run(['check'], wsEnv).status, 0, 'RC-44: sau reset giấy phép vẫn hết hạn (không gia hạn)');
    assert.notEqual(run(['expiry'], wsEnv).status, 0, 'RC-44: sau reset vẫn không có ngày hết hạn hợp lệ (không bypass)');
  }
  console.log('PASS: Recovery QA bổ sung (HAKR1/HAKRA1, QA) — RC-26 lùi đồng hồ (2 ngày và 11 phút bị chặn, không tính lần sai, tự hết trong dung sai), RC-27 mất/hỏng file mốc (khởi tạo lại + audit, kiểm tra khác vẫn đủ), RC-44 giấy phép hết hạn (production từ chối; reset không gia hạn/bypass).');
} finally {
  for (const name of stateFiles) rmSync(path.join(dataDir, name), { force: true });
  for (const name of saved) copyFileSync(path.join(keep, name), path.join(dataDir, name));
  rmSync(work, { recursive: true, force: true });
}
