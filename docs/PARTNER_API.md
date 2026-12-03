# PARTNER API — `POST /api/v1/check` (Tin Pay)

API kiểm tra rủi ro trước khi thanh toán dành cho đối tác ví / ngân hàng. **Không lưu trạng thái**: không lưu ca quét, không ghi DB, chỉ đọc `fraud_rules` đang `active` (truy vấn mới ở mỗi request, không cache RAM).

- **Endpoint:** `POST https://tin-pay.vercel.app/api/v1/check`
- **Xác thực:** header `x-api-key: <PARTNER_API_KEY>` (so khớp SHA-256 + `timingSafeEqual` với biến môi trường `PARTNER_API_KEY`).
- **Content-Type:** `application/json`
- **Phản hồi:** luôn kèm `Cache-Control: no-store`.
- **Rate limit:** `30` request / `60s` / IP (`429` + `Retry-After`). Giới hạn áp dụng trước khi kiểm tra key nên request sai key cũng bị tính.

## 1. Request body

| Trường | Kiểu | Bắt buộc | Mô tả |
| :--- | :--- | :--- | :--- |
| `rawQrPayload` | `string` (≤ 1024) | Một trong ba: `rawQrPayload` / `text` / `urls` | Chuỗi EMVCo/VietQR đã giải mã từ ảnh QR. |
| `text` | `string` (≤ 10 000) | | Nội dung tin nhắn/ngữ cảnh giao dịch. |
| `urls` | `string[]` (≤ 10, mỗi URL ≤ 2048) | | URL cần kiểm tra. Server **không** truy cập URL (chỉ phân tích tĩnh). |
| `amountVnd` | `number` ≥ 0 | Không | Số tiền người dùng định chuyển; dùng để phát hiện lệch Tag 54. |
| `locale` | `"vi"` \| `"en"` | Không (mặc định `"vi"`) | Ngôn ngữ của `reverseQuestions`. |
| `includeAi` | `boolean` | Không (mặc định `false`) | `false`: chỉ Tầng 1 luật tĩnh (nhanh, không gọi Gemini). `true`: chạy thêm Gemini kèm circuit breaker (có thể mất vài giây, tối đa `maxDuration = 60`). |

Không hỗ trợ ảnh. Trường lạ bị bỏ qua.

## 2. Response `200`

| Trường | Mô tả |
| :--- | :--- |
| `verdict` | `ALLOW` \| `WARN` \| `COOLING_OFF` \| `BLOCK` |
| `riskScore` | Số nguyên `0..100` |
| `signals` | Mã tín hiệu (heuristic + URL), ví dụ `APK_MALWARE_DOWNLOAD`, `URGENCY_PRESSURE`, `AMOUNT_MISMATCH_QR_VS_CHECKOUT` |
| `walletProvider` | `"momo"` \| `"zalopay"` \| `null`. Suy ra từ BIN `970454` + tiền tố tài khoản `99MM` / `99ZP` hoặc Reference Label `MOMOW2W` (Tag `62.05`). Chỉ là gợi ý nhận diện, **không** chứng minh QR là thật. |
| `vietqrSummary` | `null` nếu không có QR EMVCo. Nếu có: `isValid`, `crcValid`, `errorCode`, `bankBin`, `bankShortName`, `bankName`, `accountDisplayMasked`, `amountVnd`, `isDynamic`, `serviceCode`, `warnings`. Số tài khoản luôn bị che (`****6789`). |
| `matchedRuleIds` | ID các rule `active` đã khớp |
| `latencyMs` | Thời gian xử lý phía server |
| `fallbackMode` | `deterministic_tier1` (chỉ Tầng 1 hoặc AI không khả dụng) \| `flash_lite` \| `none` (AI chính trả lời) |
| `reverseQuestions` | 3 câu hỏi xác minh ngược theo `locale` |
| `rulesUnavailable` | `true` nếu không đọc được rule từ DB (kết quả chỉ dựa trên Tầng 1 không có rule) |

`riskScore` có thể cao hơn các `signals` liệt kê khi QR lỗi (ví dụ `INVALID_CRC`): xem `vietqrSummary.errorCode`.

## 3. Mã lỗi

