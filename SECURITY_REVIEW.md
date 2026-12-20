# SECURITY_REVIEW — Báo cáo ngày HAK (nhánh nâng cấp V3.3)

Phạm vi: mã trong `desktop-app/` và công cụ cấp phép `HAK-CapPhep-MoiApp.html`. Không đánh giá hạ tầng GitHub hay chứng chỉ ký số. Kết quả dựa trên rà soát mã (công cụ code-review mức cao so với `main`) và test tự động; **chưa có kiểm thử xâm nhập độc lập và chưa thử tay hộp thoại Windows**.

## 1. Mô hình tin cậy
- Main process Electron là lớp tin cậy duy nhất: phân quyền theo vai trò (`authz.js`, ma trận mặc định từ chối), step-up bằng mật khẩu hồ sơ, xác thực quản trị bản cài bằng tài khoản Windows (CredUI + `LogonUser` + so khớp SID).
- Renderer không tin cậy: không được tự khai vai trò/MST/ngữ cảnh. Vai trò "Chỉ xem" còn có khóa ghi ở lớp lưu trữ của cửa sổ (`readonly-guard.js`).
- Giới hạn đã biết (đúng bản chất): người có toàn quyền trên máy Windows (đọc ổ đĩa, debug) vượt được các khóa ở lớp giao diện; khóa "Chỉ xem" **không phải** ranh giới bảo mật tuyệt đối với web worker hoặc truy cập tệp trực tiếp. Điều này đã ghi ở `USER_GUIDE.md`.

## 2. Phát hiện từ rà soát và xử lý

| # | Mức | Nội dung | Xử lý | Bằng chứng |
|---|---|---|---|---|
| 1 | Quan trọng | Quản trị hồ sơ nhập giấy phép của công ty khác (menu "Đổi cấu hình công ty…") tạo được công ty mới mà không qua xác thực Windows (`company.add`) | Bắt buộc `authorizeInstall('company.add')` ở cả đường nhập giấy phép và đường khởi động | `test-template-refresh.js` (đỏ khi bỏ kiểm tra) |
| 2 | Quan trọng | Xác thực quản trị bản cài có thể từ chối đúng mật khẩu Windows do tên `MAY\nguoidung` chưa được tách | Tách tên/domain trong `InstallAuth.CheckLogon` | `test-install-auth-credentials.ps1` (tài khoản Windows thật trên CI; kết quả ghi trong `WINDOWS_ACCEPTANCE_REPORT.md`) |
| 3 | Quan trọng | Manifest sao lưu mồ côi làm hỏng mọi lần sao lưu cùng tên trong ngày | Dùng tên kế tiếp, không xóa gì | `test-backup-binding.js` (đỏ khi bỏ sửa) |
| 4 | Nhỏ | Khóa "chỉ xem" khi hết hạn chặn luôn xem/xuất báo cáo | Cho `report.view`, `report.export` | `test-template-refresh.js` |
| 5 | Nhỏ | Lỗi đọc giấy phép tạm thời khóa phiên vĩnh viễn | Kiểm lại một lần; khóa tự mở khi kiểm tra đạt | `test-template-refresh.js` |
| 6 | Nhỏ | Gia hạn: helper lỗi sau khi đã thay giấy phép bị báo lỗi, cấu hình lệch giấy phép | Để file giấy phép quyết định (journal), coi là đã gia hạn | `test-renewal.js`, `test-template-refresh.js` |
| 7 | Nhỏ | Cổng khôi phục chọn file: kết quả xác minh của file cũ áp cho file mới chọn | Gắn kết quả với đúng file | `test-restore-gate.mjs` (đỏ khi bỏ sửa) |
| 8 | Nhỏ | Chọn thư mục sao lưu ghi vào danh mục trước khi kiểm tra xong | Ghi danh mục sau cùng, hoàn tác khi lỗi | `test-backup-folder.js` |
| 9 | Nhỏ | Khóa danh mục công ty: nhả khóa của tiến trình khác; chiếm khóa cũ có thể đua | Khóa mang mã riêng, chỉ nhả khóa của mình, chiếm khóa bằng đổi tên | `test-registry.js` (đỏ khi bỏ sửa); chưa có test đua tiến trình |
| 10 | **Quan trọng** | HAKR1 (giao thức chưa được phê duyệt) chạy được trong bản production: helper production dùng HAKR1 và issuer MoiApp ký `HAKR1 (yêu cầu)` | Production dùng lại đường khôi phục 2.6.1 (`RecoverPasswordLegacy`); HAKR1 chỉ khi `policy.qa`; issuer mặc định từ chối `HAKR1 (yêu cầu)` (chỉ mở bằng `?recoveryDraft=test` cho kiểm thử); `install_admin`/`sidHash` đã bỏ | `test-license-admin-moiapp.mjs` (issuer mặc định từ chối), CI biên dịch helper production, lệnh QA mã 2 |

