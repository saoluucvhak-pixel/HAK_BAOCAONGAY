# Báo cáo khoảng trống STORAGE / Backup-Restore / Đa công ty (PR #41)

Phạm vi: TC-64 và install guard; Backup Manifest V2 + restore journal; đa công ty/UX-01. Dữ liệu thử hoàn toàn giả (MST, databaseId bịa). Báo cáo này CHỈ ĐỀ XUẤT; không đổi trạng thái trong `HAK_ACCEPTANCE_MATRIX.md`.
Máy chạy: Linux, Node v22. Cột "test hiện có" chỉ ghi lệnh đã chạy được hoặc nêu rõ "cần Windows".

| Tiêu chí | Trạng thái ma trận | Test hiện có (đã chạy trên Linux) | Khoảng trống | Việc đã làm lần này |
|---|---|---|---|---|
| TC-64 install guard, hàng rào Setup↔APP | PASS | `node desktop-app/tests/test-setup-fence.js`, `test-registry-lock-processes.js` PASS. `test-install-guard.mjs`, `e2e-roles.mjs`, NSIS: cần Windows (CI) | Logic C# (`install-guard`, `setup-fence acquire`) chỉ chạy trên Windows. Dấu `app-busy.json` do `main.js` ghi chưa có test Node. Chưa có tranh chấp N Setup đồng thời trên lock cũ. | `test-storage-install-fence.js` (Node, PASS) chạy hàm `setBusyMarker` THẬT trích từ main.js. `test-storage-windows-fence-race.mjs` (cần Windows, NOT_RUN). |
| TC-38 hai tiến trình cùng DB | PARTIAL | `test-registry-lock-processes.js`; `app/tests/test-restore-journal.mjs` (hai trang Chromium) PASS | Chưa có hai tiến trình Electron thật. | Không lấp được trên Linux. |
| TC-13/58/48 crash từng pha, journal | PASS/PARTIAL | `test-journal.js` PASS (21 ca lỗi đĩa + crash từng pha) | Chỉ chèn lỗi tại các điểm crash có tên; chưa quét lỗi ở MỌI lần gọi ghi. | `test-storage-journal-faults.js`: quét lỗi ở từng lần gọi ghi của CREATE (68 điểm), RELINK (36), REMOVE (23). |
| BIND_LEGACY_MST / RELINK_COMPANY | (trong TC-13/36/59) | `test-journal.js` các khối RELINK và BIND_LEGACY | BIND_LEGACY chưa quét lỗi theo từng lần ghi. | RELINK đã quét; BIND_LEGACY chưa (xem "Chưa làm"). |
| TC-19 hết dung lượng khi backup/move/restore | PARTIAL | `test-backup-folder.js` (ENOSPC/EIO/EACCES khi ghi file dữ liệu), `test-journal.js`, `test-restore-journal.mjs` (27 ca) PASS | Lỗi ghi MANIFEST và lỗi tạo khóa nguồn gốc chưa có test. Đĩa đầy THẬT: không làm được. | `test-storage-backup-faults.js`: 4 lỗi ghi manifest, lỗi tạo khóa, lỗi đọc khi khôi phục. |
| BC-R06 / BC-DATA01 Manifest V2 | PARTIAL | `test-backup-binding.js` PASS (provenance, sửa trường, v1, khóa ngoài kho) | Khóa hỏng + backup cũ; hạ cấp v2→v1. | Có (xem lỗi/khoảng trống thiết kế bên dưới). |
| TC-11/12/34/35 restore sai công ty/legacy/hỏng | PARTIAL/PASS | `test-backup-binding.js`, `test-multi-company.js`, `app/tests/test-restore-gate.mjs` PASS | Đã đủ ở tầng mã; Electron thật dựa vào `e2e-three-companies.mjs` (CI). | Thêm: backup của B không đọc được ở A, đọc không ghi vào thư mục. |
| BC-R08 / BC-DATA02 giao dịch khôi phục | PASS (Chromium) / NOT_RUN (DATA02) | `app/tests/test-restore-journal.mjs` PASS (cần `app/node_modules` + Chromium, có `npm run build` cho test UI) | Đĩa đầy thật, mất ổ thật, hai tiến trình Electron. Không có retention/staging ở tầng desktop `backup-folder.js` (không tìm thấy mã retention). | Không đổi. |
| TC-16/17/43/60 drain, Lưu/Bỏ/Hủy | PARTIAL/PASS | `test-task-registry.js`, `app/tests/test-renderer-task-guard.mjs`, `test-company-switch-ui.mjs` (sau `npm run build`) PASS | Chuỗi A→B→C→A có tác vụ ghi dở dang chưa có test tầng mã. | `test-storage-switch-sequence.js`. Thiết kế một tiến trình mỗi công ty (relaunch) nên tác vụ cũ không thể ghi sang công ty mới trong cùng tiến trình; test xác nhận qua so sánh băm cây thư mục. |
| TC-65 A→B→C→A qua tiến trình mới | PARTIAL | `app/tests/e2e-three-companies.mjs` (Electron/Windows, CI) | Cần Windows/Electron. | Chỉ bổ sung tầng mã như dòng trên. |
| TC-18 rút ổ dữ liệu | PARTIAL | Mã `main.js` kiểm `DATA_DIR_MISSING` (không tạo dữ liệu trắng); `test-journal.js` kiểm `missing` | Không test được `main.js` (Electron). | Không. |
| TC-21 traversal/symlink/junction/UNC | PARTIAL | `test-registry.js` (symlink Linux) PASS | Junction/UNC/case: cần Windows. | Không. |
| Launcher UIA, native auth, IPC, phiên | PASS/PARTIAL | `test-authz.js`, `test-trusted-surface.js`, `test-preload-guard.js` PASS | UIA (`test-launcher-ui.ps1`) cần Windows. | Không. |

