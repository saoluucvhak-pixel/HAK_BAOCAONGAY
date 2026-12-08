# Phân loại bằng chứng 70 dòng PASS: SOURCE / QA-key / Windows production-equivalent / production-activated

Nền: nhánh `claude/acceptance-docs`, HEAD `0915159`. Chỉ đề xuất; KHÔNG sửa `HAK_ACCEPTANCE_MATRIX.md`. Không thêm tiêu chí hay ID.
Rút từ ma trận: 70 dòng PASS (TC 28, LC 9, BC 26, RC 7), khớp bảng tổng kết (đếm bằng script: 210 tiêu chí, PASS 70). Đã kiểm mọi tệp test được nêu có trong repo (không thiếu tệp nào); các `test-*.mjs` trong `app/tests` chạy qua `run-all.mjs` (job `build-test`), các tệp desktop được `.github/workflows/ci.yml` gọi.

## Nhãn
- **S** SOURCE: test đơn vị/tích hợp trên mã nguồn (Node, Chromium, helper C# dựng từ nguồn), không qua bộ cài.
- **Q** QA-key: chạy trên Windows CI với khóa thử, bộ cài/helper bản QA, hoặc HTML cấp phép chính thức với khóa thử. Không chứng minh production.
- **PE** Windows production-equivalent: job `desktop-production-equivalent-upgrade` / `desktop-production-mode-install` (helper KHÔNG-QA, khóa công khai chính thức ghim). Vẫn là bộ cài dựng trên CI, chưa phải EXE công bố.
- **PA** production-activated: chạy trên bản production thật đã bật tính năng. **Không dòng PASS nào có PA.** Khôi phục HAKR1 TẮT ở production theo quyết định phát hành; TC-66/RC-59 (nâng cấp EXE production thật) đang PARTIAL.
- "Mock/bypass": có dùng Electron/helper giả, khóa thử hoặc lệnh QA không.
- SHA: SHA ghi trong ma trận. CI #403 (run 47652994246, SHA `33290a8`, 9/9 xanh) chạy lại toàn bộ test; mã sản phẩm đã đổi sau đó (`487c11b`, sửa TC-36 desktop), EXE ứng viên cuối là run 47665588252 trên `487c11b`. Mọi PASS ghi SHA cũ (`6cbca8c`, `4dc5968`, `5fa58ec`, `cdc5b4d`, `3d76086`) cần được xác nhận lại bằng CI sáu/chín job trên SHA cuối trước khi nộp (G4); đây là điều kiện chung, không phải lý do hạ từng dòng.

## Bảng (70 dòng)
"Đúng ý dòng?" = assertion có chứng minh đúng kỳ vọng của dòng không. Đề xuất: GIỮ hoặc HẠ→PARTIAL.

| ID | Loại | Đúng ý dòng? | Mock/bypass | SHA / bộ cài | Đề xuất |
|---|---|---|---|---|---|
| TC-01 | Q | Có cho cách ly userData/Local Storage/IndexedDB/giấy phép (Electron thật); backup/audit/auth riêng chỉ ở test mức đơn vị | Khóa giả lập, Electron QA | `6cbca8c`, Windows CI | GIỮ |
| TC-03 | S | Có (DUPLICATE_MST kể cả tombstone, INVALID_MST) | Không | CI Windows, test-registry | GIỮ |
| TC-08 | Q (cài lại QA) | Có cho repair giữ cấu hình/dữ liệu/tài khoản/giấy phép (so SHA-256). Dòng tự ghi "bộ cài QA, production thật theo TC-66" | Bộ cài QA | `4dc5968` | GIỮ, ghi rõ phạm vi QA; production thật nằm ở TC-66 (PARTIAL) |
| TC-09 | S | Có (default deny mọi kênh IPC, audit PERMISSION_DENIED) | Không | test-authz | GIỮ |
| TC-10 | S | Có (LAST_ADMIN_PROTECTED, hai tiến trình) | Không | Version2Tests | GIỮ |
| TC-14 | S | Có (crash từng pha, giấy phép thật quyết định) | Helper C# trong test là giả theo TC-07 nhưng đối chứng có | test-renewal | GIỮ |
| TC-15 | S | Có | Không | test-registry, test-journal | GIỮ |
| TC-20 | S | Có (kiểm khi chọn và trước khi ghi) | Không | test-registry/backup-binding/forestry-export-folder | GIỮ |
| TC-29 | S | Có (baseline + test mới đạt). Số "60/60" trong ma trận lạc hậu (CI #403: 70/70) | Không | build-test | GIỮ; cập nhật số |
| TC-31 | Q | Có cho Entry/View bị từ chối; dòng tự nêu màn chọn công ty (C#) chưa có xác thực riêng | Electron QA | e2e-roles, test-trusted-surface | GIỮ (ghi giới hạn) |
| TC-39 | S | Có | Không | test-registry, AccountStoreTests | GIỮ |
| TC-42 | S | Có | Không | test-registry, AccountStoreTests, backup-binding | GIỮ |
| TC-43 | Q | Có (drain hết hạn, hủy, không ép thoát) | Electron QA | `4f91cfe` | GIỮ |
| TC-44 | Q+S | Có (không mở dữ liệu công ty); chưa có danh tính Install Admin tách riêng | CredUI thật, QA | test-credui, test-trusted-surface | GIỮ |
| TC-46 | S | Có (khóa sao lưu không chứa giấy phép/tài khoản/đồng hồ) | Không | test-security-config, BKX; `33290a8` | GIỮ |
| TC-48 | S | Có (crash từng pha, audit bắt buộc) | Không | test-journal/registry/authz | GIỮ |
| TC-49 | Q | Một phần: UI thật + RC2/MoiApp + helper QA đạt, nhưng chỉ khóa thử; production HAKR1 TẮT nên người dùng production thật dùng khôi phục 2.6.1, không được kiểm ở dòng này | Khóa thử, helper QA | `4dc5968`, `bed7957` | HẠ→PARTIAL (chỉ QA, đường production chưa kiểm) |
| TC-52 | Q | Có cho hết hạn/giả mạo/dùng lại ở mức giao thức | Khóa thử | test-password-recovery | GIỮ (QA) |
| TC-53 | Q | Có (mất điện từng pha journal) | Khóa thử | test-password-recovery | GIỮ (QA) |
| TC-55 | Q | Một phần: thu hồi phiên đích có bằng chứng; "không đổi tài khoản khác" chỉ ở helper (test-password-recovery); cùng hành vi RC-46 và LC-24 đang PARTIAL, và RC-46 viện dẫn chính TC-55 | Electron QA, khóa thử | `4dc5968` | HẠ→PARTIAL (nhất quán với RC-46/LC-24) |
| TC-56 | Q | Có theo định nghĩa dòng (tương thích, không mật khẩu chung/bypass) bằng HTML chính thức + khóa thử | Khóa thử | test-license-admin-moiapp, windows-moiapp-recovery-csharp | GIỮ (QA); lưu ý phụ thuộc issuer chung |
| TC-58 | S | Có | Không | test-journal | GIỮ |
| TC-60 | S | Có (có đối chứng) | Không | test-template-refresh | GIỮ |
| TC-61 | S | Có | Không | test-authz, test-security-config | GIỮ |
| TC-64 | PE+Q | Có (setup.lock, install-guard, setup-fence, NSIS, Electron thật) | Bộ cài QA/production-mode | `5fa58ec` | GIỮ |
| TC-68 | S | Có | Không | test-journal, test-renewal | GIỮ |
| TC-69 | Không có test | Không: bằng chứng chỉ là mô tả quy trình trong tài liệu; chưa có CI sáu job xanh trên SHA cuối (G4 PARTIAL) | Không áp dụng | n/a | HẠ→PARTIAL (tài liệu, không phải bằng chứng thử) |
| TC-70 | PE+S | Có phần chính (lệnh QA bị từ chối, khóa chính thức ghim, `test-qa-prod-separation`); dòng tự nêu chưa quét artifact production đầy đủ | Không | bộ cài production-mode CI | GIỮ (ghi giới hạn) |
| LC-04 | S (Chromium trên issuer) | Có cho "ngoài danh mục: không ký". Danh mục (2 app) chưa được chủ dự án xác nhận. Issuer là bản sao dùng chung | Khóa thử | `3d76086` | GIỮ; chuyển nhắc xác nhận danh mục cho chủ sở hữu License Center |
| LC-16 | PE+Q | Có (băm tệp giấy phép không đổi) | Bộ cài QA/PE | windows-installer-upgrade, windows-production-equivalent-upgrade | GIỮ |
| LC-18 | Q | Có (reset không đổi license) | Khóa thử | AccountStoreTests, test-password-recovery | GIỮ (QA) |
| LC-21 | Q | Có | Khóa thử | test-password-recovery | GIỮ (QA) |
| LC-22 | Q | Có (như TC-53) | Khóa thử | test-password-recovery | GIỮ (QA) |
| LC-36 | S | Có (mốc không hạ; lùi quá dung sai bị chặn); nhánh "restore" chỉ gián tiếp | Không | ClockGuardTests | GIỮ |
| LC-43 | Q | Có | Khóa thử | test-password-recovery | GIỮ (QA) |
| LC-45 | Q | Có (một lần dùng, thay yêu cầu cũ, mất điện sau commit) | Khóa thử | test-password-recovery | GIỮ (QA) |
| LC-46 | S | Có (như TC-14) | Không | test-renewal | GIỮ |
| BC-01 | Q | Có (ba công ty, dòng/tổng tám báo cáo) | Electron QA | `4dc5968` | GIỮ |
| BC-03 | Q | Có | Electron QA | `4dc5968` | GIỮ |
| BC-04 | Q | Có (hai URL Sheets theo giấy phép, hủy tải) | Sheets là dữ liệu cố định, không gọi mạng thật | `4dc5968` | GIỮ |
| BC-05 | Q | Có | như BC-04 | `4dc5968` | GIỮ |
| BC-06 | S | Có (Chromium, nạp lại không nhân đôi) | Không | `5fa58ec` | GIỮ |
| BC-07 | S | Có: baseline so mã production `installer-v2.7.0-44.1` (commit `2715777`) với mã hiện tại, 1.500 phiếu cân | Chạy từ mã nguồn, không phải EXE đã cài | `cdc5b4d`, CI #403 | GIỮ |
| BC-08 | S | Có (số kỳ vọng tính tay) | Không | `5fa58ec` | GIỮ |
| BC-09 | S | Có | Không | `cdc5b4d` | GIỮ |
| BC-10 | S | Có | Không | `cdc5b4d` | GIỮ |
| BC-11 | S | Có | Không | `cdc5b4d` | GIỮ |
| BC-12 | S | Có | Không | `cdc5b4d` | GIỮ |
| BC-13 | S | Có | Không | `cdc5b4d` | GIỮ |
| BC-14 | S | Có | Không | `4dc5968` | GIỮ |
| BC-15 | S | Có (so với nguồn production 2.7.0) | Không | `4dc5968` | GIỮ |
| BC-16 | S | Có | Không | `cdc5b4d` | GIỮ |
| BC-17 | S | Có | Không | `cdc5b4d` | GIỮ |
| BC-18 | S | Có phần lớn (hàm thuần + baseline); phạm vi "dữ liệu gốc" chủ yếu qua baseline | Không | `cdc5b4d` | GIỮ |
| BC-19 | S | Có | Không | `cdc5b4d` | GIỮ |
| BC-20 | S | Có | Không | `cdc5b4d` | GIỮ |
| BC-22 | S+Q | Có, nhưng dựa trên hai dòng Hồ sơ keo trong bộ QA (mẫu hẹp) | Dữ liệu QA | `4dc5968` | GIỮ (ghi mẫu hẹp) |
| BC-24 | S+Q | Có: Excel từng ô, Word document.xml, PDF so với nguồn production 2.7.0; chưa so trên EXE đã cài (BC-30 PARTIAL) | Chạy từ mã nguồn | `4dc5968` | GIỮ (ghi giới hạn) |
| BC-25 | S+Q | Có | như BC-24 | `4dc5968` | GIỮ |
| BC-26 | S | Có | Không | `cdc5b4d` | GIỮ |
| BC-27 | Q | Có (cache offline IndexedDB không lẫn công ty) | Electron QA | `5fa58ec` | GIỮ |
| BC-28 | S | Có (13 báo cáo giữa đồng bộ/offline/mở lại) | Không | `4dc5968` | GIỮ |
| BC-29 | S | Có | Không | `4dc5968` | GIỮ |
| RC-02 | Q | Có (C# thật xác minh phản hồi do HTML chính thức tạo) | Khóa thử | Vòng 3 | GIỮ (QA) |
| RC-10 | Q | Có (C# và RC2 từ chối vượt giới hạn) | Khóa thử | Vòng 4 | GIỮ (QA) |
| RC-37 | Q | Có | Khóa thử | Vòng 4 | GIỮ (QA) |
| RC-39 | Q | Có | Khóa thử | Vòng 4 | GIỮ (QA) |
| RC-45 | Q | Có (xóa lockout đích, giữ lockout tài khoản khác: `test-password-recovery.mjs` dòng 233-254) | Khóa thử | Vòng 4 | GIỮ (QA) |
| RC-56 | Q | Có (RC2 từ chối product chưa có adapter) | Khóa thử, RC2 là bản ghim | Vòng 4 | GIỮ (QA) |
| RC-57 | Q | Có theo chữ của dòng ("đạt bằng khóa test") | Khóa thử | Vòng 3 | GIỮ (QA) |

## Tổng hợp
- Phân bố (gần đúng, một số dòng thuộc hai nhóm): S khoảng 36, Q khoảng 31, PE kèm theo 3 dòng (TC-64, TC-70, LC-16), PA 0.
- Đề xuất HẠ→PARTIAL (3 dòng): TC-49, TC-55, TC-69. Còn 67 dòng GIỮ PASS.
- Cụm Recovery QA (TC-49/52/53/55/56, LC-18/21/22/43/45, RC-02/10/37/39/45/56/57): ma trận định nghĩa PASS là "kịch bản đầy đủ tại mức yêu cầu"; vì HAKR1 TẮT ở production, mọi dòng trong cụm nên mang chú thích "QA, khóa thử". Nếu chủ dự án muốn quy ước chặt hơn (production-activated mới PASS) thì cả cụm này hạ PARTIAL; tôi chỉ đề xuất hạ ba dòng nơi bằng chứng không đủ cho chính kỳ vọng của dòng.
- Nếu áp dụng 3 hạ này cùng LC-25/LC-32 NOT_RUN→PARTIAL (audit-lc.md): PASS 67, PARTIAL 116, NOT_RUN 14, N/A 13 (tổng 210).
