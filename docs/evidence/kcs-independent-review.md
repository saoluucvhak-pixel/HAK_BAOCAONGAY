# Rà soát độc lập 72 tiêu chí PASS (nhóm E) — HAK_BAOCAONGAY 2.7.1

Người rà soát: agent KCS (không phải tác giả mã, không phải KCS con người). Ngày: 06/12/2026.
Cơ sở: nhánh `claude/acceptance-docs` tại `0f35e35` (mã sản phẩm = SHA `33290a8`; `33290a8..3e06288` chỉ đổi tài liệu). Chỉ đọc, đối chiếu và chạy lại vài kiểm tra cục bộ; không sửa mã.

## 1. Cách làm và kết luận chung

1. Rút 72 dòng `PASS` từ `HAK_ACCEPTANCE_MATRIX.md`. Chạy `node scripts/check-acceptance-counts.mjs`: PASS 72 (TC 29, LC 9, BC 26, RC 8), khớp tổng kết và dossier.
2. Với mỗi dòng: tệp test/script nêu trong ma trận có tồn tại không; có được CI gọi không; kết quả trong log CI #403 (run 47652994246, SHA `33290a8`, 9/9 job xanh, mọi job checkout đúng `33290a8`, đã đối chiếu trong log); assertion có trực tiếp không (đọc mã test).
3. Hiệu lực theo SHA: nhiều dòng ghi bằng chứng ở SHA cũ (`4dc5968`, `5fa58ec`, `cdc5b4d`, `560f688`, `3d76086`…). Mã sản phẩm đổi từ `4dc5968` đến `33290a8` (15 tệp, xem mục 3). Vì CI #403 chạy lại toàn bộ test trên `33290a8`, mọi dòng dựa vào test có trong CI được coi là còn hiệu lực. Ngoại lệ là bằng chứng ngoài CI thường: nâng cấp thật từ 2.7.0 (TC-66, RC-59) chạy trên EXE `560f688`, không phải EXE cuối.
4. Nhãn: **GIỮ** = tệp/job/assertion có thật, trực tiếp, còn hiệu lực với `33290a8`. **GIỮ (QA)** = như GIỮ nhưng chỉ ở bản QA/khóa thử (Recovery production TẮT). **NGHI VẤN** = giữ tạm được, nhưng assertion gián tiếp, phạm vi hẹp hơn tiêu chí, hoặc tự mâu thuẫn trong hồ sơ; cần người có thẩm quyền quyết. **HẠ (đề nghị)** = đề nghị đưa về PARTIAL.

Kết quả: 72 dòng gồm 2 HẠ (đề nghị), 15 NGHI VẤN, 55 GIỮ (trong đó 6 là GIỮ (QA)).

- HẠ (đề nghị): TC-66, RC-59.
- NGHI VẤN: TC-46, TC-69, BC-18, BC-19, TC-49, TC-53, TC-56, LC-18, LC-22, LC-45, RC-02, RC-37, RC-39, RC-45, RC-57.

Chú giải job CI #403: **WIN** = desktop-windows-tests (146093013993); **BT** = build-test (146093014219); **BKX** = desktop-backup-key-export (146093014220); **SEC** = desktop-security-tests (146093014231); **PEU** = desktop-production-equivalent-upgrade (146093014284); **STO** = desktop-storage-windows (146093014303); **UPG** = desktop-upgrade-tests (146093014325); **BKXQ** = desktop-backup-key-roles (146093014327); **PMI** = desktop-production-mode-install (146093014328).

## 2. Bảng từng tiêu chí

### TC (29)

