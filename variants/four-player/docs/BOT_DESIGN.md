# Thiết kế Bot · 4PC

Gameplay v1 đã có `bot.mjs` và `bot-worker.mjs`, dùng ngân sách Worker Chrome 350 ms. Bản v1 xếp toàn bộ nước ở gốc, dùng beam ở nhánh thường và tăng độ sâu ở nhánh buộc gỡ chiếu. Số đo và giới hạn sức mạnh nằm trong [báo cáo Gameplay](../../docs/FOUR_PLAYER_GAMEPLAY_REPORT.md). Các mức thời gian, cache và ứng viên nghiên cứu bên dưới vẫn là đề xuất.

Mỗi ghế có Người/Bot khi cùng máy. Cấu hình bốn ghế hỗ trợ 4 Người, 3 Người + 1 Bot, 2 Người + 2 Bot và 1 Người + 3 Bot. Teams có thể đặt một người mỗi đội hoặc hai người cùng đội. Cách chọn kiểu người điều khiển không đi vào hàm đánh giá đối thủ. Online dùng 4 người thật.

## Dùng chung

Worker đọc cùng core 4PC và ruleset của controller. Gửi snapshot, `ruleVersion`, ghế, deadline và revision; trả `searchId`, nước, độ sâu, số node, elapsed và PV nếu cần phân tích. Controller bỏ đáp án của revision cũ, hủy job khi Undo, đổi ván, đổi màn hình hoặc đóng. Nhận một nước hợp lệ dự phòng sớm; xác thực lại trước commit. Dùng `performance.now()` và ngân sách node. Chỉ tạo một Worker theo ván cùng máy, lên lịch lượt tuần tự. Test tốc độ Worker/reuse theo mẫu Twin Kings và Bee 3.

- Iterative deepening với ordering ưu tiên thoát chiếu, mate, bắt chiến thuật gia tăng điểm, chiếu nhiều Vua, phong và phản công. Dùng transposition cache giới hạn dung lượng, key gồm tâm ghế đang đi, ruleset, quyền, trạng thái Vua tự đi, điểm FFA và counters ảnh hưởng kết thúc. Seed chỉ dùng reproducibility, không dùng để nhường người.
- Tactical search có giới hạn. Nếu bị chiếu phải duyệt đầy đủ nước gỡ hợp lệ hoặc xử terminal. Kéo dài nhánh chiếu, bắt và phong có tác động cao, xét ít nhất nước xen có thể đổi trạng thái Vua và phản ứng của người đến lượt. Độ sâu đếm ply, báo cả số vòng hiệu dụng. Giới hạn extension để tránh nổ cây.
- Vua tự đi Online là luật và do server chọn. Nếu phân tích một log có Vua tự đi, coi ghế đó như nút xác suất trên nước hợp lệ với phân phối đã chốt, seed cho mô phỏng phòng thử. Offline không đồng hồ nên bot chơi thường không gặp trạng thái này.
- Ngân sách đề xuất lúc benchmark 250 ms nhanh, 700 ms mặc định và 1.500 ms sâu trên thiết bị chuẩn. Hard deadline do controller canh, trả kết quả tốt nhất của vòng đã hoàn thành và ghi số timeout. Điều chỉnh sau số đo, kể cả tablet thiết bị yếu. Cấp sức mạnh qua budget, ordering và độ sâu.

## FFA

Maxⁿ giới hạn thời gian là ứng viên gốc. Mỗi lá trả vector utility cho cả 4 ghế và nút chọn theo utility của ghế đang đi. Utility ưu tiên xác suất đứng đầu và vị trí xếp hạng, biên điểm đã xác nhận lẫn tiềm năng, an toàn Vua, khả năng sống đến lượt, phong và khả năng lấy điểm trước đối thủ. Điểm trung gian đánh giá khác điểm tính luật. Xử tốt giá trị giữ quân để tránh đánh đổi làm lợi hai phe ngoài cuộc. Ở cuối ván utility từ sổ và terminal đúng policy. Khi hòa ở lá dùng quy tắc xếp hạng đã được duyệt.

