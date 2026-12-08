# Rà soát LC-07, LC-25, LC-26, LC-30, LC-32

Nền: HEAD `0915159`. Trích nguyên văn từ `HAK_ACCEPTANCE_MATRIX.md` (cột tình huống/kỳ vọng). Danh mục gốc `HAK_APP_ACCEPTANCE_CHECKLIST.md` (V1.0 của Group) KHÔNG nằm trong repo (`HAK_BAOCAONGAY_ACCEPTANCE_CHECKLIST.md` dòng 46 chỉ viện dẫn nó), nên văn bản yêu cầu gốc là dòng ma trận.

Ghi chú phạm vi: `desktop-app/licensing/HAK-CapPhep-MoiApp.html` có trong repo, nhưng đó là bản sao của issuer License Center dùng chung. Theo ràng buộc của lượt này, không sửa issuer/vault/khóa/giao thức ký/chính sách. Mọi lỗi tìm thấy ở HTML này là bàn giao cho chủ sở hữu License Center, không phải lỗi tích hợp phía BAOCAONGAY.

Kiểm chạy lại cục bộ: `node app/tests/test-license-issuer-lc.mjs` (Chromium, Playwright) kết thúc `PASS`, in ghi chú LC-25/26... như dưới. Test này thêm ở `1dd4ec0`, CI tham chiếu trong `audit-C.md`: run 47652994246, SHA `33290a8`, 9/9 xanh (job `build-test` chạy mọi `app/tests/test-*.mjs`).

| ID | Yêu cầu (nguyên văn ma trận) | Thuộc | Trạng thái ma trận | Đề xuất |
|---|---|---|---|---|
| LC-07 | "MST sai/thiếu hoặc xung đột: cách ly, xử lý thủ công" | Chia đôi: app = BAOCAONGAY; danh mục/xung đột ở issuer = License Center | PARTIAL | PARTIAL |
| LC-25 | "Tự khóa, khóa tay, reload: cần xác thực lại" | License Center (kho khóa) | NOT_RUN | PARTIAL (reload đã có test; thiếu khóa tay/tự khóa) |
| LC-26 | "Re-auth cho reset/export vault/đổi password/batch" | License Center (vault) | PARTIAL | PARTIAL |
| LC-30 | "Sổ phát hành có journal; lỗi ghi sổ không báo thành công" | License Center (sổ phát hành) | PARTIAL | PARTIAL |
| LC-32 | "Backup/restore danh mục không đổi key, không mất lịch sử" | License Center (danh mục, sổ) | NOT_RUN | PARTIAL |

## LC-07
- Phía BAOCAONGAY: `desktop-app/registry.js` (`normalizeMst` → INVALID_MST; migration v1 đưa MST sai/trùng vào `recovery_required`, DUPLICATE_MST dòng 191, 393, 414, 481), `workspaces.js:134`; `test-registry.js` (CI Windows); commit `487c11b` thêm giải thích `recovery_required` trước khi thoát (TC-36). Không tự gán MST thiếu. Không phát hiện lỗi.
- Phía issuer: MST sai/thiếu bị từ chối (`test-license-issuer-lc.mjs`, LC-05/LC-10). Xung đột MST: khóa danh sách công ty là tên công ty chuẩn hóa (`HAK-CapPhep-MoiApp.html` dòng 531, 604-610), không kiểm MST trùng, nên hai công ty khác tên cùng MST đều được lưu (ghi nhận ở `audit-C.md`; chưa có test khẳng định, suy ra từ mã, khớp thử trực tiếp trước đó).
- Lỗi tích hợp BAOCAONGAY: không. App vẫn chặn khi nạp giấy phép trùng MST (DUPLICATE_MST). Giữ PARTIAL.
- Bàn giao: chủ sở hữu License Center quyết định có chặn/cảnh báo MST trùng trong danh mục không; nếu có, thêm kiểm MST và test, rồi mới xét PASS.

## LC-25
- Có: reload giữ vault nhưng ký phải nhập lại mật khẩu, sai mật khẩu bị từ chối (`test-license-issuer-lc.mjs` dòng 138-150).
- Thiếu: không có nút khóa tay và không tự khóa theo thời gian trong issuer (khóa mở suốt đời tab). Đây là thiếu chức năng của issuer, không phải của BAOCAONGAY.
- Không có lỗi BAOCAONGAY. Đúng trạng thái là PARTIAL (nửa "reload" đã chạy; "tự khóa, khóa tay" chưa có chức năng), không còn NOT_RUN. Không thể nâng PASS.
- Bàn giao: thêm khóa tay và tự khóa (idle) ở issuer hoặc ghi N/A nếu chuẩn không đòi.

## LC-26
- Có: khôi phục luôn đòi nhập lại mật khẩu khóa (`test-license-admin-moiapp.mjs`, `windows-moiapp-recovery-csharp.mjs`).
- Thiếu: nút "Tải bản sao khóa đã mã hóa" (`exportIssuer`, dòng 355) tải `readVault()` không đòi mật khẩu (tệp đã mã hóa); không có đổi mật khẩu/ký hàng loạt để kiểm.
- Không có lỗi BAOCAONGAY. Giữ PARTIAL. Bàn giao: owner quyết định có đòi mật khẩu khi xuất vault không.

## LC-30
- Có: `setItem` sổ ném lỗi, không hiện mã, không tải tệp, không báo "Đã cấp", sổ không đổi; ghi sổ trước khi trả mã (dòng 727-731 issuer; test dòng 342-362). Lần bị từ chối không ghi sổ.
- Thiếu: sổ là mảng `localStorage` cắt 1000 dòng (dòng 654), chưa là journal giao dịch.
- Không có lỗi BAOCAONGAY. Giữ PARTIAL. Bàn giao: owner cân nhắc journal (pha prepared/committed) cho sổ.

## LC-32
- Có: xuất/nhập danh sách công ty không đổi/sinh khóa, trùng tên giữ dữ liệu cũ, tệp xuất không chứa khóa/mật khẩu (test dòng 394-452).
- Thiếu: sổ phát hành chỉ xuất được, không nhập lại được, nên đổi máy/HTML là mất lịch sử nếu không giữ tệp; khôi phục vault `.hakkey` đã kiểm ở LC-28.
- Không có lỗi BAOCAONGAY. Đúng trạng thái PARTIAL (không còn NOT_RUN). Bàn giao: owner thêm nhập sổ hoặc ghi giới hạn.

## Đề xuất đổi trạng thái (không áp dụng)
- LC-25: NOT_RUN → PARTIAL (reload đã có test chạy trên CI `33290a8`).
- LC-32: NOT_RUN → PARTIAL (xuất/nhập danh mục đã có test).
- LC-07, LC-26, LC-30: giữ PARTIAL.
- Không có dòng nào đủ điều kiện PASS; không sửa mã BAOCAONGAY.