## Kết quả chạy trên Linux (lệnh, dòng tổng kết)

Tất cả chạy trong `desktop-app/tests` (Node v22.23.5) trừ khi nêu khác.
- `node test-setup-fence.js`, `test-registry-lock-processes.js`, `test-journal.js`, `test-backup-binding.js`, `test-backup-folder.js`, `test-registry.js`, `test-company-change.js`, `test-multi-company.js`, `test-task-registry.js`, `test-workspaces.js`, `test-authz.js`, `test-source-validator.js`, `test-trusted-surface.js`, `test-readonly-config.js`, `test-preload-guard.js`, `test-template-refresh.js`, `test-qa-prod-separation.mjs`: tất cả thoát 0.
- `app`: `node tests/test-restore-journal.mjs`, `test-renderer-task-guard.mjs`, `test-restore-gate.mjs`, `test-storage-restore.mjs`, `test-backup-noidb.mjs`, `test-reload-no-duplicates.mjs`, `test-save-failure-ui.mjs`, `test-company-switch-ui.mjs` (sau `npm run build`) PASS.
- Không chạy được trên Linux (cần Windows/CI): `test-install-guard.mjs` (báo "Chỉ dùng trên runner Windows của CI"), `windows-installer-upgrade.mjs`, `e2e-roles.mjs`, `e2e-three-companies.mjs`, `test-launcher-ui.ps1`, các `.ps1`.

## Test mới (đặt tại desktop-app/tests, tên mới)
1. `test-storage-backup-faults.js` — PASS.
2. `test-storage-install-fence.js` — PASS.
3. `test-storage-switch-sequence.js` — PASS.
4. `test-storage-journal-faults.js` — PASS.
5. `test-storage-windows-fence-race.mjs` — NOT_RUN (cần runner Windows; chỉ kiểm cú pháp bằng `node --check`). Lệnh CI cần thêm (sau bước build helper, cùng điều kiện `HAK_QA_LICENSE_DIR` với test-install-guard): `node desktop-app/tests/test-storage-windows-fence-race.mjs`. Các test Linux 1–4 chạy bằng `node desktop-app/tests/<tên>`.

## Cập nhật lần 2 (STORAGE-FIX): đã SỬA MÃ, trạng thái thật sau sửa

Mỗi sửa là một commit riêng kèm hồi quy; các test mới/đã sửa chạy trong CI (job Linux `desktop-security-tests`; test Windows chạy trong job có bước "Race six real Setups").

