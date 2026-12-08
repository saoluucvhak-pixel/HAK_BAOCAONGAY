# Phân loại 116 tiêu chí PARTIAL

Nguồn: `HAK_ACCEPTANCE_MATRIX.md` (cột bằng chứng), `docs/evidence/audit-*.md`, `HAK_KCS_DOSSIER.md`. Tệp này chỉ phân loại; **không đổi trạng thái tiêu chí nào, không nâng PASS**.

Kiểm: danh sách sinh bằng script đếm dòng trạng thái PARTIAL từ bảng ma trận (210 dòng đọc được: PASS 67, PARTIAL 116, BLOCKED 2, NOT_RUN 12, N/A 13). PARTIAL = TC 39 + LC 27 + BC 4 + RC 46 = **116**; ID khớp 100% với ma trận; tổng theo nhóm = **116**.

Nhóm: **A** = có thể bổ sung kiểm thử tự động (Windows/Linux CI) ngay; **B** = cần máy Windows đã kích hoạt production/máy thật; **C** = thuộc License Center (hand-off); **D** = cần quyết định/thẩm quyền chủ sở hữu hoặc KCS người; **E** = chỉ thiếu cập nhật/đối chiếu tài liệu; **F** = ngoài phạm vi hiện tại/khác.

Ghi chú: gợi ý tệp là đường dẫn có trong repo (`app/tests/`, `desktop-app/tests/`); ví dụ test chưa tồn tại là đề xuất, chưa kiểm là chạy được. Một số nhóm D ghi rõ 'QA/khóa thử; Recovery production TẮT' theo ghi chú chung của ma trận.

