# Hồ sơ chốt nghiệm thu và điều kiện phát hành — Báo cáo ngày HAK 2.7.1

Lập 07/12/2026. Hồ sơ chuẩn bị cho người KCS có thẩm quyền và chủ sở hữu. **Chưa ký, chưa merge, chưa tag, chưa publish.**

## 1. Ứng viên bị khóa
| Mục | Giá trị |
|---|---|
| Mã sản phẩm | `b63e0863fb8f99008ffb205956702028157b1bae` (các commit sau chỉ đổi tài liệu) |
| EXE | `Báo cáo ngày Setup 2.7.1.exe`, SHA-256 `793806e6d087975e0cca25a2f029ee78bbfdb49c151d98e9e3255df7a26cf457` |
| Dựng | release-installer run 47732148066, job 146343752147, `--publish never`, attestation Sigstore (attestations/77263126) |
| CI | Full CI 9/9 trên HEAD `91a2f80`: [run 47781827911](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/actions/runs/47781827911); trên `8345f26` (thêm test ngắt Setup giữa lúc chép): [run 47778895644](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/actions/runs/47778895644); `fa994c6`: [run 47748752723](https://github.com/saoluucvhak-pixel/HAK_BAOCAONGAY/actions/runs/47748752723); cũng 9/9: run 47732472148 (`23e0c58`), run 47730343317 (`b63e086`) |
| Chính sách | version 2.7.1, Product/App ID `com.hakgroup.baocaongay`, khóa công khai chính thức, QA OFF, Recovery production OFF, chưa ký Authenticode |
Không dựng lại EXE trừ khi có lỗi sản phẩm mới.

## 2. Nâng cấp 2.7.0 đã kích hoạt → 2.7.1 (NOT_RUN)
Thiếu điều kiện: chưa có bản sao hồ sơ 2.7.0 đã kích hoạt hợp lệ trên máy Windows QA cách ly. Không bypass, không trao đổi yêu cầu/phản hồi kích hoạt qua Issue (`allow_public_exchange` tắt).
Quy trình khi có điều kiện (không cần thủ tục cấp phép mới):
1. Máy cách ly: cài 2.7.0 chính thức (`Bao.cao.ngay.Setup.2.7.0.exe`, sha256 `3f37a64a…bd298c`), kích hoạt bằng giấy phép chủ sở hữu cấp kênh riêng, tạo dữ liệu (tài khoản, công ty, báo cáo), ghi lại databaseId, băm dữ liệu, mẫu xuất.
2. Workflow `release-installer.yml`, `production_upgrade=true`, ghim `candidate_run=47732148066`, `candidate_sha256=793806e6…cf457`, `candidate_source_sha=b63e0863…` (đã ghi ở `docs/PHUONG_AN_ROLLBACK_VA_NANG_CAP_2.7.1.md`).
3. Kiểm sau nâng cấp và sau khởi động lại: tài khoản đăng nhập được; giấy phép còn hiệu lực; databaseId và dữ liệu không đổi; mẫu xuất Excel/Word/PDF khớp trước/sau (`compare-exports.mjs`); sao lưu còn đọc được.
Kết quả: chỉ ghi PASS cho TC-66/RC-59/BC-30 khi có bằng chứng trên đúng EXE này.

## 3. Rollback — đối chiếu
- Tiêu chuẩn gốc: yêu cầu nâng cấp/cài lỗi không làm mất dữ liệu và khôi phục được trạng thái dùng được.
- Đã có bằng chứng CI: dữ liệu và giấy phép nằm ngoài thư mục cài (không bị Setup/Repair/Uninstall xóa); Setup bị kill trước khi chép tệp giữ nguyên chương trình/dữ liệu cũ; cài đè hai lần, Repair, gỡ→cài lại giữ giấy phép; sao lưu dữ liệu có test.
- **Đã có (07/12/2026, run 47778895644):** test ngắt Setup giữa lúc chép/thay tệp chương trình — dữ liệu/giấy phép/tài khoản/sao lưu giữ mã băm; chương trình hỏng (0xC000007B) tới khi chạy lại Setup, sau đó phục hồi đúng; cài lại 2.7.0 đè lên 2.7.1 (QA, kích hoạt lại).
- Không có: tự quay lại chương trình cũ (không `customUnInstall`), điều khiển nút Hủy của wizard, rollback trên EXE 2.7.0 production.
- Kết luận: giữ **PARTIAL**. Cài lại 2.7.0 và tương thích ngược dữ liệu 2.7.1 **chưa được kiểm chứng**, không coi là rollback hoàn chỉnh. Không thiết kế rollback tự động trong 2.7.1.

## 4. Hồ sơ cho người KCS
Tài liệu đối chiếu: `HAK_ACCEPTANCE_MATRIX.md` (PASS 67 / PARTIAL 116 / BLOCKED 2 (TC-66, RC-59) / NOT_RUN 12 / N/A 13; `scripts/check-acceptance-counts.mjs` không lệch), `HAK_KCS_DOSSIER.md`, `HAK_PROGRESS.md`, `HAK_CONFORMANCE_REPORT.md`, `BUILD_INFO.json`, `docs/evidence/kcs-final-review*.md` (kcs-final-review-3.md: không phát hiện chặn, khớp SHA-256 ở các tệp).
Người KCS tự kiểm: (a) tải artifact `BaoCaoNgay-installer` từ run 47732148066, tính SHA-256 so với mục 1; (b) `gh attestation verify`; (c) xem CI 9/9; (d) đọc mục NOT_RUN/PARTIAL.

| Xác nhận KCS | |
|---|---|
| Họ tên, chức danh | _(để trống — người có thẩm quyền điền)_ |
| Kết luận / điều kiện kèm theo | |
| Chữ ký, ngày | |

## 5. Phát hành — chuẩn bị, CHƯA thực hiện
Chỉ làm khi chủ sở hữu phê duyệt từng bước:
1. Ký Authenticode: cần chứng chỉ và người giữ khóa; ký lại làm đổi SHA-256 → ghi lại hash và attestation mới, không đổi mã.
2. Merge PR #41 (sau khi KCS ký).
3. Tag theo quy ước `installer-v2.7.1-<n>` và chạy release-installer với `publish=true` bằng đúng SHA đã nghiệm thu.
4. Công bố và cập nhật `BUILD_INFO.json` (currentProductionVersion).
Không đổi phiên bản, Product ID, App ID, chính sách cấp phép; Recovery production giữ OFF.

## 6. Điều kiện trước khi phê duyệt phát hành
- Điều kiện vật lý/giấy phép chưa cung cấp: máy Windows QA + hồ sơ 2.7.0 đã kích hoạt hợp lệ (ca nâng cấp NOT_RUN; kiểm cài lại 2.7.0 lên dữ liệu 2.7.1 cũng cần bản 2.7.0 này).
- Rollback giữ PARTIAL; cài lại 2.7.0 chưa kiểm chứng (xem `PHUONG_AN_ROLLBACK_VA_NANG_CAP_2.7.1.md` mục 1b).
- Người KCS có thẩm quyền ký mục 4; chứng chỉ Authenticode; lệnh merge/tag/publish của chủ sở hữu.
