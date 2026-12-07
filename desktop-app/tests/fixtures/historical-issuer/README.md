# Bộ phát hành (issuer) lịch sử — bản sao nguyên văn từ tag phát hành (LC-01, RC-55)

Mỗi tệp là `desktop-app/licensing/HAK-CapPhep.html` đúng như đã phát hành ở tag tương ứng (lấy bằng `git show <tag>:desktop-app/licensing/HAK-CapPhep.html`). Không sửa.
Chúng KHÔNG chứa khóa: khóa ký do bài kiểm thử tạo (khóa thử) hoặc nạp từ khóa thử của CI. Đây là bản mã ISSUER lịch sử; đầu ra của chúng (HAK4→HAKA4/.haksetup) được cho bộ xác minh HIỆN HÀNH kiểm. Đây KHÔNG phải vector ký bằng khóa HAK production.

| Tệp | Tag | Commit |
|---|---|---|
| installer-v2.6.0-16.1.HAK-CapPhep.html | installer-v2.6.0-16.1 | d9de748d44cc215a8be9a151e1f6e405ae4a332b |
| installer-v2.6.1-19.1.HAK-CapPhep.html | installer-v2.6.1-19.1 | d59b55d5030e9d521d8caef9a61ff4690eb71c34 |

Còn thiếu để đóng hẳn LC-01: vector HAK4/HAKA4/.haksetup do issuer chính thức ký bằng khóa HAK production (xem docs/evidence/lc01-historical-vector-request.md).

Issuer 2.6.1-27.1 và 2.7.0-44.1 (trùng nội dung bản hiện hành, SHA-256 fa40884c…) ghim khóa công khai HAK chính thức và từ chối khóa thử; chỉ cấp được bằng khóa production nên không đưa vào bộ kiểm thử tự động.
