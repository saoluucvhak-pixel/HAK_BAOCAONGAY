# Hướng dẫn sử dụng — các tính năng mới của Báo cáo ngày HAK (bản desktop)

Tài liệu cho người dùng và quản trị viên của công ty. Một số hộp thoại dưới đây **chưa được thử tay trên Windows thật** (xem HAK_PROGRESS.md); nếu thấy khác với mô tả, báo cho HAK.

## 1. Nhiều công ty trên một máy
- Mở ứng dụng: nếu máy có nhiều công ty, ứng dụng hiện màn **Chọn công ty**. Mỗi công ty có dữ liệu, giấy phép, tài khoản, sao lưu và nhật ký riêng.
- Đổi công ty khi đang làm việc: menu **Chọn công ty khác…** (ứng dụng đóng và mở lại ở màn chọn).
- **Thêm công ty mới**: chọn "Thêm công ty mới…" ở màn chọn. Cần xác thực bằng mật khẩu Windows của bạn. Mỗi công ty cần giấy phép riêng do HAK cấp; một mã số thuế (MST) chỉ dùng cho một công ty trên máy.
- Thư mục dữ liệu của công ty mới không được nằm trong thư mục dữ liệu của công ty khác.
- Nếu ổ chứa dữ liệu của một công ty (ví dụ ổ USB) chưa được cắm, ứng dụng báo **"Không tìm thấy dữ liệu của công ty"** và không tạo dữ liệu trắng. Cắm lại ổ rồi mở lại ứng dụng.

## 2. Đăng nhập, vai trò và quản lý người dùng
- Chế độ **một người sử dụng**: mở thẳng, không hỏi mật khẩu. Các thao tác nhạy cảm (đổi thư mục sao lưu, khôi phục, cập nhật giấy phép, quản lý tài khoản, thêm công ty) yêu cầu nhập **mật khẩu Windows của bạn** (xác thực quản trị bản cài).
- Chế độ **tài khoản đăng nhập**: mỗi người một tài khoản và vai trò:
  - **Quản trị**: mọi thao tác, các thao tác nhạy cảm cần nhập lại mật khẩu (có hiệu lực ngắn, khoảng 2 phút).
  - **Nhập liệu**: thêm/sửa dữ liệu và sao lưu; không khôi phục, không đổi cấu hình, không cập nhật giấy phép.
  - **Chỉ xem**: xem, in, xuất báo cáo; mọi thao tác ghi dữ liệu bị chặn và hiện thông báo "Chế độ chỉ xem".
- Quản trị mở **Quản lý người dùng…** (menu) để thêm người dùng, đổi vai trò, vô hiệu/kích hoạt, xóa, và đổi mật khẩu của chính mình. Luôn phải còn ít nhất một quản trị viên đang hoạt động; ứng dụng từ chối vô hiệu, xóa hoặc hạ quyền quản trị viên cuối cùng.
- Đăng nhập sai 5 lần liên tiếp thì tài khoản bị **khóa tạm 15 phút** (việc khóa vẫn còn khi mở lại ứng dụng).
- Mật khẩu từ 8 đến 128 ký tự. Đổi vai trò của chính bạn thì trang được tải lại (nội dung chưa lưu sẽ mất).
- **Quản trị cài đặt đặt lại mật khẩu quản trị** (`install_admin`): ở màn đăng nhập chọn "Quản trị cài đặt: đặt lại mật khẩu quản trị (cần tài khoản Windows)". Ứng dụng hỏi mật khẩu **tài khoản Windows** đang chạy ứng dụng, hiện mã yêu cầu `HAKR1Q.…`. Gửi mã cho HAK, nhận lại **mã phản hồi `HAKR1.…`** (hoặc tệp `.hakr1`), dán vào và bấm "Xác minh phản hồi", rồi đặt mật khẩu mới. Phản hồi ràng buộc đúng máy, bản cài, công ty (MST, cơ sở dữ liệu), tài khoản đích và tài khoản Windows đã yêu cầu; hạn 15 phút, dùng một lần. Chỉ đặt lại mật khẩu của một tài khoản quản trị; có dòng nhật ký riêng `AUTH_RESET_BY_INSTALL_ADMIN`. Phản hồi của đường này không dùng được cho "Quên mật khẩu quản trị?" và ngược lại.
- **Quên mật khẩu quản trị** (`company_admin`): ở màn đăng nhập, nhập tên tài khoản quản trị rồi chọn "Quên mật khẩu quản trị?". Gửi mã yêu cầu `HAKR1Q.…` cho HAK, nhận **mã phản hồi `HAKR1.…`** (hoặc tệp `.hakr1`), dán vào và bấm "Xác minh phản hồi", rồi đặt mật khẩu mới (hạn 15 phút, dùng một lần). Chỉ khôi phục được tài khoản quản trị; người dùng Nhập liệu/Chỉ xem quên mật khẩu thì quản trị viên xóa và tạo lại tài khoản. Nếu máy mất điện giữa chừng, lần mở sau ứng dụng tự hoàn tất hoặc hủy giao dịch.

