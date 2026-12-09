# Latest Code Upgrade Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Xác nhận và sửa các lỗi local có thể tái hiện trên phiên bản GitHub mới nhất, không dựng hoặc phát hành bộ cài.

**Architecture:** Giữ baseline `main` nguyên vẹn, sửa ưu tiên test harness Windows trước rồi chỉ sửa mã sản phẩm nếu test suite phát hiện lỗi nghiệp vụ/bảo mật không do môi trường. Mỗi thay đổi đi kèm test hoặc bước chạy lại test riêng.

**Tech Stack:** Node 22/24, Vite 8, Playwright, Electron 45, Electron Builder, JScript/C# helper, PowerShell.

**Spec:** `docs/superpowers/specs/2026-12-09-latest-code-upgrade-design.md`

## Global Constraints

- Không đổi phiên bản package, khóa công khai, Product ID/App ID, HAK4/HAKA4 hoặc chính sách HAKR1.
- Không sửa `app/dist/index.html` hoặc `desktop-app/app/index.html` trừ khi build verification yêu cầu artifact test.
- Không commit/push; không tạo bộ cài hoặc GitHub Release.
- Poppler (`pdfinfo`, `pdftotext`) là công cụ môi trường. Thiếu công cụ phải được cài hoặc ghi PENDING, không thay đổi mã PDF để che thiếu công cụ.

## Review Focus

- File URL Windows: test license issuer phải dùng `fileURLToPath`/`pathToFileURL`, không dùng `URL.pathname` trực tiếp.
- Nội dung prompt HTML: newline CRLF/LF phải so theo text chuẩn hóa, không phụ thuộc byte line ending.
- PDF: kiểm tra output chỉ sau khi `pdfinfo/pdftotext` thực sự có trong PATH.
- Giấy phép: không thay đổi trạng thái, khóa công khai, hay HAKR1.
- Worktree: npm/build không được để generated artifacts ngoài diff mục tiêu.

---

### Task 1: Bảo vệ test HTML license trên Windows

**Files:**
- Modify: `app/tests/test-license-admin-moiapp.mjs:74-79`
- Test: `app/tests/test-license-admin-moiapp.mjs`

**Interfaces:**
- Consumes: `source` là `URL` trỏ tới `desktop-app/licensing/HAK-CapPhep-MoiApp.html`.
- Produces: `sourceHref` hợp lệ trên Windows/Linux qua `pathToFileURL(fileURLToPath(source)).href`.

- [ ] **Step 1: Add failing assertion/case for Windows file URL conversion**

In the test, replace direct `URL.pathname` conversion with a helper that first converts the URL to a native path and then to `file:` URL.

- [ ] **Step 2: Run `node tests/test-license-admin-moiapp.mjs` and confirm it opens both issuer pages**

Run: `Set-Location app; node tests/test-license-admin-moiapp.mjs`

Expected: no `ERR_FILE_NOT_FOUND` for `D:/D:/...`; test reaches issuer/recovery assertions.

- [ ] **Step 3: Implement the native URL helper in the test**

Import `fileURLToPath, pathToFileURL` and call `pathToFileURL(fileURLToPath(source)).href`.

- [ ] **Step 4: Run targeted test again**

Expected: PASS or a later assertion that reflects a real product defect, not a malformed file URL.

### Task 2: Chuẩn hóa newline khi kiểm prompt license

**Files:**
- Modify: `app/tests/test-license-admin.mjs:70-95`
- Test: `app/tests/test-license-admin.mjs`

**Interfaces:**
- Consumes: `#agentPrompt` text and exact prompt copy from HTML.
- Produces: assertions independent of `\r\n` vs `\n` while still exact in meaningful Vietnamese copy.

- [ ] **Step 1: Add normalized text assertion**

Normalize both actual and expected prompt with `.replace(/\r\n/g, '\n')` before `assert.equal`.

- [ ] **Step 2: Run `node tests/test-license-admin.mjs` and verify failure is not only newline formatting**

Expected: either PASS or expose a different content mismatch that can be fixed surgically.

- [ ] **Step 3: Implement normalized assertion only if HTML content is not the defect**

Do not alter license protocol or issuer key; only normalize test text if the HTML is intentionally identical.

- [ ] **Step 4: Run targeted test**

Expected: PASS.

### Task 3: Bật công cụ Poppler local cho kiểm thử PDF

**Files:**
- Environment only: no source edit unless test discovery needs a clear setup error.
- Test: `test-bank-tabs.mjs`, `test-export-golden.mjs`, `test-format-everywhere.mjs`, `test-pdf-*.mjs`, `test-print-*.mjs`, `test-report-upgrade.mjs`, `test-forestry-pdf-scale.mjs`

- [ ] **Step 1: Detect `pdfinfo` and `pdftotext` in PATH**

Run: `Get-Command pdfinfo,pdftotext -ErrorAction SilentlyContinue`

Expected: both commands resolve; if missing, install Poppler via approved local package manager or use existing CI evidence rather than changing product code.

- [ ] **Step 2: Run PDF-related tests**

Run the 8 listed test files separately with `npm run test:*` or `node tests/test-*.mjs`.

Expected: PASS; if output differs only in hash/layout, inspect product code; if all PDF tests depend on missing binaries, mark environment PENDING.

- [ ] **Step 3: Re-run full `npm test`**

Expected: all local tests pass with Poppler, or remaining failures identify confirmed code defects.

### Task 4: Rà lại workspace và xác nhận diff

**Files:**
- No created/generated artifacts unless test fixes require changes.

- [ ] **Step 1: Run app lint/build again**

Run: `npm run lint -- --max-warnings 0; npm run build`

Expected: lint PASS, build PASS.

- [ ] **Step 2: Run desktop focused tests again**

Run: `test-template-refresh.js`, `test-session-check.js`, `test-workflow-hardening.mjs`, `test-installer-fence-release.js`, `test-menu-open-config.js`, `test-build-info.mjs`

Expected: PASS.

- [ ] **Step 3: Verify clean diff and list only intentional files**

Run: `git diff --stat; git diff --name-only; git status --porcelain=v1`

Expected: only test files or confirmed product fix files.

### Task 5: Sửa regression phụ thuộc ExcelJS stream

**Files:**
- Modify: `app/tests/test-dependency-security.mjs`
- Test: `app/tests/test-dependency-security.mjs`

**Interfaces:**
- Consumes: ExcelJS normal read/write APIs and the locked `unzipper` package.
- Produces: dependency security test verifies buffer/file read, direct unzipper archive stream, Zip Slip package floor, and bad ZIP rejection without using ExcelJS `WorkbookReader` because that API is not used by app code and is incompatible with the generated fixture in ExcelJS 4.4.0.

- [ ] **Step 1: Replace the failing ExcelJS stream-reader loop with direct unzipper archive verification**

Open the generated XLSX through `require('unzipper').Open.file(file)`, assert workbook and worksheet entries exist, and keep normal ExcelJS buffer/file read assertions.

- [ ] **Step 2: Run `node tests/test-dependency-security.mjs` under Node 22**

Expected: PASS with no dependency manifest change.

- [ ] **Step 3: Re-run `npm.cmd test`**

Expected: no remaining dependency-security failure; PDF golden mismatch remains separate toolchain-sensitive evidence if Poppler 26 differs from the repository CI Poppler.
