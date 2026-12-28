# 4PC · Notation và ghế Bot Online

## Lưu và đọc biên bản

Copy ghi một biên bản `iChess-4PC/2` theo VI/EN đang hiển thị, với `Variant`, thể thức, phiên bản luật và metadata đang có. Parser tiếp tục đọc `iChess-4PC/1` và nước tọa độ. Ký hiệu đại số tìm nguồn qua danh sách nước hợp lệ ở ply đang đọc. Khi cần, ký hiệu thêm cột, hàng hoặc cả ô nguồn. Ký hiệu `!` đánh dấu lần timeout, có thể đi kèm nước Vua tự đi. `--` đánh dấu ghế không đi trong vòng. Replay dùng chung bộ đọc và vẫn lưu ghi chú. FEN, lịch sử nước, ledger và xử lý luật dùng core hiện hành.

## Quyền Worker Online

Chủ bàn tạo sau bản cập nhật có thể thêm hoặc bỏ Bot ở ghế trống trước lúc bắt đầu. Thay roster xóa cờ sẵn sàng của người chơi để mọi người xác nhận lại. Bot tự sẵn sàng. Khi bắt đầu, roster được giữ đến hết ván và tái đấu.

Client có token hợp lệ của một ghế người có thể nhận quyền cho đúng lượt Bot qua CAS. Lease có hạn 5 giây, gắn với vị trí, ván, revision, ghế điều khiển và ID thao tác. Worker hiện có tính nước từ vị trí canonical. Server kiểm lease, lượt, deadline và legal moves trước khi commit. Khi một client mất mạng, người chơi còn kết nối có thể nhận lease mới sau hạn. Kết quả Worker cũ bị chặn bằng revision và lease. Các đồng hồ tiếp tục chạy. Nếu mọi client đều rời mạng, lần quan sát kế tiếp xử các deadline đã qua theo chính sách Online hiện tại.

Giải pháp dùng vai trò hiện có của token thiết bị. Client đang giữ lease được gửi nước hợp lệ cho Bot; server không chạy lại tìm kiếm để chứng minh nước đó do Worker sinh ra. Không có endpoint dùng để tự chọn hoặc sửa ghế giữa ván.

## Triển khai và rollback

Thêm các trường JSON vào dữ liệu phòng. Không có migration và không sửa RPC. Các phòng dành cho bốn người đang chơi tiếp tục được đọc bằng contract cũ. Các phòng chờ cũ không có metadata chủ bàn có thể tiếp tục chơi bốn người hoặc tạo phòng mới để chọn Bot.

Bundle có cờ `newBotSeats`; môi trường cũng có thể đặt `FOUR_PLAYER_ALLOW_BOTS=false`. Khi cần khóa việc thêm Bot, tạo bundle riêng bằng `node variants/four-player/online/stage-edge.mjs <thư-mục-riêng> --no-new-bots` rồi triển khai đúng Edge `four-player-online`. Bản này vẫn phục vụ các ván Bot đang chơi. Nếu cần quay lại bundle Edge cũ, đợi các ván Bot kết thúc sau khi tắt quyền tạo mới. Bản phát hành trước đọc Replay v1; giữ bản đọc v2 nếu muốn người chơi tiếp tục mở các biên bản ngắn đã xuất. Source bản trước và kiểm SHA nằm trong ZIP phát hành Online trước đó.
