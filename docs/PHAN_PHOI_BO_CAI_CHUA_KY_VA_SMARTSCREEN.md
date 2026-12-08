# Phân phối bộ cài chưa ký số và SmartScreen — phương án có kiểm soát

## 1. Phân biệt năm khái niệm (không đánh đồng)
| Khái niệm | Trả lời câu hỏi | Bằng chứng hiện có |
|---|---|---|
| Toàn vẹn | Tệp có đúng là bản đã dựng/kiểm thử không? | SHA-256 khớp `MANIFEST.sha256.json`/`BUILD_INFO.json`; attestation Sigstore gắn source SHA (`gh attestation verify`) |
| Chữ ký Authenticode | Nhà phát hành đã ký số tệp chưa? | **NotSigned** (cả bản 2.7.0 production đã phát hành cũng NotSigned) |
| Uy tín SmartScreen | Windows đã "biết" tệp/nhà phát hành này chưa? | Không đo được bằng script; cần quan sát trên Windows Desktop (QA_CHECKLIST bước A) |
| Mã độc | Có mã độc không? | Microsoft Defender custom scan trên runner: `completed_no_detection` (`INSTALLER_SECURITY.json`); khuyến nghị quét lại tại máy nhận |
| Khả năng cài/dùng | Cài, nâng cấp, rollback chạy đúng không? | CI Windows + gói QA + nghiệm thu production |
Cảnh báo SmartScreen "ứng dụng chưa được nhận dạng" là thiếu **uy tín/chữ ký**, **không phải** kết luận có mã độc.

## 2. Tiêu chuẩn có bắt buộc chữ ký số không?
- Chuẩn triển khai (`HAK_BAOCAONGAY_IMPLEMENTATION_STANDARD_V1.0.md`): ký số là **quyền riêng của chủ dự án**, chỉ làm khi được giao rõ; không có tiêu chí PASS nào trong ma trận 210 yêu cầu chữ ký làm điều kiện. Chữ ký chỉ xuất hiện như lý do còn thiếu của TC-30 (PARTIAL).
- Tiền lệ: 2.7.0 production phát hành khi NotSigned.
- Vì vậy Agent **không** yêu cầu chủ sở hữu mua chứng chỉ OV/EV. Nếu chủ sở hữu chọn ký: xem `docs/PHAT_HANH_2.7.1_CHUAN_BI_KY_SO.md`. Không dùng USB Token khai thuế/hóa đơn để ký mã khi chưa xác minh mục đích sử dụng và tính tương thích của chứng chỉ (thường chỉ dành cho ký văn bản/kê khai, không phải Code Signing).

## 3. Phương án phân phối nội bộ có kiểm soát (khi chưa ký)
1. **Nguồn duy nhất:** artifact `BaoCaoNgay-installer` của lượt dựng được ghi trong `BUILD_INFO.json` (hoặc GitHub Release do chủ sở hữu tạo sau phê duyệt). Không chuyển tiếp tệp qua kênh khác.
2. **Công bố cùng bộ cài:** SHA-256 đầy đủ, source SHA, mã lượt dựng, `SHA256SUMS.txt`, `BUILD_INFO.json`, hướng dẫn xác minh.
3. **Người dùng xác minh trước khi chạy:** chạy `VERIFY_INSTALLER.ps1` (gói QA) hoặc `Get-FileHash -Algorithm SHA256 "<tệp>"` và so với SHA-256 công bố; tùy chọn `gh attestation verify`. Không khớp ⇒ không cài.
4. **Không hướng dẫn tắt SmartScreen/Defender/UAC.** Hướng dẫn người dùng: nếu SmartScreen hiện cảnh báo thì chỉ tiếp tục ("More info" → "Run anyway") **sau khi** SHA-256 đã khớp và nguồn là kênh chính thức.
5. **Giấy phép:** cài đặt vẫn bị từ chối khi chưa có giấy phép hợp lệ (mã 31); giấy phép cấp qua kênh riêng.
6. Khi có chứng chỉ ký số: ký, công bố cả SHA-256 trước/sau ký, chạy lại cài trên Windows Desktop và ghi nhận SmartScreen.
