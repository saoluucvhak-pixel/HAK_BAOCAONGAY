# HAK_ACCEPTANCE — Nghiệm thu tinh gọn Master V4.0 — Báo cáo ngày HAK 2.7.1

Căn cứ: chỉ đạo chốt nghiệm thu của chủ sở hữu (08/12/2026) áp dụng **Master V4.0 (tinh gọn)**, thay các thủ tục V3.3. Ma trận 210 tiêu chí V3.3 (`HAK_ACCEPTANCE_MATRIX.md`) giữ làm **lịch sử/tham chiếu kỹ thuật**, không còn là điều kiện phát hành.
Phạm vi: phần mềm báo cáo ngày (nhập, sửa, tổng hợp, lọc, công thức, xuất Excel/PDF, in), lưu dữ liệu, phân quyền, cách ly công ty, backup/restore, giấy phép offline (không thiết kế lại), bộ cài Windows.
Không còn bắt buộc (V4.0): máy Windows QA riêng, Code Signing/Authenticode, SmartScreen Desktop, Artifact Attestation (vẫn tạo attestation nếu có). Giấy phép QA do Agent tự kiểm thử; chủ sở hữu không phải cấp mã.

## 1. Bằng chứng theo điều khoản chỉ đạo
CI nghiệm thu: **9/9 job xanh trên `74784f2`** (không phải HEAD tài liệu `81e88b9`; HEAD chỉ khác tài liệu) ([run 48070739960](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/actions/runs/48070739960)), Windows GitHub-hosted. Mã sản phẩm/đóng gói của `74784f2` **giống hệt** `244a17a` (kiểm bằng `git diff 244a17a HEAD` trên main.js, preload.js, authz.js, atomic-file.js, licensing/, build/, app/src, package.json: rỗng); các commit sau chỉ đổi test, workflow, tài liệu.

