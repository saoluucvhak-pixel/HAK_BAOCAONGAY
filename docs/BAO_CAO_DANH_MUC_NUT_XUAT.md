# Danh mục thực tế các nút/chức năng xuất tệp

Nguồn: quét mã (`grep` downloadBlob, jsPDF, ExcelJS, docx, writeBuffer, will-download, showSaveDialog, IPC lưu) và liệt kê nút trong DOM bằng lệnh `production-upgrade-data.mjs xlist` trên Electron chạy từ mã nguồn.
Nhãn bằng chứng dùng trong tài liệu: **[MN]** kiểm thử mã nguồn (node/Chromium Playwright) · **[EM]** Electron chạy từ mã nguồn trên Linux/xvfb, điều khiển CDP (chưa phải ứng dụng QA đóng gói, chưa phải EXE production) · **[CHƯA]** chưa kiểm được ở đây. Chưa có bằng chứng EXE production hay trước/sau nâng cấp bằng giấy phép thật trong tài liệu này.

## Cơ chế lưu tệp

| Đường | Mã | Cách hoạt động |
|---|---|---|
| Tải qua trình duyệt | `app/src/utils/dom-utils.js` `downloadBlob` (thẻ `<a download>`) và `doc.save()` của jsPDF qua `export-runner.js` `savePdf` | Web: thư mục Tải xuống. Desktop: `desktop-app/main.js:224` `will-download` gọi `setSaveDialogOptions` nên hiện hộp thoại Lưu native. |
| Lưu thẳng vào thư mục đã chọn (chỉ bản desktop đóng gói) | `desktop-app/forestry-export.js` (kiểm lâm), `backup-folder.js` (sao lưu), IPC `forestry-export-save`, `backup-folder-save` | `guarded()` bắt buộc `app.isPackaged`, nên bản chạy từ mã nguồn rơi về đường tải qua trình duyệt. Ghi tệp tạm `.part` rồi đặt tên (từ commit sửa lỗi ghi cụt). |
| Hộp thoại lưu native thật | `main.js:490` `showSaveDialog` (khóa sao lưu `.hakbackupkey`, kèm hỏi mật khẩu) | Đã điều khiển bằng UI Automation trên Windows thật (BKX, CI 47652994246). |

## Bảng nút xuất

