# Danh mục thực tế các nút/chức năng xuất tệp

Nguồn: quét mã (`grep` downloadBlob, jsPDF, ExcelJS, docx, writeBuffer, will-download, showSaveDialog, IPC lưu), danh mục chạy được `desktop-app/tests/export-catalog.mjs` (41 tệp) và liệt kê nút trong DOM bằng lệnh `production-upgrade-data.mjs xlist`. Đồng bộ với mã ở nhánh `claude/acceptance-docs` (ứng viên 2.7.1, SHA mã kiểm bằng CI `33290a8`).

Nhãn bằng chứng dùng trong tài liệu:
- **[MN]** kiểm thử mã nguồn (node/Chromium Playwright), chạy ở job `build-test`.
- **[EM]** Electron chạy từ mã nguồn trên Linux/xvfb, điều khiển CDP (không phải bản đóng gói). Ghi nhận từ lần khảo sát trước; mục mới thêm sau đó không có nhãn này.
- **[ĐG]** ứng dụng ĐÃ ĐÓNG GÓI (bộ cài "production-mode": chính sách QA tắt, khóa công khai thử) chạy trên Windows của CI, điều khiển CDP. Bằng chứng: [CI run 47652994246](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/actions/runs/47652994246), job `desktop-production-mode-install` (id 146093014328), bước "Rehearse the production upgrade flow", `-Rehearsal -Fixtures`: `xexp: 41/41 tệp bắt được` trước nâng cấp (bản nền 2.7.0 dựng từ mã nguồn thẻ `installer-v2.7.0-44.1`) và `41/41` sau nâng cấp ở cả hai ca (giao diện và `/S`); `compare-exports --dirs --ignore-print-time` trên 50 tệp (41 nút + 9 tệp kiểm lâm tháng/quý/năm) `"ketQua": "PASS"`, `"vanDe": []`, cả hai ca.
- **[CHƯA]** chưa kiểm được.

Giới hạn của nhãn [ĐG]: đây là lượt TẬP DƯỢT (khóa thử, dữ liệu giả có hạt giống cố định). Chính log ghi "kết quả KHÔNG dùng để đánh dấu đạt ca production". Chưa có lượt trên EXE production thật kích hoạt bằng khóa HAK chính thức cho các nút ngoài báo cáo kiểm lâm; lượt thật duy nhất ([run 47593677053](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/actions/runs/47593677053), EXE `560f688`) chỉ so 16 bảng báo cáo và kiểm lâm 12/2026 (BC-30).

## Cơ chế lưu tệp

| Đường | Mã | Cách hoạt động |
|---|---|---|
| Tải qua trình duyệt | `app/src/utils/dom-utils.js` `downloadBlob` (thẻ `<a download>`) và `doc.save()` của jsPDF qua `export-runner.js` `savePdf` (`export-runner.js:37`) | Web: thư mục Tải xuống. Desktop: `desktop-app/main.js:223-224` `will-download` gọi `setSaveDialogOptions` nên hiện hộp thoại Lưu native. |
| Lưu thẳng vào thư mục đã chọn (chỉ bản desktop đóng gói) | `desktop-app/forestry-export.js` (kiểm lâm), `backup-folder.js` (sao lưu), IPC `forestry-export-save`, `backup-folder-save` | `guarded()` bắt buộc `app.isPackaged`, nên bản chạy từ mã nguồn rơi về đường tải qua trình duyệt. Ghi tệp tạm `.part` rồi đặt tên (từ commit sửa lỗi ghi cụt). |
| Hộp thoại lưu native thật | `main.js:489` `showSaveDialog` (khóa sao lưu `.hakbackupkey`, kèm hỏi mật khẩu) | Đã điều khiển bằng UI Automation trên Windows thật (BKX 32/32 và BKX-Q 9/9, CI 47652994246; chi tiết ở mục "Khóa sao lưu" dưới). |

## Danh mục 41 tệp (mỗi dòng là một tệp do `export-catalog.mjs` bấm và bắt)

Tên tệp ra ở cột đầu là mã `id` trong danh mục (không phải tên tệp người dùng thấy; tên người dùng thấy dạng `BaoCaoNgay_<ngày>_<bảng>.xlsx`).

