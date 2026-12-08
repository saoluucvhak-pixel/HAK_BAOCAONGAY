# Nghiệm thu nâng cấp / rollback — TC-66, RC-59, BC-30 và ma trận kịch bản (08/12/2026)

Không thay đổi định nghĩa tiêu chí. Mỗi mục: yêu cầu gốc (từ `HAK_ACCEPTANCE_MATRIX.md`), phần đã có, phần còn thiếu, ai làm được.

## 1. Ba tiêu chí
| ID | Yêu cầu gốc | Đã có (bằng chứng) | Còn thiếu | Ai thực hiện |
|---|---|---|---|---|
| TC-66 | Nâng cấp bộ cài thực từ bản production liền trước: dữ liệu, nghiệp vụ, license, account, cấu hình được bảo toàn | **Nâng cấp thật 05/12/2026** từ 2.7.0 production (khóa HAK chính thức, `tapDuot=false`) lên ứng viên cũ `560f688` (EXE `543041a7…2172`): [run 47569361624](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/actions/runs/47569361624), ca giao diện + `/S` đều PASS, 16 bảng/521 dòng 0 khác biệt. Tập dượt khóa thử trên ứng viên mới: job `desktop-production-mode-install`, `desktop-production-equivalent-upgrade` | Lặp lại trên **EXE ứng viên cuối** `4324dccd…dde799` (mã đã đổi: AtomicFile, glob/unzipper, continuation sao lưu…) với giấy phép production thật | Chủ sở hữu cấp giấy phép + máy QA (gói `HAK_BAOCAONGAY_WINDOWS_QA` hoặc runner `hak-qa` kênh riêng) |
| RC-59 | Nâng cấp từ bản production trước: credential/license/dữ liệu giữ nguyên | Như TC-66 (run 47569361624) | Như TC-66, trên EXE cuối | Như TC-66 |
| BC-30 | Đối chiếu toàn bộ số liệu trước/sau nâng cấp: fixture và baseline, đúng context; không hồi quy | Run 47593677053: 16 bảng/521 dòng, khoản vay, số dư đầu kỳ; báo cáo kiểm lâm 12/2026 Excel/Word/PDF 0 khác biệt. Hồi quy nghiệp vụ theo baseline production 2.7.0 từng dòng chạy trong CI (`regression-baseline-production.mjs`) | Các nút xuất Excel ngân hàng, WO, 02/TNDN, tổng hợp, mẫu khác; báo cáo quý/năm **trên bản đã cài** (bản sửa PDF cả năm có trong ứng viên cuối nhưng chưa chạy trên bản đã cài) | Chủ sở hữu/QA trên máy đã kích hoạt (`production-upgrade-data.mjs xexp`, `compare-exports.mjs`) |

Kết luận: TC-66, RC-59 giữ **BLOCKED**, BC-30 giữ **PARTIAL** cho đến khi chạy trên EXE cuối với giấy phép thật. Không dùng bằng chứng EXE cũ cho EXE mới.

## 2. Ma trận kịch bản nâng cấp/rollback đã tự động trên CI (QA/khóa thử, trừ khi ghi khác)
| Kịch bản yêu cầu | Đã có | Test / job |
|---|---|---|
| Cài phiên bản trước, tạo dữ liệu, sao lưu, ghi nhận số liệu | Có (tập dượt khóa thử) | `production-upgrade-flow.ps1 -Rehearsal` trong `desktop-production-mode-install` |
| Nâng cấp tương tác và silent; so dữ liệu/giấy phép/tài khoản trước-sau | Có | cùng luồng + `verify-production-upgrade.ps1`, `production-upgrade-data.mjs compare` |
| Báo cáo, tổng hợp, xuất, in | Có (xuất Excel/Word/PDF kiểm lâm; golden) | `compare-exports.mjs`, `test-export-golden.mjs` |
| Rollback (cài lại bản cũ đè lên) | Có (ca phục hồi, tập dượt) | `production-upgrade-flow.ps1` bước `phucHoi` |
| Ứng dụng đang chạy khi nâng cấp | Có: cài bị từ chối mã 33, không đụng dữ liệu | `installer.nsh` install-guard; `test-storage-install-fence.js`, `test-storage-windows-fence-race.mjs` |
| Nâng cấp bị gián đoạn (Setup bị kill) | Có | `windows-installer-upgrade.mjs` (Setup bị dừng giữa chừng) |
| Thiếu dung lượng | Có (ENOSPC thật, VHD) | `test-storage-real-enospc.js`, `test-storage-vhd.ps1` |
| Backup bị hỏng / restore thất bại | Có | `test-storage-backup-faults.js`, `test-restore-journal.mjs`, `test-restore-gate.mjs`, `test-storage-restore.mjs` |
| Mất quyền ghi / ổ rút | Có | `test-storage-drive-removal.js`, BKX-12/13 (ACL deny), `AtomicFile` đích bị khóa/chỉ-đọc |
| Migration thất bại / journal | Có | `test-storage-journal-faults.js`, `test-journal.js`, `test-storage-legacy-v1-policy.js` |
| Khởi động lại sau sự cố, SIGKILL | Có | `test-storage-sigkill-sweep.js`, TC-63 crash-replay, TC-65 kill giữa sao lưu |
| Cài im lặng khi chưa có giấy phép | Có (mã 31, không cài gì) | `test-installer-silent-unlicensed.ps1` |
| Rollback trên máy đã kích hoạt production thật | **Chưa** (cần gói QA/giấy phép thật) | checklist bước D |
Mọi thử nghiệm phá hủy chạy trên dữ liệu tổng hợp trong thư mục tạm của runner; không dùng dữ liệu production đang sử dụng.

## 3. Giấy phép — ma trận kiểm thử (QA, tách biệt production)
| Tình huống | Có |
|---|---|
| Định dạng/chữ ký/đúng ứng dụng (Product ID)/đúng thiết bị/thời hạn/quyền | `test-license-*`, `test-v4-golden.mjs`, `windows-license-center-rc2-recovery.mjs`, helper C# `accept-install-qa` (CI) |
| Sai, hết hạn, sửa đổi, của ứng dụng khác | `test-license-issuer-lc.mjs`, `test-issuer-backcompat.mjs`, E2E E (hết hạn), `test-license-company-fields.mjs` |
| Khởi động lại; bảo toàn khi nâng cấp; rollback không mất/vượt quyền | `desktop-production-mode-install` (keep-license), ca phục hồi |
| Cách ly QA/production | `test-qa-prod-separation.mjs`, RC-58 (bản quét: qa=false, khóa chính thức) |
Giấy phép QA không dùng để kết luận production; giấy phép thật không vào repo/Issue/log/artifact công khai (kênh riêng + gói QA tại máy).
