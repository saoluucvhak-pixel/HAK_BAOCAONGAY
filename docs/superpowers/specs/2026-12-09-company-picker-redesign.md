# Làm mới màn chọn công ty

## Intent

Làm giao diện “Chọn công ty” trong ảnh gọn, rõ và chuyên nghiệp hơn. Đây là cửa sổ chọn không gian dữ liệu, không phải màn đăng nhập bằng tài khoản.

## Goals

- Dùng lại màu sắc và thành phần WinForms hiện có của `UiKit`.
- Làm rõ tên công ty đang chọn, MST, lần mở gần nhất, trạng thái giấy phép và thư mục dữ liệu.
- Đưa “Mở công ty” thành hành động chính; giữ “Thêm công ty” dễ thấy.
- Gom “Gia hạn”, “Tìm lại thư mục”, “Gỡ công ty” và “Công ty đã gỡ” vào thao tác “Quản lý”.
- Giữ tìm kiếm, chọn gần nhất, trạng thái bật/tắt nút, thao tác bàn phím và hỗ trợ DPI như hiện tại.

## Non-goals

- Không đổi luồng đăng nhập, giấy phép, dữ liệu hay quy tắc nghiệp vụ.
- Không viết lại cửa sổ bằng web/Electron và không thêm thư viện.
- Không dựng hoặc phát hành bộ cài trong thay đổi giao diện này.

## Constraints

- Chỉ làm mới `WorkspaceDialogs.Choose` và phần `UiKit` cần thiết.
- Giữ nguyên các giá trị kết quả và xử lý sự kiện mà `Program.cs` đang dùng.
- Mọi thao tác hiện tại vẫn truy cập được; trạng thái thiếu thư mục và giấy phép phải hiển thị rõ.

## Approaches

1. **A — Bộ chọn tập trung, đã chọn:** thẻ công ty rõ trạng thái; “Mở công ty” là nút chính, “Thêm công ty” là nút phụ, thao tác ít dùng nằm trong “Quản lý”. Phù hợp với tác vụ thường ngày và mockup người dùng đã chọn.
2. **B — Danh sách và chi tiết cạnh nhau:** thuận tiện khi quản lý nhiều hồ sơ nhưng cần cửa sổ rộng hơn và tạo thêm mật độ thông tin; không chọn.
3. **Viết lại bằng web/Electron:** linh hoạt về giao diện nhưng tăng phạm vi và rủi ro cho một cửa sổ hiện hữu; không chọn.
