# Danh mục kích hoạt Recovery HAKR1/HAKRA1 cho production

Trạng thái: **TẮT**. Production giữ khôi phục 2.6.1 (HAK4/HAKA4). Chỉ chủ sở hữu quyết định bật.

## Cách bật (khi đã được phê duyệt)
1. Chủ sở hữu ra quyết định bằng văn bản và cấp mã phê duyệt (không chứa bí mật), ví dụ `REC-2026-001`.
2. Dựng bản phát hành với `HAK_RECOVERY_ENABLE=1` và `HAK_RECOVERY_APPROVAL_REF=<mã>` (không đặt `HAK_LICENSE_QA`). Thiếu mã thì `build-license.mjs` từ chối dựng. Cờ ghi vào `build/license-policy.json` (`recovery:true`), mặc định `false`.
3. Gỡ cổng `?recoveryDraft=test` của tab Khôi phục trong HTML quản trị (`HAK-CapPhep-MoiApp.html`) trong cùng PR và cập nhật `HAK_RECOVERY_PRODUCT_MANIFEST.json` (`protocolApproved`).
4. CI phải xanh ở SHA phát hành, gồm: `test-password-recovery`, `test-recovery-protocol-draft`, `test-qa-prod-separation`, `desktop-production-mode-install`.
5. Phát hành cần chủ sở hữu cho phép riêng; HAK giữ khóa bí mật ngoài GitHub/CI.

## Không đổi khi bật
HAK V4, khóa công khai chính thức, Product ID, công thức, dữ liệu; Install Admin dùng Windows Authentication (không có đường HAKR1).

## Hoàn tác
Dựng lại không có `HAK_RECOVERY_ENABLE`: bản mới quay về khôi phục 2.6.1.
