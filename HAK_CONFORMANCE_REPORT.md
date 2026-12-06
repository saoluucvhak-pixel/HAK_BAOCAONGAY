# HAK_CONFORMANCE_REPORT — Báo cáo ngày HAK (Chuẩn Group V3.3)

## Bàn giao kiểm thử 2.7.1 (03/12/2026)

SHA mã `6f94dcd6903302e793cc99fd19cc60b484ea7bbb` của PR #41. Bằng chứng đã kiểm tra trên SHA `4dc5968b0e2ad6886c338cd25607fcb2d30c30bc`, [CI 47086141735](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/actions/runs/47086141735): cả sáu job xanh. Đây là CI xanh trên đúng SHA bằng chứng; commit tài liệu đi sau là thay đổi mới và cần CI riêng, và CI xanh không đồng nghĩa G0–G5 đạt.

**Cập nhật 06/12/2026 (SHA mã `33290a829d011e0b1e714700c6a9dd10a30cc597`, [CI 47652994246](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/actions/runs/47652994246), chín job xanh):** `build-test`, `desktop-security-tests`, `desktop-storage-windows`, `desktop-windows-tests`, `desktop-upgrade-tests`, `desktop-production-equivalent-upgrade`, `desktop-production-mode-install`, `desktop-backup-key-export`, `desktop-backup-key-roles`. Ca BKX đạt trên ứng dụng ĐÃ CÀI ở Windows thật (EXE production-mode đóng gói, khóa phát hành THỬ của CI, không phải bản khóa chính thức): `desktop-backup-key-export` 32/32 ca (BKX-00..31, không FAIL/NOT_RUN) và `desktop-backup-key-roles` 9/9 ca (BKX-Q00..Q08). Gồm hộp mật khẩu xuất/nhập khóa sao lưu (đúng, sai, không khớp, quá ngắn, hủy), trả lời sau hơn 45 giây, đóng ứng dụng và dừng đột ngột helper khi hộp đang mở, hộp Lưu/ghi đè/đường dẫn sai của Windows, ACL cấm ghi, quyền theo vai trò, và quét không rò rỉ mật khẩu/khóa trong log. Sửa lỗi sản phẩm cùng đợt: lệnh helper `prompt-text`/`choose-removed` trước đó chạy ẩn và bị dừng sau 45 giây (người dùng không thấy hộp mật khẩu khóa sao lưu và hộp "Gỡ công ty"); nay chạy tương tác, có trần 10 phút và bị dừng khi ứng dụng thoát. **Artifact ứng viên 2.7.1 ở mục 2 (SHA `560f688`) dựng TRƯỚC các thay đổi `main.js` này nên không còn đại diện cho SHA cuối; phải dựng lại.** Các bằng chứng của SHA cũ không thay được bằng chứng của SHA mới. Chưa có dòng ma trận nào được nâng PASS từ bằng chứng này; chưa chạy lại nâng cấp 2.7.0 và A→B→C→A trên SHA mới.

- **Release gate:** Bảy ca hồi quy kiểm chứng lựa chọn job mới nhất trên đúng SHA và từ chối khi thiếu hoặc thất bại. Bản dựng ứng viên yêu cầu đủ CI xanh trước khi kích hoạt.
- **Repair và bảo toàn dữ liệu:** Windows QA đối chiếu giấy phép, tài khoản, băm tệp, bản sao lưu và dòng/tổng báo cáo. Đã thử dừng Setup trước pha chép. Pha sao chép chương trình dở dang chưa có bằng chứng rollback toàn phần.
- **Khôi phục và lỗi I/O:** 48 ca lỗi mô phỏng ở IndexedDB/filesystem. Tệp khoản vay sai schema và trùng mã bị chặn. Giữ trạng thái PARTIAL cho lỗi thiết bị vật lý và kiểm thử đồng thời chưa đạt mức giao thức.
- **Nghiệp vụ:** Đối chiếu 2.7.0 chính thức theo từng dòng, tổng và file Excel/DOCX/PDF. Báo cáo sử dụng fixture được ký bằng khóa thử. TC-66/RC-59 và phần production thật của BC-30 vẫn cần thử trên Windows được cấp phép.
- **KCS:** Rà soát chéo code và chứng thực baseline được thực hiện riêng. Bản ứng viên cần xác minh SHA và provenance trước khi chốt. Hồ sơ chưa đủ điều kiện merge/phát hành.

Tổng ma trận: PASS 75, PARTIAL 104, BLOCKED 2, NOT_RUN 16, N/A 13.

