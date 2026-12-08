# KCS final review 4 (chỉ đọc) - nhánh claude/acceptance-docs, HEAD fa994c62968a

Reviewer độc lập (agent), không push/dispatch/ký. Không phải chữ ký KCS của con người.

## 1. production-upgrade-flow.ps1 (23e0c58..fa994c6): +23 dòng, 0 dòng xóa
- Stat: 8 tệp, 132+/14-. Chỉ ps1 (test), 3 tài liệu, ma trận, dossier, progress, handoff, evidence-3.
- desktop-app/tests/production-upgrade-flow.ps1:333-355 chỉ THÊM bước 5 phucHoi; không xóa/sửa assertion nào có trước (cổng xuất BC-30 dòng 357-359 và ketLuan dòng 360 giữ nguyên).
- Không che lỗi: catch (dòng 350-353) đặt ketQua='FAIL', ghi loi=$_.Exception.Message và in "[phục hồi] CHƯA ĐẠT". Check-License (mustPass mặc định true) và compare dữ liệu (exit != 0 -> throw, dòng 346) đều nằm trong try.
- Không bí mật vào log: chỉ ghi thông điệp lỗi, đường dẫn so sánh, ghi chú tĩnh; không in khóa/phản hồi HAK.
- Điểm cần ghi nhận (không chặn): FAIL của phucHoi KHÔNG làm đỏ job và không ảnh hưởng ketLuan/xuatCong (dòng 360 vẫn PASS; thông điệp dòng 361 chỉ nói "hai ca"). Chấp nhận được CHỈ vì (a) phucHoi được khai báo là bằng chứng tương thích ngược, không phải bằng chứng nâng cấp (dòng 333-334), (b) FAIL vẫn được ghi trung thực vào ket-qua.json và log. Điều kiện: không được trích "PASS job" làm bằng chứng phục hồi; chỉ trích phucHoi.ketQua trong ket-qua.json. Khuyến nghị: thêm phucHoi vào log cuối/ketLuan phụ (vd. ketLuanPhucHoi) hoặc tách job có tín hiệu riêng. Ngoài ra không có bước nào đọc phucHoi sau đó trong .github/scripts (grep rỗng), nên chưa có cổng tự động nào bắt FAIL.
- Tài liệu cập nhật (docs/PHUONG_AN_ROLLBACK_VA_NANG_CAP_2.7.1.md:15, ma trận dòng "Nâng cấp bộ cài") ghi run 47742914809 = PASS; không kiểm lại log run này trong lượt này (chỉ kiểm CI HEAD).

## 2. Mã sản phẩm
`git diff b63e086..fa994c6 -- app/src desktop-app/licensing desktop-app/main.js` = RỖNG (xác nhận). Diff 23e0c58..fa994c6 chỉ chạm tests/ps1 và tài liệu. Đạt.

## 3. Ma trận
- `git diff b63e086..fa994c6 -- HAK_ACCEPTANCE_MATRIX.md`: chỉ (a) mở rộng định nghĩa BLOCKED, (b) cập nhật tổng kết, (c) TC-66 PARTIAL->BLOCKED (dòng 102), (d) RC-59 PARTIAL->BLOCKED (dòng 257), (e) thêm câu bằng chứng cài lại 2.7.0 vào dòng "Nâng cấp bộ cài" (~dòng 325, vẫn PARTIAL/BLOCKED). KHÔNG dòng nào nâng PASS. Đạt.
- TC-66 và RC-59 = BLOCKED, ghi rõ bằng chứng lịch sử/khóa thử không tính nghiệm thu EXE 793806e6.
- `node scripts/check-acceptance-counts.mjs .`: TC 25/39/1 BLOCKED/2/5; RC 7/46/1/3/3; tổng 210: PASS 67, PARTIAL 116, BLOCKED 2, NOT_RUN 12, N/A 13; "Không lệch".
- LỖI TÀI LIỆU còn sót (nên sửa, không đổi trạng thái): HAK_ACCEPTANCE_MATRIX.md:22 (G3) vẫn viết "TC-66/RC-59 đã PASS bằng nâng cấp ... thật từ 2.7.0 production (run 47569361624)", mâu thuẫn với dòng 102/257 BLOCKED. Cũng dòng 102/257 vẫn giữ nguyên đoạn dài "Nâng cấp thật 05/12/2026 ... PASS" sau tiêu đề BLOCKED; đã có câu phủ định đầu dòng nên không vi phạm, nhưng dễ gây hiểu nhầm. Dòng 31 vẫn ghi "(2026-12-06)" dù đếm lại 07/12.

## 4. SHA-256 EXE 793806e6d087975e0cca25a2f029ee78bbfdb49c151d98e9e3255df7a26cf457
- Đầy đủ 64 ký tự: BUILD_INFO.json:28 (installerSha256, cả bản commit lẫn working tree). Dạng rút gọn `793806e6…cf457` nhất quán trong CHANGELOG.md:10, docs/HO_SO_CHOT_NGHIEM_THU_2.7.1.md:19, docs/evidence/kcs-final-review-3.md:15,26,27, ma trận, dossier, progress, handover, manifest. Không thấy giá trị khác. Đạt.

## 5. CI
`gh api runs/47748752723`: head_sha fa994c62968a51427a90a968c3c262cabf903e67, branch claude/acceptance-docs, completed/success; 9/9 job success (desktop-windows-tests, production-mode-install, storage-windows, upgrade-tests, production-equivalent-upgrade, build-test, security-tests, backup-key-export, backup-key-roles). Đạt.

## 6. Lưu ý trạng thái cây làm việc
Có thay đổi CHƯA COMMIT sẵn có (không do reviewer): BUILD_INFO.json (ciRun 47730343317 -> 47748752723), CHANGELOG.md, HAK_IMPLEMENTATION_MANIFEST.json (latestGreenCiSha b63e086 -> fa994c6), HAK_KCS_DOSSIER.md, HAK_PROGRESS.md, docs/HO_SO_CHOT_NGHIEM_THU_2.7.1.md. Review trên HEAD đã commit; các sửa này cần commit có chủ đích (không đổi SHA EXE). Lưu ý CHANGELOG/manifest tham chiếu fa994c6 trong khi các sửa đó sẽ tạo commit mới, nên "HEAD" sau commit sẽ khác fa994c6 (CI 9/9 chỉ thuộc fa994c6).

## Kết luận
(1) Đạt kèm ghi nhận: phucHoi FAIL không làm đỏ job (chấp nhận được vì khai báo tương thích ngược, ghi trung thực; khuyến nghị cổng/tín hiệu riêng). (2) Đạt. (3) Đạt về trạng thái; cần sửa dòng 22 mâu thuẫn. (4) Đạt. (5) Đạt. Không có chặn phát hành trong phạm vi kiểm; TC-66/RC-59 vẫn BLOCKED nên G3 chưa đóng.
