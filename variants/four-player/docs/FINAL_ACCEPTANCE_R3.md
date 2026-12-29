# 4PC R3 · Chốt ván, History và Bot Online

## Lưu trước khi thay state

Standard/Turtle/Bee dùng ID ổn định trong phiên và lưu vào History hiện có trước khi reset, đổi mode, mở loại cờ khác hoặc rời bàn. Các snapshot chưa kết thúc mang nhãn `Chưa hoàn thành`. Song Vương dùng `gameId` của phiên. 4PC dùng `id` đã có, lưu History trước khi đổi ván và giữ session Offline khi thoát. Nếu ghi History thất bại, thao tác thay state cục bộ dừng và báo lỗi. F5, đóng tab, đổi theme và đi lại trong Replay giữ luồng lưu phiên hiện có.

## Lượt Bot có quyền trên server

Phòng hỗn hợp mới do frontend R3 tạo mang `serverBotProtocol`. Match mới trên Edge có bật `--server-bots` thực hiện lượt Bot bằng chính `bot.mjs`. Phòng và match đã tạo với giao thức v2 tiếp tục xử lý bằng lease hiện có. Phòng bốn người giữ luồng đồng hồ cũ. CAS là điểm commit duy nhất. Server kiểm phiên, lượt và luật. Client có thể gửi nước người của ghế mình bằng token hiện có. Các lệnh `botClaim` và `botMove` bị từ chối đối với match do server điều khiển.

Sau commit, Edge yêu cầu chạy nền tối đa ba lượt Bot, dừng khi đến người thật. Một job `pg_cron` 5 giây chỉ gọi Edge qua `pg_net` khi index tìm thấy match tới hạn. Mỗi tick lấy tối đa hai phòng, tối đa một lượt Bot mỗi phòng. Runtime có thể bỏ tác vụ nền, và cron xử lý lượt còn tới hạn. Nếu CAS thất bại, lần sau đọc revision mới. Bot có ngân sách 350 ms và tối đa 4.500 node. Đồng hồ Bot trừ thời gian tính nước trên server. Đồng hồ người bắt đầu tại mốc commit. Sau lỗi tính nước, server thử nước hợp lệ đầu tiên; lỗi DB giữ lại mốc tới hạn để cron thử lại.

Ticket ngẫu nhiên nằm trong schema 4PC riêng, có RLS và chỉ cấp quyền RPC cho `service_role`. PostgreSQL cấp ticket mới cho mỗi request đến hạn, hết hiệu lực sau 10 giây hoặc ngay khi Edge đối soát. `pg_net` của Supabase giữ quyền mặc định trong schema `net`, vì vậy ticket trong hàng đợi có thời hạn ngắn và dùng đúng một lần. Lời gọi scheduler từ trình duyệt bị từ chối. Log chỉ ghi tổng lượt, thời gian tính, fallback và cạnh tranh CAS. Mỗi tick rảnh dùng một truy vấn có index tại Postgres. Có thể phát sinh tối đa 12 lần gọi Edge mỗi phút khi luôn có phòng tới hạn. Không có lịch riêng cho mỗi phòng. Chi phí theo lượng dùng Supabase thực tế.

## Kết thúc chính thức và phần xem

Một ghế người bị loại khi `live[seat]` thành false hoặc chuyển sang `walking` sau timeout hợp lệ. Nếu FFA hỗn hợp mất ghế người cuối cùng, commit hoàn tất đúng sự kiện đó rồi đóng băng match. Giữ kết quả engine nếu có. Các trường hợp còn quán quân chưa xác định được ghi là `humans-eliminated`, giữ nguyên ledger tại ply đó. Teams chốt theo kết quả engine. Ván có thể tải lại bằng token ghế. Thao tác `record` cho phép đọc snapshot theo match ID, kể cả sáu bản chính thức gần nhất sau tái đấu trong cùng phòng. Phòng vẫn theo thời hạn lưu 24 giờ hiện có. History thiết bị giữ bản đã tải bằng ID match, độc lập với thời hạn phòng.

Client nhận snapshot rồi lưu History trước khi mở lựa chọn xem. `Tiếp tục xem Bot chơi` import một bản sao state vào engine riêng và dùng Worker Offline. Mỗi trình duyệt tính phần xem của riêng mình. Không có đồng hồ Online trong phần xem. Copy và Replay mang `Record: Exhibition` hoặc `Official`; header cũ vẫn được đọc. Nút rời phần xem quay về bản chính thức. Phần xem không được ghi tự động vào History.

## Triển khai và rollback

1. Audit `pg_cron`, `pg_net`, schema `four_player_internal`, Edge và version migration. Dùng `db push --dry-run --skip-vault` để đối chiếu riêng các migration R3 `20261229091025` và `20261229093040` chưa áp dụng.
2. Áp dụng migration R3 theo thứ tự. Triển khai bundle `four-player-online` bằng `stage-edge.mjs <thư-mục-tạm> --server-bots`. Nạp `enable-bot-wake.sql` sau khi Edge sẵn sàng. Xác minh bằng phòng QA mới trên GitHub Pages. Giữ log cấp quyền và lịch job, tránh ghi ticket hoặc token ghế.
3. Để ngừng nhận match server mới, triển khai lại bundle R3 đã kiểm kiểu mà không kèm `--server-bots`. Có thể thêm `--no-new-bots` nếu cần khóa cấu hình Bot. Runner vẫn phục vụ match server hiện có. Sau khi các ván đó kết thúc, dùng `select cron.unschedule('ichess-four-player-bot-wake')` với đúng project. Giữ schema và dữ liệu trận hiện có. Không xóa extension trên Production.
4. Nếu cần lùi Pages, lấy `deeb045` làm mốc và giữ các bộ đọc record v2, history ID và bản đọc contract kết thúc R3 khi còn ván đang chạy. Thử reconnect vào một phòng QA trước khi phục vụ người chơi.

[Edge background tasks](https://supabase.com/docs/guides/functions/background-tasks) · [Edge runtime limits](https://supabase.com/docs/guides/functions/limits) · [Supabase Cron](https://supabase.com/docs/guides/cron) · [pg_net](https://supabase.com/docs/guides/database/extensions/pg_net)