## Đối chiếu lịch sử theo Chuẩn Group V3.3

| Mục | Yêu cầu | Trạng thái | File / bằng chứng | Ghi chú |
|---|---|---|---|---|
| §04 | Hợp đồng API logic | Một phần | `registry.js` (normalizeMst, validateDir, migrateV1), `authz.js` (can, authorizeOperation), `workspaces.js` (recover) | Chưa có `getCompanyPaths`, `drainTasks`; `assertLockedFields` thay bằng "cấu hình chỉ ghi từ giấy phép ở main". |
| §05 | Định danh, registry, cô lập đường dẫn | Một phần | `registry.js` (`companies.json` schema 2, databaseId, tombstone, LKG, canonical path), test-registry | Chưa có cache trạng thái, khóa OS theo dữ liệu từng hồ sơ; junction/UNC chưa thử trên Windows thật. |
| §06 | Vòng đời hồ sơ, Launcher | Một phần | `workspaces.js`, `WorkspaceDialogs.cs`, `main.js` | Tạo/gỡ/đăng ký lại có journal và test; chưa có giao diện gỡ/đăng ký lại; Launcher chưa có trạng thái license/dữ liệu đầy đủ. |
| §07 | Giấy phép, clock, trường khóa | Một phần | `ClockGuard.cs`, `renewal.js`, `main.js` (kiểm định kỳ) | Giao thức HAK4/HAKA4/.haksetup giữ nguyên. Mốc đồng hồ chung; gia hạn có journal; trường khóa chỉ ghi từ giấy phép. Chưa hoàn tất/rollback tác vụ nền khi hết hạn; xóa file mốc không phát hiện được (đã được chủ dự án chấp nhận). |
| §07.1 | Liên thông License Center | Một phần | `expiry-warning.js`, `main.js` (`warnIfExpiring`), test-expiry-warning | Cảnh báo hết hạn 30/15/7/3/1 ngày, tối đa một lần/ngày/hồ sơ. Hết hạn → chỉ còn gia hạn/chọn công ty. Chưa quyết định chính sách sao lưu/đọc/xuất khi hết hạn (hiện chặn mọi thao tác trừ gia hạn và chọn công ty). Thu hồi tức thời: không hỗ trợ (đúng chuẩn). |
| §08 | Tài khoản, xác thực, phân quyền | Một phần | `AccountStore.cs` v2, `authz.js`, `InstallAuth.cs`, `UserDialog.cs` | Vai trò admin/entry/view, scrypt, khóa tạm bền, admin cuối, step-up, Install Admin bằng Windows. Hộp thoại chưa thử tay. `entry`/`view` chỉ chặn ở IPC và (view) lớp lưu trữ; entry không bị hạn chế ở lớp lưu trữ. |
| §08.1 | Quên mật khẩu quản trị bằng CapPhep | Chặn có kiểm soát (BLOCKED chờ phê duyệt) | `Program.cs` (`RecoverPassword` → `RecoverPasswordLegacy` khi `policy.qa=false`), `Hakr1.cs` (chỉ QA), `HAK-CapPhep-MoiApp.html` (`?recoveryDraft=test`) | Production giữ đúng đường khôi phục của 2.6.1 (HAK4/HAKA4, nhật ký `AUTH_RESET_BY_LICENSE`) cho đến khi chủ dự án duyệt giao thức; HAKR1 không chạy trong production (helper) và issuer mặc định từ chối `HAKR1 (yêu cầu)`. Chuẩn nháp coi dùng HAKA4 kích hoạt để reset là sai: đây là hiện trạng cần quyết định chuyển tiếp (DEFERRED, chờ phê duyệt). Install Admin dùng Windows Authentication: không có đường khôi phục HAKR1 (RC-47 N/A). |
| §09 | Bảo mật IPC, native helper, audit | Một phần | `main.js` (`guarded`), `authz.js`, `audit.js`, test-security-config, CI Windows (bản không-QA) | Mọi kênh IPC qua guard mặc định từ chối; audit theo hồ sơ và cấp bản cài; audit bắt buộc không ghi được thì không chạy. Chưa audit COMPANY_SWITCHED, BACKUP_CREATED đầy đủ ở mọi nơi. |
| §10 | Dữ liệu, sao lưu, di chuyển, khôi phục | Một phần | `backup-folder.js`, `forestry-export.js`, `preload.js` (cổng chọn file), `readonly-guard.js` | Manifest + SHA-256, kiểm sản phẩm/MST/databaseId/schema, cổng cả hai đường khôi phục. Chưa restore theo giai đoạn staging/snapshot; chưa di chuyển dữ liệu; không ký manifest. |
| §11 | Migration, nâng cấp, phục hồi giao dịch | Một phần | `journal.js`, `renewal.js`, test-journal, test-renewal | Journal cho tạo/gỡ/đăng ký lại/gia hạn. Chưa có cho di chuyển/restore (chức năng chưa tồn tại). |
| §12 | Tác vụ nền, chuyển công ty an toàn | Một phần | `task-registry.js`, `main.js` (`requestCompanySwitch`, `guarded`), `preload.js` (form chưa lưu), test-task-registry, test-template-refresh | Mỗi IPC đang chạy là một tác vụ; đổi công ty chờ drain có thời hạn, không ép dừng, hỏi chờ/hủy; form chưa lưu hỏi ở lại/bỏ. Chưa có tác vụ nền ngoài IPC; không có nút Lưu tự động. |
| §13 | Giao diện HAK | Một phần | `UiKit.cs`, các hộp thoại mới | Giữ bộ dựng giao diện hiện có; chưa đánh giá tương phản/phím tắt cho hộp thoại mới. |
| §14 | Bộ cài, nâng cấp, phát hành | Một phần | `windows-installer-upgrade.mjs`, CI | Nâng cấp từ 1.0.0 trên Windows thật xanh; chưa kiểm NSIS `-WX`, gỡ/cài lại, bộ cài khi app đang chạy. Không ký/phát hành (chưa được phép). |
| §15 | Ánh xạ từng ứng dụng | Không áp dụng | — | Repo này chỉ là Báo cáo ngày. |
| §16–§17 | Triển khai, báo cáo, bàn giao | Một phần | HAK_PROGRESS.md, manifest, ma trận | Còn thiếu: E2E ≥3 công ty, thử tay, nâng cấp từ bản production liền trước. |
| §18 | Bổ sung V3.3 (giao dịch, quyền, nghiệm thu) | Một phần | xem các mục trên | MST_MISMATCH trước khi áp giấy phép; bỏ nút "Dùng dữ liệu hiện tại". |

