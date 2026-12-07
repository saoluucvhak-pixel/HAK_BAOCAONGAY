# HAK_KCS_DOSSIER — Hồ sơ bàn giao cho KCS độc lập (Báo cáo ngày HAK, V3.3)

Trạng thái: **hồ sơ chuẩn bị bằng chứng; CHƯA có KCS độc lập ký.** Tác nhân phát triển không tự xác nhận nghiệm thu (tự rà soát không phải KCS độc lập).
SHA mã `6f94dcd6903302e793cc99fd19cc60b484ea7bbb` của PR #41. Bằng chứng đã kiểm tra trên SHA `4dc5968b0e2ad6886c338cd25607fcb2d30c30bc`, [CI 47086141735](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/actions/runs/47086141735): cả sáu job xanh. Đây là CI xanh trên đúng SHA bằng chứng; commit tài liệu đi sau là thay đổi mới và cần CI riêng, và CI xanh không đồng nghĩa G0–G5 đạt. Candidate 2.7.1. Ma trận: PASS 67, PARTIAL 119, BLOCKED 2 (TC-66, RC-59), NOT_RUN 9, N/A 13 (tổng 210, đếm bằng `scripts/check-acceptance-counts.mjs` ngày 06/12/2026); APP-01 PARTIAL theo dõi riêng.

**EXE ứng viên cuối (06/12/2026):** [run 47890257742](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/actions/runs/47890257742), nguồn `a579b3c7bd836fe1abac81efec439de9932dcaa8` (mã sản phẩm cuối, gồm sửa TC-36, `runLicense` tương tác và `DetachOwnConsole`), `publish=false`, QA OFF, khóa công khai HAK chính thức, Recovery OFF; artifact `BaoCaoNgay-installer`; SHA-256 EXE `f1e898b881eb0afc77861b25b5d06e1ef6bc02024f5de8bb056bb69de94aad7c` (attestation xác minh qua API). CI chín job xanh trên cùng SHA (run 47886032006). EXE trước (run 47732148066, `793806e6…`, nguồn `b63e086`) chỉ là lịch sử: mã sản phẩm đổi sau đó (`main.js` TC-41, kiểm gid LC-12, lệnh QA chọn tài khoản) nên đã dựng lại. TC-66, RC-59: BLOCKED (thiếu máy Windows đã kích hoạt 2.7.0 hợp lệ). EXE trước (run 47665588252, nguồn `487c11b`, `7d8eb173…`) chỉ là lịch sử: mã sản phẩm đã đổi ở `Program.cs` (`DetachOwnConsole`, sửa hộp thoại bị cửa sổ console/Terminal của helper che) nên đã dựng lại. EXE trước đó (run 47654754897, `56788d2e…`) chỉ là lịch sử, KHÔNG dùng làm ứng viên. Chưa chạy nâng cấp 2.7.0→2.7.1 trên EXE này: cần bản 2.7.0 kích hoạt qua kênh riêng của chủ sở hữu; kết quả nâng cấp trước đó (run 47569361624, EXE `560f688`) chỉ là bằng chứng lịch sử.

