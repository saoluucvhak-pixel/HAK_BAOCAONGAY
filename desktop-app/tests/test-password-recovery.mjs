// Khôi phục mật khẩu quản trị Recovery V1.0 (yêu cầu HAKR1, phản hồi HAKRA1, RESET_ADMIN_PASSWORD) trên runner Windows của CI — chỉ bản QA.
// Bên KIỂM TRA là helper C# thật (HAK-License.exe bản QA): chữ ký HAK, yêu cầu đang chờ (DPAPI), đúng thiết bị/bản cài/MST/cơ sở dữ liệu/tài khoản/SID,
// phạm vi COMPANY_ADMIN, hạn yêu cầu 24 giờ/phản hồi 15 phút/quyền đặt lại 5 phút, dùng một lần, journal 6 pha chịu mất điện. Bên CẤP là prototype Node (cùng giao thức) ký bằng khóa thử của CI.
// Chạy trong CI sau bước đóng bộ cài: node desktop-app/tests/test-password-recovery.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash, createPrivateKey, generateKeyPairSync, sign as edSign } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DOMAIN, canonicalize, issueGrant } from '../../docs/recovery-protocol-draft/hakr1-prototype.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const qaDir = process.env.HAK_QA_LICENSE_DIR;
if (process.env.GITHUB_ACTIONS !== 'true' || process.platform !== 'win32' || !qaDir)
  throw new Error('Chỉ dùng để thử trên runner Windows của CI.');
const helper = path.join(root, 'build', 'license-bin', 'HAK-License.exe');
const issuer = createPrivateKey(readFileSync(path.join(qaDir, 'issuer-qa.pem')));
const wrongIssuer = generateKeyPairSync('ed25519').privateKey;
const dataDir = path.join(process.env.LOCALAPPDATA, 'HAK', 'BaoCaoNgay');
const stateFiles = ['account.hakaccount', 'auth-audit.log', 'recovery-pending.hak', 'recovery-journal.hak', 'install-id.hak'];
const work = mkdtempSync(path.join(tmpdir(), 'hak-recovery-'));
const keep = path.join(work, 'keep');
mkdirSync(dataDir, { recursive: true });
mkdirSync(keep);

// Giữ nguyên trạng thái của các bước kiểm tra khác trong cùng job.
const saved = stateFiles.filter((name) => existsSync(path.join(dataDir, name)));
for (const name of saved) copyFileSync(path.join(dataDir, name), path.join(keep, name));
for (const name of stateFiles) rmSync(path.join(dataDir, name), { force: true });

const PRODUCT = 'com.hakgroup.baocaongay';
const MST = '0401000001';
const DATABASE = '11111111-2222-4333-8444-555555555555';
const COMPANY = 'co-11111111-2222-4333-8444-666666666666';
const baseEnv = { ...process.env, HAK_DATABASE_ID: DATABASE, HAK_COMPANY_ID: COMPANY, HAK_QA_COMPANY_MST: MST };
baseEnv.HAK_QA_RECOVERY_USER = 'HAK';   // tài khoản quản trị đích (cần khi có nhiều quản trị viên; bản QA)
delete baseEnv.HAK_QA_CRASH_AT; delete baseEnv.HAK_QA_APPLY_DELAY_S;
const run = (args, extraEnv = {}) => spawnSync(helper, args, { encoding: 'utf8', timeout: 60_000, env: { ...baseEnv, ...extraEnv } });
const ok = (args, label, extraEnv) => {
  const result = run(args, extraEnv);
  assert.equal(result.status, 0, label + ': ' + result.stderr + result.stdout);
  return result;
};
const fails = (args, label, extraEnv) => assert.notEqual(run(args, extraEnv).status, 0, label);
const auditPath = path.join(dataDir, 'auth-audit.log');
const auditText = () => (existsSync(auditPath) ? readFileSync(auditPath, 'utf8') : '');
const now = () => Math.floor(Date.now() / 1000);
let counter = 0;
let current = 'Old-password-1';   // mật khẩu hiện hành của tài khoản quản trị thử
const KIND = 'COMPANY_ADMIN';
const ledger = new Map();
const VERIFIED = { verified: true, reason: 'CI: đã xác minh người yêu cầu (kiểm thử)', channel: 'ci' };

