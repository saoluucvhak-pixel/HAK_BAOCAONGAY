# HAK_BAOCAONGAY_ACCEPTANCE_CHECKLIST — Danh mục nghiệm thu Báo cáo ngày HAK

150 tiêu chí đối chiếu: **72 TC** (ứng dụng) + **48 LC** (cấp phép/issuer/verifier, theo phạm vi) + **30 BC** (nghiệp vụ Báo cáo ngày). Trạng thái từng tiêu chí, kèm bằng chứng và SHA, nằm ở `HAK_ACCEPTANCE_MATRIX.md` (sinh từ kết quả CI, không điền tay).

## 1. Quy ước trạng thái
- **PASS**: kiểm bằng test tự động đã chạy xanh trên CI ở đúng mức yêu cầu (không dùng mock thay cho E2E khi tiêu chí đòi E2E).
- **PARTIAL**: có mã/test ở mức đơn vị hoặc tích hợp, thiếu E2E, giao diện hoặc thử tay.
- **IMPLEMENTED** không đồng nghĩa PASS.
- **BLOCKED**: cần quyết định, giao thức hoặc môi trường chưa có. **NOT_RUN**: chưa chạy. **N/A**: không áp dụng, có lý do. **FAIL**: sai lệch đã biết.
- CI bị hủy, bị bỏ qua, hết giờ hoặc thiếu artifact **không phải PASS**. Kết quả của SHA cũ không dùng cho SHA mới.

## 2. Tiêu chí BC (nghiệp vụ Báo cáo ngày)
| ID | Điều kiện nghiệm thu |
|---|---|
| BC-01 | Cách ly dữ liệu báo cáo giữa các công ty |
| BC-02 | IndexedDB không đọc/ghi chéo công ty |
| BC-03 | LocalStorage và cấu hình độc lập |
| BC-04 | Google Sheets và token độc lập theo hồ sơ |
| BC-05 | Đồng bộ đúng spreadsheet và context |
| BC-06 | Không nhân đôi phiếu cân khi nhập lại |
| BC-07 | Bảo toàn số liệu thu mua |
| BC-08 | Quy đổi đơn vị đúng quy tắc hiện hành |
| BC-09 | Bảo toàn đơn giá thu mua |
| BC-10 | Thành tiền và thanh toán khớp dữ liệu nguồn |
| BC-11 | Bảo toàn đề nghị thanh toán |
| BC-12 | Bảo toàn số liệu xuất hàng |
| BC-13 | Phân bổ khối lượng theo tàu chính xác |
| BC-14 | Không phân bổ trùng khối lượng |
| BC-15 | Báo cáo tồn kho và cân đối khớp |
| BC-16 | Sổ tiền vay không mất hoặc trùng giao dịch |
| BC-17 | Dư nợ đầu kỳ giữ nguyên |
| BC-18 | Gốc, lãi và dư nợ cuối kỳ khớp |
| BC-19 | Đối chiếu giao dịch ngân hàng chính xác |
| BC-20 | Bảo toàn số liệu hỗ trợ, hoa hồng |
| BC-21 | Lịch sử hồ sơ lâm sản không mất |
| BC-22 | Bảng kê lâm sản khớp dữ liệu nguồn |
| BC-23 | Không sửa ngầm mẫu và chứng từ lịch sử |
| BC-24 | Word, Excel, PDF khớp số liệu |
| BC-25 | Bảo toàn độ chính xác và làm tròn |
| BC-26 | Bộ lọc thời gian không làm sai số liệu |
| BC-27 | Offline cache không trả nhầm dữ liệu công ty |
| BC-28 | Mất kết nối không ghi đè dữ liệu mới |
| BC-29 | Sao lưu và phục hồi theo năm đầy đủ |
| BC-30 | Đối chiếu toàn bộ số liệu trước/sau nâng cấp |

TC-01–TC-72 và LC-01–LC-48 lấy từ `HAK_APP_ACCEPTANCE_CHECKLIST.md` (V1.0 của Group); các dòng thuộc issuer ngoài phạm vi repo được ghi theo bằng chứng của `HAK-CapPhep-MoiApp.html`.

## 3. Cổng phát hành
| Cổng | Điều kiện |
|---|---|
| G0 | Manifest, baseline, phạm vi và quyền hạn đầy đủ |
| G1 | Security, unit, integration, fault injection đạt |
| G2 | E2E thật, đa công ty và nghiệp vụ đạt |
| G3 | Bộ cài production, nâng cấp và bảo toàn dữ liệu đạt |
| G4 | Full CI đúng SHA xanh, không còn blocker bắt buộc |
| G5 | Quyền merge, branch protection và kiểm tra `main` đáp ứng |

Không merge chỉ vì CI xanh. Release, tag, ký số, publish là quyền riêng. Nếu còn blocker P0/P1 bắt buộc, giữ PARTIAL/BLOCKED.

## 4. Mỗi lần nghiệm thu phải ghi
Mã test, SHA, môi trường, lệnh chạy, fixture, expected, actual, kết quả, liên kết log/artifact, thời điểm. Tiếng Việt, có bằng chứng thực tế, phân biệt rõ: đã sửa, đã chạy, đã đạt, đang triển khai, chưa chạy, bị chặn, không áp dụng, quyết định cần chủ dự án phê duyệt.
