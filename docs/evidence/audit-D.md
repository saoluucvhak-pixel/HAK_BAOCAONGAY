# Audit nhóm D — Recovery (RC): rà PARTIAL / NOT_RUN

Ngày rà: 2026-12-06. Ứng viên 2.7.1, nhánh nền `claude/acceptance-docs` (`0f35e35`).
Bằng chứng CI: run `47652994246`, SHA `33290a8`, kết luận `success`, 9/9 job xanh. `bbf27be` (test RC-26/27/44/29/34) là tổ tiên của `33290a8`, nên các test đó nằm trong run này.

Không sửa `HAK_ACCEPTANCE_MATRIX.md`. Không sửa test, không sửa `ci.yml` (xem mục "Nối CI"). Không push, không dispatch, không bật HAKR1 production, không đụng khóa riêng.

## Nguyên tắc áp dụng

1. Mọi test RC chạy bằng khóa thử, ở bản QA của CI (HAKR1/HAKRA1). Recovery production vẫn TẮT (`protocolApproved=false`), và `test-qa-prod-separation.mjs` cùng bước CI "QA command ... must not exist" (lệnh QA trả mã 2 ở bản production) giữ điều đó.
2. Theo cách hạ ngày 2026-12-06 với RC-48/RC-50 ("chỉ có khóa thử QA, Recovery production TẮT"), cột "đề xuất" tối đa là PARTIAL cho bằng chứng QA. Không hàng nào đề xuất PASS.
3. Hàng có assertion trực tiếp trên helper C# thật hoặc hộp thoại thật, đã xanh trên CI, được gắn nhãn **ứng viên PASS-QA**. Chủ dự án quyết định có chấp nhận chuẩn "PASS ở mức QA" hay không. Nếu chấp nhận thì áp dụng đồng nhất, kể cả các hàng đã PASS ngoài nhóm D (RC-10, RC-37, RC-39, RC-45, RC-56, RC-57).
4. Hàng phụ thuộc phía cấp phép/issuer hoặc quy trình con người chưa phê duyệt giữ PARTIAL kèm lý do.

## Nơi các test đã chạy xanh (run 47652994246 / `33290a8`)

