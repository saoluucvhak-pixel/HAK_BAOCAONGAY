# Theme kính (Sương, Lục, Đêm) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Đưa 3 theme kính đã có CSS (`frost`, `forest`, `night`) vào bộ chọn giao diện, mặc định Kính Sương cho máy chưa có lựa chọn, đồng bộ với Cài đặt, đạt WCAG AA.

**Architecture:** Nạp `glass-themes.css`, mở rộng `SKINS` + script `<head>` + `<select>`, thêm điều khiển giao diện thứ hai trong Cài đặt dùng chung khóa lưu `baocaongay_ui_theme`, đồng bộ qua `eventBus` sự kiện `theme:change`.

**Tech Stack:** Vite, JS module, CSS (`light-dark()`, nested CSS), Playwright cho test giao diện (`tests/*.mjs`).

**Spec:** `docs/superpowers/specs/2026-11-28-glass-themes-design.md`

## Global Constraints

- Màu chính: Kính Sương `#175C9C`, Kính Lục `#20653E`, Kính Đêm `#59DCEA` (nền tối `#0D1D2C`) — giá trị sáng/tối đã có trong `app/src/styles/glass-themes.css`, chỉ đổi khi test AA fail.
- 5 theme cũ (`luxe`, `classic`, `navy`, `ngoc`, `neutral`) và lựa chọn đã lưu giữ nguyên; `luxe` = không gắn `data-skin`.
- Khóa lưu: `baocaongay_ui_theme` = `{ skin, mode }`; không ghi vào dữ liệu nghiệp vụ/sao lưu.
- Chữ thường ≥ 4,5:1 (sáng + tối); kính mờ chỉ ở `.side`, `.topbar`; bảng/ô nhập/hộp thoại nền đặc; có nền đặc dự phòng khi blur/ảnh không có.
- File xuất Excel/Word/PDF giữ màu chuẩn.
- Sau khi sửa `app/`: `npm run build`, `npm run build:config`, chép `app/dist/index.html` → `desktop-app/app/index.html`.

## Review Focus

- localStorage bị chặn/lỗi (chế độ riêng tư) → mặc định Kính Sương, không lỗi script.
- Khóa lưu có `skin` lạ hoặc rỗng → rơi về Kính Sương, không về Luxe.
- Đã lưu `luxe` → vẫn Luxe sau tải lại (không bị đổi sang Kính Sương).
- Đổi ở bộ chọn menu trái → mục Cài đặt cập nhật, và ngược lại; tải lại vẫn đúng.
- Cửa sổ hẹp / phóng 150%: thanh điều hướng không tràn ngang, mục menu bấm được.

---

### Task 1: Nối 3 skin vào bộ chọn và mặc định Kính Sương

**Files:**
- Modify: `app/src/styles/main.css` (thêm `@import "./glass-themes.css";` — hoặc import trong entry nếu `main.css` không dùng @import; giữ đúng thứ tự để glass ghi đè sau token)
- Modify: `app/src/components/theme-picker.js`
- Modify: `app/index.html` (script `<head>` dòng ~19-23; `<select id="themeSkin">` dòng ~43)
- Test: `app/tests/test-theme-picker.mjs`

**Interfaces:**
- Produces: `SKINS` gồm `['frost','forest','night','luxe','classic','navy','ngoc','neutral']`; `DEFAULT_SKIN = 'frost'`; `loadTheme(): {skin, mode}` trả `frost` khi không có/không hợp lệ; `applyTheme(t)` gắn `data-skin` cho mọi skin ≠ `luxe`.

