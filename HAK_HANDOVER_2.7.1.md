# BIÊN BẢN BÀN GIAO — HOÀN TẤT HAK_BAOCAONGAY 2.7.1

Lập ngày 2026-12-06. Chỉ ghi các kết quả đã được xác minh trực tiếp trên CI hoặc bằng test cục bộ; phần chưa chạy được ghi rõ là chưa chạy.

## 1. Trạng thái tại thời điểm bàn giao
- Repository: `saoluucvhak-pixel/HAK_BAOCAONGAY`. Nhánh: `claude/acceptance-docs` (PR #41, Issue #36).
- Mã nguồn đã **9/9 job xanh** trên SHA `33290a8` ([CI 47652994246](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/actions/runs/47652994246)): `desktop-backup-key-export` 32/32 ca (BKX-00..31), `desktop-backup-key-roles` 9/9 ca; không FAIL/NOT_RUN. Các commit sau đó chỉ là tài liệu (hồ sơ nghiệm thu, biên bản).
- Phiên bản, Product ID, App ID, khóa công khai, HAK V4 giữ nguyên. Recovery `HAKR1`/`HAKRA1` production TẮT. Chưa merge `main`, chưa tag, chưa ký, chưa publish.

## 2. Các thay đổi trong phiên này (theo thứ tự)
| Commit | Nội dung | Loại |
|---|---|---|
| `4727ec6` | Robot BKX tìm process helper bằng `HAK-License*` (app đã cài chạy `HAK-License-runtime.exe`) | Harness |
| `7f04e07` | `runLicense`: `prompt-text` và `choose-removed` là lệnh tương tác (trước đó bị ẩn cửa sổ và kill sau 45 giây, người dùng không thấy hộp nhập mật khẩu khóa sao lưu và hộp "Gỡ công ty") | **Sản phẩm** |
| `abd2eb7` | Hộp thoại helper có trần 10 phút (`HELPER_DIALOG_CAP_MS`), mọi helper còn sống bị dừng khi app thoát (`stopLiveHelpers`); test hồi quy `desktop-app/tests/test-helper-dialogs.js` (đã vào `ci.yml`) | **Sản phẩm** + test |
| `fc0de0f` | `scripts/check-acceptance-counts.mjs`: đếm trạng thái tiêu chí ma trận, so với Tổng kết/Dossier | Công cụ |
| `f2a0cd1` | Thêm BKX-26..31 (nhập sai mật khẩu, hủy khi nhập, trả lời sau 50 giây, đóng app khi hộp mở, dừng đột ngột helper, không rò rỉ) | Test |
| `fdbfa2f` | Robot bấm nút bằng `PostMessage` (bất đồng bộ) — làm hỏng nút WinForms (Q02) | Harness (một phần đã hoàn nguyên) |
| `975c1e5` | `SendMessage` đồng bộ cho nút WinForms; `PostMessage` chỉ cho hộp thoại file native; thêm sự kiện `toplevel` để chẩn đoán | Harness |
| `b8ba5ac` | `Find-Nested` tìm hộp con trong cây UIA cửa sổ chính; `Handle-StepUp` chờ hộp đóng hẳn sau Hủy | Harness |
| `9442db5` | Nút hộp con Windows có id `CommandButton_N`; `Handle-StepUp` đọc lại tệp điều khiển mỗi vòng | Harness |
| `33290a8` | `Find-Nested` phân biệt hộp con bằng handle cửa sổ (Windows đặt tiêu đề hộp báo lỗi trùng tiêu đề hộp Lưu) → **9/9 xanh** | Harness |

## 3. Kết quả CI đã xác minh
- **`7f04e07`** (job BKX export `146045320706`): BKX-00..10 và 15..25 đạt trên Windows thật, gồm hộp mật khẩu xuất/nhập khóa, mật khẩu không khớp/quá ngắn, xuất thành công, giải mã đúng, khóa bị sửa bị từ chối, không rò rỉ. BKX-11..14 quá hạn do lỗi robot (xem 4).
- **`desktop-backup-key-roles`** đạt trên `7f04e07` và `f2a0cd1`.
- **`fdbfa2f`** (export `146059050667`): 30 ca đạt; BKX-12, 13 và **BKX-26..31 đạt**; chỉ BKX-11 và BKX-14 fail. Roles (`146059050689`): chỉ Q02 fail.
- **`975c1e5`** (export `146066884660`, roles `146066884589`): export vẫn 30 đạt, BKX-11/14 fail; roles Q02 fail. Bảy job còn lại đạt.
- `b8ba5ac`: roles Q02 đạt, Q03 fail (hàng đợi step-up cũ). `9442db5`: 8/9, roles 9/9, export 31/32 (chỉ BKX-14).
- **`33290a8` (run 47652994246): 9/9 job xanh**, export 32/32, roles 9/9.
- Local: `test-helper-dialogs`, `test-workspaces`, `test-company-change`, `test-template-refresh` đạt.

## 4. Lỗi đã tìm thấy
**Lỗi sản phẩm (đã sửa):** hộp thoại `prompt-text`/`choose-removed` của helper bị ẩn và kill sau 45 giây → xuất/nhập khóa sao lưu và gỡ công ty không dùng được. Đã sửa ở `7f04e07`/`abd2eb7`.

**Lỗi harness (đã sửa, chờ xác nhận CI):**
- `Get-Process -Name HAK-License` không khớp `HAK-License-runtime`.
- `SendMessage(BM_CLICK)` đồng bộ treo robot khi nút mở hộp con (ghi đè, đường dẫn sai).
- `Find-Nested` bỏ sót hộp con nằm trong cây cửa sổ chính (BKX-11: số hộp ghi đè = 0; BKX-14: số hộp con = 0).
- Q02: hộp "Xác nhận quản trị" còn tồn tại thoáng chốc sau Hủy, robot lấy nhầm hành động (`stepup unexpected index=1`).

## 5. Việc còn lại (theo thứ tự)
1. **(Đã xong)** Đọc kết quả `33290a8`: 9/9 xanh. Cách đọc log khi cần: lấy id job bằng `gh api "repos/saoluucvhak-pixel/HAK_BAOCAONGAY/commits/b8ba5ac/check-runs?per_page=100"`, rồi `gh api repos/saoluucvhak-pixel/HAK_BAOCAONGAY/actions/jobs/<id>/logs > file` và lọc `BKX-.. PASS|FAIL|NOT_RUN`. Tải artifact bị proxy chặn; log job đọc được (log job đang chạy chưa đọc được). Nếu BKX-11/14 còn fail, đọc sự kiện `toplevel`/`nested` trong robot.log để biết hộp con thật là cửa sổ nào rồi sửa `Find-Nested`.
2. **Hồ sơ đã được cập nhật (06/12/2026)** theo SHA `33290a8`: dossier dòng 4 (PASS 72/PARTIAL 109/NOT_RUN 16/N/A 13, script đếm báo không lệch), ghi chú SHA/CI/BKX ở dossier, ma trận (G4), progress, conformance, manifest (`latestGreenCiSha`), changelog, `docs/BAO_CAO_DANH_MUC_NUT_XUAT.md` (mục 43). **Chưa nâng PASS dòng ma trận nào.** Còn lại (không nâng PASS khi thiếu bằng chứng):
   - `HAK_KCS_DOSSIER.md` dòng 4: đổi thành `PASS 72, PARTIAL 109, NOT_RUN 16, N/A 13` (210 tiêu chí; `APP-01` PARTIAL tính riêng). Số hiện ghi (PASS 75, PARTIAL 104, BLOCKED 2) lệch bảng. Kiểm bằng `node scripts/check-acceptance-counts.mjs .`.
   - SHA/CI đầu trang còn ghim `6f94dcd`, `4dc5968`, CI `47086141735`, `560f688`: `HAK_ACCEPTANCE_MATRIX.md` (dòng 5, 22, 23, 85, 194, 244, 252, 257), `HAK_KCS_DOSSIER.md` (4, 25, 33–35), `HAK_PROGRESS.md` (5, 13), `HAK_CONFORMANCE_REPORT.md` (5), `HAK_IMPLEMENTATION_MANIFEST.json` (8, 10, 15, 263–267).
   - Ghi bằng chứng BKX vào ma trận: dòng 303 (BC-R06), 322, 82 (TC-46); rà lại dòng 58, 59 (TC-22/23) và 306 (BC-R09) đang ghi "chưa có giao diện gỡ/đăng ký lại/gia hạn từ Launcher" trong khi mã đã có.
   - `docs/BAO_CAO_DANH_MUC_NUT_XUAT.md`: đồng bộ catalog 41 mục (thiếu `thtt.xlsx`/`thtt.pdf`; mục 27, 32 ghi `[CHƯA]` dù catalog đã có; lệch số dòng `will-download` 223 và `showSaveDialog` 489; mục 43 theo kết quả BKX).
   - Cập nhật `CHANGELOG.md`, `BUILD_INFO`, `SHA256SUMS`, Gate G0–G5 theo SHA cuối.
3. **Ứng viên cuối:** [release-installer run 47976423143](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/actions/runs/47976423143) (job 147174803359), nguồn `47dfbc4`, CI 9/9 xanh run 47973963767, SHA-256 EXE `ea2b49e9ff41d1e78413466d07805d790d16b03f92dd5d47bfd014446bc97f90`. EXE trước (run 47665588252, nguồn `487c11b`, `7d8eb173…`) chỉ là lịch sử: mã sản phẩm đã đổi ở `Program.cs` (`DetachOwnConsole`, sửa hộp thoại bị cửa sổ console/Terminal của helper che) nên đã dựng lại. Chưa chạy nâng cấp 2.7.0→2.7.1 (cần bản 2.7.0 kích hoạt qua kênh chủ sở hữu).
4. **Trạng thái (cập nhật 07/12/2026):** đã có bằng chứng CI cho Repair, cài đè, gỡ→cài lại, Setup bị dừng trước/giữa lúc chép, cài lại 2.7.0 đè lên 2.7.1 (QA), A→B→C→A, KCS độc lập (kcs-final-review-1..4). **Chưa có:** nâng cấp từ 2.7.0 production đã kích hoạt trên EXE cuối (TC-66, RC-59 BLOCKED; BC-30 PARTIAL), rollback tự động, chữ ký KCS của người, Authenticode.
5. **Giới hạn đã biết của BKX-29:** `before-quit` bị chặn khi còn tác vụ nên ca này chứng minh đường thoát thật an toàn (không mồ côi tiến trình), chưa kiểm riêng `stopLiveHelpers`. BKX-29 chưa so sánh dữ liệu nghiệp vụ hay tệp tài khoản, chỉ kiểm gián tiếp.

## 6. Quyền và ràng buộc
- **Chủ sở hữu đã cho phép tự quyết:** sửa code sản phẩm khi kiểm thử phát hiện lỗi, sửa test/harness/workflow/tài liệu, commit, push, chạy lại CI trên nhánh này, giao việc cho agent con. Không giảm assertion, không bỏ test, không dùng retry che lỗi.
- **Phải hỏi chủ sở hữu:** đổi kiến trúc, chính sách, công thức nghiệp vụ, quyền hạn, ngoại lệ; mọi bước phát hành.
- **Cấm:** đổi phiên bản, merge `main`, tag, ký, publish; force-push, reset nhánh, tạo nhánh/PR trùng PR #41; để lộ `HAK4`, `HAKA4`, file giấy phép, khóa riêng, mật khẩu hay khóa sao lưu trong log/artifact.
- Chỉ báo PASS cho SHA và kết quả đã kiểm chứng trực tiếp; bằng chứng của các SHA trước `7f04e07` không thay thế được cho SHA cuối.

## 7. Ghi chú môi trường
- Không có `dotnet`, Windows hay PowerShell trong container: C# và `.ps1` chỉ kiểm được trên Windows CI.
- Chỉ dùng `gh api` (REST); `gh pr`/`gh issue`/GraphQL bị từ chối. `ci.yml` không có `concurrency` nên push mới không hủy run cũ.
- Hai agent con tạo worktree tại `.claude/worktrees/` (đã loại khỏi theo dõi bằng `.git/info/exclude`); không commit thư mục này.
- Lịch hẹn (`send_later`) gắn với session cũ và sẽ không đến tay agent mới; agent mới phải tự kiểm tra CI.
