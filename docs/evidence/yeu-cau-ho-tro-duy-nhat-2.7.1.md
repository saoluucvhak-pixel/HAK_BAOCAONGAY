# Yêu cầu hỗ trợ DUY NHẤT — những việc chỉ chủ sở hữu/KCS/License Center thực hiện được

Gom mọi điều kiện ngoài để không lặp lại. Mọi việc kỹ thuật còn lại Agent tự xử lý; các mục dưới đây là điều kiện thật sự cần quyền, giấy phép, máy production, chữ ký hoặc phê duyệt.

| # | Điều kiện | Người thực hiện | Mở khóa | Hướng dẫn / hồ sơ |
|---|---|---|---|---|
| 1 | Máy **Windows 10 QA tương tác** (VM có snapshot) + người thao tác | Chủ sở hữu / QA | TC-66, RC-59, BC-30, SmartScreen | `docs/PRODUCTION_UPGRADE_RUNBOOK.md` |
| 2 | Cài **production 2.7.0 chính thức** (`installer-v2.7.0-44.1`, SHA-256 `3f37a64a…298c`), mở cửa sổ kích hoạt, chép **mã HAK4 thật** trên chính máy đó | QA | Yêu cầu cấp phép | `docs/evidence/qa-owner-package-2.7.0-to-2.7.1.md` |
| 3 | Gửi HAK4 qua kênh riêng (`desktop-app/tests/exchange`), chủ sở hữu cấp **HAKA4 + `.haksetup`** (issuer chính thức, `HAK-CapPhep.html` SHA-256 `fa40884c…0349`) | Chủ sở hữu | Kích hoạt 2.7.0; đồng thời là vector production cho LC-01 | `desktop-app/tests/exchange/HUONG_DAN_NGUOI_CAP_PHEP.md`, `docs/evidence/lc01-historical-vector-request.md` |
| 4 | Chạy nâng cấp tương tác + silent + rollback trên EXE ứng viên cuối | QA (script có sẵn) | TC-66, RC-59, BC-30 | runbook mục "Bổ sung cho người vận hành" |
| 5 | **Duyệt ngoại lệ rủi ro** 11 Moderate của công cụ dựng (hoặc yêu cầu nâng công cụ) | Người có thẩm quyền bảo mật | Cổng phát hành | `docs/evidence/dependency-audit-2026-12-08.md` |
| 6 | **Ký KCS độc lập** trên đúng EXE (SHA-256 + source SHA) | KCS | Kết luận nghiệm thu | `HAK_KCS_DOSSIER.md` |
| 7 | **Chứng chỉ Authenticode** + ký + kiểm sau ký | Chủ sở hữu | Giảm SmartScreen, phát hành | `docs/PHAT_HANH_2.7.1_CHUAN_BI_KY_SO.md` |
| 8 | **Merge PR #41, tag, phát hành** | Chủ sở hữu | Phát hành | cùng tài liệu |

Giữ nguyên: Product ID `com.hakgroup.baocaongay`; khóa tin cậy; HAKR1/Recovery production TẮT; cơ chế từ chối cài im lặng khi chưa có giấy phép (mã 31).
