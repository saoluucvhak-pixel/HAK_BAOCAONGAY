# Gói điều kiện nghiệm thu nâng cấp 2.7.0 → 2.7.1 (TC-66, RC-59, BC-30) — dành cho chủ sở hữu

Trạng thái: **CHƯA THỰC HIỆN**. Môi trường của agent là container Linux, không có máy Windows 10 QA tương tác, nên agent không thể cài 2.7.0 production, sinh mã HAK4 thật hay kích hoạt. Không có mã nào được tạo giả; mọi mục dưới đây là *điều kiện* chứ không phải kết quả.

## 1. Việc cần có người thao tác (không thay thế được bằng CI hoặc fixture)
| # | Việc | Ai | Ghi chú |
|---|---|---|---|
| 1 | Một máy Windows 10 QA (thật hoặc VM có snapshot), tài khoản quản trị cài đặt | Chủ sở hữu/QA HAK | Nên là máy sẽ dùng cho SmartScreen thực tế |
| 2 | Cài `installer-v2.7.0-44.1` chính thức (production) | QA | Ghi SHA-256 của bộ cài đã dùng |
| 3 | Mở cửa sổ kích hoạt, chép **mã yêu cầu HAK4 thật** và **installId/mã máy** | QA | Chỉ qua kênh riêng, không dán vào GitHub |
| 4 | Gửi gói yêu cầu bằng kênh `desktop-app/tests/exchange` (ký + mã hóa, đối chiếu fingerprint qua điện thoại) | QA ↔ người cấp phép | `HUONG_DAN_NGUOI_CAP_PHEP.md` |
| 5 | Cấp HAKA4 + `.haksetup` bằng issuer chính thức (`HAK-CapPhep.html` SHA-256 `fa40884c…0349`) | Người cấp phép HAK | Ghi SHA-256 của `.haksetup` |
| 6 | Nhập HAKA4 trên cùng máy, xác nhận kích hoạt; tạo dữ liệu thật thử (tài khoản, chứng từ), snapshot VM | QA | |
| 7 | Nâng cấp lên EXE ứng viên cuối (tương tác, rồi silent ở snapshot khác), kiểm tra giấy phép/tài khoản/databaseId/dữ liệu/backup-restore/rollback; quan sát SmartScreen | QA | Theo `docs/PHUONG_AN_ROLLBACK_VA_NANG_CAP_2.7.1.md` |

## 2. Thông tin agent chuẩn bị sẵn để gửi (điền khi có máy)
| Trường | Giá trị |
|---|---|
| Tên pháp nhân thử nghiệm | *(chủ sở hữu chọn; đề xuất: "CÔNG TY QA NGHIỆM THU HAK")* |
| Product ID | `com.hakgroup.baocaongay` (không đổi) |
| Phiên bản sản phẩm | 2.7.0 (cài) → 2.7.1 (đích) |
| Mục đích cấp phép | `qa-upgrade-2.7.0-to-2.7.1` |
| Định danh phiên (`sessionId`) | *(sinh khi mở phiên trao đổi)* |
| runId / attempt | *(sinh khi mở phiên trao đổi)* |
| Mã yêu cầu HAK4 / installId | **do máy QA sinh** — không điền trước |

## 3. Cùng một lần cấp phục vụ hai việc
Bộ HAK4/HAKA4/`.haksetup` do issuer chính thức cấp cho máy QA cũng chính là vector lịch sử còn thiếu của LC-01/RC-55 (xem `lc01-historical-vector-request.md`), nên chỉ cần MỘT lần cấp.

## 4. Không được làm
- Không đăng mã yêu cầu/kích hoạt/`.haksetup` lên Issue, PR, log, artifact.
- Không dùng fixture QA để thay kết quả production; không đổi Product ID hoặc khóa tin cậy.
