# 3PC R3 · Kiến trúc Online

Phòng dùng namespace `public.three_player_rooms` và Edge `three-player-online`. Trình duyệt gửi intent, mã phòng 6 ký tự, revision và action ID. Server thực thi engine `green-3pc-local-v2`, ghi atomically bằng PostgreSQL compare-and-swap và chỉ trả trường công khai. Phòng giữ ruleset cố định xuyên suốt ván và các lần tái đấu trong phòng. Quy tắc Local, board ID và dữ liệu R1 giữ tương thích.

| Thành phần | Hợp đồng |
| --- | --- |
| Phòng | Tạo, xem, nhận ghế trống, Ready, chủ phòng bắt đầu sau khi đủ ba ghế. Rời sảnh giải phóng ghế và chuyển chủ nếu cần. |
| Quyền ghế | Trình duyệt sinh capability 256 bit, gửi ở header riêng. Database giữ SHA-256. Mã mời và payload Replay không chứa capability hoặc hash. |
| Revision | Nước đi, bỏ cuộc và yêu cầu hòa phải khớp revision. Nhận ghế/Ready cùng sảnh và phiếu tái đấu cùng match ID có thể gộp với tối đa bốn lần CAS. Retry một action đã nhận được trả snapshot hiện tại. |
| Đồng hồ | Server lưu thời điểm bắt đầu lượt và ba số dư. Chỉ ghế đang đi bị trừ. Nước quân được chấp nhận nhận increment. Rớt mạng giữ quyền ghế, máy chủ tiếp tục tính giờ. |
| Lịch sử | Mở đầu đã xác minh, intent nước đi và sự kiện phán quyết. Replay dựng lại bằng engine cùng phiên bản. Sảnh giữ ván hiện tại và một ván trước, sau đồng thuận tái đấu. |
| Snapshot | Payload mới áp dụng theo revision. Phát âm nước mới khi nhận đúng một ply mới trong phiên đang kết nối. Nạp lại, xem Replay và khôi phục từ mất mạng dùng snapshot yên lặng. |
| Đồng bộ | Bản local poll mỗi 1,25 giây từ backend thật. Supabase Broadcast là gợi ý revision tùy chọn. Mọi client đọc lại trạng thái chính thức qua Edge. |

## Phán quyết Online

- First Checkmate có ba phe. Hết giờ hoặc xác nhận bỏ cuộc ghi người thua 0 điểm và hai người hòa kỹ thuật, mỗi người 0,5 điểm. Ván kết thúc.
- Last Survivor. Hết giờ hoặc xác nhận bỏ cuộc đóng băng quân phe đó, dừng đồng hồ, thu quyền nhập thành và lọc en passant. Ghế còn sống tiếp tục. Khi chỉ còn một ghế, ghế đó thắng. Nếu phán quyết xảy ra ngoài lượt, thời gian đang chạy của ghế hiện hành được hạch toán và ghế đó giữ lượt.
- Mất mạng giữ nguyên khả năng reconnect bằng token trình duyệt. Timeout đến trước thao tác xếp trước theo thời gian server. CAS chỉ cho một kết quả.
- Yêu cầu hòa lặp ba lần và 50 vòng dùng engine. Hòa theo thỏa thuận cần mọi phe còn sống bỏ phiếu, và phiếu hết hiệu lực sau nước đi mới. Ghế Bot hiện chỉ có thể tự yêu cầu hòa theo engine. Phe đã loại không biểu quyết.
- Phán quyết trước lượt R1.1, checkmate, stalemate và thiếu lực giữ đúng quy tắc Local. Snapshot nhập có hai Vua đích bị từ chối. Server chỉ nhận từ ô/đến ô/phong cấp từ người chơi.

## Bot server

Job server đọc phòng đến hạn, giữ lease 5 giây theo revision và ghi bằng CAS có lease ID. Mỗi tick nhận tối đa hai phòng. Tìm kiếm dùng evaluator R2 Vừa với giới hạn 90 ms và 95 node mỗi lượt. Nếu tìm kiếm lỗi, engine sinh một nước dự phòng hợp lệ. Nếu không sinh được nước, phòng dừng để kiểm tra. Giữ link và biên bản để đối chiếu, rồi dùng Phòng khác nếu cần bắt đầu ván mới. Lease hết hạn cho tiến trình khác thu hồi khi job chết. Một revision có tối đa ba lần giữ lease để tìm nước. Khi hết các lần này, lịch chỉ còn thử ghi trạng thái tạm dừng hoặc phán quyết hết giờ. Khi ván đã kết thúc, phòng không còn đến hạn. Loopback dùng timer trên server. Supabase có script cron và pg_net tùy chọn riêng cho 3PC.

[Edge runtime limits](https://supabase.com/docs/guides/functions/limits) · [Supabase Cron](https://supabase.com/docs/guides/cron) · [Supabase Broadcast](https://supabase.com/docs/guides/realtime/broadcast)
