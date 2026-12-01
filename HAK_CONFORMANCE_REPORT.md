# HAK_CONFORMANCE_REPORT — Báo cáo ngày HAK (Chuẩn Group V3.3)

Đối chiếu từng yêu cầu của HAK Group Master Standard V3.3 với mã nguồn. **Không phải chứng nhận.** Mã: `7f099ae` (nhánh `claude/admiring-newton-5fwfib`, PR #35 draft). Trạng thái yêu cầu: Đạt / Một phần / Chưa đạt / Xung đột / Không áp dụng. Chi tiết từng test: [HAK_ACCEPTANCE_MATRIX.md](HAK_ACCEPTANCE_MATRIX.md); nhật ký và giới hạn: [HAK_PROGRESS.md](HAK_PROGRESS.md).

| Mục | Yêu cầu | Trạng thái | File / bằng chứng | Ghi chú |
|---|---|---|---|---|
| §04 | Hợp đồng API logic | Một phần | `registry.js` (normalizeMst, validateDir, migrateV1), `authz.js` (can, authorizeOperation), `workspaces.js` (recover) | Chưa có `getCompanyPaths`, `drainTasks`; `assertLockedFields` thay bằng "cấu hình chỉ ghi từ giấy phép ở main". |
| §05 | Định danh, registry, cô lập đường dẫn | Một phần | `registry.js` (`companies.json` schema 2, databaseId, tombstone, LKG, canonical path), test-registry | Chưa có cache trạng thái, khóa OS theo dữ liệu từng hồ sơ; junction/UNC chưa thử trên Windows thật. |
| §06 | Vòng đời hồ sơ, Launcher | Một phần | `workspaces.js`, `WorkspaceDialogs.cs`, `main.js` | Tạo/gỡ/đăng ký lại có journal và test; chưa có giao diện gỡ/đăng ký lại; Launcher chưa có trạng thái license/dữ liệu đầy đủ. |
| §07 | Giấy phép, clock, trường khóa | Một phần | `ClockGuard.cs`, `renewal.js`, `main.js` (kiểm định kỳ) | Giao thức HAK4/HAKA4/.haksetup giữ nguyên. Mốc đồng hồ chung; gia hạn có journal; trường khóa chỉ ghi từ giấy phép. Chưa hoàn tất/rollback tác vụ nền khi hết hạn; xóa file mốc không phát hiện được (đã được chủ dự án chấp nhận). |
| §07.1 | Liên thông License Center | Một phần | `expiry-warning.js`, `main.js` (`warnIfExpiring`), test-expiry-warning | Cảnh báo hết hạn 30/15/7/3/1 ngày, tối đa một lần/ngày/hồ sơ. Hết hạn → chỉ còn gia hạn/chọn công ty. Chưa quyết định chính sách sao lưu/đọc/xuất khi hết hạn (hiện chặn mọi thao tác trừ gia hạn và chọn công ty). Thu hồi tức thời: không hỗ trợ (đúng chuẩn). |
| §08 | Tài khoản, xác thực, phân quyền | Một phần | `AccountStore.cs` v2, `authz.js`, `InstallAuth.cs`, `UserDialog.cs` | Vai trò admin/entry/view, scrypt, khóa tạm bền, admin cuối, step-up, Install Admin bằng Windows. Hộp thoại chưa thử tay. `entry`/`view` chỉ chặn ở IPC và (view) lớp lưu trữ; entry không bị hạn chế ở lớp lưu trữ. |
| §08.1 | Quên mật khẩu quản trị bằng CapPhep | Xung đột | `Program.cs` (RecoverPassword) | Đang dùng lại luồng HAKA4 kích hoạt, không có purpose riêng; chuẩn cấm dùng HAKA4 kích hoạt làm quyền reset. **BLOCKED**: cần protocol được duyệt. Đã làm: nhắm đúng một admin đích, xóa khóa tạm của tài khoản đó. |
| §09 | Bảo mật IPC, native helper, audit | Một phần | `main.js` (`guarded`), `authz.js`, `audit.js`, test-security-config, CI Windows (bản không-QA) | Mọi kênh IPC qua guard mặc định từ chối; audit theo hồ sơ và cấp bản cài; audit bắt buộc không ghi được thì không chạy. Chưa audit COMPANY_SWITCHED, BACKUP_CREATED đầy đủ ở mọi nơi. |
| §10 | Dữ liệu, sao lưu, di chuyển, khôi phục | Một phần | `backup-folder.js`, `forestry-export.js`, `preload.js` (cổng chọn file), `readonly-guard.js` | Manifest + SHA-256, kiểm sản phẩm/MST/databaseId/schema, cổng cả hai đường khôi phục. Chưa restore theo giai đoạn staging/snapshot; chưa di chuyển dữ liệu; không ký manifest. |
| §11 | Migration, nâng cấp, phục hồi giao dịch | Một phần | `journal.js`, `renewal.js`, test-journal, test-renewal | Journal cho tạo/gỡ/đăng ký lại/gia hạn. Chưa có cho di chuyển/restore (chức năng chưa tồn tại). |
| §12 | Tác vụ nền, chuyển công ty an toàn | Chưa đạt | — | Chưa có task registry/drain; đổi công ty = xác nhận + khởi động lại. |
| §13 | Giao diện HAK | Một phần | `UiKit.cs`, các hộp thoại mới | Giữ bộ dựng giao diện hiện có; chưa đánh giá tương phản/phím tắt cho hộp thoại mới. |
| §14 | Bộ cài, nâng cấp, phát hành | Một phần | `windows-installer-upgrade.mjs`, CI | Nâng cấp từ 1.0.0 trên Windows thật xanh; chưa kiểm NSIS `-WX`, gỡ/cài lại, bộ cài khi app đang chạy. Không ký/phát hành (chưa được phép). |
| §15 | Ánh xạ từng ứng dụng | Không áp dụng | — | Repo này chỉ là Báo cáo ngày. |
| §16–§17 | Triển khai, báo cáo, bàn giao | Một phần | HAK_PROGRESS.md, manifest, ma trận | Còn thiếu: E2E ≥3 công ty, thử tay, nâng cấp từ bản production liền trước. |
| §18 | Bổ sung V3.3 (giao dịch, quyền, nghiệm thu) | Một phần | xem các mục trên | MST_MISMATCH trước khi áp giấy phép; bỏ nút "Dùng dữ liệu hiện tại". |

## Quyết định kiến trúc đã thực hiện
- Giữ giao thức giấy phép, khóa ghim, Product ID. Không đổi payload.
- Registry nhẹ bằng Node thuần (`registry.js`) dựng trên mô-đun workspace hiện có thay vì viết hệ thống thứ hai.
- Dữ liệu nghiệp vụ nằm trong trình duyệt nhúng (không có DB engine), nên khóa chỉ xem đặt ở lớp lưu trữ của cửa sổ (`readonly-guard.js`, qua `preload.js`) vì không build lại được web app trong môi trường phát triển (mạng chặn một phụ thuộc và các phụ thuộc còn lại ở repo khác ngoài phạm vi).
- Install Admin = xác thực tài khoản Windows (quyết định của chủ dự án), không có mật khẩu riêng.

## Không tuân thủ / xung đột đã biết
1. §08.1 / LC-43: recovery dùng lại HAKA4 kích hoạt. BLOCKED chờ protocol.
2. §12: chưa có drain tác vụ nền.
3. Khôi phục bản sao lưu cũ (không manifest) qua đường chọn file được phép sau xác nhận rõ ràng của quản trị đã xác thực (thỏa hiệp có chủ đích, có audit `LEGACY_BACKUP_ACCEPTED`); đường khôi phục từ nhật ký thì từ chối.
