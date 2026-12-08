# Báo cáo tự kiểm định kênh trao đổi mã hóa (desktop-app/tests/exchange)

Phạm vi: PR #41, nhánh `claude/acceptance-docs`, Issue #36. Chủ sở hữu đã duyệt có điều kiện kênh X25519 + AES-GCM và yêu cầu tự kiểm định đầy đủ trước khi dùng với giấy phép production thật. Mọi dữ liệu kiểm thử là **giả**; không dùng mã HAK thật. Kết luận dựa trên mã và test đã chạy; **chưa có đánh giá độc lập bên thứ ba**.

## 1. Lỗ hổng tìm thấy ở bản v1 và đã sửa
| # | Phát hiện (v1) | Mức | Bằng chứng | Sửa (v2) |
|---|---|---|---|---|
| 1 | **Phản hồi không xác thực.** Phản hồi chỉ được mã hóa tới khóa công khai của runner; ai biết khóa công khai runner (không bí mật) đều tạo được "phản hồi" mà runner chấp nhận. Chạy lại mã v1 từ git: runner mở thành công phản hồi do kẻ gian tạo. | Cao | PoC chạy trên `exchange.mjs` v1 (commit `91690a6`): in `runner CHẤP NHẬN phản hồi giả` | Mọi gói được ký Ed25519 bằng khóa ký trao đổi riêng; runner ghim fingerprint của người cấp phép và kiểm chữ ký **trước** khi giải mã. Test `GIẢ MẠO PHẢN HỒI...`, `GIẢ MẠO sid...` |
| 2 | **Yêu cầu không xác thực người gửi**, và khóa trả lời do chính gói yêu cầu tự khai trong bản rõ: kẻ gian gửi yêu cầu kèm khóa của hắn để xin giấy phép/đổi hướng phản hồi. | Cao | Đọc mã v1 (`replyKey` nằm trong plaintext) | Yêu cầu được ký bởi danh tính phiên của runner; người cấp phép ghim fingerprint runner nhận ngoài kênh; phản hồi chỉ gửi tới định danh đã xác thực. Test `GIẢ MẠO NGƯỜI GỬI yêu cầu` |
| 3 | `productId` và mục đích yêu cầu không nằm trong AAD. | Trung bình | Đọc mã v1 | Thêm `productId`, `purpose` vào AAD **và** phần được ký; mở gói phải khớp. Test `sai productId / ... / purpose` |
| 4 | Fingerprint v1 chỉ bao khóa mã hóa; HKDF `info` không gắn danh tính hai bên. | Thấp | Đọc mã v1 | Fingerprint = SHA-256 trên cả khóa mã hóa lẫn khóa ký; `info` = loại + fp người nhận + fp người gửi |
| 5 | TTL tối đa 1 giờ, mặc định 15 phút (dài cho gói nhạy cảm). | Thấp | Đọc mã v1 | Mặc định 300 s, tối đa 900 s (chỉ gói trao đổi; TTL giấy phép HAK V4 không đổi). Test `TTL ngắn` |

## 2. Bảng kiểm định
Kết luận: ĐẠT = đạt không cần sửa; SỬA = đã sửa trong đợt này; GHI CHÚ = giới hạn còn lại cần biết.

