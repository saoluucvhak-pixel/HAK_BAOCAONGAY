# Rà soát nhóm A (lưu trữ / nhiều công ty / giấy phép) — đề xuất, không sửa ma trận

Nền: nhánh `claude/acceptance-docs` @ 0f35e35; log CI tham chiếu: run 47652994246 (SHA 33290a8, 9/9 xanh) và job installer của run 47654754897.
Quy ước: "đề xuất PASS" chỉ khi có assertion trực tiếp đã chạy xanh. Test mới viết trong đợt này **chưa chạy trên CI** trừ khi ghi rõ "đã chạy cục bộ"; mục dựa vào chúng chỉ là "PASS có điều kiện" hoặc giữ PARTIAL.
Không đổi mã sản phẩm. Không push, không dispatch CI.

## Bảng kết quả

| ID | Hiện tại | Đề xuất | Bằng chứng | Giới hạn còn lại |
|---|---|---|---|---|
| TC-02 | PARTIAL | PARTIAL (PASS có điều kiện) | `desktop-app/tests/test-storage-remove-reattach.js` (mới, chạy cục bộ OK): mô phỏng đường RENEW của Launcher, `assertCompatible` giấy phép B vào A trả MST_MISMATCH, abort, mọi byte giữ nguyên | Chưa chạy HAKA4 thật của B nạp vào A qua helper C# |
| TC-04 | PARTIAL | PARTIAL | `app/tests/e2e-roles.mjs` bước 5b mới (S và M mở/ghi bình thường sau khi E hết hạn); công ty EXPIRING bị khóa ghi đã có sẵn | 5b chưa chạy (cần Windows CI) |
| TC-05 | PARTIAL | PARTIAL | ClockGuard là mốc chung toàn máy `license/clock.json`; C# ClockGuardTests (win.log ~263), RC-26 `test-recovery-qa-gaps.mjs` (upg.log ~559) | Không có e2e "lùi đồng hồ ở A rồi mở B"; xóa file mốc không bị phát hiện (chủ sở hữu đã chấp nhận) |
| TC-06 | PARTIAL | PARTIAL | MST_MISMATCH qua `assertCompatible`; kiểm sản phẩm do helper C# | Kiểm sản phẩm ở phía C# chưa có assertion trực tiếp với giấy phép sản phẩm khác |
| TC-07 | PARTIAL | PASS (kèm lưu ý) | `test-renewal.js` ~81: giữ nguyên byte giấy phép cũ khi abort; `test-template-refresh.js` ~728-749: commit lỗi thì config không đổi, journal FAILED | Helper C# được mock trong các test Node này |
| TC-11 | PARTIAL | PASS | e2e Electron thật chặn khôi phục sao lưu A vào B (dữ liệu B không đổi) và chấp nhận vào A (upg.log ~480) | — |
| TC-12 | PARTIAL | PARTIAL | `test-backup-binding.js` (Node): PRODUCT_MISMATCH, SCHEMA_INCOMPATIBLE, BACKUP_INVALID; khối 3b mới trong `e2e-three-companies.mjs` | Khối Electron 3b chưa chạy CI |
| TC-13 | PARTIAL | PARTIAL | `test-journal.js` (21 ca), `test-storage-journal-faults.js` (CREATE 68, RELINK 36, REMOVE 23, RENEW 43, BIND 38 điểm), mới `test-storage-sigkill-sweep.js` (SIGKILL tiến trình thật: CREATE 72/72, REMOVE 38/38, REATTACH 38/38; chạy cục bộ) | Mất điện vật lý / lỗi thiết bị Windows không kiểm được |
| TC-16 | PARTIAL | PARTIAL | `test-storage-switch-sequence.js`, e2e-three-companies A→B→C→A, test Chromium hai trang tranh nhau | Chưa có khôi phục commit qua nhiều tiến trình Electron |
| TC-17 | PARTIAL | PARTIAL (PASS nếu chủ chấp nhận) | "Ở lại để lưu"/"Bỏ thay đổi"/"Ở lại": Electron thật phủ "Ở lại"; "Bỏ" chỉ test với dialog mock trên main.js thật | Không có tự động lưu (quyết định của chủ) |
| TC-18 | PARTIAL | PARTIAL | `test-storage-drive-removal.js` (3 pha prepare/missing/back; chạy cục bộ bằng đổi tên thư mục), `test-storage-vhd.ps1` + bước CI mới (VHD diskpart) | Bước VHD chưa chạy, chưa parse được PowerShell tại chỗ |
| TC-19 | PARTIAL | PARTIAL | `test-storage-real-enospc.js`: ENOSPC thật trên tmpfs (cục bộ OK, `HAK_REQUIRE_REAL_ENOSPC=1`); thêm đường volume nhỏ trên Windows | Chưa chạy CI |
| TC-21 | PARTIAL | PARTIAL | symlink, UNC, ".." đã có trong `test-registry.js`; khối junction/hoa-thường Windows mới | Khối Windows chưa chạy CI |
| TC-22 | PARTIAL | PASS | Giao diện Launcher đã tồn tại (chữ "chưa có giao diện" trong ma trận đã cũ): nút Gỡ/Đã gỡ…/Tìm lại…, `runLauncherAction` REMOVE; `test-launcher-ui.ps1` (upg.log ~722), `test-trusted-surface.js`; `test-storage-remove-reattach.js` | Phần UIA cho hộp nhập MST mới thêm vào `test-launcher-ui.ps1`, chưa chạy CI; `runLauncherAction` chưa có e2e; hồ sơ "default" cũ không gỡ được (không có trong registry) |
| TC-23 | PARTIAL | PASS (có điều kiện) | REREGISTER/reattach + verifyBinding, rollback bằng removeCompany khi binding lỗi; `test-storage-remove-reattach.js` | Hộp "Công ty đã gỡ" (UIA) mới thêm, chưa chạy CI |
| TC-24 | PARTIAL | PASS có điều kiện | e2e: userData/sessionData riêng từng công ty, Local Storage, IndexedDB, cache offline cô lập; `test-no-secret-surface.js` (thư mục tạm luôn xóa, không OAuth) | Test mới chưa chạy CI |
| TC-25 | PARTIAL | PASS | `e2e-three-companies.mjs`: config PhieuCan/DNTT từng công ty, cache offline riêng cho cùng URL, phản hồi trễ của A không lọt sang B (upg.log 480-488); không có OAuth trong mã | — |
| TC-26 | NOT_RUN | PASS | `app/tests/test-excel-template-ab.mjs` (commit bbf27be) chạy xanh ở 33290a8 (build.log ~624): mapping hằng số đóng băng, không có khóa lưu mapping, kết quả A và B giống nhau, mặc định lâm nghiệp tách theo công ty | Ma trận còn ghi NOT_RUN: cần sửa |
| TC-27 | NOT_RUN | PASS | `test-nsis-wx.mjs` chạy ở CI (ci.yml ~250), upg.log ~275 "NSIS log 8 dòng không có cảnh báo"; `build.nsis.warningsAsErrors: true`; installer.log 245-253 | — |
| TC-28 | PARTIAL | PASS có điều kiện | `test-no-secret-surface.js` (argv/-qa/install-auth/log NSIS/thư mục tạm; kiểm đột biến: thêm mật khẩu vào argv thì test fail); `test-production-install.ps1` 207-212 helper production từ chối lệnh QA | Test mới chưa chạy CI; không có log NSIS (không có gì để lộ) |
| TC-30 | PARTIAL | PASS | prodmode.log 699-715 và upg.log 389-390: cài mới, nâng cấp, gỡ cài giữ dữ liệu + giấy phép, cài lại giữ giấy phép không hỏi lại; `test-keep-license.mjs` | Chủ cần xác nhận chính sách giữ giấy phép khi cài lại; Authenticode ngoài tiêu chí; chữ "Chưa có cài lại sau gỡ" trong ma trận đã cũ |
| TC-32 | PARTIAL | PASS | `test-authz.js`, AccountStore C# (Disable cần thông tin đăng nhập), `test-trusted-surface.js` ('account.manage': admin STEP_UP, một lần INSTALL_AUTH), UIA `test-dialogs-ui.ps1`, `test-credui.ps1` | Chỉ còn thiếu kiểm thủ công |
| TC-33 | PARTIAL | PARTIAL | `test-recovery-protocol-draft.mjs` ~114 từ chối accountId bị sửa | QA CLI C# không tạo được yêu cầu cho quản trị viên thứ hai |
| TC-34 | PARTIAL | PARTIAL | Như TC-12 (BACKUP_INVALID, SCHEMA_INCOMPATIBLE) | Khối Electron mới chưa chạy CI |
| TC-35 | PARTIAL | PARTIAL | Hộp xác nhận chỉ được mock | Chưa có kiểm giao diện thật |
| TC-36 | PARTIAL | PARTIAL | `assessLegacyBinding` (`test-company-change`), registry `recovery_required`, khối main.js mới trong `test-template-refresh.js` (cục bộ OK; kiểm sự kiện audit, không mở báo cáo, không hỏi install-auth, MST config không đổi) | Xem phát hiện 1 |
| TC-65 | PARTIAL | PARTIAL | `e2e-roles.mjs` bước 5c mới (S→M(View)→S→M(Admin)→S→M(Entry)) | Chưa chạy |