| # | Điều khoản V4.0 | Kết quả | Bằng chứng (chạy trong CI run 48070739960; tệp `app/tests/test-*.mjs` chạy qua `npm test` = `run-all.mjs`, 77/77) |
|---|---|---|---|
| 2 | UX-01 đơn giản, dễ nhập/xem/in | ĐẠT trong phạm vi đã thống nhất | Launcher chọn công ty trên cửa sổ Windows thật bằng UI Automation (`test-launcher-ui.ps1`: tên, MST, hạn giấy phép, tìm kiếm chuột/phím, nút); nhập số (`test-number-input`, `test-number-parse-strict`), ngày (`test-date-validity`), kiểm điều khiển/bố cục (`test-control-style`, `test-dashboard-fit`, `test-glass-themes`) |
| 3 | Nhập báo cáo ngày, sửa, tổng hợp, lọc thời gian và đối tượng | ĐẠT | `test-report-service`, `test-report-upgrade`, `test-report-tonghop-bank`, `test-report-xuathang-tau`, `test-report-hotro-hoahong`, `test-export-filter-period`, `test-new-features`, `test-reload-no-duplicates`, `test-data-integrity` |
| 4 | Công thức, số liệu tổng hợp, đối chiếu dữ liệu nguồn | ĐẠT | `test-accounting-invariants`, `test-unit-conversion`, `test-dm-recalc`, `test-khoanvay*`, `test-tienvay-*`, `test-perf-equivalence`, `regression-baseline-production.mjs` (đối chiếu từng dòng với bản production 2.7.0), `test-v4-golden`, `test-export-golden` |
| 5 | Xuất Excel, in, phân trang, bố cục | ĐẠT | `test-export-golden`, `test-export-libs`, `test-excel-template-ab`, `test-print-blankpage`, `test-print-total-row`, `test-pdf-*`, `test-forestry-pdf*`, `test-forestry-report`, `test-forestry-format`; `test-dependency-security.mjs` (exceljs đa sheet/ngày/công thức/Unicode) |
| 6 | Lưu dữ liệu, phân quyền, cách ly công ty, backup, restore | ĐẠT | `test-storage-restore`, `test-restore-gate`, `test-restore-journal`, `test-yearly-backup`, `test-backup-noidb`, `test-readonly-guard*`; Electron đóng gói: A→B→C→A, dữ liệu/bản nháp/sao lưu/khôi phục đang chạy, thu hồi phiên, vai trò Single/Admin/Entry/View (`e2e-three-companies.mjs`, `e2e-roles.mjs`); `test-isolation-abca`, `test-multi-company`, `test-backup-folder`; crash-replay TC-63 (6/6 lần lặp) và `AtomicFile` |
| 7 | Giấy phép offline giữ nguyên | ĐẠT (không đổi thiết kế) | Không sửa giao thức. Bản tham chiếu Node: `test-v4-golden`, `test-license-*` (qua `npm test`). Verifier C# trên Windows: bước CI "Historical issuers (2.6.0, 2.6.1)… accepted by the current C# verifier", `test-license-company-fields`, `windows-license-center-rc2-recovery`, `accept-install-qa` trong các job Windows (lưu ý: `test-v4-golden` tự ghi chưa nạp vào `HAK-License.exe`; bằng chứng C# là các job Windows này) |
| 8 | Agent tự kiểm giấy phép QA | ĐẠT | Cài, kích hoạt bằng khóa thử, từ chối giấy phép sai/hết hạn/sửa/của ứng dụng khác, bảo toàn khi nâng cấp, phục hồi — `windows-installer-upgrade.mjs`, `windows-production-equivalent-upgrade.mjs`, `production-upgrade-flow.ps1 -Rehearsal`, E2E hết hạn; kết quả QA **không** dùng làm bằng chứng production |
| 10 | Build, cài, khởi động, nâng cấp trên GitHub-hosted Windows | ĐẠT | `desktop-upgrade-tests` (cài 2.6.1→ứng viên, khôi phục dữ liệu), `desktop-production-mode-install` (cài/gỡ/cài lại bằng UI thật, nâng cấp tập dượt tương tác + `/S`, rollback), `desktop-production-equivalent-upgrade`; cài im lặng không giấy phép bị từ chối mã 31 |
| 11 | Sửa lỗi nghiệp vụ/vận hành nghiêm trọng còn tồn tại | ĐÃ SỬA | Trong đợt cuối: mất `account.hakaccount` khi sập giữa ghi (TC-63) → `AtomicFile`; sao lưu đang chạy bị từ chối ghi khi chuyển công ty (TC-65); validator URL nhận `gid` sai (TC-41); lỗ hổng phụ thuộc: `npm audit` = 0 ở `app/` và `desktop-app/` (unzipper Zip Slip; glob/minimatch công cụ dựng). Ma trận V3.3 không có FAIL (các mục BLOCKED/PARTIAL xem mục 2, chỉ còn là lịch sử theo V4.0) |

## 2. Giới hạn đã biết (không chặn phát hành nội bộ theo V4.0)
- Bộ cài chưa ký Authenticode; SmartScreen có thể cảnh báo "chưa nhận dạng". Phân phối nội bộ kèm SHA-256 và `BUILD_INFO.json` (`docs/PHAN_PHOI_BO_CAI_CHUA_KY_VA_SMARTSCREEN.md`).
- Nâng cấp thật 2.7.0 → ứng viên với giấy phép HAK production đã chạy ngày 05/12/2026 trên ứng viên trước (run 47569361624, PASS tương tác và `/S`, 521 dòng không khác biệt); chưa lặp lại với EXE cuối vì V4.0 không yêu cầu cấp mã production. Tập dượt bằng khóa thử trên EXE cuối: PASS.
- Tiêu chí V3.3 BLOCKED/PARTIAL (TC-66, RC-59, BC-30, LC-01…) giữ nguyên trạng thái trong ma trận cũ làm lịch sử; không tự đánh PASS.
- E2E hành vi Electron chạy trên bản đóng gói QA cùng mã nguồn. Mã trong EXE ứng viên được đối chiếu với nguồn bằng `verify-candidate-installed.mjs` trong workflow phát hành (dry-run [48059111462](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/actions/runs/48059111462), 4/4 nhóm), không nằm trong CI `ci.yml`.
- UX-01: kiểm tra bằng UI Automation và test kỹ thuật, không phải thử nghiệm người dùng; giữ chữ "trong phạm vi đã thống nhất".

