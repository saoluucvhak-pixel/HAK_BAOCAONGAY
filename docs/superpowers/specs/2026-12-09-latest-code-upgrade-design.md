# Nâng cấp code theo phiên bản GitHub mới nhất

## Intent

Nâng cấp code tại `main` đến commit mới nhất đã đồng bộ, rà lỗi thực tế, và sửa chỉ các lỗi được test tái hiện hoặc xác nhận bằng review. Không dựng bộ cài, không phát hành, không commit hoặc push trừ khi chủ sở hữu yêu cầu sau.

## Goals

- Nằm trên `main` đồng bộ với `origin/main`.
- Chạy baseline build, lint, test app và test desktop tập trung.
- Phân biệt lỗi mã nguồn, lỗi test harness và thiếu công cụ môi trường.
- Sửa lỗi test/harness có thể tái hiện bằng cách nhỏ và có regression test.
- Báo PASS/FAIL/PARTIAL theo bằng chứng thực tế.

## Non-goals

- Không tạo hoặc ký NSIS/EXE.
- Không tạo GitHub Release/tag.
- Không thay Product ID, App ID, khóa giấy phép, giao thức HAK4/HAKA4 hoặc chính sách HAKR1.
- Không đổi công thức kế toán hoặc business baseline.

## Constraints

- Giữ nguyên behavior và API công khai trừ lỗi được xác nhận.
- Không ghi đè thay đổi người dùng trong worktree.
- Generated output từ build không được giữ nếu không thuộc diff yêu cầu.
- Validation dùng test nhỏ nhất trước, rồi suite rộng phù hợp môi trường.

## Approaches

1. **Sửa toàn bộ thất bại danh mục:** có thể sửa nhầm số liệu hoặc test; loại trừ PDF khi thiếu Poppler.
2. **Baseline trước, rồi sửa nguyên nhân xác nhận:** dùng Poppler nếu môi trường thiếu, sửa test Windows cho URL/line ending, chạy lại suite. Đây là cách được chọn.
3. **Chỉ báo cáo không sửa:** không đủ yêu cầu “nâng cấp code”.

## Review Note

Trình duyệt trên máy có thể thiếu Poppler (`pdfinfo`, `pdftotext`), nên không coi thiếu công cụ là lỗi sản phẩm. Test đường dẫn license hiện dùng `URL.pathname` trực tiếp và đã gây URL sai trên Windows; test dòng hướng dẫn cũng đang so nội dung có thể khác newline CRLF/LF.
