// Phân quyền ở trusted layer (HAK Group V3.3 §08–§09). Không phụ thuộc Electron.
// Mặc định từ chối; vai trò do main process gán khi mở phiên, KHÔNG nhận từ renderer. Step-up ngắn hạn và theo từng quyền.
const crypto = require('node:crypto');

const ROLES = ['admin', 'entry', 'view', 'single'];
// true = cho phép; 'STEP_UP' = cần xác thực lại credential admin hiện tại; 'INSTALL_AUTH' = cần xác thực quản trị bản cài; false = từ chối.
// Nguồn: bảng quyền §08. Cột admin = admin hồ sơ; single = chế độ không đăng nhập.
const MATRIX = {
  'report.view':     { admin: true, entry: true, view: true, single: true },
  'report.export':   { admin: true, entry: true, view: true, single: true },
  'data.write':      { admin: true, entry: true, view: false, single: true },
  'backup.run':      { admin: true, entry: true, view: false, single: true },
  'config.paths':    { admin: 'STEP_UP', entry: false, view: false, single: 'INSTALL_AUTH' },
  'data.restore':    { admin: 'STEP_UP', entry: false, view: false, single: 'INSTALL_AUTH' },
  'period.close':    { admin: true, entry: false, view: false, single: 'INSTALL_AUTH' },
  'license.update':  { admin: 'STEP_UP', entry: false, view: false, single: 'INSTALL_AUTH' },
  'account.manage':  { admin: 'STEP_UP', entry: false, view: false, single: 'INSTALL_AUTH' },
  'company.add':     { admin: 'INSTALL_AUTH', entry: false, view: false, single: 'INSTALL_AUTH' },
  'company.remove':  { admin: 'INSTALL_AUTH', entry: false, view: false, single: 'INSTALL_AUTH' },
  'restore.untrusted-origin': { admin: 'INSTALL_AUTH', entry: false, view: false, single: 'INSTALL_AUTH' },
  'legacy.mst-bind': { admin: 'INSTALL_AUTH', entry: false, view: false, single: 'INSTALL_AUTH' },
  // Không có trong bảng §08: đóng công ty hiện tại để chọn công ty khác. Giữ như hiện hành (mọi phiên hợp lệ), không phải quyền mới.
  'company.switch':  { admin: true, entry: true, view: true, single: true },
};

const fail = (code, safeMessage, operationId, retryable = false) => ({ ok: false, code, safeMessage, operationId, retryable });

