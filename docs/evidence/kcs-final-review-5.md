# KCS final review 5 (chỉ đọc) - nhánh claude/acceptance-docs, HEAD fc097b6

Reviewer độc lập (agent), không push/dispatch/ký. Không phải chữ ký KCS của con người.
EXE ứng viên: SHA-256 255297490d9694e773dd1b93c5f0c9c7208e8c1f57629e582bc18447fdc80775, nguồn 185311c, run 47824076624, job 146645739902; CI run 47824089379.

## 1. Diff sản phẩm b63e086..185311c (app/src, preload.js: không đổi; chỉ 5 tệp)
- desktop-app/main.js:546-562 (TC-41): hàm `own()` chỉ nhận thuộc tính sở hữu của object IPC; thuộc tính kế thừa prototype bị bỏ. Chặt hơn, không mở bypass; alias XuatHang/XUATHANG vẫn dùng `own`. Test: desktop-app/tests/test-company-config-matrix.js (khối TC-41 mới, chỉ thêm).
- desktop-app/licensing/Program.cs:334 và :348: `ResolveRecoveryTarget(QaRecoveryUser())`. Hai chỗ gọi nằm trong `if (policy.qa && ... "prepare-reset-qa")` (dòng ~328) và `"accept-reset-qa"` (dòng ~340). `QaRecoveryUser()` (dòng 813) chỉ đọc env HAK_QA_RECOVERY_USER, không có nơi gọi nào khác (grep). Đường production (Program.cs:459, :501 dùng `typedName`; AccountStore.cs:608 dùng null) không đổi. Kết luận: chỉ gọi trong nhánh policy.qa.
- Program.cs:884-890 (ValidateSource gid): gid phải đúng một giá trị khớp `^[0-9]{1,12}$`, từ chối gid lặp/rỗng/chữ/âm/ký tự lạ. Chỉ thắt chặt, áp cho PhieuCan/DNTT bắt buộc và HDNCC/Hosokeo tùy chọn. Không đổi origin/path đã có.
- desktop-app/scripts/scan-release-artifact.mjs (mới, 57 dòng): quét cây win-unpacked tìm khóa riêng PEM, JWK có `d`, tệp *.pem; đọc chính sách nhúng trong HAK-License(.exe) và bắt buộc qa=false, recovery=false, publicKey = aS9Vy_CfraLPjzI_TEcJWjDoccAnhxdN_E54iPQOE_E; thiếu helper hoặc thiếu chính sách = lỗi. Không quét chuỗi HAK_QA_* (đúng, vì cổng policy.qa). Hạn chế nhỏ: chỉ khớp chính sách đầu tiên, bỏ qua tệp >400MB; không chặn đạt.
- .github/workflows/release-installer.yml:186-188: thêm bước RC-58 chạy trên desktop-app/release/win-unpacked, đặt giữa verify-fuses và audit-installer, không có continue-on-error. ci.yml:73 thêm test-scan-release-artifact.mjs.
- Không đổi Product ID/App ID (BUILD_INFO.json:3-4), khóa công khai, chính sách giấy phép, Recovery OFF (log job xác nhận). Không có bí mật nào trong diff (khóa trong test được ghép chuỗi tại chỗ, không phải khóa thật).
- Kết luận mục 1: đúng, đủ, không mở bypass.

## 2. Job 146645739902 (gh api, đã tải log)
- conclusion=success, head_sha=185311c6de28feff171f79eab7139e0346c577aa, run 47824076624.
- Log dòng 215: `electron-builder --win --x64 --publish never`. Bước "Publish Setup..." = skipped; bước "Require green CI..." = skipped (chạy dispatch kiểm thử, publish=false).
- Log dòng 252/278: SHA-256 = 255297490d9694e773dd1b93c5f0c9c7208e8c1f57629e582bc18447fdc80775.
- Log dòng 265: "RC-58: cây đóng gói production sạch (qa=false, recovery=false, khóa công khai chính thức...)" chạy trên cây thật win-unpacked (dòng 255-265, sau verify-fuses "Cờ bảo mật đạt").
- Log dòng 279-340: attestation Build Provenance cho `...Setup 2.7.1.exe@sha256:255297490d...`, Sigstore Public Good, Rekor, attestations/77497303.
- CI run 47824089379: head_sha 185311c, success, 9/9 job success.

