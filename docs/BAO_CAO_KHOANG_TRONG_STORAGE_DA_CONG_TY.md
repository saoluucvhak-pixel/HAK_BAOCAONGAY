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

## Phát hiện
1. KHOẢNG TRỐNG THIẾT KẾ (đã đặc tả bằng test, chưa sửa mã): hạ cấp manifest v2→v1. Người có quyền ghi vào thư mục sao lưu có thể sửa dữ liệu, tính lại sha256/size, đổi `backupFormatVersion` về 1 và xóa `provenance`; `read()` trả `ok:true` (nguồn "legacy-manifest", không đòi Install Admin). Cùng MST vẫn bắt buộc nên không ghi chéo công ty, nhưng chữ ký HMAC bị vô hiệu. Cần chủ sở hữu quyết định chính sách (ví dụ: kho đã từng tạo bản v2 thì chỉ nhận v1 sau Install Admin). Test in dòng `KNOWN_GAP`, không fail.
2. NGHI VẤN TRONG MÃ C# (chưa kiểm chứng, không có dotnet trên máy này): `SetupFence` acquire trong `licensing/Program.cs`: hai Setup cùng thấy lock cũ có thể cùng xóa, và Setup thứ hai có thể xóa lock MỚI vừa tạo bởi Setup thứ nhất (TOCTOU). `test-storage-windows-fence-race.mjs` được viết để bắt đúng điều này trên CI. Chưa sửa mã.
3. Quan sát: nếu việc nhả khóa danh mục (`rmSync companies.json.lock`) lỗi, khóa còn lại mang pid của tiến trình còn sống nên các thao tác danh mục sau đó trong cùng phiên báo `DATA_LOCKED` cho tới khi khởi động lại (khi đó pid chết nên khóa tự hết hiệu lực). Không mất dữ liệu; mức thấp.

## Đề xuất cập nhật trạng thái (KHÔNG áp dụng)
- TC-19: giữ PARTIAL (thêm bằng chứng lỗi manifest/khóa; vẫn thiếu đĩa đầy/mất ổ thật).
- BC-R06/BC-DATA01: giữ PARTIAL; nêu rõ giới hạn hạ cấp v2→v1.
- TC-64: giữ PASS có điều kiện Windows CI; nếu `test-storage-windows-fence-race.mjs` xanh trên CI thì bằng chứng bổ sung, nếu đỏ thì hạ về PARTIAL và sửa `SetupFence`.
- TC-65, TC-38, TC-18, TC-21: không đổi (cần Windows/Electron).

## Chưa làm
- Quét lỗi theo từng lần ghi cho BIND_LEGACY_MST và RENEW_LICENSE (thời gian; mẫu quét đã có để nhân rộng).
- Đĩa đầy thật, mất ổ thật, mất điện thật, khóa tệp Windows (open handle), Setup.exe thật: cần Windows/thiết bị.
- Retention: không có mã retention ở `desktop-app/backup-folder.js`; không có gì để kiểm. Cần quyết định có yêu cầu hay không.
- Không sửa mã sản phẩm, workflow hay các test bị cấm.