**Bằng chứng BKX mới nhất (06/12/2026):** [CI #403 run 47652994246](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/actions/runs/47652994246) trên SHA `33290a8`: 9/9 job xanh; job export 32/32 BKX (BKX-11 và BKX-14 đạt; BKX-29 đạt về không để helper mồ côi); job vai trò Q00–Q08 đạt (Q06, Q07 đạt). Giới hạn: BKX-29 chỉ chứng minh thoát không để tiến trình mồ côi, khóa kho không đổi, không ghi audit xuất; chưa ghi nhận trực tiếp `stopLiveHelpers`, nên không nâng PASS. Các kết quả này chưa chạy trên EXE ứng viên cuối.

## 1. Production liền trước đã xác minh (đối chiếu thực tế với GitHub Releases)
| Mục | Giá trị |
|---|---|
| Release/tag | `installer-v2.7.0-44.1` (không draft, không prerelease) → commit `2715777a03c978ce644d3c7bd82a0412f8ecffa0` |
| Tệp | `Bao.cao.ngay.Setup.2.7.0.exe`, 127.427.221 byte |
| SHA-256 (digest của release) | `3f37a64acf3abe185bf26868c0841c8c51ed97c696aec212ca3f182ea5bd298c` — đối chiếu EXE tải về, SHA256SUMS.txt và INSTALLER_SECURITY.json |
| Chữ ký Authenticode | NotSigned (INSTALLER_SECURITY.json) |
| Chính sách | `qa=false`, khóa công khai HAK chính thức (x=`aS9Vy_CfraLPjzI_TEcJWjDoccAnhxdN_E54iPQOE_E`), Recovery HAKR1 TẮT |
Đã xác minh chứng thực GitHub SLSA của EXE 2.7.0 và ràng buộc workflow `release-installer.yml` cùng SHA nguồn ở trên. Candidate đã được đặt phiên bản 2.7.1 theo chỉ đạo ngày 03/12/2026.

## 2. Bộ cài ứng viên — hiện trạng
- Sáu job CI checkout trực tiếp SHA của PR. Kiểm tra workflow và commit ở đúng SHA trước khi dựng ứng viên.
- Dựng trên SHA cuối bằng `release-installer.yml`, `publish=false` và khóa công khai HAK đã xác minh. Kiểm `BUILD_INFO.json`, `SHA256SUMS.txt`, `INSTALLER_SECURITY.json` và chữ ký chứng thực trước khi dùng cho TC-66/RC-59.
- Bằng chứng thay thế đã có trên CI mọi lượt (khóa thử, `qa=false`): job `desktop-production-mode-install` dựng và cài bộ cài production-mode bằng giao diện thật (cài mới, nâng cấp từ 2.6.1 production-mode, gỡ và cài lại giữ dữ liệu); job `build-test` kiểm helper bản production từ chối mọi lệnh QA kể cả khi đặt `HAK_QA_RECOVERY_PUBLIC_KEY`/`HAK_QA_INSTALL_AUTH`; `test-qa-prod-separation.mjs`.
- Khi dựng ứng viên: kiểm `SHA256SUMS.txt`, `INSTALLER_SECURITY.json`, provenance, `verify-fuses`, `audit-installer.ps1` (đã nằm trong workflow), rồi chạy `desktop-app/tests/verify-production-source.ps1` và `verify-production-upgrade.ps1` theo `docs/PRODUCTION_UPGRADE_RUNBOOK.md`.

### Artifact ứng viên 2.7.1 đã dựng (05/12/2026)
| Mục | Giá trị |
|---|---|
| SHA nguồn đầy đủ | `560f6881471821c6a8cf7fce90d957480b2e107b` (PR #41, nhánh `claude/acceptance-docs`) |
| CI sáu job trên đúng SHA | [run 47088816070](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/actions/runs/47088816070): build-test, desktop-security-tests, desktop-windows-tests, desktop-upgrade-tests, desktop-production-equivalent-upgrade, desktop-production-mode-install đều xanh; nhật ký mỗi job xác nhận checkout đúng SHA này |
| Lần dựng | [release-installer.yml run 47529431625](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/actions/runs/47529431625), `publish=false`, artifact `BaoCaoNgay-installer` (id 15936662486, hết hạn sau 30 ngày) |
| EXE | `Báo cáo ngày Setup 2.7.1.exe`, 127.455.955 byte |
| SHA-256 EXE | `543041a7da7d4d783c889717978e4a5a4797fef3c41b6f4c1076b62bae212172` — tự tính lại, khớp `SHA256SUMS.txt`, `BUILD_INFO.json`, `INSTALLER_SECURITY.json` và ghép năm tệp `.part` |
| Chính sách bản dựng | `qa=false`, khóa HAK chính thức (x=`aS9Vy_CfraLPjzI_TEcJWjDoccAnhxdN_E54iPQOE_E`; SHA-256 của 32 byte khóa `d30874bf…07b34a`, khớp giá trị chủ sở hữu cấp), Recovery HAKR1 TẮT, không có biến môi trường QA |
| Chứng thực GitHub | `gh attestation verify` đạt: người ký `release-installer.yml@refs/heads/claude/acceptance-docs`, SHA nguồn trên, run 47529431625, sự kiện `workflow_dispatch` |
| Authenticode | NotSigned |
| Đã làm | Nâng cấp thật 05/12/2026 trên runner Windows cách ly, từ 2.7.0 production chính thức (SHA-256 `3f37a64a…298c`) kích hoạt bằng phản hồi HAK4/HAKA4 hợp lệ do chủ sở hữu cấp (khóa chính thức, không phải khóa thử, `tapDuot=false`), lên đúng EXE ứng viên 2.7.1 (SHA `560f688`, SHA-256 `543041a7…2172`): [run 47569361624](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/actions/runs/47569361624) trên nhánh `0a23a70`. Hai ca cùng một bản sao 2.7.0: ca giao diện `ketQua=PASS`, ca cài im lặng `/S` `ketQua=PASS` (`vanDe` rỗng); sau mỗi ca mở lại app, giấy phép/tài khoản/công ty HOÀNG ANH KHÔI còn đúng, báo cáo/khoản vay/số dư đầu kỳ/sao lưu khớp. So từng dòng và từng tổng: 16 bảng, 521 dòng, 0 khác biệt trước/sau ở cả hai ca. |
| Rà lại 05/12/2026 | Tải lại artifact `15936662486` (run 47529431625) vào thư mục mới: SHA-256 EXE `543041a7…2172` khớp `SHA256SUMS.txt` và `BUILD_INFO.json`; `BUILD_INFO` commit `560f688`, `sourceShaMatches/officialPublicKey/noQaEnvironment/recoveryOff` đều true; `gh attestation verify` đạt (SHA nguồn `560f688`, run 47529431625). Run 47569361624 đã kiểm đúng SHA-256 này và attestation trước khi cài. `560f688` là tổ tiên của HEAD; từ đó chỉ đổi test/workflow/tài liệu và `package-lock.json`. Đây là rà lại bằng agent, KHÔNG phải KCS người độc lập. |
| BC-30 (06/12/2026) | BC-30 ĐẠT MỘT PHẦN (giữ PARTIAL, xem ma trận): phần kiểm lâm 12/2026 và 16 bảng đạt, [run 47593677053](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/actions/runs/47593677053) (nhánh `5209a70`, EXE vẫn là `560f688`/SHA-256 `543041a7…2172`, 2.7.0 production kích hoạt bằng khóa HAK chính thức, `tapDuot=false`). Hai ca (giao diện và `/S`) cùng bản sao 2.7.0: (1) 16 bảng báo cáo, 521 dòng, khoản vay, số dư đầu kỳ: 0 khác biệt; (2) báo cáo kiểm lâm tháng 12/2026 (Mẫu 04 và 14, 162 dòng bảng) xuất từ app đã cài trước và sau nâng cấp, so NỘI DUNG HIỂN THỊ: Excel 2 sheet (178 và 14 dòng, 591 ô số, tổng 288.094,136, định dạng ô, ô gộp, độ rộng cột) khớp từng ô; Word 3.064 đoạn, 6 bảng/175 dòng bảng, khổ giấy/lề, 4 khối chữ ký khớp từng đoạn; PDF 9 trang, 3.920 chữ khớp từng chữ và tọa độ (pdftotext). Cả hai ca `so-sanh-xuat` ketQua=PASS, vanDe rỗng. Phạm vi: một kỳ (12/2026) và hai mẫu 04/14; xuất cả năm vượt giới hạn 50 MB của app nên dùng tháng; các nút xuất Excel khác (ngân hàng, WO, 02/TNDN, tổng hợp) chưa so trước/sau trên bản cài, được phủ bằng test-export-golden ở mức mã nguồn. Công cụ so có tự kiểm (đổi số/chữ/thêm trang đều bị bắt). |
| Chưa làm | Chưa merge PR, chưa tạo tag, chưa phát hành công khai. Cần KCS độc lập kiểm tra SHA và artifact trên. |

## 3. Nâng cấp production thật (TC-66, RC-59) — ĐÃ PASS (05/12/2026, run 47569361624)
Bằng chứng ở bảng mục 2. Nội dung dưới đây là quy trình đã dùng. Bộ kiểm thử đã sẵn sàng (`verify-production-upgrade.ps1`, runbook, fixture nghiệp vụ). Máy thử Windows: cài bộ cài 2.7.0 chính thức (SHA-256 ở mục 1), chạy kích hoạt để sinh **yêu cầu HAK4**; chủ sở hữu chỉ cần cấp **phản hồi giấy phép hợp lệ** (HAKA4 + `.haksetup`) cho máy đó. Không cần và không được gửi khóa riêng, vault hay mật khẩu; không đưa dữ liệu thật hoặc giấy phép thật lên GitHub/CI.
Trong thời gian chờ, các nhóm còn lại tiếp tục.

## 4. Migration và rollback (tóm tắt; chi tiết `DATABASE_MIGRATION.md`, `docs/PRODUCTION_UPGRADE_RUNBOOK.md`)
- Giữ kiến trúc lưu trữ hiện hữu (không SQLite); đọc được dữ liệu lịch sử.
- Cập nhật thông thường giữ nguyên giấy phép hợp lệ (băm tệp không đổi), tài khoản, dữ liệu công ty (CI: `windows-installer-upgrade.mjs`, `windows-production-equivalent-upgrade.mjs`).
- Setup↔APP: `setup.lock`, `install-guard`, `app-busy.json` (TC-64 PASS); giao dịch registry có journal, roll-forward/rollback từng pha (`test-journal.js`); khôi phục dữ liệu có journal và khóa loại trừ (`test-restore-journal.mjs`).
- Rollback bộ cài: cài lại bộ cài 2.7.0 chính thức (SHA-256 ở mục 1) đè lên; dữ liệu/giấy phép nằm ngoài thư mục chương trình nên được giữ; tệp `recovery-*.hak`/`install-id.hak` bị bản cũ bỏ qua (`HAK_RECOVERY_COMPATIBILITY_MATRIX.md`). Bằng chứng CI 07/12/2026 (QA/khóa thử, run 47778895644 và 47742914809): cài lại 2.7.0 đè lên 2.7.1 phải kích hoạt lại (cài im lặng thoát mã 31), dữ liệu khớp snapshot; Setup bị dừng giữa lúc chép làm hỏng chương trình nhưng giữ nguyên dữ liệu/giấy phép, chạy lại Setup phục hồi. Chưa kiểm chứng trên EXE 2.7.0 production; không có tự quay lại chương trình cũ → PARTIAL.

## 5. Gate (trạng thái trung thực)
| Gate | Trạng thái | Còn thiếu |
|---|---|---|
| G0 Manifest/baseline/quyền hạn | PARTIAL | Manifest đã ràng buộc nền production, phiên bản và SHA mã. Bàn giao PR #41. |
| G1 Security/unit/integration/fault injection | PARTIAL | Qua các ca journal, dữ liệu hỏng, lỗi đĩa mô phỏng và kiểm quyền. Còn bằng chứng mất điện/thiết bị thật và tranh restore giữa tiến trình Electron. |
| G2 E2E thật + nghiệp vụ | PARTIAL | Đã thêm các ca Repair, tác vụ nền, thu hồi phiên, hết hạn, RC2 và đối chiếu nghiệp vụ. Ghi mức bằng chứng từng dòng; cần hoàn thành các lượt Windows chưa đạt. |
| G3 Bộ cài/upgrade/QA-prod | PARTIAL | EXE production 2.7.0 đã xác minh provenance. Windows QA kiểm Repair và đối chiếu trước/sau; TC-66/RC-59 đã PASS (run 47569361624); còn KCS độc lập kiểm lại artifact/EXE. |
| G4 Full CI đúng SHA, không blocker | PARTIAL | Chờ đủ sáu job thành công trên đúng SHA cuối. Các check xanh cũ không thay được check mới. |
| G5 Merge/phát hành | NOT_RUN | Đã có rà soát KCS độc lập đối với phần code và baseline. Còn xác minh artifact đúng SHA, quyền merge/phát hành và nghiệm thu Windows production. |

P0/P1 còn mở (áp dụng): E2E Quên mật khẩu qua cửa sổ APP thật; task drain E2E (Excel/Worker/callback cũ); tác vụ dở dang lúc hết hạn; hết dung lượng thật khi di chuyển dữ liệu. Đã đóng ở vòng 4: Repair, thu hồi phiên, hết hạn giữa phiên (khóa ghi), lỗi đĩa khi ghi sao lưu.

## 6. Việc của KCS độc lập
Đối chiếu độc lập (không dùng kết quả tự đánh giá của tác nhân phát triển): 72 TC, 48 LC, 30 BC, 60 RC, các phụ lục Backup/Restore/Recovery, Group Master V3.3, License Master V1.1, Development Master V1.0. Với mỗi tiêu chí: chạy lại lệnh kiểm thử trên đúng SHA ứng viên, ghi commit SHA, môi trường, fixture, lệnh, expected/actual, log, CI run/job, artifact. Không dùng CI cũ hoặc mock để chứng nhận ứng viên mới.

## 7. Chỉ dẫn cài đặt
`HUONG_DAN_CAI_THU.md`, `USER_GUIDE.md`, `docs/PRODUCTION_UPGRADE_RUNBOOK.md`; lịch sử thay đổi `CHANGELOG.md`.

**Cập nhật 06/12/2026 (đợt cuối):** mã sản phẩm `487c11b` (không đổi); CI 9/9 xanh trên `b48bce3` ([run 47676606608](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/actions/runs/47676606608)). Thêm test BKX-29 trực tiếp (`test-helper-lifecycle.js`), A→B→C→A (`test-isolation-abca.js`), cài đè hai lần bản nguyên vẹn (`windows-installer-upgrade.mjs`). Audit: `docs/evidence/audit-tc30-tc71.md`, `audit-lc.md`, `audit-qa-vs-production.md`, `audit-install-isolation-export.md`, `audit-bkx29.md`; KCS độc lập (agent, chưa có chữ ký người): `docs/evidence/kcs-final-review.md`. Ma trận: PASS 67, PARTIAL 119, BLOCKED 2 (TC-66, RC-59), NOT_RUN 9, N/A 13.

**Cập nhật 07/12/2026:** thêm cổng xuất báo cáo bắt buộc (`export-gate.ps1`, `test-export-gate.ps1`; FAIL/NOT_RUN làm lượt nâng cấp chưa đạt), hồ sơ bàn giao License Center (`docs/HANDOFF_LICENSE_CENTER_LC.md`), phương án Rollback và chuẩn bị nâng cấp production (`docs/PHUONG_AN_ROLLBACK_VA_NANG_CAP_2.7.1.md`). CI 9/9 xanh trên `93047a3` ([run 47718490299](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/actions/runs/47718490299), lượt 2). Lượt 1 đỏ hai job: `desktop-production-mode-install` (cổng xuất ca2; nghi vượt nửa đêm UTC, nhật ký không in được phần khác biệt nên chưa chứng minh) và `desktop-upgrade-tests` (hết 30 giây chờ tab "Thông tin công ty", `windows-installer-upgrade.mjs:360`) — chạy lại thì xanh; ghi nhận là rủi ro chập chờn còn mở. KCS độc lập lần 2: `docs/evidence/kcs-final-review-2.md` (chưa có chữ ký người).
