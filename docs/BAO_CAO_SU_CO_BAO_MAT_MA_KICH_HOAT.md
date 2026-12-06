# Báo cáo xử lý sự cố bảo mật: mã kích hoạt đi qua kênh công khai

Trạng thái: **đang xử lý**. Phạm vi: repo công khai `saoluucvhak-pixel/HAK_BAOCAONGAY`, PR #41, nhánh `claude/acceptance-docs`.
Báo cáo này không chứa giá trị mã yêu cầu, mã phản hồi hay nội dung `.haksetup`.

## 1. Bối cảnh
Bước nghiệm thu nâng cấp production (`desktop-app/tests/production-upgrade-flow.ps1`, job `production-upgrade-acceptance` trong `.github/workflows/release-installer.yml`) trao đổi với chủ sở hữu qua comment Issue #36, bằng `desktop-app/tests/owner-exchange.ps1`:
- runner in mã yêu cầu (tiền tố `HAK4.`) bằng `::notice` vào log Actions và đăng lên Issue;
- chủ sở hữu trả mã phản hồi (`HAKA4.`) cùng tệp `.haksetup` (base64) bằng comment.

Repo công khai nên Issue, log Actions và artifact đều đọc được từ bên ngoài. Chủ sở hữu **cấm tiếp tục kênh này**.

## 2. Phạm vi lộ
Theo mô tả của chủ sở hữu và agent chính (chưa tự kiểm chứng lại trên GitHub trong phiên này):
- Comment trên Issue #36 từng công khai vài phút rồi bị xóa. Thời gian đó đủ để bị người khác hoặc dịch vụ lưu trữ tự động sao chép; **không thể khẳng định rằng chưa từng bị sao chép**.
- Dòng `##[notice]HAK4…` (mã YÊU CẦU) nằm trong log của các run: 47568026106, 47568699296, 47569361624, 47579018472, 47581267854, 47593677053. Các log này còn công khai cho đến khi bị xóa.
- Artifact có dữ liệu thô đã được xóa/thay bằng bằng chứng ẩn danh (commit `ff6e8f8`).

Cần xác nhận thêm với chủ sở hữu: mỗi mã phản hồi/`.haksetup` từng xuất hiện trong comment thuộc loại giấy phép nào (QA hay production) và đã dùng cho bản cài nào. Báo cáo này chưa có dữ kiện đó.

## 3. Đánh giá khả năng tái sử dụng (đọc từ mã nguồn)
Nguồn: `desktop-app/licensing/LicenseProtocol.cs`, `Program.cs`. Chỉ nêu điều đọc được:

**Mã yêu cầu `HAK4.`** (`NewSession`): là JSON base64url gồm `product`, `machine` (dấu vân tay máy), `nonce` 16 byte, và khóa **công khai** X25519 của phiên. Khóa riêng của phiên không nằm trong mã. Lộ mã yêu cầu làm lộ định danh máy thử và khóa công khai, không làm lộ khả năng giải mã hay ký.

**Mã phản hồi `HAKA4.`** (`VerifyResponse`): là chữ ký Ed25519 của HAK trên chuỗi `"hak-unlock-v4\n" + <đúng mã yêu cầu>`. Vì ký trên toàn bộ mã yêu cầu (có nonce và khóa phiên), phản hồi chỉ khớp với **một mã yêu cầu cụ thể**. Mã không có hạn dùng riêng trong chính nó.

**Tệp `.haksetup`** (`OpenSetup`):
- chữ ký Ed25519 trên `"hak-setup-v4\n" + body`; trong body có `request` phải trùng đúng mã yêu cầu của phiên (nếu không: "File phản hồi thuộc mã yêu cầu khác");
- kiểm `product` và `machine` của yêu cầu so với máy hiện tại;
- kiểm hạn: `expiresAt > now`, `issuedAt <= now + 600s`, `expiresAt > issuedAt`;
- cấu hình công ty được mã hóa AES-256-GCM, khóa dẫn xuất bằng HKDF từ ECDH giữa khóa riêng phiên (trên máy cài) và khóa tạm của HAK. Không có khóa riêng của phiên thì không giải mã được.

**Dùng một lần:** trong mã đọc được **không có sổ đăng ký phản hồi đã dùng phía HAK hay phía máy**. Ràng buộc "một lần" thực chất đến từ phiên tạm: ở nhánh `accept-install-qa` (`Program.cs`) tệp `.pending-qa` chứa khóa riêng phiên (bảo vệ DPAPI phạm vi người dùng hiện tại) bị xóa ngay khi chấp nhận. Chưa kiểm chứng nhánh production tương đương trong báo cáo này.

