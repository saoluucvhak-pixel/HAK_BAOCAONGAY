# Quy trình nghiệm thu nâng cấp từ bộ cài production thật (TC-66 / RC-59)

Mục tiêu: chứng minh nâng cấp từ **V2.7.0 production** (`installer-v2.7.0-44.1`, SHA-256 `3f37a64acf3abe185bf26868c0841c8c51ed97c696aec212ca3f182ea5bd298c`) lên bộ cài ứng viên giữ nguyên giấy phép, danh mục công ty, tài khoản và dữ liệu. Không cần khóa riêng, vault hay mật khẩu của HAK. Không dùng bản QA hay khóa thử.

## Chuẩn bị trên máy Windows thử nghiệm và cấp phản hồi HAK
1. Trên MÁY THỬ (Windows sạch hoặc máy ảo), tải bộ cài 2.7.0 từ release, kiểm SHA-256 ở trên, cài bằng giao diện.
2. Cửa sổ kích hoạt hiện **mã yêu cầu `HAK4.…`**. Gửi mã này cho HAK (hoặc dùng HTML cấp phép chính thức) để nhận **mã phản hồi `HAKA4.…`** và tệp **`.haksetup`** của một công ty thử; dán/chọn vào cửa sổ kích hoạt để hoàn tất cài đặt.
3. Mở ứng dụng, đăng nhập tài khoản thử, mở cấu hình và dữ liệu công ty. Tạo khoản vay, bản sao lưu và báo cáo nghiệp vụ với bộ dữ liệu thử cố định. Lưu bảng xuất trước nâng cấp để đối chiếu từng dòng và dòng tổng. Ghi lại chế độ tài khoản, công ty, kỳ báo cáo và kết quả mở dữ liệu rồi đóng ứng dụng bình thường.
4. Lưu snapshot máy thử sau khi chuẩn bị. Dùng snapshot này để chạy riêng cài tương tác và silent, mỗi lượt đều bắt đầu từ 2.7.0 đã kích hoạt. Sau mỗi lượt, mở app qua lối bình thường, đăng nhập bằng tài khoản thử cũ, kiểm tra đúng công ty và dữ liệu. Lập lại cùng kỳ với đúng dữ liệu nguồn, so từng dòng và tổng cộng với bản trước. Ghi kết quả vào hồ sơ cùng báo cáo tự động.

## Việc Agent/CI tự động hóa (đã có)
- Kiểm hash artifact: `desktop-app/tests/verify-production-source.ps1 -Tag installer-v2.7.0-44.1 -ExpectedSha256 3f37a64a…` (chạy trong CI).
- Nâng cấp và so sánh trước/sau: `desktop-app/tests/verify-production-upgrade.ps1 -Candidate <bộ cài ứng viên> -ExpectedCandidateSha256 <SHA-256 của EXE> -ExpectedSourceSha <SHA nguồn ứng viên>` (thêm `-Silent` để kiểm cập nhật silent). Đặt `BUILD_INFO.json` cạnh EXE. Script kiểm đối chiếu các SHA, phiên bản và chính sách trước khi cài. Script ghi `truoc.json`, `sau.json`, `bao-cao.json` và trả mã lỗi nếu giấy phép, tài khoản, định danh công ty, tệp dữ liệu hoặc tệp sao lưu bị mất hay đổi.
- Cổng cài đặt (`install-guard`): bộ cài trả mã 33 và không đụng dữ liệu khi ứng dụng đang ghi.

## Kết quả cần ghi vào ma trận
TC-66 và RC-59 chỉ chuyển PASS khi `bao-cao.json` có `ketQua = PASS` cho cả cài tương tác và silent, trên đúng SHA-256 của bộ cài ứng viên cuối; kèm bằng chứng từ bước mở app, đăng nhập và đối chiếu từng dòng/tổng cộng. Đính kèm báo cáo và SHA vào `WINDOWS_ACCEPTANCE_REPORT.md`.
