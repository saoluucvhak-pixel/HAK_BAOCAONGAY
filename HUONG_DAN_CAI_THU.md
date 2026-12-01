# Hướng dẫn tải và cài thử bộ cài Báo cáo ngày HAK 2.6.1

Bộ cài này **chưa phát hành** (chưa gắn thẻ, chưa ký Authenticode, chưa có Release trên GitHub). Nó là bản dựng để bạn cài và thử trước khi nghiệm thu.

## 1. Bộ cài nào

| Mục | Giá trị |
|---|---|
| Commit nguồn | `6f7a464` (CI xanh cả 4 job) (nhánh `claude/admiring-newton-5fwfib`) |
| CI trên commit này | `build-test`, `desktop-security-tests`, `desktop-windows-tests`, `desktop-upgrade-tests`: cả 4 xanh |
| Lần dựng | GitHub Actions, workflow "Release installer", run `46594706742`, `publish = false` |
| Tên file | `Báo cáo ngày Setup 2.6.1.exe` |
| SHA-256 của file Setup | `b1c6e99d6fc6206d99c28fef8e79a1de1b985b2213ed4d625cedaa3c5c99d29f` |
| Ký số | **Chưa ký** (Authenticode: NotSigned). Windows/SmartScreen có thể cảnh báo |
| Quét | Windows Defender trên runner: không phát hiện (`completed_no_detection`) |
| Cờ bảo mật Electron | Đạt (`verify-fuses`) |
| Nguồn gốc bản dựng | Có chứng thực nguồn gốc GitHub (build provenance) cho file Setup |

Các sửa sau rà soát mã và tính năng `INSTALL_ADMIN_RESET` (xem `CHANGELOG.md`) đã nằm trong bản này. Bản dựng trước (`0407929`, SHA-256 `a7f2a6ce…`) **không** có `INSTALL_ADMIN_RESET`: đừng dùng.

## 2. Tải về

1. Đăng nhập GitHub bằng tài khoản có quyền vào kho `saoluucvhak-pixel/HAK_BAOCAONGAY`.
2. Mở: https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/actions/runs/46594706742
3. Cuối trang, mục **Artifacts**, tải `BaoCaoNgay-installer` (khoảng 243 MB). Artifact giữ đến 31/12/2026.
4. Giải nén file zip vào một thư mục mới trống.

Artifact có thể gồm: `Báo cáo ngày Setup 2.6.1.exe` hoặc các file `BaoCaoNgay_Setup_00.part` … `_04.part` kèm `GHEP_FILE.bat`, `HUONG_DAN_GHEP_FILE.txt`, `SHA256SUMS.txt`, `INSTALLER_SECURITY.json`.
- Nếu chỉ có các file `.part`: để chung một thư mục, chạy `GHEP_FILE.bat` để ghép ra file Setup (xem `HUONG_DAN_GHEP_FILE.txt`).

## 3. Kiểm tra trước khi cài

Mở PowerShell trong thư mục chứa file Setup:

```powershell
Get-FileHash -Algorithm SHA256 ".\Báo cáo ngày Setup 2.6.1.exe"
```

Kết quả phải đúng `b1c6e99d6fc6206d99c28fef8e79a1de1b985b2213ed4d625cedaa3c5c99d29f`. Sai thì **không cài**, báo lại.

## 4. Kiểm tra khóa cấp phép trước khi cài (quan trọng)

Bộ cài chỉ chấp nhận giấy phép ký bằng khóa HAK có khóa công khai:

```
x = aS9Vy_CfraLPjzI_TEcJWjDoccAnhxdN_E54iPQOE_E
```

Trong công cụ cấp phép `desktop-app/licensing/HAK-CapPhep-MoiApp.html`: nạp bản sao khóa `.hakkey` của HAK, bấm **Tải khóa công khai để đóng bộ cài**, mở file `HAK-PublicKey.jwk` vừa tải và so giá trị `x`. **Khác nhau thì giấy phép sẽ bị bộ cài từ chối**; báo lại để dựng lại bằng khóa của bạn.

## 5. Cài thử

1. Chạy Setup. Nếu SmartScreen cảnh báo: chọn "More info" rồi "Run anyway" chỉ khi SHA-256 ở bước 3 khớp. Không tắt phần mềm bảo vệ.
2. Setup hiện **mã yêu cầu** `HAK4.…`. Giữ cửa sổ mở, gửi mã cho máy quản trị.
3. Trên máy quản trị, mở `HAK-CapPhep-MoiApp.html` (Chrome/Edge), dán mã, nhập thông tin công ty, chọn hạn, bấm **Tạo mã và file HAK**. Gửi lại **mã trả lời `HAKA4.…`** và file **`HAK-CaiDat.haksetup`**.
4. Dán mã trả lời và nạp file vào Setup. Cài xong, mở ứng dụng.

Mỗi lần cài (kể cả cài lại sau khi gỡ) cần một mã yêu cầu mới và phê duyệt mới; file và mã của lần trước không dùng lại được.

## 6. Thử theo kịch bản

Làm theo `E2E_3_CONG_TY.md` (3 công ty, tài khoản và vai trò, sao lưu/khôi phục, giấy phép sắp hết hạn, đồng hồ, quên mật khẩu, gỡ và cài lại). Phần cần thử kỹ nhất vì chưa ai chạy trên máy thật:

- Hộp thoại **mật khẩu Windows** (thêm công ty, đổi thư mục sao lưu, khôi phục). Phần tách tên `MAY\nguoidung` mới sửa, chưa thử với mật khẩu thật.
- Hộp thoại chọn công ty, tạo công ty mới, quản lý người dùng, quên mật khẩu, và liên kết "Quản trị cài đặt: đặt lại mật khẩu quản trị" trên màn đăng nhập (mới, bố cục chưa ai xem).

## 7. Gửi lại kết quả

Điền bảng ở mục 10 của `E2E_3_CONG_TY.md`. Với dòng không đạt, gửi kèm ảnh màn hình, **chữ chính xác** trên hộp thoại, và (đã xóa giấy phép, khóa) thư mục `%LOCALAPPDATA%\HAK\BaoCaoNgay`.

## 8. Giới hạn đã biết

- Chưa ký Authenticode; chưa phát hành chính thức.
- `HAK-CapPhep-MoiApp.html` chưa thay `HAK-CapPhep.html` trong quy trình phát hành.
- Chưa có thử tay các hộp thoại Windows, E2E 3 công ty, nâng cấp từ bản production liền trước.
- Gỡ/đăng ký lại hồ sơ công ty chưa có nút trên giao diện.
