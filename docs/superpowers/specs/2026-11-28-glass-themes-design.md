# Thêm 3 theme kính: Kính Sương, Kính Lục, Kính Đêm

Ngày: 2026-11-28. Trạng thái: chờ duyệt.

## Mục đích
Người dùng muốn giao diện kính mờ theo chủ đề rừng/sương cho app Báo cáo ngày, thêm vào bộ chọn giao diện hiện có, không đổi bố cục, luồng thao tác, dữ liệu, logic nghiệp vụ.

## Hiện trạng
- `app/src/styles/glass-themes.css` đã khai báo 3 skin `frost`, `forest`, `night` (đúng các màu yêu cầu: nút chính #175C9C, #20653E, #59DCEA; nền tối #0D1D2C), có kính mờ chỉ ở `.side`, `.topbar`, có màu nền đặc dự phòng và `@supports` cho blur. Ảnh `src/assets/forest-mist.webp` có sẵn.
- Nhưng CSS này chưa được nạp (`main.css`/`index.html` không import) và bộ chọn chưa có 3 skin: `theme-picker.js` (`SKINS`), `<select id="themeSkin">` và script ở `<head>` chỉ biết luxe, classic, navy, ngoc, neutral.
- Lưu lựa chọn ở khóa localStorage `baocaongay_ui_theme` = `{ skin, mode }`.

## Mục tiêu
- Bộ chọn có thêm: Kính Sương (`frost`), Kính Lục (`forest`), Kính Đêm (`night`); 5 theme cũ giữ nguyên.
- Máy chưa có lựa chọn đã lưu → mặc định Kính Sương (người dùng đã xác nhận: cài lại mới). Máy đã lưu một theme cũ → giữ nguyên theme đó.
- Chọn Kính Đêm → tự chuyển chế độ tối.
- Bộ chọn nhanh ở menu trái và mục **Cài đặt → Giao diện** (trong tab "Cài đặt và định dạng" của thiết kế cấu hình) luôn đồng bộ, dùng chung khóa lưu, nhớ sau khi mở lại.
- Kính mờ chỉ ở thanh điều hướng, thanh tiêu đề, danh sách bên; bảng dữ liệu, ô nhập, hộp thoại, cảnh báo dùng nền đặc; nút chính khác nút phụ bằng nền đặc + viền.
- Chữ thông thường đạt WCAG AA ≥ 4,5:1 ở cả sáng và tối; thanh điều hướng dùng được ở cửa sổ hẹp và khi phóng 150%.
- Ảnh nền đóng gói trong app (ngoại tuyến) và có màu nền dự phòng khi ảnh hoặc blur không chạy.
- Logo app là **cây thông** (thay ô vuông vàng ở `.side .brand::before`): dùng ở menu trái, tab trình duyệt (favicon) và biểu tượng Windows của app/bộ cài (`desktop-app/build/icon.png`, `icon.ico`). Người dùng chỉ nói "lấy cây thông làm logo"; các lựa chọn còn lại là quyết định của tôi: nét vẽ đơn giản, màu xanh lá đậm trên nền bo tròn trắng/xanh nhạt, vẽ bằng SVG tự làm (không dùng hình có bản quyền).

## Ngoài phạm vi
- Không đổi file xuất Excel/Word/PDF (giữ quy tắc: file xuất giữ màu chuẩn).
- Không xóa theme cũ; không đổi dữ liệu nghiệp vụ hay khóa sao lưu.

## Điều không được xảy ra
- Máy đã chọn theme cũ bị đổi sang theme khác.
- Chớp màu khi mở trang (script ở `<head>` phải áp đúng skin trước khi vẽ).
- Chữ không đạt 4,5:1 ở bất kỳ theme nào, sáng hoặc tối.

## Các hướng đã cân nhắc (đã chọn: A)
- **A. Nối phần CSS sẵn có vào app**, kiểm tra và chỉnh màu nếu không đạt AA. Chọn vì phần lớn đã có và đúng yêu cầu.
- B. Viết lại 3 theme từ đầu. Không cần: tốn công và có thể lệch màu đã chốt.

## Thiết kế
1. Nạp `glass-themes.css` trong `main.css` (import).
2. `theme-picker.js`: thêm `frost`, `forest`, `night` vào `SKINS`; mặc định khi chưa lưu là `frost`; `luxe` vẫn là "không gắn data-skin" (để máy đã lưu luxe không đổi). Chọn `night` → đặt `mode = dark`.
3. Script ở `<head>` của `index.html`: nhận 3 skin mới; khi không có lựa chọn đã lưu thì gắn `data-skin="frost"`; khi đã lưu `luxe` thì không gắn. Giữ try/catch.
4. `index.html`: thêm 3 `<option>` vào `#themeSkin` (Kính Sương, Kính Lục, Kính Đêm); thêm điều khiển giao diện thứ hai trong Cài đặt, cùng nguồn trạng thái, cập nhật khi nhận sự kiện `theme:change`.
5. Màu: nếu kiểm tra tương phản phát hiện cặp nào dưới 4,5:1, chỉnh token trong `glass-themes.css`.
6. Kiểm tra: mở rộng `tests/test-hak-theme.mjs` (AA cho frost/forest/night, sáng + tối), `tests/test-theme-picker.mjs` (mặc định, giữ theme cũ, Kính Đêm tự tối, đồng bộ hai bộ chọn), thêm kiểm tra giao diện trình duyệt ở cửa sổ hẹp và 150% (Playwright, nếu hạ tầng test:ui sẵn có), chạy `npm run build`, `build:config`, lint, test; chép `dist/index.html` sang `desktop-app/app/index.html`.

## Để bên làm quyết định
- Câu chữ nhãn mục Giao diện trong Cài đặt.
- Độ mờ/độ đậm lớp ảnh nền, miễn đạt AA và có màu dự phòng.
