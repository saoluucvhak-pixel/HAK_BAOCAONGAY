# HAK Báo cáo ngày 2.7.1 — Bộ nghiệm thu Windows (tự chạy tại máy của bạn)

Bạn **không cần** cài GitHub Runner, môi trường lập trình hay GitHub Token. Công cụ **không** tắt Windows Defender/SmartScreen/UAC, **không** gửi dữ liệu hay giấy phép đi đâu, **không** đọc nội dung giấy phép/tài khoản (chỉ tên tệp, kích thước, SHA-256). Chạy bằng quyền người dùng thường.

## Chuẩn bị
1. Giải nén gói này ra một thư mục (ví dụ `C:\HAK-QA`).
2. Tải bộ cài ứng viên **`Báo cáo ngày Setup 2.7.1.exe`** (xem `MANIFEST.sha256.json` → `taiXuong`; đăng nhập GitHub, mở trang Actions của lượt dựng, tải artifact `BaoCaoNgay-installer`, giải nén) và đặt **cạnh** `START_QA.cmd`.
3. Nên dùng **máy/VM Windows 10 (hoặc 11) có snapshot** và không chứa dữ liệu thật đang dùng; khôi phục snapshot giữa các ca.

## Cách chạy
1. Nháy đúp **`START_QA.cmd`** (menu tiếng Việt). Đọc mục tiếp theo cho thứ tự.
2. Mở **`QA_CHECKLIST.html`** bằng trình duyệt để theo từng bước và đánh dấu kết quả; cuối cùng bấm "Tạo QA_RESULT.json".

## Thứ tự nghiệm thu
| Bước | Việc | Công cụ |
|---|---|---|
| 1 | Thông tin máy | Menu 1 |
| 2 | Kiểm tra bộ cài: SHA-256 khớp manifest; trạng thái chữ ký | Menu 2 (`VERIFY_INSTALLER.ps1`) |
| 3 | Mở bộ cài, ghi nhận SmartScreen (chụp ảnh) | Menu 3 |
| 4 | Cài **2.7.0 production chính thức** và **kích hoạt giấy phép thật** | Tự làm (xem dưới) |
| 5 | Tạo dữ liệu thử, sao lưu; chụp dữ liệu tên `truoc` | Menu 5 |
| 6 | Chạy bộ cài ứng viên (đè lên 2.7.0); kiểm tệp đã cài khớp ứng viên | Menu 4 |
| 7 | Mở app: giấy phép còn, tài khoản/vai trò đúng, báo cáo/xuất/in đúng; chụp dữ liệu `sau`; so sánh | Menu 5, 6 |
| 8 | Nâng cấp **silent** (`/S`) từ snapshot 2.7.0; sao lưu/khôi phục thử trên bản sao | Tự làm + Menu 4–6 |
| 9 | **Rollback**: cài lại 2.7.0; chụp `rollback`; so sánh | Menu 5, 6 |
| 10 | Sự cố: đóng app đột ngột giữa lúc ghi; mở lại | Tự làm |
| 11 | Đóng gói bằng chứng gửi chủ sở hữu | Menu 7 (`COLLECT_EVIDENCE.ps1`) |

## Nhập giấy phép production (chỉ bạn thực hiện, không qua GitHub)
1. Cài 2.7.0 chính thức; cửa sổ kích hoạt hiện **mã yêu cầu `HAK4.…`** của chính máy này.
2. Mở **`HAK-CapPhep.html` chính thức** (công cụ của bạn; kiểm SHA-256 `fa40884c…0349`), nhập mã đó, cấp **HAKA4** và `.haksetup` cho đúng pháp nhân QA.
3. Dán/chọn vào cửa sổ kích hoạt của ứng dụng trên **cùng máy**. Xong.
4. **Không** đăng mã HAK4/HAKA4/`.haksetup` lên GitHub, Issue, PR, chat công khai; **không** đưa vào thư mục bằng chứng (COLLECT_EVIDENCE sẽ từ chối nếu phát hiện).
5. Giấy phép dùng thử/QA phải khác giấy phép production; không dùng kết quả với giấy phép QA để kết luận đã nghiệm thu production.

## SmartScreen và chữ ký — hiểu đúng
- **Toàn vẹn** (SHA-256 khớp manifest) khác **chữ ký Authenticode** khác **uy tín SmartScreen** khác **kết quả quét mã độc**.
- Bộ cài hiện **chưa ký số (NotSigned)** nên SmartScreen có thể hiện cảnh báo "ứng dụng chưa được nhận dạng". Đó là thiếu uy tín/chữ ký, **không phải** kết luận có mã độc. Quyết định tiếp tục thuộc về bạn; công cụ không tắt SmartScreen.
- Bạn có thể quét bằng Windows Security (Virus & threat protection → Custom scan) rồi ghi kết quả vào checklist.

## Bằng chứng tạo ra
Thư mục `QA_EVIDENCE_<thời gian>` (và `.zip` sau khi đóng gói): thông tin Windows, phiên bản và commit nguồn, SHA-256 bộ cài, kết quả từng bước (JSON), ảnh chụp dữ liệu (tên/kích thước/SHA-256), so sánh trước/sau/rollback, ghi nhận SmartScreen. **Không chứa** mã giấy phép, khóa hay token.

## Cần lưu ý
- Công cụ không thay đổi dữ liệu: các lệnh chỉ đọc. Việc cài/nâng cấp/rollback/kill ứng dụng do bạn thực hiện **trên máy/VM thử**, không dùng dữ liệu nghiệp vụ đang sử dụng.
- Nếu một bước thất bại: giữ nguyên thư mục bằng chứng, ghi "Không đạt" kèm ghi chú và gửi lại; đừng sửa tay kết quả.
