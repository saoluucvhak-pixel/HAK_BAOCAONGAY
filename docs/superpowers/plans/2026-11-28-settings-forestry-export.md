# Cấu hình 3 tab, định dạng ngày/số, thư mục lưu, PDF kiểm lâm Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tách Cấu hình thành 3 tab, có một cài đặt định dạng ngày và một cài đặt định dạng số áp dụng cho cả màn hình và báo cáo xuất; làm nút "Chọn thư mục lưu" hoạt động trong app desktop; thêm "Xuất PDF" cho Báo cáo kiểm lâm; ghi chú cụ thể cho nút "Lấy tồn cuối kỳ trước".

**Architecture:** `display-format.js` là nguồn duy nhất của định dạng ngày/số (đã có `getDisplayFormat`, `displayDecimal`, `displayDateParts`, `excelDateFormat`); Excel/Word/PDF kiểm lâm đọc từ đó. App desktop bổ sung 3 hàm IPC mà web đã gọi sẵn (`window.api`).

**Tech Stack:** Vite, JS module, Electron (main/preload), ExcelJS, JSZip (Word), jsPDF + jspdf-autotable (PDF), test Node + Playwright.

**Spec:** `docs/superpowers/specs/2026-11-28-settings-forestry-export-design.md`

## Global Constraints

- Ngày: `dd/mm/yyyy` | `dd-mm-yyyy` | `yyyy-mm-dd`; số: `vi-VN` | `en-US`; mặc định `dd/mm/yyyy`, `vi-VN` (như hiện nay).
- Một cài đặt ngày, một cài đặt số, dùng cho cả màn hình và báo cáo xuất (không tách hai bộ).
- Tab: **Cài đặt và định dạng**, **Tham số báo cáo**, **Thông tin công ty**.
- Hợp đồng IPC (khớp `forestry-reports.js`): `chooseForestryExportFolder(): {ok, canceled?, folder?, error?}`, `forestryExportFolder(): string`, `saveForestryExport({from, to, format, bytes}): {ok, destination?, error?}`.
- Main process không tin renderer: chỉ nhận từ `isTrustedAppUrl` khi `app.isPackaged`; `from`/`to` đúng `^\d{4}-\d{2}-\d{2}$`; `format` ∈ `docx|xlsx|pdf`; `bytes` là `Uint8Array` ≤ 50 MB; tên file `BaoCaoKiemLam_<from>_<to>.<format>`; chỉ ghi trong thư mục đã chọn.
- Nút tồn cuối kỳ trước: điều kiện mở/khóa giữ nguyên.
- Sau khi sửa `app/`: `npm run build`, `npm run build:config`, chép `app/dist/index.html` → `desktop-app/app/index.html`.

## Review Focus

- Đổi định dạng ngày/số rồi xuất lại: Excel, Word và PDF đổi theo; màn hình đổi theo.
- Không dùng app desktop (trình duyệt thường): nút thư mục ẩn, tải file như cũ, PDF cũng tải về.
- Hộp thoại chọn thư mục bị hủy: không báo lỗi, không ghi file.
- Tên/khoảng ngày bất thường từ renderer (`../`, ký tự lạ, thiếu `format`): bị từ chối, không ghi ngoài thư mục.
- Báo cáo không có dòng dữ liệu: PDF vẫn tạo được (như Word/Excel dùng 3 dòng trống).

---

### Task 1: Định dạng ngày/số dùng chung cho màn hình và báo cáo xuất

**Files:**
- Modify: `app/index.html` (thêm thẻ vào `#settingsGeneral`: `#settingsDateFormat`, `#settingsNumberFormat`, `#settingsFormatPreview`)
- Modify: `app/src/legacy-app.js` (gọi `initDisplayFormat(onChange)` lúc khởi động; `onChange` vẽ lại báo cáo/giao diện đang hiển thị như `precision:change` đang làm)
- Modify: `app/src/services/export/forestry-layout.js` (`displayDate` hiện dùng `formatIsoDate` cố định dd/MM/yyyy → dùng `displayDateParts` của `display-format.js`)
- Modify: `app/src/services/export/forestry-documents.js`, `app/src/services/export/excel-export.js` (Excel dùng `excelDateFormat()`, số dùng `displayDecimal`)
- Test: `app/tests/test-forestry-format.mjs` (mới) + script `test:forestry-format` trong `package.json`, thêm vào `tests/run-all.mjs`

**Interfaces:**
- Consumes: `display-format.js`: `setDisplayFormat({number, date})`, `displayDateParts(y,m,d): string`, `displayDecimal(value, maxFrac, minFrac): string`, `excelDateFormat(): string`.
- Produces: `forestryPrintPages(...)` trả ngày theo định dạng đã chọn.

