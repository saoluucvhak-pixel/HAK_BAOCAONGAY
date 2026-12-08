# HAK_PROGRESS — Báo cáo ngày HAK (Chuẩn Group V3.3)

## Bàn giao candidate 2.7.1 (03/12/2026)

SHA mã `6f94dcd6903302e793cc99fd19cc60b484ea7bbb` của PR #41. Bằng chứng đã kiểm tra trên SHA `4dc5968b0e2ad6886c338cd25607fcb2d30c30bc`, [CI 47086141735](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/actions/runs/47086141735): cả sáu job xanh. Đây là CI xanh trên đúng SHA bằng chứng; commit tài liệu đi sau là thay đổi mới và cần CI riêng, và CI xanh không đồng nghĩa G0–G5 đạt.

- **EXE ứng viên cuối (06/12/2026):** [run 48058652297](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/actions/runs/48058652297), nguồn `244a17a9f9c6c238f79bb3315f2609ea71bc1f90` (mã sản phẩm cuối, gồm sửa TC-36, `runLicense` tương tác và `DetachOwnConsole`), `publish=false`, QA OFF, khóa công khai HAK chính thức, Recovery OFF; artifact `BaoCaoNgay-installer`; SHA-256 EXE `df7af46a58a644d0df9ef9848e04bae395e7ce5ac4d8076bdec2c4369c7067c9` (attestation xác minh qua API). CI chín job xanh trên cùng SHA (run 48027788106). EXE trước (run 47732148066, `793806e6…`, nguồn `b63e086`) chỉ là lịch sử: mã sản phẩm đổi sau đó (`main.js` TC-41, kiểm gid LC-12, lệnh QA chọn tài khoản) nên đã dựng lại. TC-66, RC-59: BLOCKED (thiếu máy Windows đã kích hoạt 2.7.0 hợp lệ). EXE trước (run 47665588252, nguồn `487c11b`, `7d8eb173…`) chỉ là lịch sử: mã sản phẩm đã đổi ở `Program.cs` (`DetachOwnConsole`, sửa hộp thoại bị cửa sổ console/Terminal của helper che) nên đã dựng lại. EXE trước đó (run 47654754897, `56788d2e…`) chỉ là lịch sử, KHÔNG dùng làm ứng viên. Chưa chạy nâng cấp 2.7.0→2.7.1 trên EXE này: cần bản 2.7.0 kích hoạt qua kênh riêng của chủ sở hữu; kết quả nâng cấp trước đó (run 47569361624, EXE `560f688`) chỉ là bằng chứng lịch sử.
- BKX (06/12/2026): [CI #403 run 47652994246](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/actions/runs/47652994246) trên SHA `33290a8`: 9/9 job xanh; job export 32/32 BKX (BKX-11 và BKX-14 đạt; BKX-29 đạt về không để helper mồ côi); job vai trò Q00–Q08 đạt (Q06, Q07 đạt). EXE ứng viên cuối chưa dựng; nâng cấp 2.7.0→2.7.1 trên EXE cuối chưa chạy.
- Ma trận 210 tiêu chí (đếm bằng script từ bảng, 2026-12-06): PASS 67, PARTIAL 119, BLOCKED 2 (TC-66, RC-59), NOT_RUN 9, N/A 13, FAIL 0. Bằng chứng từng ca ở `HAK_ACCEPTANCE_MATRIX.md`; 5 mục (TC-35, LC-24, LC-42, RC-48, RC-50) hạ PARTIAL sau rà soát.
- Release gate xác minh lần chạy mới nhất theo SHA và từng job. Bảy hồi quy kiểm ca thiếu, đang chạy, thất bại và kết quả cũ.
- Kiểm thử Windows QA đã hoàn thành các bước Repair, đổi ba công ty, kiểm vai trò/phiên và nâng cấp tương đương trên SHA bằng chứng. Hồ sơ riêng ghi phần E2E FSC RC2 chưa xác nhận.
- Khoản vay sai schema hoặc trùng ID bị từ chối trước khi ghi. Fault injection bao phủ journal, snapshot, cutover và rollback. Các bài thử so bản gốc và số liệu nghiệp vụ.
- Đã kiểm EXE production 2.7.0 bằng SHA-256 và chứng thực GitHub. TC-66/RC-59 **PASS** (05/12/2026): nâng cấp thật từ 2.7.0 production kích hoạt bằng phản hồi HAK hợp lệ lên EXE ứng viên 2.7.1, cả ca giao diện và ca im lặng, 16 bảng/521 dòng không khác biệt ([run 47569361624](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/actions/runs/47569361624)). BC-30 **PARTIAL** (phần kiểm lâm 12/2026 và 16 bảng đã đạt 06/12/2026; còn các nút xuất khác): so Excel/Word/PDF kiểm lâm 12/2026 và 16 bảng báo cáo trước/sau nâng cấp, cả hai ca, 0 khác biệt ([run 47593677053](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/actions/runs/47593677053)). Recovery production tắt.
- Bàn giao PR #41. Trình tự build ứng viên dùng `release-installer.yml`, `publish=false`, khóa công khai HAK chính thức.
- **Ứng viên 2.7.1 đã dựng (05/12/2026)** từ SHA `560f6881471821c6a8cf7fce90d957480b2e107b`: [run 47529431625](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/actions/runs/47529431625), CI sáu job xanh trên đúng SHA ([run 47088816070](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/actions/runs/47088816070)). EXE SHA-256 `543041a7da7d4d783c889717978e4a5a4797fef3c41b6f4c1076b62bae212172`, đã đối chiếu với `SHA256SUMS.txt`, `BUILD_INFO.json`, `INSTALLER_SECURITY.json` và chứng thực GitHub; `qa=false`, Recovery tắt, khóa HAK chính thức. TC-66/RC-59 vẫn BLOCKED (chưa nâng cấp từ production 2.7.0 đã kích hoạt trên máy Windows thử), BC-30 PARTIAL. Chưa merge, chưa tag, chưa phát hành công khai; chờ KCS độc lập.

---
_Phần dưới là lịch sử các vòng trước; số liệu và SHA trong đó có thể đã lỗi thời. Trạng thái hiện hành là phần ngay trên._

Cập nhật: 2026-11-30 · Repo saoluucvhak-pixel/HAK_BAOCAONGAY · base/head xác minh: `4e994de` (= origin/main) · nhánh làm việc `claude/admiring-newton-5fwfib` · PR: chưa có
Quyền: chỉ khảo sát + build/test cục bộ. Commit/push/PR/merge/release **chưa được giao rõ** → chưa làm. Trạng thái: **PARTIAL** (G0 đang làm; Registry v2 đã triển khai, chưa nghiệm thu G1/G2/G3).

## Hiện trạng đã xác minh
- Electron 45.5 + web app Vite (`app/`) + helper C# `HAK-License.exe` (WinForms, BouncyCastle). Product `com.hakgroup.baocaongay`. Dữ liệu = Chromium Local Storage/IndexedDB + `company-config.json`; **không có DB engine**.
- "Workspace" theo công ty đã có (commit 15aaf68): `workspaces.json` ở `%LOCALAPPDATA%\HAK\BaoCaoNgay`, chọn công ty trước khi set `userData`, license/account theo thư mục workspace.
- License HAK4/HAKA4/.haksetup v4 đã chạy; recovery mật khẩu = dùng lại luồng kích hoạt (spec 2026-11-29).

## Baseline (Linux, Node 22.23.5, SHA 4e994de)
| Lệnh | Kết quả |
|---|---|
| desktop-app/tests: template-refresh, source-validator, forestry-export-folder, company-change, backup-folder, workspaces, fuses | 7/7 PASS |
| test-password-recovery.mjs | NOT_RUN (chỉ chạy trên runner Windows) |
| app: `npm ci`, lint, test, test:ui; AccountStoreTests; build installer | NOT_RUN (chưa chạy; C# chỉ build trên Windows CI) |

## File CapPhep-MoiApp_2.html (bạn gửi thêm)
Đã đọc toàn bộ. HAK4 → HAKA4 + `.haksetup` v4, ký `hak-unlock-v4\n`+wire / `hak-setup-v4\n`+body; khóa Ed25519 trong localStorage (PBKDF2 600k + AES-GCM). Nhận xét:
- **Không có recovery/reset có purpose** (không có chuỗi purpose, request ID reset, hạn 15 phút, Install Admin vs Admin công ty) → TC-49..56, LC-18..24, LC-43..45 **BLOCKED** (đúng mục 08.1: không tự phát minh payload; cần phê duyệt protocol tương thích).
- Chấp nhận mọi `com.hakgroup.*` → LC-04 (ngoài danh mục: không ký) chưa đạt. Không có sổ phát hành/journal (LC-30,31), không re-auth khi ký (LC-26), không giới hạn thời hạn ngày quá khứ ngoài kiểm `expiresAt>now`.
- MST 10/10-3/13 số chuẩn hóa đúng; MaHS 10 số bắt buộc cho baocaongay + xuathang; PhieuCan/DNTT bắt buộc cho baocaongay — khớp mục 07.
- Bản trong repo (`desktop-app/licensing/HAK-CapPhep.html`) chỉ cấp cho Báo cáo ngày, khác file này (khác phạm vi, không phải bản cũ/mới của nhau). Cần bạn chỉ rõ bản nào là issuer chính thức.

## Gap theo nhóm (P0/P1 trước)
| # | Gap | Ưu | Chuẩn |
|---|---|---|---|
| 1 | Registry thiếu productId/databaseId/schemaVersion, tombstone, last-known-good; `read()` nuốt lỗi → registry hỏng thành "default" âm thầm | P0 | §05, TC-39 |
| 2 | Không có journal giao dịch (tạo/migrate/gia hạn/move/restore) | P0 | §11, TC-13/14/58/59 |
| 3 | Đường dẫn: chỉ `path.resolve`; chưa realpath/junction/UNC/overlap/TOCTOU | P0 | §05, TC-20/21 |
| 4 | MST: `mstKey` bỏ ký tự rồi so sánh; chưa chuẩn hóa 10-3, chưa chặn DUPLICATE_MST | P1 | TC-03 |
| 5 | Chưa có Install Admin, vai trò admin/entry/view, step-up, lockout, last-admin | P0 | §08, TC-10/31/32/44/50/67 |
| 6 | Recovery không có purpose; reuse HAKA4 kích hoạt | P0, **BLOCKED** | §08.1 |
| 7 | Clock chung `license/clock.json` chưa xác minh | P1 | §07, TC-05/71 |
| 8 | Audit chỉ có auth; thiếu audit hồ sơ/bản cài/IPC deny | P1 | §09 |
| 9 | IPC: có `trustedSender`; chưa có permission map/context per-lệnh, default-deny | P1 | §09, TC-09/61 |
| 10 | Backup: ghi file theo thư mục chọn; chưa manifest/databaseId/restore binding | P1 | §10, TC-11/12/34 |
| 11 | Chuyển công ty = relaunch (tốt); chưa có task registry/drain | P1 | §12, TC-16/43 |
| 12 | Storage trình duyệt theo workspace nhờ userData riêng (tốt); chưa kiểm token OAuth/Sheets, drafts | P2 | TC-24/25 |

## Câu hỏi cần chủ dự án (chỉ những gì chặn thật)
1. Cấp quyền: commit/push lên `claude/admiring-newton-5fwfib`? PR draft? (mặc định tôi **không** làm cho tới khi bạn xác nhận.)
2. Phê duyệt hướng mở rộng protocol recovery có purpose (hay giữ BLOCKED)?
3. ~~Issuer chính thức~~ ĐÃ CHỌN: `HAK-CapPhep-MoiApp_2.html` (người dùng xác nhận). Việc còn lại: đưa file này vào đúng nơi quản lý/phát hành (hiện chưa có trong repo; workflow `release-installer.yml` và README vẫn trỏ `HAK-CapPhep.html`), bổ sung recovery có purpose và chạy E2E với nó.
4. Phạm vi lần này: toàn bộ TC-01..72 hay ưu tiên P0 (gap 1,2,3,5)?

## Bước tiếp theo (không cần hỏi)
Chạy baseline `app/` (npm ci + test) rồi lập ma trận TC/LC đầy đủ; thiết kế registry v2 + journal bằng Node (test được trên Linux) theo module `workspaces.js` hiện hữu.

## Registry v2 (P0 #1) — đã triển khai, đúng phạm vi đã chốt
Ưu tiên theo chủ dự án: P0 = Registry v2. File: `desktop-app/registry.js` (mới), `workspaces.js` (lớp tương thích), `main.js`, `tests/test-registry.js` (mới), `package.json` (đóng gói), `ci.yml` (chạy test).

| Gap | Kết quả | Bằng chứng (Linux, Node 22.23.5) |
|---|---|---|
| #1 Registry thiếu định danh/tombstone/LKG, hỏng → default âm thầm | Đã sửa: `companies.json` schema 2 (productId, databaseId UUID, createdAt/lastUsedAt, lifecycle, `removed[]`), ghi atomic + fsync + khóa file, bản `.lkg`; hỏng cả hai → `RECOVERY_REQUIRED`, không ghi đè, không mở "default"; schema mới hơn → `SCHEMA_INCOMPATIBLE` | test-registry PASS |
| #3 Đường dẫn | Đã sửa một phần: realpath, từ chối `..`, UNC, symlink/junction (kể cả symlink treo — lỗi do test phát hiện), chồng lấn giữa hồ sơ/tombstone/thư mục hệ thống, backupDir hợp lệ mặc định `<data>/backups`, kiểm lại trước ghi (`revalidate`) | test-registry PASS (nhánh Windows/UNC/junction chưa chạy) |
| #4 MST | Đã sửa: 10 / 10-3 / 13 số→10-3, từ chối kiểu số, `DUPLICATE_MST` kể cả tombstone, `MST_MISMATCH` khi giấy phép khác MST hồ sơ | test-registry PASS |
| Migration v1 | `workspaces.json` → v2 idempotent, giữ nguyên file v1; MST sai/trùng → `recovery_required`, không sửa âm thầm, không mất hồ sơ | test-registry PASS |

Test desktop sau thay đổi: 8/8 PASS (template-refresh, source-validator, forestry-export-folder, company-change, backup-folder, workspaces, registry, fuses).
TC liên quan: TC-03 (PASS mức unit), TC-15 (migration registry, PASS mức unit), TC-20/21 (PASS mức unit, Linux), TC-22/23 (registry phần tombstone/reattach, mức unit), TC-39 (registry hỏng, PASS mức unit). Chưa tính là nghiệm thu: cần E2E thật trên Windows và CI đúng SHA.

### Quyết định của chủ dự án (đã áp dụng)
1. **Bỏ nút "Dùng dữ liệu hiện tại"** (C# `WorkspaceDialogs.cs`, `main.js`): giấy phép MST khác chỉ có thể tạo hồ sơ mới hoặc Hủy. Vẫn có lớp chặn `MST_MISMATCH` (`assertCompatible`) trước khi áp/commit giấy phép. C# chưa biên dịch được ở môi trường này (không có dotnet) → cần Windows CI.
2. **Danh mục hỏng: hiện lỗi rồi thoát** (giữ nguyên như đã làm), chưa có giao diện recovery.
3. **Thư mục dữ liệu mới không được lồng trong `userData` mặc định cũ**; test cũ chỉnh theo, invariant "dữ liệu cũ không bị đụng" giữ nguyên.

## Journal giao dịch (P0 #2) — đã triển khai cho tạo / gỡ / đăng ký lại hồ sơ
File: `desktop-app/journal.js` (mới), `workspaces.js` (create/removeCompany/reattachCompany/recover/confirmCreate/abortCreate), `main.js` (PREFLIGHT recover + xác nhận/hoàn tác sau kiểm tra giấy phép), `tests/test-journal.js` (mới, đã thêm vào CI và đóng gói).
- Pha PREPARED → STAGED → VERIFIED → COMMITTING → COMMITTED → CLEANED, ghi atomic + fsync trước mỗi tác dụng phụ; registry commit cuối cùng. Journal không chứa secret (chỉ định danh, đường dẫn, hash).
- Khởi động: crash trước commit registry → rollback đúng phần giao dịch đã tạo (file allowlist có hash/databaseId khớp, thư mục do giao dịch tạo nếu rỗng); crash sau commit → roll-forward; chạy lại không làm gì thêm.
- Fail closed (TC-68): journal hỏng/quá 64 KB/sai id, đường dẫn `..` hoặc trùng hồ sơ khác, file đã bị sửa → `RECOVERY_REQUIRED`, giữ nguyên bằng chứng; app hiện lỗi rồi thoát.
- Giấy phép trong thư mục mới không khớp → `abortCreate` hoàn tác hồ sơ (không để lại tombstone chặn MST).
Test (Linux): journal PASS + 8 test cũ PASS (9/9). Bằng chứng mức unit/fault-injection: TC-13/14 phần tạo hồ sơ, TC-58, TC-68, TC-15 (replay). Chưa phải nghiệm thu E2E Windows.
Chưa nối: giao diện gỡ/đăng ký lại hồ sơ (API sẵn); journal cho gia hạn license, move data, restore, migration registry v1→v2 (v1→v2 idempotent, không xóa nguồn nên chưa cần); retention/dọn journal đã CLEANED chưa làm.

## Phân quyền trusted layer + audit (P0 #5/#9/#8, phần làm được ở Node) — đã triển khai
File: `desktop-app/authz.js`, `audit.js` (mới), `main.js` (guard cho cả 10 endpoint IPC + menu "Đổi cấu hình công ty"), `tests/test-authz.js` (mới) và mở rộng `test-template-refresh.js`. Đã vào CI và đóng gói.
- Ma trận quyền theo bảng §08 (admin/entry/view/single), **mặc định từ chối** (quyền lạ, phiên sai/hết hạn/đang DRAINING, vai trò lạ). Vai trò do main gán khi mở phiên; renderer không gửi được role.
- Danh sách endpoint → quyền: open-config→license.update (step-up), switch-company→company.switch, forestry-export-*→report.export, backup-folder-choose→config.paths (step-up), backup-folder-get→report.view, backup-folder-save→backup.run, backup-folder-read→data.restore (step-up), account-mode→report.view, configure-account→account.manage (step-up).
- Step-up: dùng lại màn đăng nhập sẵn có của trợ giúp C# (`login`), hiệu lực 120 giây, chỉ cho đúng quyền đó; phiên mới/đổi công ty/đổi chế độ tài khoản thu hồi hết. Phiên hết hiệu lực khi relaunch (đổi công ty).
- Audit theo hồ sơ `<userData>/audit/audit-YYYYMM.jsonl` (schema v1, chỉ trường cho phép, giá trị lạ → `INVALID`, quay file theo tháng/5 MB, không xóa): PERMISSION_DENIED, COMPANY_OPENED, SENSITIVE_OPERATION_AUTHORIZED. Thao tác nhạy cảm **không chạy nếu không ghi được audit**.
Test (Linux): 10/10 PASS. TC liên quan (mức unit/tích hợp mock): TC-09, TC-61 (phần IPC), TC-31/32 (một phần). Không phải nghiệm thu E2E.

**Giới hạn thật cần biết (không phải DONE):**
1. **Install Admin = xác thực tài khoản Windows (quyết định chủ dự án 2026-12-01).** `licensing/InstallAuth.cs` (lệnh `install-auth <quyền>`): hộp thoại thông tin đăng nhập Windows, chỉ chấp nhận đúng tài khoản Windows đang chạy app (đối chiếu SID sau `LogonUser`), tối đa 3 lần, hủy/sai → từ chối; mật khẩu trống, PIN/sinh trắc không xác minh được → từ chối; không lưu mật khẩu, không có mật khẩu mặc định; chỉ nhận mục đích trong danh sách cho phép. Phía Node: bỏ chế độ transitional; mọi quyền `INSTALL_AUTH` (kể cả mọi thao tác nhạy cảm ở chế độ một người sử dụng, và thêm/gỡ công ty ở cả admin hồ sơ) phải xác thực, hiệu lực 120 giây theo từng quyền, audit `INSTALL_AUTH` / `INSTALL_AUTH_FAILED`. Thêm công ty từ màn chọn (`--hak-new-workspace`) đi qua `authorizeInstall`, audit cấp bản cài tại `<LOCALAPPDATA>\HAK\BaoCaoNgay\system\audit`.
   **CHƯA biên dịch/chạy:** môi trường này không có dotnet nên `InstallAuth.cs` và `Program.cs` chưa được biên dịch. Đã thêm bước CI Windows biên dịch helper và kiểm tra `install-auth` từ chối mục đích lạ; **CI chỉ chạy trên pull request** nên cần mở PR (draft) mới có kết quả. Hộp thoại thật (đăng nhập sai/đúng/hủy, tài khoản Microsoft/PIN) cần thử tay trên Windows. Giới hạn đã biết: mật khẩu tồn tại tạm trong chuỗi .NET (không xóa được bảo đảm); chưa có khóa tạm bền cho sai nhiều lần ở cấp bản cài (chỉ giới hạn 3 lần/lượt gọi).
2. **AccountStore v2 (đã làm, có bằng chứng CI Windows cho phần kho dữ liệu).** `licensing/AccountStore.cs` viết lại: nhiều người dùng với vai trò admin/entry/view, scrypt (BouncyCastle, N=32768 r=8 p=1, tham số lưu theo từng tài khoản và bị chặn giới hạn khi đọc), khóa tạm bền (sai 5 lần → khóa 15 phút, lưu trong file nên mở lại app không xóa được; sai tên không tồn tại cũng bị giới hạn theo hồ sơ), bảo vệ admin hoạt động cuối (`LAST_ADMIN_PROTECTED`, kể cả khi hai tiến trình cùng hạ quyền), tên người dùng duy nhất sau chuẩn hóa Unicode, ghi atomic dưới Mutex, audit bắt buộc cho thay đổi quản trị (không ghi được thì không commit). File v1 (PBKDF2, một tài khoản) tự chuyển thành admin, giữ nguyên bản `.v1.bak`, băm lại bằng scrypt sau lần đăng nhập thành công. Tắt đăng nhập giữ tài khoản cũ ở trạng thái không hoạt động; bật lại cần đúng mật khẩu của quản trị viên cũ.
   Khôi phục bằng giấy phép giờ nhắm đúng MỘT quản trị viên (tên nhập ở màn đăng nhập, hoặc quản trị viên duy nhất), chỉ đổi hash của tài khoản đó, xóa khóa tạm của nó, không đổi tên/vai trò/chế độ/tài khoản khác. Khôi phục cho người dùng entry/view: quản trị viên xóa và tạo lại tài khoản (không có đường đặt mật khẩu hộ).
   **Bằng chứng:** CI Windows trên commit `0750b4b`: `AccountStoreTests` (cũ + `Version2Tests`) PASS, helper biên dịch 0 lỗi.
   **Tích hợp (commit sau):** `login` in danh tính (userId, username, role; không có mật khẩu/hash), ứng dụng lấy vai trò thật từ đó; `step-up <userId>` xác thực lại ĐÚNG tài khoản của phiên; `manage-users <userId>` (menu "Quản lý người dùng…", step-up, `UserDialog.cs`) thêm/đổi vai trò/vô hiệu/xóa/đổi mật khẩu của mình; đổi vai trò hoặc xóa chính mình thì phiên bị thu hồi. **`UserDialog.cs` và các lệnh mới là code chưa chạy thật (chỉ biên dịch trên CI, chưa thử tay hộp thoại).**
   **Khóa sửa dữ liệu theo vai trò trên giao diện (đã làm, phạm vi giới hạn):**
   - `view` (và phiên không xác định/nguồn không tin cậy) → `desktop-app/readonly-guard.js` chặn mọi thao tác GHI vào `localStorage` và `IndexedDB` của cửa sổ báo cáo, ở lớp nguyên thủy nên bao phủ mọi đường ghi (khoản vay, danh mục, gán tàu, ngân hàng/WO, lịch sử kiểm lâm, nhập Excel, khôi phục), kể cả ghi kiểu thuộc tính và gọi thẳng nguyên mẫu. Chỉ cho ghi chủ đề màu, mức log và bộ nhớ đệm offline; nâng cấp lược đồ của chính app vẫn chạy. Có dải "Chế độ chỉ xem" và thông báo khi bị chặn.
   - Cách làm: `main.js` trả mã khóa qua IPC đồng bộ `hak-session-role` (chỉ cho vai trò view/không xác định), `preload.js` chạy nó ở trang trước script của app bằng `webFrame.executeJavaScript`. **Không cần build lại web app** (không build được ở môi trường này: mạng chặn `cdn.sheetjs.com` và ba gói phụ thuộc nằm ở repo GitHub khác, ngoài phạm vi được phép). Đổi vai trò của chính mình trong "Quản lý người dùng" → tải lại cửa sổ để cài/bỏ khóa (form chưa lưu sẽ mất).
   - Bằng chứng: `app/tests/test-readonly-guard.mjs` chạy Chromium thật (localStorage, ghi thuộc tính, IDB add/put/delete/clear/cursor, deleteDatabase, nâng cấp lược đồ, cache offline, cài hai lần, vai trò không khóa ghi bình thường): PASS cục bộ; `test-readonly-config.js` (cấu hình không lệch mã nguồn app), `test-preload-guard.js` (preload với Electron giả), và các kiểm tra vai trò trong `test-template-refresh.js`: PASS.
   - **Giới hạn thật:** (1) chưa chạy trong Electron thật — thứ tự `preload` → `webFrame.executeJavaScript` trước script của trang chỉ được suy ra từ tài liệu Electron, cần thử tay trên Windows (nếu mã khóa chạy muộn thì `view` vẫn ghi được); (2) không phải ranh giới bảo mật tuyệt đối: Web Worker và người có quyền truy cập file/OS không bị chặn, CSP đã cấm iframe và DevTools ẩn ở bản phát hành; (3) `entry` KHÔNG bị hạn chế ở lớp này (được ghi dữ liệu nghiệp vụ), việc khôi phục/nhập hàng loạt từ file chọn trực tiếp trong trình duyệt chưa chặn được cho `entry` — chỉ các chức năng đi qua IPC mới bị hạn chế; (4) khi bị chặn, vài màn hình của app có thể hiện thông báo lỗi lưu chung chung bên cạnh thông báo "Chế độ chỉ xem"; (5) nếu `sendSync` lỗi thì không có mã khóa để chạy (fail-open ở phía preload); (6) khóa tạm của tài khoản dựa vào đồng hồ máy.
3. Step-up đang dùng màn `login` nên tiêu đề cửa sổ là "Đăng nhập Báo cáo ngày"; tắt đăng nhập (`disable`) sẽ hỏi mật khẩu hai lần (step-up + hộp thoại tắt). Chưa xem trên Windows thật.
4. Audit mới ở cấp hồ sơ; chưa có audit cấp bản cài (registry/bootstrap) và chưa audit COMPANY_SWITCHED, BACKUP_CREATED, RESTORE_COMPLETED… (cần nối vào các luồng đó).

## Sao lưu có manifest + khôi phục có kiểm tra định danh (§10) — đã làm cho đường khôi phục qua nhật ký
File: `desktop-app/backup-folder.js` (sửa), `main.js` (truyền `identity` + `audit`), `tests/test-backup-binding.js` (mới, đã vào CI).
- **Lưu:** cạnh file sao lưu (giữ nguyên định dạng cũ, bản web/bản cũ vẫn đọc được) ghi `<tên>.manifest.json`: `backupFormatVersion`, `productId`, `companyId`, `mst` (chuẩn hóa), `databaseId`, `appVersion`, `createdAt` UTC, `backupType` (manual/yearly), `files[{path,size,sha256}]`. Ghi manifest lỗi thì xóa file sao lưu vừa ghi (không để bản sao lưu thiếu định danh) và không xóa thứ không phải của mình.
- **Khôi phục qua IPC `backup-folder-read` (đã cần quyền `data.restore`):** khác sản phẩm → `PRODUCT_MISMATCH`; khác MST (kể cả chi nhánh) → `MST_MISMATCH`; thiếu MST ở một trong hai phía → `BINDING_UNKNOWN`; manifest hỏng/thiếu trường/đường dẫn lạ/quá 64 KB/là thư mục → `BACKUP_INVALID`; `backupFormatVersion` mới hơn → `SCHEMA_INCOMPATIBLE`; kích thước hoặc SHA-256 lệch (kể cả sửa cùng kích thước) → `BACKUP_INVALID`; cùng MST nhưng khác (hoặc thiếu) `databaseId` → hộp thoại xác nhận THAY THẾ dữ liệu (mặc định Hủy) → `OPERATION_CANCELLED` nếu hủy. Không trả nội dung khi bị từ chối.
- **Bản sao lưu cũ không có manifest:** `BACKUP_UNVERIFIED`, không tự nhận (§10).
- **Audit:** `BACKUP_CREATED`, `RESTORE_VERIFIED`, `RESTORE_REJECTED` (kèm mã lỗi), `RESTORE_REPLACE_CONFIRMED`, `OPERATION_FAILED`; không ghi nội dung sao lưu.
- Bằng chứng: `test-backup-binding.js` PASS cục bộ (TC-11, TC-12, TC-34 phần manifest/hash/schema, TC-35).
- **Đường khôi phục bằng chọn file (đã xử lý ở lớp preload, không cần build lại web):** `preload.js` đặt một bộ chặn ở pha *capture* của `document` cho sự kiện `change` của ô `#btnRestoreDataInput` (chạy trước bộ nghe của app). Nó giữ sự kiện, lấy **đường dẫn thật** của file bằng `webUtils.getPathForFile`, gọi IPC `hak-verify-restore-file` (main kiểm quyền `data.restore` + step-up/xác thực bản cài, rồi `verifyPicked` dùng đúng logic xác minh của đường nhật ký: sản phẩm/MST/databaseId/toàn vẹn/schema/manifest cạnh file). Hợp lệ mới phát lại đúng sự kiện cho app; lỗi, từ chối, main không trả lời hoặc trả lời sai định dạng → chặn, xóa ô chọn, báo lý do ở `#backupRestoreStatus`. Đường dẫn không xác định (file tạo bằng mã) → từ chối. Sự kiện `change` giả do trang tự phát vẫn đi qua cổng. Các ô chọn file khác (nhập khoản vay...) không bị can thiệp.
- **Bản sao lưu cũ (không manifest) trên đường chọn file:** không tự nhận; chỉ khi quản trị đã xác thực và bấm xác nhận rõ ràng ("Tôi chắc chắn, tiếp tục", mặc định Hủy, hộp thoại nêu tên + MST công ty đang mở) mới được đi tiếp và ghi audit `LEGACY_BACKUP_ACCEPTED`. Đường khôi phục từ nhật ký vẫn từ chối bản cũ. Đây là điểm thỏa hiệp có chủ đích để các bản sao lưu đã có không bị khóa vĩnh viễn; nếu muốn từ chối tuyệt đối bản cũ, bỏ cờ `legacyConfirm` trong `verifyPicked`.
- Bằng chứng: `app/tests/test-restore-gate.mjs` chạy **chính file `preload.js` trong Chromium thật** (Electron giả, sự kiện `change` thật; có đối chứng: tắt cổng thì test lỗi); `test-backup-binding.js` (verifyPicked), `test-preload-guard.js`, và kiểm tra quyền trong `test-template-refresh.js` — PASS cục bộ. TC-11/12 giờ phủ cả hai đường khôi phục (mức unit/Chromium, chưa E2E Windows).
- **Giới hạn thật của đường chọn file:** (1) chưa chạy trong Electron thật — dựa vào `webUtils.getPathForFile`, thứ tự sự kiện capture và `sendSync/invoke` đúng như tài liệu Electron; (2) khoảng hở TOCTOU nhỏ giữa lúc main đọc file và lúc app đọc lại (Chromium từ chối đọc File đã đổi `lastModified` sau khi chọn, nên hở này hẹp nhưng chưa được kiểm chứng); (3) người đổi tên file sao lưu sẽ bị từ chối vì manifest gắn với tên file (có chủ đích); (4) kéo-thả file: app không có đường kéo-thả khôi phục, nên không xử lý.
- **Kiểm chứng trong Electron thật (CI Windows, `app/tests/windows-installer-upgrade.mjs`):** lần chạy đầu sau khi thêm cổng, test nâng cấp thật lỗi đúng ở bước khôi phục bản sao 1.0.0 vì cổng giờ đòi xác thực quản trị bản cài (hộp thoại Windows thật không ai bấm được trên CI) và xác nhận bản cũ. Đây là hệ quả hành vi có chủ đích, không phải lỗi hạ tầng. Cách xử lý: bản dựng QA (`policy.qa`, chỉ có ở CI, không phát hành được) cho kịch bản chọn kết quả `install-auth` bằng biến môi trường `HAK_QA_INSTALL_AUTH=allow|deny` (không có trong bản phát hành), hộp thoại xác nhận của Electron được thay bằng bản ghi để kiểm tra nội dung (nút `Hủy`/`Tôi chắc chắn, tiếp tục`, mặc định Hủy). Test kiểm chứng cả hai chiều trong app thật: cho phép → khôi phục bản 1.0.0 thành công sau đúng một xác nhận; từ chối → app hiện "Không khôi phục được", không hỏi xác nhận, không khôi phục.
- **Các giới hạn còn lại của sao lưu/khôi phục:** (1) manifest nằm cạnh file nên ai có quyền ghi thư mục sao lưu có thể sửa cả hai; SHA-256 chỉ phát hiện hỏng/sửa lẻ, không chứng minh nguồn gốc (§10: cần ký nếu mô hình đe dọa yêu cầu); (2) chưa có schema/manifest cho nội dung bên trong (số lượng bản ghi, IndexedDB khoản vay) và chưa có restore theo giai đoạn staging/snapshot/rollback — việc ghi dữ liệu khôi phục thực tế vẫn do giao diện web thực hiện; (3) chưa chạy thật trong Electron/Windows.

## Mốc đồng hồ chung (§07, TC-05/TC-71) — đã làm ở helper C#
Quyết định chủ dự án 2026-12-01: đồng hồ lùi → khóa, tự hết khi giờ đúng; thiếu file mốc → khởi tạo từ giờ hiện tại + audit.
File: `licensing/ClockGuard.cs` (mới), `Program.cs` (`check` gọi `Clock.Check()` SAU khi giấy phép hợp lệ; mã thoát 32 = `CLOCK_ANOMALY`), `main.js` (mã 32 → báo lỗi đồng hồ, **không** chuyển sang kích hoạt lại giấy phép, không hỏi đăng nhập), `tests/account-store/ClockGuardTests.cs` (CI Windows), `test-template-refresh.js`.
- Một file mốc DUY NHẤT cho mọi hồ sơ công ty: `%LOCALAPPDATA%\HAK\BaoCaoNgay\license\clock.json` (DPAPI, ghi atomic dưới Mutex, không nằm trong thư mục từng công ty nên đổi/gỡ hồ sơ không làm mốc quay về). `MaxSeen` không bao giờ bị hạ; nhiều tiến trình ghi cùng lúc luôn giữ mốc lớn nhất.
- Lùi quá dung sai 10 phút so với `MaxSeen` → `CLOCK_ANOMALY`; giờ đúng trở lại thì tự hết, không cần HAK. `MaxSeen` chỉ tăng tối đa 14 ngày mỗi lần kiểm tra để một lần đồng hồ nhảy sai về tương lai không khóa vĩnh viễn.
- Thiếu file (nâng cấp từ bản cũ) hoặc file hỏng/sai định dạng → khởi tạo từ giờ hiện tại; audit `CLOCK_INITIALIZED` / `CLOCK_STATE_REPAIRED` ở `%LOCALAPPDATA%\HAK\BaoCaoNgay\clock-audit.log` (ghi lỗi audit không chặn người dùng).
- **Giới hạn thật:** (1) người có toàn quyền trên tài khoản Windows xóa file mốc rồi lùi giờ thì KHÔNG phát hiện được (chuẩn cũng nêu không chống được người có quyền OS, và đây là hệ quả của lựa chọn "khởi tạo khi thiếu"); (2) nếu đồng hồ nhảy sai về tương lai rồi chỉnh lại, có thể bị khóa tối đa 14 ngày cho mỗi lần kiểm tra lúc giờ đang sai (giới hạn nêu trên); (3) kiểm ở lúc `check` (mở app/mở công ty) và định kỳ 5 phút trong phiên (xem mục kế tiếp); (4) khôi phục snapshot cũ của toàn bộ hồ sơ Windows (kể cả file mốc) không phát hiện được (chuẩn ghi nhận); (5) `ClockGuard.cs` và `ClockGuardTests.cs` mới chỉ biên dịch/chạy qua CI, chưa chạy cục bộ.
- Đây là khoảng trống TC-05 phần đồng hồ; phần "migration clock" (không reset mốc khi chuyển hồ sơ) được đáp ứng nhờ mốc nằm ngoài thư mục hồ sơ.

## Kiểm tra giấy phép/đồng hồ định kỳ trong phiên (§06, §07.1, TC-47) — đã làm
File: `main.js` (`startSessionWatch`, `checkSessionLicense`, `lockSession`, `tryUnlockSession`), `authz.js` (`restrict`), `tests/test-authz.js`, `tests/test-template-refresh.js`.
- Mỗi 5 phút (bộ hẹn giờ `unref`, không giữ tiến trình) main chạy lại `check` của trợ giúp (giấy phép + mốc đồng hồ chung). Hết hạn/không hợp lệ (mã 1 kèm thông báo) hoặc đồng hồ lùi (mã 32) → **khóa phiên**: `authz.restrict` chỉ còn `license.update` (vẫn cần step-up/xác thực bản cài) và `company.switch`; khóa ghi dữ liệu được cài ngay vào trang đang mở (cùng `readonly-guard`, thông báo riêng); ghi audit `SESSION_LOCKED` (+ mã); hộp thoại báo (mặc định "Ở lại (chỉ xem)", không tự đóng/gia hạn); tải lại trang vẫn nhận khóa (preload thấy phiên không còn `active`).
- Lỗi tạm thời (trợ giúp không chạy được, hết thời gian chờ, mã 1 không kèm thông báo) KHÔNG khóa; kiểm lại ở lần sau.
- Gia hạn thành công (menu/IPC `open-config` hoặc nút "Gia hạn giấy phép" trong hộp thoại) → kiểm lại hợp lệ → mở lại phiên cùng danh tính, audit `SESSION_UNLOCKED`, tải lại trang để bỏ khóa. Đồng hồ lùi tự mở khi giờ đúng trở lại, không cần gia hạn.
- Đối chứng: bỏ `authz.restrict` thì test lỗi.
- **Giới hạn thật:** (1) độ trễ phát hiện tới 5 phút; (2) chưa "hoàn tất/rollback giao dịch đang chạy" cho các tác vụ nền (sao lưu đang ghi dở...): journal hiện chỉ bao gồm tạo/gỡ/đăng ký lại hồ sơ; (3) khóa ghi dựa vào `readonly-guard` ở trang (giới hạn của nó nêu ở mục khóa chỉ xem) và quyền IPC; (4) chưa có kiểm thử trong Electron thật (chỉ Electron giả); (5) kiểm tra này dùng lại cùng `ClockGuard`, nên các giới hạn của mốc đồng hồ vẫn áp dụng.

## Journal gia hạn giấy phép (§07, §11; TC-07, TC-14, LC-46) — đã làm
File: `desktop-app/renewal.js` (mới), `journal.js` (thêm loại `RENEW_LICENSE`, `filesDir/clearFiles`), `workspaces.js` (khôi phục ở PREFLIGHT), `main.js` (`importCompanyFile`), `tests/test-renewal.js` (mới, đã vào CI), mock của `test-template-refresh.js` (tạo/thay file chờ như trợ giúp thật).
- Trước đây: `applyProfile(next)` ghi cấu hình mới trước khi `commit-change` thay giấy phép; crash giữa chừng để cấu hình mới đi với giấy phép cũ, file `license.haklic.pending-*` mồ côi, không có audit.
- Pha: PREPARED (ghi hash giấy phép cũ / giấy phép chờ / cấu hình cũ) → STAGED (chụp cấu hình cũ) → VERIFIED (cùng MST/sản phẩm đã kiểm, `assertCompatible`) → COMMITTING (ghi cấu hình mới + thay giấy phép) → COMMITTED (giấy phép mới có hiệu lực) → CLEANED (dọn bản chụp, audit `COMPANY_UPDATED_BY_LICENSE` kèm mã giao dịch).
- **Giấy phép thật quyết định tiến/lùi** (không dựa vào tên pha): hash = giấy phép mới → tiến (giữ giấy phép và cấu hình mới); hash = giấy phép cũ → lùi (hoàn nguyên cấu hình từ bản chụp, xóa file chờ chỉ khi hash khớp, FAILED); không khớp cái nào (bị sửa/mất) → `RECOVERY_REQUIRED`, không đụng gì, app dừng (fail closed) và lần mở sau vẫn báo. Đường dẫn lấy từ registry (không từ journal); mã phiên phải đúng 32 hex; hồ sơ/databaseId lạ → từ chối.
- Lỗi trong phiên (`commit-change` lỗi) cũng đi qua cùng cơ chế (`abort` = `settle`): giữ giấy phép cũ, hoàn nguyên cấu hình.
- Journal chỉ chứa hash và định danh, không chứa nội dung giấy phép/cấu hình.
- Bằng chứng: `test-renewal.js` PASS cục bộ (crash ở từng pha + hook, giấy phép bị sửa/mất, file chờ lạ, mất bản chụp, journal giả với session/đường dẫn xấu, hồ sơ lạ, replay) và có đối chứng (bỏ hoàn nguyên cấu hình hoặc bỏ so hash thì test lỗi); `test-template-refresh.js` kiểm tra luồng thật qua `open-config` (commit lỗi → FAILED, thành công → CLEANED, không file chờ mồ côi, bản chụp được dọn, có audit).
- **Giới hạn thật:** (1) siêu dữ liệu hồ sơ trong registry (tên/MST) được cập nhật bằng `remember` sau khi giấy phép đã commit; nếu crash đúng khoảng đó thì được tự sửa ở lần mở sau (luồng kiểm tra giấy phép gọi `remember`), không có pha riêng cho bước này; (2) chưa có DB nghiệp vụ nên "đồng bộ metadata DB theo journal" chưa áp dụng (chỉ có `hak-binding.json` ghi lúc tạo, không đổi khi gia hạn vì MST cố định); (3) `commit-change` của trợ giúp C# vẫn là một thao tác (đổi tên/thay file) nên tính nguyên tử dựa vào hệ điều hành; (4) chưa kiểm trong Electron thật, chỉ Electron giả; (5) journal cho di chuyển dữ liệu và restore vẫn chưa có (hai chức năng đó chưa tồn tại trong app).

## Đường dẫn: ổ dữ liệu mất kết nối, thư mục sao lưu chồng lấn (§05, TC-18/20/21) — đã làm
- **TC-18:** `main.js` không còn `mkdirSync` thư mục dữ liệu của hồ sơ đã đăng ký. Thư mục mất → báo `DATA_DIR_MISSING` và thoát, không tạo dữ liệu trắng; riêng chế độ thêm công ty mới (`--hak-new-workspace`) vẫn chạy nhưng không dùng/không tạo thư mục mất. Test `test-template-refresh.js` (có đối chứng: quay lại `mkdirSync` thì lỗi).
- **TC-20/21:** `registry.checkBackupFolder(id, dir, {persist})`: thư mục sao lưu không trùng/chứa thư mục dữ liệu của chính hồ sơ (trừ `<dataDir>/backups` mặc định), không nằm trong/chứa dữ liệu, sao lưu hoặc giấy phép của hồ sơ khác hay tombstone, không phải thư mục hệ thống, không đi qua symlink/junction; cho phép đường UNC (sao lưu ra NAS). Thư mục được chọn ghi vào hồ sơ (`backupDir`) để hồ sơ khác không chọn trùng. `backup-folder.js` kiểm khi chọn (từ chối thì không ghi nhớ) và **kiểm lại ngay trước mỗi lần ghi/đọc** (giảm TOCTOU); lỗi kèm mã chuẩn và audit `OPERATION_FAILED`. Test: `test-registry.js`, `test-backup-binding.js`.
- **Giới hạn:** bản đã lưu từ phiên bản cũ có thể nay bị từ chối nếu chồng lấn (người dùng chọn lại thư mục); nhánh UNC chỉ kiểm trên Windows (chưa chạy); thư mục xuất kiểm lâm (`forestry-export`) chưa áp dụng kiểm tra này.

## Cảnh báo hết hạn và bộ tài liệu bắt buộc — đã làm
- **Cảnh báo trước hạn (§07.1):** `expiry-warning.js`, lệnh `expiry` của helper C# (chỉ in ngày hết hạn), `main.js` (`warnIfExpiring`), `test-expiry-warning.js`. Ngưỡng 30/15/7/3/1 ngày; chỉ báo khi vào ngưỡng mới của đúng giấy phép đó, tối đa một lần/ngày (giờ Việt Nam)/hồ sơ; trạng thái ở `<dataDir>\expiry-warned.json`; không chặn mở ứng dụng. Giới hạn: nếu người dùng không mở app đúng ngày của một ngưỡng thì báo ngưỡng hiện tại ở lần mở sau; chưa kiểm trong Electron thật.
- **Tài liệu:** HAK_ACCEPTANCE_MATRIX.md (đủ TC-01..72, LC-01..48, APP-01, Gate; trạng thái trung thực theo mức bằng chứng), HAK_CONFORMANCE_REPORT.md, DATABASE_MIGRATION.md, USER_GUIDE.md, CHANGELOG.md. Ma trận sinh từ một bộ dữ liệu duy nhất để số liệu không lệch.
- **Bài học CI:** commit `bb1ea35` đỏ ở `desktop-windows-tests` do kỳ vọng sai của test tôi viết (đường UNC tới máy chủ không tồn tại) — chỉ lộ trên Windows; đã sửa.

## Củng cố bằng chứng bảo mật và thư mục xuất (kết quả CI `c6d8291`)
- **Thư mục xuất kiểm lâm:** `forestry-export.js` nhận `validateFolder` (cùng kiểm tra chồng lấn với thư mục sao lưu; không ghi vào hồ sơ); kiểm khi chọn và trước mỗi lần ghi. Test: `test-forestry-export-folder.js`.
- **TC-70 bản không-QA (CI Windows, đã chạy xanh):** helper dựng không dùng chính sách QA — mọi lệnh QA (`enable-account-qa`, `login-qa`, `prepare-reset-qa`, `accept-reset-qa`, `check-other-machine-qa`, `prepare-install-qa`, `accept-install-qa`) thoát mã 2 (không tồn tại) và `HAK_QA_INSTALL_AUTH=allow` không bỏ qua xác thực Windows. Giới hạn: chưa quét toàn bộ artifact production; hộp thoại xác thực thật không thể hiện trên runner nên chỉ chứng minh không có đường bỏ qua, chưa chứng minh hộp thoại hoạt động.
- **Test cấu hình bảo mật tĩnh:** `test-security-config.js` (CSP cả hai bản HTML, cửa sổ cô lập, phạm vi gói sao lưu) và hai lần gia hạn đồng thời trong `test-template-refresh.js`, cả hai có đối chứng.
- **Ma trận:** TC-20, TC-46, TC-60, TC-61 chuyển PASS với bằng chứng ở trên; TC-70 vẫn PARTIAL.

### Chưa làm (còn P0/P1)
- Journal cho gia hạn/move/restore (xem mục Journal); `remove`/`reattach` chưa có UI; chưa có `profile.json` per-profile.
- Binding `hak-binding.json` mới chỉ ghi cho hồ sơ tạo mới; hồ sơ legacy ở `bindingState: unverified`, chưa có recovery xác minh binding.
- Khóa OS theo dữ liệu hồ sơ, Install Admin, vai trò, clock, audit bản cài, recovery có purpose (BLOCKED).
- Chưa chạy: app/ tests, C# build, Windows CI, installer, E2E ≥3 công ty.

## Gỡ cài đặt giữ dữ liệu và sửa audit (kết quả CI `7f099ae`)
- `desktop-upgrade-tests` xanh với bước mới: bộ cài thật gỡ chương trình nhưng giữ nguyên dữ liệu người dùng, `company-config.json` và giấy phép (TC-30 vẫn PARTIAL vì chưa có cài lại sau gỡ).
- `build-test` xanh sau khi nâng `cross-spawn` 7.1.2 (chỉ lockfile) để qua `npm audit` do advisory mới, không do PR này gây ra.
- Ma trận: TC PASS 18 / PARTIAL 39 / BLOCKED 3 / NOT_RUN 7 / N/A 5. TC-45 PARTIAL (chỉ có test tĩnh, chưa có E2E).

## Issuer MoiApp, recovery có purpose, cài lại (kết quả CI `3d76086`)
- `desktop-app/licensing/HAK-CapPhep-MoiApp.html` là issuer chính thức (người dùng chọn), đã vào repo; test Chromium `app/tests/test-license-admin-moiapp.mjs` chạy trong `build-test`. Chưa thay `HAK-CapPhep.html`, workflow phát hành và README (chờ quyền release).
- Issuer chỉ ký cho `baocaongay` và `xuathang` (hằng `approvedProducts`); danh mục đầy đủ cần người dùng xác nhận.
- Recovery có purpose `COMPANY_ADMIN_RESET`: request có `purpose`, `id`, `createdAt`, `scope`; hạn 15 phút; một lần; issuer bắt nhập lại mật khẩu khóa và ghi sổ phát hành. Yêu cầu kích hoạt giữ định dạng cũ. `INSTALL_ADMIN_RESET` chưa làm.
- Cài lại sau khi gỡ: cần phê duyệt mới (cổng cài đặt), dữ liệu và giấy phép cũ được giữ (CI xanh, bộ cài thật).
- Ma trận: TC PASS 18 / PARTIAL 42 / NOT_RUN 7 / N/A 5; LC PASS 6 / PARTIAL 28 / NOT_RUN 9 / N/A 5.

## INSTALL_ADMIN_RESET và bộ cài 2.6.1 (kết quả CI `6f7a464`)
- `INSTALL_ADMIN_RESET`: quản trị cài đặt (xác thực Windows) đặt lại mật khẩu tài khoản quản trị, cần phê duyệt HAK; không dùng chéo với `COMPANY_ADMIN_RESET`; nhật ký riêng `AUTH_RESET_BY_INSTALL_ADMIN`. Hiểu theo mô tả của người dùng; hộp thoại thật chưa thử tay.
- Bộ cài dựng từ `6f7a464`, run `46594706742`, SHA-256 `b1c6e99d6fc6206d99c28fef8e79a1de1b985b2213ed4d625cedaa3c5c99d29f`; chưa ký, chưa phát hành.
- Ma trận: TC PASS 18 / PARTIAL 43 / NOT_RUN 7 / N/A 4; LC PASS 7 / PARTIAL 29 / NOT_RUN 9 / N/A 3.

## ĐIỂM TẠM DỪNG (theo yêu cầu của người dùng) — mã liền mạch, không có việc dở trong cây làm việc
- **Commit cuối:** `ad20aa8`. Mã sản phẩm và test đã commit/đẩy; không còn thay đổi chưa commit.
- **Bộ cài đã dựng (dùng được để cài thử):** từ `6f7a464`, run `46594706742`, SHA-256 `b1c6e99d6fc6206d99c28fef8e79a1de1b985b2213ed4d625cedaa3c5c99d29f`. Từ đó đến `ad20aa8`, mã sản phẩm chỉ đổi ở `InstallAuth.cs`/`Program.cs` (tách `CheckLogon`, thêm lệnh QA `install-auth-credential-qa`) — hành vi thật không đổi; bộ cài này vẫn khớp về chức năng nhưng KHÔNG chứa phần tách đó nếu dựng lại.
- **Việc dở duy nhất:** hai test Windows mới (`test-dialogs-ui.ps1`, `test-install-auth-credentials.ps1`) vừa đẩy ở `ad20aa8`, **chưa có kết quả** tại lúc dừng (`desktop-upgrade-tests` và `build-test` đang chạy). `desktop-windows-tests` và `desktop-security-tests` đã xanh (C# mới biên dịch được).
- **Khi bắt đầu lại:** (1) xem CI `ad20aa8`; nếu `desktop-upgrade-tests` đỏ ở hai bước mới, đọc log (có in cây điều khiển giao diện) và chỉnh tên điều khiển/quyền chạy dưới tài khoản khác; (2) khi 4 job xanh thì dựng lại bộ cài (`Release installer`, `publish=false`) từ commit đó, cập nhật `HUONG_DAN_CAI_THU.md` (run, SHA-256) và ma trận; (3) nhận kết quả thử tay từ người dùng (`E2E_3_CONG_TY.md` mục 10).
- **Chưa làm, cần người dùng:** thử tay trên Windows thật, xác nhận danh mục app của issuer, quyền merge/phát hành/ký số. Không merge, không phát hành.

## Cập nhật tiếp tục (HEAD mã `dcf8cc8`, version 2.7.0)
- **Test Windows thật đã đạt trên CI (`bed7957`):** `test-dialogs-ui.ps1` (UI Automation: bố cục đăng nhập, sai/đúng mật khẩu, hai liên kết khôi phục đúng mục đích, từ chối khi xác thực Windows không qua) và `test-install-auth-credentials.ps1` (tài khoản Windows cục bộ thật: 4 dạng tên được chấp nhận; sai/trống/không tồn tại/tài khoản khác bị từ chối). Việc dở ở mục "ĐIỂM TẠM DỪNG" phía trên đã xong.
- **Ma trận 150 tiêu chí:** thêm 30 tiêu chí BC (nghiệp vụ). TC PASS 18/PARTIAL 43/NOT_RUN 7/N/A 4; LC PASS 7/PARTIAL 29/NOT_RUN 9/N/A 3; BC PARTIAL 24/NOT_RUN 5/BLOCKED 1.
- **Nghiệp vụ không đổi:** so với `main`, không tệp nào trong `app/src/**` thay đổi (xem `BUSINESS_REGRESSION_REPORT.md`).
- **Tài liệu bàn giao mới:** `HAK_BAOCAONGAY_IMPLEMENTATION_STANDARD_V1.0.md`, `HAK_BAOCAONGAY_ACCEPTANCE_CHECKLIST.md`, `LICENSE_PROTOCOL_COMPATIBILITY.md`, `SECURITY_REVIEW.md`, `BUSINESS_REGRESSION_REPORT.md`, `WINDOWS_ACCEPTANCE_REPORT.md`, `BUILD_INFO.json`.
- **BLOCKED thật:** nâng cấp từ production 2.6.1 (`installer-v2.6.1-27.1`) và đối chiếu số liệu trước/sau (BC-30) cần giấy phép ký bằng khóa HAK thật, không có trong CI.
- **Chưa dựng bản 2.7.0:** bộ cài đã dựng (run `46594706742`) là version 2.6.1; sẽ dựng lại từ commit cuối khi CI xanh.
- **Chưa làm / cần chủ dự án:** thử tay Windows, danh mục app issuer, giao thức khôi phục chưa có đặc tả HAKR1 chính thức, quyền merge/tag/ký/publish.

## Quyết định về giao thức khôi phục mật khẩu (HAKR1 — bản nháp chờ phê duyệt)
- **Quyết định của chủ dự án:** `purpose/id/createdAt/scope` hiện chạy chỉ là thiết kế đề xuất của đợt này, **không phải HAKR1 chính thức**. Giao agent khảo sát, viết đặc tả, dựng prototype, trình phê duyệt; chưa tích hợp production; không đổi khóa, Product ID, giao thức V4.
- **Đã làm:** `HAK_RECOVERY_PROTOCOL_DRAFT_V1.0.md` (khảo sát 9 hạn chế của thiết kế tạm, mã hóa chuẩn tắc, yêu cầu `HAKR1 (yêu cầu)`, phản hồi `HAKR1` do issuer ký với miền riêng `hak-recovery-v1`, hai phạm vi `company_admin`/`install_admin`, ràng buộc thiết bị/bản cài/MST/databaseId/tài khoản/SID, hạn 15 phút do issuer ký, một lần, journal chịu crash, tương thích, 8 câu hỏi cần phê duyệt) và prototype `docs/recovery-protocol-draft/hakr1-prototype.mjs` + `desktop-app/tests/test-recovery-protocol-draft.mjs` (khóa thử sinh tại chỗ; chạy trong CI; kiểm tra đột biến đỏ khi bỏ 5 kiểm soát chính).
- **Hệ quả cho ma trận:** TC-52, LC-21, LC-43, LC-44 hạ từ PASS xuống PARTIAL; mọi tiêu chí recovery ghi "chờ phê duyệt HAKR1". TC: PASS 17/PARTIAL 44/NOT_RUN 7/N/A 4; LC: PASS 4/PARTIAL 32/NOT_RUN 9/N/A 3.
- **Chưa làm (cần phê duyệt trước):** tích hợp C#, sinh `installId`, journal `RESET_PASSWORD` thật, màn issuer HAKR1, test Windows. Thiết kế tạm vẫn là đường đang chạy cho tới khi được thay.

## Bộ cài 2.7.0 đã dựng (CI `5bdc3ab` xanh cả 4 job)
- `Báo cáo ngày Setup 2.7.0.exe`, SHA-256 `9688024da07216ac3d572861e2fa216f31451fb77e2b0091d352e25ac0851a5a`, run `46636375303` (`publish=false`: không release/tag). Chưa ký, Defender không phát hiện, cờ Electron đạt, có chứng thực nguồn gốc.
- Bản 2.6.1 dựng trước đó không còn dùng (không có version 2.7.0, tách `CheckLogon`).
- `HUONG_DAN_CAI_THU.md`, `BUILD_INFO.json`, `WINDOWS_ACCEPTANCE_REPORT.md` đã cập nhật theo bản này.

## HAKR1 tích hợp (CI `c5d0365` xanh cả 4 job)
- Chủ dự án chọn **theo đề xuất** cho Q1–Q8 (xác nhận trong phiên, chưa có chữ ký); danh mục app giữ 2 app; chưa giao quyền merge/ký/phát hành.
- Đã tích hợp HAKR1 thay hẳn thiết kế tạm `purpose` trong HAK4 (`Hakr1.cs`, `RecoveryDialog.cs`, `AccountStore`, issuer MoiApp). HAK4/HAKA4/.haksetup trở về nguyên bản.
- Windows CI đạt: `test-password-recovery.mjs` (mất điện 4 điểm, vector chéo Node↔C#), `test-dialogs-ui.ps1` (HAKR1 (yêu cầu), hai mục đích), `test-install-auth-credentials.ps1`.
- Chưa làm: giới hạn 5 lần xác minh sai (Q7); `install_admin` nghĩa gắn lại SID; thử tay; ký duyệt chính thức.
- **Bộ cài 2.7.0 đã dựng trước đó (`5bdc3ab`) CHƯA có HAKR1** — cần dựng lại từ commit này.

## Bộ cài 2.7.0 có HAKR1 đã dựng (CI `95b184d` xanh cả 4 job)
- `Báo cáo ngày Setup 2.7.0.exe`, SHA-256 `d88e29ae083fb3b342c319687073da0b258b888ce86a434230f96d7073c59499`, run `46653877617` (`publish=false`: không release/tag). Chưa ký; Defender không phát hiện; cờ Electron đạt; có chứng thực nguồn gốc.
- Thay thế bản `5bdc3ab` (`9688024d…`, chưa có HAKR1). `HUONG_DAN_CAI_THU.md`, `BUILD_INFO.json`, `WINDOWS_ACCEPTANCE_REPORT.md` đã cập nhật.

## Đối chiếu với bộ chuẩn Recovery của chủ dự án (HAK Recovery Master V1.0, Checklist RC-01–60, Manifest, Upgrade Prompt)
- Bộ chuẩn Recovery đến SAU khi HAKR1 đã được cài đặt trên nhánh. Chúng coi HAKR1/HAKRA1 và `purpose/id/createdAt/scope` là **đề xuất chờ phê duyệt riêng**; Windows Install Admin **không reset bằng HAKR1** (RC-47 N/A).
- Đã làm (chỉ tài liệu, không đổi mã/wire để tránh đổi nhiều lần): bảng **RC-01–60** trong `HAK_ACCEPTANCE_MATRIX.md` (PARTIAL 39, NOT_RUN 18, BLOCKED 2, FAIL 1); mục 15 của `HAK_RECOVERY_PROTOCOL_DRAFT_V1.0.md` liệt kê chỗ lệch; `HAK_RECOVERY_PRODUCT_MANIFEST.json`; cập nhật `HAK_IMPLEMENTATION_MANIFEST.json` (quyền, blocker, quyết định).
- **Cần chủ dự án quyết định:** `install_admin` (đề xuất gỡ khỏi Báo cáo ngày); có căn chỉnh tên/miền/TTL/định danh theo Recovery Master (D01–D08) hay giữ như hiện tại. Bộ cài 2.7.0 `d88e29ae…` giữ nguyên cho tới khi quyết định, vì đổi wire sẽ làm các bản đã phát hành thử không còn khớp.

## Gỡ install_admin (theo Recovery Master §05/D13)
- Mã sản phẩm, issuer MoiApp và test đã bỏ `install_admin`/`sidHash`; Install Admin dùng Windows Authentication → không reset bằng HAKR1 (TC-50/LC-19/LC-44/RC-47 = N/A, phải xác nhận bằng CI trên SHA mới). Bộ cài `d88e29ae…` còn chứa install_admin, sẽ dựng lại sau khi CI xanh.
- Chưa kiểm C# cục bộ (không có dotnet); chờ CI.

## Hồ sơ trình phê duyệt Recovery (chưa đổi wire sản phẩm)
- Đã thêm: `HAK_RECOVERY_THREAT_MODEL.md`, `HAK_RECOVERY_PROTOCOL_DRAFT_V1.1.md`, `HAK_RECOVERY_COMPATIBILITY_MATRIX.md`.
- CI `a2d75a8`: 4 job xanh. Còn thiếu: test RC-01–60 trên prototype V1.1 (chờ duyệt wire), test race (T10), giới hạn thử (Q7), bước xác minh người xin ở issuer (RC-52).

## Tiếp nhận bàn giao issue #36 (2026-12-01)
- Đã làm: HAKR1 chặn khỏi production (helper `policy.qa`, issuer mặc định từ chối); production dùng lại khôi phục 2.6.1; test RC1 ↔ verifier C# (khóa giả lập) trong job `desktop-upgrade-tests`; đối chiếu 35 PR (`docs/evidence/PR_RECONCILIATION.json`); inventory 271 tệp (`docs/evidence/SOURCE_INVENTORY.json`); ma trận dùng tên chính thức, Install Admin/RC-47/RC-17/18 N/A có bằng chứng, recovery phụ thuộc giao thức BLOCKED; gate G0–G5 và danh sách thiếu trong `HAK_CONFORMANCE_REPORT.md`.
- Mã sản phẩm `05d41f4`: CI 4 job xanh; bộ cài thử run `46683579944` SHA-256 `d73327fa…`; chưa ký, chưa phát hành.
- Chưa SẴN SÀNG KIỂM: G2 (E2E Electron A→B→C→A tự động, task drain, thử tay), G3 (production 2.6.1 → candidate BLOCKED, repair, NSIS -WX), G4 (P1 còn mở), G5 (chưa người kiểm độc lập/phê duyệt).

## Đợt 2 sau bàn giao #36 (mã `1665f07`, CI 4 job xanh)
- E2E 3 công ty trên Electron thật (`app/tests/e2e-three-companies.mjs`, job `desktop-upgrade-tests`): A→B→C→A với userData/sessionData/giấy phép/Local Storage/IndexedDB riêng; sao lưu có manifest của A bị chặn khi khôi phục vào B, khôi phục đúng A được chấp nhận.
- Sổ tác vụ + drain có thời hạn + hỏi form chưa lưu khi đổi công ty (`task-registry.js`, `main.js`, `preload.js`; test-task-registry, test-preload-guard, test-template-refresh kèm kiểm đột biến).
- NSIS `warningsAsErrors` tường minh; test-security-config kiểm.
- Bộ cài thử 2.7.0: run `46695327505`, SHA-256 `827c228f548d2f96cf880657bc6639fb3cb985a0765dc91f73bf80bb82dc785c` (chưa ký, `publish=false`).
- Còn BLOCKED/NOT_RUN: nâng cấp từ production 2.6.1 (BC-30, RC-59), thử tay CredUI/E2E, repair riêng, tác vụ nền ngoài IPC, nút Lưu tự động, giao thức khôi phục chưa duyệt, G5.

## Đợt 3 sau chỉ đạo `11_ACCEPTANCE_EXECUTION` (mã `4f91cfe`, CI 4 job xanh)
- Task drain đủ trạng thái: phiên DRAINING chặn thao tác mới, một yêu cầu đổi công ty tại một thời điểm, gate khi thoát, hỏi form chưa lưu cho cả hộp thoại của ứng dụng; E2E D02/D06 trên Electron thật; bảng D01–D12 trong `HAK_CONFORMANCE_REPORT.md`.
- Nguồn production 2.6.1 được xác minh trong CI (hash khớp SHA256SUMS, không có lệnh QA); quy trình O01/W03 (mục 9 `HUONG_DAN_CAI_THU.md`) và công cụ `compare-backups.mjs`; bảng W01–W12 (`E2E_3_CONG_TY.md` §11).
- Recovery: inventory M0 (path/line), cutover M1–M4 trong `HAK_RECOVERY_PROTOCOL_DRAFT_V1.1.md`; HAKR1 vẫn chặn khỏi production.
- Sổ blocker B01–B08 (loại, người chịu trách nhiệm, bằng chứng, hành động, điều kiện đóng) trong `HAK_CONFORMANCE_REPORT.md`.
- Bộ cài thử 2.7.0: run `46710122786`, SHA-256 `31d754644f16e5c560a68d799492f43e34cfe1c9b8c0a2d6aaa04043f0af9551` (chưa ký, `publish=false`).

## Đợt 4 (mã `5ae4c82`, CI 4 job xanh): Data Ownership
- `workspaces.verifyBinding` + kiểm ở `main.js` trước khi mở kho: `hak-binding.json` phải khớp registry (sản phẩm, databaseId, MST), sai/hỏng ⇒ không mở (kiểm đột biến). Ma trận/manifest: `HAK_DATA_OWNERSHIP_MATRIX.md`, `HAK_DATA_OWNERSHIP_MANIFEST.json` (OWN-09 hồ sơ legacy `unverified` ghi DEFERRED chờ duyệt).
- Bộ cài thử 2.7.0: run `46712435086`, SHA-256 `efbc926224661980d4deab14e19c04fef059f07d8e5bd1c396094bd367ed4ed6` (chưa ký, `publish=false`).

## Đợt 5 (mã `ead82ff`, CI 4 job xanh): Recovery V1.0 và CredUI
- Recovery V1.0 (HAKR1 yêu cầu / HAKRA1 phản hồi / RESET_ADMIN_PASSWORD; 24h/15p/5p/60s; journal 6 pha; audit RECOVERY_*; issuer có tab xác minh người yêu cầu + sổ bền): chỉ QA, production dùng khôi phục 2.6.1. Đặc tả: `HAK_RECOVERY_PROTOCOL_SPEC_V1.0.md`; vector: `HAK_RECOVERY_TEST_VECTORS.json`.
- CredUI thật điều khiển bằng UI Automation (`test-credui.ps1`), tar 8.0.4 (npm audit), drain D10.
- Bộ cài thử 2.7.0: run `46782622272`, SHA-256 `02b62606130aea6d68e3b99718ede3972738b299617f3f7b194fa0cb4747a451` (chưa ký, `publish=false`).

## Đợt 6 (mã `9cdd843`, CI 4 job xanh)
- Recovery: khóa yêu cầu sau 5 lần xác minh sai (Q7, QA); ma trận RC cập nhật theo bằng chứng (RC: 41 PARTIAL, 15 NOT_RUN, 1 BLOCKED, 3 N/A); threat model T13.
- Bộ cài thử 2.7.0: run `46793536599`, SHA-256 `659889b24a45462be96c38ec2738fcc6e60d4c5821fc945a56ec30d76643ed9a` (chưa ký, `publish=false`).

## Đợt 7 (mã `bb6fc52`, CI 5 job xanh): nâng cấp từ nguồn production 2.6.1
- Job mới `desktop-production-equivalent-upgrade`: dựng nguồn 2.6.1 (`3f14ccf`) QA cùng khóa thử với candidate, cài có giấy phép, tạo dữ liệu qua giao diện, cài đè candidate; số liệu, khoản vay và toàn bộ sao lưu GIỐNG NHAU. BC-30 BLOCKED → PARTIAL (QA tương đương); luồng bộ cài production ký khóa thật vẫn cần O01.

## Quyết định của chủ sở hữu (ghi theo phiên làm việc 2026-12-02, chưa phải văn bản ký duyệt)
- **O05 Phiên bản:** theo đề xuất — giữ 2.7.0 trên nhánh thử, không phát hành; số phiên bản phát hành do chủ sở hữu quyết định riêng khi phát hành.
- **O04 Recovery:** chủ sở hữu xác nhận hiệu lực phản hồi **15 phút** (khớp thông số hiện hành: yêu cầu 24 giờ, phản hồi 15 phút, quyền đặt lại ≤5 phút). Việc kích hoạt production vẫn cần xác minh chính sách khóa, R0–R6, G0–G5 và quyền phát hành; chưa có phê duyệt kích hoạt production.
- **O01/O02/O06:** chủ sở hữu yêu cầu tìm phương án phù hợp để kiểm được: nâng cấp từ nguồn production 2.6.1 bằng QA tương đương trên máy ảo CI (job `desktop-production-equivalent-upgrade`), hướng dẫn kiểm bằng máy ảo/Windows Sandbox (`HUONG_DAN_CAI_THU.md` mục 10), gói kiểm KCS (`HAK_CONFORMANCE_REPORT.md`). Luồng bộ cài production ký khóa thật và chỉ định KCS vẫn chờ chủ sở hữu.

- Bộ cài thử 2.7.0 mới nhất: run `46797585327`, mã `1014c6e` (CI 5 job xanh), SHA-256 `74f8633977d15e2d99ee298108ff21cc38b41b58353dd4f596f7eaa417ce40eb` (chưa ký, `publish=false`).

## Đợt 8: rà soát toàn app và sửa (mã `61fa2a6`, CI 5 job xanh)
- Rà soát mã mức high: sửa 4 lỗi (khôi phục legacy nhiều quản trị, dirty tracker, thoát hỏi form khi hết cửa sổ, AddPending); 1 giữ theo thiết kế, 1 chưa sửa (rủi ro rất thấp). Bộ cài thử: run `46802140144`, SHA-256 `820dc8c0b27d6694c434476717ffefc60ff15e58c40818dc5d9ae80e53212f6f`.
- Trạng thái chặn (không còn hỏi lại): O01 giấy phép thử production, O02 người kiểm Windows, O04 phê duyệt kích hoạt Recovery production, O06 KCS độc lập — ghi BLOCKED, không chặn các việc độc lập khác.

**Cập nhật 06/12/2026 (đợt cuối):** mã sản phẩm `487c11b` (không đổi); CI 9/9 xanh trên `b48bce3` ([run 47676606608](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/actions/runs/47676606608)). Thêm test BKX-29 trực tiếp (`test-helper-lifecycle.js`), A→B→C→A (`test-isolation-abca.js`), cài đè hai lần bản nguyên vẹn (`windows-installer-upgrade.mjs`). Audit: `docs/evidence/audit-tc30-tc71.md`, `audit-lc.md`, `audit-qa-vs-production.md`, `audit-install-isolation-export.md`, `audit-bkx29.md`; KCS độc lập (agent, chưa có chữ ký người): `docs/evidence/kcs-final-review.md`. Ma trận: PASS 67, PARTIAL 118, NOT_RUN 12, N/A 13.

**Cập nhật 07/12/2026:** thêm cổng xuất báo cáo bắt buộc (`export-gate.ps1`, `test-export-gate.ps1`; FAIL/NOT_RUN làm lượt nâng cấp chưa đạt), hồ sơ bàn giao License Center (`docs/HANDOFF_LICENSE_CENTER_LC.md`), phương án Rollback và chuẩn bị nâng cấp production (`docs/PHUONG_AN_ROLLBACK_VA_NANG_CAP_2.7.1.md`). CI 9/9 xanh trên `93047a3` ([run 47718490299](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/actions/runs/47718490299), lượt 2). Lượt 1 đỏ hai job: `desktop-production-mode-install` (cổng xuất ca2; nghi vượt nửa đêm UTC, nhật ký không in được phần khác biệt nên chưa chứng minh) và `desktop-upgrade-tests` (hết 30 giây chờ tab "Thông tin công ty", `windows-installer-upgrade.mjs:360`) — chạy lại thì xanh; ghi nhận là rủi ro chập chờn còn mở. KCS độc lập lần 2: `docs/evidence/kcs-final-review-2.md` (chưa có chữ ký người).

## Cập nhật 08/12/2026 (đợt P0 cuối)
- Ứng viên EXE cuối không đổi: `df7af46a58a644d0df9ef9848e04bae395e7ce5ac4d8076bdec2c4369c7067c9`, nguồn `244a17a9f9c6c238f79bb3315f2609ea71bc1f90`, run 48058652297; các commit sau chỉ đổi test/workflow/tài liệu (kiểm bằng `git diff`).
- Gói QA Windows Desktop: workflow run 48017164621 (artifact `HAK_BAOCAONGAY_WINDOWS_QA`); tự kiểm 12 ca dương/âm đạt.
- Kênh riêng cho giấy phép thật + hủy run Issue công khai 48012154950 (không có phản hồi nào được đăng).
- Phân tích TC-66/RC-59/BC-30 và ma trận kịch bản nâng cấp/rollback: `docs/evidence/nghiem-thu-nang-cap-rollback-kich-ban.md`.
- Còn thiếu để nghiệm thu: chạy trên EXE cuối với giấy phép production thật; SmartScreen trên Windows Desktop; chữ ký KCS; ký số.