| HTTP | `error` | Ý nghĩa |
| :--- | :--- | :--- |
| `400` | `INVALID_JSON` / `INVALID_INPUT` / `EMPTY_SCAN_INPUT` | Body không hợp lệ (`INVALID_INPUT` kèm `issues[].path`, `issues[].code`) hoặc không có `rawQrPayload`/`text`/`urls`. |
| `401` | `UNAUTHORIZED` | Thiếu hoặc sai `x-api-key`. |
| `429` | `RATE_LIMIT_EXCEEDED` | Quá `30` request/phút/IP. Chờ `Retry-After` giây. |
| `503` | `PARTNER_API_UNCONFIGURED` | Server chưa cấu hình `PARTNER_API_KEY` (fail-closed). |
| `503` | `SERVICE_MISCONFIGURED` | Cấu hình môi trường server không hợp lệ (ví dụ production thiếu `IOC_HMAC_SECRET`). |

## 4. Ví dụ cho Ban giám khảo (`curl.exe`, Windows PowerShell)

Dùng file body để tránh lỗi escape dấu `"` của PowerShell.

**a) Link `.apk` giả VNeID, chế độ siêu nhanh (Tầng 1):**

```powershell
@'
{"text":"Cap nhat VNeID ngay tai link nay","urls":["https://vneid-capnhat.top/vneid.apk"],"locale":"en","includeAi":false}
'@ | Set-Content -Encoding ascii body.json

curl.exe -s -X POST https://tin-pay.vercel.app/api/v1/check `
  -H "x-api-key: <PARTNER_API_KEY>" `
  -H "content-type: application/json" `
  --data-binary "@body.json"
```

```json
{
  "verdict": "BLOCK",
  "riskScore": 100,
  "signals": ["APK_MALWARE_DOWNLOAD", "RISKY_TLD", "FAKE_GOV_DOMAIN"],
  "walletProvider": null,
  "vietqrSummary": null,
  "matchedRuleIds": [],
  "latencyMs": 3,
  "fallbackMode": "deterministic_tier1",
  "reverseQuestions": [
    "Is the app downloaded from Google Play / App Store or an .apk file sent over chat?",
    "Are you being asked to grant Accessibility permissions or perform unusual facial/NFC scans?",
    "If you disconnect and call the hotline on the back of your bank card, does the bank confirm this request?"
  ],
  "rulesUnavailable": false
}
```

`latencyMs` ở trên chỉ minh họa; giá trị thực phụ thuộc thời gian đọc rule từ Postgres.

**b) QR ví MoMo (`970454` + `99MM...` + `MOMOW2W`), số tiền khớp:**

```powershell
@'
{"rawQrPayload":"00020101021138590010A00000072701290006970454011599MM241234567890208QRIBFTTA53037045405500005802VN62210517MOMOW2W09123456786304F6ED","amountVnd":50000,"locale":"en"}
'@ | Set-Content -Encoding ascii body.json

curl.exe -s -X POST https://tin-pay.vercel.app/api/v1/check `
  -H "x-api-key: <PARTNER_API_KEY>" `
  -H "content-type: application/json" `
  --data-binary "@body.json"
```

Kết quả kỳ vọng: `"verdict": "ALLOW"`, `"walletProvider": "momo"`, `vietqrSummary.bankBin = "970454"`, `vietqrSummary.accountDisplayMasked = "BVBank · ****6789"`.

**c) Bật AI (Gemini) cho cùng nội dung:** thêm `"includeAi": true` vào body.

**d) Sai key (`401`):**

```powershell
curl.exe -s -i -X POST https://tin-pay.vercel.app/api/v1/check `
  -H "x-api-key: <INVALID_TEST_KEY>" -H "content-type: application/json" `
  --data-binary "@body.json"
# HTTP/1.1 401 ... {"error":"UNAUTHORIZED"}
```

## 5. Cấu hình phía server

- `PARTNER_API_KEY`: khóa dùng chung cho đối tác. Đặt trong Vercel Project Settings (không commit; `.env.example` chỉ có placeholder). Dùng chuỗi ngẫu nhiên từ 32 ký tự.
- Khi biến này trống, endpoint trả `503 PARTNER_API_UNCONFIGURED` cho mọi request.
- Trên production, endpoint cần `IOC_HMAC_SECRET` như `/api/analyze`.
