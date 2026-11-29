# Khôi phục mật khẩu đăng nhập app bằng giấy phép HAK

Ngày: 2026-11-29. Trạng thái: đã được người dùng duyệt bằng lời ("làm đi").

## Mục đích
Người dùng quên mật khẩu đăng nhập app (tài khoản cục bộ của bản Windows) thì hiện không có cách hợp lệ để vào lại. Cho đặt mật khẩu mới sau khi HAK cấp giấy phép như lúc cài.

## Hành vi
1. Màn đăng nhập có liên kết **Quên mật khẩu quản trị?**. Bấm: tạo yêu cầu `HAK4.` mới, hiện mã, người dùng gửi HAK và giữ cửa sổ mở.
2. HAK cấp mã `HAKA4` và file `.haksetup` trên HTML quản trị như cấp phép cài (HTML không đổi).
3. App kiểm tra bằng đúng bộ xác minh có sẵn (`LicenseProtocol`): chữ ký HAK, đúng yêu cầu đang chờ, đúng máy, còn hạn. Hợp lệ thì cho đặt mật khẩu mới (8 đến 128 ký tự, nhập hai lần). Tên tài khoản, chế độ đăng nhập và dữ liệu giữ nguyên.
4. Sau khi đặt xong, người dùng đăng nhập bằng mật khẩu mới (không tự đăng nhập).

## Quyết định của người thực hiện
- Yêu cầu chỉ sống khi cửa sổ còn mở; mỗi yêu cầu dùng một lần; "Tạo mã yêu cầu mới" thay phiên và làm mã/file cũ vô hiệu.
- Nhật ký `auth-audit.log` cùng thư mục tài khoản, một dòng mỗi sự kiện, ghi **trước** khi đổi mật khẩu (ghi không được thì không đổi). Không ghi mật khẩu hay mã phản hồi; ký tự điều khiển trong tên bị thay để không giả được dòng nhật ký.
- Lệnh QA chỉ có ở bản dựng QA của CI (`enable-account-qa`, `login-qa`, `prepare-reset-qa`, `accept-reset-qa`).

## Ngoài phạm vi
Khóa tạm sau nhiều lần sai mật khẩu; đồng bộ nhật ký lên máy chủ; bảo mật chống người đã vào được tài khoản Windows.

## Kiểm tra
- `AccountStoreTests` (Windows CI) và bộ chạy thử Linux cho `AccountStore`/`AuditLog`.
- `desktop-app/tests/test-password-recovery.mjs` (Windows CI, bộ xác minh thật): hợp lệ; sai yêu cầu, file bị sửa, hết hạn, khóa lạ, mã phản hồi sai/trống, mật khẩu ngắn, dùng lại.
- Cửa sổ khôi phục và liên kết trên màn đăng nhập chỉ biên dịch được ở máy phát triển, chưa xem hình trên Windows thật.