- [ ] **Step 1: Sửa test trước** — trong `test-theme-picker.mjs`: bảng `EXPECT` thêm `frost: ['#175c9c','#9ed3ff']`, `forest: ['#20653e','#9ce3b3']`, `night: ['#176277','#59dcea']`; kiểm tra mặc định mới: `#themeSkin` = `frost`; thêm test: ghi `localStorage` `{skin:'luxe',mode:'auto'}` rồi reload → `#themeSkin` = `luxe` và `--accent` = `#1d3a63`; thêm test: chọn `night` ở `#themeSkin` → `#themeMode` tự thành `dark`.
- [ ] **Step 2: Chạy `npm run build && node tests/test-theme-picker.mjs`**, kỳ vọng FAIL ở mặc định/`frost`.
- [ ] **Step 3: Implement** — `main.css` nạp glass CSS; `theme-picker.js`: cập nhật `SKINS`, `DEFAULT_SKIN`, `loadTheme` (không có khóa → `frost`; đã lưu skin hợp lệ → giữ), và trong `onChange` nếu `skin === 'night'` thì đặt `mode = 'dark'` và `modeSel.value = 'dark'`. Script `<head>`: regex nhận cả 3 skin mới; nếu không có khóa hoặc `skin` rỗng/lạ → gắn `data-skin="frost"`; nếu `skin === 'luxe'` → không gắn. Thêm 3 `<option>` (Kính Sương, Kính Lục, Kính Đêm) lên đầu `#themeSkin`, `value` lần lượt `frost`, `forest`, `night`.
- [ ] **Step 4: Chạy lại test**, kỳ vọng toàn bộ OK.
- [ ] **Step 5: Commit** `feat: add glass themes to the picker`.

### Task 2: Đồng bộ mục Cài đặt → Giao diện

**Files:**
- Modify: `app/index.html` (thẻ "Giao diện" trong `#settingsGeneral`, ngay trên thẻ "Định dạng số trên báo cáo")
- Modify: `app/src/components/theme-picker.js`
- Test: `app/tests/test-theme-picker.mjs`

**Interfaces:**
- Consumes: `#themeSkin`, `#themeMode`, `applyTheme`, `eventBus.emit('theme:change', t)`.
- Produces: `#settingsThemeSkin`, `#settingsThemeMode` (cùng danh sách option với menu trái).

- [ ] **Step 1: Test** — đổi `#settingsThemeSkin` sang `forest` → `#themeSkin` = `forest`, `--accent` đúng, tải lại vẫn `forest`; đổi `#themeMode` ở menu trái sang `dark` → `#settingsThemeMode` = `dark`.
- [ ] **Step 2: Chạy**, kỳ vọng FAIL (phần tử chưa có).
- [ ] **Step 3: Implement** — thêm thẻ HTML; `initThemePicker` gắn thêm cặp điều khiển thứ hai: dùng một hàm `commit({skin, mode})` chung (áp, lưu, cập nhật cả hai cặp select); `night` → ép `dark` ở mọi nguồn thay đổi. Lắng nghe `theme:change` nếu cần.
- [ ] **Step 4: Chạy lại test**, kỳ vọng OK.
- [ ] **Step 5: Commit** `feat: sync appearance setting with the quick picker`.

### Task 3: Tương phản AA cho 3 skin (sáng + tối)

**Files:**
- Modify: `app/tests/test-hak-theme.mjs` (hoặc thêm `app/tests/test-glass-themes.mjs` + script `test:glass-themes` trong `package.json`, thêm vào `tests/run-all.mjs` nếu file đó liệt kê)
- Modify (nếu fail): `app/src/styles/glass-themes.css`

**Interfaces:**
- Consumes: token `--ink --panel --muted --bg --accent --accent-ink --side --side-ink --err --ok --warn --head --hover --button-line --line` trong `glass-themes.css`, đã dùng `light-dark(sáng, tối)`; test phải tự tách cặp giá trị sáng/tối của từng token (test hiện tại chỉ đọc hex trực tiếp trong `main.css`).

- [ ] **Step 1: Viết test** — với mỗi skin ∈ {frost, forest, night} và mỗi chế độ ∈ {sáng, tối}: tính tỉ lệ cho các cặp `ink/bg`, `ink/panel`, `muted/panel`, `muted/bg`, `accent-ink/accent`, `side-ink/side`, `err/panel`, `ok/panel`, `warn/panel`, `accent/panel` đều ≥ 4,5; `ink/head`, `ink/hover` ≥ 4,5. In từng cặp fail.
- [ ] **Step 2: Chạy**; ghi lại cặp nào fail.
- [ ] **Step 3: Sửa token** trong `glass-themes.css` chỉ cho cặp fail (đổi sáng/tối của token tương ứng, giữ nguyên màu chính đã chốt cho nút `--accent` nếu chữ trên nút đạt, nếu không đổi `--accent-ink`).
- [ ] **Step 4: Chạy lại**, kỳ vọng 0 fail; chạy `npm run test:hak-theme`.
- [ ] **Step 5: Commit** `test: enforce AA contrast on glass themes`.

