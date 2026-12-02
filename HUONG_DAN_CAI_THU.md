# Hướng dẫn tải và cài thử bộ cài Báo cáo ngày HAK 2.7.0

Bộ cài này **chưa phát hành** (chưa gắn thẻ, chưa ký Authenticode, chưa có Release trên GitHub). Nó là bản dựng để bạn cài và thử trước khi nghiệm thu.

## 1. Bộ cài nào

| Mục | Giá trị |
|---|---|
| Commit nguồn | `61fa2a6` (nhánh `claude/admiring-newton-5fwfib`); CI xanh cả 4 job |
| CI trên commit này | `build-test`, `desktop-security-tests`, `desktop-windows-tests`, `desktop-upgrade-tests`: cả 4 xanh |
| Lần dựng | GitHub Actions, workflow "Release installer", run `46802140144`, `publish = false` |
| Tên file | `Báo cáo ngày Setup 2.7.0.exe` |
| SHA-256 của file Setup | `820dc8c0b27d6694c434476717ffefc60ff15e58c40818dc5d9ae80e53212f6f` |
| Ký số | **Chưa ký** (Authenticode: NotSigned). Windows/SmartScreen có thể cảnh báo |
| Quét | Windows Defender trên runner: không phát hiện (`completed_no_detection`) |
| Cờ bảo mật Electron | Đạt (`verify-fuses`) |
| Nguồn gốc bản dựng | Có chứng thực nguồn gốc GitHub (build provenance) cho file Setup |

Bản này gồm các sửa sau rà soát mã, **HAKR1 bị chặn khỏi production** (chưa được phê duyệt): màn "Quên mật khẩu quản trị" dùng đường khôi phục của 2.6.1 (mã yêu cầu `HAK4…` → `HAKA4…` + `.haksetup`); Install Admin dùng Windows Authentication, không có đường khôi phục, xác thực Windows đã sửa tách tên tài khoản, và version 2.7.0. **Các bản dựng trước không dùng nữa:** 2.6.1 (SHA-256 bắt đầu `b1c6e99d…`, `a7f2a6ce…`) 2.7.0 từ `5bdc3ab`, `95b184d` (`d88e29ae…`) và `a2d75a8` (`f08b5b33…`) `05d41f4` (`d73327fa…`) `1665f07` (`827c228f…`) `4f91cfe` (`31d75464…`) `5ae4c82` (`efbc9262…`) `ead82ff` (`02b62606…`) `9cdd843` (`659889b2…`) và `1014c6e` (`74f86339…`).

## 2. Tải về

1. Đăng nhập GitHub bằng tài khoản có quyền vào kho `saoluucvhak-pixel/HAK_BAOCAONGAY`.
2. Mở: https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/actions/runs/46802140144
3. Cuối trang, mục **Artifacts**, tải `BaoCaoNgay-installer` (khoảng 243 MB). Artifact giữ đến 31/12/2026.
4. Giải nén file zip vào một thư mục mới trống.

Artifact có thể gồm: `Báo cáo ngày Setup 2.7.0.exe` hoặc các file `BaoCaoNgay_Setup_00.part` … `_04.part` kèm `GHEP_FILE.bat`, `HUONG_DAN_GHEP_FILE.txt`, `SHA256SUMS.txt`, `INSTALLER_SECURITY.json`.
- Nếu chỉ có các file `.part`: để chung một thư mục, chạy `GHEP_FILE.bat` để ghép ra file Setup (xem `HUONG_DAN_GHEP_FILE.txt`).

## 3. Kiểm tra trước khi cài

Mở PowerShell trong thư mục chứa file Setup:

```powershell
Get-FileHash -Algorithm SHA256 ".\Báo cáo ngày Setup 2.7.0.exe"
```

Kết quả phải đúng `820dc8c0b27d6694c434476717ffefc60ff15e58c40818dc5d9ae80e53212f6f`. Sai thì **không cài**, báo lại.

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
- Hộp thoại chọn công ty, tạo công ty mới, quản lý người dùng, **khôi phục mật khẩu quản trị** (như 2.6.1: dán mã `HAK4…` vào `HAK-CapPhep-MoiApp.html`, nhận lại `HAKA4…` và `.haksetup`).

## 7. Gửi lại kết quả

Điền bảng ở mục 10 của `E2E_3_CONG_TY.md`. Với dòng không đạt, gửi kèm ảnh màn hình, **chữ chính xác** trên hộp thoại, và (đã xóa giấy phép, khóa) thư mục `%LOCALAPPDATA%\HAK\BaoCaoNgay`.

## 8. Giới hạn đã biết

- Chưa ký Authenticode; chưa phát hành chính thức.
- `HAK-CapPhep-MoiApp.html` chưa thay `HAK-CapPhep.html` trong quy trình phát hành.
- Chưa có thử tay các hộp thoại Windows, E2E 3 công ty, nâng cấp từ bản production liền trước.
- Gỡ/đăng ký lại hồ sơ công ty chưa có nút trên giao diện.

