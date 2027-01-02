# 3PC R3C · Production rollout

**PARTIAL · chờ Owner bật Bot Online.** Project `wbdegnlpcetjugkqaszn`. Pages vẫn phục vụ hotfix Turtle/Bee `9ecd99042a606c236a607b74b23b2b7e4bf6f10a`. Candidate runtime 3PC giữ checkpoint `475b433`. [GitHub Actions của hotfix](https://github.com/VesperKrock/ichess-turtle-system/actions/runs/53267083549)

| Gate | Kết quả có bằng chứng |
| --- | --- |
| Hiện trạng | **PASS.** History có migration `20270102011519`. Edge `three-player-online` ACTIVE, metadata v3, fingerprint bundle giữ `bd696beac2cbd81ebc2124686e2ebd08aa12d91e3e27c0fb18dcb8b41f0aa085`. Giữ nguyên bundle và migration. |
| Admission thật | **PASS.** Edge trả HTTP 200 khi tạo phòng `636077`, mã sáu số. Đã rời phòng probe qua API. Request thử ghế Bot trả đúng `503 bots-disabled`. |
| Online ba người | **PASS.** Ba context Chrome độc lập với hai viewport 1366×768 và 390×844. Đã nhập mã, chọn đúng Thục/Ngô/Ngụy, Ready, bắt đầu và đi đủ một vòng trong từng luật thắng. Edge từ chối token ngoài phòng và ghế sai lượt. |
| Hạ gục đầu tiên thắng | **PASS.** Phòng `135344` có nước chiếu, chiếu hết thực sự, bỏ cuộc và timeout. Timeout do Cron ghi ở revision 11. Một phe thua, hai phe hòa kỹ thuật. |
| Sinh tồn đến cuối cùng | **PASS.** Phòng `302959` kiểm timeout và loại phe trước lượt. Hai phe còn lại tiếp tục. Quân phe loại chặn đường, mất attack map và có thể bị bắt. Đã bắt Vua đông cứng, rồi xác nhận người cuối cùng thắng khi phe kia bỏ cuộc. |
| Luật đặc biệt | **PASS.** Nhập thành cả hai phía, en passant và chọn từng quân phong cấp Hậu, Xe, Tượng, Mã qua UI. |
| F5, retry, đồng hồ và biên bản | **PASS.** F5 đồng thời cả ba ghế, mất mạng rồi vào lại, mất ACK và retry cùng action ID. Một nước chỉ ghi một lần. Đồng hồ và `since` giữ nguyên qua F5. History, Replay và tái đấu đã kiểm. |
| Cron và Bot server | **PASS hạ tầng, PARTIAL gameplay Bot.** Job 3PC ID 2 mỗi 2 giây và job 4PC ID 1 mỗi 5 giây đều ghi `succeeded`, fingerprint giữ nguyên. Wake đã xác thực bằng request thật, và timeout trên phòng thật chứng minh đường Cron → Vault → Edge đang xử lý. 23/23 Node test Bot/backend PASS. Chưa có phòng Bot 3PC managed vì cờ vẫn tắt. |
| 4PC và Bot Turtle/Bee | **PASS tại build đang phục vụ.** Dùng bằng chứng 19/19 smoke Turtle/Bee của hotfix và canary 4PC FFA/Teams ghi ply sau khi đóng Chrome. Pages và bundle 4PC vẫn cùng commit/fingerprint đã kiểm. |
| Tích hợp, Actions, SHA-256 và smoke Pages 3PC | **PARTIAL.** Chờ Bot Online gate. UI 3PC chưa được push. Khi tích hợp phải giữ các getter, chế độ Bot đã áp dụng và cache busting trong hotfix `9ecd990`. |

## Phạm vi fixture

14 checkpoint của suite người thật đã qua, với danh sách lỗi JavaScript và asset local rỗng. Thế cờ hiếm được nạp chỉ vào phòng QA do suite tạo, kiểm chủ phòng, mã phòng, match ID và revision trước mỗi lần ghi. Nước đi, timeout, quyền ghế và kết quả vẫn do Edge/Cron xác nhận. Ca timeout đặt thời lượng ngắn trong clock fixture để chờ server hết giờ thật. Kịch bản chờ UI đồng bộ revision trước khi bấm bỏ cuộc.

## Owner checkpoint

Trong [Supabase Edge Secrets](https://supabase.com/dashboard/project/wbdegnlpcetjugkqaszn/functions/secrets), đặt `THREE_PLAYER_ALLOW_BOTS=true` và giữ `THREE_PLAYER_ACCEPT_NEW_ROOMS=true`. Sau khi Owner xác nhận, dùng request thật rồi chạy canary một người + hai Bot, hai người + một Bot. Canary đóng toàn bộ Chrome context và kiểm các nước Bot ghi độc lập trên Supabase.

[Preview candidate](http://127.0.0.1:8795/?3pc=1&online=1) dùng Edge Production. Lệnh kiểm người thật là `node variants/three-player/qa/managed-human.mjs --running`, với Playwright và Supabase CLI hiện có. Kết quả tại `%TEMP%/ichess-3pc-production-r3c/human-qa-final/results.json`.

## Rollback

Có thể đóng riêng admission người hoặc Bot. Khi gặp lỗi wake, chỉ dừng job `ichess-three-player-wake`. Giữ dữ liệu phòng. Mốc rollback frontend là `9ecd990`, gồm hotfix Turtle/Bee và nguyên Audio R3/R5.
