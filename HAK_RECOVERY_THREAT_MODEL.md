# HAK_RECOVERY_THREAT_MODEL — Khôi phục mật khẩu quản trị, Báo cáo ngày HAK

Trạng thái: **DỰ THẢO chờ phê duyệt** (`protocolApproved = false`). Phạm vi: scope `company_admin` của Báo cáo ngày (2.7.0). Scope Install Admin dùng Windows Authentication nên **ngoài phạm vi HAKR1** (Recovery Master §05/D13; RC-47 = N/A).

## 1. Tài sản
| # | Tài sản | Ghi chú |
|---|---|---|
| A1 | Quyền quản trị công ty (đặt lại mật khẩu) | Mục tiêu chính của kẻ tấn công |
| A2 | Khóa bí mật ký phản hồi của issuer | Ngoài app; chỉ `HAK-CapPhep-MoiApp.html` dùng |
| A3 | Dữ liệu công ty, giấy phép, tài khoản vai trò khác | Phải bảo toàn nguyên vẹn |
| A4 | Tệp pending/journal/install-id (DPAPI) | Trạng thái giao dịch |

## 2. Ranh giới tin cậy
Người dùng chưa đăng nhập → kênh ngoài (nhắn tin/email) → issuer HAK (có người xác minh) → ứng dụng (khóa công khai ghim). Kênh ngoài **không tin cậy**: mọi nội dung đi qua đều có thể bị đọc/sửa/lưu.

## 3. Mối đe dọa và biện pháp (STRIDE rút gọn)
| ID | Mối đe dọa | Biện pháp | Test |
|---|---|---|---|
| T1 | Giả mạo phản hồi (khóa lạ) | Ed25519, khóa công khai ghim, `kid` | RC (khóa lạ ký) |
| T2 | Sửa trường phản hồi | Ký trên dạng chuẩn tắc; payload phải đúng dạng chuẩn tắc | payload bị sửa |
| T3 | Dùng phản hồi kích hoạt (HAKA4) để reset | Tiền tố khác, miền chữ ký riêng | HAKA4 dán nhầm |
| T4 | Dùng chéo mục đích/scope | `purpose` + `scope` được ký, so với yêu cầu đang chờ | chéo mục đích |
| T5 | Dùng cho máy/bản cài/công ty/tài khoản khác | `machine`,`install`,`scope.*` ký và so với môi trường thật | sai MST/DB/bản cài |
| T6 | Phát lại phản hồi đã dùng | Yêu cầu tiêu thụ một lần trong journal; issuer có sổ | dùng lại |
| T7 | Lưu phản hồi rồi dùng muộn | `expiresAt` do issuer ký (≤15 phút) | hết hạn |
| T8 | Lùi/tiến đồng hồ để kéo dài hiệu lực | ClockGuard (mốc đồng hồ), skew giới hạn | backdate |
| T9 | Mất điện giữa chừng | Journal PREPARED→COMMITTING, `recover()` khi khởi động | 4 điểm mất điện |
| T10 | Hai tiến trình dùng song song cùng yêu cầu | Chốt/lock + tiêu thụ nguyên tử | **chưa có test race riêng** |
| T11 | Người xin giả danh quản trị | Issuer phải xác minh qua kênh độc lập | **chưa cài đặt (RC-52 FAIL)** |
| T12 | Lộ mật khẩu mới/phản hồi qua nhật ký | Audit chỉ ghi dấu vân tay `request` | nhật ký không chứa bí mật |
| T13 | Brute-force phản hồi tại màn khôi phục | Chữ ký 64 byte, khóa công khai; giới hạn lần thử (Q7) | **chưa cài đặt** |
| T14 | Hạ cấp/đổi giao thức | Tiền tố phiên bản `HAKR1`, `v` trong payload | — |
| T15 | Kẻ có quyền quản trị Windows sửa tệp tài khoản | **Ngoài phạm vi** (ghi rõ) | — |
| T16 | Sao chép khóa bí mật issuer | **Ngoài phạm vi** (bảo vệ khóa là việc của HAK) | — |

## 4. Rủi ro tồn dư (cần chủ dự án quyết định)
1. T11: không có bước xác minh người yêu cầu ở issuer thì chữ ký chỉ chứng minh "HAK đã bấm", không chứng minh "đúng người xin".
2. T10, T13: chưa kiểm thử/cài đặt.
3. Tên tham số (TTL, skew 60/120 s, grant 5 phút) chưa được phê duyệt từng mục.