| # | Lỗi | Sửa | Test (đỏ trên mã cũ, xanh sau sửa) |
|---|---|---|---|
| 1 | Hạ cấp manifest v2→v1: người chỉ có quyền ghi thư mục sao lưu sửa dữ liệu, tính lại hash, đổi `backupFormatVersion=1`, xóa `provenance` thì `read()` ok:true không cần Install Admin | `desktop-app/backup-folder.js`: kho dữ liệu đã có khóa nguồn gốc (`backup-provenance.key` nằm ở userData, ngoài thư mục sao lưu; tạo trước bản v2 đầu tiên, không bị xóa) thì manifest v1 trả `BACKUP_DOWNGRADE`, chỉ đi qua hộp xác nhận + Install Admin (`AUTH_REQUIRED` nếu thiếu). Kho CHƯA từng có v2 vẫn đọc v1 như cũ. Khóa hỏng cũng không mở đường hạ cấp. | `test-storage-backup-faults.js` mục 6/6b (KNOWN_GAP thành assertion); `test-backup-binding.js` cập nhật theo chính sách mới (v1 thật khi kho đã có v2: xác nhận + Install Admin; kho chưa có v2: như cũ). |
| 2 | `SetupFence` (C#) TOCTOU: hai Setup cùng thấy lock cũ, Setup 2 `File.Delete` sau khi Setup 1 đã tạo lock mới thì xóa nhầm lock mới; lock đang bị mở để ghi bị coi là hỏng; tiến trình quyền cao không đọc được `StartTime`/`HasExited` bị coi là đã chết | `licensing/Program.cs`: mutex hệ điều hành tuần tự hóa giành/thu hồi (không tạo được mutex thì vẫn an toàn nhờ `CreateNew`); thu hồi lock cũ bằng đổi tên nguyên tử sang tên duy nhất, đọc lại, chỉ xóa nếu nội dung đúng bản đã xét, nếu khác thì trả về chỗ cũ (không bao giờ xóa lock đã đổi nội dung); lock bị mở = sống; tồn tại nhưng không đọc được thời điểm khởi chạy = sống. | `test-storage-windows-fence-race.mjs` (6 Setup x 8 vòng, kể cả lock cũ) đã XANH trên CI Windows TRƯỚC khi sửa (cửa sổ tranh chấp quá hẹp, test KHÔNG tái hiện được lỗi); lỗi xác định bằng đọc mã. Mở rộng test: pid tái sử dụng, lock rỗng/hỏng, chủ sống không bị thu hồi, không để lại `.stale-*`. |
| 3 | `app-busy.json` và `companies.json.lock` chỉ kiểm pid sống: pid tái sử dụng chặn cài mãi | `main.js` ghi thêm `startMs` vào dấu bận; `install-guard` so thời điểm khởi chạy (dấu cũ không có `startMs` vẫn chặn theo pid, fail closed) | `test-storage-windows-fence-race.mjs` mục 4 (chỉ chạy trên CI Windows) |
| 4 | Lỗi nhả khóa `companies.json.lock`: `rmSync` lỗi làm giao dịch ĐÃ commit ném lỗi và để khóa mang pid+thời điểm khởi chạy của chính tiến trình sống, mọi thao tác sau báo `DATA_LOCKED` đến khi khởi động lại | `registry.js`: `release` không ném lỗi; `acquire` nhận ra khóa mồ côi của chính mình (không nằm trong tập khóa đang giữ thật trong tiến trình) và dọn bằng đổi tên + kiểm lại nội dung. Khóa giữ thật (kể cả registry khác cùng tiến trình) và của tiến trình khác không bị chiếm. | `test-storage-lock-orphan.js` (đỏ trên mã cũ) |
| 5 | BIND_LEGACY_MST: nếu dọn bản chụp lỗi sau CLEANED thì `abortLegacyBind` đóng giao dịch ĐÃ hoàn tất thành `FAILED not_applied` trong khi cấu hình MỚI vẫn giữ (lệch journal/dữ liệu). Tìm ra nhờ quét lỗi ghi từng lần gọi. | `workspaces.js`: dọn bản chụp lỗi không ném; `settleLegacyBind` coi CLEANED là hoàn tất, không đụng. | `test-storage-journal-faults.js`: thêm quét RENEW_LICENSE (43 điểm lỗi) và BIND_LEGACY_MST (38 điểm) (đỏ trên mã cũ ở BIND) |
| 6 | DATA_DIR_MISSING nằm trong `main.js` (Electron) nên không test được | Tách `workspaces.dataDirDecision` (hàm thuần, hành vi không đổi), `main.js` gọi hàm này | `test-storage-data-dir-missing.js`: không tạo dữ liệu trắng, không ghi gì, thêm công ty mới dùng thư mục mặc định, cắm lại thì dữ liệu nguyên |

Retention: đã grep `Retention|retention|lưu giữ|xoay vòng|giữ N bản` trong mọi `HAK_*.md`, `docs/`, `app/HUONG_DAN.md`, `DATABASE_MIGRATION.md`: KHÔNG có yêu cầu retention nào cho thư mục sao lưu (chỉ `HAK_PROGRESS.md` ghi "retention/dọn journal đã CLEANED chưa làm", là journal, không phải sao lưu). `app/HUONG_DAN.md` ghi lưu trữ hồ sơ "không tự xóa". Nên KHÔNG cài retention (tránh tự bịa đặc tả; tự xóa sao lưu là rủi ro mất dữ liệu). Cần chủ sở hữu quyết định nếu muốn có.

Giới hạn còn lại của chống hạ cấp: kho CHƯA từng tạo bản v2 (chưa có khóa) vẫn nhận manifest v1 giả mạo; người có quyền ghi userData (xóa khóa và dấu) vượt qua được, vì cùng mức tin cậy với chính khóa nguồn gốc (đã ghi ở BC-R06: không bảo vệ trước người có toàn quyền hệ điều hành).

## Phát hiện (lần 1, đã xử lý ở trên)
1. [ĐÃ SỬA, xem bảng #1] KHOẢNG TRỐNG THIẾT KẾ: hạ cấp manifest v2→v1. Người có quyền ghi vào thư mục sao lưu có thể sửa dữ liệu, tính lại sha256/size, đổi `backupFormatVersion` về 1 và xóa `provenance`; `read()` trả `ok:true` (nguồn "legacy-manifest", không đòi Install Admin). Cùng MST vẫn bắt buộc nên không ghi chéo công ty, nhưng chữ ký HMAC bị vô hiệu. Cần chủ sở hữu quyết định chính sách (ví dụ: kho đã từng tạo bản v2 thì chỉ nhận v1 sau Install Admin). Test in dòng `KNOWN_GAP`, không fail.
2. [ĐÃ GIA CỐ, xem bảng #2; test cũ không tái hiện được] NGHI VẤN TRONG MÃ C#: `SetupFence` acquire trong `licensing/Program.cs`: hai Setup cùng thấy lock cũ có thể cùng xóa, và Setup thứ hai có thể xóa lock MỚI vừa tạo bởi Setup thứ nhất (TOCTOU). `test-storage-windows-fence-race.mjs` được viết để bắt đúng điều này trên CI. 
3. [ĐÃ SỬA, xem bảng #4] Quan sát: nếu việc nhả khóa danh mục (`rmSync companies.json.lock`) lỗi, khóa còn lại mang pid của tiến trình còn sống nên các thao tác danh mục sau đó trong cùng phiên báo `DATA_LOCKED` cho tới khi khởi động lại (khi đó pid chết nên khóa tự hết hiệu lực). Không mất dữ liệu; mức thấp.

## Đề xuất cập nhật trạng thái (KHÔNG áp dụng; chờ kết quả CI cuối)
- BC-R06 / BC-DATA01: giữ PARTIAL nhưng bỏ giới hạn "hạ cấp v2→v1"; còn thiếu: danh sách phạm vi nhiều tệp, kho chưa từng có v2.
- BC-R01 (khóa Registry): giữ PASS; bằng chứng bổ sung `test-storage-lock-orphan.js`.
- TC-64: PASS giữ nguyên; bằng chứng bổ sung là `test-storage-windows-fence-race.mjs` xanh trên CI Windows sau gia cố (xem báo cáo CI).
- TC-13/58/48: PASS/PARTIAL giữ; bằng chứng bổ sung quét lỗi từng lần ghi cho CREATE/RELINK/REMOVE/RENEW_LICENSE/BIND_LEGACY_MST (đã tìm và sửa 1 lỗi thật).
- TC-18: PARTIAL giữ (đã test quyết định DATA_DIR_MISSING ở tầng mã; rút ổ thật/Electron vẫn cần Windows).
- TC-19: PARTIAL giữ (đĩa đầy thật chưa làm được). TC-65, TC-38, TC-21: không đổi.

## Chưa làm
- Đĩa đầy thật, mất ổ thật, mất điện thật, khóa tệp Windows (open handle), Setup.exe thật: cần Windows/thiết bị.
- Retention: không có yêu cầu trong tiêu chuẩn/ma trận, không cài (xem trên).
- Các test STORAGE Linux chưa chạy trong job Windows (dùng SIGKILL/liên kết cứng kiểu Linux); chỉ chạy ở job Linux.