| Mục kiểm định | Kết luận | Kết quả thực tế | Test chứng minh |
|---|---|---|---|
| Thư viện mật mã chuẩn | ĐẠT | `exchange.mjs` chỉ import `node:crypto/fs/os/path`; không `Math.random`; không gói ngoài | `test-exchange`: "chỉ dùng thư viện chuẩn" |
| HKDF-SHA256 salt/info đúng; không dùng ECDH thô làm khóa | ĐẠT (info được SỬA) | Giải lại thủ công bằng HKDF(salt=nonce, info=`hak-exchange-v2|loại|rfp|sfp`) ra đúng bản rõ; ECDH thô, sai salt, sai info đều thất bại | "HKDF-SHA256 đúng salt/info; KHÔNG dùng ECDH thô" |
| Nonce AES-GCM 96-bit không tái sử dụng với cùng khóa | ĐẠT | Khóa tạm X25519 mới mỗi gói + salt HKDF riêng ⇒ khóa AES mới mỗi gói; IV 12 byte ngẫu nhiên. 3000 gói: 3000 IV, 3000 khóa tạm, 3000 nonce khác nhau; 500 khóa AES dẫn xuất khác nhau | "nonce GCM 96-bit/khóa/khóa tạm KHÔNG trùng qua 3000 gói" |
| Xác minh nguồn gốc & fingerprint khóa công khai người nhận | ĐẠT/SỬA | `seal` từ chối khi fingerprint không khớp; đổi riêng khóa ký hoặc riêng khóa mã hóa đều đổi fingerprint | "seal từ chối khi fingerprint đã xác minh sai", "fingerprint ... bao trùm cả khóa mã hóa lẫn khóa ký", CLI `wrong` |
| Xác thực người gửi (hai bên) | SỬA | Mọi gói ký Ed25519, người nhận ghim fingerprint người gửi bắt buộc (`expectedSenderFingerprint`); giả mạo, dán sid giả, cắt chữ ký đều bị từ chối | 5 test "GIẢ MẠO..." và "chữ ký bị cắt/sai/thiếu" |
| Ràng buộc Product ID, Run ID, attempt, Session ID, purpose | SỬA (productId, purpose mới) | Sai bất kỳ trường ⇒ `BAD_BINDING`; sửa trong gói thì `BAD_SIGNATURE`/GCM từ chối | "sai productId / runId / attempt / sessionId / purpose", "sửa riêng trường productId/purpose" |
| Ràng buộc phản hồi với nonce yêu cầu (`ref`) | ĐẠT | Phản hồi cho yêu cầu A không mở được cho yêu cầu B | "phản hồi ràng buộc nonce yêu cầu (ref)" |
| Toàn vẹn | ĐẠT | Sửa `ct/tag/iv/eph/nonce/exp` ⇒ chữ ký sai trước khi giải mã; kể cả ký lại, GCM vẫn `TAMPERED`; gói hỏng không đốt nonce | "toàn vẹn...", "GCM tự bảo vệ độc lập" |
| Chống phát lại | ĐẠT (giới hạn) | Sổ nonce ghi bền có khóa tệp; dùng lại ⇒ `REPLAY`; sổ không chứa bí mật | "tái sử dụng bị chặn..." ; giới hạn: chỉ trên máy giữ sổ |
| Từ chối sai phiên / hết hạn | ĐẠT | Sai `sessionId`, hết hạn, `exp` quá xa (đồng hồ độc hại) đều bị từ chối | "sai productId/...", "TTL ngắn" |
| TTL gói ngắn | SỬA | 300 s mặc định, tối đa 900 s | "TTL ngắn" |
| Không log nội dung giải mã | ĐẠT | Thư viện không có lệnh in; CLI chỉ ghi ra tệp 0600; stdout/stderr của CLI và log bắt được không chứa bản rõ hay khóa riêng; HTML không có `console.*`, không phát sinh console trong Chromium | "thư viện không ghi gì ra stdout/stderr", CLI end-to-end, "HTML không gọi mạng, không ghi log" |
| Không lưu khóa riêng trong repo | ĐẠT | Quét 357 tệp theo dõi bằng 5 mẫu (PEM, OpenSSH, PKCS8 base64url X25519/Ed25519, PKCS8 hex kèm khóa, JWK có `d`): không có. Một khớp giả (tiền tố PKCS8 đứng riêng trong `docs/recovery-protocol-draft/make-vectors.mjs`, seed thử công khai) đã được xem xét và loại bằng cách siết mẫu. `.gitignore` chặn `*.key`, `*.dec`, `*.meta.json`, sổ nonce | `test-repo-secrets.mjs` |
| Dọn dữ liệu nhạy cảm sau phiên | ĐẠT (giới hạn) | `cleanup` ghi đè 0 rồi xóa; thư mục phiên 0700, khóa 0600; bản rõ/khóa trong bộ nhớ được `fill(0)`; nút "Xóa mọi thứ" ở HTML. Giới hạn: Windows không có 0600/0700 (cần ACL); ghi đè không bảo đảm trên SSD/FS journaling | "dọn dữ liệu tạm", HTML test `xóa bộ nhớ` |
| Công cụ HTML offline | ĐẠT | Không URL/`fetch`/XHR/script ngoài; CSP `default-src 'none'; connect-src 'none'`; 0 yêu cầu mạng trong Chromium thật; không `localStorage`/cookie; tương thích chéo hai chiều với CLI Node (khóa PKCS8 Node nạp được vào HTML) | `test-html-compat.mjs` (9 ca) |
| Không đóng gói vào EXE production | ĐẠT | `build.files` là danh sách trắng; tập tệp khớp mẫu không có tệp nào dưới `tests/`; `extraFiles/extraResources` không chạm; mã sản phẩm và script dựng/phát hành không tham chiếu `tests/exchange`. Chưa có gói dựng sẵn trong môi trường này nên **chưa kiểm được `win-unpacked`/asar thực tế** | `test-not-in-production.mjs` |

