# Hướng dẫn cho người cấp phép: nhận yêu cầu và trả giấy phép qua kênh mã hóa

Dành cho người có thẩm quyền HAK. Toàn bộ ví dụ dưới đây là **dữ liệu giả**. Công cụ này **không cấp giấy phép**: bạn tự cấp bằng quy trình HAK hiện có (ngoài công cụ), rồi dùng công cụ chỉ để nhận yêu cầu và gửi lại phản hồi một cách riêng tư, có xác thực.

> Không đăng bất cứ gói, mã yêu cầu, mã phản hồi hay `.haksetup` nào lên Issue, PR, log hay artifact công khai.

## 0. Chuẩn bị
- Máy cá nhân của bạn, trình duyệt **Chrome/Edge 133+**, **Firefox 129+** hoặc **Safari 17+** (cần WebCrypto X25519 và Ed25519; nếu thiếu, trang tự báo đỏ và khóa nút).
- Tải hai tệp `hak-owner-exchange.html` và `SHA256SUMS` từ repo về cùng một thư mục. **Kiểm tệp trước khi mở:**
  - Windows PowerShell: `(Get-FileHash .\hak-owner-exchange.html -Algorithm SHA256).Hash.ToLower()`
  - macOS/Linux: `sha256sum -c SHA256SUMS`
  - So kết quả với dòng trong `SHA256SUMS`; tốt nhất đối chiếu thêm giá trị này với người vận hành qua kênh khác (điện thoại) để biết tệp không bị thay.
- Có thể ngắt mạng trước khi mở tệp: công cụ không cần mạng.
- Mở bằng cách nhấp đúp tệp `.html` (địa chỉ dạng `file:///...`).

## 1. Tạo danh tính trao đổi của bạn (một lần cho mỗi phiên thử)
1. Mục **1**, bấm **Tạo danh tính mới**.
2. Bấm **Tải khóa riêng về (giữ kín)** để lưu `owner.key` ở nơi chỉ bạn truy cập được. Khóa riêng này chỉ dành cho kênh trao đổi, **khác hoàn toàn khóa cấp phép HAK**; không gửi cho ai.
3. Bấm **Tải định danh công khai về** (`owner.id`) hoặc sao chép ô "Định danh CÔNG KHAI" gửi cho người vận hành (không bí mật).
4. **Đọc fingerprint** (dòng chữ lớn, 16 nhóm 4 ký tự) cho người vận hành qua **kênh khác** (gọi điện/gặp trực tiếp). Họ sẽ nhập nó làm `--expect-fp`. Đây là bước chống thay khóa; không bỏ qua.

Nếu đã có `owner.key` từ phiên trước/tạo bằng CLI: dán nội dung vào ô "Khóa riêng" rồi bấm **Nạp khóa riêng**, hoặc **Mở tệp .key…**.

## 2. Nhận và kiểm tra yêu cầu
1. Người vận hành gửi cho bạn tệp/gói yêu cầu `req.hakx` qua kênh không công khai, và **đọc cho bạn qua kênh khác**: `productId`, `runId`, `attempt`, `sessionId`, `purpose` và **fingerprint khóa phiên của runner** (lệnh `seal-request` in dòng "Fingerprint khóa phiên của runner").
2. Dán nội dung gói vào ô "Gói yêu cầu". Bấm **Xem tiêu đề** để thấy các giá trị gói *tự khai* (chưa tin cậy); đối chiếu từng dòng với điều người vận hành đã đọc.
3. Nhập các giá trị **do người vận hành đọc** (không sao chép từ gói) vào các ô, rồi bấm **Xác thực và mở yêu cầu**.
4. Thành công khi hiện chữ xanh "Chữ ký của runner hợp lệ..." cùng bảng fingerprint/runId/phiên/hạn. Kiểm lại bảng khớp với người vận hành. Gói hết hạn sau tối đa 15 phút (mặc định 5 phút): nếu hết, bảo họ tạo gói mới.
5. Nội dung yêu cầu (mã yêu cầu của app) chỉ hiện trong ô này; công cụ không ghi log, không lưu.