| ID | Kết luận | Lý do | Bằng chứng |
|---|---|---|---|
| TC-01 | GIỮ | Assertion trực tiếp trên Electron thật, A→B→C→A; `checkBusinessScope` so từng dòng/tổng/LocalStorage/IndexedDB khi quay lại. Fixture chỉ 1 dòng mỗi báo cáo (mức đại diện). Chưa thử tay (ma trận đã ghi). | UPG bước 14 "PASS: E2E 3 công ty"; `app/tests/e2e-three-companies.mjs`, `e2e-business-workspaces.mjs` |
| TC-03 | GIỮ | `test-registry.js` kiểm chuẩn hóa MST và `DUPLICATE_MST`. Chạy lại ở `33290a8`. | WIN/SEC "PASS: registry v2 — MST, trùng MST, tombstone…" |
| TC-08 | GIỮ | Ca Repair thật trong `windows-installer-upgrade.mjs` (làm hỏng chương trình, cài lại, so băm cấu hình/dữ liệu/giấy phép, đăng nhập lại). Chạy lại ở `33290a8`. | UPG bước 13, dòng "Repair: ứng dụng mở lại với tài khoản và giấy phép cũ; dữ liệu… khớp" |
| TC-09 | GIỮ | Ma trận quyền + guard IPC có test. Ghi chú: chưa có test sinh danh sách kênh IPC từ preload để chống bỏ sót (đã nêu trong `BAO_CAO_BACKLOG_210_TIEU_CHI.md`). | WIN/SEC "PASS: authz — ma trận §08…"; `test-authz.js`, `test-template-refresh.js` |
| TC-10 | GIỮ | `Version2Tests.cs` có ca admin cuối + đồng thời, dựng và chạy bằng dotnet trên runner Windows. | WIN bước 27; "PASS: account store v2 — … last admin … concurrency" |
| TC-14 | GIỮ | `test-renewal.js` crash từng pha, giấy phép thật quyết định tiến/lùi (mô phỏng trong Node, không phải mất điện vật lý). | WIN/SEC "PASS: journal gia hạn — crash từng pha…" |
| TC-15 | GIỮ | `test-registry.js` (migration v1 lặp) và `test-journal.js` (replay). | WIN/SEC bước test-registry, test-journal |
| TC-20 | GIỮ | `validateDir`/`checkBackupFolder` kiểm khi chọn và kiểm lại trước khi ghi; có đối chứng. `backup-folder.js` đã đổi sau `4dc5968` nhưng test chạy lại xanh. | WIN/SEC `test-registry.js`, `test-backup-binding.js`, `test-forestry-export-folder.js` |
| TC-29 | GIỮ | Hồi quy web chạy đủ. Số "60/60" trong ma trận lỗi thời: log hiện ghi 70/70 `npm test` và `test:ui` xanh. | BT bước 13-14: "70/70 test đạt" |
| TC-31 | GIỮ | `e2e-roles.mjs` (Electron thật) kiểm Entry/View bị từ chối; `test-trusted-surface.js` kiểm mọi kênh IPC guard. Ma trận tự ghi Launcher C# chưa xác thực riêng. | UPG bước 15 "PASS: E2E vai trò…"; WIN/SEC "PASS: bề mặt tin cậy…" |
| TC-39 | GIỮ | Registry LKG/RECOVERY_REQUIRED, tài khoản hỏng không reset âm thầm. | `test-registry.js`, AccountStore tests (WIN) |
| TC-42 | GIỮ | SCHEMA_INCOMPATIBLE, phiên bản tài khoản lạ, backup schema mới hơn. | `test-registry.js`, `test-backup-binding.js`, AccountStore |
| TC-43 | GIỮ | Điểm D06 trong `e2e-three-companies.mjs`: drain hết hạn → hỏi → Hủy, không ép thoát; assert thời gian chờ ≥1500 ms. Chạy lại ở `33290a8` (ma trận chỉ ghi CI cũ `4f91cfe`). | UPG log "D06 tác vụ đang chạy → drain hết hạn → hỏi → Hủy" |
| TC-44 | GIỮ | `test-trusted-surface.js` + CredUI thật qua UI Automation. Ma trận tự ghi chưa có danh tính Install Admin tách riêng. | UPG bước 29 "PASS: CredUI thật…"; WIN/SEC trusted-surface |
| TC-46 | NGHI VẤN | Bằng chứng chính là `test-security-config.js`, kiểm TĨNH bằng regex trên mã nguồn (tên khóa sao lưu không chứa "license/auth…", `backup-folder.js` không nhắc `license.haklic`…). Không phải khôi phục thật gói có auth/license rồi so băm. Câu BKX-24/31/Q08 mới thêm chỉ là quét rò rỉ, không chứng minh "không ghi đè trạng thái bảo mật". Cần ca động hoặc hạ PARTIAL. | `desktop-app/tests/test-security-config.js:29-40`; BKX-24/31 PASS (job BKX), Q08 PASS (BKXQ) |
| TC-48 | GIỮ | Crash từng pha, atomic/LKG, audit bắt buộc. Mô phỏng trong Node (cùng mức TC-58). | `test-journal.js`, `test-registry.js`, `test-authz.js` |
| TC-49 | NGHI VẤN | Đường dương (đặt lại mật khẩu bằng CapPhep) chỉ chạy ở bản QA/khóa thử; production có HAKR1 TẮT (`policy.recovery=false`) nên EXE sẽ phát hành không thực hiện kịch bản này. Hồ sơ đã hạ RC-48/RC-50/LC-24 vì đúng lý do này nên giữ PASS ở đây là không nhất quán. Đường khôi phục cũ 2.6.1 của production không có assertion riêng ở dòng này. | UPG bước 24, 26 ("PASS: APP Electron QA thật → Quên mật khẩu UIA → License Center RC2…"); BKX-25 xác nhận EXE cài không có lệnh QA |
| TC-52 | GIỮ (QA) | Hết hạn/giả mạo/phát lại bị từ chối; đường từ chối cũng đúng ở production (HAKR1 tắt). Assertion trực tiếp. | UPG bước "Verify password recovery by license": `test-password-recovery.mjs` |
| TC-53 | NGHI VẤN | Có thật: mất điện ở 6 pha journal, phục hồi đúng (`test-password-recovery.mjs:178-202`). Nhưng toàn bộ cơ chế chỉ ở QA/khóa thử (xem TC-49). Nội dung cột bằng chứng còn câu cũ "Chưa có test crash riêng" mâu thuẫn với câu Vòng 3. | `desktop-app/tests/test-password-recovery.mjs` (UPG) |
| TC-55 | GIỮ (QA) | `e2e-roles.mjs:170-184`: reset → phiên cũ bị thu hồi ở Main, ghi Local Storage/IndexedDB trả `NotAllowedError` kể cả sau tải lại. Dùng đường reset QA nhưng logic thu hồi phiên là của app. | UPG bước 15 |
| TC-56 | NGHI VẤN | HTML cấp phép chính thức (`HAK-CapPhep-MoiApp.html`) → HAKRA1 → verifier C# thật có thật, nhưng bằng khóa thử và bản QA; production tắt. Cùng lý do TC-49. Ma trận còn câu "chưa nạp file do chính MoiApp tạo vào HAK-License.exe" và câu Vòng 3 nói đã làm: đọc không rõ hơn. | UPG "PASS: RC-57 — HTML cấp phép chính thức → HAKRA1…" |
| TC-58 | GIỮ | `test-journal.js` crash từng pha PREPARED..COMMITTED, rollback/roll-forward (mô phỏng Node). | WIN/SEC "PASS: journal — crash/replay…" |
| TC-60 | GIỮ | Gia hạn đồng thời chỉ chạy một, hủy giữa xác minh không commit, có đối chứng. | `test-template-refresh.js` |
| TC-61 | GIỮ | Kiểm nguồn/khung IPC + phiên thu hồi + DRAINING; phần CSP là kiểm tĩnh nhưng có đối chứng. | `test-authz.js`, `test-template-refresh.js`, `test-security-config.js` |
| TC-64 | GIỮ | `test-install-guard.mjs` (mã 33/34 với helper C# thật), đua 6 Setup × 8 vòng, `e2e-roles.mjs` mã 34 trên Electron. Mã `Program.cs` hàng rào Setup (mutex, đổi tên nguyên tử) đổi SAU bằng chứng gốc `5fa58ec`, nhưng các test này chạy lại xanh ở `33290a8`. `test-setup-fence.js` được ma trận nêu nhưng KHÔNG có bước CI nào gọi. | UPG bước 20-21: "PASS: cổng cài đặt…", "PASS: STORAGE Windows fence race — 8 vòng x 6 Setup…"; UPG bước 15 |
| TC-66 | HẠ (đề nghị) | Nâng cấp thật 2.7.0→2.7.1 chạy trên EXE `560f688` (run 47569361624). Từ đó đến `33290a8` có 15 tệp sản phẩm đổi, gồm `backup-folder.js` (chính sách V1), `registry.js`, `workspaces.js`, `main.js`, `Program.cs`, `forestry-export.js`. EXE ứng viên cuối (`56788d2e…`, run 47654754897) chưa được nâng cấp thử; dossier mục đầu và `docs/BAO_CAO_BC01_BC30.md` mục BC-30 tự nhận "phải làm lại trên EXE mới". Chính ma trận (TC-69) quy định SHA khác thì không PASS. Cột bằng chứng không nói rõ điều này. Phần bằng chứng cũ vẫn đáng tin cho `560f688`. | Run 47569361624 (ngoài CI #403); `docs/evidence/nang-cap-production-47593677053`; `git diff 560f688 33290a8` |
| TC-68 | GIỮ | Journal hỏng/quá 64 KB/đường dẫn ngoài allowlist → RECOVERY_REQUIRED, không đụng dữ liệu. | `test-journal.js`, `test-renewal.js` |
| TC-69 | NGHI VẤN | Bằng chứng là một câu quy trình ("mọi trạng thái gắn với SHA cụ thể"), không phải assertion. Tài liệu hiện chưa tự đạt: tiêu đề ma trận/dossier còn ghi SHA bằng chứng `4dc5968` và "sáu job", trong khi CI hiện có 9 job trên `33290a8`; nhiều dòng cite SHA khác nhau. | `HAK_ACCEPTANCE_MATRIX.md` dòng 5; `HAK_KCS_DOSSIER.md` dòng 4 và mục 2 |
| TC-70 | GIỮ | `test-qa-prod-separation.mjs` (tôi chạy lại cục bộ: OK) và BKX-25: EXE cài production-mode, `login-qa/prepare-install-qa/install-auth-credential-qa` trả mã 2. Chưa quét artifact production, nhưng artifact cuối (xem mục 4) có `qa:false`. | SEC bước 8-9; BKX-25 PASS |

### LC (9)

| ID | Kết luận | Lý do | Bằng chứng |
|---|---|---|---|
| LC-04 | GIỮ | `test-license-admin-moiapp.mjs` có ca `com.hakgroup.quan-ly-kho` bị từ chối "chưa nằm trong danh mục". Danh mục 2 app còn chờ chủ dự án xác nhận (đã ghi trong ma trận). | BT bước 16: `OK test-license-admin-moiapp.mjs` |
| LC-16 | GIỮ | Như TC-08 + `test-keep-license.mjs` kiểm từng thư mục giấy phép. | UPG bước 13, 18 "PASS: keep-license nhiều công ty" |
| LC-18 | NGHI VẤN | Reset admin công ty không đổi license: chỉ ở QA/khóa thử (như TC-49); cùng nhóm RC-48/RC-50/LC-24 đã bị hạ. | `test-password-recovery.mjs`, AccountStoreTests |
| LC-21 | GIỮ (QA) | Hết hạn, giả mạo, phát lại, phản hồi đã tiêu thụ bị từ chối; từ chối cũng đúng ở production. | UPG "PASS: khôi phục Recovery V1.0 (HAKR1/HAKRA1, QA)…" |
| LC-22 | NGHI VẤN | Như TC-53 (crash/hủy reset chỉ ở QA). | `test-password-recovery.mjs:178-202` |
| LC-36 | GIỮ | `ClockGuardTests.cs`: không bao giờ hạ mốc, trần 14 ngày, file hỏng, nhiều tiến trình. | WIN bước 27 "PASS: clock guard…" |
| LC-43 | GIỮ (QA) | Yêu cầu kích hoạt (không purpose) đưa vào luồng khôi phục bị từ chối dù chữ ký đúng; mật khẩu cũ giữ nguyên. | `test-password-recovery.mjs`; UPG |
| LC-45 | NGHI VẤN | Một lần dùng + thay yêu cầu + mất điện sau commit rồi dùng lại: có thật, nhưng chỉ QA (như TC-53). Cột bằng chứng còn câu cũ "Chưa có test crash sau consume". | `test-password-recovery.mjs` |
| LC-46 | GIỮ | Như TC-14. | `test-renewal.js` |

### BC (26)

| ID | Kết luận | Lý do | Bằng chứng |
|---|---|---|---|
| BC-01 | GIỮ | `checkBusinessScope` so 8 báo cáo (`nhapkeo…pnk`), LocalStorage, mọi store khoản vay khi quay lại; fixture 1 dòng/báo cáo. | UPG bước 14; `e2e-business-workspaces.mjs:5,118-126` |
| BC-03 | GIỮ | Như BC-01 (LocalStorage ngân hàng, cấu hình ký). | UPG bước 14 |
| BC-04 | GIỮ | `handleSheets` ép đúng 2 URL Sheets của từng công ty (`assert.deepEqual(actualSources…)`), kiểm hủy tải khi rời công ty. Mâu thuẫn mức bằng chứng với TC-25 PARTIAL đã được tác giả ghi nhận. | `e2e-business-workspaces.mjs:65-79`; log UPG "đọc Google Sheets đang chờ được hủy…" |
| BC-05 | GIỮ | Như BC-04 (nguồn yêu cầu và kết quả theo workspace). | UPG bước 14 |
| BC-06 | GIỮ | Chromium thật, nạp lại nhiều lần không nhân đôi phiếu cân (3 assert). Không có tên trong `ci.yml` nhưng `npm test` quét mọi `test-*.mjs`. | BT `OK test-reload-no-duplicates.mjs` |
| BC-07 | GIỮ | `test-report-service`, `test-export-golden`, `test-report-upgrade` + `regression-baseline-production.mjs` (15 tổ hợp so mã production 2.7.0, 19.628.918 ký tự JSON giống). | BT bước 13, 20: "PASS: hồi quy trước–sau so với production… 15 tổ hợp" |
| BC-08 | GIỮ | `test-unit-conversion.mjs`: kg→tấn, làm tròn nghìn, số kỳ vọng tính tay (7 assert). | BT `OK test-unit-conversion.mjs` |
| BC-09 | GIỮ | `test-dm-recalc` + baseline production. | BT `OK test-dm-recalc.mjs` |
| BC-10 | GIỮ | `test-report-upgrade`, `test-report-tonghop-bank` + baseline. | BT |
| BC-11 | GIỮ | `test-bank-kpi`, `test-bank-tabs`, `test-report-tonghop-bank` + baseline. | BT |
| BC-12 | GIỮ | `test-report-xuathang-tau` (tính tay) + baseline. | BT |
| BC-13 | GIỮ | `test-tau-assignment` (E2E trình duyệt) + `test-report-xuathang-tau`. | BT `OK test-tau-assignment.mjs` |
| BC-14 | GIỮ | Có ca ghi lượt đầu, từ chối gán lại S1 sang tàu B, tổng 3 dòng/19,5 t/23.500.000 (`test-report-xuathang-tau.mjs:155-170`). | BT `OK test-report-xuathang-tau.mjs` |
| BC-15 | GIỮ | `regression-baseline-production.mjs`: 7 mẫu kiểm lâm, số tồn tính tay, so Excel/DOCX/PDF với production 2.7.0, chạy lại ở `33290a8`. | BT bước 20 "PASS: 7 mẫu kiểm lâm…" |
| BC-16 | GIỮ | `test-tienvay-import`, `test-khoanvay`, `test-loan-db-timeout` + baseline mô hình khoản vay. | BT |
| BC-17 | GIỮ | `test-tienvay-opening` + baseline. | BT `OK test-tienvay-opening.mjs` |
| BC-18 | NGHI VẤN | Test thật nhưng khớp tiêu chí "lãi vay" kém: `docs/BAO_CAO_BC01_BC30.md` mục 4 tự ghi "app không có chức năng tính lãi" và đề nghị sửa lời; câu "Không đổi phương pháp tính lãi" trong ma trận chưa sửa. Cần sửa lời hoặc xác nhận phạm vi. | `test-khoanvay-model.mjs` (BT OK) |
| BC-19 | NGHI VẤN | Test thật (`computeBankTNDN`, bank-kpi) nhưng "đối chiếu giao dịch ngân hàng" ở đây chỉ là ghép DNTT_CT ↔ phiếu cân ↔ HĐ NCC; app không nhập sao kê (tác giả tự ghi trong `BAO_CAO_BC01_BC30.md` mục 4). Hẹp hơn lời tiêu chí. | `test-report-tonghop-bank.mjs`, `test-bank-kpi.mjs` (BT OK) |
| BC-20 | GIỮ | `test-report-hotro-hoahong` (tính tay) + baseline. | BT `OK test-report-hotro-hoahong.mjs` |
| BC-22 | GIỮ | Baseline 15 tổ hợp + 2 dòng hồ sơ keo; golden Excel/PDF từng ô/từng chữ. | BT bước 20; `OK test-export-golden.mjs` |
| BC-24 | GIỮ | `test-export-golden.mjs` bấm mọi nút xuất, so từng ô Excel và từng chữ + tọa độ PDF; baseline so DOCX XML. Tôi đã đối chiếu `git diff 4dc5968 33290a8 -- app/src/services/export`: chỉ thêm `compress:true`, golden vẫn xanh nên nén không đổi chữ. Giới hạn: so trên mã nguồn, chưa so trên bản đã cài cho các nút ngoài kiểm lâm (BC-30 PARTIAL đã nêu). | BT bước 13, 20 |
| BC-25 | GIỮ | Giá trị và metadata độ chính xác từng ô so production 2.7.0. | BT bước 20 |
| BC-26 | GIỮ | `test-export-filter-period`, `test-report-service`, `test-date-validity` + baseline 5 kỳ. | BT |
| BC-27 | GIỮ | Chuỗi A→B→C→A kiểm IndexedDB offline từng công ty. | UPG bước 14 |
| BC-28 | GIỮ | `test-offline-cache.mjs`: 13 báo cáo, từng dòng + tổng, online so offline (assert `offlineSnap === onlineSnap`). | BT `OK test-offline-cache.mjs` |
| BC-29 | GIỮ | `test-yearly-backup.mjs`, 26 assert: từng bản ghi, dữ liệu ngoài năm, file lỗi/trùng mã bị từ chối. | BT `OK test-yearly-backup.mjs` |

### RC (8)

| ID | Kết luận | Lý do | Bằng chứng |
|---|---|---|---|
| RC-02 | NGHI VẤN | Phản hồi hợp lệ được verifier C# chấp nhận: có thật, nhưng chỉ khóa thử/QA; production tắt (như TC-49). | UPG "PASS: RC-57 — HTML cấp phép chính thức → HAKRA1 → bộ kiểm tra C# thật…" |
| RC-10 | GIỮ (QA) | Verifier đặt giới hạn 4096 (`Hakr1.cs:242`) và test dùng 20000 ký tự nên thực sự vượt giới hạn. Assertion chỉ `status != 0`, không xác nhận mã lỗi. SỬA TRÍCH DẪN: ma trận ghi `test-password-recovery.mjs`/`windows-moiapp-recovery-csharp.mjs`, hai tệp này KHÔNG chứa ca này; ca nằm ở `app/tests/windows-license-center-rc2-recovery.mjs:92-93,116`. | UPG "PASS: RC-56/57 — License Center V2.0 RC2…" |
| RC-37 | NGHI VẤN | Ca có thật (thư mục chiếm chỗ journal → từ chối, mật khẩu không đổi; ghi sổ RC2 lỗi → không phát hành), chỉ QA như nhóm RC-48/50. | `test-password-recovery.mjs:208-226`; `windows-license-center-rc2-recovery.mjs:145-150` |
| RC-39 | NGHI VẤN | Journal hỏng → fail closed, không xóa bằng chứng: có thật (`test-password-recovery.mjs:214-218`), chỉ QA. | như trên |
| RC-45 | NGHI VẤN | Reset chỉ xóa lockout tài khoản đích: có thật (`:233-250`), chỉ QA. | `test-password-recovery.mjs` |
| RC-56 | GIỮ (QA) | Issuer RC2 từ chối sản phẩm chưa có adapter (`/adapter/`), verifier C# từ chối ngoài capability. Fixture HTML RC2 lấy từ repo khác (commit `42a17a4` của HAK_APP_FSC), có ghi trong test. | UPG "PASS: RC-56/57 — License Center V2.0 RC2…" |
| RC-57 | NGHI VẤN | Đạt bằng khóa thử/QA (đúng tên dòng: "Đạt bằng khóa test"); production tắt, chưa nạp phản hồi do MoiApp thật vào bản production. | UPG bước 23-25 |
| RC-59 | HẠ (đề nghị) | Như TC-66: cùng một lượt nâng cấp trên EXE `560f688`, không phải EXE cuối `56788d2e…`. | Run 47569361624; `git diff 560f688 33290a8` |

## 3. Hiệu lực theo SHA: mã sản phẩm đổi gì kể từ SHA bằng chứng

- `4dc5968` → `33290a8` (77 commit, 94 tệp): mã sản phẩm đổi ở `desktop-app/{backup-folder,forestry-export,main,registry,workspaces}.js`, `desktop-app/licensing/Program.cs`, `desktop-app/app/index.html`, `app/src/services/export/{bank-forms,forestry-pdf,pdf-export,wo-form}.js` (chỉ `compress:true`), `app/{config.html,dist/index.html,package*.json}`. Nội dung: hàng rào Setup (mutex + đổi tên nguyên tử), khóa danh mục mồ côi, chặn hạ cấp manifest V2→V1 và chính sách V1 (xác nhận + Install Admin), `dataDirDecision`, trần 10 phút và dọn helper khi thoát, ghi `.part` rồi đổi tên cho báo cáo kiểm lâm, nén PDF.
- `560f688` → `33290a8`: cùng các thay đổi trên (15 tệp sản phẩm).
- `33290a8` → `3e06288` (nguồn EXE cuối): chỉ `CHANGELOG.md`, ma trận, dossier, `HAK_PROGRESS.md`. Mã sản phẩm giống nhau.
- Hệ quả: các dòng chỉ có bằng chứng CI nay còn hiệu lực nhờ CI #403 chạy lại cùng test trên `33290a8`. Các dòng dựa vào lượt chạy ngoài CI (TC-66, RC-59, và BC-30 đã PARTIAL) không còn tương ứng EXE cuối.
- Tài liệu chưa cập nhật: tiêu đề ma trận/dossier vẫn viết SHA bằng chứng `4dc5968` và CI "sáu job"; G4 vẫn ghi cần CI trên SHA cuối trong khi CI #403 (9 job) đã có. `BUILD_INFO.json` ở gốc repo là bản cũ (`candidate.commit d8c56a4`, `installerBuilt:false`, `ciHead 9398a4a`), mâu thuẫn với dossier (EXE ứng viên đã dựng). `BUILD_INFO.json` đúng là tệp trong artifact của run 47654754897 (xem mục 4).

## 4. Đối chiếu tuyên bố BKX trong `HAK_KCS_DOSSIER.md` với log CI #403

Nguồn: `gh api .../actions/jobs/<id>/logs` của job BKX (146093014220) và BKXQ (146093014327).

| Tuyên bố trong dossier | Kết quả đối chiếu |
|---|---|
| Run 47652994246, SHA `33290a8`, 9/9 job xanh | Đúng. Run #403, event `pull_request`, nhánh `claude/acceptance-docs`, conclusion success, 9 job success; log mọi job chứa đúng `33290a829d01…`. |
| Job export 32/32 BKX | Đúng: log "TỔNG KẾT BKX: {total:32, pass:32, fail:0, notRun:0}"; 32 mã BKX-00..31 đều PASS. |
| BKX-11 đạt | Đúng: ok=false, `WRITE_FAILED`, "Tệp đích đã tồn tại, không ghi đè", tệp cũ nguyên vẹn, hộp xác nhận ghi đè Windows=1. |
| BKX-14 đạt | Đúng: gõ đường dẫn không hợp lệ ở hộp Lưu native, hộp con báo lỗi của Windows=1, hủy, không tệp. |
| BKX-29 đạt về không để helper mồ côi; không nâng PASS vì chưa ghi nhận trực tiếp `stopLiveHelpers` | Đúng và thận trọng: log "tiến trình HAK-License* mồ côi=0, khóa kho không đổi, audit đã xuất=0". Test không quan sát trực tiếp `stopLiveHelpers`. |
| Job vai trò Q00–Q08 đạt, Q06 và Q07 đạt | Đúng: "TỔNG KẾT BKX-Q: total 9, pass 9". Q06: khóa tệp ký manifest B, không ký manifest A. Q07: nhập khóa A vào kho B rồi khôi phục bản sao lưu B → `AUTH_REQUIRED`, không verified. |
| TC-46 "không rò khóa thô/mật khẩu" (BKX-24/31/Q08) | Số liệu đúng (BKX-24 và BKX-31 quét 4 tệp, Q08 quét 5 tệp, đều 0 lần lộ). Nhưng đây là bằng chứng gián tiếp cho TC-46 (xem bảng TC-46). |
| Chưa chạy trên EXE ứng viên cuối | Đúng: BKX chạy trên bản production-mode với khóa công khai thử dựng trong CI (`HAK_BKX_INSTALLER` = `Báo cáo ngày Setup 2.7.1.exe` dựng trong job), không phải EXE run 47654754897. |

Ngoài ra đã tải artifact `BaoCaoNgay-installer` của run 47654754897 vào thư mục riêng: EXE `56788d2e823a1c266cacb0444662cb5d64fe0eae7e7488055fe30572a85f5997` (tôi tự tính lại, khớp `SHA256SUMS.txt`, `BUILD_INFO.json`, `INSTALLER_SECURITY.json` và khớp việc ghép 5 tệp `.part`). `BUILD_INFO.json` của artifact: version 2.7.1, `commit 3e06288…`, `qa:false`, `publicKeyX aS9Vy_…`, `recovery:false`, bốn kiểm tra `sourceShaMatches/officialPublicKey/noQaEnvironment/recoveryOff` đều true. Authenticode NotSigned, Defender no detection. `gh attestation verify` trả mã thoát 0.

## 5. Các ràng buộc

| Ràng buộc | Kết quả | Chứng cứ |
|---|---|---|
| Version 2.7.1 | ĐẠT cho ứng dụng desktop: `desktop-app/package.json` = 2.7.1; EXE `Báo cáo ngày Setup 2.7.1.exe`; `BUILD_INFO.json` artifact = 2.7.1. Lưu ý: `app/package.json` (mẫu web) ghi 2.1.0 (không phải phiên bản phát hành). | tệp trong repo, artifact |
| Product ID `com.hakgroup.baocaongay` | ĐẠT: `desktop-app/package.json` appId, `workspaces.js` `PRODUCT_ID`, `BUILD_INFO.json` artifact `productId`. Không có productId khác trong mã desktop (các chuỗi `…account-v`, `…clock-v`, `…recovery-v` là tiền tố phiên bản của chính sản phẩm). | grep trên `desktop-app/*.js`, `licensing/*.cs` |
| Public key chính thức | ĐẠT: `desktop-app/licensing/HAK-PublicKey.jwk` x = `aS9Vy_CfraLPjzI_TEcJWjDoccAnhxdN_E54iPQOE_E`, trùng `BUILD_INFO.json` của artifact (`officialPublicKey:true`), `HAK-CapPhep.html`, dossier. `test-build-info.mjs` (tôi chạy lại: PASS) từ chối `qa=true`, sai khóa, Recovery bật, biến QA. Ghi chú: tôi không tự tính lại SHA-256 32 byte khóa "d30874bf…07b34a" nêu trong dossier. | repo + artifact |
| Recovery production OFF | ĐẠT: artifact `policy.recovery=false`, `recoveryOff:true`; `Program.cs` không dùng HAKR1 khi `!policy.qa && !policy.recovery`; `test-qa-prod-separation.mjs` (chạy lại: OK); BKX-25 trên EXE cài: các lệnh QA trả mã 2; `release-installer.yml` không chứa `HAK_LICENSE_QA`. Hệ quả: các dòng PASS ở bản QA (xem NGHI VẤN) không mô tả hành vi EXE phát hành. | log SEC, BKX; artifact |
| Không có khóa riêng/mật khẩu trong repo | ĐẠT trong phạm vi quét: không có `BEGIN … PRIVATE KEY`, JWK có `"d"`, PKCS8 Ed25519/X25519 base64url/hex, tệp `.pem/.pfx/.p12/.key/.snk/.env`, `ghp_/github_pat_/AKIA/xox`, và không có tệp loại đó từng được thêm vào lịch sử (`git log --diff-filter=A`). Chạy lại `test-repo-secrets.mjs`: 4/4 (383 tệp theo dõi). Hai chỗ chứa vật liệu thử CÔNG KHAI có chủ đích: `docs/recovery-protocol-draft/make-vectors.mjs` (seed `Buffer.alloc(32,7)`, ghi rõ "KHÔNG phải khóa HAK") và các fixture QA. Mật khẩu viết cứng trong test (ví dụ `Khac-password-6`) là mật khẩu thử. Quét regex không chứng minh tuyệt đối. | quét cục bộ |
| BUILD_INFO | MÂU THUẪN trong repo: tệp gốc `BUILD_INFO.json` lỗi thời (xem mục 3). Tệp trong artifact (nguồn sự thật cho EXE cuối) đúng và nhất quán với dossier. Đề nghị cập nhật tệp gốc hoặc ghi rõ nó là ghi chú lịch sử. | repo, artifact |

## 6. Giới hạn của việc rà soát này

- Người rà soát là một agent AI, không phải KCS con người. Báo cáo này không thay thế KCS độc lập do con người ký và không phải chứng nhận nghiệm thu; hồ sơ ghi G5 là NOT_RUN và vẫn đúng như vậy.
- Tôi không chạy lại các test cần Windows (Electron thật, UI Automation, CredUI, helper C#, bộ cài NSIS, nâng cấp). Với các test đó tôi chỉ dựa vào log CI #403 và đọc mã test. Tôi chỉ chạy lại cục bộ: `check-acceptance-counts.mjs`, `test-qa-prod-separation.mjs`, `test-build-info.mjs`, `test-repo-secrets.mjs` và các lệnh quét `grep`.
- Việc "assertion trực tiếp" dựa trên đọc mã test ở mức mẫu: tôi đọc kỹ các test của TC-43/46/53/55/64, BC-06/08/14/28/29, RC-10/37/39/45, e2e-business-workspaces, test-password-recovery, test-install-guard; các dòng còn lại chỉ đối chiếu tên test, tiêu đề, kết quả CI và, với nhóm BC, số assert/phương pháp tính tay ghi trong đầu tệp. Một dòng GIỮ chưa có nghĩa tôi đã đọc từng assertion.
- Không có lượt rà soát nào trên dữ liệu thật hay giấy phép chính thức; run 47569361624 và 47593677053 (nâng cấp thật, dữ liệu ẩn danh, đã xóa dữ liệu thô) tôi không tái hiện được. Tôi chỉ đọc kết quả được lưu trong `docs/evidence/nang-cap-production-47593677053`.
- Tôi không kiểm tra mã nguồn bằng phân tích bảo mật chuyên sâu, không kiểm tra Authenticode (EXE NotSigned), không đánh giá tính đúng của giao thức mật mã. Quét khóa riêng chỉ ở mức mẫu regex và lịch sử tên tệp.
- Phân loại NGHI VẤN và HẠ là đánh giá của agent về mức bằng chứng so với lời văn tiêu chí và quy ước ma trận; quyết định đổi trạng thái thuộc người có thẩm quyền.
