# Kết quả đợt P0 (08/12/2026)

| Hạng mục | Kết quả | Bằng chứng |
|---|---|---|
| CI HEAD | 9/9 xanh trên `d4e987410c45db0ee45ca5c932bcf2e6be7d5eb1` | run 47978760381 (và 19d898b: run 47964553129) |
| npm audit High (unzipper Zip Slip GHSA-2756-j7rr-9464) | Sửa: overrides unzipper 0.12.5 + lockfile (7106541); `npm audit --audit-level=high` đạt; test `app/tests/test-dependency-security.mjs` (phiên bản khóa, exceljs ghi/đọc bộ đệm/tệp/luồng, từ chối tệp hỏng) trong CI. Còn 5 moderate (glob qua archiver-utils/exceljs, đường ghi xlsx; npm đề xuất hạ exceljs 1.7.0 — không chấp nhận) | build-test run 47957395402, 47964553129 |
| TC-65 nhóm D (restore đang chạy) | Đạt trên Electron đóng gói | desktop-upgrade-tests run 47964553129 |
| TC-65 thu hồi phiên khi đang ghi | Đạt (e2e-roles) | cùng job |
| Owner-exchange | Lỗi cũ (run 47890856308) là harness: bước chờ người trả lời trên Issue công khai. Gỡ khỏi workflow phát hành (guard test-not-in-production cấm tham chiếu tests/exchange). Tự kiểm 24 ca chạy xanh trên Windows trong job desktop-production-mode-install (không qua mạng, dữ liệu giả); chỉ chứng minh kênh QA, không chứng minh kích hoạt production | run 47964553129; dry-run 47968105776 |
| Flake đã xử lý | Hộp "Còn tác vụ đang chạy" khi đóng app (harness chọn Chờ thêm, giữ giới hạn 60s); TC-63 CrashReplayTests lỗi ở run 47961841428 → là lỗi sản phẩm thật (xem dòng trên), đã sửa | |
| Lỗi sản phẩm TC-63 (bảo mật) | Kill giữa `File.Replace` làm MẤT `account.hakaccount` (tái hiện 1/6, run 47971085601, repeat 3: chỉ còn `~RF*.TMP`). Sửa d4e9874: `AtomicFile.ReplaceOrMove` (MoveFileEx một lệnh) cho AccountStore, ClockGuard, Hakr1, Program (giấy phép); test `AtomicReplace`. Sau sửa crash-replay đạt 6/6 | run 47978760381 (desktop-windows-tests) |
| EXE ứng viên mới (thay `fa7640bc…`, mã sản phẩm đã đổi) | `4324dccde6860f94496fd5be004786071c3ff2400135ee301559809e39dde799`, nguồn `d4e987410c45db0ee45ca5c932bcf2e6be7d5eb1`, artifact 16132164756, run 47983606342 (`publish=false`), attestation 77866137, Authenticode NotSigned | dry-run 47983969769 bước 8 xác minh SHA-256, BUILD_INFO.commit, attestation |
| EXE cũ `f1e898b8…` | Lịch sử; không dùng cho ứng viên này (lockfile/dependency đổi) | |

## Còn lại (không tự xử lý được)
TC-66, RC-59 (BLOCKED), BC-30 (PARTIAL): máy Windows 10 QA + HAKA4 thật. LC-01 production: vector issuer chính thức. KCS độc lập, ký số, merge/tag/publish: thẩm quyền chủ sở hữu/KCS. 

## Cập nhật đợt cuối (08/12/2026)
| Hạng mục | Kết quả | Bằng chứng |
|---|---|---|
| glob (Moderate) trong `app/` | Vá bằng `overrides.glob=15.0.2`; `npm audit` = 0 lỗ hổng; test tương thích Excel (đa sheet/ngày/công thức/Unicode/ô gộp) | CI run 47978760381 job build-test |
| glob/minimatch (Moderate) trong `desktop-app/` (công cụ dựng) | KHÔNG vá được an toàn: @electron/asar 3.4.1 (ghim bởi electron-builder 26.18.0, bản mới nhất) gãy với glob ≥15; nâng asar 4.3.4 chỉ 11→10. Ngoại lệ rủi ro chờ chủ sở hữu duyệt | docs/evidence/dependency-audit-2026-12-08.md |
| TC-63 ghi trạng thái | C#: AtomicFile; JS: atomic-file.js cho trạng thái thư mục sao lưu/xuất kiểm lâm; test AtomicFile gồm đích bị khóa/chỉ-đọc. Fail-before (run 47971085601) / pass-after (6/6 run 47978760381). Chưa chạy trên chính EXE production cuối; chưa có xác nhận KCS | desktop-windows-tests |
| EXE ứng viên cuối | `4324dccde6860f94496fd5be004786071c3ff2400135ee301559809e39dde799`, nguồn `d4e987410c45db0ee45ca5c932bcf2e6be7d5eb1`, artifact 16132164756, run 47983606342, attestation 77882820, NotSigned | dry-run 47983969769 bước 8 |