## 3. Kiểm soát đã có (tóm tắt)
- **Dữ liệu:** registry v2 (UUID `databaseId`, tombstone, last-known-good, ghi nguyên tử, khóa tệp), journal giao dịch tạo/gỡ/đăng ký lại/gia hạn, fail closed khi hỏng.
- **Tài khoản:** mật khẩu scrypt, khóa tạm bền sau 5 lần sai, bảo vệ quản trị viên cuối, nâng cấp từ bản v1 có sao lưu `.v1.bak`.
- **Giấy phép:** chữ ký Ed25519 ghim khóa công khai, DPAPI, kiểm tra trong phiên (5 phút), cảnh báo hết hạn, đồng hồ chống lùi (mã thoát 32).
- **Khôi phục mật khẩu (HAKR1, chỉ bản QA — chưa duyệt, không chạy trong production):** miền chữ ký riêng, mục đích + phạm vi + bản cài + thiết bị được ký, hạn 15 phút do issuer ký, một lần, journal chịu mất điện, nhập lại mật khẩu khóa ở issuer (xem `HAK_RECOVERY_PROTOCOL_DRAFT_V1.0.md`, `LICENSE_PROTOCOL_COMPATIBILITY.md`).
- **Sao lưu:** manifest SHA-256, từ chối khác sản phẩm/MST, bản cũ thiếu manifest cần xác nhận rõ.
- **Ứng dụng Electron:** cờ bảo mật Electron kiểm tra ở CI; CSP cấm iframe/đối tượng; bản QA và production tách biệt (lệnh QA trả mã 2 ở bản production, kiểm tra trong CI).
- **Chuỗi cung ứng:** `npm audit --audit-level=high` đạt; `cross-spawn` nâng 7.1.2 (chỉ lockfile).

## 4. Rủi ro còn lại
1. Hộp thoại mật khẩu Windows (CredUI) hiện ra thật chưa được thử tay; test CI dùng tài khoản thật cho phần xác thực nhưng không mô phỏng cửa sổ CredUI.
2. Bước chiếm khóa danh mục cũ chưa có test đua tiến trình.
3. Bản dựng chưa ký Authenticode; SmartScreen có thể cảnh báo.
4. Giao thức khôi phục HAKR1 **chưa có phê duyệt chính thức** của chủ dự án nên bị chặn khỏi production (xem phát hiện 10); production còn dùng khôi phục bằng HAKA4 kích hoạt của 2.6.1, cần quyết định chuyển tiếp; giới hạn 5 lần xác minh sai (Q7) chưa làm.
5. Danh mục app của issuer (`approvedProducts`): ngày 20/12/2026 chủ dự án xác nhận thêm Kho dăm keo, Lương, VC_NB (`dgvc`), VC_HHH (`vccost`) và FSC HAKQN (`hakqn`), cùng Báo cáo ngày và Xuất hàng là 7 app.
6. Gỡ/đăng ký lại hồ sơ công ty chưa có nút trên giao diện (mã đã có test).

## 5. Rà soát theo nhóm mã (cây Git `docs/evidence/SOURCE_INVENTORY.json`)
| Nhóm | Số tệp | Đã rà soát | Kết luận |
|---|---|---|---|
| `desktop-app/` (Electron: main, preload, registry, journal, authz, audit, backup, renewal, workspaces) | 28 | Toàn bộ, bằng code-review và test | Phát hiện 1, 3, 4–9 đã xử lý; còn rủi ro mục 4.2 |
| `desktop-app/licensing/` (C#: giấy phép, tài khoản, Install Admin, hộp thoại, HAKR1) | 18 | Toàn bộ | Phát hiện 2, 10 đã xử lý; HAKR1 chặn khỏi production |
| `app/` (web: báo cáo, thu mua, phiếu cân, khoản vay…) | 86 | Chỉ phần liên quan lưu trữ/khóa ghi/xuất; **không đổi công thức nghiệp vụ** | Business regression 60/60 và golden export; chưa rà soát từng màn hình |
| `desktop-app/tests/`, `app/tests/` | 101 | Dùng làm bằng chứng | Có kiểm đột biến cho các sửa trọng yếu |
| `.github/` | 2 | CI 4 job + Release installer | `Release installer` chỉ chạy `publish=false` |
