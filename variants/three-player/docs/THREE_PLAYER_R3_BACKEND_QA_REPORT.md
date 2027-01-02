# 3PC R3A · Backend QA

**PASS tại backend PostgreSQL cô lập.** PGlite chạy migration thật, lưu phòng qua SQL và thực thi query dưới ba role riêng. HTTP phục vụ trực tiếp qua `127.0.0.1`. Không có dữ liệu hay cấu hình Production trong backend thử.

| Bằng chứng | Kết quả |
| --- | --- |
| 17 test PostgreSQL/HTTP | PASS |
| RLS và grant | `anon` và `authenticated` bị từ chối đọc/ghi bảng, `service_role` chạy CAS |
| Mã `001234`, quyền ghế, CORS, giới hạn body, tương thích version | PASS |
| Hai intent cùng revision, retry mất ACK, reset quyền sau loại, ruleset cố định | PASS |
| 12 ply đối chiếu Local ↔ SQL mỗi chế độ | PASS |
| Nhập thành hai phía, en passant, cả bốn phong cấp | PASS |
| Chiếu hết trước lượt, quân đông cứng, hai Vua đích nhập | PASS |
| Timeout, resign, reconnect đồng thời, kết quả một lần | PASS |
| Ready, chuyển chủ sảnh, thỏa thuận hòa, tái đấu đồng thời | PASS |
| Lease Bot, trần ba lần tìm, CAS cũ bị từ chối và rollback bảo toàn dữ liệu | PASS |

Chạy `node --test variants/three-player/tests/online.test.mjs` với `ICHESS_PGLITE_MODULE` trỏ đến module PGlite. Clock test dùng thời gian server điều khiển để chạm biên deadline. Runtime Edge đã được đóng gói và kiểm type Deno. PostgreSQL cô lập dùng adapter query SQL tương ứng với PostgREST. Supabase managed, Data API, Vault/cron, Broadcast và quota còn ở gate R3C.

[Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security) · [Bảo vệ Data API](https://supabase.com/docs/guides/api/securing-your-api)
