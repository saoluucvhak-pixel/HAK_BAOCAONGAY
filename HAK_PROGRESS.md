# HAK_PROGRESS — Báo cáo ngày HAK (Chuẩn Group V3.3)

Cập nhật: 2026-11-30 · Repo saoluucvhak-pixel/HAK_BAOCAONGAY · base/head xác minh: `4e994de` (= origin/main) · nhánh làm việc `claude/admiring-newton-5fwfib` · PR: chưa có
Quyền: chỉ khảo sát + build/test cục bộ. Commit/push/PR/merge/release **chưa được giao rõ** → chưa làm. Trạng thái: **PARTIAL (G0 đang làm)**.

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
3. Issuer chính thức là file `-MoiApp_2` hay `HAK-CapPhep.html` trong repo?
4. Phạm vi lần này: toàn bộ TC-01..72 hay ưu tiên P0 (gap 1,2,3,5)?

## Bước tiếp theo (không cần hỏi)
Chạy baseline `app/` (npm ci + test) rồi lập ma trận TC/LC đầy đủ; thiết kế registry v2 + journal bằng Node (test được trên Linux) theo module `workspaces.js` hiện hữu.
