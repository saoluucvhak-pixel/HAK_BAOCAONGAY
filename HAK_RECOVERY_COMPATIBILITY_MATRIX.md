# HAK_RECOVERY_COMPATIBILITY_MATRIX — Báo cáo ngày HAK

Trạng thái: development/QA hoàn tất với khóa thử; **production TẮT**. Cột "Tình trạng" là điều đã kiểm trên CI (SHA `d8c56a4`).

| Thành phần | Quan hệ với HAKR1 | Tương thích | Tình trạng |
|---|---|---|---|
| Kích hoạt HAK4/HAKA4/`.haksetup` v4 | Khác tiền tố và miền chữ ký; HAKA4 dán vào ô khôi phục bị từ chối | Không ảnh hưởng | Đạt (test HAKA4 dán nhầm); golden V4 có trong `test-license-admin-moiapp` |
| Gia hạn giấy phép | Reset không đụng giấy phép/hạn | Giữ nguyên | Đạt (kiểm trong test khôi phục: giấy phép còn) |
| Dữ liệu công ty (LocalStorage/IndexedDB) | Không đụng | Giữ nguyên | Đạt trong test; BC-30 trên dữ liệu sản xuất BLOCKED |
| AccountStore v2 | Chỉ đổi credential của đúng một tài khoản; vai trò khác giữ | Giữ nguyên | Đạt |
| Install Admin (Windows Authentication) | **Không** dùng HAKR1 | N/A (D13/RC-47) | Đạt: không có liên kết, issuer từ chối `install_admin` |
| Issuer `HAK-CapPhep-MoiApp.html` | Ký `HAKRA1` (có xác minh người xin, nhập lại mật khẩu khóa, sổ bền) | Cần phê duyệt trước khi bật production | Đạt: Chromium + verifier C# thật bằng khóa thử (RC-57, `windows-moiapp-recovery-csharp.mjs`) |
| Bản 2.7.0 production | Không bật HAKR1 (khôi phục 2.6.1) | Chưa kiểm nâng cấp bằng khóa thật | **BLOCKED** ngoài môi trường (TC-66/RC-59: cần phê duyệt ký bằng khóa HAK chính thức cho máy thử) |
| Hạ cấp 2.7.0 → 2.6.1 | Tệp `recovery-*.hak`/`install-id.hak` bị bỏ qua | Dự kiến vô hại | NOT_RUN |
| Wire V1.0 (hiện hành) → V1.1 (đề xuất) | Đổi tiền tố/miền/TTL; phản hồi V1.0 cũ không dùng được ở V1.1 | Chỉ cần nếu duyệt V1.1; nên cắt hẳn vì chưa phát hành | Chưa đổi mã, chờ phê duyệt |