## Quyết định kiến trúc đã thực hiện
- Giữ giao thức giấy phép, khóa ghim, Product ID. Không đổi payload.
- Registry nhẹ bằng Node thuần (`registry.js`) dựng trên mô-đun workspace hiện có thay vì viết hệ thống thứ hai.
- Dữ liệu nghiệp vụ nằm trong trình duyệt nhúng (không có DB engine), nên khóa chỉ xem đặt ở lớp lưu trữ của cửa sổ (`readonly-guard.js`, qua `preload.js`) vì không build lại được web app trong môi trường phát triển (mạng chặn một phụ thuộc và các phụ thuộc còn lại ở repo khác ngoài phạm vi).
- Install Admin = xác thực tài khoản Windows (quyết định của chủ dự án), không có mật khẩu riêng.

## Không tuân thủ / xung đột đã biết
1. §08.1 / LC-43: production còn dùng HAKA4 kích hoạt cho khôi phục (hiện trạng 2.6.1). BLOCKED chờ giao thức khôi phục được duyệt; HAKR1 chỉ ở bản QA.
2. §12: drain có cho tác vụ IPC; chưa có tác vụ nền ngoài IPC và nút Lưu tự động khi đổi công ty.
3. Khôi phục bản sao lưu cũ (không manifest) qua đường chọn file được phép sau xác nhận rõ ràng của quản trị đã xác thực (thỏa hiệp có chủ đích, có audit `LEGACY_BACKUP_ACCEPTED`); đường khôi phục từ nhật ký thì từ chối.


## Đối chiếu từng PR (G0)
Nguồn: `docs/evidence/PR_RECONCILIATION.json` (tạo bằng GitHub API ngày 2026-12-01; không phải audit nội dung từng diff). Cột CI là kết luận check-run trên head SHA của PR tại thời điểm đó; PR cũ có thể không có check-run. PR #35 là nhánh đang làm: head thay đổi theo từng commit, SHA hiện hành xem `HAK_PROGRESS.md`/`BUILD_INFO.json`.

