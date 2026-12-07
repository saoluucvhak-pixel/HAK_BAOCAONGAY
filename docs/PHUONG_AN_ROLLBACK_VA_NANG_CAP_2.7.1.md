# Phương án Rollback và chuẩn bị nâng cấp production 2.7.0 → 2.7.1

Lập 06/12/2026. Chỉ trình phương án và giới hạn; **không tuyên bố PASS** cho Rollback hay nâng cấp trên EXE cuối.

## 1. Hiện trạng Rollback (đọc từ mã)
- `desktop-app/build/installer.nsh` chỉ có `customInit` và `customInstall` (install-guard, setup-fence, keep-license; kích hoạt chỉ khi keep-license thất bại). Không có `customUnInstall`; không có cơ chế tự khôi phục chương trình cũ khi Setup lỗi giữa chừng.
- Dữ liệu người dùng, giấy phép (`license.haklic`, DPAPI) và `clock.json` nằm ngoài thư mục cài (`%LOCALAPPDATA%\HAK\BaoCaoNgay`), không bị Setup/Repair/Uninstall xóa. Vì vậy một lần nâng cấp lỗi **không làm mất dữ liệu**, nhưng chương trình cũ **không tự quay lại**.
- Đã chứng minh trên CI: Setup bị kill trước khi chép tệp thì dữ liệu/chương trình cũ giữ nguyên và Setup thứ hai bị từ chối nếu hàng rào còn; có journal giao dịch dữ liệu thì Setup thoát 33/34 không đụng gì. Chưa có test ngắt Setup **giữa lúc chép tệp** và chưa điều khiển nút Hủy của wizard.

## 2. Phương án đề xuất (cần chủ sở hữu duyệt trước khi làm vì đổi cơ chế cài)
1. **Giới hạn chấp nhận được (không đổi mã):** coi "khôi phục" = cài lại bộ cài 2.7.0 chính thức đè lên (dữ liệu và giấy phép giữ nguyên, đã có bằng chứng cài đè/Repair). Ghi vào hướng dẫn phát hành. Rủi ro: dữ liệu đã được 2.7.1 migrate có thể không đọc được bởi 2.7.0 — phải kiểm tính tương thích ngược của định dạng dữ liệu trước khi hứa hẹn.
2. **Nếu cần rollback tự động:** sao lưu thư mục chương trình cũ vào `<install>\.rollback` ở `customInit`, khôi phục khi `customInstall` thất bại hoặc Setup bị hủy; thêm test ngắt Setup giữa chừng trên Windows CI. Đây là thay đổi cơ chế cài nên cần chủ sở hữu phê duyệt.

## 3. Chuẩn bị nâng cấp production thật (chưa chạy)
Điều kiện chạy: workflow `release-installer.yml`, input `production_upgrade=true`, ghim **đúng EXE cuối**:
- `candidate_run` = `47732148066`
- `candidate_sha256` = `793806e6d087975e0cca25a2f029ee78bbfdb49c151d98e9e3255df7a26cf457`
- `candidate_source_sha` = `b63e0863fb8f99008ffb205956702028157b1bae`
(mặc định hiện tại trong workflow vẫn trỏ EXE cũ `560f688`; chỉ đổi khi chủ sở hữu cho phép chạy.)
Bước kích hoạt bản 2.7.0 cần giấy phép production do chủ sở hữu cấp qua **kênh riêng**; `allow_public_exchange` mặc định tắt vì Issue/Actions log công khai. Không dùng giấy phép giả hay khóa thử thay cho bằng chứng production. Chỉ khi có điều kiện này mới ghi TC-66/RC-59/BC-30 trên EXE cuối.

Việc có thể làm ngay không cần giấy phép production (đã có trên CI, EXE QA cùng mã): `desktop-production-equivalent-upgrade` (tập dượt khóa thử, cổng xuất nay bắt buộc), cài đè hai lần, Repair, hủy Setup bằng kill, A→B→C→A.

## 4. Cần chủ sở hữu (một lần)
Máy cách ly + bản 2.7.0 đã kích hoạt qua kênh riêng (hoặc chấp nhận NOT_RUN); duyệt phương án Rollback ở mục 2.
