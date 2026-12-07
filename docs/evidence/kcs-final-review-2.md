# KCS final review 2 (độc lập) - 44f3b43..93047a3

Verdict: PASS có lưu ý. Mã sản phẩm không đổi (487c11b..93047a3 chỉ chạm tests, docs, ci.yml, BUILD_INFO/CHANGELOG/manifest/hồ sơ .md; không có desktop-app/build hay mã ứng dụng).

(a) Cổng xuất: Get-ExportGateFailures bắt FAIL/NOT_RUN/thiếu trạng thái/thiếu ca/xuất trước nâng cấp lỗi; được dot-source và gọi trước ketLuan='PASS' (throw -> catch). test-export-gate có 1 ca dương + 5 ca âm, chạy trong ci.yml. Bằng chứng thực: attempt 1 job 146300314204 cổng đã throw "ca2-im-lang: xuat = FAIL (mã 1)". Khe: $results.xuat null (xuất trước nâng cấp không chạy) được coi là bỏ qua, nhưng ca.xuat rỗng vẫn bị bắt.
(b) Click-Closing: giữ nguyên 3 lần bấm chuột, thêm InvokePattern có log; khẳng định mã thoát/đáp án nằm ngoài hàm nên không đổi. Rủi ro che lỗi thấp (Invoke là cùng handler Click).
(c) Khối cài lại đè: chỉ thêm, không nới khẳng định cũ; deepEqual trên SHA-256, cây dữ liệu, sổ đăng ký, danh mục, app.asar/exe; không tautological.
(d) Docs khớp mã: installer.nsh chỉ có customInit/customInstall; HAK-CapPhep-MoiApp.html dòng 355 exportIssuer, companyKey theo tên.
CI: run 47718490299 attempt 2 success, 9 job, head 93047a3. Attempt 1: production-mode-install và upgrade-tests fail.
 - production-mode-install: mọi PDF + TNDN/WO.xlsx của ca2 khác; xuất trước 23:58:29Z, ca2 xuất 23:59:54-00:00:25Z vượt nửa đêm UTC. Phù hợp nhưng diff nội dung ngày không in ra log -> suy luận, chưa chứng minh; --ignore-print-time chỉ che giờ, không che ngày. Flake tiềm ẩn còn nguyên.
 - upgrade-tests: lỗi thật là locator.click timeout 30s chờ tab 'Thông tin công ty' tại windows-installer-upgrade.mjs:360 (trước khối cài lại đè), KHÔNG phải launcher-ui. Giải thích "launcher-ui flake" không được log hỗ trợ.
