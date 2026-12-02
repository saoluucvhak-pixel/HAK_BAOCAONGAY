# HAK_RECOVERY_PROTOCOL_SPEC V1.0 — Đặc tả wire Recovery (HAKR1 / HAKRA1)

Trạng thái: **đặc tả tham chiếu đã cài đặt ở bản QA** (issuer `HAK-CapPhep-MoiApp.html?recoveryDraft=test`, verifier C# `Hakr1.cs`, prototype Node `docs/recovery-protocol-draft/hakr1-prototype.mjs`, vector `HAK_RECOVERY_TEST_VECTORS.json`). **Chưa kích hoạt production**: chỉ kích hoạt sau khi đặc tả wire và chính sách khóa được xác minh bằng `HAK_RECOVERY_THREAT_MODEL.md`, hoàn thành R0–R6, G0–G5 và có quyền phát hành. Thay thế `HAK_RECOVERY_PROTOCOL_DRAFT_V1.0/V1.1.md`. Không đổi HAK4, HAKA4, `.haksetup` v4 hay khóa ghim cấp phép.

## 1. Quy ước chung
- **Mã hóa chuẩn tắc:** JSON UTF-8, khóa đối tượng sắp xếp theo thứ tự điểm mã, không khoảng trắng, chuỗi NFC, chỉ số nguyên an toàn (|n| ≤ 2^53−1), **cấm** null, boolean, số thực, mảng trong payload hiện hành. Văn bản nhận vào PHẢI bằng đúng dạng chuẩn tắc của chính nó; do đó khóa trùng, thứ tự khóa sai, khoảng trắng, số thực đều bị từ chối (`NOT_CANONICAL`).
- **Base64url** không đệm; mã hóa lại phải trùng chuỗi gốc. Độ dài cố định: 16 byte cho `requestId`, `nonce`, `machine`, `installationId`, `responseId`; 64 byte cho chữ ký.
- **Kích thước tối đa:** mã yêu cầu ≤ 2048 ký tự, mã phản hồi ≤ 4096.
- **Thời gian:** giây UTC (số nguyên). Lệch đồng hồ tối đa 60 giây (`Skew`).
- **`kid`:** 11 ký tự đầu của base64url(SHA-256(SPKI DER của khóa công khai Ed25519)).
- **`requestHash`:** base64url(SHA-256(UTF-8 của payload yêu cầu ở dạng chuẩn tắc)).

## 2. Yêu cầu `HAKR1.<base64url(payload)>`
Trường bắt buộc (đúng tập này, không thừa): `v`=1, `type`="recovery-request", `product`, `purpose`="RESET_ADMIN_PASSWORD", `machine`, `installationId`, `requestId`, `nonce`, `createdAt`, `expiresAt`=`createdAt`+86400, `scope`.
`scope` (COMPANY_ADMIN): `kind`="COMPANY_ADMIN", `accountId` (UserId ổn định của tài khoản, không phải tên đăng nhập), `companyId`, `databaseId` (UUID), `mst` (10 hoặc 10-3 số).
Yêu cầu **không ký**; độ tin cậy do pending trong ứng dụng (DPAPI) và `requestHash` được ký trong phản hồi.

## 3. Phản hồi `HAKRA1.<base64url(payload)>.<base64url(chữ ký 64 byte)>`
Payload: `v`=1, `type`="recovery-response", `kid`, `responseId`, `requestHash`, `product`, `purpose`, `machine`, `installationId`, `requestId`, `scope` (bản sao nguyên văn của yêu cầu), `issuedAt`, `expiresAt` (≤ `issuedAt`+900).
**Chữ ký Ed25519 trên `"hak-recovery-response-v1\n"` + payload chuẩn tắc.** Miền này khác `hak-unlock-v4\n` và `hak-setup-v4\n`: phản hồi kích hoạt không thể dùng làm phản hồi khôi phục và ngược lại. Khóa kiểm là **khóa ghim trong ứng dụng**; yêu cầu/phản hồi không được tự cung cấp khóa.

## 4. Vòng đời và thời hạn
| Giai đoạn | Hạn |
|---|---|
| Yêu cầu | 24 giờ (`expiresAt`), cộng dung sai 60 giây; khởi động lại không kéo dài |
| Phản hồi | ≤ 15 phút từ `issuedAt` (issuer ký), cộng dung sai 60 giây |
| Quyền đặt lại (grant) | tối đa 5 phút kể từ lúc xác minh thành công, không vượt hạn phản hồi; hết hạn thì giữ nguyên credential cũ |
- Mỗi tài khoản + phạm vi chỉ có **một** yêu cầu hiệu lực; yêu cầu mới chuyển yêu cầu cũ sang `SUPERSEDED`.
- Tối đa **5 lần xác minh sai** cho một yêu cầu; quá 5 lần yêu cầu chuyển `LOCKED` (`RECOVERY_TOO_MANY_ATTEMPTS`, audit `RECOVERY_REQUEST_LOCKED`), kể cả phản hồi đúng sau đó cũng bị từ chối; phải tạo yêu cầu mới.
- Phản hồi dùng **một lần** (`CONSUMED`); dùng lại → `RECOVERY_REQUEST_CONSUMED`.
- Đồng hồ (ClockGuard) hoặc journal/pending hỏng ⇒ fail closed (`RECOVERY_STORE_CORRUPT` hoặc từ chối).

## 5. Quy tắc kiểm tra tại ứng dụng (mọi bước phải đạt)
1. Tiền tố `HAKRA1.`, 3 phần, độ dài; chữ ký Ed25519 trong miền trên bằng khóa ghim; payload chuẩn tắc; đúng tập trường; `kid` khớp khóa ghim.
2. `purpose` = RESET_ADMIN_PASSWORD; `scope.kind` thuộc **capability** của sản phẩm (Báo cáo ngày: chỉ COMPANY_ADMIN).
3. Có yêu cầu đang chờ do **chính ứng dụng** lưu, trạng thái PENDING; `requestHash` khớp; `product, purpose, machine, installationId, requestId, scope` khớp yêu cầu.
4. Khớp môi trường thật: sản phẩm, thiết bị, bản cài, `companyId`, `mst` (từ giấy phép đã xác minh), `databaseId`, tài khoản còn là quản trị viên hoạt động.
5. Thời hạn: xem mục 4.
Mã lỗi có tiền tố `RECOVERY_` (ví dụ `RECOVERY_SIGNATURE`, `RECOVERY_NOT_CANONICAL`, `RECOVERY_MST_MISMATCH`, `RECOVERY_GRANT_EXPIRED`, `RECOVERY_UNSUPPORTED`).

## 6. Giao dịch đặt lại (journal bền, DPAPI)
`PREPARED → VERIFIED → STAGED → COMMITTING → COMMITTED → CLEANED`.
- PREPARED: ghi journal + credential mới đã băm. VERIFIED: kiểm lại hạn grant. STAGED: audit `RECOVERY_RESET_AUTHORIZED` (lỗi ghi ⇒ hủy, credential cũ nguyên vẹn).
- COMMITTING: bắt đầu đổi; đổi đúng một tài khoản, xóa khóa tạm của chính nó; đánh dấu CONSUMED; audit `RECOVERY_RESET_COMMITTED`; COMMITTED rồi xóa journal (CLEANED).
- Khởi động lại: trước COMMITTING ⇒ hủy (`RECOVERY_ROLLBACK`), yêu cầu còn dùng được trong hạn; từ COMMITTING ⇒ hoàn tất (credential mới và trạng thái CONSUMED được giữ, không dùng lại phản hồi).
- Không cấp phiên quản trị khi mới xác minh mã; sau khi đặt lại người dùng phải đăng nhập lại. Không đổi vai trò, chế độ tài khoản, tài khoản khác, giấy phép, MST hay dữ liệu. Trạng thái khôi phục dùng khóa DPAPI riêng, không nằm trong sao lưu nghiệp vụ.

## 7. Audit
`RECOVERY_REQUEST_CREATED`, `RECOVERY_RESPONSE_VERIFIED`, `RECOVERY_REJECTED` (kèm mã lỗi), `RECOVERY_RESET_AUTHORIZED`, `RECOVERY_RESET_COMMITTED`, `RECOVERY_ROLLBACK`. Chỉ ghi dấu vân tay `request=<12 hex của requestHash>`; không ghi mật khẩu, khóa hay mã phản hồi.

## 8. Issuer (License Center)
Tab "Khôi phục quản trị": nhập HAKR1; kiểm định dạng, sản phẩm, capability; hiển thị công ty/tài khoản/MST/phạm vi; **bắt buộc** chọn kênh xác minh độc lập, nhập lý do và xác nhận đã xác minh người yêu cầu; **nhập lại mật khẩu khóa** mỗi lần ký; ký xong **kiểm lại chữ ký**; **ghi sổ bền (requestId, responseId, lý do, kênh, hạn) trước khi trả mã**, ghi lỗi thì không phát hành; mỗi `requestId` chỉ cấp một lần. Sổ không chứa mật khẩu hay khóa riêng.

## 9. Sổ khả năng sản phẩm (capability registry)
| Sản phẩm | Phạm vi hỗ trợ | Ghi chú |
|---|---|---|
| `com.hakgroup.baocaongay` | COMPANY_ADMIN | Install Admin dùng Windows Authentication; không đặt lại mật khẩu Windows qua License Center (INSTALL_ADMIN → `RECOVERY_UNSUPPORTED`) |
Sản phẩm khác: do License Center thêm khi từng ứng dụng cài adapter; không tự thêm trust key.

## 10. Chuyển tiếp từ HAKA4 legacy
Xem `HAK_RECOVERY_PROTOCOL_DRAFT_V1.1.md` §6–7 (inventory M0, cutover M1–M4) và `HAK_RECOVERY_MIGRATION_STANDARD` (bàn giao #36). Production giữ khôi phục 2.6.1 cho đến khi đóng R0–R6; candidate thử vô hiệu hóa HAKA4-reset chỉ sau khi Recovery mới đạt nghiệm thu.
