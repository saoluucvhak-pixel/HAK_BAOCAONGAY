# Kết quả đợt P0 (07/12/2026) — bằng chứng theo commit, CI, SHA-256

| Hạng mục | Kết quả | Bằng chứng |
|---|---|---|
| CI cuối | 9/9 xanh trên `a579b3c7bd836fe1abac81efec439de9932dcaa8` | run 47886032006 |
| Run `47854055860` (73c8d16a) | Bị hủy (cancelled) bởi lần đẩy mới hơn; không dùng để nghiệm thu. Không xác định được tác nhân hủy từ API | jobs: 5 cancelled, 2 success |
| Lỗi harness TC-41 (`require is not defined`) + lint | Sửa 451f0e6 | log run 47855088116 |
| Lỗi sản phẩm: `gid` không phải số nguyên được nhận | Sửa 8d85f91 (+ test `test-source-validator.js`) | TC-41 trên app.asar phát hiện |
| Lỗi sản phẩm: DRAINING từ chối bước ghi của bản sao lưu đang chạy | Sửa b4a9f31 (`authz continuation` + test) | TC-65 trên EXE đóng gói; tệp + manifest xuất hiện sau sửa |
| Thời gian TC-65 | ~190s (run 47886032006); pha lâu nhất 18,4s; không treo/retry; timeout về 8 phút | log bước "E2E three companies" |
| LC-01 issuer lịch sử 2.6.0/2.6.1 | PASS trên Windows CI (khóa thử) | bước 'Historical issuers', 20s |
| EXE ứng viên | `f1e898b881eb0afc77861b25b5d06e1ef6bc02024f5de8bb056bb69de94aad7c`, artifact 16091244306, run 47890257742 (`publish=false`), attestation 77665640 | verify: run 47890856308 step 8 |
| Authenticode | NotSigned (chờ chủ sở hữu) | job log |

## Chưa làm được (cần điều kiện thật)
- TC-66, RC-59, BC-30: cần máy Windows 10 QA + HAK4/HAKA4 do chủ sở hữu cấp — xem `qa-owner-package-2.7.0-to-2.7.1.md`.
- LC-01 vector production: xem `lc01-historical-vector-request.md`.
- TC-65 còn thiếu: chuyển công ty khi restore đang chạy; đăng xuất/đăng nhập vai trò khác ngay lúc chuyển.
- TC-41 còn thiếu: chạy lại trên EXE production cuối.
- Ký KCS độc lập, ký số, merge/tag/publish: thẩm quyền chủ sở hữu/KCS.
