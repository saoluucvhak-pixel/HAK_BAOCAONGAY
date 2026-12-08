# BKX-29: helper con không mồ côi khi app thoát

Bằng chứng hành vi: `desktop-app/tests/test-helper-lifecycle.js` (chạy cục bộ OK; chưa chạy trên CI).

Cách làm: nạp `desktop-app/main.js` thật với electron giả, `child_process.execFile` giả nhưng sinh tiến trình node THẬT
(`hang` = `setInterval` chạy mãi). Gọi `runLicense` thật rồi kiểm tra:

1. Helper đang chạy nằm trong `liveHelpers`; kích hoạt các móc `app.on('will-quit')` đã đăng ký thì tiến trình thật chết (kiểm bằng `kill(pid,0)`), tập rỗng, lời hứa bị từ chối với killed/signal.
2. Gọi móc `process.on('exit')` đã đăng ký (app.exit() bỏ qua will-quit) thì tiến trình thật chết.
3. Hoàn thành bình thường thì tự rút khỏi `liveHelpers`.
4. Timeout truyền cho execFile: `prompt-text`/`choose-removed` = 600000; `enroll`/`login`/`new-workspace`/`step-up` = 0; `check`/`expiry`/`session-check`/`account-mode` = 45000; `windowsHide` chỉ bật cho lệnh không tương tác.
5. args ghi lại không chứa password/secret/mật khẩu; env chỉ thêm HAK_WORKSPACE_DIR và HAK_COMPANY_ID.

Kiểm chứng đột biến (cục bộ): bỏ `child.kill()` trong `stopLiveHelpers` hoặc trong móc `exit` thì test FAIL.

Kết luận: khoảng hở BKX-29 (helper mồ côi / treo vô hạn) có bằng chứng hành vi trực tiếp. Không phát hiện lỗi sản phẩm, không sửa mã sản phẩm.
Giới hạn: helper C# thật (WinForms) và hành vi Windows của `kill()` trên cây tiến trình con không được kiểm ở đây.