| PR | Tiêu đề | Trạng thái | Base SHA | Head SHA | Merge SHA | Diff | Tệp phụ thuộc đổi | CI trên head |
|---|---|---|---|---|---|---|---|---|
| #1 | fix(offline): khôi phục IndexedDB sau timeout và đóng kết nối trễ | merged | `4cf3b16` | `1688878` | `6489a64` | +52/-2 (2 file) | — | success |
| #2 | fix: bảo vệ dữ liệu khôi phục, an toàn Electron và IndexedDB khoản vay | merged | `4cf3b16` | `422a00d` | `46b86a6` | +299/-25 (13 file) | — | success |
| #3 | feat: kiểm tra nguồn Google Sheets trước khi lưu cấu hình Windows | merged | `46b86a6` | `1245059` | `57c5daa` | +433/-16 (10 file) | — | skipped,success |
| #4 | security: ký số tùy chọn, kiểm tra Authenticode, SHA256 và provenance  | merged | `57c5daa` | `146676f` | `3e3942a` | +147/-2 (3 file) | — | skipped,success |
| #5 | Feature/themes excel forestry | closed | `3e3942a` | `720d05a` | — | +6484/-2516 (59 file) | app/package-lock.json, app/package.json, desktop-app/package-lock.json, desktop-app/package.json | skipped,success |
| #6 | Feature/bao cao kiem lam | closed | `3e3942a` | `720d05a` | — | +6484/-2516 (59 file) | app/package-lock.json, app/package.json, desktop-app/package-lock.json, desktop-app/package.json | skipped,success |
| #7 | Nâng cấp HAK Báo cáo ngày và cấp phép thiết bị Windows | merged | `3e3942a` | `d4859de` | `cabaa5d` | +5987/-6635 (99 file) | app/package-lock.json, app/package.json, desktop-app/licensing/HakLicense.csproj, desktop-app/package-lock.json, desktop-app/package.json | failure,skipped,success |
| #8 | Đóng bộ cài duyệt máy tại HAK trong một bước | merged | `cabaa5d` | `e0702ae` | `d345831` | +271/-149 (12 file) | — | skipped,success |
| #9 | Mỗi bản Setup có một bộ tính mã offline riêng | merged | `d345831` | `7f0bb4d` | `115bc1d` | +279/-807 (17 file) | desktop-app/licensing/HakLicense.csproj, desktop-app/package-lock.json, desktop-app/package.json | success |
| #10 | Lưu và chọn nhiều công ty trong HTML quản trị | merged | `115bc1d` | `57311da` | `2271499` | +180/-7 (3 file) | — | success |
| #11 | Bắt buộc cấu hình HAK mã hóa và hiển thị hồ sơ chỉ đọc | merged | `2271499` | `41e13f8` | `31bced6` | +664/-795 (23 file) | desktop-app/package-lock.json, desktop-app/package.json | success |
| #12 | Thêm lựa chọn đăng nhập trong bộ cài Windows | merged | `31bced6` | `639c355` | `71530ed` | +498/-13 (20 file) | desktop-app/package-lock.json, desktop-app/package.json, desktop-app/tests/account-store/AccountStoreTests.csproj | success |
| #13 | Dùng khóa Ed25519 chung HAK và xác minh thiết bị khi mở app | merged | `71530ed` | `e5509b5` | `b119c56` | +727/-386 (19 file) | desktop-app/licensing/HakLicense.csproj, desktop-app/package-lock.json, desktop-app/package.json | success |
| #14 | Thêm hướng dẫn HTML và khóa công khai HAK cho bản 2.6.0 | merged | `b119c56` | `a5f9385` | `d9de748` | +46/-9 (6 file) | — | success |
| #15 | Sửa hướng dẫn cấp phép Báo cáo ngày theo từng máy | merged | `d9de748` | `bf8b2d3` | `9dfb0a2` | +520/-165 (5 file) | — | success |
| #16 | Fix Google Sheets profile links and release 2.6.1 | merged | `cbb65a4` | `c83832f` | `d59b55d` | +149/-154 (15 file) | desktop-app/package-lock.json, desktop-app/package.json | success |
| #17 | Show the Windows installer activation dialog | merged | `d59b55d` | `47d4a04` | `6770cbc` | +36/-2 (3 file) | — | success |
| #18 | Diagnose published Windows installer startup | draft | `6770cbc` | `3344b79` | — | +40/-1 (2 file) | — | success |
| #19 | Fix integrity warnings for duplicate weighbridge slips and empty Googl | closed | `6770cbc` | `79ac854` | — | +62/-1 (4 file) | — | failure,success |
| #20 | Hiện lỗi khi công cụ kích hoạt HAK thất bại lúc chạy Setup | merged | `6770cbc` | `8513c0e` | `de5b7b3` | +8/-1 (2 file) | — | success |
| #21 | Hiện cửa sổ xác minh HAK khi đổi cấu hình công ty trong app | merged | `de5b7b3` | `d2de401` | `c2294f7` | +4/-1 (1 file) | — | success |
| #22 | Theme kính, logo cây thông, cấu hình 3 tab, định dạng ngày/số, PDF kiể | merged | `c2294f7` | `6935c6f` | `685857c` | +1826/-228 (56 file) | app/package.json, desktop-app/package.json | success |
| #23 | Cảnh báo phiếu cân trùng và không lưu cache khi CSV trống | merged | `685857c` | `8438bc8` | `611a97a` | +97/-36 (7 file) | — | success |
| #24 | Khóa phiên quản trị HAK khi không dùng, xóa dữ liệu cục bộ, hướng dẫn  | merged | `685857c` | `9dfb0a2` | `53d6fef` | +520/-165 (5 file) | — | success |
| #25 | Sao lưu và khôi phục theo năm | merged | `611a97a` | `07473bf` | `f9493f2` | +205/-38 (9 file) | app/package.json | success |
| #26 | Quên mật khẩu đăng nhập app: khôi phục bằng giấy phép HAK | merged | `f9493f2` | `2faf003` | `240bcbd` | +355/-14 (12 file) | desktop-app/tests/account-store/AccountStoreTests.csproj | success |
| #27 | Đồng bộ kiểu khung nhập liệu trên mọi màn | merged | `240bcbd` | `22610c9` | `b3b587e` | +100/-56 (7 file) | app/package.json | success |
| #28 | Sao lưu: chọn thư mục, nhật ký sao lưu/khôi phục, khôi phục từ nhật ký | merged | `b3b587e` | `1fcb8b2` | `8500c28` | +505/-16 (18 file) | app/package.json, desktop-app/package.json | success |
| #29 | Cảnh báo khi giấy phép khác thông tin công ty cũ (MST, tên, địa chỉ, S | merged | `8500c28` | `c3ffb55` | `f45eb35` | +424/-95 (8 file) | desktop-app/package.json | success |
| #30 | Báo cáo: xuất/in khớp Tổng cộng, tiêu đề đúng kỳ, kiểm tra dữ liệu khi | merged | `f45eb35` | `f49fd82` | `122155e` | +233/-66 (26 file) | — | success |
| #31 | Giấy phép và phát hành: ổn định mã máy, dung sai ngày cấp, kiểm tra CI | merged | `122155e` | `1803256` | `c121211` | +79/-7 (8 file) | — | success |
| #32 | Bảo mật: CSP cho giao diện, tắt RunAsNode và --inspect ở bản phát hành | merged | `c121211` | `21ffcd1` | `3f14ccf` | +174/-3 (10 file) | desktop-app/package.json | success |
| #33 | Xóa NHAT_KY_PHIEN_BAN.md (tài liệu của app khác) | merged | `3f14ccf` | `12bc5d0` | `9b2dc43` | +0/-252 (1 file) | — | success |
| #34 | Không gian dữ liệu theo công ty, báo cáo kiểm lâm lưu thủ công, giao d | merged | `9b2dc43` | `400afc3` | `4e994de` | +1483/-297 (24 file) | app/package.json, desktop-app/package.json | success |
| #35 | V3.3 P0: Registry v2, journal giao dịch, phân quyền/audit, Install Adm | draft | `4e994de` | `98e0524` | — | +10986/-371 (82 file) | app/package-lock.json, desktop-app/package-lock.json, desktop-app/package.json, desktop-app/tests/account-store/AccountStoreTests.csproj | ,success |