## 3. Chuỗi tin cậy
Xem `desktop-app/tests/exchange/README.md` mục "Chuỗi tin cậy". Tóm tắt điều con người phải xác minh ngoài kênh: (1) fingerprint người cấp phép → người vận hành; (2) fingerprint khóa phiên runner + `runId/attempt/sessionId/productId/purpose` → người cấp phép; (3) SHA-256 của `hak-owner-exchange.html`. Không bước nào thay thế được bằng công cụ.

## 4. Giới hạn còn lại
- Gốc tin cậy là việc đối chiếu fingerprint của con người; không có PKI/thu hồi khóa.
- Không bí mật chuyển tiếp với khóa người nhận tĩnh (lộ khóa riêng người nhận + bắt được gói cũ ⇒ giải mã được gói đó). Giảm rủi ro bằng khóa theo phiên và xóa sau phiên.
- Khóa riêng lưu văn bản trong tệp 0600, không mật khẩu.
- Sổ nonce chỉ cục bộ; bản HTML chỉ nhớ trong phiên trang; mất sổ trong thời gian TTL cho phép mở lại gói còn hạn.
- Trình duyệt tối thiểu cho HTML: Chrome/Edge 133+, Firefox 129+, Safari 17+ (cần WebCrypto X25519/Ed25519); mới kiểm thực tế trên Chromium 158. Firefox/Safari **chưa chạy test**.
- Runner GitHub-hosted vẫn không phù hợp cho dữ liệu giấy phép thật (log/artifact có thể công khai).
- Chưa có kiểm tra thời gian-hằng (constant-time) ngoài `timingSafeEqual` cho so khớp fingerprint; chưa có fuzzing/đánh giá bên thứ ba.
- Gói cũ v1 không còn được chấp nhận (cố ý). `desktop-app/tests/owner-exchange.ps1`/luồng nghiệm thu hiện tại chưa chuyển sang kênh v2 (xem báo cáo sự cố mục 6).

## 5. Cách chạy lại
```
node desktop-app/tests/exchange/test-exchange.mjs
node desktop-app/tests/exchange/test-not-in-production.mjs
node desktop-app/tests/exchange/test-repo-secrets.mjs
cd app && HAK_REQUIRE_BROWSER=1 node ../desktop-app/tests/exchange/test-html-compat.mjs
```
CI: các bước tương ứng trong `.github/workflows/ci.yml` (job `build-test` chạy test HTML với Chromium; job Windows chạy test không-đóng-gói và quét khóa riêng cạnh bước "Self-test the encrypted exchange tool").
