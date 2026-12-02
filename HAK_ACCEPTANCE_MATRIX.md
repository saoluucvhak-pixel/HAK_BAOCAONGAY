# HAK_ACCEPTANCE_MATRIX — Báo cáo ngày HAK (Chuẩn Group V3.3)

Bản điền từ HAK_APP_ACCEPTANCE_CHECKLIST V1.0. **Không phải chứng nhận nghiệm thu.**

Repo: saoluucvhak-pixel/HAK_BAOCAONGAY | Nhánh tích hợp: `main` | SHA mã (không kể commit tài liệu): `d8c56a4` (PR [#40](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/pull/40) đã gộp; CI 6 job xanh trên head `9398a4a` của PR) | Production hiện hành: V2.7.0, tag `installer-v2.7.0-44.1` (SHA-256 `3f37a64a…298c`, chưa ký Authenticode) | Môi trường: CI GitHub Actions (Ubuntu + Windows), Node 22.

## Quy ước trạng thái (đúng mức bằng chứng)
- **PASS**: yêu cầu của dòng được kiểm bằng test tự động đã chạy xanh trên CI (Windows hoặc Ubuntu) ở đúng mức yêu cầu mô tả. Không dùng mock thay cho E2E khi dòng đòi E2E.
- **PARTIAL**: có mã và test ở mức đơn vị/tích hợp (thường dùng Electron giả hoặc helper giả), nhưng kịch bản đầy đủ (E2E, giao diện, thử tay) chưa chạy hoặc còn giới hạn; lý do ghi ở cột bằng chứng.
- **BLOCKED**: cần quyết định/protocol chưa được duyệt. **FAIL**: sai lệch đã biết. **NOT_RUN**: chưa chạy/chưa khảo sát. **N/A**: không áp dụng, có lý do.
- "CI xanh" nghĩa là CẢ SÁU job `build-test`, `desktop-security-tests`, `desktop-windows-tests`, `desktop-upgrade-tests`, `desktop-production-equivalent-upgrade`, `desktop-production-mode-install` xanh trên đúng SHA. CI xanh KHÔNG đồng nghĩa G0–G5 đạt. Hộp thoại WinForms được điều khiển bằng UI Automation trên runner Windows; chưa có thử tay.
- Phần LC chia theo phạm vi: dòng thuộc **issuer/CapPhep** (kho khóa, sổ phát hành, danh mục) được ghi theo bằng chứng của issuer chính thức `HAK-CapPhep-MoiApp.html` (đã được chủ dự án chọn), không phải đã đạt.

> **Giao thức khôi phục mật khẩu:** HAKR1/HAKRA1 (`HAK_RECOVERY_PROTOCOL_SPEC_V1.0.md`) hoàn tất development/QA với khóa thử (C# verifier thật, HTML cấp phép chính thức, mất điện từng pha, một lần dùng, phạm vi COMPANY_ADMIN). **Production TẮT** (`policy.recovery=false`, cần `HAK_RECOVERY_ENABLE` + phê duyệt); production giữ khôi phục của 2.6.1. Install Admin dùng Windows Authentication, không có đường HAKR1. Danh mục kích hoạt: `docs/HAK_RECOVERY_ACTIVATION_CHECKLIST.md`.

## Gate
| Gate | Điều kiện | Trạng thái | Bằng chứng |
|---|---|---|---|
| G0 | Manifest, baseline, quyền hạn | PARTIAL | Manifest/tài liệu đã cập nhật theo SHA `d8c56a4` (vòng 3); quyền merge PR #35/#37/#38/#39/#40 do chủ sở hữu cấp từng lần; quyền phát hành/ký chưa cấp. |
| G1 | Security/unit/integration/fault injection | PARTIAL | Unit/integration/fault injection: registry (đa tiến trình thật), restore journal (lỗi và mất điện từng pha, IndexedDB thật), task guard (Chromium thật), trusted surface, authz, backup manifest v2, recovery QA. Thiếu: đĩa đầy/mất ổ ở tầng hệ điều hành, hai tiến trình khôi phục cạnh tranh. |
| G2 | E2E thật và nghiệp vụ | PARTIAL | E2E Electron thật: 3 công ty A→B→C→A (drain, sao lưu chéo công ty), vai trò Single/Admin/Entry/View (đăng nhập thật), UIA Launcher (tìm kiếm, hiển thị hạn/chế độ, hành động). Thiếu: hết hạn giữa phiên, tác vụ IndexedDB/Worker/Excel đang chạy khi đổi công ty trên Electron, đối chiếu số liệu trước/sau nâng cấp từng dòng BC-30. |
| G3 | Bộ cài, upgrade, QA/production | PARTIAL | Nâng cấp thật từ 1.0.0 và từ nguồn 2.6.1 production-mode (khóa thử), cập nhật giữ giấy phép (băm không đổi), cài lại/gỡ giữ dữ liệu, kiểm hash bộ cài 2.7.0 đã công bố. BLOCKED: nâng cấp từ bộ cài 2.7.0 thật cần phê duyệt ký bằng khóa HAK chính thức (TC-66, RC-59). Chưa: Repair, cập nhật khi đang ghi dữ liệu, cài gián đoạn/rollback. |
| G4 | Full CI đúng SHA và không blocker | PARTIAL | CI 6 job xanh trên head PR #40; còn BLOCKED TC-66/RC-59 (ngoài môi trường) và nhiều dòng PARTIAL/NOT_RUN ghi rõ điều kiện đóng ở từng dòng. |
| G5 | Quyền merge và kiểm tra main | NOT_RUN | Cần KCS độc lập (không có; chỉ có code review và test tự động bổ sung — không phải KCS độc lập) và quyền phát hành/ký riêng chưa được cấp. |

## Tổng kết số liệu (cập nhật theo SHA `d8c56a4` — main sau PR #40)
- TC (72): PASS 26, PARTIAL 37, BLOCKED 1, NOT_RUN 3, N/A 5
- LC (48): PASS 10, PARTIAL 24, NOT_RUN 9, N/A 5
- BC (30): PARTIAL 27, NOT_RUN 3
- RC (60, Recovery — dùng chung bằng chứng, không đếm trùng): PASS 2, PARTIAL 39, BLOCKED 1, NOT_RUN 15, N/A 3
- Tổng 210 tiêu chí: PASS 38, PARTIAL 127, BLOCKED 2, NOT_RUN 30, N/A 13 (trước vòng này: PASS 23, PARTIAL 126, NOT_RUN 31, BLOCKED 17, N/A 13).
- BLOCKED còn lại là blocker NGOÀI môi trường (cần phê duyệt ký bằng khóa HAK chính thức cho máy thử), không phải quyết định production hay lỗi kỹ thuật. Các dòng Recovery trước đây BLOCKED vì "chờ phê duyệt giao thức" nay được tách: bằng chứng kỹ thuật QA (khóa thử) ghi PASS/PARTIAL; việc BẬT Recovery ở production là quyết định phát hành riêng (đang TẮT).
- APP: PARTIAL 1

## TC — ứng dụng
| ID | Tình huống | Trạng thái | Bằng chứng / lý do |
|---|---|---|---|
| TC-01 | 3 công ty, mở tuần tự: DB, auth, backup, audit, cache riêng | PASS | E2E Electron thật + helper C# thật + 3 giấy phép (khóa giả lập) trên Windows CI `6cbca8c` (`app/tests/e2e-three-companies.mjs`): A→B→C→A, mỗi công ty userData/sessionData/giấy phép/Local Storage/IndexedDB riêng, cấu hình đúng giấy phép; backup/audit/auth riêng được kiểm ở test-workspaces/test-company-change. Chưa thử tay. |
| TC-02 | HAKA4 A nạp B: Từ chối, license cũ nguyên vẹn | PARTIAL | Phản hồi gắn với yêu cầu đang chờ; CI cài đặt thật từ chối thiếu/sai/bị sửa phản hồi (windows-installer-upgrade.mjs). Chưa có ca "A nạp B" riêng. |
| TC-03 | MST 13 số và 10-3 trùng: DUPLICATE_MST; input sai bị từ chối | PASS | test-registry.js (chuẩn hóa 10/10-3/13, DUPLICATE_MST kể cả tombstone, INVALID_MST), CI Windows. |
| TC-04 | License A hết hạn: A bị khóa nghiệp vụ, B/C bình thường | PARTIAL | Giấy phép theo từng công ty; khóa phiên khi hết hạn (test-template-refresh, Electron giả). Chưa E2E. |
| TC-05 | Lùi clock A rồi mở B; migration clock: Phát hiện theo policy, không reset mốc | PARTIAL | ClockGuard (mốc chung mọi hồ sơ, ClockGuardTests trên CI Windows). Chưa E2E; xóa file mốc không phát hiện được (đã được chủ dự án chấp nhận). |
| TC-06 | Gia hạn khác MST/product: Từ chối trước ghi | PARTIAL | assertCompatible trước applyProfile (MST_MISMATCH, test-registry/test-template-refresh); product do trợ giúp C# kiểm. |
| TC-07 | Hủy/lỗi gia hạn: Giữ license và dữ liệu cũ | PARTIAL | test-renewal.js + test-template-refresh.js (commit-change lỗi → FAILED, giữ giấy phép cũ). Helper C# trong test là giả. |
| TC-08 | Update/repair thông thường: Giữ ID/license nếu policy cho phép | PARTIAL | CI nâng cấp cài đè giữ userData, cấu hình, số liệu, license (desktop-upgrade-tests). Nâng cấp từ nguồn 2.6.1 (QA tương đương) giữ dữ liệu/license/cấu hình, so sao lưu toàn bộ GIỐNG NHAU (job `desktop-production-equivalent-upgrade`, CI `bb6fc52`). Chưa chạy repair riêng. |
| TC-09 | IPC/native gọi thẳng bằng entry/view: Default deny và audit | PASS | authz.js (ma trận §08) + guard cho mọi kênh IPC; test-authz.js, test-template-refresh.js; audit PERMISSION_DENIED. |
| TC-10 | Disable/xóa/hạ quyền admin cuối: LAST_ADMIN_PROTECTED | PASS | AccountStore v2: Version2Tests (kể cả hai tiến trình đồng thời), CI Windows. |
| TC-11 | Restore khác MST: Từ chối; DB không đổi | PARTIAL | backup-folder.js manifest + cổng chọn file (test-backup-binding, test-restore-gate Chromium thật). Electron thật (CI `1665f07`, `app/tests/e2e-three-companies.mjs`): bản sao lưu có manifest của công ty A bị chặn khi khôi phục vào B (khác MST/databaseId), dữ liệu B không đổi; khôi phục đúng A được chấp nhận. |
| TC-12 | Restore khác product: Từ chối; DB không đổi | PARTIAL | Như TC-11 (PRODUCT_MISMATCH ở test-backup-binding); chưa có ca khác product trên Electron thật (cần bản sao lưu của app khác). |
| TC-13 | Crash từng pha migration: Resume/rollback nhất quán | PARTIAL | Journal cho tạo/gỡ/đăng ký lại hồ sơ (test-journal). Migration registry v1→v2 idempotent nhưng không có journal riêng (giữ nguyên file v1). |
| TC-14 | Crash từng pha renewal: Không mở trạng thái nửa commit | PASS | test-renewal.js: crash ở từng pha, giấy phép thật quyết định tiến/lùi, có đối chứng; CI Windows. |
| TC-15 | Migration lặp lại: Không trùng hồ sơ/record | PASS | test-registry.js (migration v1 lặp, MST sai/trùng vào recovery), test-journal (replay). |
| TC-16 | Switch khi backup/OCR/import/sync: Drain/hủy an toàn, không lẫn context | PARTIAL | Sổ tác vụ cho mọi IPC; đổi công ty chờ drain, hết hạn thì hỏi chờ/hủy, không ép dừng; Electron thật D06 với tác vụ helper thật (CI `4f91cfe`, `e2e-three-companies.mjs`); test-template-refresh (D03/D05/D06/D08/D11). Chưa D04 (backup/restore đang commit) và import Sheets dài thật. |
| TC-17 | Form chưa lưu: Lưu/Bỏ/Hủy đúng lựa chọn | PARTIAL | Electron thật: gõ phím thật vào biểu mẫu khoản vay → đổi công ty hỏi, 'Ở lại' giữ dữ liệu đang nhập (CI `4f91cfe`); 'Bỏ thay đổi' ở test-template-refresh. Không có 'Lưu' tự động. |
| TC-18 | Rút ổ dữ liệu ngoài: Khóa ghi; không tạo DB trắng | PARTIAL | Hồ sơ mất kết nối bị đánh dấu missing; main không tự tạo thư mục trắng (test-template-refresh, có đối chứng). Chưa thử rút ổ thật. |
| TC-19 | Hết dung lượng khi backup/move/restore: Giữ nguồn và backup tốt | PARTIAL | Sao lưu không ghi đè, ghi tạm rồi đưa vào (writeNew), dọn file tạm. Chưa có test hết dung lượng. |
| TC-20 | Path chồng lấn giữa hồ sơ: Từ chối; default backup cùng profile hợp lệ | PASS | registry.validateDir/checkBackupFolder dùng cho thư mục dữ liệu, sao lưu và xuất kiểm lâm; kiểm khi chọn và kiểm lại trước khi ghi (test-registry, test-backup-binding, test-forestry-export-folder), CI Windows. |
| TC-21 | Traversal/junction/symlink/UNC/case: Chặn vượt phạm vi | PARTIAL | Chặn "..", UNC (dữ liệu), symlink (kể cả treo); UNC cho sao lưu. Chưa thử junction và phân biệt hoa/thường trên Windows thật. |
| TC-22 | Gỡ hồ sơ nội bộ/ngoài: Dữ liệu, auth, backup được giữ | PARTIAL | removeCompany (tombstone, không xóa dữ liệu) có test; chưa có giao diện gỡ hồ sơ. |
| TC-23 | Đăng ký lại tombstone: Đúng identity, không reset auth | PARTIAL | reattachCompany có test (giữ databaseId); chưa có giao diện. |
| TC-24 | Browser storage/temp/drafts: Không đọc nhầm hồ sơ | PARTIAL | E2E `6cbca8c` chứng minh Local Storage và IndexedDB của công ty này không thấy ở công ty khác và còn nguyên khi quay lại. Chưa kiểm temp/drafts và OAuth. |
| TC-25 | Google Sheets/OAuth: Không sync sai spreadsheet/context | PARTIAL | Link Sheets lấy từ giấy phép của từng hồ sơ, kiểm URL ở main; không có OAuth. Chưa E2E nhiều công ty. |
| TC-26 | Excel template A/B: Mapping/default tách biệt nếu áp dụng | NOT_RUN | Chưa khảo sát tính áp dụng. |
| TC-27 | Build NSIS -WX: Không lỗi/cảnh báo nếu dùng NSIS | NOT_RUN | Dùng electron-builder; chưa kiểm cờ cảnh báo NSIS. |
| TC-28 | Silent install/argv/log: Không lộ credential, không bypass setup | PARTIAL | Mật khẩu không đi qua argv ở bản phát hành (lệnh QA chỉ có trong bản dựng CI); install-auth chỉ nhận mục đích trong danh sách. Chưa quét log bộ cài. |
| TC-29 | Regression nghiệp vụ: Baseline và test mới đạt; tổng số liệu khớp | PASS | build-test: 60/60 test web (export golden, UI, báo cáo...), CI Windows/Ubuntu xanh trên SHA. |
| TC-30 | Windows sạch: new/update/uninstall/reinstall: Dữ liệu giữ, license theo policy | PARTIAL | Job `desktop-production-mode-install` (CI `3c01900`, `desktop-app/tests/test-production-install.ps1`): bộ cài PRODUCTION-MODE (policy.qa=false, không lệnh QA, khóa ghim là khóa thử của CI) cài mới bằng cửa sổ kích hoạt HAK + trình cài NSIS thật qua UI Automation, giấy phép hợp lệ; gỡ cài đặt xóa ứng dụng và giữ nguyên giấy phép/dữ liệu; cài lại cần phê duyệt mới. Chưa ký Authenticode. CI (7f099ae, bộ cài thật) cài mới + nâng cấp + gỡ cài đặt giữ nguyên dữ liệu và giấy phép. Chưa có cài lại sau gỡ (chính sách kích hoạt chờ quyết định). |
| TC-31 | Launcher chưa auth, entry thao tác license: Từ chối mutation | PASS | Thao tác license cần quyền + xác thực (authz). Màn chọn công ty (C#) chưa có xác thực riêng. Vòng 3: `e2e-roles.mjs` (Electron thật): Entry/View bị từ chối openConfig, đổi thư mục, khôi phục, quản lý tài khoản, nhập/xuất khóa sao lưu; `test-trusted-surface.js`: mọi kênh IPC được guard, Launcher chỉ hành động cấp bản cài sau Install Admin. |
| TC-32 | Single và chuyển account mode: Step-up; không có đường bypass | PARTIAL | AccountStore (Enable/Disable cần xác thực) + authz step-up; hộp thoại đăng nhập và CredUI thật điều khiển bằng UI Automation (`test-dialogs-ui.ps1`, `test-credui.ps1`, CI `2645cfd`). Chưa thử tay. |
| TC-33 | Reset mật khẩu A bằng recovery B: Từ chối; không đổi mode | PARTIAL | Yêu cầu khôi phục gắn scope = tài khoản đích và verifier C# so khớp scope. Chưa có test C# với hai tài khoản quản trị (CLI QA chỉ tạo yêu cầu cho một tài khoản). [Production: HAKR1 TẮT theo quyết định phát hành (không phải lỗi kỹ thuật); bằng chứng ở mức QA với khóa thử.] Phản hồi gắn accountId; prototype từ chối tài khoản khác (`test-recovery-protocol-draft.mjs`); chưa có test C# với hai tài khoản quản trị. |
| TC-34 | Gói backup hỏng/traversal/schema mới: Từ chối trước swap | PARTIAL | Manifest, hash, kích thước, schema, tên file (test-backup-binding). Chưa có restore theo giai đoạn staging/snapshot. |
| TC-35 | DB cùng MST khác databaseId: Xác nhận admin trước thay thế | PASS | Hộp thoại xác nhận thay thế, mặc định Hủy (test-backup-binding; hộp thoại được mô phỏng). |
| TC-36 | DB chưa rõ binding: Recovery, không tự gán MST | PARTIAL | Hồ sơ legacy ở bindingState "unverified", MST sai vào recovery_required (test-registry). Chưa có giao diện recovery. |
| TC-37 | Move qua volume, crash giữa copy: Nguồn còn nguyên; registry nhất quán | N/A | App chưa có chức năng di chuyển dữ liệu. |
| TC-38 | Hai tiến trình truy cập cùng DB: Chặn ghi đồng thời ngoài policy | PARTIAL | Khóa một phiên bản (single instance) + khóa file registry/tài khoản/mốc đồng hồ. Chưa có khóa OS theo dữ liệu từng hồ sơ. |
| TC-39 | Registry hỏng hoặc lockout file lỗi: Recovery/fail closed, không reset âm thầm | PASS | Registry: LKG, RECOVERY_REQUIRED, không ghi đè (test-registry); tài khoản: lỗi có hướng dẫn, không reset âm thầm (AccountStoreTests). |
| TC-40 | Sửa trường khóa bằng import/UI/IPC: Từ chối hoặc sync theo mode, audit | PARTIAL | Cấu hình công ty chỉ ghi từ giấy phép ở main, không có IPC ghi cấu hình (test-template-refresh). Chưa có audit LOCKED_FIELD_RESET. |
| TC-41 | License optional rỗng/required thiếu: Optional mở khóa đúng; required kiểm tra policy | PARTIAL | Kiểm bắt buộc/tùy chọn ở main và C# (test-template-refresh). Chưa có ma trận đầy đủ. |
| TC-42 | Downgrade schema không hỗ trợ: Chặn ghi, hướng dẫn recovery | PASS | Registry SCHEMA_INCOMPATIBLE, tài khoản phiên bản lạ, backup schema mới hơn (test-registry, AccountStoreTests, test-backup-binding). |
| TC-43 | Worker timeout khi switch: Không ép thoát/không báo thành công | PASS | Electron thật: drain hết hạn → hỏi → Hủy; không báo thành công, không ép thoát, tác vụ không bị dừng (CI `4f91cfe`). |
| TC-44 | Quản trị bản cài không có admin hồ sơ: Không truy cập nghiệp vụ công ty | PASS | Xác thực bản cài (Windows) chỉ cấp phép thao tác cấp bản cài, không mở dữ liệu; chưa có danh tính Install Admin tách riêng. CredUI thật: đúng → cấp quyền hẹp, sai/hủy → không (`test-credui.ps1`). Vòng 3: `test-trusted-surface.js` — Install Admin chỉ xác thực thao tác: không mở phiên, không cấp quyền đọc/ghi dữ liệu công ty; admin công ty không mặc nhiên là Install Admin. |
| TC-45 | Khác MST đối tác trên phiếu cân: Nhập hợp lệ trong context; không nhầm owner binding | PARTIAL | Có test tĩnh (CI 7f099ae) chứng minh MST chủ không dùng để đối chiếu phiếu cân. Chưa có test nhập phiếu cân khác MST end-to-end. |
| TC-46 | Backup auth/clock/license từ gói nghiệp vụ: Không ghi đè trạng thái bảo mật | PASS | test-security-config.js (CI Windows): khóa sao lưu của app không chứa giấy phép/tài khoản/đồng hồ/token; khôi phục chỉ ghi qua storageService.importAll; thư mục sao lưu không đụng tệp bảo mật. |
| TC-47 | License hết hạn giữa phiên: Dừng ghi mới và đóng giao dịch an toàn | PARTIAL | Kiểm định kỳ 5 phút, khóa ghi + hạn chế quyền (test-template-refresh, Electron giả). Chưa hoàn tất/rollback tác vụ nền. |
| TC-48 | Fault injection registry commit, audit fail: Không mất dữ liệu; journal phục hồi | PASS | test-journal (crash từng pha), test-registry (atomic/LKG), test-authz (audit bắt buộc không ghi được thì không chạy). |
| TC-49 | Quên mật khẩu admin hồ sơ, recovery CapPhep hợp lệ: Đặt mật khẩu mới không cần mật khẩu cũ; đăng nhập lại, dữ liệu giữ nguyên | PASS | Hộp thoại đăng nhập thật điều khiển bằng UI Automation trên Windows CI (bed7957): liên kết "Quên mật khẩu quản trị?" mở cửa sổ khôi phục, mã yêu cầu mang COMPANY_ADMIN_RESET; đặt lại hợp lệ qua helper QA (test-password-recovery). Chưa thử tay, chưa nạp file do MoiApp tạo vào HAK-License.exe. [Production: HAKR1 TẮT theo quyết định phát hành (không phải lỗi kỹ thuật); bằng chứng ở mức QA với khóa thử.] Vòng 3 (QA, khóa thử): HTML cấp phép chính thức → HAKRA1 → verifier C# thật đặt lại mật khẩu (`windows-moiapp-recovery-csharp.mjs`), dữ liệu/license giữ nguyên (`test-password-recovery.mjs`). |
| TC-50 | Quên mật khẩu quản trị bản cài: Recovery đúng phạm vi; không cấp quyền nghiệp vụ công ty | N/A | Install Admin của Báo cáo ngày xác thực bằng tài khoản Windows (CredUI + LogonUser + SID); không có mật khẩu riêng để reset và không reset mật khẩu Windows qua issuer. Bằng chứng: không có liên kết/lệnh khôi phục Install Admin (test-dialogs-ui.ps1 mục 3, test-password-recovery.mjs: prepare-reset-qa install_admin thất bại), issuer từ chối install_admin (test-license-admin-moiapp.mjs), xác thực Windows thật (test-install-auth-credentials.ps1). Recovery Master §05/D13. |
| TC-51 | Recovery sai product/install/request/tài khoản hoặc phạm vi: Từ chối, không thay đổi auth | PARTIAL | CI Windows: sai yêu cầu, file sửa, khóa lạ, yêu cầu không có purpose khôi phục, quá 15 phút, tạo từ tương lai đều bị từ chối. Issuer (Chromium CI) từ chối purpose lạ, sai product, thiếu id/scope. Chưa có test C# riêng cho sai scope/tài khoản. [Production: HAKR1 TẮT theo quyết định phát hành (không phải lỗi kỹ thuật); bằng chứng ở mức QA với khóa thử.] C# từ chối sai MST/databaseId/công ty/bản cài/INSTALL_ADMIN; sai accountId mới được kiểm ở prototype Node, chưa ở C#. |
| TC-52 | Recovery hết hạn, giả mạo hoặc phát lại: Từ chối; mỗi yêu cầu chỉ dùng một lần | PASS | test-password-recovery.mjs chạy trên Windows CI (hết hạn, giả mạo, dùng lại). [Production: HAKR1 TẮT theo quyết định phát hành (không phải lỗi kỹ thuật); bằng chứng ở mức QA với khóa thử.] Vòng 3: hết hạn, giả mạo, dùng lại và phản hồi đã tiêu thụ đều bị từ chối trên Windows CI (`test-password-recovery.mjs`, `windows-moiapp-recovery-csharp.mjs`). |
| TC-53 | Hủy hoặc crash khi đặt mật khẩu mới: Phục hồi nhất quán; không mất tài khoản hoặc tái sử dụng phản hồi đã commit | PASS | Ghi audit trước khi đổi, ghi atomic. Chưa có test crash riêng. [Production: HAKR1 TẮT theo quyết định phát hành (không phải lỗi kỹ thuật); bằng chứng ở mức QA với khóa thử.] Vòng 3: `test-password-recovery.mjs` chèn mất điện ở từng pha journal (after-prepared/verified/staged/committing/account/committed): phục hồi đúng cũ hoặc hoàn tất, không dùng lại phản hồi đã commit. |
| TC-54 | Reset khi lockout hoặc license hết hạn: Reset hợp lệ; không bỏ qua kiểm tra license khi mở nghiệp vụ | PARTIAL | Reset xóa khóa tạm của tài khoản đích (AccountStoreTests); không bỏ qua kiểm tra license. [Production: HAKR1 TẮT theo quyết định phát hành (không phải lỗi kỹ thuật); bằng chứng ở mức QA với khóa thử.] Reset xóa khóa tạm của tài khoản đích (AccountStoreTests); không bỏ qua kiểm tra license. Chưa có test C# reset khi license hết hạn. |
| TC-55 | Reset thành công, phiên cũ và tài khoản khác: Thu hồi phiên đích; không đổi thông tin tài khoản khác | PARTIAL | Chỉ đổi hash tài khoản đích (AccountStoreTests). Phiên nằm trong tiến trình, reset xảy ra trước phiên. [Production: HAKR1 TẮT theo quyết định phát hành (không phải lỗi kỹ thuật); bằng chứng ở mức QA với khóa thử.] Chỉ đổi hash tài khoản đích (AccountStoreTests); phiên chưa tồn tại lúc reset nên thu hồi phiên chưa có kịch bản E2E riêng. |
| TC-56 | E2E app và CapPhep chính thức: Xác minh tương thích recovery; không có mật khẩu chung hoặc bypass | PASS | Issuer chính thức MoiApp đã vào repo; test Chromium CI chứng minh cấp HAK4→HAKA4 + .haksetup v4 mở được bằng khóa HAK (cùng giao thức C#). Chưa nạp file do chính MoiApp tạo vào HAK-License.exe (cần thử tay hoặc cầu nối CI). [Production: HAKR1 TẮT theo quyết định phát hành (không phải lỗi kỹ thuật); bằng chứng ở mức QA với khóa thử.] Cập nhật: License Center RC1 ↔ verifier C# thật bằng khóa giả lập PASS trên CI (test-license-center-rc1.mjs, xem LICENSE_PROTOCOL_COMPATIBILITY.md §4); chưa thử tay. Vòng 3 (QA, khóa thử): HTML cấp phép chính thức MoiApp tạo HAKRA1 → HAK-License.exe bản QA chấp nhận; sai MST/bị sửa/dùng lại bị từ chối; không có mật khẩu chung hay bypass. |
| TC-57 | Đọc DB lỗi, schema lạ hoặc MST sai trước Store/migrator: Không ghi/migrate; lỗi phân biệt; không tạo DB trắng | N/A | App không có DB engine; dữ liệu nằm trong trình duyệt nhúng. Tương đương: registry/tài khoản/sao lưu đọc có xác thực trước khi dùng (TC-39/42). |
| TC-58 | Crash đăng ký mới từng pha registry/license/settings: Khôi phục nhất quán; giữ dữ liệu nguồn và pending hợp lệ | PASS | test-journal: crash ở PREPARED..COMMITTED, rollback/roll-forward, tạo lại cùng MST sau rollback. |
| TC-59 | Migration license legacy, đích tồn tại, lỗi giữa copy và commit: Không ghi đè; giữ nguồn; xác minh bản sao trước commit | N/A | Không di chuyển license legacy: không gian mặc định giữ nguyên tại chỗ; tạo mới có kiểm hash và rollback (TC-58). |
| TC-60 | Hai submit đồng thời; đổi màn hoặc hủy giữa xác minh: Chỉ một giao dịch hợp lệ; không commit vào context khác | PASS | test-template-refresh.js: hai lần gia hạn đồng thời chỉ chạy một (có đối chứng); hủy giữa xác minh không commit; commit luôn vào hồ sơ đang mở của tiến trình (không đổi giữa chừng). |
| TC-61 | IPC gọi từ màn sai, iframe, session cũ hoặc đang drain: Default deny; không rò dữ liệu hoặc mutation | PASS | Kiểm nguồn/khung IPC + phiên thu hồi + DRAINING/restricted (test-authz, test-template-refresh); CSP cấm iframe/đối tượng/nguồn rộng và cửa sổ cô lập (test-security-config, có đối chứng). |
| TC-62 | Backup thành công, lỗi, hàng đợi nhiều tác vụ: Tuần tự; chỉ tail hiện tại xóa busy; thử lại và đổi công ty được | N/A | App desktop không có hàng đợi sao lưu; sao lưu do giao diện web thực hiện từng lần. |
| TC-63 | Crash trong migration account và lockout: Không clone credential; không tự reset; replay an toàn | PARTIAL | Ghi atomic dưới Mutex, nâng v1→v2 giữ .v1.bak (AccountStoreTests). Chưa có test crash. |
| TC-64 | Installer chạy đồng thời với app hoặc journal chưa commit: Cùng khóa hoặc từ chối; check-only không mutate | NOT_RUN | Chưa kiểm bộ cài khi app đang chạy. |
| TC-65 | A→B→C→A qua tiến trình mới, vai trò khác nhau: PID/context mới; dữ liệu, token, draft, backup, quyền độc lập | PARTIAL | Chưa có E2E nhiều công ty. Vòng 3: E2E A→B→C→A (`e2e-three-companies.mjs`) và E2E vai trò Single/Admin/Entry/View (`e2e-roles.mjs`) trên Electron thật; chưa chạy chuỗi A→B→C→A với vai trò khác nhau trong cùng kịch bản. |
| TC-66 | Nâng cấp bộ cài thực từ bản production liền trước: Dữ liệu, nghiệp vụ, license, account, cấu hình được bảo toàn | BLOCKED | CI nâng cấp từ bộ cài đã xuất bản 1.0.0 trên Windows thật (dữ liệu, số liệu, khoản vay, license, khôi phục). Chưa từ bản production gần nhất. Điều kiện đóng: bộ cài production 2.7.0 yêu cầu phê duyệt ký bằng khóa HAK chính thức ở bước kích hoạt, môi trường CI không có. Đã làm: tải artifact thật và kiểm SHA-256 `3f37a64a…298c`; nâng cấp thật từ 1.0.0 và từ nguồn 2.6.1/2.7.0 dựng bằng khóa thử (production-mode) giữ nguyên dữ liệu và giấy phép. |
| TC-67 | Gia hạn/reattach với admin bản cài nhưng thiếu admin hồ sơ: Từ chối; kiểm tra cả hai quyền theo ma trận | PARTIAL | Ma trận: gia hạn cần step-up admin (hoặc xác thực bản cài ở chế độ một người). Chưa có danh tính Install Admin tách riêng. |
| TC-68 | Journal hỏng/quá giới hạn/đường dẫn ngoài allowlist: Fail closed; không đọc ghi ngoài phạm vi; giữ bằng chứng | PASS | test-journal, test-renewal: journal hỏng, quá 64 KB, sai id, đường dẫn/session xấu → RECOVERY_REQUIRED, không đụng dữ liệu. |
| TC-69 | CI bị hủy, test timeout, thiếu artifact hoặc SHA khác: Không PASS; tái chạy đúng SHA, báo cáo đủ bằng chứng | PASS | Quy trình: mọi trạng thái trong tài liệu này gắn với SHA cụ thể; CI chạy lại đúng SHA khi lỗi (ví dụ run lỗi ở 33a7668 và d830a40 đã sửa và chạy lại). |
| TC-70 | Build QA và production: QA không thể phát hành; kiểm tra khóa ghim và không có bypass | PASS | CI Windows dựng helper theo chính sách KHÔNG-QA: mọi lệnh QA không tồn tại (mã 2), HAK_QA_INSTALL_AUTH không bỏ qua xác thực Windows; verify-fuses. Chưa quét artifact production hoàn chỉnh. Vòng 3: `test-qa-prod-separation.mjs` (khóa công khai chính thức, QA chỉ trong CI, mọi lệnh QA sau cổng policy.qa, không có HAK_LICENSE_QA trong workflow phát hành, cờ khôi phục mặc định tắt); bản production-mode đã cài từ chối mọi lệnh QA/HAKR1; hash bộ cài 2.7.0 đã công bố được kiểm trên CI. |
| TC-71 | Khôi phục snapshot cũ hoặc xóa clock trong hồ sơ đã cấp phép: Không tự coi lần đầu; recovery theo policy, nêu giới hạn offline | PARTIAL | Chủ dự án chọn: thiếu mốc → khởi tạo từ giờ hiện tại + audit (không phát hiện xóa file). Giới hạn offline đã ghi. |
| TC-72 | Nghiệp vụ đặc thù và import/export trước/sau nâng cấp: Kết quả, số liệu, template, quy tắc kỳ và định dạng được bảo toàn | PARTIAL | CI nâng cấp kiểm tổng số liệu và khoản vay trước/sau; golden export 36 file. Chưa kiểm mẫu in/template theo từng kỳ. |

## LC — cấp phép/issuer/verifier (theo phạm vi)
| ID | Tình huống | Trạng thái | Bằng chứng / lý do |
|---|---|---|---|
| LC-01 | V4 golden fixture: HAK4/HAKA4/.haksetup tương thích verifier cũ | PARTIAL | Giao thức không đổi; CI dùng luồng V4 thật với khóa QA. Chưa có fixture golden cố định trong repo. |
| LC-02 | Sai chữ ký, encoding, key, nonce, size: từ chối | PARTIAL | test-password-recovery (chữ ký, file sửa, khóa lạ), giới hạn kích thước file (ReadLimited). Chưa có ma trận đầy đủ. |
| LC-03 | Sai product/machine/request: không kích hoạt | PARTIAL | CI: máy khác (mã 31), phản hồi cho yêu cầu khác. Chưa có ca product riêng. |
| LC-04 | Product ngoài danh mục: không ký | PASS | test-license-admin-moiapp.mjs (CI 3d76086): app HAK ngoài danh mục (quan-ly-kho) bị từ chối, không lộ mã trả lời; app ngoài HAK bị từ chối. Danh mục hiện có 2 app: baocaongay, xuathang (cần bạn xác nhận danh mục đầy đủ). |
| LC-05 | MST 10/13 số, giữ zero đầu và canonical | PARTIAL | Phía app: chuẩn hóa MST trong registry (test-registry). Phía issuer: ngoài phạm vi repo. |
| LC-06 | Migration v1 trùng MST khác tên: không mất dữ liệu | PARTIAL | Registry v1→v2 giữ mọi hồ sơ, trùng/sai vào recovery (test-registry). Danh mục issuer: ngoài phạm vi. |
| LC-07 | MST sai/thiếu hoặc xung đột: cách ly, xử lý thủ công | PARTIAL | Như LC-06 (phía app). |
| LC-08 | Đổi tên cùng MST giữ lịch sử | PARTIAL | Tên hồ sơ cập nhật theo giấy phép, MST và dữ liệu giữ nguyên (upsertKnown). |
| LC-09 | Import lại không nhân bản; hỏng/oversize không ghi đè | NOT_RUN | Danh mục issuer: ngoài phạm vi. |
| LC-10 | Báo cáo ngày thiếu trường bắt buộc: từ chối | PARTIAL | validateCompanyConfig/ValidateCompany từ chối thiếu tên, PhieuCan, DNTT (test-template-refresh). Phía issuer chưa đánh giá. |
| LC-11 | Xuất hàng thiếu MaHS hoặc sai định dạng: từ chối | N/A | Sản phẩm này là Báo cáo ngày; yêu cầu MaHS của app Quản lý xuất hàng. |
| LC-12 | Google Sheets URL sai origin/path/gid: từ chối | PARTIAL | Kiểm URL ở main và C# (test-template-refresh: URL không phải Google Sheets bị từ chối). |
| LC-13 | Đúng hạn Việt Nam; ngày sai/quá khứ bị chặn | PARTIAL | Verifier kiểm expiresAt/issuedAt; múi giờ do issuer. |
| LC-14 | Gia hạn cùng MST giữ dữ liệu; khác MST bị chặn | PARTIAL | Cùng MST: renewal journal; khác MST: MST_MISMATCH hoặc tạo hồ sơ mới. Chưa E2E. |
| LC-15 | Hủy/lỗi update giữ license cũ | PARTIAL | Như TC-07. |
| LC-16 | Upgrade thông thường theo policy giữ license | PASS | Như TC-08 (CI nâng cấp). Vòng 3: cập nhật thông thường GIỮ nguyên giấy phép hợp lệ (băm tệp giấy phép không đổi) trong `windows-installer-upgrade.mjs`, `windows-production-equivalent-upgrade.mjs`, `test-production-install.ps1`; `keep-license` kiểm từng công ty (`test-keep-license.mjs`). |
| LC-17 | Cấp lại từng hồ sơ; lỗi một không chặn hồ sơ khác | PARTIAL | Giấy phép theo từng hồ sơ; chưa có luồng cấp lại hàng loạt. |
| LC-18 | Reset admin công ty thành công, không đổi license | PASS | Đặt lại qua yêu cầu có purpose, không đổi license (AccountStoreTests, test-password-recovery trên Windows CI 3d76086). Chưa thử tay. [Production: HAKR1 TẮT theo quyết định phát hành (không phải lỗi kỹ thuật); bằng chứng ở mức QA với khóa thử.] Vòng 3 (QA): reset không đổi license (`test-password-recovery.mjs`, AccountStoreTests). |
| LC-19 | Reset admin bản cài không mở dữ liệu công ty | N/A | Install Admin dùng Windows Authentication: không có reset Install Admin bằng HAKR1/issuer (xem TC-50). Mật khẩu Windows do Windows/IT quản lý. |
| LC-20 | Reset sai scope/MST/account/product/binding/request: từ chối | PARTIAL | Protocol có purpose/scope/id; verifier C# kiểm purpose+scope; issuer kiểm trường. CI chứng minh từ chối không purpose, quá hạn, tương lai, purpose lạ, sai product. Chưa có test riêng cho sai scope ở C#. [Production: HAKR1 TẮT theo quyết định phát hành (không phải lỗi kỹ thuật); bằng chứng ở mức QA với khóa thử.] C# từ chối sai MST/databaseId/công ty/bản cài/scope INSTALL_ADMIN/yêu cầu; sai accountId mới ở prototype Node. |
| LC-21 | Recovery hết hạn, giả mạo, phát lại: từ chối | PASS | test-password-recovery.mjs trên Windows CI. [Production: HAKR1 TẮT theo quyết định phát hành (không phải lỗi kỹ thuật); bằng chứng ở mức QA với khóa thử.] Vòng 3 (QA): `test-password-recovery.mjs` trên Windows CI. |
| LC-22 | Crash/hủy reset: trạng thái nhất quán | PASS | Như TC-53. [Production: HAKR1 TẮT theo quyết định phát hành (không phải lỗi kỹ thuật); bằng chứng ở mức QA với khóa thử.] Vòng 3 (QA): như TC-53. |
| LC-23 | Reset khi lockout/hết hạn: không bypass license | PARTIAL | Như TC-54. [Production: HAKR1 TẮT theo quyết định phát hành (không phải lỗi kỹ thuật); bằng chứng ở mức QA với khóa thử.] Như TC-54. |
| LC-24 | Reset thu hồi session đích, giữ tài khoản khác | PARTIAL | Như TC-55. [Production: HAKR1 TẮT theo quyết định phát hành (không phải lỗi kỹ thuật); bằng chứng ở mức QA với khóa thử.] Như TC-55. |
| LC-25 | Tự khóa, khóa tay, reload: cần xác thực lại | NOT_RUN | Thuộc công cụ issuer (kho khóa); ngoài phạm vi repo. |
| LC-26 | Re-auth cho reset/export vault/đổi password/batch | PARTIAL | Issuer bắt nhập lại mật khẩu khóa mỗi lần ký khôi phục (CI). Chưa áp dụng cho xuất vault, đổi mật khẩu, ký hàng loạt. |
| LC-27 | Đổi mật khẩu vault giữ fingerprint, password cũ không mở vault mới | NOT_RUN | Thuộc issuer. |
| LC-28 | Restore .hakkey cũ hợp lệ; sai pass/key/file lỗi bị chặn | NOT_RUN | Thuộc issuer. |
| LC-29 | Không sinh key mới âm thầm khi mất browser storage | NOT_RUN | Thuộc issuer. |
| LC-30 | Sổ phát hành có journal; lỗi ghi sổ không báo thành công | PARTIAL | Issuer có sổ phát hành (localStorage, tải HAK-SoPhatHanh.json, không chứa bí mật, chỉ ghi lần cấp thành công). Chưa là journal giao dịch; chưa test lỗi ghi sổ. |
| LC-31 | Nhiều tab/thao tác ký đồng thời không ghi đè lịch sử | NOT_RUN | Thuộc issuer. |
| LC-32 | Backup/restore danh mục không đổi key, không mất lịch sử | NOT_RUN | Thuộc issuer. |
| LC-33 | Log/export không lộ private material hoặc token; CSV an toàn | PARTIAL | Phía app: audit chỉ ghi trường cho phép, không ghi mật khẩu/token/nội dung giấy phép (test-authz). Phía issuer chưa đánh giá. |
| LC-34 | UI không thực thi nội dung nhập, không tải script mạng | PARTIAL | Phía app: CSP chặn script mạng; test-csp.mjs (build-test). Phía issuer chưa đánh giá. |
| LC-35 | Hết hạn một công ty không ảnh hưởng công ty khác | PARTIAL | Giấy phép và phiên theo từng hồ sơ. Chưa E2E. |
| LC-36 | Clock rollback/restore không hạ mốc đã xác minh | PASS | ClockGuardTests (mốc không bao giờ bị hạ, lùi quá dung sai bị chặn), CI Windows. |
| LC-37 | Thu hồi offline hiển thị đúng giới hạn (nếu hỗ trợ) | N/A | Không hỗ trợ thu hồi tức thời trên máy offline (chuẩn §07.1); giới hạn nêu trong tài liệu. |
| LC-38 | Revision/key rotation được verifier thực thi (nếu được duyệt) | N/A | Chưa được duyệt; không triển khai. |
| LC-39 | E2E CapPhep ↔ từng app bằng test key; reset và kích hoạt tách biệt | PARTIAL | CI chạy luồng HAK4/HAKA4/.haksetup thật với khóa QA ký bằng Node; chưa dùng chính HTML CapPhep. |
| LC-40 | Chrome/Edge hỗ trợ Web Crypto, test reload/mất storage/bản cài Windows | NOT_RUN | Thuộc issuer (HTML). |
| LC-41 | Máy cũ offline sau chuyển thiết bị: không tuyên bố vô hiệu tức thì | PARTIAL | Tài liệu nêu giới hạn; app không tuyên bố vô hiệu tức thì. |
| LC-42 | Không có chức năng chưa hỗ trợ được báo PASS giả | PASS | Tài liệu này: mọi mục chưa chạy ghi NOT_RUN/N/A/BLOCKED kèm lý do. |
| LC-43 | HAKA4 kích hoạt thông thường đưa vào recovery — Từ chối; không cấp quyền reset | PASS | CI Windows: yêu cầu kích hoạt (không purpose) đưa vào luồng khôi phục bị từ chối dù chữ ký đúng; mật khẩu cũ giữ nguyên, không có dòng audit. [Production: HAKR1 TẮT theo quyết định phát hành (không phải lỗi kỹ thuật); bằng chứng ở mức QA với khóa thử.] Vòng 3 (QA): yêu cầu kích hoạt HAK4/HAKA4 đưa vào luồng khôi phục bị từ chối dù chữ ký đúng. |
| LC-44 | Recovery Install Admin dùng phản hồi admin công ty và ngược lại — Từ chối cả hai chiều | N/A | Không còn purpose install_admin nên không thể dùng chéo giữa Install Admin và admin công ty; phản hồi/yêu cầu install_admin bị từ chối (test-password-recovery.mjs, test-license-admin-moiapp.mjs). N/A theo Recovery Master §05/D13. |
| LC-45 | Hai yêu cầu recovery cùng lúc, phản hồi cũ, crash sau consume — Chỉ request đúng còn hiệu lực; không replay | PASS | Mỗi yêu cầu chỉ dùng một lần, yêu cầu mới thay yêu cầu cũ (test-password-recovery). Chưa có test crash sau consume. [Production: HAKR1 TẮT theo quyết định phát hành (không phải lỗi kỹ thuật); bằng chứng ở mức QA với khóa thử.] Vòng 3 (QA): mỗi yêu cầu dùng một lần, yêu cầu mới thay yêu cầu cũ, mất điện sau commit rồi dùng lại phản hồi bị từ chối. |
| LC-46 | Renewal thất bại ở từng pha ghi license/metadata — Giữ license cũ, DB và pending nhất quán | PASS | test-renewal.js (như TC-14). |
| LC-47 | Issuer và verifier khác phiên bản — Golden V4 vẫn đạt; capability không hỗ trợ bị chặn | NOT_RUN | Chưa có issuer phiên bản khác để thử. |
| LC-48 | Thiếu/khôi phục clock trên máy đã kích hoạt — Fail closed theo policy; không giả vờ chống snapshot toàn máy tuyệt đối | PARTIAL | Như TC-71 (chính sách đã chọn: khởi tạo + audit). |

## BC — nghiệp vụ Báo cáo ngày
| ID | Tiêu chí | Trạng thái | Bằng chứng / lý do |
|---|---|---|---|
| BC-01 | Cách ly dữ liệu báo cáo ngày: Đối chiếu fixture và baseline, đúng context; không hồi quy | PARTIAL | E2E Electron `6cbca8c`: dữ liệu (Local Storage/IndexedDB) tách theo công ty và còn nguyên qua A→B→C→A. Chưa đối chiếu số liệu báo cáo nghiệp vụ trước/sau trên cùng fixture qua Electron. |
| BC-02 | Cách ly toàn bộ IndexedDB: Đối chiếu fixture và baseline, đúng context; không hồi quy | PARTIAL | E2E Electron `6cbca8c`: IndexedDB mỗi công ty riêng, không thấy dữ liệu công ty khác, còn nguyên sau relaunch. Chưa đối chiếu toàn bộ cơ sở dữ liệu khoản vay. |
| BC-03 | Cách ly LocalStorage và cấu hình: Đối chiếu fixture và baseline, đúng context; không hồi quy | PARTIAL | E2E Electron `6cbca8c`: Local Storage riêng từng công ty; cấu hình `company-config.json` đúng giấy phép từng công ty. |
| BC-04 | Cách ly Google Sheets: Đối chiếu fixture và baseline, đúng context; không hồi quy | PARTIAL | Liên kết Google Sheets nằm trong giấy phép/cấu hình từng công ty (test-template-refresh, test-source-validator). App dùng liên kết CSV công khai, không có token. |
| BC-05 | Đồng bộ đúng công ty: Đối chiếu fixture và baseline, đúng context; không hồi quy | PARTIAL | test-source-validator, test-sheet-settings-ui, test-config-tabs; chưa có test đồng bộ chéo công ty. |
| BC-06 | Không nhân đôi phiếu cân: Đối chiếu fixture và baseline, đúng context; không hồi quy | NOT_RUN | Chưa có test nhập lại phiếu cân (test-tienvay-import chỉ cho sổ phụ ngân hàng). |
| BC-07 | Số liệu thu mua chính xác: Đối chiếu fixture và baseline, đúng context; không hồi quy | PARTIAL | test-report-service, test-export-golden, test-report-upgrade (10.001 phiếu) đạt trên CI. |
| BC-08 | Quy đổi đơn vị khối lượng: Đối chiếu fixture và baseline, đúng context; không hồi quy | NOT_RUN | Chưa có test riêng cho quy đổi đơn vị. |
| BC-09 | Bảo toàn đơn giá thu mua: Đối chiếu fixture và baseline, đúng context; không hồi quy | PARTIAL | test-dm-recalc (đổi đơn giá, báo cáo tính lại). |
| BC-10 | Chính xác số tiền thanh toán: Đối chiếu fixture và baseline, đúng context; không hồi quy | PARTIAL | test-report-upgrade (thành tiền âm, tổng cộng), test-report-tonghop-bank. |
| BC-11 | Bảo toàn đề nghị thanh toán: Đối chiếu fixture và baseline, đúng context; không hồi quy | PARTIAL | test-bank-kpi, test-bank-tabs, test-report-tonghop-bank. |
| BC-12 | Bảo toàn số liệu xuất hàng: Đối chiếu fixture và baseline, đúng context; không hồi quy | PARTIAL | test-report-xuathang-tau (BKLS chi tiết). |
| BC-13 | Phân bổ khối lượng theo tàu: Đối chiếu fixture và baseline, đúng context; không hồi quy | PARTIAL | test-tau-assignment (E2E trình duyệt), test-report-xuathang-tau. |
| BC-14 | Không phân bổ trùng khối lượng: Đối chiếu fixture và baseline, đúng context; không hồi quy | PARTIAL | test-tau-assignment (khóa theo tàu); chưa có test chủ động tạo phân bổ trùng. |
| BC-15 | Báo cáo tồn kho và cân đối: Đối chiếu fixture và baseline, đúng context; không hồi quy | PARTIAL | test-report-tonghop-bank (phiếu nhập kho), test-forestry-report (tồn mang sang kỳ sau). |
| BC-16 | Bảo toàn sổ tiền vay: Đối chiếu fixture và baseline, đúng context; không hồi quy | PARTIAL | test-tienvay-import (dòng trống/Tổng cộng), test-khoanvay, test-loan-db-timeout. |
| BC-17 | Bảo toàn dư nợ đầu kỳ: Đối chiếu fixture và baseline, đúng context; không hồi quy | PARTIAL | test-tienvay-opening. |
| BC-18 | Bảo toàn dữ liệu gốc và lãi vay: Đối chiếu fixture và baseline, đúng context; không hồi quy | PARTIAL | test-khoanvay-model (hàm thuần). Không đổi phương pháp tính lãi. |
| BC-19 | Đối chiếu giao dịch ngân hàng: Đối chiếu fixture và baseline, đúng context; không hồi quy | PARTIAL | test-report-tonghop-bank (computeBankTNDN), test-bank-kpi. |
| BC-20 | Báo cáo hỗ trợ, hoa hồng: Đối chiếu fixture và baseline, đúng context; không hồi quy | PARTIAL | test-report-hotro-hoahong. |
| BC-21 | Bảo toàn lịch sử hồ sơ lâm sản: Đối chiếu fixture và baseline, đúng context; không hồi quy | PARTIAL | test-forestry-save-ui, test-forestry-folder-ui, test-forestry-report. |
| BC-22 | Chính xác bảng kê lâm sản: Đối chiếu fixture và baseline, đúng context; không hồi quy | PARTIAL | test-forestry-report, test-forestry-pdf, test-forestry-format. |
| BC-23 | Không đổi mẫu hồ sơ lịch sử: Đối chiếu fixture và baseline, đúng context; không hồi quy | PARTIAL | test-template-refresh (desktop): làm mới mẫu, giữ dữ liệu người dùng; chưa có test chứng từ lịch sử đã xuất. |
| BC-24 | Word/Excel/PDF khớp số liệu: Đối chiếu fixture và baseline, đúng context; không hồi quy | PARTIAL | test-export-golden (Excel + PDF), test-pdf-*; chưa có kiểm tra xuất Word riêng. |
| BC-25 | Bảo toàn độ chính xác và làm tròn: Đối chiếu fixture và baseline, đúng context; không hồi quy | PARTIAL | test-rounding-escape, test-number-parse-strict, test-format-everywhere, test-forestry-report. Chưa đối chiếu trước/sau nâng cấp (BC-30). |
| BC-26 | Bộ lọc thời gian không sai số liệu: Đối chiếu fixture và baseline, đúng context; không hồi quy | PARTIAL | test-export-filter-period, test-report-service (lọc kỳ), test-date-validity. |
| BC-27 | Offline cache không trả số liệu nhầm công ty: Đối chiếu fixture và baseline, đúng context; không hồi quy | NOT_RUN | test-offline-cache kiểm chế độ offline; chưa có test chéo công ty. |
| BC-28 | Mất kết nối không ghi đè dữ liệu mới: Đối chiếu fixture và baseline, đúng context; không hồi quy | PARTIAL | test-offline-cache, test-offline-timeout, test-save-failure-ui. |
| BC-29 | Sao lưu và phục hồi theo năm: Đối chiếu fixture và baseline, đúng context; không hồi quy | PARTIAL | test-yearly-backup, test-backup-noidb, test-storage-restore. |
| BC-30 | Đối chiếu toàn bộ số liệu trước/sau nâng cấp: Đối chiếu fixture và baseline, đúng context; không hồi quy | PARTIAL | Job `desktop-production-equivalent-upgrade` (CI `bb6fc52`, `app/tests/windows-production-equivalent-upgrade.mjs`): dựng NGUỒN production 2.6.1 (commit `3f14ccf`, QA, khóa thử cùng khóa với candidate), cài có giấy phép, tạo dữ liệu qua giao diện (khoản vay, số dư đầu sổ, báo cáo), cài đè candidate; số liệu báo cáo từng dòng, khoản vay và TOÀN BỘ file sao lưu trước/sau GIỐNG NHAU, cấu hình/MST/giấy phép giữ nguyên. **Đây là nguồn QA tương đương, không phải bộ cài production đã ký bằng khóa HAK thật** — luồng production thật vẫn cần giấy phép thử (O01). |

## RC — Recovery (HAK Recovery Acceptance Checklist, bản nháp)
| ID | Tình huống | Trạng thái | Bằng chứng / lý do |
|---|---|---|---|
| RC-01 | Request hợp lệ | Parse thành công | PARTIAL | Yêu cầu HAKR1 (yêu cầu) do helper C# tạo được issuer (Node) phân tích; issuer MoiApp phân tích yêu cầu từ prototype (test-password-recovery, test-license-admin-moiapp). |
| RC-02 | Response hợp lệ | Xác minh thành công | PASS | Phản hồi hợp lệ được helper C# xác minh và áp dụng (Windows CI); phản hồi do issuer MoiApp cấp qua được bộ kiểm tra Node. Chưa nạp phản hồi do MoiApp tạo vào C#. Vòng 3: phản hồi do HTML cấp phép chính thức tạo được helper C# xác minh (`windows-moiapp-recovery-csharp.mjs`). |
| RC-03 | Sai chữ ký | Từ chối | PARTIAL | Khóa lạ ký bị từ chối (test-password-recovery); vector C# từ chối chữ ký sai (hakr1-vector-qa). |
| RC-04 | Sai khóa ghim | Từ chối | PARTIAL | Khóa công khai ghim theo policy của helper; khóa lạ và kid sai bị từ chối (test-password-recovery, prototype). |
| RC-05 | Sai signature domain | Từ chối | PARTIAL | Chữ ký trong miền hak-unlock-v4 bị cả C# (vector) và Node từ chối. |
| RC-06 | Sửa purpose | Từ chối | PARTIAL | purpose nằm trong payload ký: sửa thì chữ ký sai; verifier so purpose do bên gọi kỳ vọng (test-password-recovery, prototype). |
| RC-07 | Sửa scope | Từ chối | PARTIAL | Sửa scope thì chữ ký sai (prototype; test-password-recovery sửa payload). |
| RC-08 | Sửa request ID | Từ chối | PARTIAL | Sửa request/requestHash → REQUEST_HASH hoặc chữ ký sai (prototype). |
| RC-09 | Encoding không hợp lệ | Từ chối | PARTIAL | Payload không chuẩn tắc (khoảng trắng, khóa trùng, số thực, Unicode không NFC) bị từ chối: vector Node↔C#, issuer. |
| RC-10 | Payload vượt giới hạn | Từ chối | NOT_RUN | Giới hạn độ dài có trong mã (≤4096 phản hồi, ≤2048 yêu cầu) nhưng chưa có test payload vượt giới hạn. |
| RC-11 | Sai Product ID | Từ chối | PARTIAL | Issuer từ chối sản phẩm ngoài danh mục; prototype từ chối sai product. Chưa có test C# sai product. |
| RC-12 | Sai Machine binding | Từ chối | PARTIAL | Sai thiết bị bị từ chối ở prototype; C# so machine nhưng chưa có test riêng. |
| RC-13 | Sai Installation ID | Từ chối | PARTIAL | Sai bản cài: xóa install-id.hak rồi dùng phản hồi cũ → bị từ chối (test-password-recovery). |
| RC-14 | Sai Company ID | Từ chối | PARTIAL | HAKR1 dùng databaseId (chưa có companyId riêng như Master đòi): sai databaseId bị từ chối (test-password-recovery). Khoảng trống so với Master. |
| RC-15 | Sai MST | Từ chối | PARTIAL | Sai MST bị từ chối (test-password-recovery). |
| RC-16 | Sai Account ID | Từ chối | PARTIAL | Tài khoản đích nằm trong scope được ký (prototype). Đang dùng tên tài khoản, chưa dùng accountId ổn định như Master đòi. |
| RC-17 | COMPANY_ADMIN dùng cho INSTALL_ADMIN | Từ chối | N/A | Không tồn tại INSTALL_ADMIN trong HAKR1 của Báo cáo ngày (Windows Authentication); `install_admin` bị từ chối ở helper QA và issuer (test-password-recovery.mjs, test-license-admin-moiapp.mjs). N/A. |
| RC-18 | INSTALL_ADMIN dùng cho COMPANY_ADMIN | Từ chối | N/A | Như RC-17: không có INSTALL_ADMIN để dùng chéo. N/A. |
| RC-19 | Response app A dùng cho app B | Từ chối | PARTIAL | Prototype: PRODUCT_MISMATCH; issuer chỉ ký baocaongay cho HAKR1. Chưa có app khác dùng HAKR1. |
| RC-20 | HAKA4 thông thường dùng để reset | Từ chối | PARTIAL | Mã HAKA4 dán làm phản hồi khôi phục bị từ chối (test-password-recovery); issuer từ chối HAK4 mang trường khôi phục. |
| RC-21 | Request hết hạn | Từ chối | PARTIAL | Issuer từ chối yêu cầu quá 15 phút/tương lai; pending quá hạn tự dọn. Master đề xuất pending 24 giờ: đang lệch. |
| RC-22 | Response hết hạn | Từ chối | PARTIAL | Phản hồi hết hạn bị từ chối (test-password-recovery, prototype). |
| RC-23 | Response phát lại | Từ chối | PARTIAL | Dùng lại phản hồi bị từ chối; issuer từ chối mã yêu cầu đã cấp. |
| RC-24 | Request cũ sau khi tạo request mới | Từ chối | PARTIAL | Yêu cầu mới chuyển yêu cầu cũ sang SUPERSEDED, phản hồi cũ bị từ chối (`test-recovery-protocol-draft.mjs`; helper C# thật trong `test-password-recovery.mjs`, CI `2645cfd`, chỉ QA). |
| RC-25 | Hai lần submit đồng thời | Chỉ một giao dịch hợp lệ | PARTIAL | Hai giao dịch: giao dịch thứ hai bị `JOURNAL_BUSY` khi còn journal dở; hai yêu cầu đồng thời: chỉ yêu cầu mới nhất hiệu lực (prototype + helper C# thật, CI `2645cfd`). Chưa chạy hai tiến trình thật đồng thời. |
| RC-26 | Lùi đồng hồ | Xử lý theo clock policy | NOT_RUN | NowChecked dùng ClockGuard nhưng chưa có test lùi đồng hồ cho khôi phục. |
| RC-27 | Mất file clock | Không bypass | NOT_RUN | Chưa có test mất file clock trong luồng khôi phục. |
| RC-28 | Khởi động lại trong phiên recovery | Không tự gia hạn | PARTIAL | Pending/journal lưu DPAPI, hạn dựa `expiresAt` nên khởi động lại không kéo dài; `recover()` sau mất điện hoàn tất/hủy đúng (6 pha, CI `2645cfd`). Chưa thử khởi động lại ứng dụng giữa hộp thoại. |
| RC-29 | Hủy recovery | Không cấp quyền | NOT_RUN | Chưa có test hủy hộp thoại không đổi gì. |
| RC-30 | Response cho tài khoản đã xóa | Từ chối | PARTIAL | Prototype: ACCOUNT_MISSING; C# IsActiveAdmin chưa có test riêng. |
| RC-31 | Reset admin hợp lệ | Mật khẩu mới hoạt động | PARTIAL | Đặt lại company_admin thành công, đăng nhập bằng mật khẩu mới (test-password-recovery, chỉ bản QA). |
| RC-32 | Mật khẩu cũ sau reset | Không còn hoạt động | PARTIAL | Mật khẩu cũ không còn đăng nhập được (test-password-recovery). |
| RC-33 | Mật khẩu mới không hợp lệ | Không commit | PARTIAL | Mật khẩu mới quá ngắn không commit (test-password-recovery). |
| RC-34 | Xác nhận mật khẩu không khớp | Không commit | NOT_RUN | Chưa có test xác nhận mật khẩu không khớp trong luồng khôi phục. |
| RC-35 | Crash trước commit | Credential cũ được bảo toàn | PARTIAL | Mất điện trước COMMITTING (after-prepared/verified/staged): rollback, credential cũ giữ nguyên, yêu cầu còn dùng được trong hạn (`test-password-recovery.mjs`, CI `2645cfd`, chỉ QA). |
| RC-36 | Crash sau commit | Không replay; credential mới giữ nguyên | PARTIAL | Mất điện từ COMMITTING (after-committing/account/committed): roll-forward, credential mới và trạng thái đã dùng được giữ, phản hồi không dùng lại (CI `2645cfd`, chỉ QA). |
| RC-37 | Lỗi ghi journal | Không mutation không kiểm soát | NOT_RUN | Đường lỗi ghi nhật ký chặn đổi mật khẩu có trong mã nhưng chưa có test. |
| RC-38 | Hết dung lượng | Rollback an toàn | NOT_RUN | Chưa có test hết dung lượng. |
| RC-39 | Journal hỏng | Fail closed | NOT_RUN | STORE_CORRUPT/JOURNAL_STATE fail closed có trong mã; chưa có test journal hỏng. |
| RC-40 | Reset tài khoản A | Tài khoản B không đổi | PARTIAL | Prototype: tài khoản khác và giấy phép không đổi. Test C# chỉ có một tài khoản. |
| RC-41 | Verify thành công nhưng chưa đổi mật khẩu | Không vào nghiệp vụ | PARTIAL | Xác minh mã không đổi credential và không cấp phiên; quyền đặt lại hết hạn sau 5 phút (+60 giây) giữ nguyên credential cũ và yêu cầu chưa bị tiêu thụ (`HAK_QA_APPLY_DELAY_S`, CI `2645cfd`). |
| RC-42 | Gọi IPC trực tiếp | Trusted authorization | PARTIAL | Khôi phục chạy trong helper C# do Main mở, không có kênh IPC khôi phục cho renderer (test-authz: kênh mặc định từ chối). |
| RC-43 | Renderer tự khai admin | Từ chối | PARTIAL | Như RC-42: vai trò không lấy từ renderer. |
| RC-44 | Reset khi license hết hạn | Không gia hạn hoặc bypass | NOT_RUN | Chưa có test khôi phục khi giấy phép hết hạn. |
| RC-45 | Reset khi lockout | Chỉ xóa lockout đích sau commit | NOT_RUN | ApplyCredential xóa FailedCount/LockedUntil của tài khoản đích nhưng chưa có test. |
| RC-46 | Reset thành công | Thu hồi phiên cũ của tài khoản đích | NOT_RUN | Khôi phục chạy trước khi có phiên; chưa có test thu hồi phiên cũ. |
| RC-47 | Reset Install Admin | Không mở nghiệp vụ công ty | N/A | Install Admin dùng Windows Authentication; không reset bằng HAKR1 (Recovery Master §05/D13, Group Master §08.1). Bằng chứng: mã `install_admin`/`sidHash` đã bỏ (commit a2d75a8, CI xanh); test-dialogs-ui.ps1 xác nhận không có liên kết; issuer từ chối. N/A. |
| RC-48 | Reset không đổi account mode | Mode được bảo toàn | NOT_RUN | ApplyCredential không đụng chế độ tài khoản nhưng chưa có test. |
| RC-49 | So sánh license trước/sau | Không thay đổi | PARTIAL | Prototype: hash giấy phép không đổi. Chưa có test C# với giấy phép thật. |
| RC-50 | So sánh dữ liệu nghiệp vụ trước/sau | Không sai lệch | NOT_RUN | Khôi phục không chạm dữ liệu nghiệp vụ nhưng chưa có test so sánh trước/sau. |
| RC-51 | Product chưa đăng ký | Từ chối ký | PARTIAL | Issuer từ chối sản phẩm ngoài danh mục (test-license-admin-moiapp). |
| RC-52 | Chưa xác minh quyền yêu cầu | Không phát hành | PARTIAL | Issuer (tab Khôi phục quản trị, `?recoveryDraft=test`): bắt buộc kênh xác minh độc lập + lý do + xác nhận, nhập lại mật khẩu khóa; thiếu thì không ký (`test-license-admin-moiapp.mjs`). Chưa có quy trình xác minh phía con người được phê duyệt. |
| RC-53 | Vault chưa xác thực lại | Không phát hành | PARTIAL | Khôi phục luôn bắt nhập lại mật khẩu khóa dù khóa đang mở; sai mật khẩu bị từ chối (`test-license-admin-moiapp.mjs`). |
| RC-54 | Lỗi ghi sổ phát hành | Không báo thành công | NOT_RUN | Issuer ghi sổ trước khi trả mã và kiểm lại sau khi ghi; chưa có test mô phỏng lỗi ghi localStorage. |
| RC-55 | Golden fixture HAK V4 | Vẫn tương thích | PARTIAL | HAK4/HAKA4/.haksetup vẫn hoạt động (test-license-admin-moiapp, test-license-admin); LicenseProtocol.cs đã trả về bản trước khi thêm purpose. |
| RC-56 | Issuer mới, verifier chưa hỗ trợ | Capability bị chặn | NOT_RUN | Chưa có cơ chế capability giữa issuer và verifier. |
| RC-57 | E2E License Center ↔ app | Đạt bằng khóa test | PASS | Node (prototype cấp) → C# (helper thật) đạt; issuer MoiApp → bộ kiểm tra Node đạt. Chưa nạp phản hồi do MoiApp tạo vào C#. Vòng 3: HTML cấp phép chính thức → HAKRA1 → verifier C# thật bằng khóa thử, CI Windows. |
| RC-58 | Production artifact | Không bypass hoặc khóa test | PARTIAL | Lệnh QA trả mã 2 ở bản production (CI). Chưa quét artifact tìm khóa thử. |
| RC-59 | Nâng cấp từ bản production trước | Credential/license/dữ liệu giữ nguyên | BLOCKED | Cần bản production 2.6.1 và giấy phép ký bằng khóa HAK thật; CI không có. Cần giấy phép ký bằng khóa HAK chính thức cho máy thử (kích hoạt bộ cài production 2.7.0); CI không có khóa. Điều kiện đóng: chủ sở hữu cấp phê duyệt cho request của máy thử. |
| RC-60 | Kiểm thử hoàn chỉnh trên từng app | Bằng chứng đúng SHA | PARTIAL | Có bằng chứng đúng SHA cho Báo cáo ngày; các app khác ngoài phạm vi repo này. |

## Test nghiệp vụ riêng
| ID | Tình huống | Trạng thái | Bằng chứng |
|---|---|---|---|
| APP-01 | Test nghiệp vụ riêng của Báo cáo ngày (export golden, báo cáo, khoản vay, kiểm lâm...) | PARTIAL | build-test: 60/60 test tự động xanh trên SHA. Nghiệm thu nghiệp vụ bởi chủ dự án (mẫu in, số liệu thật) chưa chạy. |

## Kết luận
**PARTIAL.** Không gọi release-ready: HAKR1 chỉ bản QA (chưa duyệt, bị chặn khỏi production); Install Admin dùng Windows Authentication nên không có reset; chưa thử tay các hộp thoại Windows, chưa có E2E ≥3 công ty, chưa nâng cấp từ bản production liền trước, và các mục chưa khảo sát. Quyền merge/release/tag/sign chưa được giao; không phát hành.
Rollback: gỡ nhánh này quay về hành vi cũ; file registry v1 (`workspaces.json`) và file tài khoản v1 (`.v1.bak`) được giữ nguyên (xem DATABASE_MIGRATION.md).
Người/phạm vi cần quyết định: xác nhận danh mục app của issuer; phê duyệt giao thức khôi phục và phương án chuyển tiếp khỏi đường HAKA4 kích hoạt của 2.6.1; quyền merge/release (khi phát hành: chuyển workflow/README sang `HAK-CapPhep-MoiApp.html`, bỏ `HAK-CapPhep.html`); thử tay trên Windows; E2E ≥3 công ty.


## Cập nhật hoàn thiện sau phát hành 2.7.0 (SHA mã `c3d94ac`, PR [#38](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/pull/38); CI 6 job xanh trên SHA này)
| Mục | Trạng thái | Bằng chứng |
|---|---|---|
| Nâng cấp production-mode từ nguồn 2.6.1 (khóa thử, `qa:false`), giao diện thật | PASS (CI) | `desktop-production-mode-install`: cài nền 2.6.1 → tạo dữ liệu → cài đè candidate → dữ liệu người dùng giữ nguyên từng byte, giấy phép hợp lệ sau phê duyệt lại → gỡ cài đặt giữ dữ liệu. Chưa chạy với khóa HAK chính thức (cần giấy phép do chủ sở hữu cấp). |
| Tách QA/production | PASS (CI) | `test-qa-prod-separation.mjs` + bản đã cài từ chối mọi lệnh QA/HAKR1 (`test-production-install.ps1`). Không có khóa bí mật HAK trong kho/CI. |
| Cờ kích hoạt Recovery production | PASS (mặc định tắt) | `policy.recovery` chỉ bật khi `HAK_RECOVERY_ENABLE=1` và có `HAK_RECOVERY_APPROVAL_REF`; xem `docs/HAK_RECOVERY_ACTIVATION_CHECKLIST.md`. Production vẫn dùng khôi phục 2.6.1; HAKR1 vẫn chưa được duyệt. |
| HAKR1/HAKRA1: sai mã, hết hạn, sai phạm vi, dùng lại, mất điện, tương thích HAK4/HAKA4 | PASS (QA, CI) | `test-password-recovery.mjs` (helper thật), `test-recovery-protocol-draft.mjs` (vector, phạm vi tài khoản khác, miền chữ ký HAKA4 bị từ chối). |
| Bộ cài 2.7.0 | Chưa ký (NotSigned) | `installer-v2.7.0-44.1`, SHA-256 `3f37a64acf3abe185bf26868c0841c8c51ed97c696aec212ca3f182ea5bd298c`. |
| KCS độc lập | NOT_RUN | Không có tác tử KCS độc lập; thay bằng code review và kiểm thử tự động bổ sung — không phải kết quả KCS độc lập. |

## Cập nhật UX-01 / bảo mật (nhánh `claude/ux01-fixes`, PR [#39](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/pull/39); phát hành 2.7.0 không đổi)
| Mục | Trạng thái | Bằng chứng / giới hạn |
|---|---|---|
| BC-UX03 cập nhật giữ giấy phép | PASS (CI Windows, QA key) | Lệnh `keep-license` + `installer.nsh`; `windows-installer-upgrade.mjs`, `windows-production-equivalent-upgrade.mjs`, `test-production-install.ps1` kiểm hash `license.haklic` không đổi khi cập nhật/cài lại, và cổng kích hoạt đầy đủ khi không còn giấy phép hợp lệ. Chưa chạy nâng cấp từ bộ cài production 2.7.0 thật (khóa HAK chính thức). |
| BC-SEC01 MST trụ sở ≠ chi nhánh | PASS (unit) | `company-change.js` so sánh MST đầy đủ, MST sai định dạng fail closed; `test-company-change.js`. |
| BC-SEC02 dữ liệu legacy chưa có MST | PARTIAL | Gán MST (`mst-added`) cần Install Admin (`legacy.mst-bind`). Chưa có preflight provenance đầy đủ/migration journal riêng. |
| BC-SEC03 khóa Registry | PASS (unit) | Không chiếm khóa của tiến trình còn sống (pid liveness, trần 10 phút); `test-registry.js`. Chưa có test hai tiến trình thật cạnh tranh. |
| BC-UX07 task drain ngoài IPC | PASS (Chromium thật) / PARTIAL | `renderer-task-guard.js` theo dõi fetch, ghi IndexedDB, Web Worker; `app/tests/test-renderer-task-guard.mjs`. Chưa E2E Electron thật với tác vụ đang chạy; xuất file/OCR chưa theo dõi riêng. |
| BC-DATA01 Backup Manifest v2 | PARTIAL | HMAC provenance theo khóa của kho; bản ngoài kho hoặc bản cũ không manifest cần Install Admin; `test-backup-binding.js`. Chưa gồm danh sách phạm vi dữ liệu nhiều tệp. |
| BC-DATA02 restore staging/rollback | NOT_RUN | Chưa rà/bổ sung giao dịch PRECHECK→…→ROLLBACK ở lần này. |
| BC-UX04/05/06/08, BC-SEC04/05, BC-LC*, BC-BIZ01, BC-UI01 | NOT_RUN ở lần này | Chưa rà soát/bổ sung trong đợt này; giữ trạng thái cũ ở các mục trên. |
| Merge PR 39 | Chưa | Hành động merge bị từ chối theo cơ chế phân quyền; cần chủ dự án cấp quyền gộp mới. |


## Cập nhật vòng 2 sau chỉ đạo "hoàn thiện các khoảng trống sau PR #39" (SHA mã `f205d27`; CI 6 job xanh, run theo PR [#39](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/pull/39))
Chỉnh các kết luận trước đó: khóa quá 10 phút **không** còn được coi là bị bỏ rơi; hết hạn tác vụ **không** đồng nghĩa hoàn thành; xác thực Install Admin **không** chứng minh nguồn gốc dữ liệu; CI xanh **không** đồng nghĩa G0–G5 đạt.
| Mục | Trạng thái | Bằng chứng / giới hạn |
|---|---|---|
| BC-R01 khóa Registry | PASS (CI Linux+Windows) | Bỏ trần 10 phút; chủ khóa = pid + thời điểm khởi chạy (nhận ra pid tái sử dụng), rào chắn (fencing) trước khi ghi; `test-registry-lock-processes.js` dùng 2–3 tiến trình thật (chủ sống bị giữ nguyên dù quá ngưỡng, kill rồi phục hồi, hai tiến trình cùng phục hồi, pid tái sử dụng, khóa hỏng/rỗng, tiến trình mất khóa không ghi). Chưa có khóa riêng theo workspace/databaseId; app dựa vào `requestSingleInstanceLock` theo userData của từng công ty. |
| BC-R02/R03 vòng đời tác vụ | PASS (Chromium thật) / PARTIAL | `renderer-task-guard.js`: quá hạn chỉ đánh dấu QUÁ HẠN, không xóa; fetch kết thúc khi đọc xong body hoặc hủy được xác nhận; IndexedDB kết thúc ở complete/abort (gồm nâng cấp schema, deleteDatabase); Worker ghép theo id, tiến độ không kết thúc, terminate kết thúc; `hakTrack` ở cấp nghiệp vụ (đồng bộ Sheets, xuất file, nhập Excel, sao lưu, khôi phục); khi đóng/đổi công ty hết hạn chờ thì hủy tác vụ ĐỌC và từ chối đọc mới (tác vụ ghi không bị ép). `app/tests/test-renderer-task-guard.mjs`, `test-task-registry.js`, E2E 3 công ty trên Electron thật (đã sửa lỗi treo `before-quit`). Chưa E2E Electron với giao dịch IndexedDB/Worker dài đang chạy. |
| BC-R04 MST nghiêm ngặt | PASS (unit) | `company-change.js` dùng chung bộ chuẩn hóa của Registry; dấu chấm/khoảng trắng giữa chữ số/sai định dạng bị từ chối kể cả khi cả cũ lẫn mới cùng sai; bảo toàn số 0 đầu. |
| BC-R05 dữ liệu legacy chưa có MST | PARTIAL | Preflight chỉ-đọc (`assessLegacyBinding`: tên + ít nhất một thông tin định danh thứ hai trùng, MST hợp lệ, chưa thuộc hồ sơ khác); không đủ bằng chứng → không gán, giữ nguyên kho (recovery_required); đủ bằng chứng mới yêu cầu Install Admin và ghi audit. Chưa có journal di chuyển riêng/rollback cho bước gán. |
| BC-R06 Backup Manifest V2 | PARTIAL | Ký chuẩn tắc TOÀN BỘ manifest (HMAC), `schemaVersion`/`scope`, khóa nguồn gốc bảo vệ bằng safeStorage (DPAPI), ghi nguyên tử loại trừ, khóa hỏng không bị thay âm thầm. Giới hạn: không bảo vệ trước người có toàn quyền hệ điều hành; chưa có quy trình di chuyển khóa giữa máy; manifest chưa liệt kê nhiều tệp. |
| BC-R07 backup không rõ nguồn | PARTIAL | Bản ngoài kho + khác databaseId bị từ chối (`ORIGIN_UNVERIFIED`), không xóa file; ngoài kho cùng dòng dữ liệu và bản legacy không manifest vẫn cần Install Admin (ngoại lệ có chứng thực, chưa phải bằng chứng nguồn đầy đủ). |
| BC-R08 giao dịch khôi phục | PASS (Chromium thật) / PARTIAL | `restore-journal.js`: PRECHECK→STAGE→SNAPSHOT (ghi bền)→COMMIT→POSTCHECK→COMMITTED→CLEANUP/ROLLBACK, phục hồi khi khởi động; lỗi từng pha, mất điện từng pha, rollback lỗi, nhật ký hỏng (không tạo kho trắng); `test-restore-journal.mjs`. Chưa chèn lỗi đĩa đầy/mất ổ ở tầng hệ điều hành và hai tiến trình khôi phục cạnh tranh. |
| BC-R09 Launcher | PARTIAL | Hiện hạn giấy phép/số ngày còn lại. Chưa: chế độ Single/Account, tìm kiếm, gia hạn/gỡ/đăng ký lại từ Launcher, gọi helper bất đồng bộ (hiện tuần tự đồng bộ từng công ty), luôn hiện Launcher khi chỉ có một công ty. |
| BC-R10 E2E ba công ty | PARTIAL | E2E Electron thật đã có (A→B→C→A, sao lưu/khôi phục chéo, drain). Chưa có kịch bản đầy đủ Single/Account/hết hạn/gỡ/đăng ký lại/Entry/View. |
| BC-R11 trusted authorization | NOT_RUN | Chưa rà soát toàn bộ IPC/preload/storage theo mục này. |
| BC-R12 keep-license nhiều công ty | PASS (CI Windows, helper QA) | `keep-license` kiểm từng thư mục giấy phép (mặc định + trong danh mục), giữ khi còn ít nhất một giấy phép hợp lệ; không còn giấy phép hợp lệ nào thì kích hoạt đầy đủ; `test-keep-license.mjs`, `windows-installer-upgrade.mjs`. Chưa chạy repair; silent update đã có trong test NSIS. |
| BC-R13 Recovery/issuer | PASS (CI, khóa thử) | RC-57: HTML cấp phép chính thức (MoiApp) → HAKRA1 → bộ kiểm tra C# thật chấp nhận, từ chối bị sửa/sai MST/dùng lại (`windows-moiapp-recovery-csharp.mjs`). Production vẫn OFF; biến môi trường/approval ref không phải bằng chứng phê duyệt. RC-56/58 chưa kiểm trên artifact production cuối. |
| BC-R14 nghiệp vụ BC-01–BC-30 | PARTIAL | 63/63 test web cục bộ và UI baseline khớp; chưa đối chiếu lại từng dòng Excel/Word/PDF. |
| BC-R15 Windows từ production V2.7.0 | NOT_RUN | Chưa tải và nâng cấp từ bộ cài 2.7.0 thật (cần cấp phép thật hoặc request cho máy thử); hiện nâng cấp từ 1.0.0 và nguồn 2.6.1 bằng khóa thử. |
| G0–G5 | PARTIAL | Chưa đạt toàn bộ; G5 cần KCS độc lập và quyền merge/phát hành (merge PR 39 chưa được cấp). |

## Cập nhật vòng 3 (SHA mã `d8c56a4`, PR [#40](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/pull/40) đã gộp; CI 6 job xanh trên head `9398a4a`)
| Hạng mục | Trạng thái | Bằng chứng / điều kiện đóng |
|---|---|---|
| Launcher (UX-01) | PASS (UIA Windows) / PARTIAL | `test-launcher-ui.ps1` trên cửa sổ thật: tên, MST, hạn giấy phép + số ngày, chế độ, tìm kiếm bằng chuột/phím thật, đủ nút, "Gỡ" trả đúng công ty đang chọn. Luôn hiện khi đã có hồ sơ; không tự mở; không đòi Install Admin để chọn/đổi. Còn: UIA cho "Thêm công ty", "Gia hạn", "Đăng ký lại" (đã có mã, chưa có kịch bản UI), "Tìm lại thư mục" chưa làm (cần giao dịch di chuyển + kiểm binding). |
| Vai trò Single/Admin/Entry/View | PASS (Electron thật) | `e2e-roles.mjs`: đăng nhập thật qua Authenticate (biến QA chỉ ở bản QA, kiểm bởi `test-qa-prod-separation.mjs`); quyền IPC theo vai trò, khóa ghi lưu trữ của View, đổi công ty không đòi Install Admin, đăng nhập sai bị từ chối. Điều kiện đóng cho "Admin step-up": cần kịch bản điều khiển hộp thoại step-up. |
| Trusted surface / Install Admin | PASS | `test-trusted-surface.js`: mọi kênh IPC được guard, renderer chỉ gọi kênh guarded, Install Admin chỉ xác thực thao tác (không mở phiên, không cấp quyền đọc/ghi dữ liệu công ty). |
| Task drain / khóa | PASS (Electron + Chromium + đa tiến trình thật) | e2e ba công ty (đóng ứng dụng khi đang đồng bộ: hủy tác vụ ĐỌC sau hạn chờ, không ép dừng tác vụ ghi), `test-renderer-task-guard.mjs`, `test-registry-lock-processes.js`. Điều kiện đóng: E2E Electron với IndexedDB/Worker/nhập Excel/xuất file đang chạy. |
| Backup Manifest v2 + khóa nguồn gốc | PASS (unit) / PARTIAL | `test-backup-binding.js`: ký toàn bộ manifest, khóa bảo vệ (safeStorage/DPAPI), tạo một lần/không thay khóa hỏng, xuất/nhập khóa mã hóa bằng mật khẩu (chuyển máy), bản ngoài kho + khác databaseId bị từ chối. Điều kiện đóng: kiểm trên Windows thật với DPAPI khác tài khoản. |
| Restore transaction | PASS (IndexedDB thật) / PARTIAL | `test-restore-journal.mjs` + 63 test web. Điều kiện đóng: đĩa đầy/mất ổ ở tầng hệ điều hành, hai tiến trình cùng khôi phục. |
| Recovery QA | PASS (khóa thử) | C# verifier thật chấp nhận phản hồi do HTML cấp phép chính thức tạo; mất điện từng pha; một lần dùng. Production TẮT. Điều kiện đóng bản production: phê duyệt bật + cutover/rollback (`docs/HAK_RECOVERY_ACTIVATION_CHECKLIST.md`). |
| Nâng cấp bộ cài | PARTIAL / BLOCKED | Cập nhật giữ giấy phép; hash bộ cài 2.7.0 đã công bố kiểm trên CI (`verify-production-source.ps1 -Tag installer-v2.7.0-44.1`). BLOCKED (ngoài môi trường): nâng cấp từ 2.7.0 thật cần phê duyệt ký bằng khóa HAK chính thức cho máy thử. Chưa: Repair, cập nhật khi đang ghi dữ liệu, cài gián đoạn/rollback. |
| Nghiệp vụ BC-01–BC-30 | PARTIAL | 63/63 test web, golden Excel từng ô + PDF từng chữ (`export-golden`), UI baseline; mã nghiệp vụ không đổi công thức (chỉ bọc theo dõi tác vụ và nhật ký khôi phục). Chưa: Word, đối chiếu số liệu trước/sau nâng cấp riêng từng dòng BC-30. |
| KCS độc lập | NOT_RUN | Không có Agent KCS; hồ sơ KCS cho SHA ứng viên cuối chuẩn bị khi có SHA phát hành. Code review và test tự động bổ sung KHÔNG phải KCS độc lập. |

