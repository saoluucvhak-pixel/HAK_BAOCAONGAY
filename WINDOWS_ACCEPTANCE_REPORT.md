# WINDOWS_ACCEPTANCE_REPORT — Bộ cài Báo cáo ngày HAK 2.7.0

## Vòng 3 — SHA `d8c56a4` (PR #40; CI 6 job xanh trên `9398a4a`)
- Runner Windows (Electron thật + helper C# thật + UI Automation): E2E 3 công ty A→B→C→A; E2E vai trò Single/Admin/Entry/View (đăng nhập thật); UIA màn chọn công ty (hạn, chế độ, tìm kiếm, nút); RC-57 (HTML cấp phép chính thức → verifier C#); `keep-license` nhiều công ty; khôi phục mật khẩu QA; cập nhật giữ giấy phép (băm không đổi).
- Nâng cấp: từ 1.0.0 (thật), nguồn 2.6.1 production-mode (khóa thử), cài đè/gỡ/cài lại giữ dữ liệu và giấy phép. Bộ cài 2.7.0 đã công bố: CI tải artifact và kiểm SHA-256 `3f37a64a…298c`, không có lệnh QA.
- Chưa: nâng cấp từ bộ cài 2.7.0 thật (BLOCKED — cần phê duyệt ký bằng khóa HAK chính thức), Repair, cập nhật khi đang ghi dữ liệu, cài gián đoạn/rollback. Chưa có bộ cài ứng viên dựng từ main sau 2.7.0.

---
_Phần dưới là lịch sử các vòng trước; số liệu và SHA trong đó có thể đã lỗi thời. Trạng thái hiện hành là phần ngay trên._

Chỉ ghi điều **đã chạy**. Mọi kết quả dưới đây là từ runner Windows của GitHub Actions (CI), **không phải thử tay**. Mục chưa chạy ghi rõ.

## 1. Bản dựng
| Mục | Giá trị |
|---|---|
| Phiên bản package | 2.7.0 (production hiện hành là 2.6.1, tag `installer-v2.6.1-27.1`); chưa tag, chưa phát hành |
| Quy trình | `Release installer`, `publish = false` (chỉ tạo artifact, không release/tag) |
| Chữ ký | Chưa ký Authenticode (`NotSigned`); Windows Defender trên runner: không phát hiện |
| Cờ Electron | Đạt (`verify-fuses`) |
| Nguồn gốc bản dựng | Có chứng thực build provenance cho file Setup |
| Bộ cài đã dựng để thử | **2.7.0, HAKR1 chặn khỏi production** từ `f4d4354`, run `46810449434`, SHA-256 `19bdf91cd448fc55b97f9d042a04cc3e2bae6f21f3f3fad870101143522e0e1f`; CI xanh cả 4 job trên commit này. Xem `BUILD_INFO.json`. Bản `5bdc3ab` (`9688024d…`) không còn dùng |

## 2. Kiểm thử đã chạy trên Windows (job `desktop-upgrade-tests`, `desktop-windows-tests`)

| # | Kiểm tra | Kết quả | Test |
|---|---|---|---|
| 1 | Biên dịch helper C# bản production, lệnh QA không tồn tại (mã 2), `HAK_QA_INSTALL_AUTH` không bỏ qua xác thực | Đạt | bước "Compile the license helper…" trong CI |
| 2 | Cài bộ cài 1.0.0 bản gốc, tạo dữ liệu qua giao diện | Đạt | `windows-installer-upgrade.mjs` |
| 3 | Từ chối cài khi thiếu/sai phản hồi cấp phép | Đạt | như trên |
| 4 | Cài đè cùng thư mục, mở báo cáo offline | Đạt | như trên |
| 5 | Khôi phục bản sao 1.0.0 vào kho khoản vay trống; bị chặn khi xác thực quản trị bản cài không qua | Đạt | như trên |
| 6 | Gỡ cài đặt giữ nguyên dữ liệu và giấy phép | Đạt | như trên |
| 7 | Cài lại sau khi gỡ cần phê duyệt mới; dữ liệu và giấy phép cũ giữ | Đạt | như trên |
| 8 | Setup tương tác hiện cửa sổ kích hoạt, hủy thì thoát mã 31 | Đạt | `test-installer-activation-window.ps1` |
| 9 | **Khôi phục mật khẩu HAKR1 (chỉ bản QA, giao thức chưa duyệt)** qua helper QA thật: vector chéo Node↔C# (mã hóa chuẩn tắc, chữ ký miền `hak-recovery-v1`); từ chối khóa lạ, payload bị sửa, phản hồi trống, mã HAKA4 dán nhầm, dùng chéo mục đích, sai MST, sai cơ sở dữ liệu, sai bản cài, yêu cầu bị thay, hết hạn, mật khẩu quá ngắn; đặt lại hợp lệ `company_admin`; yêu cầu `install_admin` bị từ chối; dùng lại bị từ chối; **mất điện tại 4 điểm** (`after-journal`, `after-committing`, `after-account`, `after-consume`) nhất quán sau khi khởi động lại | Đạt (CI `c5d0365`) | `test-password-recovery.mjs` |
| 10 | **Hộp thoại đăng nhập thật:** đủ điều khiển, nằm trong cửa sổ, không đè nhau; sai mật khẩu giữ lại, đúng mật khẩu thoát mã 0 với vai trò quản trị | Đạt | `test-dialogs-ui.ps1` (UI Automation) |
| 11 | **(Bản QA)** Liên kết khôi phục mở đúng cửa sổ; mã yêu cầu `HAKR1 (yêu cầu)` mang `company_admin`; không có liên kết Install Admin, có `request`, `install`, `createdAt`, `scope` (tài khoản, MST, cơ sở dữ liệu) | Đạt (CI `c5d0365`) | như trên |
| 12 | Không có liên kết khôi phục Install Admin (Windows Authentication) | Đạt |
| 12b | **Hộp thoại CredUI (Windows Security) thật**, điều khiển bằng UI Automation: đúng mật khẩu → 0; Hủy → 1; sai rồi Hủy → 1; sai nhiều lần → 1; sai một lần rồi đúng → 0 | Đạt (CI `ead82ff`) | `test-credui.ps1` | như trên |
| 13 | **Xác thực quản trị cài đặt với tài khoản Windows thật** (tài khoản cục bộ tạm, chạy dưới chính tài khoản đó): chấp nhận `MAY\tên`, `tên`, `tên` + domain máy, `.\tên`; từ chối sai mật khẩu, mật khẩu trống, tên không tồn tại, đúng mật khẩu nhưng là tài khoản khác | Đạt | `test-install-auth-credentials.ps1` |
| 15 | **License Center V2.0 RC1 ↔ verifier C# thật** với khóa giả lập: kích hoạt hợp lệ chấp nhận; sai máy, sai khóa, file bị sửa bị từ chối; RC1 từ chối ngày quá khứ, sản phẩm ngoài danh mục, `HAKR1 (yêu cầu)` | Đạt (CI `34132c6` trở đi) | `test-license-center-rc1.mjs` |
| 18 | **Bộ cài PRODUCTION-MODE (khóa ghim thử) cài bằng giao diện thật:** cửa sổ kích hoạt HAK (nhập phản hồi, chọn `.haksetup`), chọn chế độ sử dụng, trình cài NSIS; giấy phép hợp lệ; gỡ cài đặt giữ giấy phép/dữ liệu; cài lại cần phê duyệt mới | Đạt (CI `3c01900`) | `test-production-install.ps1` |
| 17 | **Nâng cấp từ nguồn production 2.6.1 (QA tương đương, cùng khóa thử) lên candidate:** cài có giấy phép, tạo dữ liệu qua giao diện, cài đè; số liệu báo cáo, khoản vay, toàn bộ file sao lưu GIỐNG NHAU; cấu hình/MST/giấy phép giữ nguyên | Đạt (CI `bb6fc52`) — không phải bộ cài production ký bằng khóa HAK thật | `windows-production-equivalent-upgrade.mjs` |
| 16 | **Production không chạy HAKR1:** helper production dùng `RecoverPasswordLegacy`; issuer mặc định từ chối `HAKR1 (yêu cầu)` (`?recoveryDraft=test` chỉ để kiểm thử) | Đạt: biên dịch production + test issuer (CI `05d41f4`); không có test giao diện cho đường khôi phục 2.6.1 trong production | `test-license-admin-moiapp.mjs`, bước biên dịch helper |
| 14 | Kiểm chứng tài khoản/sổ tài khoản C# (AccountStoreTests, ClockGuardTests) | Đạt | job `desktop-windows-tests` |

## 3. Chưa chạy hoặc chưa đạt được

| Mục | Tình trạng | Lý do |
|---|---|---|
| Hộp thoại CredUI: nhập tay bằng người thật | NOT_RUN | CredUI đã được điều khiển tự động (dòng 12b); còn thiếu thử tay với bàn phím/UX thật |
| Nâng cấp từ BỘ CÀI production 2.6.1 (`installer-v2.6.1-27.1`, ký bằng khóa HAK thật) | **BLOCKED** (đã có phương án QA tương đương xanh, dòng 17) | Bản đó đòi giấy phép ký bằng khóa HAK thật; không có trong CI. Chỉ có nâng cấp từ 1.0.0 (không có cổng giấy phép) |
| Kiểm chứng số liệu nghiệp vụ trước/sau nâng cấp trên cùng dữ liệu (BC-30) | BLOCKED | Như trên |
| Nhiều công ty trong Electron thật (BC-02, 03, 27) | NOT_RUN | Chưa có test mở hai hồ sơ |
| Sửa chữa (repair) bộ cài | NOT_RUN | Chưa khảo sát chế độ sửa của bộ cài NSIS hiện tại |
| Từ chối nâng cấp khi ứng dụng đang ghi dữ liệu | NOT_RUN | Chưa có test |
| Bộ cài ký số, SmartScreen | NOT_RUN | Chưa có chứng chỉ ký; quyền ký chưa được giao |
| Thử tay trên Windows sạch theo `E2E_3_CONG_TY.md` | NOT_RUN | Cần chủ dự án |
| Quét artifact production riêng cho khóa thử | PARTIAL | Bản dựng phát hành dùng khóa công khai trong repo; test #1 chứng minh lệnh QA không tồn tại ở bản production. Chưa có quét nhị phân tìm khóa thử |

## 4. Kết luận
Bộ cài **chưa đủ điều kiện nghiệm thu G3** (bộ cài, nâng cấp, QA/production): còn BLOCKED nâng cấp từ production 2.6.1 và chưa thử tay. Phần có thể tự động hóa trên Windows đã đạt như bảng trên.

## Bản phát hành 2.7.0 (installer-v2.7.0-44.1)

- Bản phát hành: https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/releases/tag/installer-v2.7.0-44.1 (run 46821031127, từ main `2715777`).
- `Bao.cao.ngay.Setup.2.7.0.exe` SHA-256: `3f37a64acf3abe185bf26868c0841c8c51ed97c696aec212ca3f182ea5bd298c`.
- Chữ ký Authenticode: **NotSigned** (chưa có chứng thư số). Windows SmartScreen có thể cảnh báo; kiểm tra bằng SHA-256 ở trên và build provenance. Microsoft Defender: không phát hiện.
- Bản phát hành dùng khóa công khai HAK chính thức (`HAK-PublicKey.jwk`), `qa:false`, HAKR1/HAKRA1 không chạy (production giữ khôi phục 2.6.1). Kiểm tra tĩnh: `desktop-app/tests/test-qa-prod-separation.mjs` (CI).
- Không có Agent KCS độc lập: thay bằng code review, kiểm thử hồi quy và kiểm thử tự động bổ sung; không coi đây là kết quả KCS độc lập.
- HTML quản trị: `quan-tri-v2.7.0-44.1` (bản nháp). Bản kế tiếp đính kèm thêm `HAK-CapPhep-MoiApp.html`; việc xuất bản cần chủ sở hữu cho phép.
