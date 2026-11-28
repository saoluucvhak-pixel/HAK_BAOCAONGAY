# Cấu hình tách tab, định dạng riêng cho báo cáo xuất, thư mục lưu và PDF kiểm lâm

Ngày: 2026-11-28. Trạng thái: chờ duyệt.

## Mục đích
Người dùng (kế toán HAK) cần: (1) tìm cài đặt dễ hơn, (2) ngày/số trên màn hình khác với ngày/số trong báo cáo xuất, (3) nút "Chọn thư mục lưu" của Báo cáo kiểm lâm dùng được, (4) có thêm PDF.

## Mục tiêu
- Trang Cấu hình có 3 tab: **Cài đặt và định dạng**, **Tham số báo cáo**, **Thông tin công ty**.
- Hai bộ định dạng độc lập, mỗi bộ gồm ngày và số: "Trong phần mềm" và "Báo cáo xuất (Excel/Word/PDF)". Mặc định hai bộ giống nhau và giống hành vi hiện tại.
- Nút "Chọn thư mục lưu" hoạt động trong app desktop; nhớ thư mục; lưu file theo khoảng ngày.
- Nút "Xuất PDF" cho Báo cáo kiểm lâm, cùng biểu mẫu 04/14/29 như bản Word.

## Ngoài phạm vi
- Không đổi nội dung biểu mẫu, quy định QD-001, nguồn dữ liệu Google Sheets.
- Không đụng bộ cài, kích hoạt, giấy phép HAK.
- Không thêm định dạng ngày/số mới ngoài các lựa chọn đang có (dd/mm/yyyy, dd-mm-yyyy, yyyy-mm-dd; số kiểu vi-VN/en-US).

## Điều không được xảy ra
- Đổi định dạng màn hình làm thay đổi file xuất, hoặc ngược lại.
- Nút thư mục hiện ra mà bấm không có tác dụng (như hiện nay).
- Mở tab mới làm mất dữ liệu cấu hình đã lưu.

## Ràng buộc
- Web chạy cả trong trình duyệt thường lẫn app Electron; chỉ app desktop có API lưu thư mục (`window.api`).
- Main process Electron không tin dữ liệu từ giao diện: kiểm tra nguồn IPC (`isTrustedAppUrl`), chuẩn hóa tên file, chỉ ghi trong thư mục người dùng đã chọn.
- Thay đổi ở `app/` phải được dựng lại vào `app/dist/index.html` và chép sang `desktop-app/app/index.html`; CI kiểm tra khớp.

## Các hướng đã cân nhắc (đã chọn: A)
- **A. Hai bộ lưu riêng**, báo cáo xuất đọc bộ "xuất". Chọn vì khớp yêu cầu "ngày riêng, số riêng" và không đổi hành vi nếu người dùng không chỉnh.
- B. Một bộ chung. Không đáp ứng yêu cầu.
- C. Hỏi định dạng ở mỗi lần xuất. Nhiều thao tác, trái với việc đặt trong Cài đặt.

## Thiết kế
1. **Tab cấu hình** (`app/index.html`, `src/components/` cấu hình): thêm tab "Tham số báo cáo" (chuyển khối "Tham số báo cáo lâm sản & Quy định" sang) và đổi "Cài đặt chung" thành "Cài đặt và định dạng" (chứa: định dạng ngày/số trong phần mềm, định dạng ngày/số báo cáo xuất, nút định dạng số chữ số thập phân hiện có, tài khoản đăng nhập). Tab "Thông tin công ty" giữ nguyên.
2. **Định dạng** (`src/utils/display-format.js`): lưu hai khóa (`screen`, `export`), mặc định bằng nhau; thêm hàm đọc cho "export" dùng bởi `forestry-documents.js`, `excel-export.js` và PDF. Gắn các ô chọn (hiện `initDisplayFormat` tham chiếu `settingsNumberFormat`/`settingsDateFormat` nhưng HTML chưa có). Khi người dùng đổi, màn hình vẽ lại như hiện nay.
3. **Thư mục lưu**: thêm vào `desktop-app/preload.js` và `main.js` ba hàm `chooseForestryExportFolder`, `forestryExportFolder`, `saveForestryExport` (hợp đồng đúng như `forestry-reports.js` đang gọi). Lưu đường dẫn nhớ trong `userData`. Thêm luật CSS `[hidden]` cho `#forestryFolderOptions` để nút không hiện khi không có API.
4. **PDF**: nút "Xuất PDF" trong `index.html`; dựng PDF bằng jsPDF từ cùng `forestryPrintPages` mà Word dùng, dùng phông có sẵn `ensurePdfFont`; lưu qua cùng đường thư mục/tải về.

## Việc để bên làm quyết định
- Bố cục chi tiết trong tab, câu chữ nhãn.
- Cách đặt tên file PDF (theo quy ước Word/Excel hiện có).
- Giới hạn kích thước/độ dài tên thư mục.

## Kiểm tra
- Test đơn vị cho định dạng hai bộ (đổi bộ này không ảnh hưởng bộ kia).
- Test IPC cho thư mục lưu (từ chối nguồn lạ, tên file nguy hiểm).
- Test PDF tạo ra file hợp lệ cho mẫu 04/14/29.
- CI (build, test, Windows) phải xanh.
