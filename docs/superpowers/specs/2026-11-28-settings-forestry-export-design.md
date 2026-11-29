# Cấu hình tách tab, định dạng riêng cho báo cáo xuất, thư mục lưu và PDF kiểm lâm

Ngày: 2026-11-28. Trạng thái: chờ duyệt.

## Mục đích
Người dùng (kế toán HAK) cần: (1) tìm cài đặt dễ hơn, (2) ngày/số trên màn hình khác với ngày/số trong báo cáo xuất, (3) nút "Chọn thư mục lưu" của Báo cáo kiểm lâm dùng được, (4) có thêm PDF.

## Mục tiêu
- Trang Cấu hình có 3 tab: **Cài đặt và định dạng**, **Tham số báo cáo**, **Thông tin công ty**.
- Hai cài đặt riêng: **Định dạng ngày** và **Định dạng số**. Mỗi cài đặt áp dụng đồng thời cho phần mềm (màn hình) và báo cáo xuất (Excel/Word/PDF). Mặc định giống hành vi hiện tại.
- Nút "Chọn thư mục lưu" hoạt động trong app desktop; nhớ thư mục; lưu file theo khoảng ngày.
- Nút "Xuất PDF" cho Báo cáo kiểm lâm, cùng biểu mẫu 04/14/29 như bản Word.
- Nút "Lấy tồn cuối kỳ trước" giữ nguyên cách hoạt động; thêm ghi chú cụ thể cho biết vì sao nút đang khóa hoặc mở và số lấy từ đâu.

## Ngoài phạm vi
- Không đổi nội dung biểu mẫu, quy định QD-001, nguồn dữ liệu Google Sheets.
- Không đụng bộ cài, kích hoạt, giấy phép HAK.
- Không thêm định dạng ngày/số mới ngoài các lựa chọn đang có (dd/mm/yyyy, dd-mm-yyyy, yyyy-mm-dd; số kiểu vi-VN/en-US).

## Điều không được xảy ra
- Màn hình và file xuất hiện ngày/số theo hai định dạng khác nhau.
- Nút thư mục hiện ra mà bấm không có tác dụng (như hiện nay).
- Mở tab mới làm mất dữ liệu cấu hình đã lưu.

## Ràng buộc
- Web chạy cả trong trình duyệt thường lẫn app Electron; chỉ app desktop có API lưu thư mục (`window.api`).
- Main process Electron không tin dữ liệu từ giao diện: kiểm tra nguồn IPC (`isTrustedAppUrl`), chuẩn hóa tên file, chỉ ghi trong thư mục người dùng đã chọn.
- Thay đổi ở `app/` phải được dựng lại vào `app/dist/index.html` và chép sang `desktop-app/app/index.html`; CI kiểm tra khớp.

## Các hướng đã cân nhắc (đã chọn: A)
- **A. Một cài đặt ngày, một cài đặt số, dùng chung cho màn hình và báo cáo xuất.** Chọn theo yêu cầu cuối của người dùng (đã làm rõ: không tách bộ riêng cho màn hình và báo cáo xuất).
- B. Hai bộ riêng cho màn hình và báo cáo xuất. Bị loại: người dùng muốn áp dụng cho cả hai.
- C. Hỏi định dạng ở mỗi lần xuất. Nhiều thao tác, trái với việc đặt trong Cài đặt.

## Thiết kế
1. **Tab cấu hình** (`app/index.html`, `src/components/` cấu hình): thêm tab "Tham số báo cáo" (chuyển khối "Tham số báo cáo lâm sản & Quy định" sang) và đổi "Cài đặt chung" thành "Cài đặt và định dạng" (chứa: định dạng ngày, định dạng số áp dụng cho cả phần mềm và báo cáo xuất, nút định dạng số chữ số thập phân hiện có, tài khoản đăng nhập). Tab "Thông tin công ty" giữ nguyên.
2. **Định dạng** (`src/utils/display-format.js`): giữ một cài đặt ngày và một cài đặt số; đảm bảo Excel, Word (`forestry-documents.js`, `excel-export.js`) và PDF đọc cùng cài đặt này. Gắn các ô chọn (hiện `initDisplayFormat` tham chiếu `settingsNumberFormat`/`settingsDateFormat` nhưng HTML chưa có). Khi người dùng đổi, màn hình vẽ lại như hiện nay.
3. **Thư mục lưu**: thêm vào `desktop-app/preload.js` và `main.js` ba hàm `chooseForestryExportFolder`, `forestryExportFolder`, `saveForestryExport` (hợp đồng đúng như `forestry-reports.js` đang gọi). Lưu đường dẫn nhớ trong `userData`. Thêm luật CSS `[hidden]` cho `#forestryFolderOptions` để nút không hiện khi không có API.
4. **PDF**: nút "Xuất PDF" trong `index.html`; dựng PDF bằng jsPDF từ cùng `forestryPrintPages` mà Word dùng, dùng phông có sẵn `ensurePdfFont`; lưu qua cùng đường thư mục/tải về.
5. **Ghi chú nút tồn cuối kỳ trước** (`forestry-reports.js`, `refreshOpening`): không đổi điều kiện mở nút (chỉ mở khi có báo cáo đã lập kết thúc trước ngày bắt đầu kỳ đang chọn, hoặc số tồn đã lưu trước đây). Khi nút khóa, dòng ghi chú nêu rõ lý do: chưa có báo cáo nào được lập trước kỳ này trên máy này, lịch sử chỉ lưu trên máy này, và hướng dẫn nhập tay tồn đầu kỳ. Khi nút mở, ghi chú nêu kỳ và số tồn cuối sẽ được điền.

## Việc để bên làm quyết định
- Bố cục chi tiết trong tab, câu chữ nhãn.
- Cách đặt tên file PDF (theo quy ước Word/Excel hiện có).
- Giới hạn kích thước/độ dài tên thư mục.

## Kiểm tra
- Test đơn vị: đổi định dạng ngày/số thì màn hình và file xuất đổi cùng nhau.
- Test IPC cho thư mục lưu (từ chối nguồn lạ, tên file nguy hiểm).
- Test PDF tạo ra file hợp lệ cho mẫu 04/14/29.
- CI (build, test, Windows) phải xanh.
