# Đề xuất Bot 3PC · sau Local R1

R2 dự kiến hỗ trợ một người + hai Bot, hai người + một Bot, hoặc ba người cùng máy. Mỗi ghế có controller riêng, lượt do core điều phối. Các tên Thục, Ngô, Ngụy phục vụ giao diện. Bot nhận ID ghế và phân tích cùng một topology 96 ô.

## Worker và kiểm tra trước khi đi

Controller giữ trạng thái chuẩn và tạo một Worker theo ván. Mỗi request có `searchId`, `revision`, `state`, `seat`, `ruleVersion`, ngân sách ms và node, seed benchmark. Worker import cùng engine R1 và đọc cả `rulesetId` lẫn `activeSeats`. Phản hồi gồm `searchId`, `revision`, nước theo ID ô và thống kê `elapsedMs`, `nodes`, độ sâu đã hoàn thành, có dùng fallback hay không.

Trước khi gửi Worker, lấy một nước dự phòng từ tập hợp hợp lệ. Controller chỉ áp dụng nước nếu revision còn đúng, đúng ghế và luật hiện tại vẫn chấp nhận. Khi hết ngân sách hoặc Worker lỗi, dùng nước dự phòng đã kiểm tra lại. Hủy phiên tìm khi Undo/Redo, reset, thoát hoặc revision thay đổi. Giữ vòng kiểm deadline trong Worker và dùng deadline cứng do controller theo dõi. Những nhánh cần gỡ chiếu giữ mọi ứng viên hợp lệ.

Các mẫu cơ chế Worker, deadline và đối chiếu kết quả lấy ý tưởng từ `variants/four-player/bot-worker.mjs`, `bot.mjs` và `docs/BOT_DESIGN.md`. Bộ sinh nước, trạng thái và đánh giá đều dùng dữ liệu 3PC.

## Tìm kiếm và đánh giá

- Xét vector lợi ích theo ghế cho Maxⁿ giới hạn thời gian/node như một ứng viên. So với random hợp lệ, greedy hợp lệ ưu tiên an toàn Vua và một baseline nhìn hết vòng ba lượt. So Maxⁿ với lựa chọn giả định hai phe đối đầu trong phép đo riêng để quan sát độ nhạy. Chốt bằng benchmark.
- Ưu tiên terminal của mode và gỡ chiếu. Đánh giá khả năng sống đến lượt sau khi cả hai đối thủ có thể thay đổi thế, độ an toàn Vua dưới hai attack map, vật chất còn hoạt động, khả năng di chuyển, Tốt tiến tới phong cấp và quyền nhập thành. Định giá các quân đông cứng qua vai trò vật cản hoặc mục tiêu bắt.
- Với First checkmate, phát hiện cả khi đối thủ thắng nhờ chiếu hết phe thứ ba. Giá trị 1/0/0.5 từ kết quả đã phân xử. Với Last survivor, ưu tiên sống sót và vị trí khi chuyển còn hai phe. Cùng thuật toán phải nhận ra chiếc Vua cần bảo vệ khi còn bị hai phe áp sát.
- Khi lập cache, khóa gồm cấu hình luật, quân và ID ô, quyền đặc biệt, ghế còn hoạt động, lịch sử tối thiểu cần cho trạng thái hòa và ghế đến lượt. Khóa của một trạng thái R0 không đủ cho tìm kiếm R2.

## Benchmark trước khi chọn

Dùng thế mở và fixture xuyên tâm có seed cố định, xoay ghế 120°. Bao phủ gỡ chiếu duy nhất, hòa, chiếu hai phe, chặn nhánh Tượng, phong dưới Hậu, thế sắp loại ghế và kết thúc cả hai mode. Đo số nước trái luật, tỉ lệ hoàn thành dưới ngân sách, tỉ lệ fallback, p50/p95 Worker, số node, bộ nhớ và thời gian main thread. Đề xuất mốc đầu để đo là 250 ms và 700 ms trên thiết bị chuẩn, điều chỉnh theo di động. Báo tỉ lệ thắng và phân bố hạng theo mỗi ghế trong các ván đảo ghế cùng ngân sách. R0 kết thúc tại thiết kế.
