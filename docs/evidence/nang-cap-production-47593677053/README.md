# Bằng chứng nâng cấp production 2.7.0 → ứng viên 2.7.1 (bản ẩn danh)

- Lượt: https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/actions/runs/47593677053 (nhánh `5209a70`; EXE `560f688`, SHA-256 `543041a7…2172`).
- Chỉ giữ kết luận và số tổng: `ket-qua.json`, `ca*/bao-cao.json` (PASS, vanDe rỗng), `ca*/so-sanh.txt` (16 bảng, 521 dòng, 0 khác biệt), `ca*/so-sanh-xuat.json` (Excel/Word/PDF kiểm lâm: số sheet, dòng, ô số, tổng, đoạn, bảng, trang, chữ; 0 khác biệt).
- `SHA256-DU-LIEU-THO.txt`: băm SHA-256 của dữ liệu thô (bảng báo cáo trước/sau và tệp Excel/Word/PDF xuất ra từ dữ liệu thật của công ty). Dữ liệu thô đã bị xóa khỏi artifact công khai ngày 06/12/2026 theo chỉ đạo bảo mật dữ liệu; băm chỉ để chứng minh bộ dữ liệu đã được kiểm, không khôi phục được nội dung.
- Muốn KCS tái kiểm trên dữ liệu thật phải chạy lại có giấy phép riêng; kiểm trên dữ liệu giả lập dùng tập dượt CI (`production-upgrade-rehearsal`).
