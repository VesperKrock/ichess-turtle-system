# 3PC R3C · Release readiness

**PARTIAL.** Local đã kiểm engine, PostgreSQL, HTTP, ba Chrome context và Bot độc lập với browser. Gate còn lại cần dự án Supabase thử riêng để chạy PostgREST, Edge managed, Realtime, Cron/pg_net và đo quota. Giữ admission tắt trong Production. Chỉ mở lại quyết định phát hành sau khi Owner duyệt.

## Kết quả QA local

- **R2.1 PASS**. Sáu theme, 216 lượt chọn theo ma trận hai viewport × sáu theme × ba phe × sáu loại quân, focus bàn phím, drag và touch. Giữ evaluator R2 sau phép thử cùng seed và ngân sách.
- **R3A PASS local**. 17 test backend trong tổng số 217/217 Node regression, gồm 4PC server Bot. Deno kiểm bundle Edge.
- **R3B PASS local**. 37/37 ca browser regression. Ca nhập thành Standard chờ thế FEN hiển thị xong trước khi đi, vì ô Xe h1 cũng có quân ở bàn khai cuộc. Sáu nhóm QA Online 3PC với SQL thật. Atomic R3 và Duck R5 qua bộ test chuyên biệt. Git xác nhận asset âm thanh và source 4PC không thay đổi.
- **Bộ catalog mở rộng ngoài phạm vi**. `supabase-v2-local.test.mjs` tham chiếu `variants/tools/v2-catalog-readonly.sql`, file đã thiếu ở baseline `5b9d422`. Ca đó chưa đạt trong lượt chạy mở rộng.
- **Preview**. [3PC Online local](http://127.0.0.1:8794/?3pc=1&online=1) · [3PC cùng máy và Bot local](http://127.0.0.1:8793/?3pc=1&play=1).
- **Manifest**. SHA-256 nguồn băm theo Git blob, giữ định dạng byte chuẩn trong repo. SHA-256 bundle băm theo byte của gói Edge đã stage. Asset Audio đối chiếu nguyên vẹn với baseline `6a0da5e`.

## Gói phát hành

| Hạng mục | Tệp hoặc cấu hình |
| --- | --- |
| Bảng phòng, index scheduler, RLS | `supabase/migrations/20270102011519_three_player_online.sql` |
| Edge `three-player-online` | `online/edge-entry.ts`. `node variants/three-player/online/stage-edge.mjs <thư-mục-trống>` tạo thư mục dự thảo với `verify_jwt=false` và phiên bản engine đi cùng. |
| Admission | `THREE_PLAYER_ACCEPT_NEW_ROOMS`. Chỉ giá trị `true` mở phòng mới. |
| Ghế Bot mới | `THREE_PLAYER_ALLOW_BOTS`. Mặc định tắt. Bật sau khi job và ngân sách trên dự án cô lập đạt QA. |
| Cấu hình Edge | `THREE_PLAYER_ALLOWED_ORIGINS`, `THREE_PLAYER_BROWSER_KEY`, `THREE_PLAYER_WAKE_SECRET`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`. Browser key là publishable key. Wake secret đi cùng tên `three_player_wake_secret` trong Vault. |
| Realtime tùy chọn | `online/enable-realtime.sql`. Chỉ broadcast revision. Đặt `endpoint`, `key`, `realtimeUrl`, `bots` trong `window.IChessThreePlayerOnline` ở cấu hình QA. Mã nguồn hiện còn khóa preview vào loopback. |
| Wake bắt buộc | `online/enable-wake.sql`. Vault chứa `three_player_edge_url` và `three_player_wake_secret`. Chỉ một lịch riêng `ichess-three-player-wake`. |
| Audit, rollback, băm | `online/audit.sql`, `online/rollback.sql`, `THREE_PLAYER_R3_SHA256.txt`. |

## Gate môi trường cô lập trước phát hành

1. Chụp trạng thái deployment Pages, SHA ba clip Audio R3/R5, quyền catalog và các job đang có. Lưu snapshot database chứa phòng bằng cơ chế backup có hạn chế truy cập.
2. Trên dự án thử riêng, áp đúng migration một lần. Xác minh PostgREST phủ nhận truy cập trực tiếp bằng anon/authenticated. Chạy advisor, audit namespace và đối chiếu các schema cũ. Giữ admission tắt khi kiểm quyền ghi secret.
3. Stage Edge, kiểm bundle và smoke từ origin QA. Chạy thử ba ghế, hai ruleset, hai context còn sống sau loại, F5, mất mạng, retry, History, Replay và tái đấu. Đo tải đọc snapshot theo số phòng, thời gian giữ dữ liệu và giới hạn mở phòng trước admission công khai.
4. Xác minh Cron/Vault/pg_net trên dự án thử. Đóng cả ba Chrome context và theo dõi Postgres ghi Bot/timeout. Đo hàng đợi dưới tải đồng thời và số lỗi tài nguyên Edge. Kiểm Realtime, và tắt Broadcast để thực hiện lại cùng luồng qua polling.
5. Sau Owner approval riêng, kiểm SHA-256 của bundle deploy, migration và asset Pages, và ghi lại SHA hiện hành để rollback. Trình tự rollout Production đi từ migration và Edge đóng admission, qua website/cấu hình client được cho phép, rồi mở admission theo gate. Với Bot, giữ cờ tắt cho tới sau smoke server. Chạy lại Atomic R3, Duck R5, Standard, các biến thể 8×8 và job Bot 4PC.

## Rollback

Tắt admission để dừng phòng mới. Nếu cần ngắt tuyến ngay, đưa website/config về commit đã chụp, tháo riêng trigger Realtime và job 3PC, thu quyền Data API của Edge 3PC bằng `online/rollback.sql`. Bảng phòng và biên bản được giữ nguyên. Phục hồi bằng grant trong migration và các script tùy chọn sau khi xử lý nguyên nhân. Đối chiếu lại quyền, các job đang hoạt động và âm thanh Production.

[Edge configuration](https://supabase.com/docs/guides/functions/function-configuration) · [Edge runtime limits](https://supabase.com/docs/guides/functions/limits) · [Bảo vệ Data API](https://supabase.com/docs/guides/api/securing-your-api)
