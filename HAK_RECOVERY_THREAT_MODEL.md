# HAK_RECOVERY_THREAT_MODEL — Khôi phục mật khẩu quản trị, Báo cáo ngày HAK

Trạng thái: **DỰ THẢO chờ phê duyệt** (`protocolApproved = false`). Phạm vi: scope COMPANY_ADMIN của Báo cáo ngày; wire theo `HAK_RECOVERY_PROTOCOL_SPEC_V1.0.md` (HAKR1/HAKRA1, RESET_ADMIN_PASSWORD). Scope Install Admin dùng Windows Authentication nên **ngoài phạm vi HAKR1** (Recovery Master §05/D13; RC-47 = N/A).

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
| T7 | Lưu phản hồi rồi dùng muộn | `expiresAt` do issuer ký (≤15 phút); quyền đặt lại tối đa 5 phút sau xác minh | hết hạn, grant 5 phút |
| T8 | Lùi/tiến đồng hồ để kéo dài hiệu lực | ClockGuard (mốc đồng hồ), skew giới hạn | backdate |
| T9 | Mất điện giữa chừng | Journal 6 pha PREPARED→…→CLEANED, `recover()` khi khởi động | 6 điểm mất điện (helper C# thật) |
| T10 | Hai tiến trình/yêu cầu đồng thời | Yêu cầu mới vô hiệu hóa cũ (SUPERSEDED); journal một giao dịch (JOURNAL_BUSY); tiêu thụ nguyên tử | test-recovery-protocol-draft, test-password-recovery |
| T11 | Người xin giả danh quản trị | Issuer: bắt buộc chọn kênh xác minh độc lập, nhập lý do, xác nhận; nhập lại mật khẩu khóa; sổ bền | `test-license-admin-moiapp.mjs` (thiếu xác nhận ⇒ không ký; sổ ghi lý do/kênh) |
| T12 | Lộ mật khẩu mới/phản hồi qua nhật ký | Audit chỉ ghi dấu vân tay `request` | nhật ký không chứa bí mật |
| T13 | Brute-force phản hồi tại màn khôi phục | Chữ ký Ed25519 64 byte kiểm bằng khóa ghim; yêu cầu hết hạn/một lần | Khóa yêu cầu sau 5 lần xác minh sai (`RECOVERY_TOO_MANY_ATTEMPTS`; `test-password-recovery.mjs`) |
| T14 | Hạ cấp/đổi giao thức | Tiền tố phiên bản `HAKR1`, `v` trong payload | — |
| T15 | Kẻ có quyền quản trị Windows sửa tệp tài khoản | **Ngoài phạm vi** (ghi rõ) | — |
| T16 | Sao chép khóa bí mật issuer | **Ngoài phạm vi** (bảo vệ khóa là việc của HAK) | — |

## 4. Rủi ro tồn dư (cần chủ dự án quyết định)
1. Chính sách khóa Recovery: dùng khóa ghim cấp phép hiện hành (theo chỉ đạo); cần xác minh tập trung bằng threat model này trước khi đóng gói production.
2. T13: bộ đếm lần sai theo yêu cầu đã cài (5 lần); chưa có giới hạn tốc độ giữa các yêu cầu mới liên tiếp (một người có thể tạo yêu cầu mới vô hạn nhưng mỗi yêu cầu cần phản hồi hợp lệ của HAK).
3. Sổ phát hành của issuer lưu ở localStorage của trình duyệt: cần quy trình sao lưu/xuất sổ (có nút xuất) và chính sách lưu giữ.