## 3. Kiểm tra độc lập (08/12/2026)
Thực hiện bởi một agent riêng (ngữ cảnh mới, chỉ đọc), không dùng báo cáo của tác giả: đối chiếu từng điều khoản với mã nguồn và log CI run 48070739960.
- Kết luận: **không có phát hiện chặn phát hành**; "CÓ THỂ phát hành nội bộ theo V4.0". 9/9 job xanh, 77/77 test, `npm audit` 0 ở cả hai gói, mã đóng gói không đổi từ `244a17a` (`git diff` rỗng), không có khóa riêng/token trong repo, không có test bị bỏ qua hay hạ ngưỡng.
- Hạn chế của kiểm tra này: đây là kiểm tra chéo bằng agent, không phải chữ ký KCS của người có thẩm quyền; không tự kiểm lại các run lịch sử 05/12.
- Điều kiện kèm theo đã xử lý: (1) hai chỗ diễn đạt quá mức đã sửa ở trên; (2) sự cố mã kích hoạt đi qua Issue #36 (`docs/BAO_CAO_SU_CO_BAO_MAT_MA_KICH_HOAT.md`): các mã đó thuộc các lượt chạy ngày 05/12 trên runner tạm; giấy phép gắn thiết bị nên vô dụng ngoài runner đã hủy; việc kết luận loại giấy phép (QA hay production) và hủy/để hết hạn **thuộc chủ sở hữu**, ghi nhận là rủi ro tồn dư, không chặn phát hành theo V4.0 vì V4.0 bỏ cấp mã production; từ nay mọi nghiệm thu dùng giấy phép QA.
- Lượt 08/12: các mã do chủ sở hữu cấp cho run 48062280985 chỉ đi qua GitHub dưới dạng gói mã hóa; run đã hủy, runner bị hủy; HAKA4 dạng rõ chỉ nằm trong phiên chat.

