# Mỗi công ty một "không gian dữ liệu" + màn cấp phép mới (cỡ nhỏ)

## Ý định
Một máy dùng cho nhiều công ty. Khi mở app chọn được dữ liệu của công ty nào; khi nhập giấy phép của công ty khác
thì tạo không gian dữ liệu mới đúng công ty đó, người dùng chọn thư mục lưu. Màn kích hoạt cân đối, đẹp, không bị cắt ở DPI cao.

## Mục tiêu / không mục tiêu
- Mục tiêu: chọn công ty lúc mở app; nhớ đường dẫn từng công ty; màn "Tạo dữ liệu công ty mới" điền sẵn từ giấy phép; không đụng/di chuyển dữ liệu cũ.
- Không: xóa hay gộp dữ liệu giữa công ty; đồng bộ dữ liệu giữa máy; đổi giao thức cấp phép HAK4/HAKA4.

## Cách làm đã chọn (A)
- Không gian = thư mục chứa `userData` của Electron (Local Storage, IndexedDB, company-config.json, backup-folder.json…) và `license.haklic` + `account.hakaccount`.
- Danh mục `workspaces.json` nằm cố định ở `%LOCALAPPDATA%\HAK\BaoCaoNgay`. Không gian "mặc định" của bản cài cũ giữ nguyên chỗ cũ (không phải di chuyển).
- Mở app: 1 công ty → vào thẳng; nhiều → màn "Chọn công ty" (có "Thêm công ty mới…"). Chọn xong, `userData` đặt trước khi app sẵn sàng.
- Giấy phép khác công ty (menu Đổi cấu hình, hoặc khởi động): màn "Tạo dữ liệu cho <công ty>" với ô chọn thư mục; nút "Dùng dữ liệu hiện tại" vẫn có. Tạo xong: chép giấy phép vào thư mục mới, ghi danh mục, mở lại app vào công ty mới.
- Trình trợ giúp C# nhận biến môi trường `HAK_WORKSPACE_DIR` để dùng thư mục giấy phép của không gian đang chọn; thêm lệnh `choose-workspace` và `new-workspace` (nhận/ trả JSON qua file/stdout).
- Cách B (một `userData`, chép dữ liệu qua lại) bị loại: dễ mất dữ liệu.

## Việc của người làm
Màn kích hoạt dựng lại bằng bố cục tự co giãn (số bước tròn, nút Thoát luôn thấy); giữ tiêu đề cửa sổ kết thúc "Báo cáo ngày HAK" và hủy → mã 31.
C# chỉ biên dịch được trên CI Windows; logic danh mục viết bằng Node và có test (`desktop-app/tests/test-workspaces.js`).

## Bổ sung: bộ cài không ghi đè giấy phép của công ty khác
Lúc cài, nếu giấy phép vừa nhập thuộc công ty khác với giấy phép đang có (cùng luật `company-change.js`), `enroll-install` KHÔNG ghi đè
`license.haklic` mà để chờ ở `license.haklic.incoming` và báo ngay trong lúc cài. Lần mở app đầu tiên (`resolveIncomingLicense`) hỏi: tạo dữ liệu riêng
(giấy phép chờ chuyển sang thư mục mới, công ty cũ nguyên vẹn), dùng dữ liệu hiện tại (mới nhận giấy phép chờ), hoặc hủy (còn chờ, hỏi lại lần sau).
Cùng công ty thì nhận giấy phép mới như thường.
