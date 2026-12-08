'use strict';
/**
 * Kiểm tra phiên đăng nhập còn hiệu lực qua helper `session-check` — FAIL-CLOSED (P0-A2).
 * Chỉ mã thoát 0 mới là "còn hiệu lực". Mọi kết quả khác đều KHÔNG hợp lệ:
 *   - mã thoát 1  → CREDENTIAL_CHANGED (tài khoản bị xóa/vô hiệu, mật khẩu hoặc vai trò đổi);
 *   - mọi lỗi khác (không chạy được helper, hết thời gian, mã thoát lạ, lỗi spawn) → SESSION_CHECK_FAILED.
 * Trước đây các lỗi khác bị coi là hợp lệ (fail-open), nên helper hỏng/bị chặn làm phiên đã thu hồi vẫn dùng được.
 */
async function evaluateSessionCheck(run, userId, epoch) {
  try {
    await run('session-check', [userId, epoch]);
    return { valid: true, reason: null };
  } catch (error) {
    return { valid: false, reason: error && error.code === 1 ? 'CREDENTIAL_CHANGED' : 'SESSION_CHECK_FAILED' };
  }
}
module.exports = { evaluateSessionCheck };
