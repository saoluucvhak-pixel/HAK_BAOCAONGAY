# LC-01 — Yêu cầu phụ thuộc duy nhất gửi đầu mối HAK-CapPhep / License Center

Mục đích: đóng phần còn lại của LC-01 và RC-55 (tương thích vector V4 lịch sử do issuer chính thức ký). Chỉ phần này giữ PARTIAL; mọi tiêu chí khác không phụ thuộc.

## Đã có bằng chứng tự động (không cần chủ sở hữu)
- Mã issuer lịch sử `HAK-CapPhep.html` ở tag `installer-v2.6.0-16.1` (d9de748) và `installer-v2.6.1-19.1` (d59b55d), sao nguyên văn vào `desktop-app/tests/fixtures/historical-issuer/` (có SHA-256, đối chiếu với `git show <tag>`), được điều khiển bằng Chromium để cấp HAKA4 + `.haksetup`; đầu ra được bộ xác minh hiện hành kiểm (bản tham chiếu Node trong build-test; HAK-License.exe C# trên Windows CI). Test: `app/tests/test-issuer-backcompat.mjs`.
- Khóa dùng là khóa thử. Đây là mã issuer lịch sử, KHÔNG phải vector ký bằng khóa HAK production.
- Issuer `2.6.1-27.1`/`2.7.0-44.1` (trùng bản hiện hành) ghim khóa công khai HAK chính thức nên không cấp được bằng khóa thử.

## Việc cần từ đầu mối cấp phép (một yêu cầu)
| Mục | Nội dung |
|---|---|
| Phiên bản cần đối chiếu | Issuer đã cấp thật cho khách ở 2.6.1 và 2.7.0 (`installer-v2.6.1-27.1`, `installer-v2.7.0-44.1`) |
| Định dạng vector | Một bộ gồm: mã HAK4 (chuỗi `HAK4.…`), mã HAKA4 (`HAKA4.…`), tệp `.haksetup` (`haksetup-ed25519-v4`) cho CÙNG một yêu cầu; kèm khóa công khai Ed25519 dùng ký (đã công khai: x=`aS9Vy_CfraLPjzI_TEcJWjDoccAnhxdN_E54iPQOE_E`) |
| Product ID | `com.hakgroup.baocaongay` |
| Kết quả mong đợi | Bộ xác minh 2.7.1 chấp nhận khi chạy trên đúng máy sinh mã HAK4; từ chối khi máy khác (đã có test âm tương ứng) |
| Cách làm khuyến nghị | Dùng máy QA đã cài 2.7.0 chính thức để sinh HAK4 (chính là gói nghiệm thu nâng cấp TC-66/RC-59) nên MỘT lần cấp phục vụ cả LC-01 lẫn nâng cấp production |
| Xác minh nguồn | Người cấp ghi lại SHA-256 của `HAK-CapPhep.html` đã dùng (kỳ vọng `fa40884c35434004069acda79e3024f1c19a6b13bc41be026ed076f51a6f0349`) và SHA-256 của `.haksetup` |
| Chuyển an toàn | Kênh riêng đã xác thực (không Issue/PR/CI/artifact công khai); không cần và không được gửi khóa riêng hay giấy phép production của khách |
