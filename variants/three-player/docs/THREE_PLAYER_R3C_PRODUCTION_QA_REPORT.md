# 3PC R3C · Production rollout

**Managed QA PASS.** Project `wbdegnlpcetjugkqaszn`. Rollout dùng hotfix Turtle/Bee `9ecd99042a606c236a607b74b23b2b7e4bf6f10a` làm mốc tích hợp và rollback. [GitHub Actions của hotfix](https://github.com/VesperKrock/ichess-turtle-system/actions/runs/53267083549)

| Gate | Kết quả có bằng chứng |
| --- | --- |
| Hiện trạng | **PASS.** History có migration `20270102011519`. Edge `three-player-online` ACTIVE, metadata v5. SHA-256 bundle là `bd696beac2cbd81ebc2124686e2ebd08aa12d91e3e27c0fb18dcb8b41f0aa085`, khớp bản đã kiểm ở v3. |
| Admission thật | **PASS.** Edge trả HTTP 200 khi tạo phòng người `636077` và phòng hai ghế Bot `217976`. Cả hai mã có đúng sáu số. Hai phòng probe được đóng qua API. |
| Online ba người | **PASS.** Ba context Chrome độc lập với hai viewport 1366×768 và 390×844. Đã nhập mã, chọn đúng Thục/Ngô/Ngụy, Ready, bắt đầu và đi đủ một vòng trong từng luật thắng. Edge từ chối token ngoài phòng và ghế sai lượt. |
| Hạ gục đầu tiên thắng | **PASS.** Phòng `135344` có nước chiếu, chiếu hết thực sự, bỏ cuộc và timeout. Timeout do Cron ghi ở revision 11. Một phe thua, hai phe hòa kỹ thuật. |
| Sinh tồn đến cuối cùng | **PASS.** Phòng `302959` kiểm timeout và loại phe trước lượt. Hai phe còn lại tiếp tục. Quân phe loại chặn đường, mất attack map và có thể bị bắt. Đã bắt Vua đông cứng, rồi xác nhận người cuối cùng thắng khi phe kia bỏ cuộc. |
| Luật đặc biệt | **PASS.** Nhập thành cả hai phía, en passant và chọn từng quân phong cấp Hậu, Xe, Tượng, Mã qua UI. |
| F5, retry, đồng hồ và biên bản | **PASS.** F5 đồng thời cả ba ghế, mất mạng rồi vào lại, mất ACK và retry cùng action ID. Một nước chỉ ghi một lần. Đồng hồ và `since` giữ nguyên qua F5. History, Replay và tái đấu đã kiểm. |
| Cron và Bot server | **PASS.** Job 3PC ID 2 mỗi 2 giây và job 4PC ID 1 mỗi 5 giây đều ghi `succeeded`, fingerprint giữ nguyên. Vault có đúng các tên cấu hình đã QA. Ba phòng Bot xác nhận nước đi do Cron và Edge ghi sau khi đóng hết Chrome context. |
| 4PC và Bot Turtle/Bee | **PASS tại build đang phục vụ.** Dùng bằng chứng 19/19 smoke Turtle/Bee của hotfix và canary 4PC FFA/Teams ghi ply sau khi đóng Chrome. Pages và bundle 4PC vẫn cùng commit/fingerprint đã kiểm. |
| Tích hợp | **PASS.** Merge local `405f6f5` giữ các getter và cách đọc mode Bot đã áp dụng. Hai URL cache của script và cấu hình được cập nhật. CSS và badge 3PC chỉ tải trong 3PC. Diff runtime ngoài module 3PC chỉ có điểm kết nối picker/router và cấu hình public. |
| Actions, SHA-256 và smoke Pages 3PC | **PENDING.** Xác nhận trên artifact và website của commit release. |

## Bot trên Supabase managed

| Phòng | Ghế | Luật thắng | Nước hợp lệ | Revision còn chờ Bot sau khi đóng Chrome | Revision sau nước Bot |
| --- | --- | --- | ---: | ---: | ---: |
| `434129` | Thục + Bot Ngô, Ngụy | Hạ gục đầu tiên thắng | 9 | 9 | 11 |
| `117022` | Thục + Bot Ngô, Ngụy | Sinh tồn đến cuối cùng | 9 | 9 | 11 |
| `315909` | Thục, Ngô + Bot Ngụy | Sinh tồn đến cuối cùng | 9 | 12 | 13 |

Hai vòng đầu dùng bàn cờ thật. Vòng cuối xác nhận còn lượt Bot chờ xử lý sau khi đóng mọi Chrome context. Các lần đọc tiếp theo chỉ quan sát revision. Replay từng intent bằng engine `green-3pc-local-v2` cho cùng vị trí với server. F5, History và Replay qua kiểm tra. Phiên bản kết thúc giữ nguyên sau nhiều chu kỳ Cron. Phòng `117022` dùng fixture đồng hồ trên chính phòng QA để kết thúc hai lượt timeout thật. Bot Online dùng cấu hình tìm kiếm cố định của Edge. Dễ, Vừa và Khó là ba mức của Bot Offline.

## Phạm vi fixture

14 checkpoint của suite người thật đã qua, với danh sách lỗi JavaScript và asset local rỗng. Thế cờ hiếm được nạp chỉ vào phòng QA do suite tạo, kiểm chủ phòng, mã phòng, match ID và revision trước mỗi lần ghi. Nước đi, timeout, quyền ghế và kết quả vẫn do Edge/Cron xác nhận. Ca timeout đặt thời lượng ngắn trong clock fixture để chờ server hết giờ thật. Kịch bản chờ UI đồng bộ revision trước khi bấm bỏ cuộc.

Kịch bản có thể chạy trên preview dùng `--running` hoặc trên Pages dùng `--pages`. Bằng chứng trước phát hành nằm trong `%TEMP%/ichess-3pc-production-r3c` ở `human-qa-final/results.json` và `bot-qa-final-preview-verified/managed-bots.json`.

## Rollback

Có thể đóng riêng admission người hoặc Bot. Khi gặp lỗi wake, chỉ dừng job `ichess-three-player-wake`. Giữ dữ liệu phòng. Mốc rollback frontend là `9ecd990`, gồm hotfix Turtle/Bee và nguyên Audio R3/R5.