## 3. Nhất quán SHA-256 mới
Đủ 64 ký tự, 1 lần mỗi tệp, cùng run 47824076624: BUILD_INFO.json:28 (và ciRun 47824089379), HAK_KCS_DOSSIER.md:6, HAK_PROGRESS.md:7, HAK_HANDOVER_2.7.1.md, HAK_IMPLEMENTATION_MANIFEST.json, docs/PRODUCTION_UPGRADE_RUNBOOK.md, docs/PHUONG_AN_ROLLBACK_VA_NANG_CAP_2.7.1.md, docs/HO_SO_CHOT_NGHIEM_THU_2.7.1.md. Không còn chuỗi 64 ký tự cũ 793806e6d0... ở đâu. Dossier:6 và Progress:7 ghi 793806e6 là "chỉ là lịch sử".
Còn sót (sửa tài liệu, không đổi trạng thái), chưa chặn:
- CHANGELOG.md:10 vẫn viết "EXE `793806e6…cf457`" như EXE của đợt hiện hành, không đánh dấu lịch sử.
- HAK_ACCEPTANCE_MATRIX.md:22 (G3) và :102 (TC-66) vẫn viết "không tính cho EXE cuối `793806e6…`"; EXE cuối nay là 25529749…. Nên đổi thành 25529749… (nguồn 185311c).
- BUILD_INFO.json:8-9, :23, :25, :30 còn lời cũ: note nói "CHƯA có bộ cài ứng viên nào được dựng từ main" trong khi installerBuilt=true; branch "main" (EXE dựng từ nhánh claude/acceptance-docs, commit 185311c); ciHead 9398a4a "6 job" cũ; nextStep "Dựng bộ cài..." đã làm. Mâu thuẫn nội bộ cần dọn.

## 4. HAK_ACCEPTANCE_MATRIX.md (b63e086..HEAD)
- Không dòng nào lên PASS (đã đối chiếu từng dòng diff TC/LC/RC: TC-02, TC-33, TC-54, LC-12, LC-20, RC-11, RC-12, RC-58 giữ PARTIAL).
- RC-29 (dòng 227), RC-34 (232), RC-44 (242): NOT_RUN→PARTIAL, mỗi dòng dẫn run 47817106667, job 146621958735, SHA b314880, tên test cụ thể (test-dialogs-ui.ps1 hộp thoại thật; test-recovery-qa-gaps.mjs RC-44 giấy phép hết hạn), ghi rõ khóa thử/QA, HAKR1 production TẮT nên không PASS. Test có trong repo (test-dialogs-ui.ps1:382-446). Đủ bằng chứng cho PARTIAL; log run 47817106667 không được tải lại ở đây (dựa vào audit-D.md và dẫn chiếu).
- TC-66 (dòng 102) và RC-59: BLOCKED, lý do thiếu máy Windows đã kích hoạt 2.7.0 hợp lệ, không dùng fixture.
- `node scripts/check-acceptance-counts.mjs .` rc=0: TC 25/39/1/2/5; LC 9/27/0/7/5; BC 26/4; RC 7/49/1/0/3; tổng 210: PASS 67, PARTIAL 119, BLOCKED 2, NOT_RUN 9, N/A 13; "Không lệch".

## 5. Test mới (diff chỉ có 4 dòng xóa, đều là thay thế import/regex mở rộng)
- test-password-recovery.mjs: khối forge ký đúng bằng issuer thử (edSign + canonicalize + DOMAIN), 12 ca sai từng trường (product, machine, installationId, purpose, scope.kind/mst/databaseId/companyId/accountId, requestId, requestHash, type), mỗi ca dùng yêu cầu riêng, khẳng định có RECOVERY_REJECTED và KHÔNG chứa SIGNATURE (từ chối vì trường, không vì chữ ký), cộng ca hai quản trị viên không chạm tài khoản kia. Dòng xóa duy nhất: regex nhật ký thêm `USER_ADDED` (cần vì add-user-qa); mở rộng hợp lý, không làm yếu các khẳng định còn lại.
- test-license-company-fields.mjs: thêm TC-02 (A nạp vào B, giấy phép B nguyên byte, hai chiều) và LC-12 (14 URL xấu x 4 trường + 3 URL tốt); chỉ thêm.
- test-scan-release-artifact.mjs: 9 ca (sạch, qa=true, recovery bật, khóa lạ, thiếu chính sách, PEM, issuer-qa.pem, JWK d, HAK_QA_ không là vi phạm). Mỗi vi phạm được khẳng định bị phát hiện; không hạ ngưỡng.
- windows-installer-upgrade.mjs interruptDuringCopy: bắt buộc quan sát Setup đang ghi tệp rồi mới kill, nếu Setup xong trước thì FAIL (không che); khẳng định mã băm dữ liệu/giấy phép không đổi và Setup chạy lại phục hồi đúng app.asar/exe. Bước `--hak-check-license` sau gián đoạn chỉ ghi nhận, không khẳng định (ghi rõ trong mã).
- production-upgrade-flow.ps1:333-355 phucHoi (+23, 0 xóa): catch ghi ketQua='FAIL' + loi, in "[phục hồi] CHƯA ĐẠT". Lưu ý đã nêu ở review 4: FAIL phucHoi không làm đỏ job; được ghi trung thực, dùng làm bằng chứng tương thích ngược, không phải nghiệm thu nâng cấp.
- test-company-config-matrix.js: thêm khối TC-41 prototype; chỉ thêm.

## Kết luận
Mã sản phẩm: ĐẠT, không phát hiện bypass/rò bí mật/đổi định danh. Chuỗi bằng chứng EXE 25529749 (job, log, attestation, CI 9/9) khớp. Test: không giảm assertion. Cần sửa tài liệu trước khi người KCS ký (không chặn mã): CHANGELOG.md:10, HAK_ACCEPTANCE_MATRIX.md:22 và :102, BUILD_INFO.json:8-9/23/25/30. Quyền ký/phát hành thuộc người KCS và chủ sở hữu.