## 9. Kiểm nâng cấp từ bộ cài production 2.6.1 (phiếu O01, W03)

**Mục đích:** chứng minh nâng cấp từ bản đang phát hành lên bộ cài thử giữ nguyên dữ liệu, tài khoản, giấy phép. **Phương án thay thế đã tự động hóa:** CI dựng nguồn 2.6.1 (commit `3f14ccf`) bằng khóa thử và chạy đúng quy trình này (job `desktop-production-equivalent-upgrade`); mục này là luồng bằng bộ cài production thật khi có giấy phép thử. Dùng máy/VM Windows cô lập và dữ liệu thử, không dùng dữ liệu công ty thật. Agent không cần và không nhận khóa riêng, `.hakkey` hay mật khẩu cấp phép.

**Nguồn production đã xác minh tự động trong CI** (bước "Verify the production 2.6.1 installer source", `desktop-app/tests/verify-production-source.ps1`): release ứng dụng `installer-v2.6.1-27.1` (không phải tag `quan-tri-*` của issuer); SHA-256 của file bộ cài đối chiếu với `SHA256SUMS.txt` của chính release; bản production không chấp nhận lệnh QA. SHA-256 và trạng thái chữ ký hiện trong log của job `desktop-upgrade-tests`.

| Bước | Người làm | Việc | Bằng chứng |
|---|---|---|---|
| 1 | Người kiểm | Tải `Bao.cao.ngay.Setup.2.6.1.exe` từ release `installer-v2.6.1-27.1`, so SHA-256 với `SHA256SUMS.txt` | Ảnh/ghi chép hash |
| 2 | Người kiểm | Cài trên máy thử; Setup hiện **mã yêu cầu** `HAK4.…`: giữ cửa sổ mở, gửi mã này **riêng** cho chủ sở hữu (không đưa lên GitHub) | Mã yêu cầu (không lưu vào repo) |
| 3 | Chủ sở hữu | Dùng issuer/vault hiện hành cấp giấy phép **thử** đúng sản phẩm `com.hakgroup.baocaongay`, MST thử, hạn ngắn; gửi lại `HAKA4.…` và `.haksetup` | Phiếu O01 |
| 4 | Người kiểm | Nạp phản hồi, mở ứng dụng, tạo dữ liệu thử (phiếu cân, thanh toán, khoản vay…); bấm **Sao lưu dữ liệu**, lưu file `truoc.json` | `truoc.json` (dữ liệu thử) |
| 5 | Người kiểm | Chạy bộ cài thử (hash ở mục 1) **cài đè**, mở ứng dụng; không phải kích hoạt lại | Ảnh màn hình báo cáo |
| 6 | Người kiểm | Bấm **Sao lưu dữ liệu** lần nữa, lưu `sau.json`; chạy `node desktop-app/tests/compare-backups.mjs truoc.json sau.json` | Kết quả "GIỐNG NHAU" hoặc danh sách khác biệt |
| 7 | Người kiểm | Gỡ cài đặt (giữ dữ liệu), cài lại bộ cài thử; dữ liệu và giấy phép còn | Ảnh |

Khác biệt không giải trình = **FAIL**. Thiếu giấy phép thử hoặc máy cô lập = **BLOCKED** chỉ cho luồng này (QA bằng khóa thử vẫn chạy ở CI). Không đưa `truoc.json`, `sau.json`, mã yêu cầu hay giấy phép lên GitHub.

## 10. Cách kiểm khi không có máy Windows riêng (máy ảo / Windows Sandbox)

Người kiểm không cần máy thật. Dùng một trong các cách (chọn cách có sẵn):
1. **Windows Sandbox** (Windows 10/11 Pro/Enterprise: bật tính năng "Windows Sandbox"): môi trường dùng một lần, tự xóa khi đóng. Chép bộ cài thử và thư mục `HAK_BAOCAONGAY` vào Sandbox, kiểm hash (mục 3), cài và làm theo bảng W01–W12 (`E2E_3_CONG_TY.md` §11). Đóng Sandbox là sạch dữ liệu.
2. **Máy ảo Hyper-V/VirtualBox/VMware** với Windows 10/11 sạch, chụp snapshot trước khi cài (để quay lại khi cần cài lại từ đầu).
3. **Máy ảo trên đám mây** (Windows 11) tạo tạm rồi xóa.
Ghi chú: tài khoản Windows của máy ảo cần có mật khẩu (xác thực quản trị bản cài dùng mật khẩu này; không gửi mật khẩu cho ai). CI đã chạy tự động mọi thứ có thể (cài mới, nâng cấp từ nguồn 2.6.1, gỡ/cài lại, E2E 3 công ty, CredUI, khôi phục QA); người kiểm chỉ cần xem bằng mắt các mục "Còn lại cho người kiểm" ở bảng W và thử với giấy phép được cấp.