function createAuthz({ audit = null, installAudit = null, now = () => Date.now(), stepUpTtlMs = 120000, installAuth = null, transitionalInstallAuth = false } = {}) {
  let session = null;
  const grants = new Map(); // permission -> hết hạn (step-up)
  const installGrants = new Map(); // permission -> hết hạn (xác thực quản trị bản cài)

  const record = (event) => { if (audit) audit.append(event); };
  const tryRecord = (event) => { try { record(event); } catch { /* từ chối vẫn có hiệu lực dù không ghi được audit */ } };

  function openSession({ mode, role, actorId = '', companyId = '' }) {
    if (!ROLES.includes(role)) throw new Error('Vai trò không hợp lệ.');
    revoke('REPLACED');
    session = { sessionId: crypto.randomUUID(), mode, role, actorId, companyId, state: 'active', createdAt: now() };
    return session.sessionId;
  }

  function revoke(reason = 'REVOKED') {
    if (session) { session.state = 'revoked'; session.revokedReason = reason; }
    session = null;
    grants.clear();
    installGrants.clear();
  }

  /** Ngừng nhận việc mới (DRAINING_TASKS): mọi quyền ghi/nhạy cảm bị từ chối, vẫn cho đóng an toàn. */
  function drain() { if (session && session.state === 'active') session.state = 'draining'; grants.clear(); installGrants.clear(); }
  /** Hủy đổi công ty/đóng ứng dụng: phiên đang drain trở lại hoạt động (không đổi phiên đã bị thu hồi hay hạn chế). */
  function resume() { if (session && session.state === 'draining') session.state = 'active'; }

  /**
   * Giấy phép hết hạn hoặc đồng hồ bất thường giữa phiên (V3.3 §06/§07.1): chỉ còn các quyền trong danh sách (gia hạn giấy phép, chọn công ty khác);
   * mọi quyền khác bị từ chối cho tới khi phiên mới được mở. Không nới thêm quyền nào.
   */
  function restrict(allowedPermissions) {
    if (!session) return false;
    session.state = 'restricted';
    session.allowed = new Set(allowedPermissions);
    grants.clear();
    installGrants.clear();
    return true;
  }

  const current = () => (session ? { sessionId: session.sessionId, role: session.role, mode: session.mode, state: session.state, companyId: session.companyId } : null);

  /** Đồng bộ, không step-up: dùng cho kiểm tra nhanh. 'STEP_UP'/'INSTALL_AUTH' trả về chuỗi yêu cầu. */
  function can(sessionId, permission) {
    if (!session || (session.state !== 'active' && !(session.state === 'restricted' && session.allowed.has(permission))) || session.sessionId !== sessionId) return false;
    const rule = MATRIX[permission];
    if (!rule) return false;
    const value = rule[session.role];
    return value === undefined ? false : value;
  }

  /**
   * Guard bắt buộc trước tác vụ nhạy cảm. `stepUp` là hàm async xác thực lại admin hiện tại (do main cấp), trả true/false.
   * Trả { ok:true, operationId } hoặc { ok:false, code, safeMessage, operationId, retryable }.
   */
  async function authorize(sessionId, permission, { stepUp = null, continuation = false } = {}) {
    const operationId = crypto.randomUUID();
    const base = { permission, operationId };
    const deny = (code, message, audit_code = code) => {
      tryRecord({ ...base, action: 'PERMISSION_DENIED', result: 'DENIED', errorCode: audit_code, role: session?.role, actorId: session?.actorId, companyId: session?.companyId, mode: session?.mode });
      return fail(code, message, operationId);
    };
    const deniedByLicense = () => session.state === 'restricted' && !session.allowed.has(permission);
    const denyExpired = () => deny('LICENSE_EXPIRED', 'Giấy phép không còn hợp lệ nên chỉ gia hạn giấy phép hoặc chọn công ty khác được thực hiện.', 'SESSION_RESTRICTED');
    if (!session || session.sessionId !== sessionId) return deny('AUTH_REQUIRED', 'Cần đăng nhập để thực hiện thao tác này.');
    if (deniedByLicense()) return denyExpired();
    // `continuation`: bước cuối của một tác vụ ĐÃ chạy trước khi đóng (ví dụ ghi tệp của bản sao lưu đang chạy). Chỉ áp dụng cho quyền thường (không step-up/Install Admin) mà vai trò đang có; không mở thao tác mới.
    const continuing = continuation === true && session.state === 'draining' && MATRIX[permission]?.[session.role] === true;
    if (session.state !== 'active' && session.state !== 'restricted' && !continuing) return deny('PERMISSION_DENIED', 'Ứng dụng đang đóng tác vụ; không nhận thao tác mới.', 'SESSION_DRAINING');
    const rule = MATRIX[permission];
    if (!rule || rule[session.role] === undefined || rule[session.role] === false) return deny('PERMISSION_DENIED', 'Bạn không có quyền thực hiện thao tác này.');
    const need = rule[session.role];
    let via = '';
    if (need === 'STEP_UP') {
      const until = grants.get(permission);
      if (!(until && until > now())) {
        let ok = false;
        try { ok = typeof stepUp === 'function' ? (await stepUp()) === true : false; } catch { ok = false; }
        if (!session || session.sessionId !== sessionId || (session.state !== 'active' && session.state !== 'restricted')) return deny('AUTH_REQUIRED', 'Phiên đã kết thúc.');
        if (deniedByLicense()) return denyExpired();
        if (!ok) return deny('AUTH_REQUIRED', 'Cần xác thực lại để thực hiện thao tác này.', 'STEP_UP_FAILED');
        grants.set(permission, now() + stepUpTtlMs);
      }
      via = 'STEP_UP';
    } else if (need === 'INSTALL_AUTH') {
      if (typeof installAuth === 'function') {
        const until = installGrants.get(permission);
        if (!(until && until > now())) {
          let ok = false;
          try { ok = (await installAuth({ permission })) === true; } catch { ok = false; }
          if (!session || session.sessionId !== sessionId || (session.state !== 'active' && session.state !== 'restricted')) return deny('AUTH_REQUIRED', 'Phiên đã kết thúc.');
          if (deniedByLicense()) return denyExpired();
          if (!ok) return deny('AUTH_REQUIRED', 'Cần xác thực quản trị bản cài.', 'INSTALL_AUTH_FAILED');
          installGrants.set(permission, now() + stepUpTtlMs);
        }
        via = 'INSTALL_AUTH';
      } else if (transitionalInstallAuth) {
        // Chưa có cơ chế Install Admin (BLOCKED, xem HAK_PROGRESS): giữ hành vi hiện hành nhưng KHÔNG im lặng, luôn audit.
        via = 'TRANSITIONAL_NO_INSTALL_AUTH';
      } else return deny('AUTH_REQUIRED', 'Cần xác thực quản trị bản cài (chưa được cấu hình).', 'INSTALL_AUTH_UNAVAILABLE');
    }
    if (need !== true) {
      // Tác vụ nhạy cảm: audit bắt buộc TRƯỚC khi chạy; không ghi được thì không cho chạy.
      try { record({ ...base, action: 'SENSITIVE_OPERATION_AUTHORIZED', result: via, role: session.role, actorId: session.actorId, companyId: session.companyId, mode: session.mode }); }
      catch { return fail('OPERATION_FAILED', 'Không ghi được nhật ký audit nên thao tác không được thực hiện.', operationId, true); }
    }
    return { ok: true, operationId, via };
  }

  /**
   * Thao tác cấp bản cài khi CHƯA có phiên hồ sơ (ví dụ thêm công ty từ màn chọn). Chỉ chấp nhận quyền có yêu cầu INSTALL_AUTH,
   * luôn xác thực lại (không dùng grant), audit ở cấp bản cài.
   */
  async function authorizeInstall(permission) {
    const operationId = crypto.randomUUID();
    const sink = installAudit || audit;
    const note = (event) => { try { if (sink) sink.append({ permission, operationId, ...event }); } catch { /* từ chối vẫn có hiệu lực */ } };
    const rule = MATRIX[permission];
    if (!rule || !Object.values(rule).includes('INSTALL_AUTH')) { note({ action: 'PERMISSION_DENIED', result: 'DENIED', errorCode: 'PERMISSION_DENIED' }); return fail('PERMISSION_DENIED', 'Thao tác này không thuộc quản trị bản cài.', operationId); }
    let ok = false;
    try { ok = typeof installAuth === 'function' ? (await installAuth({ permission })) === true : false; } catch { ok = false; }
    if (!ok) { note({ action: 'PERMISSION_DENIED', result: 'DENIED', errorCode: typeof installAuth === 'function' ? 'INSTALL_AUTH_FAILED' : 'INSTALL_AUTH_UNAVAILABLE' }); return fail('AUTH_REQUIRED', 'Cần xác thực quản trị bản cài.', operationId); }
    try { if (sink) sink.append({ permission, operationId, action: 'SENSITIVE_OPERATION_AUTHORIZED', result: 'INSTALL_AUTH' }); }
    catch { return fail('OPERATION_FAILED', 'Không ghi được nhật ký audit nên thao tác không được thực hiện.', operationId, true); }
    return { ok: true, operationId, via: 'INSTALL_AUTH' };
  }

  return { openSession, revoke, drain, resume, restrict, current, can, authorize, authorizeInstall, matrix: MATRIX };
}

module.exports = { createAuthz, MATRIX, ROLES };