- [ ] **Step 1: Viết test** — với `setDisplayFormat({date:'yyyy-mm-dd', number:'en-US'})` gọi `forestryPrintPages` mẫu (1 báo cáo `RP_MAU04` có một dòng ngày `2026-11-05`) và kiểm `page.rows[0][1] === '2026-11-05'`, `period` chứa `2026-11-01`; với `dd-mm-yyyy` kiểm `05-11-2026`; mặc định kiểm `05/11/2026`. Kiểm `forestryWorkbook` đặt `numFmt` ngày = `excelDateFormat()`.
- [ ] **Step 2: Chạy** `node tests/test-forestry-format.mjs`, kỳ vọng FAIL (hiện cố định dd/MM/yyyy).
- [ ] **Step 3: Implement** — thay `displayDate` trong `forestry-layout.js` bằng hàm dùng `displayDateParts` (giữ chuỗi rỗng khi ngày sai); gắn `initDisplayFormat`; hiển thị `#settingsFormatPreview`.
- [ ] **Step 4: Chạy lại test** + `npm run test:export-golden` (không được vỡ mặc định).
- [ ] **Step 5: Commit** `feat: shared date and number format for app and exports`.

### Task 2: Tách Cấu hình thành 3 tab

**Files:**
- Modify: `app/index.html` (tách `#settingsGeneral` thành `#settingsGeneral` (giao diện, định dạng, tài khoản) và `#settingsReport` (khối "Tham số báo cáo lâm sản & Quy định"); thêm tab `#settingsReportTab`; đổi nhãn tab 1 thành "Cài đặt và định dạng", tab 2 "Tham số báo cáo")
- Modify: `app/src/legacy-app.js` (`initManagedCompanySettings`: chọn tab tổng quát cho 3 tab, phím mũi tên/Home/End như cũ)
- Test: `app/tests/test-config-tabs.mjs` (mới, Playwright trên `dist`) + script/ run-all

**Interfaces:**
- Produces: `#settingsReport[role=tabpanel]`, `#settingsReportTab`; khi `#configurationTabs` ẩn (web thường) cả `#settingsGeneral` và `#settingsReport` đều hiện.

- [ ] **Step 1: Test** — mô phỏng app desktop (đặt `window.api.openConfig` và `MANAGED_COMPANY` như các test hiện có làm, xem `tests/test-config-generator.mjs`/`ui-baseline.mjs`); kiểm 3 tab hiện, chuyển tab chỉ hiện đúng một panel, phím `ArrowRight`/`Home`/`End` đổi tab; ở chế độ web thường cả hai panel đầu hiện.
- [ ] **Step 2: Chạy**, kỳ vọng FAIL.
- [ ] **Step 3: Implement** theo giao diện trên.
- [ ] **Step 4: Chạy lại** + `npm run test:ui`.
- [ ] **Step 5: Commit** `feat: split configuration into three tabs`.

### Task 3: IPC thư mục lưu ở app desktop

**Files:**
- Modify: `desktop-app/main.js`, `desktop-app/preload.js`
- Modify: `app/src/styles/main.css` (thêm `#forestryFolderOptions[hidden]{display:none}`)
- Test: `desktop-app/tests/test-forestry-export-folder.js` (mới, cùng kiểu mock `electron` như `test-template-refresh.js`) + thêm vào job `desktop-security-tests` và `desktop-windows-tests` trong `.github/workflows/ci.yml`

**Interfaces:**
- Produces: kênh IPC `forestry-export-choose`, `forestry-export-folder`, `forestry-export-save`; `window.api.chooseForestryExportFolder()`, `window.api.forestryExportFolder()`, `window.api.saveForestryExport(payload)` đúng hợp đồng Global Constraints. Thư mục nhớ ở `path.join(app.getPath('userData'), 'forestry-export-folder.json')`.

- [ ] **Step 1: Test** — mock `dialog.showOpenDialog` trả thư mục tạm; kiểm: chọn → lưu và `forestryExportFolder` trả lại; hủy → `{ok:true, canceled:true}`; `save` ghi đúng `BaoCaoKiemLam_2026-11-01_2026-11-30.xlsx`; từ chối: nguồn không tin cậy, `from` có `../`, `format: 'exe'`, `bytes` quá 50 MB, chưa chọn thư mục.
- [ ] **Step 2: Chạy** `node desktop-app/tests/test-forestry-export-folder.js`, kỳ vọng FAIL.
- [ ] **Step 3: Implement** — handler theo mẫu `ipcMain.handle('open-config', ...)` (kiểm `app.isPackaged`, `event.senderFrame`, `isTrustedAppUrl`); ghi file bằng tên tạo từ giá trị đã kiểm, `fs.writeFileSync` vào thư mục đã chọn (kiểm `path.resolve` vẫn nằm trong thư mục); trả lỗi tiếng Việt rõ ràng.
- [ ] **Step 4: Chạy lại test**; mở rộng `ci.yml` hai job; kiểm `node --check desktop-app/main.js`.
- [ ] **Step 5: Commit** `feat: export folder picker and saver in the desktop app`.