> Lưu ý hiện tại: vai trò **Chỉ xem** chặn ghi ở lớp lưu trữ của cửa sổ báo cáo, không phải ranh giới bảo mật tuyệt đối (người có toàn quyền trên máy vẫn truy cập được dữ liệu). Vai trò **Nhập liệu** hiện chưa bị hạn chế ghi ở lớp lưu trữ; các giới hạn của nó áp dụng cho cấu hình, sao lưu thư mục, khôi phục, giấy phép và tài khoản.

## 3. Sao lưu và khôi phục
- **Thư mục sao lưu**: chọn một thư mục riêng, không trùng hay nằm trong dữ liệu của bất kỳ công ty nào (ứng dụng từ chối nếu chồng lấn). Thư mục mạng (NAS) được phép nếu truy cập được.
- Mỗi lần sao lưu tạo file `BaoCaoNgay_Backup_….json` kèm file `….json.manifest.json` ghi công ty, mã kiểm tra và phiên bản. **Giữ hai file đi cùng nhau, không đổi tên** file sao lưu.
- **Khôi phục** (từ nhật ký hoặc chọn file): ứng dụng kiểm tra bản sao lưu thuộc đúng công ty đang mở. Bị từ chối nếu khác MST, khác sản phẩm, file bị sửa hoặc hỏng, hoặc do phiên bản mới hơn tạo ra. Khôi phục cần quyền khôi phục (quản trị, hoặc xác thực Windows ở chế độ một người).
- Bản sao lưu cùng MST nhưng là bộ dữ liệu khác: ứng dụng hỏi xác nhận **thay thế dữ liệu** (mặc định "Hủy").
- Bản sao lưu cũ **không có file manifest** (tạo bởi phiên bản trước): khôi phục từ nhật ký bị từ chối. Khi chọn file bằng tay, ứng dụng hiện hộp thoại cảnh báo; chỉ bấm "Tôi chắc chắn, tiếp tục" nếu bạn chắc file thuộc đúng công ty đang mở. Việc này được ghi nhật ký.
- Nên sao lưu trước khi nâng cấp ứng dụng.

## 4. Giấy phép, gia hạn và đồng hồ máy
- **Cảnh báo sắp hết hạn**: ứng dụng báo khi giấy phép còn khoảng 30, 15, 7, 3 và 1 ngày, tối đa một lần mỗi ngày.
- **Gia hạn**: menu **Đổi cấu hình công ty…**, chọn file giấy phép mới do HAK cấp. Giấy phép mới phải cùng MST và cùng sản phẩm. Nếu việc gia hạn lỗi hoặc bị gián đoạn, ứng dụng giữ giấy phép cũ và tự khôi phục lần mở sau.
- **Hết hạn trong khi đang làm việc**: ứng dụng kiểm tra mỗi 5 phút. Khi hết hạn, ứng dụng ngừng cho thêm/sửa dữ liệu (dữ liệu đã lưu được giữ nguyên) và chỉ còn gia hạn giấy phép hoặc chọn công ty khác.
- **Đồng hồ máy chạy lùi**: ứng dụng báo "Đồng hồ máy không đúng" và không cho làm việc. Chỉnh lại ngày giờ Windows cho đúng; ứng dụng tự mở lại khi giờ đúng.

## 5. Mã lỗi thường gặp
| Mã | Ý nghĩa | Cách xử lý |
|---|---|---|
| `DATA_DIR_MISSING` | Thư mục dữ liệu của công ty chưa kết nối | Cắm lại ổ, mở lại ứng dụng |
| `RECOVERY_REQUIRED` | Có giao dịch dở dang hoặc tệp danh mục/nhật ký hỏng không tự phục hồi được | Không xóa thư mục `system\operations` hay `companies.json`; liên hệ HAK |
| `DUPLICATE_MST` | MST đã có trên máy | Dùng công ty đã có; không thêm lần hai |
| `MST_MISMATCH` | Giấy phép hoặc bản sao lưu thuộc công ty khác | Dùng đúng giấy phép/bản sao lưu của công ty đang mở, hoặc tạo công ty mới |
| `CLOCK_ANOMALY` | Đồng hồ máy chạy lùi | Chỉnh lại ngày giờ Windows |
| `LAST_ADMIN_PROTECTED` | Không thể vô hiệu/xóa/hạ quyền quản trị viên cuối | Tạo hoặc kích hoạt quản trị viên khác trước |
| `SCHEMA_INCOMPATIBLE` | Dữ liệu do phiên bản mới hơn tạo ra | Cập nhật ứng dụng |
| `BACKUP_INVALID` / `BACKUP_UNVERIFIED` | Bản sao lưu hỏng, bị sửa, thiếu manifest hoặc đổi tên | Dùng bản sao lưu gốc nguyên vẹn |

## 6. Việc ứng dụng không làm
- Không tự xóa dữ liệu nghiệp vụ, bản sao lưu, giấy phép hoặc tài khoản khi gỡ hồ sơ hay nâng cấp.
- Không chống được người có toàn quyền quản trị Windows chỉnh sửa tệp trên máy offline.
- Không thu hồi giấy phép tức thời trên máy đang offline.