### Task 4: Cửa sổ hẹp và phóng 150%

**Files:**
- Test: `app/tests/test-theme-picker.mjs` (hoặc `tests/test-glass-themes.mjs`)
- Modify (nếu fail): `app/src/styles/main.css`, `app/src/styles/glass-themes.css`

- [ ] **Step 1: Test** — cho mỗi skin mới, đặt viewport 853×480 (tương đương 150% trên 1280×720) và 400×800: `document.documentElement.scrollWidth <= innerWidth`, và mỗi `.side .item` có thể `click()` và đưa tới đúng section (vd. `data-target="cauhinh"` → `#sec-cauhinh` hiện).
- [ ] **Step 2: Chạy**; nếu fail ghi lại điều kiện.
- [ ] **Step 3: Sửa CSS tối thiểu** (cho phép cuộn dọc của `.side`, rút gọn padding ở cửa sổ hẹp) chỉ khi test fail.
- [ ] **Step 4: Chạy lại**, kỳ vọng OK. Kiểm tra bằng chụp ảnh màn hình 3 skin × sáng/tối ở màn Danh mục, bảng báo cáo, biểu mẫu Cấu hình, hộp thoại; xem bằng mắt rồi ghi nhận xét vào commit message.
- [ ] **Step 5: Commit** `fix: keep navigation usable in narrow windows`.

### Task 5: Logo cây thông

**Files:**
- Create: `app/src/assets/logo-pine.svg` (cây thông 3 tầng tán + thân, `viewBox="0 0 64 64"`, tự vẽ)
- Modify: `app/src/styles/main.css` (`.side .brand::before` dòng ~157: dùng logo làm `background-image` thay cho gradient vàng, giữ kích thước 42×42 và màu dự phòng)
- Modify: `app/index.html` (thêm `<link rel="icon" type="image/svg+xml" href="/src/assets/logo-pine.svg">`)
- Modify: `desktop-app/build/icon.png` (1024×1024), `desktop-app/build/icon.ico` (có các cỡ 16, 24, 32, 48, 64, 128, 256)
- Test: `app/tests/test-theme-picker.mjs` (hoặc `tests/test-logo.mjs`)

**Interfaces:**
- Produces: `logo-pine.svg` dùng chung cho menu, favicon và để dựng `icon.png`/`icon.ico` (script tạm trong thư mục scratchpad, không commit, dùng `cairosvg` hoặc Pillow tự vẽ lại cùng hình).

- [ ] **Step 1: Test** — trên bản build: `.side .brand` có `::before` với `background-image` chứa `logo-pine` (hoặc data URI của nó); `<link rel="icon">` trỏ tới logo; file `icon.png` rộng 1024, `icon.ico` có ≥ 6 cỡ (đọc header ICO).
- [ ] **Step 2: Chạy**, kỳ vọng FAIL.
- [ ] **Step 3: Implement** — vẽ SVG; cập nhật CSS và favicon; sinh `icon.png`/`icon.ico` từ cùng hình bằng Pillow.
- [ ] **Step 4: Chạy lại test**; chụp màn hình menu ở Kính Sương, Kính Lục, Kính Đêm (sáng/tối) để xem logo đọc rõ.
- [ ] **Step 5: Commit** `feat: pine tree logo`.

### Task 6: Dựng, đồng bộ app desktop, chạy toàn bộ kiểm tra

**Files:**
- Modify: `app/dist/index.html`, `app/config.html` (do build sinh ra), `desktop-app/app/index.html`

- [ ] **Step 1:** `cd app && npm run build && npm run build:config`
- [ ] **Step 2:** `cp app/dist/index.html desktop-app/app/index.html`; `node scripts/verify-build.mjs --committed`
- [ ] **Step 3:** `npm run lint -- --max-warnings 0 && npm test && npm run test:ui`, kỳ vọng tất cả PASS.
- [ ] **Step 4: Commit** `build: rebuild app with glass themes`.