Hai Bot có thể cùng gây áp lực khi lựa chọn có lợi cho từng ghế. Không có lịch sử liên minh, kênh phối hợp riêng, ưu tiên vì mục tiêu là người, hoặc bias đối thủ cụ thể. Dùng tie-break ổn định theo nước/điểm an toàn rồi kiểm đối xứng 4 ghế. Đo thêm một baseline “paranoid” để biết độ rủi ro của search giả định liên minh, bảo đảm nó chỉ là benchmark so sánh. Thử beam có bảo toàn nước gỡ chiếu và nước thắng đã biết. Chỉ tăng độ phức tạp nếu vượt baseline trên thời gian bằng nhau.

## Teams

Minimax alpha-beta theo **đội của ghế tới lượt**. Với đội A/B xen kẽ, xử đúng nếu thứ tự thay đổi do terminal hoặc luật mở rộng. Một giá trị đội chung, đổi chiều ở nút chỉ theo team ID. Terminal mate một đối thủ ưu tiên hơn điểm vật chất và độ dài tìm thắng. Lá đánh giá an toàn Vua yếu nhất, độ bao phủ quân hai đồng đội, liên kết giao chiếu theo vòng, khả năng cứu nhau và thời điểm đối thủ tới lượt. Xét nước đồng đội tiếp nối bằng cây chính, tránh chặn nước giải hoặc làm mất đường chiếu của đồng đội. Bot dùng cùng đánh giá cho mọi đồng đội, người hoặc Bot.

## Benchmark đề xuất

| Tầng | Mẫu đối chứng và chỉ số |
| --- | --- |
| Đúng luật | Core lọc toàn bộ nước Bot, 0 nước trái luật trên fixture và self-play. Có thế chiếu 2/3 Vua, mate trì hoãn qua ghế xen, phối hợp 2v2, đổi mục tiêu, vị trí phòng thủ bắt buộc, phong theo 4 hướng và loại người chơi. |
| Baseline | Seed cố định với Random hợp lệ, Greedy bắt điểm/phong, một lớp chiến thuật, bản Maxⁿ/alpha-beta depth cố định rồi iterative deepening cùng ngân sách. Đấu hoán ghế, seed, thế mở và màu để loại thiên lệch. |
| FFA | Tỷ lệ hạng nhất, thứ hạng trung bình và phân phối điểm/các sự kiện loại. So per-seat và kiểm hành vi khi đổi nhãn Người/Bot. Tất cả bốn cấu hình cùng máy dùng cùng Search. |
| Teams | Tỷ lệ thắng/hòa với baseline, số thế phối hợp cứu đồng đội/mate tìm được, tách hai người cùng đội hoặc mỗi đội một người thử fixture. |
| Trình duyệt | p50/p95/p99 latency, số node/giây, tỷ lệ fallback/timeout, RAM cache, số long task main thread và thao tác input khi Worker chạy. Kỳ vọng 0 long task do search, p95 nằm trong budget cộng sai số nhỏ. Đo trên laptop chuẩn và tablet ngang. |

Mọi mốc hiệu năng, strength target và lựa chọn thuật toán là đề xuất thiết kế. Giữ benchmark có seed và log đầy đủ để chủ sở hữu duyệt trước khi triển khai Bot.

## Bản Offline sau Hardening

Worker hiện dùng ngân sách 350 ms. Maxⁿ FFA và alpha-beta Teams tiếp tục dùng chính core v1. Khi hết ngân sách trong vòng đầu, search giữ nước có điểm đánh giá tốt nhất trong số ứng viên gốc đã duyệt. Một vòng sâu hơn chưa hoàn thành vẫn nhường cho kết quả vòng đã hoàn thành. Controller kiểm nước do Worker trả trước khi ghi ván và chọn nước hợp lệ dự phòng nếu Worker gặp lỗi. [Số đo đối chứng và giới hạn](../../docs/FOUR_PLAYER_RULE_BOT_REPORT.md#bot-trướcsau)
