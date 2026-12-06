# Audit nhóm B - đề xuất trạng thái tiêu chí

Cơ sở: CI run 47652994246, SHA 33290a8, 9/9 xanh; nhánh gốc `claude/acceptance-docs` (candidate 2.7.1).
Không sửa `HAK_ACCEPTANCE_MATRIX.md`. Cột "đề xuất" là đề xuất cho người giữ ma trận.
Test mới viết trong đợt này CHƯA có run CI: các dòng phụ thuộc chúng ghi "chờ CI xanh".

| ID | Hiện tại | Đề xuất | Bằng chứng | Giới hạn |
|---|---|---|---|---|
| TC-38 | PARTIAL | Giữ PARTIAL | Launcher nhánh chọn thư mục xem `main.js` `pickWorkspaceSync`/`runLauncherAction`; e2e Windows chưa có | Cần UI Windows thật; không viết test mù. |
| TC-40 | PARTIAL | Giữ PARTIAL | Đã đọc ma trận + code; chưa có assertion trực tiếp mức hàng mô tả | Cần Windows. |
| TC-41 | PARTIAL | PASS khi CI xanh | `desktop-app/tests/test-company-config-matrix.js` (main side, chạy Linux, pass local; thêm vào ci.yml job security + windows); `desktop-app/tests/test-license-company-fields.mjs` (C# helper, bước mới trong job desktop-upgrade-tests) | Test C# chưa chạy thật (cần Windows/DPAPI); chỉ nâng PASS sau khi bước CI xanh. |
| TC-45 | PARTIAL | PASS (mức pipeline báo cáo) | `app/tests/test-partner-mst.mjs` (pass local; tự chạy qua `app/tests/run-all.mjs` trong build-test): có/không cột MST đối tác cho cùng dữ liệu, thân + footer bảng giống nhau, MST chủ không lọt vào thân bảng | Chỉ mức pipeline Chromium, không phải in PDF thật. |
| TC-47 | PARTIAL | PASS mức lớp trang | `app/tests/test-readonly-guard-midsession.mjs` (pass local): guard cài lên trang sống có giao dịch IDB đang mở; ghi mới bị NotAllowedError, giao dịch A complete, B abort, dữ liệu đúng `['A-1','A-2','base-1']`; theme vẫn ghi được; cài lặp OK | Lớp main (`lockRendererWrites` qua executeJavaScript khi hết hạn giữa phiên) chưa có e2e Windows. |
| TC-51 | PARTIAL | Giữ PARTIAL | Đã đọc `AccountStore.cs`; không thay đổi C# | Cần thay đổi C#/Windows; ngoài phạm vi. |
| TC-54 | PARTIAL | PASS (mức QA build) | Ma trận đã lỗi thời so với RC-44/RC-26/RC-27: `test-recovery-qa-gaps.mjs`, `test-password-recovery.mjs` xanh trên CI | HAKR1/HAKRA1 chỉ QA; production OFF. |
| TC-63 | PARTIAL | PASS khi CI xanh | `desktop-app/tests/account-store/CrashReplayTests.cs` (24 lần kill khi migrate, 10 lần khi lockout; v1 khôi phục, `.v1.bak` y hệt, counter không giảm, replay đăng nhập/khoá đúng); gắn vào `Program.cs` | Mới biên dịch trên Linux (0 lỗi), chưa chạy (DPAPI/net48); cần run Windows. |
| TC-65 | PARTIAL | Giữ PARTIAL | Cần e2e Windows | Không thêm test mù. |
| TC-67 | PARTIAL | Giữ PARTIAL | Đã rà code/ma trận | Cần Windows. |
| TC-71 | PARTIAL | PASS theo chính sách chủ sở hữu | Chính sách chủ đã ghi trong ma trận | Cần chủ sở hữu xác nhận. |
| TC-72 | PARTIAL | Giữ PARTIAL | `production-upgrade-flow.ps1 -Rehearsal` chạy 1 kỳ | Chưa có luồng nhiều kỳ; không đổi luồng trong đợt này. |
| BC-02 | PARTIAL | Giữ PARTIAL | `docs/BAO_CAO_DANH_MUC_NUT_XUAT.md` đã đồng bộ; `desktop-app/tests/test-export-catalog.mjs` (tĩnh, pass local, thêm vào ci.yml job desktop-security-tests) | Test tĩnh, không thay cho xuất thật. |
| BC-21 | PARTIAL | Giữ PARTIAL | Như BC-02; rehearsal `xexp` chụp 41 nút | Cần đối chiếu nội dung theo mẫu. |
| BC-23 | PARTIAL | Giữ PARTIAL, làm mới mô tả | Khoảng trống nút xuất còn lại nay đã phủ trong rehearsal (xexp 41 nút, `compare-exports.mjs --dirs --ignore-print-time`) | Chưa so với bản gốc thật. |
| BC-30 | PARTIAL | Giữ PARTIAL, làm mới mô tả | Như BC-23 | Như BC-23. |
| APP-01 | PARTIAL | Giữ PARTIAL, làm mới mô tả | Ma trận ghi 70/70 đã lỗi thời | Cần Windows cho phần còn lại. |
| BC-R09 | PARTIAL | Giữ PARTIAL, làm mới mô tả | Mô tả cần so với Launcher UI thực (`test-launcher-ui.ps1`) | Cần Windows UI. |

## Ghi chú thêm
- `docs/BAO_CAO_DANH_MUC_NUT_XUAT.md`: viết lại thành danh mục 41 nút (thtt.xlsx và thtt.pdf, mục 27/32, phần BKX), gắn nhãn kết quả, sửa số dòng tham chiếu, thêm mục "Đã đưa vào CI" và "Còn thiếu"; ghi chú nút PDF chung của tndn/pnk mở modal mẫu chính thức.
- Lỗi cục bộ có sẵn: `test-company-switch-ui.mjs` (nút không hiển thị) fail trên máy cục bộ, không do thay đổi này; CI xanh.
- Đã có thay đổi `.github/workflows/ci.yml` (không dispatch, không push).