Phát hiện khi đối chiếu: PR #26 (`2faf003`, merge `240bcbd`) là nguồn của đường khôi phục mật khẩu bằng giấy phép HAK4/HAKA4 trong 2.6.1. PR #35 thay đường đó bằng HAKR1 (thử nghiệm, chưa duyệt); từ commit `9b997a0` production lại dùng đường 2.6.1 (xem §08.1), HAKR1 chỉ chạy ở bản QA.

## Gate G0–G5 (Development Master V1.0 §4)
Trạng thái nêu theo bằng chứng thực; xem chi tiết từng dòng ở `HAK_ACCEPTANCE_MATRIX.md`.

| Gate | Trạng thái | Căn cứ | Còn thiếu |
|---|---|---|---|
| G0 | PASS có giới hạn | Manifest (`HAK_IMPLEMENTATION_MANIFEST.json`), baseline, quyền hạn, đối chiếu 35 PR, inventory (`docs/evidence/SOURCE_INVENTORY.json`), ma trận 72 TC/48 LC/30 BC/60 RC | Không phải audit nội dung từng diff của 34 PR cũ |
| G1 | PARTIAL | Test đơn vị/tích hợp bảo mật, quyền, registry, journal, renewal, backup, AccountStore, ClockGuard trên CI Windows/Ubuntu | Khóa OS theo dữ liệu từng hồ sơ; restore staging/snapshot; junction/hoa-thường; hết dung lượng |
| G2 | PARTIAL / BLOCKED | Business regression, Chromium thật cho issuer, UI Automation cho hộp thoại, RC1↔verifier C# | E2E Electron A→B→C→A chưa tự động; thử tay `E2E_3_CONG_TY.md`; task drain (TC-16/17/43) chưa có; BC-30 trên dữ liệu thật BLOCKED |
| G3 | PARTIAL / BLOCKED | Nâng cấp 1.0.0 → bản dựng, gỡ/cài lại, kích hoạt, QA tách production | Production liền trước 2.6.1 cần giấy phép ký bằng khóa HAK thật (BLOCKED); repair, NSIS `-WX`, cài khi app đang chạy, CredUI tay, quét khóa thử trong artifact |
| G4 | PARTIAL | CI xanh 4 job trên SHA cụ thể (xem `BUILD_INFO.json`) | P1 chưa đạt còn mở (xem danh sách dưới) |
| G5 | NOT_RUN | Không có người kiểm độc lập, chưa có phê duyệt chủ repo trên SHA | Merge, tag, ký, phát hành là quyền riêng, chưa được cấp |