| Test | Job (id) | Dòng PASS trong log |
|---|---|---|
| `desktop-app/tests/test-password-recovery.mjs` (helper C# QA thật, DPAPI, Windows) | desktop-upgrade-tests (146093014325), bước "Verify password recovery by license", 13:18:34 | "PASS: khôi phục Recovery V1.0 (HAKR1/HAKRA1, QA) ..." |
| `desktop-app/tests/test-recovery-qa-gaps.mjs` (RC-26/27/44) | cùng job, bước "Verify recovery clock rollback, clock loss and expired license (RC-26, RC-27, RC-44)", 13:19:52 | "PASS: Recovery QA bổ sung ... RC-26 ... RC-27 ... RC-44 ..." |
| `app/tests/windows-moiapp-recovery-csharp.mjs` | cùng job, 13:20:19 | "PASS: RC-57 ..." |
| `app/tests/windows-license-center-rc2-recovery.mjs` | cùng job, 13:20:35 và 13:20:58 | "PASS: RC-56/57 ...", "PASS: APP gọi cửa sổ đăng nhập → Quên mật khẩu → RC2 → APP đăng nhập lại ...", "PASS: APP Electron QA thật → ... giấy phép nguyên vẹn" |
| `desktop-app/tests/test-dialogs-ui.ps1` (UI Automation, hộp thoại thật; RC-29, RC-34) | cùng job, 13:21:08 → 13:21:41 | "RC-29a ...", "RC-34 ...", "RC-29b ...", "PASS: hộp thoại đăng nhập và khôi phục thật ..." |
| `desktop-app/tests/test-recovery-protocol-draft.mjs` (prototype Node, vector chéo) | desktop-windows-tests (146093013993), 13:06:50 | "PASS: prototype Recovery V1.0 ..." |
| `tests/test-license-admin-moiapp.mjs` (issuer chính thức) | build-test (146093014219), 13:13:11 | "PASS: issuer chính thức (MoiApp) ..." |

Chi tiết RC-26/27/29/34/44 trong log: bước `test-recovery-qa-gaps.mjs` chạy khoảng 78 giây và kết thúc PASS. Ba dòng log của `test-dialogs-ui.ps1` là "RC-29a: hủy ở cửa sổ khôi phục — quay lại đăng nhập, chưa cấp phiên, không đổi tài khoản, mật khẩu cũ còn dùng được", "RC-34: xác nhận mật khẩu không khớp — hộp thoại giữ nguyên với thông báo lỗi, không đổi tài khoản, không ghi RECOVERY_RESET_*" và "RC-29b: hủy sau khi đã xác minh phản hồi ...".

## Nối CI

Tất cả test RC nêu trên đã nối sẵn vào `.github/workflows/ci.yml`, job `desktop-upgrade-tests` (Windows). Các bước nằm ở dòng 294–299 (recovery, qa-gaps), 321–328 (MoiApp, RC2) và 339–341 (dialogs UI). Không cần thêm bước nào, nên `ci.yml` không đổi.

## Bảng kết quả

Ký hiệu cột "đề xuất": `PARTIAL` giữ nguyên. `PARTIAL (ứng viên PASS-QA)` nghĩa là đã có assertion trực tiếp, xanh trên CI, nhưng chỉ ở bản QA. `NOT_RUN→PARTIAL` là nâng một bậc.

| ID | Hiện tại | Đề xuất | Bằng chứng (assertion → tiêu chí) | Giới hạn |
|---|---|---|---|---|
| RC-01 | PARTIAL | PARTIAL | `prepare-reset-qa` (helper C#) tạo HAKR1; `issueGrant` của prototype Node phân tích và cấp thành công trong `test-password-recovery.mjs`. `windows-moiapp-recovery-csharp.mjs` (dòng 33–54): yêu cầu do C# tạo được HTML cấp phép chính thức phân tích và cấp HAKRA1. | Không có assertion riêng cho "parse" (ngầm qua việc cấp thành công). Khóa thử, production TẮT. Đề xuất bổ sung dòng MoiApp vào cột bằng chứng. |
| RC-03 | PARTIAL | PARTIAL (ứng viên PASS-QA) | `rejects(grantFor(wire, { key: wrongIssuer }), 'khóa lạ ký')` trên helper C# thật: mã bị từ chối, mật khẩu cũ giữ, không có dòng RESET. Vector C# `hakr1-vector-qa` từ chối chữ ký/payload sai. | Chỉ khóa thử. |
| RC-04 | PARTIAL | PARTIAL | Khóa lạ bị C# từ chối (như RC-03). `windows-license-center-rc2-recovery.mjs` dòng 87: verifier không ghim khóa RC2 từ chối phản hồi do RC2 ký. | Ca "kid sai" chỉ ở prototype Node. Khóa ghim production chưa dùng cho HAKR1 vì production TẮT. |
| RC-05 | PARTIAL | PARTIAL (ứng viên PASS-QA) | `docs/recovery-protocol-draft/vectors.json` có vector `wrongDomain` (chữ ký miền `hak-unlock-v4`); `hakr1-vector-qa` trong `test-password-recovery.mjs` (dòng đầu try) chạy trên C# thật, và `test-recovery-protocol-draft.mjs` kiểm `DOMAIN` ở Node. | Vector chỉ có một biến thể miền sai. |
| RC-06 | PARTIAL | PARTIAL | Prototype: `purpose` nằm trong payload ký và verifier so `PURPOSE`. C#: payload bị sửa → chữ ký sai; `HAKA4.` làm phản hồi bị từ chối. | Không có ca "sửa purpose rồi ký lại bằng khóa hợp lệ" trên C#. |
| RC-07 | PARTIAL | PARTIAL | C#: `rejects(good, 'phạm vi INSTALL_ADMIN kỳ vọng', undefined, 'INSTALL_ADMIN')` từ chối phản hồi COMPANY_ADMIN khi kỳ vọng phạm vi khác; payload bị sửa → từ chối. | Không có ca sửa scope rồi ký lại trên C#. |
| RC-08 | PARTIAL | PARTIAL | Hoán đổi ký tự đầu payload → từ chối (`payload bị sửa`); `windows-moiapp-recovery-csharp.mjs` dòng 62 `phản hồi bị sửa`. Prototype: REQUEST_HASH. | Chưa có assertion nhắm riêng requestId/requestHash trên C#. |
| RC-09 | PARTIAL | PARTIAL (ứng viên PASS-QA) | Vector C#: grant có chữ ký ĐÚNG nhưng payload có khoảng trắng bị từ chối (NOT_CANONICAL); `rejectCanonical` (khóa trùng, số thực, null, Unicode không NFC...) ở Node; `ExactKeys` trong `Hakr1.cs`. | Danh sách `rejectCanonical` chỉ chạy ở Node; phía C# chỉ có 4 grant sai trong vector. |
| RC-11 | PARTIAL | PARTIAL | Prototype `PRODUCT_MISMATCH` (`test-recovery-protocol-draft.mjs` mục 7). Issuer từ chối sản phẩm ngoài danh mục (`test-license-admin-moiapp.mjs`). | Không có test C# sai product: giữ PARTIAL. |
| RC-12 | PARTIAL | PARTIAL | Prototype `MACHINE_MISMATCH`. `test-password-recovery.mjs` không đổi máy. | Không có test C# sai machine binding; giữ PARTIAL. |
| RC-13 | PARTIAL | PARTIAL (ứng viên PASS-QA) | `rmSync(install-id.hak)` rồi `rejects(good, 'sai bản cài')` trên helper C# thật. | Chỉ khóa thử. |
| RC-14 | PARTIAL | PARTIAL (ứng viên PASS-QA) | `rejects(good, 'sai công ty', {HAK_COMPANY_ID:'co-khac'})` và `'sai cơ sở dữ liệu'` trên C#; vector có `scope.companyId`. | **Cột bằng chứng trong ma trận đã cũ**: `Hakr1.cs` (dòng 183–188, 281) đã dùng `companyId` riêng. Đề xuất sửa câu "chưa có companyId riêng". |
| RC-15 | PARTIAL | PARTIAL (ứng viên PASS-QA) | `rejects(good, 'sai MST', {HAK_QA_COMPANY_MST:'0401000002'})` (C#); thêm dòng 63 `windows-moiapp-recovery-csharp.mjs` và dòng 88 của RC2 `sai MST`. | Chỉ khóa thử. |
| RC-16 | PARTIAL | PARTIAL | Prototype `ACCOUNT_MISSING`; `Hakr1.cs` dòng 27/184/284 dùng `accountId` ổn định (UserId) và `AccountActive`. | **Ma trận đã cũ** ("chưa dùng accountId ổn định"). Chưa có test C# sai accountId trực tiếp. |
| RC-19 | PARTIAL | PARTIAL | Prototype `PRODUCT_MISMATCH`; issuer chỉ ký `baocaongay` cho HAKR1; RC2 dòng 112 từ chối APP chưa có adapter. | Chỉ có một app dùng HAKR1; không có app B để thử chéo. |
| RC-20 | PARTIAL | PARTIAL (ứng viên PASS-QA) | `rejects('HAKA4.' + signature, ...)` và `good.replace('HAKRA1.','HAKR1.')` trên helper C#; issuer từ chối HAK4 mang trường khôi phục (`test-license-admin-moiapp.mjs`). | Chỉ khóa thử. |
| RC-21 | PARTIAL | PARTIAL | `prepare(86400+600)` rồi `assert.throws(grantFor(old), REQUEST_EXPIRED|đã quá 24 giờ)` (issuer). `Hakr1.cs` dòng 42: `RequestTtl = 86400`. | **Ma trận đã cũ**: "pending 15 phút, lệch Master 24 giờ" — mã đã là 24 giờ. Phía C# chỉ kiểm hạn yêu cầu ở issuer; chưa có assertion C# từ chối yêu cầu hết hạn 24 giờ. |
| RC-22 | PARTIAL | PARTIAL (ứng viên PASS-QA) | `prepare(2000)` + `grantFor(wire, {now: now()-2000+10})` → `rejects(..., 'phản hồi hết hạn')` trên C# (phản hồi 15 phút đã qua). Prototype kiểm biên `RESPONSE_TTL_S + SKEW_S`. | Chỉ khóa thử. |
| RC-23 | PARTIAL | PARTIAL (ứng viên PASS-QA) | `rejects(companyGrant, 'dùng lại phản hồi đã tiêu thụ')` + không thêm dòng AUTHORIZED; mỗi điểm mất điện roll-forward kiểm `again.status != 0`; `windows-moiapp-recovery-csharp.mjs` dòng 68 và RC2 dòng 98. | Chỉ khóa thử. |
| RC-24 | PARTIAL | PARTIAL (ứng viên PASS-QA) | `rejects(staleGrant, 'yêu cầu đã bị thay bằng yêu cầu mới')` trên C# thật; `RC-27` dùng lại ca này sau khi mất file mốc. | Chỉ khóa thử. |
| RC-25 | PARTIAL | PARTIAL | Giao dịch thứ hai khi còn journal dở: `fails(accept-reset-qa, 'không bắt đầu giao dịch mới khi còn journal dở')` (C#); RC2: hai tab ký đồng thời → đúng một mã (`replies.length == 1`, dòng 178; phía issuer). | Chưa có hai tiến trình helper thật cùng submit một phản hồi. |
| RC-26 | NOT_RUN | **PARTIAL** (ứng viên PASS-QA) | `test-recovery-qa-gaps.mjs`: (a) mốc DPAPI thật đặt `now+2 ngày`: `prepare-reset-qa` thất bại, thông báo "Đồng hồ máy không đúng", không có file yêu cầu/pending/dòng CREATED, mốc không bị hạ; (b) `rejects(grant)` với lùi 2 ngày và 660 giây (vượt dung sai 10 phút): lỗi đồng hồ, chưa tới bước xác minh, không tính lần sai, `recover-reset-qa = none`; (c) chỉnh về trong dung sai (300 giây) thì đặt lại được và mốc không bao giờ bị hạ. CI xanh 13:19:52. | Khóa thử, helper QA. Chính sách ClockGuard chọn là "từ chối rồi tự hết khi đồng hồ đúng lại", không phải đường production. Không lùi đồng hồ hệ thống thật, chỉ chỉnh file mốc DPAPI. |
| RC-27 | NOT_RUN | **PARTIAL** (ứng viên PASS-QA) | Cùng file: (a) mất `clock.json` → `prepare` khởi tạo lại mốc ≈ giờ hiện tại và ghi `CLOCK_INITIALIZED`; (b) khi mất file: khóa lạ ký, phản hồi hết hạn, yêu cầu bị thay vẫn bị từ chối (không bypass); (c) file hỏng → `CLOCK_STATE_REPAIRED`, vẫn từ chối khóa lạ; (d) phản hồi hợp lệ vẫn dùng được. | Chính sách là "khởi tạo lại + audit" (chủ dự án 2026-12-01, TC-71), không phải fail-closed. Đúng tiêu chí "không bypass" ở mức các kiểm tra khác, nhưng chủ dự án cần xác nhận chính sách này đáp ứng "Không bypass". |
| RC-28 | PARTIAL | PARTIAL | `recover-reset-qa` sau mất điện ở 6 pha, hạn theo `expiresAt` (DPAPI), kiểm `none` khi chạy lại. | Chưa khởi động lại ứng dụng thật giữa hộp thoại. |
| RC-29 | NOT_RUN | **PARTIAL** (ứng viên PASS-QA) | `test-dialogs-ui.ps1` (UIA, hộp thoại thật): RC-29a hủy ở cửa sổ khôi phục → quay lại đăng nhập, tiến trình chưa thoát (chưa cấp phiên), hash `account.hakaccount` không đổi, không dòng `RECOVERY_RESET_*`, mật khẩu cũ vẫn đăng nhập ra vai trò admin; RC-29b hủy sau khi xác minh phản hồi HAKRA1 hợp lệ → tương tự. CI xanh 13:21:41. | Khóa thử; production TẮT. |
| RC-30 | PARTIAL | PARTIAL | Prototype `ACCOUNT_MISSING`; C# `session-check` của tài khoản không tồn tại trả 1 (là phiên, không phải phản hồi). | `IsActiveAdmin`/`AccountActive` của C# chưa có test phản hồi cho tài khoản đã xóa. |
| RC-31 | PARTIAL | PARTIAL (ứng viên PASS-QA) | `accept-reset-qa` thành công rồi `login-qa 'hak' 'New-password-2'` (C#); e2e RC2 → Electron QA thật: UIA reset → APP mở dữ liệu, `RECOVERY_RESET_COMMITTED` có trong `auth-audit.log`. | Khóa thử. |
| RC-32 | PARTIAL | PARTIAL (ứng viên PASS-QA) | `fails(login-qa HAK <mật khẩu cũ>)` sau mọi reset thành công (nhiều ca); `windows-moiapp-recovery-csharp.mjs` dòng 67; RC2 dòng 97. | Khóa thử. |
| RC-33 | PARTIAL | PARTIAL (ứng viên PASS-QA) | `accept(grant, 'short')` → thất bại, mật khẩu cũ giữ, số dòng AUTHORIZED không đổi. | Khóa thử; chỉ một quy tắc (quá ngắn). |
| RC-34 | NOT_RUN | **PARTIAL** (ứng viên PASS-QA) | `test-dialogs-ui.ps1`: nhập `Khop-mat-khau-12` / `Khac-mat-khau-34`, bấm "Đặt mật khẩu": hộp thoại giữ nguyên, có thông báo "Hai mật khẩu chưa khớp.", hash tài khoản không đổi, không dòng RESET, mật khẩu ô thứ nhất không có hiệu lực. CI xanh. | Khóa thử. |
| RC-35 | PARTIAL | PARTIAL (ứng viên PASS-QA) | Vòng mất điện `after-prepared/after-verified/after-staged` (mã 99): `recover-reset-qa = rolled_back`, mật khẩu cũ còn dùng được, dùng lại cùng phản hồi thành công. | Mất điện mô phỏng bằng `HAK_QA_CRASH_AT`, không phải ngắt điện thật. |
| RC-36 | PARTIAL | PARTIAL (ứng viên PASS-QA) | `after-committing/after-account/after-committed`: `rolled_forward`, mật khẩu mới có hiệu lực, cũ hết hiệu lực, phản hồi không dùng lại, đúng một dòng COMMITTED. | Như RC-35. |
| RC-38 | PARTIAL | PARTIAL | `mkdirSync(journalPath)` mô phỏng lỗi ghi: từ chối, credential giữ, không dòng AUTHORIZED. | Không phải đầy đĩa thật (ENOSPC); ca ENOSPC 21 biến thể ở `test-journal.js` thuộc journal STORAGE, không phải journal recovery. Giữ PARTIAL. |
| RC-40 | PARTIAL | PARTIAL | `test-password-recovery.mjs` có tài khoản `phu`, `khac`: sau reset tài khoản HAK, khóa tạm của `phu` còn nguyên, phiên của `khac` còn hiệu lực. | **Ma trận đã cũ** ("test C# chỉ một tài khoản"). Chưa có assertion đăng nhập lại bằng mật khẩu của tài khoản B sau reset; chỉ kiểm phiên (epoch) và khóa tạm. Đề xuất thêm một dòng `login-qa khac <mk>` trong test (chưa làm vì cấm viết lại test đã đạt). |
| RC-41 | PARTIAL | PARTIAL | `accept` với `HAK_QA_APPLY_DELAY_S=361` bị từ chối, credential giữ, yêu cầu chưa tiêu thụ; `=359` thì đặt lại được. UIA RC-29b: đã xác minh phản hồi nhưng hủy ở hộp mật khẩu mới thì không có phiên. | Khóa thử. |
| RC-42 | PARTIAL | PARTIAL | `test-authz.js` (kênh mặc định từ chối) và `test-trusted-surface.js` xanh ở `desktop-windows-tests`. | Chưa có test gọi IPC khôi phục trực tiếp từ renderer trên Electron thật. |
| RC-43 | PARTIAL | PARTIAL | Như RC-42. | Như RC-42. |
| RC-44 | NOT_RUN | **PARTIAL** (ứng viên PASS-QA) | `test-recovery-qa-gaps.mjs`: cài `.haksetup` 60 giây, chờ hết hạn thật; đường production (`HAK_QA_COMPANY_MST=''`, MST lấy từ giấy phép): không tạo yêu cầu mới ("hết hạn"), không đặt lại bằng phản hồi hợp lệ, mật khẩu cũ giữ, không dòng RESET, SHA-256 `license.haklic` không đổi. Đối chứng: cùng phản hồi dùng ở đường QA đổi được mật khẩu nhưng giấy phép nguyên byte, `check` và `expiry` vẫn báo hết hạn (không gia hạn/bypass). | Khóa thử. Ở đường QA (ghi đè MST) reset vẫn chạy khi giấy phép hết hạn: đây là đối chứng của test, không phải hành vi production. |
| RC-46 | PARTIAL | PARTIAL | `test-password-recovery.mjs` khối "Thu hồi phiên": `session-check` phiên cũ của tài khoản đích → 1 sau reset, phiên tài khoản khác còn 0, epoch mới. Bổ sung cho TC-55: ca APP→Quên mật khẩu→RC2→APP (mật khẩu cũ bị từ chối, mật khẩu mới vào APP). | Thu hồi kiểm ở mức helper (`session-check`/epoch), không phải đóng cửa sổ báo cáo đang mở trên Electron. |
| RC-48 | PARTIAL | PARTIAL | `account-mode` trước/sau reset bằng `account`; RC2 `mode.mode == 'account'`. | Đã hạ PARTIAL ngày 2026-12-06; giữ. Khóa thử. |
| RC-49 | PARTIAL | PARTIAL | RC2/Electron QA: `assert.deepEqual(readFileSync(license), licenseBefore)` (giấy phép thật ký bằng khóa QA nguyên byte); RC-44 kiểm SHA-256 giấy phép. | **Ma trận đã cũ** ("chưa có test C# với giấy phép thật"). Giấy phép là giấy phép QA, không phải giấy phép HAK production. |
| RC-50 | PARTIAL | PARTIAL | Marker `rc-marker-company.json` và `license.haklic` có băm không đổi; RC2: `config.TenCty`/`MST` giữ nguyên. | Đã hạ PARTIAL; giữ. Chỉ khóa thử và dữ liệu mẫu nhỏ, không so sánh dữ liệu nghiệp vụ lớn. |
| RC-51 | PARTIAL | PARTIAL | `test-license-admin-moiapp.mjs` (build-test) và RC2 `RC-56` (APP chưa có adapter bị từ chối). | Phụ thuộc phía issuer (License Center); không có quy trình đăng ký sản phẩm chính thức được phê duyệt. |
| RC-52 | PARTIAL | PARTIAL | RC2 dòng 144: chưa xác minh người yêu cầu → `#rqReply` rỗng, sổ không đổi; `test-license-admin-moiapp.mjs`. | Chưa có quy trình xác minh phía con người được phê duyệt; phụ thuộc issuer. |
| RC-53 | PARTIAL | PARTIAL | RC2 dòng 138–139: sai mật khẩu kho khóa → không có mã, sổ không đổi; MoiApp bắt nhập lại mật khẩu khóa. | Phụ thuộc issuer; test phía HTML cấp phép. |
| RC-54 | PARTIAL | PARTIAL | RC2 dòng 148–150: giả lập lỗi ghi sổ → không trả mã, sổ không đổi; dòng 155 sổ hỏng → từ chối. Đã chạy xanh trên Windows (Edge) ở run này. | Phụ thuộc issuer (RC2) và dùng lỗi ghi `localStorage` giả lập. Ma trận (SHA `4dc5968`) có thể cập nhật sang run `47652994246`/`33290a8`; vẫn PARTIAL vì là issuer. |
| RC-55 | PARTIAL | PARTIAL | `windows-license-center-rc1`: activation hợp lệ, sai máy, sai khóa, setup bị sửa, hết hạn, sản phẩm ngoài danh mục đều PASS; `test-license-admin-moiapp.mjs`/`test-license-admin.mjs`. | Không có tệp golden bất biến cho HAK4/HAKA4/.haksetup; chỉ là kiểm hành vi. |
| RC-58 | PARTIAL | PARTIAL | Bước CI "QA command ... must not exist" trên bản production: mọi lệnh QA trả mã 2, kể cả khi đặt `HAK_QA_RECOVERY_PUBLIC_KEY`; `test-qa-prod-separation.mjs`; `test-repo-secrets.mjs` quét khóa riêng trong repo. | Chưa quét EXE/artifact production tìm khóa thử hoặc khóa công khai QA. |
| RC-60 | PARTIAL | PARTIAL | Run `47652994246` trên `33290a8`: 9/9 job `success`. | Các app khác ngoài phạm vi repo này; bằng chứng đúng SHA chỉ cho Báo cáo ngày. |

## Tóm tắt đề xuất

- Nâng NOT_RUN → PARTIAL: RC-26, RC-27, RC-29, RC-34, RC-44 (đủ assertion trực tiếp, xanh trên CI, nhưng chỉ khóa thử và production TẮT). Không đề xuất PASS.
- Ứng viên PASS-QA nếu chủ dự án chấp nhận chuẩn QA: RC-03, 05, 09, 13, 14, 15, 20, 22, 23, 24, 26, 27, 29, 31, 32, 33, 34, 35, 36, 44.
- Giữ PARTIAL vì thiếu assertion trực tiếp (khoảng trống cần test mới): RC-06, 07, 08 (sửa rồi ký lại trên C#), RC-11, 12 (sai product/machine trên C#), RC-16, 30 (sai/xóa accountId trên C#), RC-21 (C# từ chối yêu cầu quá 24 giờ), RC-25 (hai tiến trình thật), RC-28 (khởi động lại app), RC-38 (đầy đĩa thật), RC-40 (đăng nhập lại tài khoản B), RC-42/43 (IPC thật), RC-58 (quét artifact).
- Giữ PARTIAL vì phụ thuộc phía cấp phép/issuer hoặc quy trình chưa phê duyệt: RC-19, 51, 52, 53, 54, 55.
- Cột bằng chứng trong ma trận đã cũ so với mã/test (cần sửa chữ, không đổi trạng thái): RC-14 (đã có `companyId`), RC-16 (đã có `accountId` ổn định), RC-21 (TTL yêu cầu 24 giờ), RC-40 (đã có hai tài khoản), RC-49 (giấy phép QA thật), RC-54 (SHA bằng chứng mới), RC-01/02/57 (đã có HTML MoiApp → C#).
- Quan sát ngoài nhóm D: nếu áp dụng nguyên tắc 2 thì các hàng PASS bằng khóa thử (RC-10, 37, 39, 45, 56, 57) không nhất quán với việc RC-48/50 bị hạ về PARTIAL; chủ dự án nên chọn một chuẩn.