Nhóm `bang` (28 tệp): 14 bảng, mỗi bảng một Excel và một PDF. Kích hoạt: tab Báo cáo > bảng > `[data-tools="<bảng>"] [data-act="excel"]` / `[data-act="pdf"]`. Mã: `excel-export.js` `exportExcel`, `pdf-export.js` `exportPDF`. Cách lưu: tải qua trình duyệt. 14 bảng: nhapkeo, xecho, thanhtoan, congno, hotro, trogia, tonghoptro, hoahong, tonghop, bklsct, bklsth, tautonghop, tienvay, thtt. (Bản tài liệu cũ chỉ ghi 13 bảng và coi `thtt` là nút Excel chung; thực tế `thtt` có đủ Excel và PDF như các bảng khác.)

| # | Tệp (`id`) | Chức năng | Bằng chứng |
|---|---|---|---|
| 1 | `nhapkeo.xlsx` | Bảng kê nhập gỗ keo, Excel | [EM] [ĐG] [MN] golden |
| 2 | `nhapkeo.pdf` | Bảng kê nhập gỗ keo, PDF | [EM] [ĐG] [MN] golden |
| 3 | `xecho.xlsx` | Xe chờ trên 1 giờ, Excel | [EM] [ĐG] [MN] golden |
| 4 | `xecho.pdf` | Xe chờ trên 1 giờ, PDF | [EM] [ĐG] [MN] golden |
| 5 | `thanhtoan.xlsx` | Bảng kê thanh toán, Excel | [EM] [ĐG] [MN] golden |
| 6 | `thanhtoan.pdf` | Bảng kê thanh toán, PDF | [EM] [ĐG] [MN] golden |
| 7 | `congno.xlsx` | Bảng kê công nợ, Excel | [EM] [ĐG] [MN] golden |
| 8 | `congno.pdf` | Bảng kê công nợ, PDF | [EM] [ĐG] [MN] golden |
| 9 | `hotro.xlsx` | Tiền hỗ trợ tài xế, Excel | [EM] [ĐG] [MN] golden |
| 10 | `hotro.pdf` | Tiền hỗ trợ tài xế, PDF | [EM] [ĐG] [MN] golden |
| 11 | `trogia.xlsx` | Trợ giá, Excel | [EM] [ĐG] [MN] golden |
| 12 | `trogia.pdf` | Trợ giá, PDF | [EM] [ĐG] [MN] golden |
| 13 | `tonghoptro.xlsx` | Tổng hợp tiền hỗ trợ theo biển số, Excel | [EM] [ĐG] [MN] golden |
| 14 | `tonghoptro.pdf` | Tổng hợp tiền hỗ trợ theo biển số, PDF | [EM] [ĐG] [MN] golden |
| 15 | `hoahong.xlsx` | Hoa hồng đại lý, Excel | [EM] [ĐG] [MN] golden |
| 16 | `hoahong.pdf` | Hoa hồng đại lý, PDF | [EM] [ĐG] [MN] golden |
| 17 | `tonghop.xlsx` | Tổng hợp nhập – xuất – thanh toán, Excel | [EM] [ĐG] [MN] golden |
| 18 | `tonghop.pdf` | Tổng hợp nhập – xuất – thanh toán, PDF | [EM] [ĐG] [MN] golden |
| 19 | `bklsct.xlsx` | Bảng kê lâm sản xuất khẩu chi tiết, Excel | [EM] [ĐG] [MN] golden |
| 20 | `bklsct.pdf` | Bảng kê lâm sản xuất khẩu chi tiết, PDF | [EM] [ĐG] [MN] golden |
| 21 | `bklsth.xlsx` | Bảng kê lâm sản xuất khẩu tổng hợp, Excel | [EM] [ĐG] [MN] golden |
| 22 | `bklsth.pdf` | Bảng kê lâm sản xuất khẩu tổng hợp, PDF | [EM] [ĐG] [MN] golden |
| 23 | `tautonghop.xlsx` | Tổng hợp nguyên liệu xuất theo tàu, Excel | [EM] [ĐG] [MN] golden |
| 24 | `tautonghop.pdf` | Tổng hợp nguyên liệu xuất theo tàu, PDF | [EM] [ĐG] [MN] golden |
| 25 | `tienvay.xlsx` | Bảng kê chi tiết tiền vay, Excel | [EM] [ĐG] [MN] golden |
| 26 | `tienvay.pdf` | Bảng kê chi tiết tiền vay, PDF | [EM] [ĐG] [MN] golden |
| 27 | `thtt.xlsx` | Tổng hợp thanh toán (ngân hàng), Excel | [ĐG]. Chưa có trong golden (`export-golden.json` 36 tệp không có `thtt.*`) |
| 28 | `thtt.pdf` | Tổng hợp thanh toán (ngân hàng), PDF | [ĐG]. Chưa có trong golden |

