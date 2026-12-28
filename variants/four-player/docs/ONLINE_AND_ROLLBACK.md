# 4PC Online · Contract và rollback

## Luật và thời gian

`ichess-4pc-offline/1` tiếp tục định nghĩa bàn, nước đi, mate, pat và ledger. `ichess-4pc-clock/1` định nghĩa phần bổ sung Online. Replay nhận thẻ `ClockRules`. Trong biên bản, `R:!h1-i2` nghĩa là ghế Đỏ hết giờ rồi Vua tự đi từ h1 đến i2 trong cùng sự kiện. `R:!` ghi timeout không có nước đi. Các nước tự đi sau đó chứa tọa độ bình thường. Tua lại tái dựng kết quả từ core và các tọa độ đã chốt. Biên bản Local cũ giữ định dạng v1.

| Tình huống | Chính sách iChess |
| --- | --- |
| Đồng hồ | Chọn 3+2, 5+0, 10+5 hoặc 15+10. Chỉ ghế có lượt mất thời gian. Nước được xác nhận trước hạn mới có increment. Thời gian xét theo PostgreSQL. |
| FFA hết giờ | Vô hiệu hóa cả đội quân trừ Vua. Vua chỉ tạo nước hợp lệ từ core, tránh ô đang bị kiểm soát và quân được bảo vệ. Có thể bắt quân xám địch ở đích an toàn với giá trị 0. Quân xám cùng phe vẫn là vật cản. Bắt quân sống ghi điểm cơ bản của v1, kể cả do Vua tự đi. |
| Vua FFA tự đi | Server chọn một nước hợp lệ bằng seed riêng của ván và số thứ tự action. Mỗi nước đã chọn được ghi lại trong một lần CAS. Nước tự đi xử ngay khi đến lượt. Khi hết nước, xử mate theo nguồn chiếu v1 hoặc pat. Pat Vua tự đi cộng đúng +10 cho mỗi người còn điều khiển ghế, rồi loại Vua. |
| FFA chung cuộc | Khi chỉ còn một ghế do người điều khiển, mỗi Vua tự đi còn sống cho ghế đó +20. Vẫn xếp theo tổng ledger, đồng điểm đồng hạng. Chưa bật nhánh +40. Bắt hoặc mate Vua tự đi dùng +20 của v1. |
| Teams hết giờ | Đội đối diện thắng ngay cả khi người hết giờ chưa đi nước đầu. Quân ghế hết giờ chuyển xám và không sinh nước tự đi. Mate/pat theo Teams v1. |
| Kết nối | Tab đóng và mất mạng để đồng hồ tiếp tục. Backend thu các deadline đã qua khi nhận request tiếp theo, tính các mốc từ hạn cũ, không từ thời điểm kết nối lại. Ván vẫn chốt ở đúng hạn dù cả bốn tab rời mạng. |

Chess.com xác nhận Vua FFA của ghế hết giờ tự đi, chia +10 khi pat Vua đó, và thua theo đội nếu một thành viên Teams hết giờ. `UNVERIFIED` gồm cách chọn ngẫu nhiên chính xác, xử lý quân xám cùng phe, ghi điểm cho Vua tự đi bắt quân sống và ngưỡng +40. Chess.com có ngoại lệ hủy mở đầu và thời gian reconnect riêng theo preset. iChess dùng đồng hồ đã chọn suốt ván và bỏ thao tác Resign/Claim Win. Những chi tiết Offline còn thiếu bằng chứng nằm trong bảng Rule Lock. [Chess Terms](https://www.chess.com/terms/4-player-chess) · [Help Center 4PC](https://support.chess.com/en/articles/8614233-4-player-chess-4pc) · [Khóa luật Offline](RULE_LOCK.md)

## Phòng và đồng bộ

- Một mã sáu chữ số được phân giải trong namespace `4PC`. Link dùng `?4pcRoom=123456`. Có thể nhập mã hoặc `4PC-123456` trong modal 4PC. Mã trùng với Standard hoặc Song Vương được phân theo tuyến đã chọn.
- Mỗi ghế có token thiết bị ngẫu nhiên, chỉ lưu bản băm trong phòng. Token được gửi tới Edge qua HTTPS. View chỉ trả tên và trạng thái nhận biết ghế. Sẵn sàng đủ bốn người thì server tạo ván mới. Ghế phòng chờ có lease hai phút và heartbeat 30 giây. Rời tab đang chơi chưa phải bỏ ván, rời phòng chờ giải phóng ghế.
- Lượt đi mang revision, ID ván và ID thao tác. CAS giữ lượt đã xác nhận, ghép các lần sẵn sàng đồng thời trong cùng ván. Gửi lại ID cũ hoặc callback lạc revision không ghi lần thứ hai. Tái đấu cần bốn ghế đồng ý, dùng ID ván mới, cùng ghế và time control.
- Client poll mỗi giây khi đang chơi, 2,3 giây ở lobby hoặc đã kết thúc. Read nhanh chỉ truyền revision/ghế/thời gian nếu người gọi vẫn thuộc phòng, revision khớp và đồng hồ chưa đến hạn. Khi có thay đổi, mỗi client nhận các action kể từ ply đã biết. PostgreSQL giữ snapshot/ledger và log. Theme, xoay bàn và annotation ở storage/UI thiết bị.
- Các phòng QA không chứa dữ liệu người dùng thật. Bản Production có TTL 24 giờ sau lần ghi cuối cho dữ liệu bàn. Bản ghi đã đưa vào History/Copy nằm trên thiết bị.

## Audit, đóng tuyến và rollback

1. Chạy `online/schema-audit.sql` bằng quyền đọc Production trước migration. Kiểm không có object trùng và lưu định nghĩa băm/grants của Standard/Song Vương, trạng thái Pages, Edge và commit hiện hành. Audit chỉ đọc catalog.
2. Migration thêm schema riêng `four_player_internal`, bảng `rooms` / `admission`, một helper nội bộ và năm RPC `public.four_player_room_*`. Chỉ `service_role` có quyền gọi RPC. Edge `four-player-online` kiểm key trình duyệt, CORS, kích thước request, quyền token và lượt đi; key server nằm trong môi trường Edge. Tạo phòng giới hạn 120 lượt nhập mỗi phút theo bảng admission. Các quyền dùng mẫu invoker với grants riêng. [Supabase API security](https://supabase.com/docs/guides/api/securing-your-api) · [Edge configuration](https://supabase.com/docs/guides/functions/function-configuration)
3. Kiểm Cổng 1 trước khi chạy migration. Sau migration so snapshot catalog, kiểm anon/authenticated bị từ chối RPC 4PC và xác minh Edge tại project đã chỉ định. Cho phép website thử dùng cấu hình QA riêng trước khi bật `IChessFourPlayerRelease` và push.
4. Nếu cần dừng mở phòng mới, đặt `FOUR_PLAYER_ACCEPT_NEW_ROOMS=false` trên Edge 4PC. Nếu lỗi nghiêm trọng cần dừng cả tuyến, tắt cờ website và chạy `online/rollback.sql` để thu hồi quyền gọi năm RPC. Bảng, dữ liệu và biên bản được giữ lại. Phục hồi qua các GRANT trong migration sau khi xác định nguyên nhân. Khi đã phát hành, hoàn tác riêng commit 4PC hoặc revert các hunk liên quan sau khi đối chiếu main mới.
5. So lại catalog và chạy hồi quy Standard/Song Vương. Bản đã lưu vẫn đọc qua Replay v1 khi bộ đọc được phục vụ.
