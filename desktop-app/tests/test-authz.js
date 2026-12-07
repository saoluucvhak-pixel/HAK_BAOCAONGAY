// Phân quyền trusted layer + audit (V3.3 §08–§09): ma trận, mặc định từ chối, step-up, phiên, audit.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createAuthz, MATRIX, ROLES } = require('../authz');
const { createAudit } = require('../audit');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hak-authz-'));
let n = 0;
const newAudit = () => createAudit({ dir: path.join(tmp, 'audit' + ++n), productId: 'com.hakgroup.baocaongay' });
const run = async () => {
  // ---- Ma trận khớp bảng §08, đủ 4 vai trò cho mọi quyền ----
  for (const [permission, rule] of Object.entries(MATRIX)) for (const role of ROLES) assert.notEqual(rule[role], undefined, permission + '/' + role);
  assert.equal(MATRIX['data.write'].view, false);
  assert.equal(MATRIX['backup.run'].view, false);
  assert.equal(MATRIX['report.view'].view, true);
  assert.equal(MATRIX['config.paths'].entry, false);
  assert.equal(MATRIX['config.paths'].admin, 'STEP_UP');
  assert.equal(MATRIX['license.update'].admin, 'STEP_UP');
  assert.equal(MATRIX['company.add'].admin, 'INSTALL_AUTH', 'thêm công ty cần quyền bản cài, không chỉ admin hồ sơ');
  assert.equal(MATRIX['period.close'].entry, false);

  // ---- TC-09/61: mặc định từ chối ----
  {
    const audit = newAudit();
    const authz = createAuthz({ audit });
    assert.equal((await authz.authorize('khong-co', 'report.view')).code, 'AUTH_REQUIRED', 'chưa có phiên');
    const id = authz.openSession({ mode: 'account', role: 'view', actorId: 'u1', companyId: 'co-1' });
    assert.equal((await authz.authorize('sai-phien', 'report.view')).code, 'AUTH_REQUIRED', 'sai sessionId');
    assert.equal((await authz.authorize(id, 'quyen.la')).code, 'PERMISSION_DENIED', 'quyền lạ');
    assert.equal((await authz.authorize(id, 'data.write')).code, 'PERMISSION_DENIED', 'view không ghi');
    assert.equal((await authz.authorize(id, 'report.view')).ok, true);
    // Renderer không tự nâng vai trò: tham số thêm bị bỏ qua.
    assert.equal((await authz.authorize(id, 'data.write', { role: 'admin', stepUp: async () => true })).ok, false);
    assert.throws(() => authz.openSession({ mode: 'account', role: 'root' }), /Vai trò/);
    assert.equal(authz.can(id, 'data.write'), false);
    assert.equal(authz.can(id, 'report.view'), true);
    // Audit từ chối: chỉ có trường cho phép, không lộ gì khác.
    const { events, bad } = audit.read();
    assert.equal(bad, 0);
    const denied = events.filter((e) => e.action === 'PERMISSION_DENIED');
    assert.equal(denied.length, 5);
    assert.deepEqual(Object.keys(denied[2]).sort(), ['action', 'actorId', 'companyId', 'errorCode', 'eventId', 'mode', 'operationId', 'permission', 'productId', 'result', 'role', 'ts', 'version']);
    assert.equal(denied[2].role, 'view');
  }

  // ---- Step-up: ngắn hạn, theo từng quyền, thu hồi khi đổi phiên ----
  {
    let clock = 1000000, prompts = 0;
    const authz = createAuthz({ audit: newAudit(), now: () => clock, stepUpTtlMs: 60000 });
    const id = authz.openSession({ mode: 'account', role: 'admin', actorId: 'a', companyId: 'c' });
    assert.equal((await authz.authorize(id, 'license.update')).code, 'AUTH_REQUIRED', 'thiếu step-up');
    assert.equal((await authz.authorize(id, 'license.update', { stepUp: async () => false })).code, 'AUTH_REQUIRED');
    assert.equal((await authz.authorize(id, 'license.update', { stepUp: async () => { throw new Error('x'); } })).code, 'AUTH_REQUIRED', 'lỗi xác thực = từ chối');
    const up = async () => { prompts++; return true; };
    assert.equal((await authz.authorize(id, 'license.update', { stepUp: up })).ok, true);
    assert.equal((await authz.authorize(id, 'license.update', { stepUp: up })).ok, true);
    assert.equal(prompts, 1, 'trong hạn không hỏi lại');
    assert.equal((await authz.authorize(id, 'config.paths')).code, 'AUTH_REQUIRED', 'step-up giới hạn theo quyền');
    clock += 61000;
    assert.equal((await authz.authorize(id, 'license.update', { stepUp: up })).ok, true);
    assert.equal(prompts, 2, 'hết hạn thì hỏi lại');
    // Phiên mới/đổi công ty/khóa app: step-up không mang sang.
    const id2 = authz.openSession({ mode: 'account', role: 'admin', actorId: 'a', companyId: 'c2' });
    assert.equal((await authz.authorize(id2, 'license.update')).code, 'AUTH_REQUIRED');
    assert.equal((await authz.authorize(id, 'report.view')).code, 'AUTH_REQUIRED', 'phiên cũ bị thu hồi');
    // Entry không bao giờ có quyền admin dù step-up đúng.
    const e = authz.openSession({ mode: 'account', role: 'entry' });
    assert.equal((await authz.authorize(e, 'license.update', { stepUp: async () => true })).code, 'PERMISSION_DENIED');
    // Phiên bị thu hồi trong lúc đang chờ step-up → không cấp.
    const a = authz.openSession({ mode: 'account', role: 'admin' });
    const pending = authz.authorize(a, 'data.restore', { stepUp: async () => { authz.revoke('LOGOUT'); return true; } });
    assert.equal((await pending).ok, false);
  }

  // ---- DRAINING: chặn thao tác mới ----
  {
    const authz = createAuthz({ audit: newAudit() });
    const id = authz.openSession({ mode: 'account', role: 'admin' });
    authz.drain();
    const out = await authz.authorize(id, 'data.write');
    assert.equal(out.ok, false);
    assert.equal(authz.can(id, 'data.write'), false);
  }

  // ---- DRAINING + continuation: bước ghi của tác vụ đang chạy (bản sao lưu) được tiếp tục; việc mới, quyền nhạy cảm và vai trò không đủ quyền vẫn bị chặn ----
  {
    const authz = createAuthz({ audit: newAudit() });
    const id = authz.openSession({ mode: 'account', role: 'entry' });
    authz.drain();
    assert.equal((await authz.authorize(id, 'backup.run')).ok, false, 'không có continuation: bị chặn');
    assert.equal((await authz.authorize(id, 'backup.run', { continuation: true })).ok, true, 'continuation: bước ghi của bản sao lưu đang chạy được tiếp tục');
    assert.equal((await authz.authorize(id, 'data.restore', { continuation: true, stepUp: async () => true })).ok, false, 'quyền cần step-up không được tiếp tục khi đóng');
    const viewer = authz.openSession({ mode: 'account', role: 'view' });
    authz.drain();
    assert.equal((await authz.authorize(viewer, 'backup.run', { continuation: true })).ok, false, 'vai trò xem không có quyền sao lưu: vẫn bị chặn');
    const other = createAuthz({ audit: newAudit() });
    const revoked = other.openSession({ mode: 'account', role: 'admin' });
    other.revoke('LOGOUT');
    assert.equal((await other.authorize(revoked, 'backup.run', { continuation: true })).ok, false, 'phiên đã thu hồi: không tiếp tục');
  }

  // ---- Hết hạn/đồng hồ bất thường giữa phiên: chỉ còn gia hạn và chọn công ty khác ----
  {
    const audit = newAudit();
    let ok = true;
    const authz = createAuthz({ audit, installAuth: async () => ok });
    const id = authz.openSession({ mode: 'direct', role: 'single' });
    assert.equal((await authz.authorize(id, 'data.write')).ok, true);
    assert.equal(authz.restrict(['license.update', 'company.switch']), true);
    for (const permission of ['data.write', 'backup.run', 'data.restore', 'config.paths', 'report.view', 'report.export', 'account.manage', 'company.add']) {
      const out = await authz.authorize(id, permission);
      assert.equal(out.ok, false, permission + ' phải bị từ chối khi giấy phép không còn hợp lệ');
      assert.equal(out.code, 'LICENSE_EXPIRED');
    }
    assert.equal(authz.can(id, 'data.write'), false);
    assert.equal((await authz.authorize(id, 'company.switch')).ok, true, 'vẫn chọn được công ty khác');
    assert.equal((await authz.authorize(id, 'license.update')).via, 'INSTALL_AUTH', 'vẫn gia hạn được, nhưng vẫn phải xác thực bản cài');
    ok = false;
    assert.equal((await authz.authorize(id, 'license.update')).ok, true, 'trong hạn xác thực ngắn không hỏi lại');
    assert.equal(audit.read().events.filter((e) => e.errorCode === 'SESSION_RESTRICTED').length, 8);
    assert.equal(authz.current().state, 'restricted');
    // Phiên admin: gia hạn vẫn cần step-up, không nới quyền khác.
    const adm = authz.openSession({ mode: 'account', role: 'admin' });
    authz.restrict(['license.update']);
    assert.equal((await authz.authorize(adm, 'license.update')).code, 'AUTH_REQUIRED', 'thiếu step-up');
    assert.equal((await authz.authorize(adm, 'license.update', { stepUp: async () => true })).ok, true);
    assert.equal((await authz.authorize(adm, 'data.write')).code, 'LICENSE_EXPIRED');
    // Phiên mới (sau khi gia hạn và mở lại) thoát trạng thái hạn chế.
    const fresh = authz.openSession({ mode: 'account', role: 'admin' });
    assert.equal((await authz.authorize(fresh, 'data.write')).ok, true);
    assert.equal(authz.restrict([]) && authz.current().state, 'restricted');
    authz.revoke('TEST');
    assert.equal(authz.restrict(['license.update']), false, 'không có phiên thì không hạn chế được');
    for (const mode of ['account', 'direct']) {
      let finish;
      const authenticate = () => new Promise(resolve => { finish = resolve; });
      const guarded = createAuthz({ audit: newAudit(), installAuth: authenticate });
      const sessionId = guarded.openSession({ mode, role: mode === 'account' ? 'admin' : 'single', actorId: 'test', companyId: 'cty1' });
      const pending = guarded.authorize(sessionId, 'data.restore', { stepUp: authenticate });
      assert.equal(typeof finish, 'function');
      guarded.restrict(['license.update', 'company.switch', 'report.view', 'report.export']);
      finish(true);
      assert.equal((await pending).code, 'LICENSE_EXPIRED', mode + ': không ghi sau khi giấy phép hết hạn giữa lúc xác thực');
    }
  }

  // ---- INSTALL_AUTH (xác thực Windows): không có cơ chế → từ chối; hủy/lỗi → từ chối; đúng → cho phép, hiệu lực ngắn theo quyền ----
  {
    const strictAudit = newAudit();
    const strict = createAuthz({ audit: strictAudit });
    const id = strict.openSession({ mode: 'direct', role: 'single' });
    assert.equal((await strict.authorize(id, 'company.add')).code, 'AUTH_REQUIRED', 'không cơ chế = từ chối, không im lặng cho phép');
    assert.equal(strictAudit.read().events.at(-1).errorCode, 'INSTALL_AUTH_UNAVAILABLE');
    assert.equal((await strict.authorize(id, 'backup.run')).ok, true, 'quyền thường không cần');

    let clock = 5000000, answer = false;
    const asked = [];
    const audit = newAudit();
    const real = createAuthz({ audit, now: () => clock, stepUpTtlMs: 60000, installAuth: async ({ permission }) => { asked.push(permission); if (answer === 'throw') throw new Error('x'); return answer; } });
    const r = real.openSession({ mode: 'direct', role: 'single' });
    assert.equal((await real.authorize(r, 'config.paths')).code, 'AUTH_REQUIRED', 'hủy/sai');
    answer = 'throw';
    assert.equal((await real.authorize(r, 'config.paths')).code, 'AUTH_REQUIRED', 'lỗi xác thực = từ chối');
    answer = true;
    assert.equal((await real.authorize(r, 'config.paths')).via, 'INSTALL_AUTH');
    assert.equal((await real.authorize(r, 'config.paths')).ok, true);
    assert.deepEqual(asked, ['config.paths', 'config.paths', 'config.paths'], 'trong hạn không hỏi lại');
    assert.equal((await real.authorize(r, 'data.restore')).ok, true);
    assert.equal(asked.at(-1), 'data.restore', 'xác thực giới hạn theo quyền');
    clock += 61000;
    assert.equal((await real.authorize(r, 'config.paths')).ok, true);
    assert.equal(asked.length, 5, 'hết hạn thì hỏi lại');
    // Phiên mới không thừa hưởng; view/entry không thể dùng dù xác thực đúng.
    const r2 = real.openSession({ mode: 'direct', role: 'single' });
    assert.equal((await real.authorize(r2, 'config.paths')).ok, true);
    assert.equal(asked.length, 6);
    const v = real.openSession({ mode: 'account', role: 'view' });
    assert.equal((await real.authorize(v, 'company.add')).code, 'PERMISSION_DENIED');
    assert.equal(asked.length, 6, 'không hỏi xác thực khi vai trò đã bị từ chối');
    assert.equal(audit.read().events.some((e) => e.errorCode === 'INSTALL_AUTH_FAILED'), true);

    // Admin hồ sơ vẫn cần xác thực bản cài để thêm/gỡ công ty (quyền của hai phạm vi không thay thế nhau).
    const adm = real.openSession({ mode: 'account', role: 'admin' });
    const before = asked.length;
    assert.equal((await real.authorize(adm, 'company.remove')).via, 'INSTALL_AUTH');
    assert.equal(asked.length, before + 1);
  }

  // ---- authorizeInstall: thao tác cấp bản cài khi chưa có phiên hồ sơ ----
  {
    const installAudit = newAudit();
    let ok = true;
    const authz = createAuthz({ audit: newAudit(), installAudit, installAuth: async () => ok });
    assert.equal((await authz.authorizeInstall('company.add')).ok, true);
    ok = false;
    assert.equal((await authz.authorizeInstall('company.add')).code, 'AUTH_REQUIRED');
    ok = true;
    assert.equal((await authz.authorizeInstall('data.write')).code, 'PERMISSION_DENIED', 'chỉ quyền cấp bản cài');
    assert.equal((await authz.authorizeInstall('quyen.la')).code, 'PERMISSION_DENIED');
    const actions = installAudit.read().events.map((e) => e.action + ':' + (e.errorCode || e.result));
    assert.deepEqual(actions, ['SENSITIVE_OPERATION_AUTHORIZED:INSTALL_AUTH', 'PERMISSION_DENIED:INSTALL_AUTH_FAILED', 'PERMISSION_DENIED:PERMISSION_DENIED', 'PERMISSION_DENIED:PERMISSION_DENIED']);
    const none = createAuthz({ installAudit: newAudit() });
    assert.equal((await none.authorizeInstall('company.add')).code, 'AUTH_REQUIRED', 'không cơ chế = từ chối');
  }

  // ---- Audit bắt buộc: không ghi được thì tác vụ nhạy cảm không chạy; từ chối vẫn từ chối ----
  {
    const broken = { append() { throw new Error('đĩa đầy'); }, read: () => ({ events: [], bad: 0 }) };
    const authz = createAuthz({ audit: broken });
    const id = authz.openSession({ mode: 'account', role: 'admin' });
    const out = await authz.authorize(id, 'license.update', { stepUp: async () => true });
    assert.equal(out.ok, false);
    assert.equal(out.code, 'OPERATION_FAILED');
    assert.equal(out.retryable, true);
    assert.equal((await authz.authorize(id, 'report.view')).ok, true, 'quyền thường không phụ thuộc audit');
    const v = authz.openSession({ mode: 'account', role: 'view' });
    assert.equal((await authz.authorize(v, 'data.write')).ok, false, 'từ chối khi audit hỏng vẫn từ chối');
  }

  // ---- Audit: chỉ trường cho phép, không lộ secret, quay file ----
  {
    const audit = newAudit();
    audit.append({ action: 'AUTH_RESET', result: 'OK', password: 'matkhau123', token: 'ZQtokenZQ', licensePayload: 'XYZpayloadQX', errorCode: 'mật khẩu: 123 !' });
    const line = fs.readFileSync(path.join(audit.dir, fs.readdirSync(audit.dir)[0]), 'utf8');
    assert.equal(/matkhau123|ZQtokenZQ|XYZpayloadQX|password|token|licensePayload/.test(line), false);
    assert.equal(JSON.parse(line).errorCode, 'INVALID', 'giá trị lạ không được ghi nguyên văn');
    assert.throws(() => audit.append({ result: 'OK' }), /action/);
    assert.match(fs.readdirSync(audit.dir)[0], /^audit-\d{6}\.jsonl$/);
    fs.appendFileSync(path.join(audit.dir, fs.readdirSync(audit.dir)[0]), Buffer.alloc(5 * 1024 * 1024 + 1, 'x'));
    audit.append({ action: 'COMPANY_OPENED' });
    assert.equal(fs.readdirSync(audit.dir).length, 2, 'đầy file thì sang file mới, không xóa/ghi đè');
  }
};
run().then(() => { fs.rmSync(tmp, { recursive: true, force: true }); console.log('PASS: authz — ma trận §08, mặc định từ chối, step-up, phiên/drain, INSTALL_AUTH, audit bắt buộc, lọc trường.'); },
  (error) => { console.error(error); process.exit(1); });