function prepare(backdate) {
  const file = path.join(work, 'request-' + (++counter) + '.txt');
  ok(['prepare-reset-qa', file, KIND, ...(backdate ? [String(backdate)] : [])], 'tạo yêu cầu');
  return readFileSync(file, 'utf8');
}
const canonicalOf = (wire) => Buffer.from(wire.slice(6), 'base64url').toString('utf8');
const fingerprintOf = (wire) => createHash('sha256').update(canonicalOf(wire)).digest('hex').slice(0, 12);
const grantFor = (wire, options = {}) => issueGrant({ privateKey: options.key ?? issuer, now: options.now ?? now(), ledger: new Map(), approvedProducts: [PRODUCT], requester: VERIFIED }, wire);
function accept(grant, password, kind = KIND, extraEnv) {
  const file = path.join(work, 'grant-' + (++counter) + '.txt');
  writeFileSync(file, grant);
  return run(['accept-reset-qa', file, password, kind], extraEnv);
}
const LIVE = /(RECOVERY_RESET_AUTHORIZED|RECOVERY_RESET_COMMITTED) /;
const rejects = (grant, label, extraEnv, kind = KIND) => {
  const before = auditText().split(/\r?\n/).filter((line) => LIVE.test(line)).length;
  const attempted = 'Thu-bi-tu-choi-9';   // luôn khác mật khẩu hiện hành
  const result = accept(grant, attempted, kind, extraEnv);
  assert.notEqual(result.status, 0, label + ': phải bị từ chối');
  ok(['login-qa', 'HAK', current], label + ': mật khẩu hiện tại giữ nguyên');
  fails(['login-qa', 'HAK', attempted], label + ': mật khẩu thử không có hiệu lực');
  assert.equal(auditText().split(/\r?\n/).filter((line) => LIVE.test(line)).length, before, label + ': không được ghi nhận đặt lại');
};
const lines = (event) => auditText().trim().split(/\r?\n/).filter((line) => new RegExp(' ' + event + ' ').test(line));

