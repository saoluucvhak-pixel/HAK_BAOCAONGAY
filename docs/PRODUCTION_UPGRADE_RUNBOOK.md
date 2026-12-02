# Quy trình nghiệm thu nâng cấp từ bộ cài production thật (TC-66 / RC-59)

Mục tiêu: chứng minh nâng cấp từ **V2.7.0 production** (`installer-v2.7.0-44.1`, SHA-256 `3f37a64acf3abe185bf26868c0841c8c51ed97c696aec212ca3f182ea5bd298c`) lên bộ cài ứng viên giữ nguyên giấy phép, danh mục công ty, tài khoản và dữ liệu. Không cần khóa riêng, vault hay mật khẩu của HAK. Không dùng bản QA hay khóa thử.

## Việc cần chủ sở hữu (duy nhất, vì cần khóa HAK chính thức)
1. Trên MÁY THỬ (Windows sạch hoặc máy ảo), tải bộ cài 2.7.0 từ release, kiểm SHA-256 ở trên, cài bằng giao diện.
2. Cửa sổ kích hoạt hiện **mã yêu cầu `HAK4.…`**. Gửi mã này cho HAK (hoặc dùng HTML cấp phép chính thức) để nhận **mã phản hồi `HAKA4.…`** và tệp **`.haksetup`** của một công ty thử; dán/chọn vào cửa sổ kích hoạt để hoàn tất cài đặt.
3. Mở ứng dụng, tạo vài dữ liệu thử (phiếu cân, khoản vay), thêm công ty thứ hai nếu muốn, rồi đóng ứng dụng bình thường.

## Việc Agent/CI tự động hóa (đã có)
- Kiểm hash artifact: `desktop-app/tests/verify-production-source.ps1 -Tag installer-v2.7.0-44.1 -ExpectedSha256 3f37a64a…` (chạy trong CI).
- Nâng cấp và so sánh trước/sau: `desktop-app/tests/verify-production-upgrade.ps1 -Candidate <bộ cài ứng viên>` (thêm `-Silent` để kiểm cập nhật silent). Script ghi `truoc.json`, `sau.json`, `bao-cao.json` và trả mã lỗi nếu giấy phép/danh mục/tài khoản/tệp dữ liệu đổi.
- Cổng cài đặt (`install-guard`): bộ cài trả mã 33 và không đụng dữ liệu khi ứng dụng đang ghi.

## Kết quả cần ghi vào ma trận
TC-66 và RC-59 chỉ chuyển PASS khi `bao-cao.json` có `ketQua = PASS` cho cả cài tương tác và silent, trên đúng SHA-256 của bộ cài ứng viên cuối; đính kèm báo cáo và SHA vào `WINDOWS_ACCEPTANCE_REPORT.md`.