## Chốt CI trên HEAD (08/12/2026)
| Mục | Kết quả | Bằng chứng |
|---|---|---|
| CI HEAD `f1ce82aaecb3a760b40118d5a5dd35da112f876d` | 9/9 xanh | run 47986074512 (job desktop-upgrade-tests 147206727512, desktop-windows-tests 147206727386, build-test 147206727558) |
| CI HEAD `47b1a2e` (mới nhất) | 9/9 xanh | run 47986549349 (desktop-upgrade-tests 147208288230, desktop-windows-tests 147208287915, build-test 147208287840) |
| Mã đóng gói so với EXE ứng viên | Không đổi từ `d4e987410c45db0ee45ca5c932bcf2e6be7d5eb1` (diff main.js, preload.js, authz.js, atomic-file.js, licensing/, build/, app/src, package.json, lockfile rỗng) ⇒ EXE `4324dccd…dde799` vẫn đúng, không dựng lại | `git diff d4e9874 HEAD` |
| P0-06 mã 31 | Cài im lặng khi chưa có giấy phép thoát mã 31, không cài chương trình, không tạo giấy phép (test mới `test-installer-silent-unlicensed.ps1`); cơ chế giữ nguyên, không bypass. Giải nén 7-Zip chỉ phục vụ kiểm chứng mã gói, KHÔNG phải kiểm thử cài đặt production | run 47986549349, job desktop-upgrade-tests |
| TC-65 / TC-41 / TC-63 | E2E (nhóm A–D, thu hồi phiên, crash-replay lặp 5/5) lại đạt trên HEAD mới nhất; chạy trên bản đóng gói QA cùng nguồn | cùng run |

## Phân tầng mức bằng chứng (không gộp)
| Tầng | TC-41 | TC-63 | TC-65 |
|---|---|---|---|
| 1. Mã nguồn / unit | ma trận cấu hình + validator | CrashReplayTests, AtomicFile | test-authz, task-registry |
| 2. Gói EXE ứng viên (giải nén, đúng SHA-256) | 119 ca trên main.js trong app.asar, IPC, đồng nhất tệp (dry-run 47985717253) | helper có AtomicFile | đồng nhất mã |
| 3. Bản đóng gói QA cùng nguồn chạy Electron thật | e2e-three-companies (app.asar + IPC giả mạo, băm không đổi) | crash-replay trên helper QA | nhóm A–D, thu hồi phiên |
| 4. Bản cài production + giấy phép HAK thật | CHƯA CHẠY | CHƯA CHẠY | CHƯA CHẠY |
Tầng 4 cần máy Windows 10 QA + HAKA4 thật → xem `yeu-cau-ho-tro-duy-nhat-2.7.1.md`. Vì thiếu tầng 4 nên TC-41, TC-63, TC-65 giữ PARTIAL.

## Cập nhật cuối ngày 08/12/2026 (thay thế ứng viên `4324dccd…dde799`)
Công cụ dựng đổi (overrides desktop-app) nên EXE được dựng lại. Ứng viên cuối: SHA-256 `df7af46a58a644d0df9ef9848e04bae395e7ce5ac4d8076bdec2c4369c7067c9`, nguồn `244a17a9f9c6c238f79bb3315f2609ea71bc1f90`, run dựng 48058652297 (`publish=false`), artifact 16167036373, attestation 78058870, Authenticode NotSigned. CI HEAD 9/9: run 48027788106. Dry-run xác minh 48059111462 (4/4 nhóm kiểm tra mã trong gói). Gói QA: run 48059398988, zip SHA-256 `1f4892de57c0b84a254f290fd1bdf936419071ddefaaac77f5b6a8fa6cb268cb`.