**Chưa SẴN SÀNG KIỂM** vì G2/G3/G4 còn thiếu như trên.

## Danh sách thiếu (file / chức năng / test)
| # | Thiếu | Ưu tiên | Ghi chú |
|---|---|---|---|
| 1 | Tác vụ nền ngoài IPC và nút Lưu tự động khi đổi công ty (§12, TC-16/17/43) | P1 | Đã có drain cho IPC và hỏi form chưa lưu (PARTIAL) |
| 2 | E2E Electron A→B→C→A đã có (`app/tests/e2e-three-companies.mjs`); còn thiếu kịch bản backup/restore chéo công ty và nghiệp vụ qua Electron | P1 | PARTIAL |
| 3 | Nâng cấp từ bộ cài production 2.7.0 với giấy phép HAK chính thức (RC-59, W03) | P1 cho G3 | Phương án QA tương đương đã chạy xanh (`desktop-production-equivalent-upgrade`); luồng khóa thật cần giấy phép thử O01 |
| 4 | Repair, NSIS `-WX`, cài khi app đang ghi dữ liệu | P1 | NOT_RUN |
| 5 | Restore theo giai đoạn staging/snapshot và test hết dung lượng | P1 | PARTIAL |
| 6 | Khóa OS theo dữ liệu từng hồ sơ; junction/UNC/hoa-thường trên Windows thật | P1 | PARTIAL |
| 7 | Giao diện gỡ/đăng ký lại hồ sơ | P2 | Có mã và test, chưa có UI |
| 8 | Giao thức khôi phục chính thức (HAKR1 V1.1), xác minh người xin ở issuer, giới hạn thử, test race | BLOCKED | Chờ phê duyệt; hồ sơ trình duyệt đã có |
| 9 | Quét nhị phân artifact tìm khóa thử | P1 | PARTIAL: lệnh QA không có ở bản production (CI), chưa quét chuỗi |
| 10 | Thử tay CredUI/Windows Auth, E2E 3 công ty, bộ cài ký số | — | Cần chủ dự án; ký số chưa có quyền |


## Task drain D01–D12 (HAK_TASK_DRAIN_STANDARD) — trạng thái trên `4f91cfe`
Cài đặt: `desktop-app/task-registry.js`, `main.js` (`guarded` ghi tác vụ, `authz.drain()/resume()`, `requestCompanySwitch`, gate `before-quit`), `preload.js` (form chưa lưu, kể cả lớp phủ hộp thoại của ứng dụng).

