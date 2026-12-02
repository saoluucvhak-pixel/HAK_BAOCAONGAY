> **ĐÃ THAY THẾ** bởi `HAK_RECOVERY_PROTOCOL_SPEC_V1.0.md` (HAKR1/HAKRA1, RESET_ADMIN_PASSWORD, chỉ đạo Recovery V1.0). Nội dung dưới đây giữ làm lịch sử quyết định; riêng mục inventory M0 và cutover M1–M4 của V1.1 vẫn còn hiệu lực.

# HAK_RECOVERY_PROTOCOL_DRAFT V1.1 — Báo cáo ngày HAK

Trạng thái: **DỰ THẢO TRÌNH PHÊ DUYỆT. Chưa cài đặt, chưa đổi wire.** Wire hiện hành (V1.0, `HAKR1 (yêu cầu).`/`HAKR1.`, miền `hak-recovery-v1`) giữ nguyên trong mã cho đến khi chủ dự án duyệt. V1.1 là bản căn theo HAK Recovery Master Standard V1.0 (D01–D15). Phần không nêu ở đây giữ như `HAK_RECOVERY_PROTOCOL_DRAFT_V1.0.md`.

## 1. Phạm vi
- Chỉ `company_admin` (mật khẩu tài khoản quản trị của một công ty). 
- Install Admin dùng Windows Authentication: **không hỗ trợ HAKR1** (§05/D13); `purpose` khác `company_admin` → `RECOVERY_UNSUPPORTED`.

## 2. Đề xuất thay đổi so với V1.0 (cần phê duyệt từng mục)
| Mã | Nội dung | V1.0 | V1.1 đề xuất |
|---|---|---|---|
| D01 | Tiền tố | `HAKR1 (yêu cầu).` / `HAKR1.` | `HAKR1.` (yêu cầu) / `HAKRA1.` (phản hồi) |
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

## 6. Phụ lục M0 — Inventory recovery legacy và HAKR1 thử nghiệm (HAK_RECOVERY_MIGRATION_STANDARD)
Kiểm kê trên commit `25d2e37` (nhánh `claude/admiring-newton-5fwfib`); hành vi được test ở CI cùng SHA.

| Thành phần | Vị trí | Hành vi hiện tại | Production? | Test |
|---|---|---|---|---|
| Legacy: khôi phục bằng kích hoạt (activation-as-reset) | `desktop-app/licensing/Program.cs`:346 `RecoverPasswordLegacy` | Yêu cầu HAK4 mới trong bộ nhớ (không lưu đĩa), phản hồi HAKA4 + `.haksetup` hợp lệ cho đúng máy ⇒ đặt mật khẩu mới cho quản trị viên duy nhất | **Có** (giữ nguyên 2.6.1) | Biên dịch production; chưa có test giao diện cho đường này (NOT_RUN) |
| Legacy: ghi nhật ký + đổi mật khẩu | `desktop-app/licensing/Program.cs`:370 `ApplyResetLegacy`, `AccountStore.ResetPassword(newPassword)` | Ghi `AUTH_RESET_BY_LICENSE` trước, rồi đổi mật khẩu; `typedName` không dùng (một quản trị) | Có | AccountStoreTests |
| Pending/grant/consume legacy | — | **Không có trạng thái lưu**: phiên HAK4 chỉ ở bộ nhớ, không có pending, grant hay journal trên đĩa ⇒ không có gì để hủy/chuyển khi cutover | — | — |
| HAKR1 thử nghiệm (helper) | `desktop-app/licensing/Program.cs`:308 `RecoverPassword` (nhánh `policy.qa`), `desktop-app/licensing/Hakr1.cs`, `RecoveryDialog.cs` | Yêu cầu `HAKR1 (yêu cầu)`, phản hồi `HAKR1`, journal, tiêu thụ một lần | **Không** (`policy.qa=false` ⇒ dùng legacy) | `test-password-recovery.mjs`, `test-dialogs-ui.ps1` trên bản QA |
| HAKR1 thử nghiệm (issuer) | `desktop-app/licensing/HAK-CapPhep-MoiApp.html` `parseRecoveryRequest` | Từ chối trừ khi mở với `?recoveryDraft=test` | Không (mặc định từ chối) | `test-license-admin-moiapp.mjs` |
| RC1 issuer | `desktop-app/tests/fixtures/license-center-rc1/` | Chặn HAKR1 (BLOCKED); HAKA4 chỉ cho kích hoạt/gia hạn | Không thay issuer | `test-license-center-rc1.mjs` |
| Install Admin | `InstallAuth.cs` | Windows Authentication (CredUI + LogonUser + SID); **không** reset mật khẩu OS | Có | `test-install-auth-credentials.ps1` |

Phân biệt: legacy **là** activation-as-reset (Recovery Master cấm làm quyền reset mới); HAKR1 là recovery chuyên biệt nhưng chưa duyệt. Không có đường thay thế được duyệt ⇒ **không xóa legacy** (người bị khóa quản trị sẽ không còn cách vào) và **không phát hành candidate có HAKR1 production**.

## 7. Cutover đề xuất M1–M4 (trình duyệt O04, không tự thực hiện)
| Pha | Việc | Điều kiện đóng | Người chịu trách nhiệm |
|---|---|---|---|
| M1 | Giữ production 2.6.1 (legacy) không đổi; candidate production tiếp tục dùng legacy; HAKR1 chỉ prototype QA (khóa thử) | Quyết định chủ sở hữu chọn: (a) cutover khi HAKR1/V1.1 được duyệt, hoặc (b) giữ legacy lâu dài | Chủ sở hữu |
| M2 | Duyệt riêng D01–D15 (wire, domain, mã hóa, khóa tin cậy, phạm vi, TTL/đồng hồ, replay/tiêu thụ, journal, quy trình xác minh người xin, hỗ trợ khóa tài khoản, rollback) dựa trên `HAK_RECOVERY_PROTOCOL_DRAFT_V1.1.md`, `HAK_RECOVERY_THREAT_MODEL.md`, `HAK_RECOVERY_COMPATIBILITY_MATRIX.md`, `docs/recovery-protocol-draft/vectors.json` | Phiếu O04 có chữ ký duyệt từng D | Chủ sở hữu + KCS |
| M3 | Sau duyệt: cài V1.1 vào helper production và issuer chính thức; legacy bị vô hiệu bằng capability có cờ phiên bản; giữ credential/role/license/dữ liệu; downgrade fail-closed | R1 golden crypto, R2 binding/replay, R3 journal/crash, R4 issuer↔app đạt trên CI | Agent (code/test), KCS (kiểm) |
| M4 | R5 nâng cấp production và rollback; R6 full CI đúng SHA; artifact production không chứa đường chưa duyệt, khóa thử hay biến môi trường bỏ qua | G0–G5 áp dụng có bằng chứng | Agent + KCS + chủ sở hữu |
Hỗ trợ người bị khóa quản trị trong thời gian chờ: giữ legacy (HAK cấp phản hồi HAKA4 cho đúng máy sau khi xác minh người yêu cầu qua kênh độc lập). Chưa duyệt = BLOCKED, không N/A/PASS.
