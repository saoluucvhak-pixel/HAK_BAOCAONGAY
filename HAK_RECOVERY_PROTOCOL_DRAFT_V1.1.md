# HAK_RECOVERY_PROTOCOL_DRAFT V1.1 — Báo cáo ngày HAK

Trạng thái: **DỰ THẢO TRÌNH PHÊ DUYỆT. Chưa cài đặt, chưa đổi wire.** Wire hiện hành (V1.0, `HAKR1Q.`/`HAKR1.`, miền `hak-recovery-v1`) giữ nguyên trong mã cho đến khi chủ dự án duyệt. V1.1 là bản căn theo HAK Recovery Master Standard V1.0 (D01–D15). Phần không nêu ở đây giữ như `HAK_RECOVERY_PROTOCOL_DRAFT_V1.0.md`.

## 1. Phạm vi
- Chỉ `company_admin` (mật khẩu tài khoản quản trị của một công ty). 
- Install Admin dùng Windows Authentication: **không hỗ trợ HAKR1** (§05/D13); `purpose` khác `company_admin` → `RECOVERY_UNSUPPORTED`.

## 2. Đề xuất thay đổi so với V1.0 (cần phê duyệt từng mục)
| Mã | Nội dung | V1.0 | V1.1 đề xuất |
|---|---|---|---|
| D01 | Tiền tố | `HAKR1Q.` / `HAKR1.` | `HAKR1.` (yêu cầu) / `HAKRA1.` (phản hồi) |
| D05 | Miền chữ ký | `hak-recovery-v1\n` | `hak-recovery-response-v1\n` (phản hồi); yêu cầu không ký |
| D06 | Pending | ~34 phút | 24 giờ |
| D07 | Phản hồi | 15 phút | 15 phút (giữ) |
| D08 | Grant sau xác minh | không | 5 phút; xác minh lại ở commit |
| — | Skew | 120 s | ≤ 60 s |
| §06 | Định danh | `database`, tên tài khoản | `companyId`, `accountId`(userId), `installationId` |
| §06 | Phản hồi | `kid,requestHash,…` | thêm `responseId` |
| §08 | Vòng đời | PENDING/CONSUMED | CREATED→PENDING→VERIFIED→RESET_AUTHORIZED→COMMITTING→CONSUMED |
| §12 | Journal | PREPARED→COMMITTING | PREPARED→VERIFIED→STAGED→COMMITTING→COMMITTED→CLEANED |
| §16/17 | Audit/mã lỗi | `AUTH_RESET_*`, `PURPOSE_MISMATCH` | `RECOVERY_*` |
| §11 | Issuer | nhập mật khẩu khóa + sổ | thêm xác nhận đã xác minh người xin qua kênh độc lập + lý do bắt buộc + `responseId` |
| Q7 | Giới hạn thử | không | tối đa 5 lần sai/yêu cầu rồi hủy |

## 3. Wire (đề xuất)
Yêu cầu: `HAKR1.<b64url(canonical JSON)>` với `{v:1,type:"recovery-request",product,purpose:"company_admin",machine,installationId,requestId,nonce,createdAt,scope:{companyId,accountId,mst,database}}`.
Phản hồi: `HAKRA1.<payload>.<sig>`, payload `{v,type:"recovery-grant",kid,responseId,requestHash,product,purpose,machine,installationId,requestId,scope,issuedAt,expiresAt}` với `expiresAt ≤ issuedAt+900`; chữ ký Ed25519 trên `"hak-recovery-response-v1\n"+canonical`. Mã hóa chuẩn tắc như V1.0 (khóa sắp xếp, không khoảng trắng, số nguyên an toàn, NFC; payload phải bằng đúng dạng chuẩn tắc).

## 4. Tương thích
V1.0 chưa phát hành nên có thể thay bằng V1.1 mà không cần giữ tương thích; phản hồi/yêu cầu V1.0 bị từ chối. Giấy phép HAK4/HAKA4, dữ liệu, vai trò khác không đổi (xem `HAK_RECOVERY_COMPATIBILITY_MATRIX.md`).

## 5. Phê duyệt
Cần chủ dự án duyệt: D01, D05, D06, D08, skew 60 s, định danh ổn định, vòng đời/journal, tên audit/lỗi, quy trình xác minh ở issuer, Q7. Trước khi có phê duyệt: **không đổi mã wire/trust**; tiêu chí RC liên quan ở trạng thái PARTIAL/BLOCKED.
