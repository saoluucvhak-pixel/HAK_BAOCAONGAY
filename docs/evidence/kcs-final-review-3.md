# KCS final review 3 (độc lập, chỉ đọc)
Nhánh claude/acceptance-docs, HEAD 23e0c58, mã sản phẩm b63e086.

## Kết luận: ĐẠT, không phát hiện lỗi chặn.

## 1. Diff mã sản phẩm 487c11b..b63e086 (desktop-app, app)
- Mã sản phẩm duy nhất đổi: desktop-app/licensing/Program.cs (+21 dòng, 0 dòng xóa): thêm using InteropServices, P/Invoke FreeConsole/GetConsoleProcessList, regex DialogCommand, hàm DetachOwnConsole (dòng 34-50), một lời gọi ở đầu Main (dòng 56).
- Chỉ tách console khi args[0] thuộc enroll|login|step-up|manage-users|install-auth|configure-account|choose-workspace|new-workspace|choose-removed|prompt-text VÀ console chỉ có 1 tiến trình (chính helper). Mọi lệnh khác (kể cả --hak-check-license, recovery) return sớm.
- Không đổi stdout (chỉ giải phóng console, đầu ra chuyển hướng bằng ống vẫn dùng), mã thoát, phân tích đối số, chính sách. Ngoại lệ bị nuốt (catch) chỉ để giữ hành vi cũ. Không có chuỗi bí mật, khóa, log mới. Diff không chạm Product ID/App ID/khóa công khai (publicKeyX trong BUILD_INFO.json:10 không đổi)/Recovery HAKR1 TẮT/license policy.
- Các tệp còn lại là test: app/tests/windows-installer-upgrade.mjs (thêm ca cài đè, đổi điều kiện chờ sang trạng thái), compare-exports.mjs (chi tiết lỗi), export-gate.ps1 + test-export-gate.ps1 (mới), production-upgrade-flow.ps1 (cổng xuất, chờ qua nửa đêm), test-helper-*.js, test-isolation-abca.js, test-helper-no-console-window.ps1, test-launcher-ui.ps1. Không có mã sản phẩm khác.

## 2. b63e086..23e0c58 --stat
Chỉ 7 tệp tài liệu/siêu dữ liệu: BUILD_INFO.json, CHANGELOG.md, HAK_HANDOVER_2.7.1.md, HAK_IMPLEMENTATION_MANIFEST.json, HAK_KCS_DOSSIER.md, HAK_PROGRESS.md, docs/PHUONG_AN_ROLLBACK_VA_NANG_CAP_2.7.1.md (14+, 12-). Không có mã.

## 3. Đối chiếu SHA-256 EXE 793806e6...cf457
Khớp ở: BUILD_INFO.json:28; HAK_KCS_DOSSIER.md:6; HAK_PROGRESS.md:7; HAK_HANDOVER_2.7.1.md:50; HAK_IMPLEMENTATION_MANIFEST.json:18; docs/PHUONG_AN_ROLLBACK_VA_NANG_CAP_2.7.1.md:17 (nguồn b63e086 ở dòng 18). `grep 7d8eb173` toàn repo (trừ .git): 0 kết quả. Lưu ý không phải lỗi: BUILD_INFO.json:15 sha256 3f37a64a... là bộ cài 2.7.0 đang phát hành (currentProductionInstaller), đúng chủ ý.

## 4. test-launcher-ui.ps1
- Không giảm assertion: các kiểm tra cũ giữ nguyên; thêm kiểm tra nút Đăng ký lại bị tắt khi chưa chọn, sai MST, Hủy/đóng cửa sổ trả mã 1 và không có đầu ra, đọc lại giá trị ô nhập, mã thoát 0 của Xác nhận/Đăng ký lại.
- Không che lỗi bằng retry: không có vòng lặp bấm lại; Click-Checked (dòng ~148) bấm đúng một lần sau khi kiểm điểm bấm thuộc hộp; Wait-Until (dòng ~122-127) chờ theo điều kiện, hết hạn thì THROW kèm trạng thái (15 s/10 s/5 s/2 s, không tăng so với trước: WaitForExit 15000 cũ). Start-Sleep còn lại (dòng 56, 72-76, 105, 184) là thăm dò cửa sổ/kiểm ÂM 800 ms/ca cũ, không che lỗi. Thay Start-Process bằng ProcessStartInfo CreateNoWindow (đúng gốc lỗi console phủ hộp).
- Gợi ý nhỏ, không chặn: ca đầu (dòng 72-76) vẫn dùng sleep cố định kiểu cũ.

## 5. Job 146343752147 (release-installer, run 47732148066)
- Checkout đúng b63e0863fb8f99008ffb205956702028157b1bae (log dòng 84-98).
- electron-builder `--publish never` (log dòng 215); không có bước tạo release.
- SHA-256 EXE = 793806e6...cf457 (log dòng 252, 273).
- Attestation build provenance tạo cho "Báo cáo ngày Setup 2.7.1.exe@sha256:793806e6..." (dòng 283), ký Sigstore Public Good, Rekor, https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/attestations/77263126 (dòng 284-335).
- Lưu ý: log không in trực tiếp giá trị input `publish`; suy ra publish=false từ `--publish never` và thiếu bước phát hành. Không ký Authenticode (NotSigned, đúng như ghi trong BUILD_INFO.json:12).