try {
  // Vector kiểm chéo với prototype Node: mã hóa chuẩn tắc, chữ ký trong miền hak-recovery-response-v1, mã khóa.
  ok(['hakr1-vector-qa', fileURLToPath(new URL('../../docs/recovery-protocol-draft/vectors.json', import.meta.url))], 'vector chéo Node↔C#');

  ok(['enable-account-qa', 'HAK', current], 'tạo tài khoản');
  ok(['login-qa', 'hak', current], 'đăng nhập bằng mật khẩu cũ');

  // ---- INSTALL_ADMIN không được hỗ trợ (Install Admin dùng Windows Authentication, Recovery Master §05/D13) ----
  fails(['prepare-reset-qa', path.join(work, 'r-install.txt'), 'INSTALL_ADMIN'], 'không tạo được yêu cầu INSTALL_ADMIN');
  assert.equal(lines('RECOVERY_RESET_AUTHORIZED').length, 0);

  // ---- Từ chối: mật khẩu cũ giữ nguyên, mật khẩu mới không dùng được, không có dòng đặt lại ----
  {
    const wire = prepare();
    const good = grantFor(wire);
    const [head, body, signature] = good.split('.');
    const swapped = (body[0] === 'A' ? 'B' : 'A') + body.slice(1);
    rejects(grantFor(wire, { key: wrongIssuer }), 'khóa lạ ký');
    rejects([head, swapped, signature].join('.'), 'payload bị sửa');
    rejects('', 'phản hồi bỏ trống');
    rejects('HAKA4.' + signature, 'mã HAKA4 kích hoạt dùng làm phản hồi khôi phục');
    rejects(good.replace('HAKRA1.', 'HAKR1.'), 'tiền tố yêu cầu dùng làm phản hồi');
    rejects(good, 'phạm vi INSTALL_ADMIN kỳ vọng', undefined, 'INSTALL_ADMIN');
    rejects(good, 'sai MST', { HAK_QA_COMPANY_MST: '0401000002' });
    rejects(good, 'sai cơ sở dữ liệu', { HAK_DATABASE_ID: '99999999-2222-4333-8444-555555555555' });
    rejects(good, 'sai công ty', { HAK_COMPANY_ID: 'co-khac' });
    rmSync(path.join(dataDir, 'install-id.hak'), { force: true });   // bản cài khác: mã bản cài mới
    rejects(good, 'sai bản cài');
  }
  {
    // Yêu cầu mới vô hiệu hóa yêu cầu cũ của cùng tài khoản + phạm vi.
    const first = prepare();
    const staleGrant = grantFor(first);
    prepare();
    rejects(staleGrant, 'yêu cầu đã bị thay bằng yêu cầu mới');
  }
  {
    // RC-11 / RC-12 / LC-20 / TC-33: phản hồi được KÝ ĐÚNG bởi issuer thử nhưng một trường không khớp yêu cầu đang chờ/môi trường: helper C# phải từ chối vì TRƯỜNG sai
    // (không phải vì chữ ký). Mỗi ca dùng một yêu cầu riêng để không dồn vào giới hạn 5 lần sai của một yêu cầu.
    const admin2 = 'Admin2-pass-1x';
    ok(['add-user-qa', 'admin2', admin2, 'admin'], 'TC-33: tạo tài khoản quản trị thứ hai');
    const identity2 = JSON.parse(ok(['login'], 'TC-33: danh tính quản trị thứ hai', { HAK_QA_LOGIN_USER: 'admin2', HAK_QA_LOGIN_PASSWORD: admin2 }).stdout.trim().split(/\r?\n/).pop());
    assert.match(String(identity2.userId), /^[0-9a-f]{32}$/);
    const ambiguous = run(['prepare-reset-qa', path.join(work, 'r-ambiguous.txt'), KIND], { HAK_QA_RECOVERY_USER: '' });
    assert.notEqual(ambiguous.status, 0, 'TC-33: có hai quản trị viên mà không chỉ rõ tài khoản đích thì không tạo yêu cầu');
    assert.match(ambiguous.stderr + ambiguous.stdout, /nhiều quản trị viên/i, 'TC-33: thông báo yêu cầu chỉ rõ tài khoản đích');
    const mid = (value) => value.slice(0, 5) + (value[5] === 'a' ? 'b' : 'a') + value.slice(6);   // đổi một ký tự giữa chuỗi: giữ nguyên định dạng
    const forge = (wire, mutate) => {
      const body = JSON.parse(Buffer.from(grantFor(wire).split('.')[1], 'base64url').toString('utf8'));
      mutate(body);
      const text = canonicalize(body);
      const signature = edSign(null, Buffer.from(DOMAIN + text, 'utf8'), issuer);
      return 'HAKRA1.' + Buffer.from(text, 'utf8').toString('base64url') + '.' + signature.toString('base64url');
    };
    const mismatches = [
      ['RC-11 sai Product ID', (b) => { b.product = 'com.hakgroup.khac'; }],
      ['RC-12 sai Machine binding', (b) => { b.machine = mid(b.machine); }],
      ['sai installationId', (b) => { b.installationId = mid(b.installationId); }],
      ['LC-20 sai purpose', (b) => { b.purpose = 'EXPORT_VAULT'; }],
      ['LC-20 sai scope.kind', (b) => { b.scope = { kind: 'INSTALL_ADMIN', accountId: b.scope.accountId }; }],
      ['LC-20 sai scope.mst', (b) => { b.scope.mst = '0401000002'; }],
      ['LC-20 sai scope.databaseId', (b) => { b.scope.databaseId = '99999999-2222-4333-8444-555555555555'; }],
      ['LC-20 sai scope.companyId', (b) => { b.scope.companyId = 'co-99999999-2222-4333-8444-666666666666'; }],
      ['TC-33/LC-20 sai scope.accountId (phản hồi của tài khoản quản trị khác)', (b) => { b.scope.accountId = identity2.userId; }],
      ['LC-20 sai requestId', (b) => { b.requestId = mid(b.requestId); }],
      ['LC-20 sai requestHash', (b) => { b.requestHash = mid(b.requestHash); }],
      ['sai loại phản hồi', (b) => { b.type = 'license-response'; }]
    ];
    for (const [label, mutate] of mismatches) {
      const wire = prepare();
      const before = lines('RECOVERY_REJECTED').length;
      rejects(forge(wire, mutate), label);
      const rejectedNow = lines('RECOVERY_REJECTED').slice(before);
      assert(rejectedNow.length >= 1, label + ': phải có dòng RECOVERY_REJECTED');
      assert(!rejectedNow.some((line) => /SIGNATURE/i.test(line)), label + ': chữ ký hợp lệ, phải bị từ chối vì trường sai, không phải vì chữ ký: ' + rejectedNow.join(' | '));
      console.log('  từ chối đúng lý do trường [' + label + ']: ' + (rejectedNow[rejectedNow.length - 1].match(/code=([A-Z_]+)/) || [])[1]);
    }
    // TC-33: đặt lại đúng tài khoản A thành công và KHÔNG chạm tài khoản quản trị B.
    const grantA = grantFor(prepare());
    ok(['accept-reset-qa', (() => { const f = path.join(work, 'g-two-admins.txt'); writeFileSync(f, grantA); return f; })(), 'Hai-admin-pw6', KIND], 'TC-33: đặt lại tài khoản A');
    ok(['login-qa', 'HAK', 'Hai-admin-pw6'], 'TC-33: A có mật khẩu mới');
    ok(['login-qa', 'admin2', admin2], 'TC-33: tài khoản quản trị B giữ nguyên mật khẩu');
    fails(['login-qa', 'admin2', 'Hai-admin-pw6'], 'TC-33: mật khẩu mới của A không dùng được cho B');
    current = 'Hai-admin-pw6';
  }
  {
    // Q7: sai quá 5 lần cho một yêu cầu thì yêu cầu bị khóa — kể cả phản hồi ĐÚNG sau đó cũng bị từ chối; yêu cầu mới thì dùng được.
    const wire = prepare();
    const good = grantFor(wire);
    for (let i = 1; i <= 5; i++) rejects(grantFor(wire, { key: wrongIssuer }), 'lần xác minh sai thứ ' + i);
    rejects(good, 'yêu cầu đã bị khóa sau 5 lần sai (phản hồi đúng cũng bị từ chối)');
    assert(lines('RECOVERY_REQUEST_LOCKED').length >= 1, 'ghi nhận khóa yêu cầu');
    assert(lines('RECOVERY_REJECTED').some((line) => /code=RECOVERY_TOO_MANY_ATTEMPTS/.test(line)), 'mã lỗi RECOVERY_TOO_MANY_ATTEMPTS');
    const next = prepare();
    const accepted = accept(grantFor(next), 'Sau-khoa-pw8');
    assert.equal(accepted.status, 0, 'yêu cầu mới sau khi bị khóa phải dùng được: ' + accepted.stderr);
    ok(['login-qa', 'HAK', 'Sau-khoa-pw8'], 'mật khẩu mới có hiệu lực sau khi tạo yêu cầu mới');
    current = 'Sau-khoa-pw8';
  }
  {
    // Phản hồi hết hạn: yêu cầu tạo cách đây 2000 giây, issuer ký ngay sau đó (còn trong 24 giờ) → phản hồi 15 phút đã hết từ lâu.
    const wire = prepare(2000);
    rejects(grantFor(wire, { now: now() - 2000 + 10 }), 'phản hồi hết hạn');
    // Yêu cầu quá 24 giờ: issuer thật từ chối, và ứng dụng cũng từ chối phản hồi cho yêu cầu quá hạn.
    const old = prepare(86400 + 600);
    assert.throws(() => grantFor(old, { now: now() }), /REQUEST_EXPIRED|đã quá 24 giờ/);
  }
  {
    const authorizedBefore = lines('RECOVERY_RESET_AUTHORIZED').length;   // các giao dịch thành công trước đó
    const wire = prepare();
    const grant = grantFor(wire);
    const result = accept(grant, 'short');
    assert.notEqual(result.status, 0, 'mật khẩu mới quá ngắn');
    ok(['login-qa', 'HAK', current], 'mật khẩu quá ngắn: mật khẩu cũ giữ nguyên');
    assert.equal(lines('RECOVERY_RESET_AUTHORIZED').length, authorizedBefore, 'mật khẩu quá ngắn: không ghi nhận đặt lại');
    // Quyền đặt lại chỉ 5 phút: người dùng chậm hơn 5 phút + 60 giây thì bị từ chối, credential cũ giữ nguyên, yêu cầu CHƯA bị tiêu thụ.
    assert.notEqual(accept(grant, 'Cham-password-3', KIND, { HAK_QA_APPLY_DELAY_S: '361' }).status, 0, 'quá 5 phút phải hết quyền đặt lại');
    ok(['login-qa', 'HAK', current], 'hết quyền đặt lại: mật khẩu cũ giữ nguyên');
    assert.equal(lines('RECOVERY_RESET_AUTHORIZED').length, authorizedBefore);
    // Trong hạn quyền (dưới 5 phút + dung sai) thì đặt lại được, dùng đúng phản hồi vừa bị từ chối.
    ok(['accept-reset-qa', (() => { const f = path.join(work, 'g-late.txt'); writeFileSync(f, grant); return f; })(), 'Muon-password-3', KIND], 'quyền còn hạn: đặt lại được', { HAK_QA_APPLY_DELAY_S: '359' });
    ok(['login-qa', 'HAK', 'Muon-password-3'], 'mật khẩu mới có hiệu lực');
    fails(['login-qa', 'HAK', current], 'mật khẩu cũ hết hiệu lực');
    current = 'Muon-password-3';
  }

  // ---- Đường hợp lệ ----
  const companyWire = prepare();
  const companyGrant = grantFor(companyWire);
  ok(['accept-reset-qa', (() => { const f = path.join(work, 'g-company.txt'); writeFileSync(f, companyGrant); return f; })(), 'New-password-2', KIND], 'đặt lại COMPANY_ADMIN');
  ok(['login-qa', 'hak', 'New-password-2'], 'đăng nhập bằng mật khẩu mới (tên tài khoản giữ nguyên)');
  fails(['login-qa', 'HAK', current], 'mật khẩu cũ không còn dùng được');
  current = 'New-password-2';
  {
    const all = auditText().trim().split(/\r?\n/);
    for (const line of all) assert.match(line, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ (RECOVERY_[A-Z_]+|AUTH_RESET_BY_LICENSE|AUTH_MODE_CHANGED|USER_ADDED) /, 'sự kiện nhật ký lạ: ' + line);
    const authorized = lines('RECOVERY_RESET_AUTHORIZED').filter((line) => line.endsWith('request=' + fingerprintOf(companyWire)));
    assert.equal(authorized.length, 1, 'đúng một dòng cho phép đặt lại của yêu cầu này: ' + auditText());
    assert.equal(lines('RECOVERY_RESET_COMMITTED').filter((line) => line.endsWith('request=' + fingerprintOf(companyWire))).length, 1);
    assert(lines('RECOVERY_REQUEST_CREATED').length >= 1 && lines('RECOVERY_RESPONSE_VERIFIED').length >= 1 && lines('RECOVERY_REJECTED').length >= 1, 'đủ sự kiện yêu cầu/xác minh/từ chối');
    for (const secret of ['Old-password-1', 'New-password-2', companyGrant]) assert(!auditText().includes(secret), 'nhật ký không chứa bí mật');
  }
  const countsBefore = lines('RECOVERY_RESET_AUTHORIZED').length;
  rejects(companyGrant, 'dùng lại phản hồi đã tiêu thụ');
  assert.equal(lines('RECOVERY_RESET_AUTHORIZED').length, countsBefore, 'lần dùng lại không thêm dòng đặt lại');

  // ---- Mất điện ở từng pha của giao dịch: nhất quán sau khi khởi động lại ----
  for (const [point, outcome] of [['after-prepared', 'rolled_back'], ['after-verified', 'rolled_back'], ['after-staged', 'rolled_back'],
    ['after-committing', 'rolled_forward'], ['after-account', 'rolled_forward'], ['after-committed', 'rolled_forward']]) {
    const fresh = 'Crash-' + point + '-pw5';   // mỗi điểm mất điện một mật khẩu riêng, khác mật khẩu hiện hành
    const wire = prepare();
    const grant = grantFor(wire);
    const file = path.join(work, 'g-crash-' + point + '.txt');
    writeFileSync(file, grant);
    const crashed = run(['accept-reset-qa', file, fresh, KIND], { HAK_QA_CRASH_AT: point });
    assert.equal(crashed.status, 99, point + ': tiến trình phải dừng đột ngột (mã 99): ' + crashed.stderr);
    fails(['accept-reset-qa', file, 'Khac-password-6', KIND], point + ': không bắt đầu giao dịch mới khi còn journal dở');
    const recovered = ok(['recover-reset-qa'], point + ': khôi phục journal');
    assert.equal(recovered.stdout.trim(), outcome, point);
    assert.equal(run(['recover-reset-qa']).stdout.trim(), 'none', point + ': recover lặp lại không đổi gì');
    if (outcome === 'rolled_back') {
      ok(['login-qa', 'HAK', current], point + ': chưa đổi gì, mật khẩu cũ còn dùng được');
      assert(lines('RECOVERY_ROLLBACK').length >= 1, point + ': ghi nhận hủy giao dịch');
      // Yêu cầu vẫn chờ: dùng lại chính phản hồi đó (còn trong hạn) thì thành công.
      ok(['accept-reset-qa', file, fresh, KIND], point + ': dùng lại phản hồi sau khi hủy');
      ok(['login-qa', 'HAK', fresh], point + ': mật khẩu mới có hiệu lực');
    } else {
      ok(['login-qa', 'HAK', fresh], point + ': mật khẩu mới có hiệu lực sau khi hoàn tất');
      fails(['login-qa', 'HAK', current], point + ': mật khẩu cũ hết hiệu lực');
      const again = run(['accept-reset-qa', file, 'Lai-password-7', KIND]);   // phản hồi đã tiêu thụ: không dùng lại được
      assert.notEqual(again.status, 0, point + ': phản hồi đã tiêu thụ không dùng lại được');
      ok(['login-qa', 'HAK', fresh], point + ': mật khẩu không đổi sau khi thử dùng lại');
    }
    current = fresh;
    const committed = lines('RECOVERY_RESET_COMMITTED').filter((line) => line.endsWith('request=' + fingerprintOf(wire)));
    assert.equal(committed.length, 1, point + ': đúng một dòng hoàn tất cho yêu cầu này');
  }
  // ---- RC-37/38/39: lỗi ghi journal, hết dung lượng, journal hỏng → fail closed, credential giữ nguyên, không xóa journal ----
  {
    const journalPath = path.join(dataDir, 'recovery-journal.hak');
    const wire = prepare();
    const file = path.join(work, 'g-journal.txt');
    writeFileSync(file, grantFor(wire));
    // Journal hỏng (không giải mã được): từ chối bắt đầu giao dịch, giữ nguyên bằng chứng, mật khẩu không đổi.
    writeFileSync(journalPath, 'journal-hong-khong-giai-ma-duoc');
    assert.notEqual(run(['accept-reset-qa', file, 'Journal-pass-1', KIND]).status, 0, 'RC-39: journal hỏng phải chặn khôi phục');
    assert.notEqual(run(['recover-reset-qa']).status, 0, 'RC-39: phục hồi không được coi journal hỏng là "không có"');
    assert.equal(readFileSync(journalPath, 'utf8'), 'journal-hong-khong-giai-ma-duoc', 'không xóa/sửa journal hỏng');
    ok(['login-qa', 'HAK', current], 'RC-39: mật khẩu cũ giữ nguyên');
    rmSync(journalPath, { force: true });
    // Không ghi được journal (đường dẫn bị chiếm bởi thư mục — mô phỏng lỗi ghi/đầy ổ): từ chối, không đổi credential, không ghi RESET_AUTHORIZED.
    mkdirSync(journalPath);
    const before = lines('RECOVERY_RESET_AUTHORIZED').length;
    assert.notEqual(run(['accept-reset-qa', file, 'Journal-pass-2', KIND]).status, 0, 'RC-37/38: không ghi được journal phải từ chối');
    rmSync(journalPath, { recursive: true, force: true });
    ok(['login-qa', 'HAK', current], 'RC-37/38: mật khẩu cũ giữ nguyên');
    assert.equal(lines('RECOVERY_RESET_AUTHORIZED').length, before, 'RC-37/38: không ghi nhận đặt lại');
    // Hết lỗi: cùng phản hồi (chưa tiêu thụ, còn hạn) khôi phục được.
    ok(['accept-reset-qa', file, 'Journal-pass-3', KIND], 'sau khi hết lỗi ghi, khôi phục thành công');
    ok(['login-qa', 'HAK', 'Journal-pass-3'], 'mật khẩu mới có hiệu lực');
    current = 'Journal-pass-3';
  }
  // ---- RC-45/48/50: lockout, giữ chế độ tài khoản và dữ liệu nghiệp vụ/giấy phép nguyên vẹn ----
  {
    const marker = path.join(dataDir, 'rc-marker-company.json');
    writeFileSync(marker, '{"TenCty":"Du lieu nghiep vu khong duoc doi"}');
    const digest = () => createHash('sha256').update(readFileSync(marker)).update(existsSync(path.join(dataDir, 'license.haklic')) ? readFileSync(path.join(dataDir, 'license.haklic')) : '').digest('hex');
    const dataBefore = digest();
    const modeBefore = ok(['account-mode'], 'chế độ trước reset').stdout.trim();
    ok(['add-user-qa', 'phu', 'Phu-pass-1-xx', 'entry'], 'tạo tài khoản khác');
    for (let n = 0; n < 5; n++) fails(['login-qa', 'phu', 'sai-' + n], 'tài khoản khác bị khóa tạm lần ' + (n + 1));
    fails(['login-qa', 'phu', 'Phu-pass-1-xx'], 'tài khoản khác đang bị khóa tạm');
    for (let n = 0; n < 5; n++) fails(['login-qa', 'HAK', 'sai-mat-khau-' + n], 'đăng nhập sai lần ' + (n + 1));
    fails(['login-qa', 'HAK', current], 'RC-45: tài khoản bị khóa tạm kể cả khi đúng mật khẩu');
    const wire = prepare();
    const file = path.join(work, 'g-lockout.txt');
    writeFileSync(file, grantFor(wire));
    ok(['accept-reset-qa', file, 'Lockout-pass-4', KIND], 'RC-45: đặt lại khi đang bị khóa tạm');
    ok(['login-qa', 'HAK', 'Lockout-pass-4'], 'RC-45: sau reset đăng nhập được (khóa tạm được xóa)');
    fails(['login-qa', 'phu', 'Phu-pass-1-xx'], 'Bảo toàn lockout của tài khoản KHÁC: reset tài khoản đích không mở khóa tài khoản khác');
    assert.equal(ok(['account-mode'], 'chế độ sau reset').stdout.trim(), modeBefore, 'RC-48: không đổi chế độ tài khoản');
    assert.equal(modeBefore, 'account');
    assert.equal(digest(), dataBefore, 'RC-50: dữ liệu công ty và giấy phép không đổi sau reset');
    current = 'Lockout-pass-4';
    rmSync(marker, { force: true });
  }
  // ---- Thu hồi phiên sau reset (V3.3 Nhóm A): phiên cũ của tài khoản đích bị thu hồi, phiên của tài khoản khác giữ nguyên ----
  {
    const identityOf = (user, password) => JSON.parse(ok(['login'], 'đăng nhập lấy danh tính ' + user, { HAK_QA_LOGIN_USER: user, HAK_QA_LOGIN_PASSWORD: password }).stdout.trim().split(/\r?\n/).pop());
    ok(['add-user-qa', 'khac', 'Khac-pass-1-xx', 'entry'], 'tạo tài khoản khác cho kiểm tra thu hồi phiên');
    const oldSession = identityOf('HAK', current);
    const otherSession = identityOf('khac', 'Khac-pass-1-xx');
    assert.match(oldSession.epoch, /^[0-9a-f]{16}$/, 'danh tính có dấu thế hệ');
    const sessionOk = (who) => run(['session-check', who.userId, who.epoch]).status === 0;
    assert.ok(sessionOk(oldSession) && sessionOk(otherSession), 'trước reset: cả hai phiên còn hiệu lực');
    const file = path.join(work, 'g-session.txt');
    writeFileSync(file, grantFor(prepare()));
    ok(['accept-reset-qa', file, 'Session-pass-5', KIND], 'đặt lại mật khẩu quản trị');
    assert.equal(run(['session-check', oldSession.userId, oldSession.epoch]).status, 1, 'phiên cũ của tài khoản đích bị thu hồi sau reset');
    assert.ok(sessionOk(otherSession), 'phiên của tài khoản khác không bị ảnh hưởng');
    fails(['login-qa', 'HAK', current], 'đăng nhập bằng mật khẩu cũ sau reset');
    const fresh = identityOf('HAK', 'Session-pass-5');
    assert.notEqual(fresh.epoch, oldSession.epoch, 'phiên mới có thế hệ mới');
    assert.ok(sessionOk(fresh), 'phiên mới còn hiệu lực');
    assert.equal(run(['session-check', oldSession.userId, 'zz']).status, 1, 'dấu thế hệ sai định dạng bị từ chối');
    assert.equal(run(['session-check', '0'.repeat(32), oldSession.epoch]).status, 1, 'tài khoản không tồn tại: phiên không hợp lệ');
    current = 'Session-pass-5';
  }
  console.log('PASS: khôi phục Recovery V1.0 (HAKR1/HAKRA1, QA) — COMPANY_ADMIN, INSTALL_ADMIN bị từ chối, chữ ký/miền/phạm vi/MST/cơ sở dữ liệu/công ty/bản cài, hết hạn 24h/15p/5p, thay yêu cầu, dùng một lần, mất điện ở 6 pha, vector chéo Node↔C#.');
} finally {
  for (const name of stateFiles) rmSync(path.join(dataDir, name), { force: true });
  for (const name of saved) copyFileSync(path.join(keep, name), path.join(dataDir, name));
  rmSync(work, { recursive: true, force: true });
}
