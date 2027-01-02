# 3PC R3C · Production rollout

**PARTIAL · chờ Owner mở admission cho phòng QA ba người.** Project `ichess-online`, ref `wbdegnlpcetjugkqaszn`. Pages đang phục vụ hotfix Bot `9ecd99042a606c236a607b74b23b2b7e4bf6f10a`. Frontend 3PC ở nhánh local. [Actions của hotfix](https://github.com/VesperKrock/ichess-turtle-system/actions/runs/53267083549)

| Checkpoint | Kết quả có bằng chứng |
| --- | --- |
| Migration | **PASS.** `20270102011519` đã được áp một lần ở phiên rollout trước. Phiên này đọc history, kiểm RLS bật và quyền trực tiếp của anon/authenticated bị chặn. Bảng 3PC vẫn có 0 phòng tại lượt kiểm. |
| Edge managed | **PASS khi admission đóng.** `three-player-online` ACTIVE v2, fingerprint `bd696beac2cbd81ebc2124686e2ebd08aa12d91e3e27c0fb18dcb8b41f0aa085` giữ nguyên so với bundle đã tải và đối chiếu 10/10 file. Không deploy lại. Chrome 1366×768 và 390×844 nhận `503 admission-closed`, `404 room-not-found` qua PostgREST và từ chối version luật cũ. |
| Wake credential | **PASS.** Tên secret đã có trong Edge. Request thiếu credential nhận `403`. Request xác thực bằng file local nhận `200` với 0 thay đổi ván. Giá trị không nằm trong báo cáo, Git hoặc frontend. |
| Cron và pg_net | **PASS hạ tầng.** Đã lưu hai mục Vault riêng 3PC và đăng ký job `ichess-three-player-wake`, ID 2, mỗi 2 giây. Lượt Cron gần nhất succeeded. Canary pg_net ID 30 gọi Edge qua Vault và nhận `200`, `committed=0`, không timeout. |
| Luật, revision, đồng hồ | **PASS local.** 17/17 test backend dùng PostgreSQL cô lập với `green-3pc-local-v2`. Điều phối đồng hồ và CAS trên phòng Production sẽ được kiểm sau khi mở admission. |
| Hồi quy | **PASS.** Bot hotfix 19/19 trên Pages. Atomic và Duck smoke Online thật. Canaries 4PC FFA và Teams đều có bốn ply, trong đó các Bot tiếp tục ghi sau khi đóng toàn bộ Chrome context. Job 4PC ID 1 vẫn dùng chu kỳ 5 giây, cùng fingerprint trước/sau và trạng thái succeeded. Bốn asset Audio Pages khớp SHA-256 baseline. |
| Online ba người và Bot 3PC | **PARTIAL.** Backend local và đường wake managed đã được xác minh. Chưa tạo phòng 3PC Production hoặc kiểm Bot 3PC ghi nước trên project thật. |
| Pages 3PC | **PARTIAL.** Candidate local có lựa chọn Local/Bot/Online trong picker iChess, đã ẩn Debug và fixture. Chỉ phần đăng ký picker và điều hướng cần hook vào app shell vì module 3PC chỉ nạp sau khi chọn biến thể. Mọi luật và gameplay 3PC vẫn nằm trong module riêng. |

## Owner checkpoint

Trong [Edge Functions Secrets](https://supabase.com/dashboard/project/wbdegnlpcetjugkqaszn/functions/secrets), đặt `THREE_PLAYER_ACCEPT_NEW_ROOMS=true` để test phòng QA ba người. Giữ `THREE_PLAYER_ALLOW_BOTS=false`. Sau khi Owner xác nhận, kiểm request thực tế rồi QA Ready, ba ghế, luật đặc biệt, F5, History/Replay, retry và tái đấu. Thử Bot server theo checkpoint riêng trước khi yêu cầu mở Bot Online.

[Preview candidate](http://127.0.0.1:8795/?3pc=1&online=1) dùng Edge Production. Chạy `node variants/three-player/qa/managed-preflight.mjs --running` để lặp lại kiểm tra khi admission còn đóng.

## Rollback

Đặt `THREE_PLAYER_ACCEPT_NEW_ROOMS=false` để đóng phòng mới. Nếu wake gặp lỗi, dừng riêng job `ichess-three-player-wake` và giữ bảng phòng. Mốc rollback giao diện sau khi tích hợp 3PC là hotfix `9ecd990`, giữ Audio R3/R5 và bản sửa Turtle/Bee. Job 4PC và các phòng cũ nằm ngoài phạm vi rollback.

Bằng chứng nằm tại `%TEMP%/ichess-3pc-production-r3c/`. [Supabase Vault](https://supabase.com/docs/guides/database/vault) · [Supabase Cron](https://supabase.com/docs/guides/cron/quickstart)