## 4. Phát hành Stable nội bộ (08/12/2026)
| Mục | Giá trị |
|---|---|
| Phiên bản | 2.7.1 |
| Bản phát hành | https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/releases/tag/installer-v2.7.1-81.1 (không phải draft/prerelease; đăng 2026-12-08T14:41:37Z) |
| Tệp bộ cài | `Báo cáo ngày Setup 2.7.1.exe` (GitHub đổi tên tài sản thành `Bao.cao.ngay.Setup.2.7.1.exe`), 127.461.740 byte; kèm 5 phần `BaoCaoNgay_Setup_00..04.part` + `GHEP_FILE.bat` |
| SHA-256 | `d39b5049fa9cae9afe271ed8e62c3cfe2439b483c4eca5025cd15660b0a8d7ab` (đã tải lại và tính trên tệp phát hành: khớp `SHA256SUMS.txt` và `BUILD_INFO.json`) |
| Commit nguồn | `d6f912ad39937c5547d20c4fd93aed5a4878608a` (merge PR #41 vào `main`) |
| CI trên commit phát hành | 9/9 xanh, run [48079616167](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/actions/runs/48079616167) |
| Run phát hành | [48084013885](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/actions/runs/48084013885) (`release-installer.yml`, `publish=true`, cổng "CI xanh đúng commit" đạt) |
| Chính sách bản dựng | `qa=false`, khóa công khai HAK chính thức, Recovery tắt (`BUILD_INFO.json`) |
| Ký số | Chưa ký Authenticode (V4.0 không bắt buộc); xác minh bằng SHA-256 theo `docs/PHAN_PHOI_BO_CAI_CHUA_KY_VA_SMARTSCREEN.md` |
| Kiểm tra bản phát hành | Chưa chạy lại bộ test trên chính tệp phát hành vì bản phát hành được dựng từ `main` mới (khác EXE ứng viên `df7af46a…`); mã trong bản phát hành là mã đã qua CI 9/9 trên đúng commit `d6f912a` |

## 5. Đợt vá P0–P2 + sửa hồi quy sau 2.7.1 (PR #45, nhánh `claude/focused-ptolemy-99vh6c`)
Không đổi công thức kế toán, phiên bản (`2.7.1`), Product ID/App ID, giao thức/khóa giấy phép, chính sách HAKR1; chưa merge, chưa tag, chưa phát hành.

### 5.1 CI đã kiểm chứng
- **9/9 job xanh trên commit mã `496b628333a287018892d1691fedd0bb4386de5d`** — [CI run 48209757213](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/actions/runs/48209757213) (Windows + Linux). Các commit sau chỉ đổi tài liệu (HEAD tài liệu khác `496b628` ở `CHANGELOG.md`, `HAK_ACCEPTANCE.md`, `BUILD_INFO.json`).
- Vòng CI trước (run 48205714822) đỏ do 2 lỗi thật, đã sửa: cảnh báo lint (biến không dùng) và `Function named ".onUserAbort" already exists` (trùng MUI2).

### 5.2 Đối chiếu TC01–TC30 (Master V4.0)
| Tiêu chí | Nội dung | Bằng chứng |
|---|---|---|
| TC01 | Đầy đủ chức năng | `npm test` 77+ test `app/`, E2E đóng gói |
| TC02 | Công thức chính xác | `test-accounting-invariants`, `test-export-golden`, `test-perf-equivalence` (14/15 báo cáo giữ nguyên mã băm; chỉ Phiếu nhập kho đổi do B6) |
| TC03 | Nhập/sửa/xóa | `test-report-*`, `test-khoanvay*`, `test-tienvay-*` |
| TC04 | Kiểm soát sai/trùng | `test-phieu-nhap-kho-date-group` (hết trùng Số CT), `test-forestry-csv-parse`, `test-forestry-report` |
| TC05 | Tổng hợp, đối chiếu | `test-report-service`, `test-report-tonghop-bank` |
| TC06 | Nhập/xuất định dạng | `test-forestry-format`, `test-export-libs`, `test-forestry-csv-parse` (số/ngày Việt Nam) |
| TC07–TC08 | In, bố cục, phân trang, chữ ký | `test-print-*`, `test-pdf-*`, `test-forestry-pdf*`, `test-table-view` (phân trang chặn biên, một click = một trang), `test-noi-lap` |
| TC09 | Lưu trữ ổn định | `test-restore-journal`, `test-restore-journal-fallback` (timeout/onblocked/SecurityError), `test-date-cache-bound` |
| TC10 | Cách ly công ty | `test-isolation-abca`, `test-multi-company`, E2E 3 công ty |
| TC11 | Phân quyền, tài khoản | Test C# `RoleChangeEndsSession` (đổi vai trò mất hiệu lực phiên), `test-session-check` (fail-closed), `test-menu-open-config`, `test-authz` |
| TC12–TC13 | Sao lưu, khôi phục | `test-yearly-backup`, `test-backup-*`, `test-restore-*`, job `desktop-backup-key-*` |
| TC14–TC15,TC25 | Nâng cấp, phục hồi | `desktop-upgrade-tests`, `desktop-production-equivalent-upgrade`, `test-installer-fence-release` (nhả `setup.lock` khi hủy/cài lỗi) |
| TC16 | Rủi ro bảo mật | `test-static-server` (127.0.0.1, 400/403, path traversal), `test-workflow-hardening` (không nội suy `inputs` trong `run:`, `permissions: {}`), `npm audit` = 0 |
| TC17–TC20 | Giấy phép offline | Không đổi giao thức HAK4–HAKA4; `test-v4-golden`, `test-license-*`, `test-company-config-matrix` (+ `NoiLap` tùy chọn, tương thích ngược) |
| TC21–TC22 | Khóa ký production, QA cách ly | Không đổi khóa công khai; HAKR1 production tắt; QA chỉ trong CI (`qa=false` ở bản phát hành) |
| TC23–TC24 | Bộ cài, cài/khởi động/gỡ | `desktop-production-mode-install` (NSIS thật, `warningsAsErrors`, `test-nsis-wx`) xanh trên SHA cuối |
| TC26–TC28 | Không lỗi nghiêm trọng, UI, test bắt buộc | CI 9/9 xanh; test cục bộ chạy được đều đạt |
| TC29 | Phiên bản, SHA-256, commit | Bản mới CHƯA dựng; `BUILD_INFO.json` ghi `candidate` (commit nguồn) — SHA-256 bộ cài sẽ ghi khi dựng thật |
| TC30 | Kiểm tra độc lập | Mục 5.3 |

### 5.3 Kiểm tra độc lập (TC30, 09/12/2026)
Agent riêng, chỉ đọc, ngữ cảnh mới, đối chiếu từng điểm với `git diff a636681..496b628` và API CI: 9/9 job xanh trên đúng SHA; không có khóa/token/mã kích hoạt trong diff; không đổi phiên bản/Product ID/khóa công khai/HAKR1; hai bundle HTML cùng SHA-256 `13a14564…2513`, `rebuild-bundles.yml` đã xóa; mọi dòng test bị sửa đã được đánh giá (ca `31/01/2026`→`31/02/2026` kèm ca mới; mốc `perf-equivalence` đổi kèm ghim 14 mã băm báo cáo khác) — không yếu đi; workflow không nội suy `inputs` trong `run:`, có `permissions: {}` và `concurrency`; chỉ `computePhieuNhapKho` đổi logic nghiệp vụ. **Kết luận: không có phát hiện chặn.** Hạn chế: kiểm tra chéo bằng agent, không phải chữ ký KCS của người.

### 5.4 Giới hạn
- Máy phát triển không có `npm ci` đầy đủ nên lint/golden/test Playwright/C#/NSIS chỉ được xác nhận bằng CI.
- Bộ cài chưa ký Authenticode.
- Đã phát hành: [installer-v2.7.1-83.1](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/releases/tag/installer-v2.7.1-83.1) (commit `46f5e42`, SHA-256 `f52612b0…e21c`, run 48218695653) chứa đợt vá này; thay `installer-v2.7.1-81.1`. Chưa chạy nghiệm thu nâng cấp thật trên bản 83.1 (V4.0 không bắt buộc; CI đã chạy nâng cấp bằng giấy phép thử).

### 5.5 Sau khi gỡ release cũ (09/12/2026)
Release `installer-v1.0.0-2`, `2.6.1-27.1`, `2.7.0-44.1`, `2.7.1-81.1` không còn file và không khôi phục được. CI đã bỏ phụ thuộc vào chúng (xem `CHANGELOG.md`): **phạm vi kiểm thử giảm** ở hai điểm — nâng cấp từ bộ cài legacy 1.0.0 đã công bố, và xác minh SHA-256/không-lệnh-QA của hai bộ cài 2.6.1/2.7.0 đã công bố (thay bằng xác minh `installer-v2.7.1-83.1`). Nâng cấp từ 2.6.1 và 2.7.0 vẫn được kiểm bằng bản dựng từ mã nguồn (khóa thử). Nghiệm thu nâng cấp production thật từ 2.7.0 không còn khả thi; bản nền mới là `installer-v2.7.1-83.1` (xem `CHANGELOG.md`), cần một ứng viên mang phiên bản mới (ví dụ 2.7.2) và giấy phép production do chủ sở hữu cấp — **chưa chạy**.

## 6. Bản 2.7.2 (installer-v2.7.2-88.1, 10/12/2026)
Nội dung: 2.7.1 (đợt vá P0–P2) + giao diện hộp thoại mới (PR #53) + bỏ phụ thuộc release cũ (PR #50, #51) + số phiên bản 2.7.2 (PR #52). Không đổi công thức, giấy phép, Product ID/App ID.

### 6.1 Bằng chứng
- Commit mã/phát hành: `77a9e652a025861c649b5d9a31f1e6cfad9990ac` (merge PR #52). [Release](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/releases/tag/installer-v2.7.2-88.1), [run phát hành 48463984890](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/actions/runs/48463984890), [attestation](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/attestations/79030819).
- SHA-256 bộ cài: `c648665f739e3d6da48fe220a5f403c7164dd3947bcc4e8b5ff69db2653241de` (khớp `SHA256SUMS.txt` và `BUILD_INFO.json`; ghép 5 phần `.part` cho cùng giá trị). Chưa ký Authenticode.
- CI 9/9: [PR #52 run 48457192847](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/actions/runs/48457192847) (head `f5e85f1`, cùng nội dung cây mã với `77a9e65`) và [`main` run 48459625111](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/actions/runs/48459625111) (attempt 2).

### 6.2 Điều cần nêu rõ
- **Lượt chạy lại:** run `main` 48459625111 attempt 1 đỏ ở `desktop-upgrade-tests`, bước E2E ba công ty: ứng dụng không đóng được trong 60 giây vì cổng thoát chờ tác vụ `trang:indexeddb`. Cùng mã nguồn đã xanh 9/9 ở PR #52 và attempt 2 xanh sau một lần chạy lại. **Chưa tìm được nguyên nhân gốc**; đây là dấu hiệu chập chờn có thể là điều kiện chạy đua khi đóng ứng dụng, cần theo dõi nếu lặp lại.
- Giao diện mới chỉ được kiểm bằng UI Automation và ảnh chụp ở DPI 100% trên runner; 125–150% chưa chạy thật. DPI nhận biết theo hệ thống (chưa theo từng màn hình).
- Nghiệm thu nâng cấp bằng giấy phép production thật từ bản nền 2.7.1 vẫn chưa chạy (xem 5.5).

### 6.3 Đối chiếu TC01–TC30 (Master V4.0)
| Tiêu chí | Nội dung | Bằng chứng |
|---|---|---|
| TC01–TC03 | Chức năng, công thức, nhập/sửa/xóa | `npm test` (`app/`): 84/84 test đạt trên CI; công thức không đổi so với 2.7.1 (`test-perf-equivalence` 14/15 báo cáo giữ nguyên mã băm) |
| TC04–TC08 | Kiểm soát dữ liệu, báo cáo, nhập xuất, in, bố cục | `test-report-*`, `test-export-golden`, `test-forestry-*`, `test-print-*`, `test-pdf-*` đạt; không thay đổi ở 2.7.2 |
| TC09–TC15 | Lưu trữ, cách ly, phân quyền, sao lưu, khôi phục, nâng cấp | `desktop-storage-windows`, `desktop-backup-key-export/roles`, `desktop-production-equivalent-upgrade` (2.6.1 và 2.7.0 → 2.7.2 dựng từ mã nguồn), `desktop-production-mode-install`: xanh |
| TC16 | Bảo mật | `desktop-security-tests` xanh; `npm audit` 0 (CI); không đổi giao thức/khóa; ảnh hưởng 2.7.2 chỉ là giao diện |
| TC17–TC22 | Giấy phép offline, khóa production, QA cách ly | Không đổi HAK4–HAKA4, khóa công khai hay chính sách HAKR1 (tắt); `qa=false` trong `BUILD_INFO.json` của bản phát hành |
| TC23–TC25 | Bộ cài, cài/gỡ/khởi động, nâng cấp | `desktop-upgrade-tests` (UIA hộp thoại Chọn công ty/Đăng nhập/Prompt, activation window, cài im lặng mã 31), `desktop-production-mode-install`, NSIS `warningsAsErrors`: xanh trên `77a9e65` (lượt chạy lại 1 lần, xem 6.2) |
| TC26–TC28 | Lỗi nghiêm trọng, giao diện, test bắt buộc | CI 9/9 xanh; biên dịch C# 0 cảnh báo 0 lỗi; ảnh chụp `dialog-screenshots` do CI sinh |
| TC29 | Phiên bản, SHA-256, commit | 2.7.2; SHA-256 `c648665f…41de`; commit `77a9e652…`; attestation 79030819; đối chiếu SHA-256 của file ghép từ 5 phần release = `SHA256SUMS.txt` |
| TC30 | Kiểm tra độc lập | Chưa thực hiện riêng cho 2.7.2 (xem 6.3) |

## 7. Bản 2.7.3 (installer-v2.7.3-90.1, 10/12/2026)
Nội dung: 2.7.2 + sửa cổng thoát treo vì tác vụ trang mồ côi (PR #55) + sửa kích thước giao diện ở DPI cao (PR #56) + số phiên bản (PR #57). Không đổi công thức, giấy phép, Product ID/App ID.

### 7.1 Bằng chứng
- Commit mã/phát hành: `002bf8112539ad16232d5f3972c523139bfa51b1` (merge PR #57). [Release](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/releases/tag/installer-v2.7.3-90.1), [run phát hành 48485784760](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/actions/runs/48485784760), [attestation](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/attestations/79080493).
- SHA-256 bộ cài: `574561ae61b2d36146c6ec5b1c466791b9eedb3d93976b19fae8138c5a28938e` (khớp `SHA256SUMS.txt` và `BUILD_INFO.json`; ghép 5 phần `.part` cho cùng giá trị). `qa=false`. Chưa ký Authenticode.
- CI 9/9 ngay lượt đầu (attempt 1): [`main` run 48474071188](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/actions/runs/48474071188); các PR: #55 [48467818404](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/actions/runs/48467818404), #56 [48467929113](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/actions/runs/48467929113), #57 [48471661247](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/actions/runs/48471661247).

### 7.2 Điều cần nêu rõ
- **Sửa cổng thoát:** nguyên nhân rút ra từ mã và log của lần treo `trang:indexeddb` ở 2.7.2 (xem 6.2), **chưa tái hiện trực tiếp**; test hồi quy `test-renderer-task-ledger.js` mô phỏng đúng trình tự. CI `main` xanh ngay lượt đầu nhưng một lượt xanh không chứng minh lỗi chập chờn đã hết; cần theo dõi các lượt E2E "ba công ty" sau này.
- **DPI:** sửa lỗi nhân kích thước hai lần (đo chữ theo đơn vị thiết kế, nút tự nới đủ chữ). **Chưa chạy thật ở 125–150%**: runner chỉ có 96 DPI; chỉ có kiểm tra tĩnh (`test-ui-contract.js`) và ảnh chụp ở 100%.
- Nghiệm thu nâng cấp bằng giấy phép production thật vẫn chưa chạy (xem 5.5). TC01–TC30: các tiêu chí không bị ảnh hưởng giữ nguyên bằng chứng ở 6.3; TC25 (nâng cấp), TC26–TC28 (giao diện/test bắt buộc) có CI 9/9 trên `002bf81`.

## 8. Bản 2.7.4 (installer-v2.7.4-91.1, 13/12/2026)
Nội dung: 2.7.3 + sửa định dạng số (`-0`, NaN, Infinity), `tabular-nums` cho bảng in, đồng bộ xem trước/nhãn số âm, đồng bộ giao diện WinForms HAK Luxe (màu, BrandLabel DPI, hộp thoại phụ), hộp thoại độ chính xác và ARIA modal ở ứng dụng web (PR #60), số phiên bản (PR #61). Không đổi công thức, giấy phép, Product ID/App ID, chữ nút/AccessibleName. Không sửa `pdf-export.js`, không nới cổng so sánh PDF.

### 8.1 Bằng chứng
- Commit phát hành: `a7ded337e8dcba179032535c089d2da7aace0241` (merge PR #61). [Release](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/releases/tag/installer-v2.7.4-91.1), [run phát hành 49047461627](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/actions/runs/49047461627), [attestation](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/attestations/80426154).
- SHA-256 bộ cài: `959a32302ff9afb1709cb069bfa43ebf1ebc2758be8ccc49c08f7c1485ebbfdd` (khớp `SHA256SUMS.txt`, `BUILD_INFO.json`, `INSTALLER_SECURITY.json`; ghép 5 phần `.part` cho cùng giá trị). `qa=false`, khóa công khai HAK chính thức, Recovery HAKR1 tắt. Chưa ký Authenticode.
- CI 9/9: [`main` run 49045853420](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/actions/runs/49045853420) (attempt 1); PR #60 run 48990895387 (attempt 2); PR #61 run 49042648687 (attempt 2).

### 8.2 Điều cần nêu rõ
- Ba lần job đỏ rồi xanh khi chạy lại đúng job lỗi, **nguyên nhân chưa chứng minh**: `desktop-backup-key-export` (PR #60, robot UIA không thấy cửa sổ "Chọn cách sử dụng" trong 12 s) và `desktop-upgrade-tests` (PR #61, assertion E2E "sau khi gửi dữ liệu giả mạo"; PR #61 chỉ đổi số phiên bản). Đã xanh ở lượt chạy lại và ở `main` lượt đầu; không nới ngưỡng, không bỏ test.
- **DPI 125–150%:** runner chỉ có 96 DPI; cần thử tay trên Windows ở 125% và 150% (launcher, hộp thoại người dùng/khôi phục/kích hoạt).
- SmartScreen có thể cảnh báo vì chưa ký Authenticode (xem `docs/PHAN_PHOI_BO_CAI_CHUA_KY_VA_SMARTSCREEN.md`).
- Nghiệm thu nâng cấp bằng giấy phép production thật vẫn chưa chạy (xem 5.5).