## Phát hiện

1. **Lỗi sản phẩm (chưa sửa vì không được đổi mã sản phẩm), liên quan TC-36.** Khi từ chối bind MST cho dữ liệu cũ, `showNotice` chỉ xếp thông báo vào `pendingNotice` vì `mainWindow` vẫn null. `confirmCompanyChange` trả `proceed:false`, `authorizeInstalledApp` trả false và `app.quit()` chạy trước `createWindow`. Người dùng không bao giờ thấy lời giải thích "recovery_required". Chỉ có sự kiện audit LEGACY_MST_BIND_REFUSED được ghi.
2. **Tính chất thiết kế.** Sau SIGKILL khi đang giữ khóa registry, lần khởi động kế tiếp nhận DATA_LOCKED (thử lại được) trong tối đa LOCK_STALE_MS = 30 giây; khóa chỉ bị tiếp quản khi cũ hơn 30 giây và pid chủ đã chết. Test SIGKILL lùi mtime của khóa 31 giây thay vì xóa khóa.

## Ma trận cần sửa chữ (đề xuất)

- TC-22/23: bỏ "chưa có giao diện" (Launcher đã có Gỡ / Đã gỡ… / Đăng ký lại / Tìm lại…).
- TC-26: NOT_RUN → có test `test-excel-template-ab.mjs` chạy xanh.
- TC-27: NOT_RUN → `test-nsis-wx.mjs` chạy ở CI.
- TC-30: bỏ "Chưa có cài lại sau gỡ".
- TC-25: có e2e ba công ty trên Electron thật.