| ID | Yêu cầu (rút gọn) | Nguyên nhân PARTIAL | Điều kiện đóng | Nhóm |
|---|---|---|---|---|
| TC-02 | HAKA4 A nạp B: Từ chối, license cũ nguyên vẹn | Chưa có ca 'A nạp B' riêng; CI chỉ từ chối thiếu/sai/sửa phản hồi | Thêm ca CI: phản hồi HAKA4 của A nạp vào yêu cầu B, kỳ vọng từ chối và license cũ nguyên byte. Gợi ý: windows-installer-upgrade.mjs / test-owner-exchange.ps1 | A |
| TC-04 | License A hết hạn: A bị khóa nghiệp vụ, B/C bình thường | Chưa có E2E hai công ty cạnh nhau khi một công ty hết hạn | Thêm E2E Electron: A hết hạn (khóa ghi), B/C vẫn ghi được. Gợi ý: mở rộng app/tests/e2e-roles.mjs hoặc e2e-three-companies.mjs | A |
| TC-05 | Lùi clock A rồi mở B; migration clock: Phát hiện theo policy, không reset … | ClockGuard chỉ có test C#; chưa E2E; xóa file mốc không phát hiện (chủ dự án đã chấp nhận) | Thêm E2E Electron lùi clock A rồi mở B, kiểm mốc chung không reset. Phần xóa file mốc: chấp nhận theo chủ dự án. Gợi ý: e2e-three-companies.mjs + ClockGuardTests.cs | A |
| TC-06 | Gia hạn khác MST/product: Từ chối trước ghi | Product do helper C# kiểm; test registry chỉ phủ MST_MISMATCH | Thêm test C#/Node gia hạn khác product bị từ chối trước ghi. Gợi ý: desktop-app/tests/test-renewal.js | A |
| TC-07 | Hủy/lỗi gia hạn: Giữ license và dữ liệu cũ | Helper C# trong test là giả | Chạy test-renewal với helper C# thật trên Windows CI (hủy/lỗi gia hạn giữ license cũ). Gợi ý: test-renewal.js + job desktop-windows-tests | A |
| TC-11 | Restore khác MST: Từ chối; DB không đổi | Ma trận không nêu giới hạn riêng; bằng chứng ở mức Electron QA (khóa giả lập) | Đối chiếu dòng với e2e-three-companies.mjs và quyết định có nâng được theo quy ước PASS hay không (không tự nâng) | E |
| TC-12 | Restore khác product: Từ chối; DB không đổi | Chưa có ca khác product trên Electron thật (cần bản sao lưu của app khác) | Thêm test: manifest sao lưu tự dựng product khác, kỳ vọng PRODUCT_MISMATCH, DB không đổi. Gợi ý: app/tests/e2e-three-companies.mjs hoặc desktop-app/tests/test-backup-binding.js | A |
| TC-13 | Crash từng pha migration: Resume/rollback nhất quán | Chưa thử lỗi thiết bị Windows thật hoặc mất điện vật lý | Thử mất điện/ngắt thiết bị vật lý trên máy Windows thật theo từng pha migration | B |
| TC-16 | Switch khi backup/OCR/import/sync: Drain/hủy an toàn, không lẫn context | Chưa đủ mọi tình huống drain, gồm restore đang commit qua nhiều tiến trình | Thêm ca đổi công ty khi restore đang commit (nhiều tiến trình Electron). Gợi ý: desktop-app/tests/test-storage-switch-sequence.js | A |
| TC-17 | Form chưa lưu: Lưu/Bỏ/Hủy đúng lựa chọn | Không có 'Lưu' tự động trong hộp thoại đổi công ty | Chủ sở hữu quyết định có cần nút 'Lưu' (hay chấp nhận chỉ Ở lại/Bỏ) rồi mới thêm test | D |
| TC-18 | Rút ổ dữ liệu ngoài: Khóa ghi; không tạo DB trắng | Chưa thử rút ổ thật | Đối chiếu test-storage-vhd.ps1 và test-storage-drive-removal.js (có trong repo, ma trận chưa tham chiếu) với yêu cầu; cập nhật dòng nếu đủ | E |
| TC-19 | Hết dung lượng khi backup/move/restore: Giữ nguồn và backup tốt | Lỗi mô phỏng, chưa thử tháo ổ hay làm đầy đĩa Windows thật | Đối chiếu test-storage-real-enospc.js / test-storage-vhd.ps1 với yêu cầu; phần còn lại thử trên máy thật | E |
| TC-21 | Traversal/junction/symlink/UNC/case: Chặn vượt phạm vi | Chưa thử junction và phân biệt hoa/thường trên Windows thật | Thêm test Windows CI tạo junction và đường dẫn khác hoa/thường, kỳ vọng bị chặn. Gợi ý: desktop-app/tests/test-registry.js | A |
| TC-22 | Gỡ hồ sơ nội bộ/ngoài: Dữ liệu, auth, backup được giữ | Chưa có giao diện gỡ hồ sơ (chỉ API removeCompany) | Tính năng giao diện gỡ hồ sơ chưa nằm trong phạm vi hiện tại; cần quyết định bổ sung hoặc ghi N/A | F |
| TC-23 | Đăng ký lại tombstone: Đúng identity, không reset auth | Chưa có giao diện đăng ký lại (reattach) | Như TC-22 | F |
| TC-24 | Browser storage/temp/drafts: Không đọc nhầm hồ sơ | Chưa kiểm temp/drafts và OAuth | Thêm E2E kiểm temp/draft không lộ giữa công ty. Gợi ý: e2e-three-companies.mjs (OAuth: không có OAuth theo TC-25) | A |
| TC-25 | Google Sheets/OAuth: Không sync sai spreadsheet/context | Chưa E2E nhiều công ty cho Sheets | Thêm E2E hai công ty có link Sheets khác nhau, kiểm không sync nhầm. Gợi ý: e2e-business-workspaces.mjs | A |
| TC-28 | Silent install/argv/log: Không lộ credential, không bypass setup | Chưa quét log bộ cài | Thêm bước CI quét log NSIS/silent install tìm credential. Gợi ý: desktop-app/tests/test-install-auth-credentials.ps1 | A |
| TC-30 | Windows sạch: new/update/uninstall/reinstall: Dữ liệu giữ, license theo po… | Chưa ký Authenticode; bộ cài production-mode dùng khóa thử CI; chưa khẳng định clock.json sau cài lại và giấy phép sai Product ID | Chạy trên máy Windows sạch đã kích hoạt production (cài mới/nâng cấp/gỡ/cài lại) và quyết định ký Authenticode | B |
| TC-32 | Single và chuyển account mode: Step-up; không có đường bypass | Chưa thử tay (UI Automation đã chạy) | Thử tay trên máy Windows thật chuyển Single/Multi step-up | B |
| TC-33 | Reset mật khẩu A bằng recovery B: Từ chối; không đổi mode | Chưa có test C# với hai tài khoản quản trị; HAKR1 production TẮT | Thêm test C# hai tài khoản: phản hồi tài khoản B không reset A. Gợi ý: desktop-app/tests/account-store/ (thêm *Tests.cs) hoặc test-password-recovery.mjs | A |
| TC-34 | Gói backup hỏng/traversal/schema mới: Từ chối trước swap | Ma trận không nêu giới hạn riêng | Đối chiếu test-yearly-backup.mjs/test-backup-binding.js với yêu cầu rồi cập nhật dòng | E |
| TC-35 | DB cùng MST khác databaseId: Xác nhận admin trước thay thế | Hộp thoại xác nhận chỉ mô phỏng bằng callback giả | Thêm test UI Automation hộp thoại thật (mặc định Hủy). Gợi ý: desktop-app/tests/test-dialogs-ui.ps1 | A |
| TC-36 | DB chưa rõ binding: Recovery, không tự gán MST | Chưa có giao diện recovery cho DB chưa rõ binding | Giao diện recovery chưa có; quyết định phạm vi hoặc ghi giới hạn | F |
| TC-38 | Hai tiến trình truy cập cùng DB: Chặn ghi đồng thời ngoài policy | Cần tách bằng chứng hai tiến trình Electron tranh restore | Thêm test hai tiến trình Electron cùng restore, chỉ một thành công. Gợi ý: test-registry-lock-processes.js / test-storage-windows-fence-race.mjs | A |
| TC-40 | Sửa trường khóa bằng import/UI/IPC: Từ chối hoặc sync theo mode, audit | Chưa có audit LOCKED_FIELD_RESET | Cần bổ sung sự kiện audit và test sửa trường khóa qua import/UI/IPC. Gợi ý: desktop-app/tests/test-template-refresh.js, test-authz.js | A |
| TC-41 | License optional rỗng/required thiếu: Optional mở khóa đúng; required kiểm… | Chưa có ma trận đầy đủ optional/required | Thêm test ma trận đủ tổ hợp trường optional rỗng/required thiếu. Gợi ý: desktop-app/tests/test-company-config-matrix.js | A |
| TC-45 | Khác MST đối tác trên phiếu cân: Nhập hợp lệ trong context; không nhầm own… | Chỉ có test tĩnh; chưa E2E nhập phiếu cân khác MST | Thêm E2E nhập phiếu cân MST đối tác khác MST chủ. Gợi ý: app/tests/test-partner-mst.mjs hoặc e2e-business-workspaces.mjs | A |
| TC-47 | License hết hạn giữa phiên: Dừng ghi mới và đóng giao dịch an toàn | Thiếu đối chiếu rollback của toàn bộ tác vụ nền đang commit | Thêm test hết hạn giữa phiên khi tác vụ nền đang commit, kiểm rollback. Gợi ý: app/tests/test-readonly-guard-midsession.mjs | A |
| TC-49 | Quên mật khẩu admin hồ sơ, recovery CapPhep hợp lệ: Đặt mật khẩu mới không… | Bằng chứng chỉ ở khóa thử/QA; HAKR1 production TẮT; chưa thử tay, chưa nạp file MoiApp vào HAK-License.exe | Chủ sở hữu quyết định bật Recovery production (HAK_RECOVERY_ENABLE) hoặc KCS chấp nhận mức QA; sau đó chạy lại bằng chứng production | D |
| TC-51 | Recovery sai product/install/request/tài khoản hoặc phạm vi: Từ chối, khôn… | Chưa có test C# riêng cho sai scope/tài khoản; HAKR1 production TẮT | Thêm test C# sai scope/accountId. Gợi ý: desktop-app/tests/test-password-recovery.mjs; phần production theo quyết định chủ sở hữu | A |
| TC-54 | Reset khi lockout hoặc license hết hạn: Reset hợp lệ; không bỏ qua kiểm tr… | Chưa có test C# reset khi license hết hạn | Thêm test C# reset khi giấy phép hết hạn, kỳ vọng không bypass license. Gợi ý: desktop-app/tests/account-store/ + test-password-recovery.mjs | A |
| TC-55 | Reset thành công, phiên cũ và tài khoản khác: Thu hồi phiên đích; không đổ… | 'Không đổi tài khoản khác' mới kiểm ở mức helper (cùng RC-46/LC-24) | Thêm E2E Electron QA hai tài khoản: reset A, B không đổi. Gợi ý: app/tests/e2e-roles.mjs | A |
| TC-63 | Crash trong migration account và lockout: Không clone credential; không tự… | Chưa có test crash trong migration account/lockout | Thêm test crash/replay migration v1→v2 và lockout. Gợi ý: desktop-app/tests/account-store/CrashReplayTests.cs | A |
| TC-65 | A→B→C→A qua tiến trình mới, vai trò khác nhau: PID/context mới; dữ liệu, t… | Chưa chạy chuỗi A→B→C→A với vai trò khác nhau trong cùng kịch bản | Gộp e2e-three-companies.mjs và e2e-roles.mjs thành một kịch bản | A |
| TC-67 | Gia hạn/reattach với admin bản cài nhưng thiếu admin hồ sơ: Từ chối; kiểm … | Chưa có danh tính Install Admin tách riêng | Chủ sở hữu quyết định mô hình Install Admin rồi mới kiểm đủ hai quyền | D |
| TC-69 | CI bị hủy, test timeout, thiếu artifact hoặc SHA khác: Không PASS; tái chạ… | Bằng chứng là mô tả quy trình, chưa có test; G4 PARTIAL | Thêm test kiểm cổng CI (SHA/artifact/job bắt buộc). Gợi ý: desktop-app/tests/test-release-ci.mjs; G4 cần CI sáu job xanh trên SHA cuối | A |
| TC-71 | Khôi phục snapshot cũ hoặc xóa clock trong hồ sơ đã cấp phép: Không tự coi… | Chính sách chủ dự án: thiếu mốc thì khởi tạo + audit, không phát hiện xóa file; giới hạn offline đã ghi | Ghi nhận chấp nhận giới hạn bằng văn bản của chủ sở hữu/KCS | D |
| TC-72 | Nghiệp vụ đặc thù và import/export trước/sau nâng cấp: Kết quả, số liệu, t… | Chưa kiểm mẫu in/template theo từng kỳ | Thêm test so mẫu in/template theo kỳ trước/sau. Gợi ý: app/tests/test-report-upgrade.mjs, test-export-golden.mjs | A |
| LC-01 | V4 golden fixture: HAK4/HAKA4/.haksetup tương thích verifier cũ | Chưa có fixture golden cố định trong repo | Thêm fixture golden HAK4/HAKA4/.haksetup do verifier cũ ký, test verifier mới nhận. Gợi ý: desktop-app/tests/fixtures + test-license-company-fields.mjs | A |
| LC-02 | Sai chữ ký, encoding, key, nonce, size: từ chối | Chưa có ma trận đầy đủ (encoding, key, nonce, size) | Thêm test ma trận sai chữ ký/encoding/key/nonce/size. Gợi ý: desktop-app/tests/test-password-recovery.mjs, ed25519-fixtures.mjs | A |
| LC-03 | Sai product/machine/request: không kích hoạt | Chưa có ca product riêng | Thêm ca CI kích hoạt sai product. Gợi ý: windows-installer-upgrade.mjs | A |
| LC-05 | MST 10/13 số, giữ zero đầu và canonical | Phía issuer ngoài phạm vi repo | License Center chuẩn hóa MST 10/13 số và zero đầu, có test | C |
| LC-06 | Migration v1 trùng MST khác tên: không mất dữ liệu | Danh mục issuer ngoài phạm vi | License Center xử lý MST trùng khác tên trong danh mục | C |
| LC-07 | MST sai/thiếu hoặc xung đột: cách ly, xử lý thủ công | Issuer không kiểm MST trùng (khóa theo tên công ty) (audit-lc.md) | Chủ License Center quyết định chặn/cảnh báo MST trùng và thêm test | C |
| LC-08 | Đổi tên cùng MST giữ lịch sử | Ma trận chỉ nêu upsertKnown, chưa nêu test đổi tên | Thêm test đổi tên cùng MST giữ lịch sử. Gợi ý: app/tests/test-registry-rename.mjs | A |
| LC-10 | Báo cáo ngày thiếu trường bắt buộc: từ chối | Phía issuer chưa đánh giá | License Center đánh giá thiếu trường bắt buộc (một phần đã có test-license-issuer-lc.mjs) | C |
| LC-12 | Google Sheets URL sai origin/path/gid: từ chối | Chỉ kiểm URL không phải Google Sheets; chưa ma trận origin/path/gid | Thêm test ma trận URL sai origin/path/gid. Gợi ý: desktop-app/tests/test-template-refresh.js | A |
| LC-13 | Đúng hạn Việt Nam; ngày sai/quá khứ bị chặn | Múi giờ do issuer | License Center xác nhận hạn theo giờ Việt Nam; phía app đã kiểm expiresAt/issuedAt | C |
| LC-14 | Gia hạn cùng MST giữ dữ liệu; khác MST bị chặn | Chưa E2E gia hạn | Thêm E2E gia hạn cùng MST giữ dữ liệu, khác MST bị chặn. Gợi ý: desktop-app/tests/test-renewal.js + e2e | A |
| LC-15 | Hủy/lỗi update giữ license cũ | Như TC-07 (helper C# giả) | Như TC-07 | A |
| LC-17 | Cấp lại từng hồ sơ; lỗi một không chặn hồ sơ khác | Chưa có luồng cấp lại hàng loạt (issuer) | License Center bổ sung/ghi giới hạn cấp lại | C |
| LC-20 | Reset sai scope/MST/account/product/binding/request: từ chối | Chưa có test riêng sai scope ở C#; HAKR1 production TẮT | Thêm test C# sai scope/purpose. Gợi ý: test-password-recovery.mjs; phần production theo quyết định chủ sở hữu | A |
| LC-23 | Reset khi lockout/hết hạn: không bypass license | Như TC-54; chưa có test C# reset khi hết hạn | Như TC-54 | A |
| LC-24 | Reset thu hồi session đích, giữ tài khoản khác | Ghi 'Như TC-55' nhưng RC-46 cùng hành vi PARTIAL | Như TC-55 | A |
| LC-25 | Tự khóa, khóa tay, reload: cần xác thực lại | Issuer chưa có khóa tay/tự khóa (audit-lc.md) | Chủ License Center thêm khóa tay/tự khóa hoặc ghi N/A | C |
| LC-26 | Re-auth cho reset/export vault/đổi password/batch | Xuất vault không đòi mật khẩu; chưa có đổi mật khẩu/ký hàng loạt (audit-lc.md) | Chủ License Center quyết định re-auth xuất vault | C |
| LC-30 | Sổ phát hành có journal; lỗi ghi sổ không báo thành công | Sổ phát hành chưa là journal giao dịch (audit-lc.md) | Chủ License Center cân nhắc journal prepared/committed | C |
| LC-32 | Backup/restore danh mục không đổi key, không mất lịch sử | Sổ phát hành chỉ xuất, chưa nhập lại (audit-lc.md) | Chủ License Center thêm nhập sổ hoặc ghi giới hạn | C |
| LC-33 | Log/export không lộ private material hoặc token; CSV an toàn | Phía issuer chưa đánh giá | License Center đánh giá log/export/CSV | C |
| LC-34 | UI không thực thi nội dung nhập, không tải script mạng | Phía issuer chưa đánh giá | License Center đánh giá CSP/thực thi nội dung nhập | C |
| LC-35 | Hết hạn một công ty không ảnh hưởng công ty khác | Chưa E2E (cùng TC-04) | Như TC-04 | A |
| LC-39 | E2E CapPhep ↔ từng app bằng test key; reset và kích hoạt tách biệt | CI dùng khóa QA ký bằng Node, chưa dùng chính HTML CapPhep | License Center cung cấp E2E dùng HTML CapPhep chính thức cho từng app | C |
| LC-41 | Máy cũ offline sau chuyển thiết bị: không tuyên bố vô hiệu tức thì | Chỉ là giới hạn đã ghi trong tài liệu; app không tuyên bố vô hiệu tức thì | Đối chiếu tài liệu giới hạn offline với dòng, ghi nhận chấp nhận | E |
| LC-42 | Không có chức năng chưa hỗ trợ được báo PASS giả | Bằng chứng tự tham chiếu tài liệu, chưa kiểm độc lập | KCS người rà độc lập tính trung thực của ma trận | D |
| LC-48 | Thiếu/khôi phục clock trên máy đã kích hoạt — Fail closed theo policy; khô… | Như TC-71 (chính sách khởi tạo + audit) | Như TC-71 | D |
| BC-02 | Cách ly toàn bộ IndexedDB: Đối chiếu fixture và baseline, đúng context; kh… | Chưa đối chiếu mọi IndexedDB phụ, gồm journal sau đổi công ty | Mở rộng đối chiếu store phụ. Gợi ý: app/tests/e2e-three-companies.mjs | A |
| BC-21 | Bảo toàn lịch sử hồ sơ lâm sản: Đối chiếu fixture và baseline, đúng contex… | Chưa kiểm toàn bộ dữ liệu lịch sử từ bản production đã kích hoạt thật | Chạy trên máy Windows đã kích hoạt production với dữ liệu thật | B |
| BC-23 | Không đổi mẫu hồ sơ lịch sử: Đối chiếu fixture và baseline, đúng context; … | Chưa kiểm mở chứng từ xuất từ bản cài production sau nâng cấp | Như BC-21 (thao tác mở chứng từ trên bản cài production) | B |
| BC-30 | Đối chiếu toàn bộ số liệu trước/sau nâng cấp: Đối chiếu fixture và baselin… | Chưa so các nút xuất Excel ngân hàng/WO/02-TNDN/tổng hợp và báo cáo quý/năm trên bản đã cài; EXE 560f688 chưa chứa sửa 28106ed | Chạy lại so trước/sau trên EXE cuối và máy production đã kích hoạt | B |
| RC-01 | Request hợp lệ \| Parse thành công | Bằng chứng chỉ ở mức QA/khóa thử; Recovery production TẮT (policy.recovery=false) | Chủ sở hữu quyết định bật Recovery production (HAK_RECOVERY_ENABLE) hoặc KCS chấp nhận mức QA; sau đó chạy lại bằng chứng production | D |
| RC-03 | Sai chữ ký \| Từ chối | Bằng chứng chỉ ở mức QA/khóa thử; Recovery production TẮT (policy.recovery=false) | Chủ sở hữu quyết định bật Recovery production (HAK_RECOVERY_ENABLE) hoặc KCS chấp nhận mức QA; sau đó chạy lại bằng chứng production | D |
| RC-04 | Sai khóa ghim \| Từ chối | Bằng chứng chỉ ở mức QA/khóa thử; Recovery production TẮT (policy.recovery=false) | Chủ sở hữu quyết định bật Recovery production (HAK_RECOVERY_ENABLE) hoặc KCS chấp nhận mức QA; sau đó chạy lại bằng chứng production | D |
| RC-05 | Sai signature domain \| Từ chối | Bằng chứng chỉ ở mức QA/khóa thử; Recovery production TẮT (policy.recovery=false) | Chủ sở hữu quyết định bật Recovery production (HAK_RECOVERY_ENABLE) hoặc KCS chấp nhận mức QA; sau đó chạy lại bằng chứng production | D |
| RC-06 | Sửa purpose \| Từ chối | Test ở prototype/Node và sửa payload; chưa có test C# riêng | Thêm vector C# sửa purpose/scope/requestId. Gợi ý: desktop-app/tests/test-password-recovery.mjs (hakr1-vector-qa) | A |
| RC-07 | Sửa scope \| Từ chối | Test ở prototype/Node và sửa payload; chưa có test C# riêng | Thêm vector C# sửa purpose/scope/requestId. Gợi ý: desktop-app/tests/test-password-recovery.mjs (hakr1-vector-qa) | A |
| RC-08 | Sửa request ID \| Từ chối | Test ở prototype/Node và sửa payload; chưa có test C# riêng | Thêm vector C# sửa purpose/scope/requestId. Gợi ý: desktop-app/tests/test-password-recovery.mjs (hakr1-vector-qa) | A |
| RC-09 | Encoding không hợp lệ \| Từ chối | Bằng chứng chỉ ở mức QA/khóa thử; Recovery production TẮT (policy.recovery=false) | Chủ sở hữu quyết định bật Recovery production (HAK_RECOVERY_ENABLE) hoặc KCS chấp nhận mức QA; sau đó chạy lại bằng chứng production | D |
| RC-11 | Sai Product ID \| Từ chối | Chưa có test C# sai product | Thêm test C# sai product ID. Gợi ý: test-password-recovery.mjs | A |
| RC-12 | Sai Machine binding \| Từ chối | C# so machine nhưng chưa có test riêng | Thêm test C# sai machine binding. Gợi ý: test-password-recovery.mjs | A |
| RC-13 | Sai Installation ID \| Từ chối | Bằng chứng chỉ ở mức QA/khóa thử; Recovery production TẮT (policy.recovery=false) | Chủ sở hữu quyết định bật Recovery production (HAK_RECOVERY_ENABLE) hoặc KCS chấp nhận mức QA; sau đó chạy lại bằng chứng production | D |
| RC-14 | Sai Company ID \| Từ chối | HAKR1 dùng databaseId, chưa có companyId riêng như Master | Chủ sở hữu quyết định chấp nhận databaseId hay sửa giao thức | D |
| RC-15 | Sai MST \| Từ chối | Bằng chứng chỉ ở mức QA/khóa thử; Recovery production TẮT (policy.recovery=false) | Chủ sở hữu quyết định bật Recovery production (HAK_RECOVERY_ENABLE) hoặc KCS chấp nhận mức QA; sau đó chạy lại bằng chứng production | D |
| RC-16 | Sai Account ID \| Từ chối | Dùng tên tài khoản, chưa dùng accountId ổn định như Master | Chủ sở hữu quyết định accountId ổn định | D |
| RC-19 | Response app A dùng cho app B \| Từ chối | Chưa có app khác dùng HAKR1 | Cần app khác trong hệ HAK; ngoài repo | F |
| RC-20 | HAKA4 thông thường dùng để reset \| Từ chối | Bằng chứng chỉ ở mức QA/khóa thử; Recovery production TẮT (policy.recovery=false) | Chủ sở hữu quyết định bật Recovery production (HAK_RECOVERY_ENABLE) hoặc KCS chấp nhận mức QA; sau đó chạy lại bằng chứng production | D |
| RC-21 | Request hết hạn \| Từ chối | Issuer 15 phút, Master đề xuất 24 giờ: lệch | Chủ sở hữu chốt thời hạn pending | D |
| RC-22 | Response hết hạn \| Từ chối | Bằng chứng chỉ ở mức QA/khóa thử; Recovery production TẮT (policy.recovery=false) | Chủ sở hữu quyết định bật Recovery production (HAK_RECOVERY_ENABLE) hoặc KCS chấp nhận mức QA; sau đó chạy lại bằng chứng production | D |
| RC-23 | Response phát lại \| Từ chối | Bằng chứng chỉ ở mức QA/khóa thử; Recovery production TẮT (policy.recovery=false) | Chủ sở hữu quyết định bật Recovery production (HAK_RECOVERY_ENABLE) hoặc KCS chấp nhận mức QA; sau đó chạy lại bằng chứng production | D |
| RC-24 | Request cũ sau khi tạo request mới \| Từ chối | Chỉ QA (helper C# thật, CI 2645cfd) | Chủ sở hữu quyết định bật Recovery production (HAK_RECOVERY_ENABLE) hoặc KCS chấp nhận mức QA; sau đó chạy lại bằng chứng production | D |
| RC-25 | Hai lần submit đồng thời \| Chỉ một giao dịch hợp lệ | Chưa chạy hai tiến trình thật đồng thời | Thêm test hai tiến trình thật submit đồng thời. Gợi ý: test-registry-lock-processes.js, test-password-recovery.mjs | A |
| RC-26 | Lùi đồng hồ \| Xử lý theo clock policy | Dòng ghi 'chưa có test' nhưng ghi chú 06/12 cho biết ClockGuardTests và test-recovery-qa-gaps đã chạy CI | Cập nhật/đối chiếu dòng (chỉ QA; production TẮT) | E |
| RC-27 | Mất file clock \| Không bypass | test-recovery-qa-gaps có (a)-(d); chờ chủ sở hữu chốt chính sách khởi tạo lại đồng hồ | Chủ sở hữu chốt chính sách clock | D |
| RC-28 | Khởi động lại trong phiên recovery \| Không tự gia hạn | Chưa thử khởi động lại ứng dụng giữa hộp thoại | Thêm test UIA khởi động lại giữa hộp thoại khôi phục. Gợi ý: test-dialogs-ui.ps1 | A |
| RC-30 | Response cho tài khoản đã xóa \| Từ chối | C# IsActiveAdmin chưa có test riêng | Thêm test C# tài khoản đã xóa. Gợi ý: desktop-app/tests/account-store/ | A |
| RC-31 | Reset admin hợp lệ \| Mật khẩu mới hoạt động | Bằng chứng chỉ ở mức QA/khóa thử; Recovery production TẮT (policy.recovery=false) | Chủ sở hữu quyết định bật Recovery production (HAK_RECOVERY_ENABLE) hoặc KCS chấp nhận mức QA; sau đó chạy lại bằng chứng production | D |
| RC-32 | Mật khẩu cũ sau reset \| Không còn hoạt động | Bằng chứng chỉ ở mức QA/khóa thử; Recovery production TẮT (policy.recovery=false) | Chủ sở hữu quyết định bật Recovery production (HAK_RECOVERY_ENABLE) hoặc KCS chấp nhận mức QA; sau đó chạy lại bằng chứng production | D |
| RC-33 | Mật khẩu mới không hợp lệ \| Không commit | Bằng chứng chỉ ở mức QA/khóa thử; Recovery production TẮT (policy.recovery=false) | Chủ sở hữu quyết định bật Recovery production (HAK_RECOVERY_ENABLE) hoặc KCS chấp nhận mức QA; sau đó chạy lại bằng chứng production | D |
| RC-35 | Crash trước commit \| Credential cũ được bảo toàn | Bằng chứng chỉ ở mức QA/khóa thử; Recovery production TẮT (policy.recovery=false) | Chủ sở hữu quyết định bật Recovery production (HAK_RECOVERY_ENABLE) hoặc KCS chấp nhận mức QA; sau đó chạy lại bằng chứng production | D |
| RC-36 | Crash sau commit \| Không replay; credential mới giữ nguyên | Bằng chứng chỉ ở mức QA/khóa thử; Recovery production TẮT (policy.recovery=false) | Chủ sở hữu quyết định bật Recovery production (HAK_RECOVERY_ENABLE) hoặc KCS chấp nhận mức QA; sau đó chạy lại bằng chứng production | D |
| RC-38 | Hết dung lượng \| Rollback an toàn | Chưa mô phỏng đầy đủ đầy đĩa thật trên Windows | Thêm ca đầy đĩa VHD cho recovery. Gợi ý: test-storage-vhd.ps1, test-storage-real-enospc.js | A |
| RC-40 | Reset tài khoản A \| Tài khoản B không đổi | Test C# chỉ có một tài khoản | Thêm test C# hai tài khoản. Gợi ý: desktop-app/tests/account-store/ | A |
| RC-41 | Verify thành công nhưng chưa đổi mật khẩu \| Không vào nghiệp vụ | Chỉ QA (HAK_QA_APPLY_DELAY_S) | Chủ sở hữu quyết định bật Recovery production (HAK_RECOVERY_ENABLE) hoặc KCS chấp nhận mức QA; sau đó chạy lại bằng chứng production | D |
| RC-42 | Gọi IPC trực tiếp \| Trusted authorization | Dựa vào không có kênh IPC khôi phục và test-authz kênh mặc định từ chối | Thêm test quét danh sách IPC xác nhận không có kênh recovery cho renderer. Gợi ý: desktop-app/tests/test-authz.js, test-preload-guard.js | A |
| RC-43 | Renderer tự khai admin \| Từ chối | Dựa vào không có kênh IPC khôi phục và test-authz kênh mặc định từ chối | Thêm test quét danh sách IPC xác nhận không có kênh recovery cho renderer. Gợi ý: desktop-app/tests/test-authz.js, test-preload-guard.js | A |
| RC-46 | Reset thành công \| Thu hồi phiên cũ của tài khoản đích | Cần phân biệt bằng chứng Windows RC2 với reset ở mức helper và Recovery production | Chủ sở hữu quyết định bật Recovery production (HAK_RECOVERY_ENABLE) hoặc KCS chấp nhận mức QA; sau đó chạy lại bằng chứng production | B |
| RC-48 | Reset không đổi account mode \| Mode được bảo toàn | Bằng chứng chỉ ở mức QA/khóa thử; Recovery production TẮT (policy.recovery=false) | Chủ sở hữu quyết định bật Recovery production (HAK_RECOVERY_ENABLE) hoặc KCS chấp nhận mức QA; sau đó chạy lại bằng chứng production | D |
| RC-49 | So sánh license trước/sau \| Không thay đổi | Prototype: hash giấy phép không đổi; chưa có test C# với giấy phép thật | Thêm test C# so giấy phép trước/sau reset. Gợi ý: test-password-recovery.mjs | A |
| RC-50 | So sánh dữ liệu nghiệp vụ trước/sau \| Không sai lệch | Bằng chứng chỉ ở mức QA/khóa thử; Recovery production TẮT (policy.recovery=false) | Chủ sở hữu quyết định bật Recovery production (HAK_RECOVERY_ENABLE) hoặc KCS chấp nhận mức QA; sau đó chạy lại bằng chứng production | D |
| RC-51 | Product chưa đăng ký \| Từ chối ký | Issuer từ chối sản phẩm ngoài danh mục (License Center) | License Center xác nhận | C |
| RC-52 | Chưa xác minh quyền yêu cầu \| Không phát hành | Chưa có quy trình xác minh phía con người được phê duyệt | Chủ sở hữu phê duyệt quy trình xác minh quyền yêu cầu | D |
| RC-53 | Vault chưa xác thực lại \| Không phát hành | Như nhóm RC; issuer luôn đòi nhập lại mật khẩu khóa (License Center) | License Center xác nhận; Recovery production theo quyết định chủ sở hữu | C |
| RC-54 | Lỗi ghi sổ phát hành \| Không báo thành công | Cần giữ kết quả Windows của cả luồng trong CI đúng SHA | Giữ kết quả CI Windows RC2 trên SHA cuối. Gợi ý: windows-license-center-rc2-recovery.mjs | A |
| RC-55 | Golden fixture HAK V4 \| Vẫn tương thích | LicenseProtocol.cs đã trả về bản trước khi thêm purpose; chưa golden cố định (như LC-01) | Như LC-01 | A |
| RC-58 | Production artifact \| Không bypass hoặc khóa test | Chưa quét artifact tìm khóa thử | Thêm bước CI quét EXE/asar production tìm khóa thử/QA. Gợi ý: desktop-app/tests/test-qa-prod-separation.mjs | A |
| RC-60 | Kiểm thử hoàn chỉnh trên từng app \| Bằng chứng đúng SHA | Các app khác ngoài phạm vi repo | Bằng chứng từng app khác | F |

## Tổng số theo nhóm

| Nhóm | Số | Ý nghĩa |
|---|---|---|
| A | 53 | có thể bổ sung kiểm thử tự động (Windows/Linux CI) ngay |
| B | 7 | cần máy Windows đã kích hoạt production/máy thật |
| C | 15 | thuộc License Center (hand-off) |
| D | 30 | cần quyết định/thẩm quyền chủ sở hữu hoặc KCS người |
| E | 6 | chỉ thiếu cập nhật/đối chiếu tài liệu |
| F | 5 | ngoài phạm vi hiện tại/khác |
| Tổng | 116 | |

## Ưu tiên nhóm A (15 dòng, theo giá trị/khả thi)

| # | ID | Việc |
|---|---|---|
| 1 | LC-20 | test C# sai scope/purpose: rẻ, chặn rủi ro bảo mật khôi phục |
| 2 | TC-33 | test C# hai tài khoản quản trị (cũng đóng góp RC-40) |
| 3 | RC-11 | test C# sai product ID |
| 4 | RC-12 | test C# sai machine binding |
| 5 | TC-54 | test C# reset khi hết hạn (kéo theo LC-23) |
| 6 | LC-01 | fixture golden V4 (kéo theo RC-55) |
| 7 | RC-58 | quét artifact production tìm khóa thử |
| 8 | LC-12 | ma trận URL Google Sheets sai origin/path/gid |
| 9 | TC-41 | ma trận optional/required |
| 10 | TC-02 | ca 'A nạp B' trong CI cài đặt thật |
| 11 | TC-04 | E2E hai công ty, một hết hạn (kéo theo LC-35) |
| 12 | TC-06 | gia hạn khác product (kéo theo LC-15 với TC-07) |
| 13 | TC-65 | gộp E2E A→B→C→A với vai trò (dùng test sẵn có) |
| 14 | TC-28 | quét log bộ cài tìm credential |
| 15 | TC-45 | E2E nhập phiếu cân khác MST |

## Tiến độ nhóm A (cập nhật 07/12/2026) — trạng thái không đổi (vẫn PARTIAL), chỉ bổ sung bằng chứng

| ID | SHA / CI | Kết quả | Ghi chú |
|---|---|---|---|
| RC-11, RC-12, LC-20, TC-33 | `417da4a`, run 47814014322 (9/9), job 146611434369 | 12 phản hồi ký đúng nhưng sai trường bị C# từ chối đúng mã trường; hai quản trị viên | QA/khóa thử; HAKR1 production TẮT nên giữ PARTIAL |
| RC-58 | `417da4a`, test `build-test`; quét thật ở release-installer run 47816942223 | Cây production sạch | Chưa trên EXE cuối |
| LC-12 | `b314880`, run 47817106667 (9/9), job 146621958735 | Ma trận 14 URL sai × 4 trường từ chối; gid kiểm (sửa lỗi sản phẩm) | EXE phải dựng lại |
| LC-01, TC-54 | — | Chưa làm: LC-01 cần vector do bản cũ ký (bản 2.7.0 QA + khóa chung); TC-54 cần giấy phép hết hạn trong luồng recovery | Tiếp theo |
