# Prompt hoàn thiện Báo cáo ngày

Bạn là Coding Agent chịu trách nhiệm trực tiếp sửa code và kiểm thử, không chỉ lập báo cáo. Đọc toàn bộ 01_MASTER, phụ lục Báo cáo ngày, checklist và Recovery DRAFT. Thực hiện theo thứ tự dưới đây. Xác minh quyền và HEAD trước thay đổi; không tự cấp quyền push/merge/release. Khi gặp blocker, tiếp tục phần độc lập, ghi checkpoint.

# HAK_BAOCAONGAY IMPLEMENTATION STANDARD V1.0 — Đề xuất

Áp dụng Group V3.3, License V1.1, Development V1.0; không sửa chuẩn chung. Recovery V1.0 là DRAFT.

Repo https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY; main 4e994de3a4b77ac33c375153473dd15cdf80e925; PR #35 nhánh claude/admiring-newton-5fwfib, HEAD tham chiếu 48762f85084626ae8671ec0ab5adf01336b12206. Xác minh lại remote trước làm. Package 2.6.1, đích đề xuất 2.7.0 (chưa duyệt). Product/App ID com.hakgroup.baocaongay, Electron 45.5.0 + Vite + C# HAK-License.exe. Giữ IndexedDB/LocalStorage, không ép SQLite.

## Bất biến và quyết định đã ghi trong checkpoint
Giữ V4, khóa ghim, dữ liệu lịch sử, công thức, số liệu, sổ tiền vay, lâm sản, Google Sheets, mẫu Word/Excel/PDF, làm tròn. Tách workspace/userData/sessionData. Install Admin bằng Windows; không reset mật khẩu OS. Bỏ “Dùng dữ liệu hiện tại” khi MST khác: tạo hồ sơ mới hoặc hủy. Registry hỏng báo lỗi và dừng. Issuer được checkpoint ghi nhận là HAK-CapPhep-MoiApp_2.html; cần xác minh file thực tế. Không mở thêm quyền khi license hết hạn. Giữ 8 trường policy: TenCty, DiaChi, MST, SDT, DiaChiThuMua, MaHS (10 số), PhieuCan, DNTT. Không áp MST owner lên đối tác.

## Trình tự triển khai
1. Đọc HAK_PROGRESS.md, HAK_CONFORMANCE_REPORT.md, HAK_IMPLEMENTATION_MANIFEST.json, HAK_ACCEPTANCE_MATRIX.md, PR/CI; kế thừa thay đổi, baseline cô lập. CI 46632113452 thất bại UI Automation tại test-dialogs-ui.ps1:48; run thay thế 46633022644 đang chạy lúc khảo sát. Xác minh lại và sửa root cause; không bỏ assertion.
2. Registry v2, journal.js, workspaces.js: canonical paths, binding trước mở store, tombstone, LKG, khóa liên tiến trình, context bất biến từ trusted main. Không fallback DB trắng.
3. AccountStore.cs, InstallAuth.cs, authz.js, audit.js: admin/entry/view/single, step-up, scrypt/legacy, lockout bền, admin cuối; default deny mọi IPC/native/menu. Install Admin không mặc nhiên có quyền nghiệp vụ.
4. Bảo vệ ghi IndexedDB/LocalStorage, offline-cache, loan-store, storage-service, import/restore/sync/worker. Không tin readonly-guard hoặc UI đơn thuần. View không ghi; entry không restore/config. Tách đường ghi đặc quyền nếu cần, kiểm thử direct API và stale context.
5. License V4, journal renewal, clock chung, cảnh báo 30/15/7/3/1 ngày; không reset clock, không đổi MST; recovery purpose/id/createdAt/scope là draft, HAKR1 chưa chính thức. Không sử dụng HAKA4 activation làm reset; BLOCKED tới approval; tiếp tục phần độc lập.
6. Backup manifest/binding/hash, legacy phải xác minh nguồn, staging/snapshot/quiesce/verify/commit/audit/rollback, fault injection; giữ credential/license/clock; không ghi đè nguồn.
7. Task registry, Lưu/Bỏ/Hủy, drain Google Sheets/import/export/loan/forestry/backup/worker; timeout giữ phiên an toàn, đóng store, revoke, relaunch; E2E A→B→C→A.
8. Golden regression các báo cáo, phiếu cân, thanh toán, ngân hàng, lãi/gốc/dư nợ, phân bổ tàu, lâm sản, mẫu in, độ chính xác, lọc, offline cache. Không thay công thức khi chưa duyệt.
9. Windows production liền trước → candidate, xác minh tag ứng dụng khác tag CapPhep; cài mới/cài đè/repair/uninstall/reinstall, bảo toàn license/account/browser storage, helper/Fuses/source-validator/NSIS, QA tách production, BUILD_INFO và SHA256.
10. G0–G5, TC72/LC48/BC30; RC60 dự thảo theo phạm vi. Full CI đúng SHA; mỗi test có expected/actual/log/artifact. Không PASS nếu skip/mock/QA thay production. Không tự push/merge/release khi chưa có quyền.

Trạng thái tại khảo sát PARTIAL. Chưa nghiệm thu độc lập.

Bàn giao HAK_PROGRESS, manifest, conformance, acceptance matrix, migration/rollback, license compatibility, security review, business regression, Windows acceptance, user guide, changelog, BUILD_INFO theo phạm vi.


## Cập nhật thực thi 02/12/2026
Đọc [Execution Master](../11_ACCEPTANCE_EXECUTION/HAK_EXECUTION_MASTER_V3.3_CONSOLIDATED.md), [O04](../11_ACCEPTANCE_EXECUTION/HAK_O04_RECOVERY_IMPLEMENTATION_DIRECTIVE.md), [Data Ownership](../11_ACCEPTANCE_EXECUTION/HAK_DATA_OWNERSHIP_STANDARD.md). O04 development/QA thực hiện ngay; wire/trust/cutover production review riêng, production OFF trước gate. Chủ động sửa code/schema/migration tương thích, scoped review, focused test, full CI checkpoint; chỉ chặn dependency thật. Giữ ID/expected checklist gốc. Giữ com.hakgroup.baocaongay, Electron và native C# theo HEAD, Windows Auth/CredUI cho Install Admin, không reset Windows password/SID. RC-47 N/A chỉ có bằng chứng; thí điểm Recovery QA, HAKR1 production OFF trước gate. Giữ nghiệp vụ báo cáo ngày, cấu trúc dữ liệu, mẫu in và phân quyền hiện hữu.

## Revision chung 02/12/2026 — chống tắc nghẽn
Áp dụng 01_MASTER đã cập nhật và mục 8 Execution Master. O01/O02/O04/O06 chỉ chặn đúng phần phụ thuộc; chủ động xử lý phần độc lập, Windows CI, QA khóa thử, fault injection, kiểm thử và cập nhật bằng chứng đúng SHA. Không tự thêm gate hoặc yêu cầu duyệt từng việc kỹ thuật đã được giao quyền. Authenticode chỉ bắt buộc theo policy áp dụng. Không coi tự rà soát là KCS độc lập, QA là production, hay fault injection là mất điện vật lý. Giữ nguyên quyền merge/release và phê duyệt wire/trust/production. Hoàn thiện draft đến mức có thể, không treo toàn dự án. Nguồn chung: https://github.com/saoluucvhak-pixel/HAK_APP_FSC/tree/cdeefe804464283d5982b0a02530e4d671cd50f2 .
