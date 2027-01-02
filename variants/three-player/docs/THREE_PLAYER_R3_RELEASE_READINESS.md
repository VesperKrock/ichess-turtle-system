# 3PC R3C · Release readiness

**PARTIAL · chờ Owner bật admission bước 1.** Migration 3PC đã có ở Supabase `wbdegnlpcetjugkqaszn`. Edge `three-player-online` v2 active và đã xác thực wake credential. Cron riêng 3PC chạy thành công, pg_net gọi Edge trả `200`. Admission hiện đóng. Pages đang ở hotfix Bot `9ecd990`. [Báo cáo rollout](THREE_PLAYER_R3C_PRODUCTION_QA_REPORT.md)

## Kết quả QA local

- **R2.1 PASS**. Sáu theme, 216 lượt chọn theo ma trận hai viewport × sáu theme × ba phe × sáu loại quân, focus bàn phím, drag và touch. Giữ evaluator R2 sau phép thử cùng seed và ngân sách.
- **R3A PASS local**. 17 test backend trong tổng số 217/217 Node regression, gồm 4PC server Bot. Deno kiểm bundle Edge.
- **R3B PASS local**. 37/37 ca browser regression. Ca nhập thành Standard chờ thế FEN hiển thị xong trước khi đi, vì ô Xe h1 cũng có quân ở bàn khai cuộc. Sáu nhóm QA Online 3PC với SQL thật. Atomic R3 và Duck R5 qua bộ test chuyên biệt. Git xác nhận asset âm thanh và source 4PC không thay đổi.
- **Bộ catalog mở rộng ngoài phạm vi**. `supabase-v2-local.test.mjs` tham chiếu `variants/tools/v2-catalog-readonly.sql`, file đã thiếu ở baseline `5b9d422`. Ca đó chưa đạt trong lượt chạy mở rộng.
- **Preview**. [Preview candidate 3PC](http://127.0.0.1:8795/?3pc=1&online=1) dùng Edge Production. Admission đang đóng.
- **Manifest**. SHA-256 nguồn băm theo Git blob, giữ định dạng byte chuẩn trong repo. SHA-256 bundle băm theo byte của gói Edge đã stage. Asset Audio đối chiếu nguyên vẹn với baseline `6a0da5e`.

## Gói phát hành

| Hạng mục | Tệp hoặc cấu hình |
| --- | --- |
| Bảng phòng, index scheduler, RLS | `supabase/migrations/20270102011519_three_player_online.sql` |
| Edge `three-player-online` | `online/edge-entry.ts`. `node variants/three-player/online/stage-edge.mjs <thư-mục-trống>` tạo thư mục dự thảo với `verify_jwt=false` và phiên bản engine đi cùng. |
| Admission | `THREE_PLAYER_ACCEPT_NEW_ROOMS`. Chỉ giá trị `true` mở phòng mới. |
| Ghế Bot mới | `THREE_PLAYER_ALLOW_BOTS`. Mặc định tắt. Bật sau khi job 3PC và ngân sách trên Supabase qua QA với phòng thử. |
| Cấu hình Edge | `THREE_PLAYER_ALLOWED_ORIGINS`, `THREE_PLAYER_BROWSER_KEY`, `THREE_PLAYER_WAKE_SECRET`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`. Production dùng origin Pages và localhost QA 8795 theo mặc định. Browser key mặc định lấy từ `SUPABASE_PUBLISHABLE_KEYS`. Wake secret đi cùng tên `three_player_wake_secret` trong Vault. |
| Realtime tùy chọn | `online/enable-realtime.sql`. Chỉ broadcast revision. Đặt `endpoint`, `key`, `realtimeUrl`, `bots` trong `window.IChessThreePlayerOnline` ở cấu hình QA. Đợt này dùng polling. Bản candidate có cấu hình release, còn website Production vẫn ở commit trước 3PC. |
| Wake bắt buộc | `online/enable-wake.sql`. Vault chứa `three_player_edge_url` và `three_player_wake_secret`. Chỉ một lịch riêng `ichess-three-player-wake`. |
| Audit, rollback, băm | `online/audit.sql`, `online/rollback.sql`, `THREE_PLAYER_R3_SHA256.txt`. |

## Gate trước khi phát hành

1. Chụp trạng thái deployment Pages, SHA ba clip Audio R3/R5, quyền catalog và các job đang có. Lưu snapshot database chứa phòng bằng cơ chế backup có hạn chế truy cập.
2. Đã áp riêng migration `20270102011519`; kiểm RLS và quyền đọc/ghi. Không áp lại. Snapshot đối chiếu job 4PC giữ cùng ID, lịch và fingerprint.
3. Edge v2 giữ fingerprint bundle đã đối chiếu 10/10 hash. Localhost QA nhận `503 admission-closed` và đọc PostgREST. Cron riêng active và wake với Vault đã PASS. Owner bật admission ở checkpoint kế tiếp để chạy QA ba ghế, hai ruleset, F5, retry, History, Replay, timeout và tái đấu.
4. Dùng polling cho đợt phát hành này. Kiểm Cron/Vault/pg_net trên cùng project, dùng phòng QA. Đóng toàn bộ Chrome context và theo dõi Postgres ghi Bot/timeout. Chỉ mở ghế Bot công khai khi qua trình tự thử này.
5. Chỉ push fast-forward Pages sau khi QA managed đã qua cửa Owner và các ca bắt buộc đạt. Xác minh Actions, commit Pages, hash asset và smoke trên website desktop/mobile. Giữ hotfix Pages `9ecd990` làm mốc tích hợp và rollback, với nguyên Audio R3/R5.

## Rollback

Tắt admission để dừng phòng mới. Nếu cần ngắt tuyến ngay, đưa website/config về commit đã chụp, tháo riêng trigger Realtime và job 3PC, thu quyền Data API của Edge 3PC bằng `online/rollback.sql`. Bảng phòng và biên bản được giữ nguyên. Phục hồi bằng grant trong migration và các script tùy chọn sau khi xử lý nguyên nhân. Đối chiếu lại quyền, các job đang hoạt động và âm thanh Production.

[Edge configuration](https://supabase.com/docs/guides/functions/function-configuration) · [Edge runtime limits](https://supabase.com/docs/guides/functions/limits) · [Bảo vệ Data API](https://supabase.com/docs/guides/api/securing-your-api)
