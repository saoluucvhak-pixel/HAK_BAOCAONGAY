# Kết quả đợt P0 (08/12/2026)

| Hạng mục | Kết quả | Bằng chứng |
|---|---|---|
| CI HEAD | 9/9 xanh trên `19d898bbf31997a43548ef219363cd05d9b7df1f` | run 47964553129 |
| npm audit High (unzipper Zip Slip GHSA-2756-j7rr-9464) | Sửa: overrides unzipper 0.12.5 + lockfile (7106541); `npm audit --audit-level=high` đạt; test `app/tests/test-dependency-security.mjs` (phiên bản khóa, exceljs ghi/đọc bộ đệm/tệp/luồng, từ chối tệp hỏng) trong CI. Còn 5 moderate (glob qua archiver-utils/exceljs, đường ghi xlsx; npm đề xuất hạ exceljs 1.7.0 — không chấp nhận) | build-test run 47957395402, 47964553129 |
| TC-65 nhóm D (restore đang chạy) | Đạt trên Electron đóng gói | desktop-upgrade-tests run 47964553129 |
| TC-65 thu hồi phiên khi đang ghi | Đạt (e2e-roles) | cùng job |
| Owner-exchange | Lỗi cũ (run 47890856308) là harness: bước chờ người trả lời trên Issue công khai. Gỡ khỏi workflow phát hành (guard test-not-in-production cấm tham chiếu tests/exchange). Tự kiểm 24 ca chạy xanh trên Windows trong job desktop-production-mode-install (không qua mạng, dữ liệu giả); chỉ chứng minh kênh QA, không chứng minh kích hoạt production | run 47964553129; dry-run 47968105776 |
| Flake đã xử lý | Hộp "Còn tác vụ đang chạy" khi đóng app (harness chọn Chờ thêm, giữ giới hạn 60s); TC-63 CrashReplayTests lỗi 1 lần ở run 47961841428 (chưa rõ nguyên nhân — đã thêm chẩn đoán; không tái hiện ở run 47964553129) | |
| EXE ứng viên mới | `fa7640bc844acd0017ebfabcb7933fb2031cd22f85c9ccf317ee33c666dd0e64`, artifact 16125084641, run 47967783938 (`publish=false`), attestation 77842837, Authenticode NotSigned | dry-run 47968105776 bước 8 xác minh SHA-256, BUILD_INFO.commit, attestation |
| EXE cũ `f1e898b8…` | Lịch sử; không dùng cho ứng viên này (lockfile/dependency đổi) | |

## Còn lại (không tự xử lý được)
TC-66, RC-59 (BLOCKED), BC-30 (PARTIAL): máy Windows 10 QA + HAKA4 thật. LC-01 production: vector issuer chính thức. KCS độc lập, ký số, merge/tag/publish: thẩm quyền chủ sở hữu/KCS. TC-63 flake: theo dõi.