### Task 4: Xuất PDF Báo cáo kiểm lâm

**Files:**
- Create: `app/src/services/export/forestry-pdf.js`
- Modify: `app/index.html` (nút `#forestryPdf` "Xuất PDF" cạnh `#forestryWord`), `app/src/components/forestry-reports.js` (`buildExport('pdf')`, `handleExport('pdf')`, `updateExportButtons`)
- Test: `app/tests/test-forestry-pdf.mjs` (mới) + script/run-all

**Interfaces:**
- Produces: `forestryPdf({ jsPDF }, pages): ArrayBuffer` (cùng mô hình `forestryWorkbook(ExcelJS, pages)`); `buildExport('pdf', pages)` trả `{ bytes, extension: 'pdf', mime: 'application/pdf' }`.
- Consumes: `forestryPrintPages(...)` (trang mẫu 04/14/29), `ensurePdfFont(doc)` từ `pdf-export.js`, cách gọi autoTable như `pdf-export.js`.

- [ ] **Step 1: Test** — dựng `pages` từ `forestryPrintPages` mẫu 04, 14, 29 (mỗi mẫu 1 báo cáo; thêm một báo cáo không có dòng); gọi `forestryPdf` (jsPDF + jspdf-autotable import trực tiếp trong Node); kiểm byte đầu là `%PDF`, số trang ≥ số mẫu, không ném lỗi với báo cáo rỗng.
- [ ] **Step 2: Chạy**, kỳ vọng FAIL (chưa có file).
- [ ] **Step 3: Implement** — khổ giấy A4, ngang/dọc theo `page.landscape`; tiêu đề, kỳ, bảng nhiều tầng tiêu đề (`page.headers` với `across/down`), chữ ký/ghi chú như Word; phông qua `ensurePdfFont`; ngày/số lấy từ dữ liệu `pages` đã được định dạng (Task 1). Nút mới bật khi có `result` như Excel/Word; tải về khi không có thư mục lưu.
- [ ] **Step 4: Chạy lại test**; mở PDF mẫu bằng mắt (chụp trang đầu mỗi mẫu) và so với bản Word.
- [ ] **Step 5: Commit** `feat: forestry report PDF export`.

### Task 5: Ghi chú cho nút "Lấy tồn cuối kỳ trước"

**Files:**
- Modify: `app/src/services/forestry-history.js` (thêm hàm thuần), `app/src/components/forestry-reports.js` (`refreshOpening` dùng hàm này)
- Test: `app/tests/test-forestry-opening-note.mjs` (mới) + script/run-all

**Interfaces:**
- Produces: `openingNote({ prior, legacy, from, hasHistory }, { dateLabel, displayStock }): string`.

- [ ] **Step 1: Test** — (a) có `prior` `{closing: 125.5, to: '2026-10-31'}` → chứa ngày `31/10/2026` và số tồn; (b) chỉ có `legacy` → chứa "Hãy đối chiếu"; (c) không prior, không legacy, `hasHistory = false` → chứa "chưa có báo cáo" và "nhập tay"; (d) không prior nhưng `hasHistory = true` (có báo cáo nhưng không kết thúc trước kỳ này) → nói rõ báo cáo trước phải kết thúc trước ngày bắt đầu kỳ; mọi trường hợp nhắc "lịch sử chỉ lưu trên máy này".
- [ ] **Step 2: Chạy**, kỳ vọng FAIL.
- [ ] **Step 3: Implement** — hàm thuần; `refreshOpening` dùng nó cho `openingSource.textContent`; không đổi `openingReference`, `priorButton.disabled`, `elements.opening.value`.
- [ ] **Step 4: Chạy lại test** + test hiện có của forestry.
- [ ] **Step 5: Commit** `feat: explain the prior closing stock button`.

### Task 6: Dựng, đồng bộ app desktop, chạy toàn bộ kiểm tra

**Files:** `app/dist/index.html`, `app/config.html`, `desktop-app/app/index.html`

- [ ] **Step 1:** `cd app && npm run build && npm run build:config`; `cp dist/index.html ../desktop-app/app/index.html`; `node scripts/verify-build.mjs --committed`
- [ ] **Step 2:** `npm run lint -- --max-warnings 0 && npm test && npm run test:ui`; ở `desktop-app`: `node tests/test-template-refresh.js && node tests/test-source-validator.js && node tests/test-forestry-export-folder.js`; kỳ vọng PASS.
- [ ] **Step 3: Commit** `build: rebuild app with settings and forestry export changes`.
