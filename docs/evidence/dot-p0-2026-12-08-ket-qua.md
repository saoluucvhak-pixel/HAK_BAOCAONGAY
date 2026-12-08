# Kết quả đợt P0 (08/12/2026)

| Hạng mục | Kết quả | Bằng chứng |
|---|---|---|
| CI HEAD | 9/9 xanh trên `47dfbc4347491713273b442b564ac694f436a020` | run 47973963767 (và 19d898b: run 47964553129) |
| npm audit High (unzipper Zip Slip GHSA-2756-j7rr-9464) | Sửa: overrides unzipper 0.12.5 + lockfile (7106541); `npm audit --audit-level=high` đạt; test `app/tests/test-dependency-security.mjs` (phiên bản khóa, exceljs ghi/đọc bộ đệm/tệp/luồng, từ chối tệp hỏng) trong CI. Còn 5 moderate (glob qua archiver-utils/exceljs, đường ghi xlsx; npm đề xuất hạ exceljs 1.7.0 — không chấp nhận) | build-test run 47957395402, 47964553129 |
| TC-65 nhóm D (restore đang chạy) | Đạt trên Electron đóng gói | desktop-upgrade-tests run 47964553129 |
| TC-65 thu hồi phiên khi đang ghi | Đạt (e2e-roles) | cùng job |
| Owner-exchange | Lỗi cũ (run 47890856308) là harness: bước chờ người trả lời trên Issue công khai. Gỡ khỏi workflow phát hành (guard test-not-in-production cấm tham chiếu tests/exchange). Tự kiểm 24 ca chạy xanh trên Windows trong job desktop-production-mode-install (không qua mạng, dữ liệu giả); chỉ chứng minh kênh QA, không chứng minh kích hoạt production | run 47964553129; dry-run 47968105776 |
| Flake đã xử lý | Hộp "Còn tác vụ đang chạy" khi đóng app (harness chọn Chờ thêm, giữ giới hạn 60s); TC-63 CrashReplayTests lỗi ở run 47961841428 → là lỗi sản phẩm thật (xem dòng trên), đã sửa | |
| Lỗi sản phẩm TC-63 (bảo mật) | Kill giữa `File.Replace` làm MẤT `account.hakaccount` (tái hiện 1/6, run 47971085601, repeat 3: chỉ còn `~RF*.TMP`). Sửa 47dfbc4: `AtomicFile.ReplaceOrMove` (MoveFileEx một lệnh) cho AccountStore, ClockGuard, Hakr1, Program (giấy phép); test `AtomicReplace`. Sau sửa crash-replay đạt 6/6 | run 47973963767 (desktop-windows-tests) |
| EXE ứng viên mới (thay `fa7640bc…`, mã sản phẩm đã đổi) | `ea2b49e9ff41d1e78413466d07805d790d16b03f92dd5d47bfd014446bc97f90`, nguồn `47dfbc4347491713273b442b564ac694f436a020`, artifact 16130214373, run 47976423143 (`publish=false`), attestation 77866137, Authenticode NotSigned | dry-run 47976789414 bước 8 xác minh SHA-256, BUILD_INFO.commit, attestation |
| EXE cũ `f1e898b8…` | Lịch sử; không dùng cho ứng viên này (lockfile/dependency đổi) | |

## Còn lại (không tự xử lý được)
TC-66, RC-59 (BLOCKED), BC-30 (PARTIAL): máy Windows 10 QA + HAKA4 thật. LC-01 production: vector issuer chính thức. KCS độc lập, ký số, merge/tag/publish: thẩm quyền chủ sở hữu/KCS. 