| ID | Kịch bản | Trạng thái | Bằng chứng |
|---|---|---|---|
| D01 | Idle: đổi công ty bình thường | PASS | test-template-refresh; E2E A→B→C→A |
| D02 | Form nhập dở: Lưu/Bỏ/Hủy | PARTIAL | Electron thật: gõ dở khoản vay → hỏi → "Ở lại" giữ nguyên dữ liệu (E2E); "Bỏ thay đổi" ở test-template-refresh. Không có nút "Lưu" tự động (app web không có lệnh lưu chung) |
| D03 | Import đang ghi | PARTIAL | open-config (tác vụ thật qua helper C#) chặn đổi; "Chờ thêm" rồi mới đổi (test-template-refresh); chưa chạy import dữ liệu Sheets dài thật |
| D04 | Backup/restore đang commit | PARTIAL | Mọi handler sao lưu/khôi phục là tác vụ trong sổ (cùng cơ chế `guarded`), drain chờ chúng; chưa có test với commit dài thật |
| D05 | Hủy ở điểm an toàn (cooperative cancel) | PARTIAL | Hủy đổi công ty giữ phiên (resume); tác vụ không bị dừng giữa chừng. Chưa có tác vụ hỗ trợ cancel hợp tác |
| D06 | Timeout | PASS | Electron thật: drain hết hạn → hỏi → Hủy: không đổi, không ép thoát; tác vụ giữ nguyên |
| D07 | Callback cũ sau switch | PARTIAL | Phiên bị thu hồi khi relaunch (authz), ứng dụng mở lại tiến trình mới; chưa có test callback trễ |
| D08 | Hai switch đồng thời | PASS | `SWITCH_IN_PROGRESS`; trong drain mọi thao tác mới bị `SESSION_DRAINING` (test-template-refresh, kiểm đột biến) |
| D09 | Crash trước/sau commit | N/A (một phần) | Đổi công ty không ghi dữ liệu nên không có commit riêng; các giao dịch ghi (tạo/gỡ/đăng ký lại hồ sơ, gia hạn) có journal và test crash từng pha (test-journal, test-renewal, test-workspaces) |
| D10 | Close lỗi | PASS (mức main) | `relaunchInto` bắt lỗi: không mở công ty khác, ghi audit bản cài, báo `RELAUNCH_FAILED`, phiên đã đóng (fail closed) — test-template-refresh. Không thể gây lỗi đóng thật trên Electron |
| D11 | Logout/expiry/update/quit | PARTIAL | Thoát có gate (before-quit, test-template-refresh); hết hạn khóa phiên (test-template-refresh); update không áp dụng |
| D12 | A→B→C→A | PASS | `app/tests/e2e-three-companies.mjs` (Electron thật) |

## Sổ blocker (HAK_BLOCKER_RESOLUTION) — mỗi blocker: loại, người chịu trách nhiệm, bằng chứng, hành động tiếp theo, điều kiện đóng
| ID | Loại | Phụ thuộc bị chặn | Người chịu trách nhiệm | Bằng chứng đã có (SHA `4f91cfe`) | Hành động tiếp theo | Điều kiện đóng |
|---|---|---|---|---|---|---|
| B01 | ENVIRONMENT/POLICY | Nâng cấp **bộ cài production đã ký bằng khóa HAK thật** 2.6.1 → candidate (RC-59, W03); BC-30 đã có bằng chứng QA tương đương | Chủ sở hữu (cấp license thử O01); Agent đã chuẩn bị | Nguồn production xác minh trong CI: release `installer-v2.6.1-27.1`, SHA-256 `6f9f21f8…727de` khớp `SHA256SUMS.txt`, chưa ký, bản production từ chối lệnh QA (mã 2); `verify-production-source.ps1`; quy trình mục 9 `HUONG_DAN_CAI_THU.md`; `compare-backups.mjs` | Chủ sở hữu cấp giấy phép thử cho yêu cầu HAK4 từ máy thử; người kiểm chạy mục 9 | `compare-backups` trả "GIỐNG NHAU" trên dữ liệu thử; dữ liệu/tài khoản/giấy phép giữ |
| B02 | ENVIRONMENT | CredUI thật (W08), kiểm tay W01–W12 | Người kiểm Windows (O02) | Bảng W01–W12 với phần CI đã chứng minh (`E2E_3_CONG_TY.md` §11); `test-install-auth-credentials.ps1` | Người kiểm điền bảng W | Từng dòng PASS/FAIL có SHA/OS/hash |
| B03 | TECHNICAL | E2E đa công ty | Agent | **Đã đóng một phần**: E01–E06, E10 (RC1) trên Electron thật; E07 gia hạn đúng MST (test-renewal, chưa Electron thật), E08 mất ổ/crash (test-registry/journal, chưa Electron thật), E09 hai tiến trình (khóa file) | Thêm E07–E09 trên Electron thật | E01–E10 đạt đúng SHA |
| B04 | TECHNICAL | Task drain | Agent | Bảng D01–D12 ở trên | Hoàn thiện D04, D07, D09, D10 | D01–D12 đạt hoặc N/A có giải trình |
| B05 | POLICY | Recovery HAKR1 production | Chủ sở hữu (O04) | `HAK_RECOVERY_PROTOCOL_DRAFT_V1.1.md` (M0 inventory, M1–M4), threat model, vectors, prototype; HAKR1 chặn khỏi production | Chủ sở hữu duyệt D01–D15 và cutover | Phiếu O04 ký từng quyết định; R0–R6 |
| B06 | POLICY | Kiểm độc lập (KCS), G5 | Chủ repo chỉ định KCS (O06) | Review packet: ma trận, manifest, `docs/evidence/*`, bộ cài + hash | Chỉ định KCS | KCS ký đúng SHA |
| B07 | POLICY | Phiên bản 2.7.0 trên nhánh (README: không tự bump) | Chủ sở hữu (O05) | package.json 2.7.0, production 2.6.1; installer upgrade chạy đúng với 2.7.0 | Quyết định giữ 2.7.0 hay đặt lại 2.6.1 + hậu tố metadata | Quyết định O05 |
| B08 | ENVIRONMENT | Thiếu `gh release download` ngoài CI (proxy chặn artifact) | Agent | Mọi bước tải chạy trong CI; log là bằng chứng | — | — |


## Gói kiểm cho KCS độc lập (HAK_INDEPENDENT_REVIEW_STANDARD)
KCS lấy bản sạch đúng SHA (SHA mã và bộ cài: `BUILD_INFO.json`; ma trận: `HAK_ACCEPTANCE_MATRIX.md`). Không dựa vào lời khẳng định của Staff:
1. **Diff và phụ thuộc:** `git diff 4e994de...<SHA>` (base `main` = `4e994de`); danh sách tệp kèm blob SHA: `docs/evidence/SOURCE_INVENTORY.json`; 35 PR: `docs/evidence/PR_RECONCILIATION.json`. Phụ thuộc đổi: `cross-spawn` (lockfile) và `overrides.tar` (desktop-app).
2. **CI đúng SHA:** `gh api repos/saoluucvhak-pixel/HAK_BAOCAONGAY/commits/<SHA>/check-runs --jq '.check_runs[]|[.name,.conclusion,.id]'` — năm job: `build-test`, `desktop-security-tests`, `desktop-windows-tests`, `desktop-upgrade-tests`, `desktop-production-equivalent-upgrade`. Xem log từng test (PASS ghi nguyên văn). KCS có thể chạy lại bằng cách đẩy SHA lên nhánh của mình hoặc "Re-run all jobs".
3. **Chạy lại tại máy KCS (Linux/Windows có Node 22):** `cd app && npm ci && npm test`; `cd desktop-app && for f in tests/test-*.js; do node $f; done`; `node tests/test-recovery-protocol-draft.mjs`; `node tests/test-compare-backups.mjs`. Phần C#/Windows/Electron chỉ chạy trên runner Windows (CI) hoặc máy Windows.
4. **Kiểm đột biến (bắt buộc cho các sửa trọng yếu):** bỏ `authz.drain()`, `verifyBinding`, hoặc `if (!policy.qa) return RecoverPasswordLegacy` trong mã rồi chạy test liên quan: test phải đỏ.
5. **Bộ cài:** so SHA-256 với `BUILD_INFO.json`; artifact `BaoCaoNgay-installer` ở run ghi trong `BUILD_INFO.json` (cần quyền tải artifact); quét: bản production không có lệnh QA (`verify-production-source.ps1`, bước biên dịch production trong `desktop-windows-tests`).
6. **Kiểm tay:** W01–W12 (`E2E_3_CONG_TY.md` §11), nâng cấp bằng bộ cài production thật (mục 9 `HUONG_DAN_CAI_THU.md`); máy ảo: mục 10.
7. **Quy tắc:** ghi review ID, người kiểm, SHA, từng ca expected/actual, phát hiện P0/P1/P2; thiếu máy/quyền ghi BLOCKED, không tự duyệt. SHA đổi thì rà lại diff và chạy lại gate bị ảnh hưởng.
