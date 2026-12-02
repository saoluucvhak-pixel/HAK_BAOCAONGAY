# HAK_RECOVERY_COMPATIBILITY_MATRIX — Báo cáo ngày HAK

Trạng thái: DỰ THẢO. Cột "Tình trạng" là điều đã kiểm trên CI (SHA `a2d75a8`) hay chưa.

| Thành phần | Quan hệ với HAKR1 | Tương thích | Tình trạng |
|---|---|---|---|
| Kích hoạt HAK4/HAKA4/`.haksetup` v4 | Khác tiền tố và miền chữ ký; HAKA4 dán vào ô khôi phục bị từ chối | Không ảnh hưởng | Đạt (test HAKA4 dán nhầm); golden V4 có trong `test-license-admin-moiapp` |
| Gia hạn giấy phép | Reset không đụng giấy phép/hạn | Giữ nguyên | Đạt (kiểm trong test khôi phục: giấy phép còn) |
| Dữ liệu công ty (LocalStorage/IndexedDB) | Không đụng | Giữ nguyên | Đạt trong test; BC-30 trên dữ liệu sản xuất BLOCKED |
| AccountStore v2 | Chỉ đổi credential của đúng một tài khoản; vai trò khác giữ | Giữ nguyên | Đạt |
| Install Admin (Windows Authentication) | **Không** dùng HAKR1 | N/A (D13/RC-47) | Đạt: không có liên kết, issuer từ chối `install_admin` |
| Issuer `HAK-CapPhep-MoiApp.html` | Ký `HAKR1`; sổ `hak-issue-ledger-v1` | Cần phê duyệt trước khi coi là chính thức | Đạt test Chromium; thiếu bước xác minh người xin |
| Bản 2.6.1 production | Chưa có HAKR1; nâng cấp lên 2.7.0 | Chưa kiểm với khóa thật | **BLOCKED** (BC-30/RC-59) |
| Hạ cấp 2.7.0 → 2.6.1 | Tệp `recovery-*.hak`/`install-id.hak` bị bỏ qua | Dự kiến vô hại | NOT_RUN |
| Wire V1.0 (hiện hành) → V1.1 (đề xuất) | Đổi tiền tố/miền/TTL; phản hồi V1.0 cũ không dùng được ở V1.1 | Chỉ cần nếu duyệt V1.1; nên cắt hẳn vì chưa phát hành | Chưa đổi mã, chờ phê duyệt |