## Test và CI thêm trong đợt này (chưa dispatch)

- Mới: `test-storage-remove-reattach.js`, `test-no-secret-surface.js`, `test-storage-real-enospc.js`, `test-storage-sigkill-sweep.js`, `test-storage-drive-removal.js`, `test-storage-vhd.ps1` (trong `desktop-app/tests/`).
- Sửa: `test-registry.js` (junction/hoa-thường), `test-template-refresh.js` (TC-36), `test-launcher-ui.ps1` (phần 2, UIA hộp "Công ty đã gỡ" và hộp nhập MST; viết khi chưa chạy được, tên nút lấy từ `WorkspaceDialogs.cs`, cần theo dõi lần chạy đầu), `app/tests/e2e-roles.mjs` (5b, 5c), `app/tests/e2e-three-companies.mjs` (3b).
- `.github/workflows/ci.yml`: bốn test mới ở desktop-security-tests (đặt `HAK_REQUIRE_REAL_ENOSPC=1`), remove-reattach và bước pwsh VHD ở desktop-storage-windows.
- Chạy cục bộ trên Linux và xanh: các test Node mới, test-fuses, test-journal, test-storage-journal-faults, test-trusted-surface, test-workspaces, test-release-ci. Các phần PowerShell/Windows/Electron chưa chạy.