Các nhóm còn lại:

| # | Tệp (`id`) | Chức năng, định dạng | Mã | Kích hoạt trên UI | Cách lưu | Bằng chứng |
|---|---|---|---|---|---|---|
| 29 | `tonghop-thang.xlsx` | Báo cáo tổng hợp tháng, xlsx (tên người dùng thấy `..._TatCa.xlsx`) | `exportAllExcel` | `#btnExportAllThang` | tải | [EM] [ĐG] [MN] golden |
| 30 | `tonghop-ngay.xlsx` | Báo cáo tổng hợp ngày, xlsx (`..._BaoCaoNgay.xlsx`) | `exportNgayExcel` | `#btnExportAllNgay` | tải | [EM] [ĐG] [MN] golden |
| 31 | `lamsan.xlsx` | Tổng hợp lâm sản (BKLS), xlsx | `exportLamSanExcel` | `#btnExportAllLamSan` | tải | [EM] [ĐG] [MN] golden |
| 32 | `nganhang.xlsx` | Báo cáo ngân hàng (tất cả), xlsx | `exportBankExcel` | `#btnExportAllNganHang` | tải | [EM] [ĐG] [MN] golden |
| 33 | `khoanvay.xlsx` | Lưu khoản vay ra Excel, xlsx (`KhoanVay_TH_VAY_<ngày>.xlsx`) | `bank-forms.js` `exportKhoanVayExcel` | `#btnLoanExport` | tải | [ĐG] có dữ liệu khoản vay (đã tạo bằng giao diện, 1 khoản 200.000.000, xem `seed`). Trên dữ liệu trống không sinh tệp. Chưa có trong golden |
| 34 | `mau-tienvay.xlsx` | Tải mẫu Excel tiền vay, xlsx | `downloadTienVayTemplate` | `#btnTienVayTemplate` | tải | [EM] [ĐG] [MN] golden |
| 35 | `WO.pdf` | Mẫu WO (TT 05/2018/TT-BCT), PDF | `wo-form.js` `exportWOPDF` | `#btnWOModal` > `#btnWOPdf` | tải | [EM] [ĐG] [MN] golden |
| 36 | `WO.xlsx` | Mẫu WO, xlsx | `exportWOExcel` | `#btnWOModal` > `#btnWOExcel` | tải | [EM] [ĐG] [MN] golden |
| 37 | `TNDN.pdf` | Bảng kê 02/TNDN, PDF | `bank-forms.js` `exportTNDNPDF` | `#btnTNDNModal` > `#btnBankPdf` | tải | [EM] [ĐG] [MN] golden |
| 38 | `TNDN.xlsx` | Bảng kê 02/TNDN, xlsx | `exportTNDNExcel` | `#btnTNDNModal` > `#btnBankExcel` | tải | [EM] [ĐG] [MN] golden |
| 39 | `tndn-bang.xlsx` | Excel chung của bảng `tndn` (bảng liệt kê, khác mẫu 02/TNDN chính thức) | `exportExcel` | `[data-tools="tndn"] [data-act="excel"]` | tải | [ĐG] (cùng hàm với #1-28). Chưa có trong golden |
| 40 | `PNK.pdf` | Phiếu nhập kho hàng loạt, PDF (mỗi ngày một trang; hộp thoại ẩn nút Excel ở chế độ `pnk`, `bank-forms.js:86`) | `exportPNKPdf` | `#btnPNKModal` > `#btnBankPdf` | tải | [EM] [ĐG] [MN] golden |
| 41 | `pnk-bang.xlsx` | Excel chung của bảng `pnk` | `exportExcel` | `[data-tools="pnk"] [data-act="excel"]` | tải | [ĐG]. Chưa có trong golden |

Ghi chú về bảng `tndn` và `pnk`: nút "In" và "PDF" chung trên thanh công cụ của hai bảng này KHÔNG xuất bảng liệt kê mà mở hộp thoại mẫu chính thức (`report-table.js`, biến `isOfficialForm`), nên chúng trùng với #37 và #40 và không có tệp riêng trong danh mục.

Bằng chứng tổng hợp cho 41 tệp: [MN] `test-export-golden.mjs` (36 tệp, từng ô Excel, định dạng, ô gộp, độ rộng cột, PDF từng chữ kèm tọa độ; thiếu 5 tệp: `thtt.xlsx`, `thtt.pdf`, `khoanvay.xlsx`, `tndn-bang.xlsx`, `pnk-bang.xlsx`; CI 47652994246, job `build-test`: `OK test-export-golden.mjs 23.7s`); [ĐG] bấm đủ 41 nút trên ứng dụng đóng gói và so trước/sau nâng cấp (xem đầu tài liệu); [MN] `desktop-app/tests/test-export-catalog.mjs` kiểm tĩnh danh mục khớp giao diện và tài liệu này.

## Các nút xuất ngoài danh mục 41 tệp

| # | Chức năng | Định dạng | Mã | Kích hoạt trên UI | Cách lưu | Bằng chứng |
|---|---|---|---|---|---|---|
| A1 | Báo cáo kiểm lâm Excel (tháng, quý, 6 tháng, năm, tùy chọn) | xlsx | `forestry-reports.js` + `forestry-documents.js` | `#forestryExport` | bản đóng gói: IPC vào thư mục đã chọn; nguồn/web: tải | [ĐG] tháng 12/2026, quý (`forestry-Q`), năm (`forestry-Y`) qua lệnh `fexp` (`--prefix`), so trước/sau PASS. Bản cài production thật: tháng 12/2026 (BC-30, run 47593677053). Đường IPC thư mục: [MN] `test-forestry-export-folder.js`, `test-forestry-export-failures.js` (13 tình huống ghi lỗi, CI Windows job `desktop-production-mode-install`) |
| A2 | Báo cáo kiểm lâm Word | docx | `forestryWord` | `#forestryWord` | như trên | như trên |
| A3 | Báo cáo kiểm lâm PDF | pdf | `forestry-pdf.js` | `#forestryPdf` | như trên | như trên; `fgen --ptype M/Q/Y` lập tháng/quý/năm; [MN] `test-forestry-pdf-scale.mjs`, `test-pdf-compress.mjs` (PDF cả năm từng vượt 50 MB, đã sửa ở `28106ed`) |
| A4 | Sao lưu dữ liệu | json | `backup-restore.js` `backupData` | `#btnBackupData` | bản đóng gói: IPC vào thư mục sao lưu; nếu không: tải | lệnh `backup` có sẵn (bản đóng gói); `test-backup-folder.js`, `e2e-three-companies.mjs` (sao lưu của A, chặn khôi phục chéo ở B) |
| A5 | Xuất khóa sao lưu | .hakbackupkey | `main.js` `backup-key-export` | `#btnExportBackupKey` | hộp thoại Lưu native + mật khẩu | [ĐG] xem mục "Khóa sao lưu" |
| A6 | In bảng (hộp thoại in) | giấy/PDF hệ điều hành | `print-sheet.js` `window.print()` | `[data-act="print"]` | hộp thoại in | [CHƯA] không phải tệp do app ghi; chỉ kiểm bố cục in: `test-print-blankpage.mjs`, `test-print-total-row.mjs` |
| A7 | Tạo tệp cấu hình công ty `BaoCaoNgay_<tên>.html` | html | `app/config.html` | trang config.html (công cụ quản trị) | tải | ngoài báo cáo ngày; kiểm qua `test-config-generator.mjs`, `test-config-tabs.mjs` |
| - | Xuất theo Tàu `#btnTauModal` | không xuất tệp | `components/tau-modal.js` | gán tàu cho dòng BKLS | không | không áp dụng |
| - | Trung tâm cấp phép `desktop-app/licensing/*.html` (Blob/download) | tệp cấp phép | HTML riêng, ngoài app báo cáo | công cụ quản trị | tải | ngoài phạm vi, chưa khảo sát chi tiết |

## Khóa sao lưu (BKX)

- Xuất khóa (A5): mã `main.js:489` `showSaveDialog` + hỏi mật khẩu (`promptSecret`, tối thiểu 12 ký tự), quyền như đổi thư mục/cấu hình (`config.paths`, cần Install Admin hoặc step-up). Không ghi đè tệp đã có (`WRITE_FAILED`, BKX-11).
- BKX (bản đóng gói production-mode, robot UI Automation điều khiển CredUI, hộp Lưu/Mở, hộp mật khẩu thật): CI 47652994246, job `desktop-backup-key-export` (id 146093014220): `TỔNG KẾT BKX: {"total":32,"pass":32,"fail":0,"notRun":0}` (BKX-00 đến BKX-31).
- BKX-Q (vai trò admin/entry/view và A→B, bản đóng gói QA): job `desktop-backup-key-roles` (id 146093014327): `TỔNG KẾT BKX-Q: {"total":9,"pass":9,"fail":0,"notRun":0}` (BKX-Q00 đến BKX-Q08; entry và view bị từ chối không hiện hộp thoại, khóa của A không ký được manifest của B, quét nhật ký không rò khóa/mật khẩu).
- Kèm: `test-backup-key-lib.mjs` (thư viện khóa, mã hóa/giải mã, sửa tag/dữ liệu/keyId/cắt cụt bị từ chối) chạy ở job `desktop-backup-key-export`; không chứa khóa hay mật khẩu trong bằng chứng được lưu (chỉ siêu dữ liệu).
- Giới hạn: khóa/tệp thật của công ty không dùng; chạy bằng khóa thử và thư mục tạm của runner. Các ca nhập khóa (BKX-20 đến BKX-23) không phải nút xuất nhưng cùng bộ kiểm thử.

## Lệnh harness

- `node desktop-app/tests/production-upgrade-data.mjs xlist <cổng>` đối chiếu nút trong DOM với danh mục (thủ công; việc kiểm tĩnh tương đương chạy ở CI bằng `test-export-catalog.mjs`).
- `node desktop-app/tests/production-upgrade-data.mjs xexp <cổng> <ra> [--group bang,tonghop,nganhang,wo,tndn|all] [--fixtures | --source-fixtures] [--period a..b]` bấm nút và bắt tệp.
- Bắt tệp bằng CDP `Browser.setDownloadBehavior {behavior:'allow', downloadPath}` cùng sự kiện `Browser.downloadWillBegin/downloadProgress`. Đã kiểm trên Electron 45 chạy từ mã nguồn VÀ trên ứng dụng đã đóng gói trong CI (`xexp: 41/41`): Chromium ghi thẳng vào thư mục chỉ định nên hộp thoại Lưu của `will-download` không hiện. Không cần điều khiển hộp thoại native cho các nút đi qua tải trình duyệt.
- `node desktop-app/tests/compare-exports.mjs <trước> <sau> --dirs [--ignore-print-time]` so cả thư mục (tên/số sheet, công thức, định dạng số, ô gộp, độ rộng cột, khổ giấy/hướng/lề, ngắt trang, ô chữ ký, chiều cao dòng; PDF từng chữ + tọa độ + khổ trang). Chữ "In lúc hh:mm:ss" luôn khác giữa hai lần xuất nên cần `--ignore-print-time`.
- `desktop-app/tests/run-export-capture-source.sh <ra>` chạy trọn gói trên Linux (cần Electron cài sẵn trong `desktop-app/node_modules`).

## Đã đưa vào CI (trước đây là "bước cần thêm")

1. `production-upgrade-flow.ps1` (hàm `Forestry-Export`, khi có `-Fixtures`) chạy `xexp --group all` trước và sau nâng cấp rồi `compare-exports.mjs ... --dirs --ignore-print-time`; job `desktop-production-mode-install` gọi với `-Rehearsal -Fixtures`. CDP `setDownloadBehavior` dùng được trên ứng dụng đóng gói (không cần chuyển sang UI Automation). Hạn chế: chưa chạy ở lượt production thật có khóa HAK chính thức (chủ dự án chạy).
2. `ci.yml` đã có `test-forestry-export-failures.js`, `test-compare-exports-dirs.mjs` (bước "Self-test the export comparison tool", job `desktop-production-mode-install`) và `test-forestry-export-folder.js`; `test-pdf-compress.mjs`, `test-forestry-export-errors-ui.mjs`, `test-forestry-pdf-scale.mjs` do `npm test` (`run-all.mjs`) tự chạy ở job `build-test` (log: `OK` cả ba). `test-export-catalog.mjs` chạy ở job `desktop-security-tests`.

## Còn thiếu

- Lượt so trước/sau trên EXE production thật (khóa HAK chính thức) cho các nút ngoài kiểm lâm và 16 bảng (BC-30, BC-23).
- `thtt.xlsx`, `thtt.pdf`, `khoanvay.xlsx`, `tndn-bang.xlsx`, `pnk-bang.xlsx` chưa có trong golden Linux (`export-golden.json`).
- Mẫu in/template theo từng kỳ: lượt rehearsal bấm 41 nút ở MỘT kỳ duy nhất (mặc định của harness `2020-01-01..2030-12-31`, tức toàn bộ dữ liệu; tên tệp người dùng thấy mang ngày chạy), cộng ba kỳ kiểm lâm (tháng, quý, năm). Chưa bấm 41 nút ở nhiều kỳ khác nhau (tùy chọn `--period` có sẵn nhưng chưa được flow gọi) (TC-72).
- In bảng (`window.print`), trang quản trị cấp phép: ngoài phạm vi tệp do app ghi.