Các lỗi thường gặp: "NGƯỜI GỬI không khớp" = fingerprint runner bạn nhập khác gói (có thể bị giả mạo hoặc gõ sai), **dừng và xác minh lại**; "CHỮ KÝ không hợp lệ" = gói bị sửa/giả; "KHÔNG KHỚP ..." = sai giá trị ràng buộc; "hết hạn"; "đã được mở" = gói đã dùng.

## 3. Cấp phép và đóng gói phản hồi
1. Tự cấp giấy phép bằng quy trình HAK của bạn (ngoài công cụ) cho đúng mã yêu cầu vừa mở.
2. Dán kết quả (`HAKA4...` và/hoặc nội dung `.haksetup` dạng văn bản/base64) vào ô "Phản hồi giấy phép". Có thể dán cả hai, mỗi thứ một dòng.
3. (Nên làm) Nhập lại fingerprint runner vào ô nhắc lại để chắc đúng bên nhận.
4. Bấm **Mã hóa + ký gói phản hồi**. Gói phản hồi hiện ở ô cuối: **Sao chép** hoặc **Tải về resp.hakx**, gửi cho người vận hành qua kênh không công khai. Gói chỉ có hiệu lực 5 phút và chỉ runner đó mở được; runner sẽ kiểm chữ ký của bạn bằng fingerprint bạn đã đọc ở bước 1.

## 4. Kết thúc
Bấm **Xóa mọi thứ khỏi bộ nhớ trang**, đóng thẻ, và xóa `owner.key`, `req.hakx`, `resp.hakx` đã tải về sau phiên (xóa an toàn nếu máy cho phép). Phiên sau tạo danh tính mới.

## Ví dụ định dạng gói (dữ liệu giả, đã rút ngắn bằng `...`)
Gói là một dòng JSON (ở đây xuống dòng cho dễ đọc). Gói phản hồi có thêm `"kind":"response"` và `"ref"` = `nonce` của yêu cầu.
```json
{
  "v": 2,
  "kind": "request",
  "productId": "baocaongay-desktop",
  "runId": "run-2026-0001",
  "attempt": 1,
  "sessionId": "sess-demo",
  "purpose": "license-upgrade",
  "exp": 1796528033,
  "nonce": "XTesjYM0i3Y7bTO_CHuf2A",
  "ref": null,
  "rfp": "885e2da27918...",
  "sid": "HAKID1.XnL3W500Fu1d2c7...",
  "eph": "XxaM0oYADi5w...",
  "iv": "Qx81vsCslDQlSSMQ",
  "ct": "yAUyyjG_8sO5...",
  "tag": "7lzPAV5-rJn2YvD7mkJf7w",
  "sig": "28qvvyW_17Eo..."
}
```
- `rfp`: fingerprint người nhận; `sid`: định danh công khai người gửi (chỉ để tham chiếu, được kiểm bằng fingerprint bạn đã ghim và bằng chữ ký); `sig`: chữ ký Ed25519 của người gửi trên toàn bộ gói.
- Định danh công khai: `HAKID1.<khóa-mã-hóa>.<khóa-ký>`. Khóa riêng: hai chuỗi base64url cách nhau dấu chấm (**tuyệt đối không chia sẻ**).
- Fingerprint: 64 ký tự hex (hiển thị cách nhóm 4); không phân biệt hoa thường/khoảng trắng khi nhập.

## Dùng dòng lệnh thay cho HTML
Có Node 20+: xem `README.md` cùng thư mục (`open-request`, `seal-response`). Gói tạo bởi HTML và CLI dùng chung định dạng, mở chéo được.

## Điều con người phải xác minh (tóm tắt)
1. Fingerprint của bạn → người vận hành nhận qua điện thoại/gặp trực tiếp.
2. Fingerprint khóa phiên runner + runId/attempt/sessionId/productId/purpose → bạn nhận từ người vận hành qua kênh khác, nhập tay.
3. `SHA256` của tệp HTML trùng với bản gốc.
Bỏ bước nào thì mã hóa vẫn chạy nhưng không còn bảo đảm ai là ai.