| # | Chức năng | Định dạng | Mã | Kích hoạt trên UI | Cách lưu | Bắt bằng harness |
|---|---|---|---|---|---|---|
| 1-26 | 13 bảng báo cáo: nhapkeo, xecho, thanhtoan, congno, hotro, trogia, tonghoptro, hoahong, tonghop, bklsct, bklsth, tautonghop, tienvay; mỗi bảng Excel + PDF | xlsx, pdf | `excel-export.js` `exportExcel`, `pdf-export.js` `exportPDF` | tab Báo cáo > bảng > `[data-act="excel"]`, `[data-act="pdf"]` | tải trình duyệt | [EM] 26/26 (`xexp --group bang`); [MN] golden 37 |
| 27 | Nút Excel chung của bảng tndn, pnk, thtt | xlsx | `exportExcel` | `[data-tools=tndn/pnk/thtt] [data-act=excel]` | tải trình duyệt | [CHƯA] (xexp chưa bấm; cùng hàm `exportExcel` với #1-26) |
| 28 | Báo cáo tổng hợp tháng | xlsx | `exportAllExcel` | `#btnExportAllThang` | tải | [EM] |
| 29 | Báo cáo tổng hợp ngày | xlsx | `exportNgayExcel` | `#btnExportAllNgay` | tải | [EM] |
| 30 | Tổng hợp lâm sản (BKLS) | xlsx | `exportLamSanExcel` | `#btnExportAllLamSan` | tải | [EM] |
| 31 | Báo cáo ngân hàng (tất cả) | xlsx | `exportBankExcel` | `#btnExportAllNganHang` | tải | [EM] |
| 32 | Lưu khoản vay ra Excel | xlsx | `bank-forms.js` `exportKhoanVayExcel` | `#btnLoanExport` | tải | [CHƯA] (cần có dữ liệu khoản vay; trên dữ liệu trống không sinh tệp) |
| 33 | Tải mẫu Excel tiền vay | xlsx | `downloadTienVayTemplate` | `#btnTienVayTemplate` | tải | [EM] |
| 34-35 | Mẫu WO (TT 05/2018/TT-BCT) PDF và Excel | pdf, xlsx | `wo-form.js` `exportWOPDF`, `exportWOExcel` | `#btnWOModal` > `#btnWOPdf`, `#btnWOExcel` | tải | [EM] |
| 36-37 | Bảng kê 02/TNDN PDF và Excel | pdf, xlsx | `bank-forms.js` `exportTNDNPDF`, `exportTNDNExcel` | `#btnTNDNModal` > `#btnBankPdf`, `#btnBankExcel` | tải | [EM] |
| 38 | Phiếu nhập kho hàng loạt | pdf | `exportPNKPdf` | `#btnPNKModal` > `#btnBankPdf` | tải | [EM] |
| 39 | Báo cáo kiểm lâm Excel (tháng, quý, 6 tháng, năm, tùy chọn) | xlsx | `forestry-reports.js` + `forestry-documents.js` | `#forestryExport` | bản đóng gói: IPC vào thư mục đã chọn; nguồn/web: tải | [EM] đường tải; so Excel/Word/PDF đã có (BC-30). Đường IPC thư mục: [MN] test-forestry-export-* |
| 40 | Báo cáo kiểm lâm Word | docx | `forestryWord` | `#forestryWord` | như trên | như trên |
| 41 | Báo cáo kiểm lâm PDF | pdf | `forestry-pdf.js` | `#forestryPdf` | như trên | như trên; lệnh `fgen --ptype M/Q/Y` lập tháng/quý/năm |
| 42 | Sao lưu dữ liệu | json | `backup-restore.js` `backupData` | `#btnBackupData` | bản đóng gói: IPC vào thư mục sao lưu; nếu không: tải | lệnh `backup` có sẵn (bản đóng gói) |
| 43 | Xuất khóa sao lưu | .hakbackupkey | `main.js` `backup-key-export` | `#btnExportBackupKey` | hộp thoại Lưu native + mật khẩu | [EM] đã điều khiển bằng UI Automation trên Windows thật (BKX-00..31, CI 47652994246) |
| 44 | In bảng (hộp thoại in) | giấy/PDF hệ điều hành | `print-sheet.js` `window.print()` | `[data-act="print"]` | hộp thoại in | [CHƯA] không phải tệp do app ghi; chỉ kiểm bố cục in: test-print-blankpage, test-print-total-row |
| 45 | Tạo tệp cấu hình công ty `BaoCaoNgay_<tên>.html` | html | `app/config.html` | trang config.html (công cụ quản trị) | tải | ngoài báo cáo ngày; kiểm qua test:config |
| - | Xuất theo Tàu `#btnTauModal` | không xuất tệp | `components/tau-modal.js` | gán tàu cho dòng BKLS | không | không áp dụng |
| - | Trung tâm cấp phép `desktop-app/licensing/*.html` (Blob/download) | tệp cấp phép | HTML riêng, ngoài app báo cáo | công cụ quản trị | tải | ngoài phạm vi, chưa khảo sát chi tiết |

## Lệnh harness

- `node desktop-app/tests/production-upgrade-data.mjs xlist <cổng>` đối chiếu nút trong DOM với danh mục.
- `node desktop-app/tests/production-upgrade-data.mjs xexp <cổng> <ra> [--group bang,tonghop,nganhang,wo,tndn] [--fixtures | --source-fixtures]` bấm nút và bắt tệp.
- Bắt tệp bằng CDP `Browser.setDownloadBehavior {behavior:'allow', downloadPath}` cùng sự kiện `Browser.downloadWillBegin/downloadProgress`. Đã kiểm trên Electron 45 chạy từ mã nguồn: Chromium ghi thẳng vào thư mục chỉ định nên hộp thoại Lưu của `will-download` không hiện. Không cần điều khiển hộp thoại native cho các nút đi qua tải trình duyệt. Chưa kiểm cơ chế này trên EXE đóng gói; nếu không dùng được ở đó thì nút tải trình duyệt phải dùng UI Automation của nhóm khác.
- `node desktop-app/tests/compare-exports.mjs <trước> <sau> --dirs [--ignore-print-time]` so cả thư mục (tên/số sheet, công thức, định dạng số, ô gộp, độ rộng cột, khổ giấy/hướng/lề, ngắt trang, ô chữ ký, chiều cao dòng; PDF từng chữ + tọa độ + khổ trang). Chữ "In lúc hh:mm:ss" luôn khác giữa hai lần xuất nên cần `--ignore-print-time`.
- `desktop-app/tests/run-export-capture-source.sh <ra>` chạy trọn gói trên Linux.

## Bước cần thêm vào CI / production-upgrade-flow (nhóm khác)

1. Job `desktop-production-mode-install`, sau bước `fexp` trước nâng cấp: `node desktop-app/tests/production-upgrade-data.mjs xexp $port $dir/truoc --fixtures --group all`; sau nâng cấp ghi vào `$dir/sau`; rồi `node desktop-app/tests/compare-exports.mjs $dir/truoc $dir/sau --dirs --ignore-print-time` (thoát 1 nếu khác). Nếu CDP `setDownloadBehavior` không dùng được trên EXE đóng gói thì bước này phải chuyển sang UI Automation.
2. Thêm vào `ci.yml`: `node desktop-app/tests/test-forestry-export-failures.js`, `node desktop-app/tests/test-compare-exports-dirs.mjs`, `node app/tests/test-pdf-compress.mjs`, `node app/tests/test-forestry-export-errors-ui.mjs`, `node --expose-gc app/tests/test-forestry-pdf-scale.mjs` (job có `pdftotext`; `run-all.mjs` đã tự nhặt các test-*.mjs của app).