**Kết luận từ mã nguồn:** một người chỉ có bản sao mã phản hồi/`.haksetup` từng lộ không thể dùng nó để kích hoạt máy khác (sai `machine`, sai mã yêu cầu) và không giải mã được cấu hình nếu không có khóa riêng của phiên gốc. Rủi ro còn lại:
1. Máy/phiên gốc còn tệp phiên chưa xóa, hoặc kẻ tấn công kiểm soát máy đó: có thể kích hoạt lại cho đến `expiresAt`.
2. Giấy phép đã cấp có hiệu lực đến `expiresAt`; lộ không làm nó tự hết hạn.
3. Mã nguồn không chống phát lại trên cùng máy-cùng phiên: không có sổ đã dùng.
4. Lộ mã yêu cầu cho biết fingerprint máy thử (thông tin định danh, không phải bí mật cấp phép).

Đánh giá này dựa trên đọc mã, chưa phải kết quả kiểm thử tấn công.

## 4. Đề xuất thu hồi/cấp lại
- Máy thử CI/QA đã dùng các mã lộ: coi giấy phép cấp qua kênh đó là **đã lộ**; hủy bản cài và cấp lại bằng kênh mã hóa riêng (`desktop-app/tests/exchange/`) cho lần nghiệm thu sau. Nếu giấy phép đó có hạn ngắn thì để tự hết hạn, nếu dài hạn thì thu hồi theo quy trình HAK.
- Nếu bất kỳ mã/`.haksetup` lộ nào thuộc máy production thật: chủ sở hữu quyết định cấp lại giấy phép cho máy đó với `machine`/phiên mới. Chưa có dữ kiện cho thấy điều này đã xảy ra.
- **Không** cần xoay khóa ký Ed25519 của HAK dựa trên sự cố này: không có private key/vault/mật khẩu nào bị đưa vào kênh theo mô tả (cần chủ sở hữu xác nhận). HAK V4 không đổi.

## 5. Việc đã làm
- Xóa comment trên Issue #36.
- Xóa dữ liệu thô khỏi artifact, thay bằng bằng chứng ẩn danh; chặn trao đổi công khai mặc định (commit `ff6e8f8`).
- Thêm công cụ trao đổi mã hóa hai chiều thay thế (`desktop-app/tests/exchange/`): X25519 + HKDF + AES-256-GCM, fingerprint xác minh ngoài kênh, ràng buộc `runId/attempt/sessionId/loại/exp/nonce`, sổ nonce chống tái sử dụng, dọn khóa tạm, vận chuyển bằng tệp cục bộ trên máy cách ly. Có kiểm thử với dữ liệu giả.
- Tự kiểm định kênh (xem `docs/BAO_CAO_KIEM_DINH_KENH_TRAO_DOI.md`): phát hiện bản v1 chỉ mã hóa, **không xác thực người gửi** (kẻ biết khóa công khai giả được phản hồi; đã tái hiện bằng mã v1). Bản v2 thêm chữ ký Ed25519 bằng khóa ký trao đổi riêng (không phải khóa cấp phép HAK) và ghim fingerprint hai chiều, ràng buộc thêm `productId`/`purpose`, TTL gói 300 s (tối đa 900 s). Thêm công cụ HTML offline cho người cấp phép, test không đóng gói vào EXE production và quét khóa riêng trong repo.

## 6. Việc còn lại
- Xóa log các run nêu ở mục 2 (agent chính thực hiện).
- Dùng kênh v2 (đã ký hai chiều) thay bản v1 ở mọi nơi; kênh chỉ được dùng với giấy phép production thật sau khi chủ sở hữu duyệt báo cáo kiểm định.
- Chuyển `owner-exchange.ps1`/`production-upgrade-flow.ps1` sang kênh tệp mã hóa trên máy thử cách ly do HAK kiểm soát, hoặc runner self-hosted với kênh mã hóa riêng; không in mã vào log.
- Chủ sở hữu xác nhận mục 2 (loại giấy phép của các mã từng lộ) và quyết định thu hồi/cấp lại theo mục 4.
- Cân nhắc rà soát GitHub (cache/forks/archive bên thứ ba) không thể thực hiện từ repo này.

## 7. Kết quả xóa log
Xóa bằng `DELETE actions/runs/{id}/logs`, kiểm lại bằng `GET .../logs`: cả sáu run trả 404 (2026-12-06). Việc xóa log không chứng minh mã chưa từng bị sao chép.

| Run | Đã xóa log? | Thời điểm | Ghi chú |
|---|---|---|---|
| 47568026106 | Có (404 sau xóa) | 2026-12-06 | Bằng chứng ẩn danh đã lưu trong docs/evidence |
| 47568699296 | Có (404 sau xóa) | 2026-12-06 | Bằng chứng ẩn danh đã lưu trong docs/evidence |
| 47569361624 | Có (404 sau xóa) | 2026-12-06 | Bằng chứng ẩn danh đã lưu trong docs/evidence |
| 47579018472 | Có (404 sau xóa) | 2026-12-06 | Bằng chứng ẩn danh đã lưu trong docs/evidence |
| 47581267854 | Có (404 sau xóa) | 2026-12-06 | Bằng chứng ẩn danh đã lưu trong docs/evidence |
| 47593677053 | Có (404 sau xóa) | 2026-12-06 | Bằng chứng ẩn danh đã lưu trong docs/evidence |
