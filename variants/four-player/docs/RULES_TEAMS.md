# Cờ vua 4 người · Teams 2v2

Offline Gameplay dùng `ichess-4pc-offline/1`. Help Center xác nhận xử mate khi đến lượt Vua bị chiếu và hòa khi pat. [Khóa luật v1](RULE_LOCK.md#đối-chiếu-rule-lock--bot-hardening) ghi các chi tiết `UNVERIFIED` về en passant, quân ghim, quyền bắt Vua và điều kiện hòa khác. Biên bản Teams lịch sử #519084 được kiểm đủ 28 ply.

Teams dùng hình học, Modern và thứ tự Đỏ → Xanh dương → Vàng → Xanh lá trong [FFA](RULES_FFA.md). Ghế đối diện cùng đội. Đội A là Đỏ và Vàng. Đội B là Xanh dương và Xanh lá. Thành viên là quan hệ cố định theo ghế, kể cả khi đổi thiết bị, tên hiển thị, Bot hoặc theme.

| Quy tắc | Đối chiếu và quyết định thiết kế | Nguồn |
| --- | --- | --- |
| Quân đồng đội | Xác nhận không được bắt quân đồng đội. Quân hai đội chặn đường trượt theo hình học. Đề xuất bản đồ tấn công của mỗi Vua chỉ coi hai ghế đội kia là địch. Nước của đồng đội có thể cứu Vua trước lượt bị chiếu. Cần fixture đồng đội làm lộ Vua và ghim bởi ghế thứ ba. | [Help Center 4PC](https://support.chess.com/en/articles/8614233-4-player-chess-4pc) · [Chess Terms 4PC](https://www.chess.com/terms/4-player-chess#rules-of-standard-teams-4-player-chess) |
| Phong cấp | Xác nhận ở hàng 11 tương đối và có underpromotion. Đề xuất menu Hậu, Xe, Tượng, Mã cho preset standard. Cần đối chứng danh sách menu, nhập thành và en passant của preset hiện hành. Phong bằng bắt giữ quyền chọn. | [Help Center 4PC](https://support.chess.com/en/articles/8614233-4-player-chess-4pc) · [Chess Terms 4PC](https://www.chess.com/terms/4-player-chess) |
| Chiếu bí | Xác nhận chỉ xử khi đến lượt người bị chiếu bí. Đội đầu tiên chiếu bí một đối thủ thắng. Người đồng đội hoặc phe đi xen có thể hóa giải thế trước lượt. Nếu một Vua bị bí sau khi giải quyết nước xen, dừng tại phán quyết đầu tiên theo thứ tự ghế. Cần fixture quyền bắt trực tiếp Vua thuộc Teams khi có chiếu mở trước lượt. | [Chess Terms 4PC](https://www.chess.com/terms/4-player-chess) · [Help Center 4PC](https://support.chess.com/en/articles/8614233-4-player-chess-4pc) |
| Pat | Xác nhận hòa ngay khi đến lượt ghế bị pat. Điểm và quân đã bắt chỉ dùng thông tin hiển thị, không quyết định thắng. Preview chỉ hiển thị quân đã bắt, không ghi cột điểm Teams. | [Help Center 4PC](https://support.chess.com/en/articles/8614233-4-player-chess-4pc) |
| Lặp, 50-move, thiếu lực | Trang Help Center nêu hệ thưởng theo ba lý do trong phần FFA, chưa xác nhận các ngưỡng và ưu tiên tương đương của Teams. Đề xuất chia sẻ cơ chế đếm, cấu hình điều kiện hòa và các kiểu thiếu lực bằng fixture riêng, không áp thưởng FFA. | [Help Center 4PC](https://support.chess.com/en/articles/8614233-4-player-chess-4pc) |
| Online timeout | Chess Terms xác nhận đội đối phương thắng khi một thành viên hết giờ. Help Center nêu ngoại lệ ở nước đầu là hủy và reconnect trong 60 giây. iChess có 4 đồng hồ, không Resign. Chốt ngoại lệ hủy ở nước đầu và hạn reconnect độc lập trước Online. Kết thúc Teams ngay theo phán quyết, không có Vua tự đi. | [Chess Terms 4PC](https://www.chess.com/terms/4-player-chess) · [Help Center 4PC](https://support.chess.com/en/articles/8614233-4-player-chess-4pc) |
| Offline và loại | Cùng máy không đồng hồ và không Resign. Khi kết thúc vì bí, UI có thể làm xám quân của ghế bị bí và cho xem lại trạng thái cuối. Ván kết thúc trước khi có nước tiếp theo. Chủ sở hữu yêu cầu làm xám quân bị loại, cách tô trạng thái cuối Teams là trình bày iChess. | [Help Center 4PC](https://support.chess.com/en/articles/8614233-4-player-chess-4pc) |
| Chú thích | Chess.com chia sẻ mũi tên với đồng đội. iChess giữ chú thích trên thiết bị, kể cả Teams. Vị trí, đồng hồ và kết quả có contract riêng. | [Help Center 4PC](https://support.chess.com/en/articles/8614233-4-player-chess-4pc) |

## Fixture Teams

- Dựng vị trí quân đồng đội cạnh và chắn Xe/Tượng, cấm nước bắt, ô Vua an toàn với quân đồng đội. Thử nước đồng đội dọn đường cho đối phương chiếu. So với preset Chess.com ở trường hợp Vua đồng đội đã bị chiếu.
- Có hai Vua bị đe dọa, một Vua được cứu bởi nước xen. Đổi thứ tự ghế và xác nhận chỉ xử tại lượt đúng. Ván dừng tại mate đầu tiên, không thắng theo tổng bắt quân.
- Vua bị chiếu bởi hai ghế cùng đội địch. Đi nước đỡ được một đường vẫn bất hợp lệ. Xác nhận ưu tiên mate/pat/cờ rơi khi xảy ra cùng mốc server.
- Thử phong trên đúng hàng 11 cả 4 hướng, 4 lựa chọn, có bắt và không bắt. Thoát hộp phong không gây ghi nước, clock Online thuộc ghế đang đi.
- Thử hòa pat và các fixture lặp/50-move/thiếu lực sau khi xác nhận. Thử timeout nước đầu, ở giữa ván, reconnect trước/đúng/sau hạn. Timeout thắng theo cả đội, không được sinh nước tự động.
- Thử ghế 2 người + 2 Bot chia mỗi đội một người, và hai người cùng đội. Hoán Bot không đổi đội. Replay lưu cả bốn ghế và đúng phán quyết Teams.
