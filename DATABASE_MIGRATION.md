# DATABASE_MIGRATION — dữ liệu và migration của Báo cáo ngày HAK

Ứng dụng **không có DB engine**: dữ liệu nghiệp vụ nằm trong trình duyệt nhúng (Local Storage, IndexedDB) trong thư mục dữ liệu (`userData`) của từng công ty. Tài liệu này mô tả các kho do lớp desktop quản lý và cách chuyển từ phiên bản cũ. Không có migration nào chạy trên dữ liệu nghiệp vụ.

## Kho và vị trí
| Kho | Vị trí | Phiên bản | Ghi chú |
|---|---|---|---|
| Danh mục công ty | `%LOCALAPPDATA%\HAK\BaoCaoNgay\companies.json` (+ `.lkg`) | schema 2 | Thay `workspaces.json` (v1). Có `productId`, `databaseId`, `removed[]` (tombstone). |
| Giấy phép của công ty | `<licenseDir>\license.haklic` | giao thức v4 (không đổi) | Không gian mặc định giữ nguyên chỗ cũ. |
| Tài khoản | `<licenseDir>\account.hakaccount` (DPAPI) | schema 2 | Thay v1 (một tài khoản). Bản v1 giữ thành `account.hakaccount.v1.bak`. |
| Mốc đồng hồ chung | `%LOCALAPPDATA%\HAK\BaoCaoNgay\license\clock.json` (DPAPI) | 1 | Một file cho mọi công ty. |
| Binding dữ liệu | `<dataDir>\hak-binding.json` | 1 | Chỉ ghi cho hồ sơ tạo mới. |
| Journal giao dịch | `%LOCALAPPDATA%\HAK\BaoCaoNgay\system\operations\<id>.json` (+ `<id>.d\` bản chụp) | 1 | Tạo/gỡ/đăng ký lại/gia hạn. |
| Audit | `<dataDir>\audit\audit-YYYYMM.jsonl`; cấp bản cài `...\system\audit\`; `auth-audit.log`; `clock-audit.log` | 1 | Chỉ trường cho phép, không bí mật. |
| Bản sao lưu | thư mục sao lưu đã chọn: `<tên>.json` + `<tên>.json.manifest.json` | backupFormatVersion 1 | File sao lưu giữ nguyên định dạng cũ. |

## Nguồn được hỗ trợ và bước chuyển
1. **Danh mục công ty v1 → v2** (lần mở đầu tiên sau nâng cấp, `registry.js` `migrateV1`):
   - Đọc `workspaces.json`; sinh `databaseId` (UUID) cho từng hồ sơ; chuẩn hóa MST (10 / 10-3 / 13 số liền).
   - MST sai định dạng hoặc trùng: hồ sơ vào `recovery_required` và giữ nguyên, không sửa âm thầm; hồ sơ chưa có MST giữ `mst: null`.
   - Ghi `companies.json` atomic (file tạm cùng thư mục, fsync, đổi tên) rồi giữ **nguyên** `workspaces.json`. Chạy lại không nhân bản hồ sơ (idempotent).
   - `binding` của hồ sơ cũ ở trạng thái `unverified`; không tự ghi `hak-binding.json` cho dữ liệu cũ.
2. **Tài khoản v1 → v2** (`AccountStore`):
   - Tài khoản duy nhất thành quản trị viên (`admin`), giữ nguyên tên và hash PBKDF2; sau lần đăng nhập thành công, hash được băm lại bằng scrypt.
   - Trước lần ghi v2 đầu tiên, file v1 được sao nguyên bản thành `account.hakaccount.v1.bak` (không ghi đè nếu đã có).
3. **Mốc đồng hồ**: chưa có file (nâng cấp từ bản cũ) → khởi tạo từ giờ hiện tại và ghi audit `CLOCK_INITIALIZED`; file hỏng → `CLOCK_STATE_REPAIRED`.
4. **Bản sao lưu cũ**: không có manifest. Khôi phục từ nhật ký bị từ chối; khôi phục bằng chọn file chỉ sau xác nhận rõ ràng của quản trị đã xác thực.

## Phục hồi sau sự cố
- Mỗi lần mở app (trước khi đọc danh mục), `workspaces.recover()` xử lý giao dịch dang dở theo journal:
  - **Tạo hồ sơ**: crash trước khi ghi danh mục → hoàn tác đúng phần giao dịch đã tạo (file allowlist có hash/databaseId khớp, thư mục do giao dịch tạo nếu rỗng); sau khi ghi danh mục → giữ hồ sơ.
  - **Gỡ/đăng ký lại**: danh mục quyết định đã áp dụng hay chưa.
  - **Gia hạn**: file giấy phép thật quyết định (giấy phép mới → tiến; giấy phép cũ → hoàn nguyên cấu hình từ bản chụp và dọn file chờ; không khớp cái nào → `RECOVERY_REQUIRED`, không đụng gì).
- Journal hỏng, quá 64 KB, sai id, đường dẫn/phiên không hợp lệ: `RECOVERY_REQUIRED`, app dừng và giữ nguyên dữ liệu (fail closed).
- `companies.json` hỏng: phục hồi từ `.lkg`; không có bản tốt: `RECOVERY_REQUIRED`, không ghi đè, không tạo danh mục trắng. Schema mới hơn app: `SCHEMA_INCOMPATIBLE`, không ghi.

## Rollback và giới hạn
- **Về lại bản cũ**: bản cũ đọc `workspaces.json` (còn nguyên nhưng **không được cập nhật** bởi bản mới sau khi chuyển) và file tài khoản v1. File tài khoản v2 không đọc được bởi bản cũ: muốn quay lại, đóng ứng dụng rồi chép `account.hakaccount.v1.bak` đè lên `account.hakaccount`. Công ty tạo bằng bản mới sẽ không hiện trong danh sách của bản cũ.
- Dữ liệu nghiệp vụ (Local Storage/IndexedDB) không bị bản mới thay đổi; sao lưu trước khi nâng cấp vẫn là khuyến nghị.
- Không có downgrade schema tự động. Không có migration trên production đã được chạy; các bước trên chỉ được kiểm trên fixture/CI.
- Giới hạn: crash đúng giữa lúc cập nhật tên/MST trong danh mục (sau khi giấy phép đã commit) được tự sửa ở lần mở sau, không có pha journal riêng; thay thế file giấy phép của trợ giúp C# là một thao tác hệ điều hành.
