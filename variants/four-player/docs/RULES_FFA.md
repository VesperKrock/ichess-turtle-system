# Cờ vua 4 người · Free-for-All

Offline Gameplay dùng `ichess-4pc-offline/1`. [Khóa luật v1](RULE_LOCK.md#đối-chiếu-rule-lock--bot-hardening) phân biệt nguồn xác minh được với từng chi tiết `UNVERIFIED` về en passant, chiếu, điểm pat/mate, hòa và thưởng cuối ván. Phần Foundation bên dưới lưu bối cảnh và các trường hợp Online đang ở mức contract.

Đặc tả để duyệt Foundation. “Xác nhận” chỉ dùng cho nội dung nguồn nêu rõ. “Đề xuất iChess” là lựa chọn thiết kế. “Cần fixture đối chứng” đánh dấu hành vi chưa thể gọi là tương thích Chess.com. Khóa phiên bản ruleset sau khi duyệt các fixture.

## Bàn và thứ tự lượt

Hệ tọa độ nhìn từ Đỏ. Cột a–n tăng sang phải, hàng 1–14 tăng từ dưới lên. Bốn góc 3×3 bị khuyết. Một ô hợp lệ nếu cột thuộc d–k hoặc hàng thuộc 4–11, tổng cộng 160 ô. Chỉ phép biến đổi hiển thị được xoay. Hệ hướng logic và ghế giữ cố định.

| Ghế theo lượt | Gốc bàn | Hướng Tốt tiến | Hàng Tốt đầu | Phong FFA | Phong Teams | Vua / Hậu |
| --- | --- | --- | --- | --- | --- | --- |
| Đỏ | Dưới | tăng hàng | d2–k2 | hàng 8 | hàng 11 | h1 / g1 |
| Xanh dương | Trái | tăng cột | b4–b11 | cột h | cột k | a8 / a7 |
| Vàng | Trên | giảm hàng | d13–k13 | hàng 7 | hàng 4 | g14 / h14 |
| Xanh lá | Phải | giảm cột | m4–m11 | cột g | cột d | n7 / n8 |

Hậu và Vua theo thế hiện đại dùng trong preview. Hàng Đỏ d1–k1 đọc Xe, Mã, Tượng, Hậu, Vua, Tượng, Mã, Xe. Hàng Vàng d14–k14 đổi chỗ Hậu/Vua so với Đỏ. Đọc cột a và n từ hàng 11 xuống 4, cột a có thứ tự Vua rồi Hậu, cột n có Hậu rồi Vua. Tài liệu chính mô tả bàn chuẩn. Hai bản chép FEN4 khớp tọa độ và đội hình. Cần lưu thêm FEN4 xuất trực tiếp từ preset hiện hành để khóa tên preset và quyền nhập thành của fixture chính thức. [Chess Terms](https://www.chess.com/terms/4-player-chess) · [Bản chép FEN4 cộng đồng Chess.com](https://www.chess.com/blog/AdamRaichu/4-player-chess-fen) · [FEN4 trên Wikibooks](https://en.wikibooks.org/wiki/Four-Player_Chess/Notation#Starting_position)

## Đối chiếu luật

| Quy tắc | Đặc tả / trạng thái | Nguồn |
| --- | --- | --- |
| Thứ tự | Xác nhận Đỏ → Xanh dương → Vàng → Xanh lá. Người bị loại và Vua chết không nhận lượt. Vua tự đi giữ vị trí ghế trong vòng theo thiết kế iChess, cần đối chứng lịch lượt thực tế. | [Help Center 4PC](https://support.chess.com/en/articles/8614233-4-player-chess-4pc) |
| Xe, Tượng, Hậu, Mã, Vua | Hình học chuẩn trên mặt nạ 160 ô. Xe theo trục, Tượng theo chéo, Hậu theo cả hai, Mã nhảy chữ L, Vua đi một ô. Xe/Tượng/Hậu dừng ở vật cản hoặc mép khuyết. Có thể bắt quân đối phương ở đích. Không đi vào ô khuyết hoặc ô có quân mình. Tình huống bắt Vua được xử lý riêng. | [Chess Terms 4PC](https://www.chess.com/terms/4-player-chess) · [Cách quân cờ di chuyển](https://www.chess.com/learn-how-to-play-chess) |
| Tốt | Tiến một ô trống dọc `forward`. Hai ô ở hàng nhà khi chưa đi và cả hai ô trống. Bắt một ô theo `forward ± perpendicular`, trong bàn hợp lệ. Bốn hướng tính theo ghế. Tự thành Hậu có giá bắt 1 ở hàng 8 tương đối, kể cả nước phong bằng bắt quân. | [Chess Terms 4PC](https://www.chess.com/terms/4-player-chess#rules-of-standard-free-for-all-4-player-chess) · [Hình học Tốt](https://www.chess.com/terms/chess-pawn) |
| Nhập thành | Có bằng chứng quyền hai cánh trong FEN4. Đề xuất dùng cặp Vua/Xe gốc và trục hàng nhà của ghế. Cần fixture đích hai cánh của cả 4 ghế, quyền mất khi Vua/Xe đã đi hoặc Xe gốc bị bắt, ô đi qua bị phe khác chiếu. | [FEN4](https://www.chess.com/blog/AdamRaichu/4-player-chess-fen) · [Hướng dẫn 4PC](https://www.chess.com/article/view/club-of-the-month-four-player-chess?page=2) |
| En passant | Chính sách preset hiện hành chưa xác nhận. Ví dụ cộng đồng có trường en passant trong thế tùy biến, chưa đủ để kết luận thời hạn theo lượt, hướng bắt của hai ghế vuông góc hoặc tương tác phong. Cần fixture có/không có quyền và phơi Vua sau khi bỏ Tốt bị bắt. | [FEN thế tùy biến](https://www.chess.com/forum/view/general/i-need-your-help-for-4-player-chess) |
| Kiểm soát và ghim | Đề xuất iChess lưu bản đồ tấn công từng phe và danh sách nguồn chiếu. Kiểm hợp của ba phe địch sau khi giả lập nước, gồm tấn công của Vua sống và đường mở sau bắt. Quân bị ghim được tách khỏi danh sách nước hợp lệ. Cách quân ghim kiểm soát ô Vua, ghim chéo bởi phe thứ ba và cạnh tranh với quyền bắt Vua cần fixture 4PC. | [Tactical guide 4PC](https://www.chess.com/article/view/club-of-the-month-four-player-chess) · [Quân ghim trong cờ chuẩn, chỉ dùng đối chiếu](https://www.chess.com/article/view/the-most-misunderstood-chess-rules) |
| Chiếu và thoát chiếu | Ghế đến lượt phải thoát khỏi mọi nguồn chiếu, bằng dời Vua, chặn hoặc bắt quân chiếu khi hợp lệ. Kiểm tra vị trí hiện tại ở đầu lượt ghế bị chiếu. Một phe trung gian có thể gỡ đường chiếu hoặc làm xuất hiện nguồn khác. Tài liệu cộng đồng ủng hộ xử theo lượt trong FFA, còn Help Center chỉ ghi rõ mốc này ở Teams. Cần fixture bỏ/giữ thế bí và bắt Vua trước lượt nạn nhân. | [Help Center 4PC](https://support.chess.com/en/articles/8614233-4-player-chess-4pc) · [Hướng dẫn FFA của CLB](https://www.chess.com/clubs/forum/view/beginner-tips-and-fundamentals) |
| Bắt Vua và loại | Xác nhận FFA có tình huống bắt Vua. Bài CLB nêu ví dụ phe A mở đường cho quân B chiếu Vua C. Cần đối chứng điều kiện được bắt, người được điểm khi nhiều phe chiếu và có thể cướp cơ hội +20 trước lượt C. Không dùng bộ luật Standard để loại trường hợp này. | [Help Center 4PC](https://support.chess.com/en/articles/8614233-4-player-chess-4pc) · [Bài CLB 4PC](https://www.chess.com/article/view/club-of-the-month-four-player-chess) |
| Quân xám | Xác nhận khi chiếu bí hoặc stalemate, toàn quân ngừng hoạt động và bắt quân xám được 0. Thiết kế iChess giữ vật cản trên bàn, quân xám không tấn công hoặc giữ ô. Quân có thể bắt quân xám chiếm đích nếu nước hợp lệ. Quy tắc vật cản có nguồn phụ, cần fixture xác nhận đường trượt và Vua ăn quân xám. | [Chess Terms 4PC](https://www.chess.com/terms/4-player-chess) · [Minh họa luật FFA cộng đồng](https://www.youtube.com/watch?v=poBJpzGVLXg) |
| Stalemate | Ghế đến lượt không có nước hợp lệ và Vua không bị chiếu. Help Center xác nhận +20 cho người tự pat. Chess Terms còn ghi +10 mỗi người còn chơi khi stalemate đối thủ, giải thích cụ thể +10 cho Vua tự đi. Chưa rõ đối tượng nhận ở pat của người còn chơi do đối thủ gây ra và trường hợp chỉ còn 2 ghế. Tách nguyên nhân, không cộng cả hai cơ chế cho cùng sự kiện. | [Help Center 4PC](https://support.chess.com/en/articles/8614233-4-player-chess-4pc) · [Chess Terms 4PC](https://www.chess.com/terms/4-player-chess) |
| Hòa theo luật | Xác nhận lặp ba lần, không đủ lực chiếu bí hoặc 50-move, +10 cho mỗi người còn chơi. Cần đối chứng số nửa nước thực tế, cách tính khi ghế bị rút hoặc Vua tự đi, reset, điều kiện thiếu lực đa phe và thứ tự ưu tiên khi cùng lúc có kết thúc khác. Đề xuất lưu bộ đếm nước và key thế có lượt, quyền đặc biệt, trạng thái quân/Vua. | [Help Center 4PC](https://support.chess.com/en/articles/8614233-4-player-chess-4pc) · [Chess Terms 4PC](https://www.chess.com/terms/4-player-chess) |
| Chung cuộc | Xác nhận kết thúc khi 3 người bị loại. Đội hình còn trụ có thưởng cho Vua đối phương còn sống. Xếp hạng theo tổng điểm, kể cả điểm đã khóa của người bị loại. Chess.com có Claim Win qua bỏ cuộc khi còn 2 người và dẫn ≥21. iChess bỏ nút Resign theo phạm vi yêu cầu, đề xuất bỏ Claim Win cùng lượt triển khai đầu. Cần chốt phân hạng khi bằng điểm và điều kiện +40. | [Help Center 4PC](https://support.chess.com/en/articles/8614233-4-player-chess-4pc) · [Chess Terms 4PC](https://www.chess.com/terms/4-player-chess) |
| Hợp tác nhất thời | Chess.com phân biệt phối hợp nảy sinh trong ván với thỏa thuận trước hoặc chỉ đạo nhau. Bot iChess độc lập theo ghế, có thể cùng chọn gây sức ép khi đó là lựa chọn tốt cho từng ghế. | [Help Center về phối hợp FFA](https://support.chess.com/en/articles/8659170-two-players-in-4-player-chess-ffa-teamed-up-on-me-isn-t-that-against-the-rules) |

## Điểm và sổ điểm

| Mã lý do | Điểm | Người nhận và thời điểm |
| --- | --- | --- |
| `capture` | Tốt 1, Hậu phong 1, Mã 3, Tượng 5, Xe 5, Hậu gốc 9, Vua chính sống 20, Vua phụ 3, quân xám 0 | Ghế bắt quân sau nước được chấp nhận. Tính theo danh tính quân bị bắt trước khi xóa. Vua phụ được tài liệu biến thể liệt kê, setup này chỉ có Vua chính. |
| `multiCheck` | 2 Vua bằng Hậu +1, quân khác +5. 3 Vua bằng Hậu +5, quân khác +20. Một Vua hoặc hai đường chiếu cùng một Vua +0. | Ghế tạo multi-check, tối đa một mục mỗi nước. Đối chiếu tấn công phát hiện, nhiều nguồn hỗn hợp, Vua tự đi và Vua đã bị bắt trước khi chấm. |
| `mate` | +20 | Ghế được quy công tại lúc xử chiếu bí, kể cả Vua tự đi. Trường hợp nhiều ứng viên cần fixture. Nếu Vua đã bị bắt và nhận mục `capture`, không sinh thêm điểm loại cho cùng Vua. |
| `selfStalemate` | +20 | Ghế tự pat và tại lúc bị xử pat. Phân biệt với pat Vua tự đi. |
| `autoKingStalemate` | +10/người còn chơi theo Chess Terms | Tạo một mục mỗi người còn chơi ở thời điểm pat. Help Center ghi chia điểm. Với 2 người còn chơi, hai cách diễn đạt khớp +10/+10. Cần kiểm khi còn 3 người và pat do đối thủ gây ra với Vua người chơi. |
| `drawAward` | +10 mỗi ghế còn chơi | Tại lúc kết thúc do lặp, 50-move hoặc thiếu lực, mỗi ghế một mục cho toàn ván. |
| `survivorAward` | +20 hoặc +40 mỗi Vua còn sống, trừ Vua mình | Ghế cuối cùng còn quyền chơi, ở pha kết thúc sau loại thứ ba. Help Center nêu hai mức nhưng chưa giải thích ngưỡng +40, cần fixture xác nhận. Không tính lại Vua đã được xử chiếu bí/bắt. |

Giá trị và trường hợp đặc biệt đối chiếu hai nguồn chính. Không lấy giá trị quân Standard. [Help Center 4PC](https://support.chess.com/en/articles/8614233-4-player-chess-4pc) · [Chess Terms 4PC](https://www.chess.com/terms/4-player-chess)

Đề xuất mục nhật ký bất biến `{ gameId, eventSeq, id, trigger, reason, recipientSeat, subjectPieceId, kingLifeId, points, ruleVersion }`. Đối tượng mục tiêu gồm loại, phe và trạng thái trước sự kiện. Mỗi nước được xác nhận sinh chuỗi sự kiện theo thứ tự `move → capture/promote → checks → resolveTurn → terminal`. Cùng một nước có thể sinh điểm bắt thường và multi-check nếu có đủ điều kiện của cả hai. Snapshot điểm được cộng từ sổ, lưu cùng revision với nước và trạng thái ghế.

- Khóa bắt theo `gameId + moveId + capturedPieceId`. Khóa multi-check theo `gameId + moveId`. Dùng tập Vua duy nhất.
- Theo dõi một kết quả cho mỗi `kingLifeId` khi bắt, chiếu bí, pat hoặc nhận thưởng cuối. Một Vua tự đi vẫn là cùng Vua chính đã có trước timeout, timeout chỉ đổi người điều khiển. Điểm chia pat dùng thêm ghế nhận để không triệt tiêu các mục hợp lệ.
- Điểm kết thúc hòa có khóa `gameId + terminalId + reason + recipient`. Kết thúc đã xác nhận là bất biến. Retry cùng `actionId` trả revision cũ. Replay/Undo dựng lại sổ theo nhánh sự kiện đang xem. Trình duyệt không tự ghi điểm từ ACK lần hai hoặc render lại.

Ví dụ Xanh dương bắt một Tượng sống và dùng quân khác Hậu chiếu đồng thời Đỏ và Xanh lá. Cùng một nước sinh đúng +5 bắt Tượng và +5 multi-check cho Xanh dương. Nếu đến lượt Đỏ đã được cứu, không sinh điểm mate của Đỏ. Nếu Xanh lá bị bắt Vua hợp lệ trước khi xử mate, chỉ có một khoản +20 theo cơ chế kết thúc của Vua đó.

## Ghế, timeout và Vua tự đi

| Tình huống | Chính sách iChess đề xuất / xác nhận |
| --- | --- |
| Cùng máy | Không đồng hồ và không Resign. Chiếu bí/pat loại người theo FFA. Toàn quân xám, ghế bị bỏ qua, điểm đã ghi được giữ. |
| Online | Bốn người thật, bốn đồng hồ, không Resign. Mất kết nối được kết nối lại và thời gian lượt vẫn trôi. Chess.com nêu cửa sổ 60 giây. iChess cần chốt dùng đồng hồ bàn hay hạn reconnect 60 giây độc lập. |
| Hết giờ sớm | Chess.com Help Center mô tả hủy trước khi mọi người đã đi ít nhất 3 nước. Bản chép lịch sử có thêm điều kiện chưa có điểm và người hết giờ không bị chiếu. Chưa chốt ngưỡng iChess và ưu tiên so với phán quyết quân cờ. Sau khi ngưỡng được xác định, case hủy kết thúc trước khi tạo Vua tự đi. |
| Hết giờ sau ngưỡng | Chess.com xác nhận cả quân đoàn xám trừ Vua chính còn sống và di chuyển ngẫu nhiên. iChess giữ lượt tự động theo ghế. Server lấy mẫu từ danh sách nước hợp lệ đã sắp xếp và lưu nước chọn cùng log để Replay dùng lại kết quả. Không tạo Bot thay người. |
| Giới hạn Vua tự đi | Ràng buộc iChess theo yêu cầu. Kiểm Vua sống và bản đồ ô địch sau dời/bắt. Cấm vào ô khuyết, ô bị bất kỳ phe sống nào khống chế và nước bắt trái luật, kể cả ăn quân đang được bảo vệ. Quân xám chắn đường nhưng bản thân không bảo vệ. Đề xuất cho bắt quân xám ở đích nếu an toàn và không tính điểm. Việc có bắt quân sống, có ghi điểm cho ghế hết giờ và phân phối ngẫu nhiên của Chess.com chưa xác nhận. |
| Không còn nước của Vua tự đi | Nếu vẫn bị chiếu thì xử mate, nếu không thì xử pat. Sau đó Vua xám hoặc bị xóa theo loại sự kiện bắt/bí, và ghế được bỏ qua. Xác nhận tổng quát từ Chess.com, cần fixture số người nhận/chia điểm và khóa không cộng trùng. |

[Help Center 4PC](https://support.chess.com/en/articles/8614233-4-player-chess-4pc) · [Chess Terms 4PC](https://www.chess.com/terms/4-player-chess) · [Bản chép lịch sử luật](https://www.chess.com/forum/view/chess-variants/variants-23)

## Fixture bắt buộc trước Gameplay

| Nhóm | Ca cần chạy và quan sát |
| --- | --- |
| Hình học | 160/36, đủ 64 quân Modern, kiểm chéo 4 Vua/Hậu, bước hai bị chắn, bắt hai chéo mỗi hướng, Mã qua góc tới ô hợp lệ và Xe/Tượng không đi xuyên lỗ. |
| Chiếu | Một Vua hai đường chiếu, hai/ba Vua cùng bị chiếu bằng Hậu và bằng quân khác, chiếu mở và hỗn hợp, ghim bởi bên thứ ba, Vua định bắt quân được hai phe bảo vệ. |
| Thứ tự | Thế mate được gỡ bởi phe đi xen, hai Vua cùng bị đe dọa nhưng chỉ ghế tới lượt bị xử, bắt Vua trước lượt nạn nhân, hai phe có công mate. |
| Điểm | Bắt đủ loại sống và xám, Hậu phong 1 so với Hậu gốc 9, Hậu phong cho multi-check, sổ điểm bằng replay, gửi lại cùng action, ACK/poll đan xen, game kết thúc và gọi lại terminal. |
| Loại và hòa | Pat thường, tự pat, chỉ còn 2 người, lặp 3 lần với cùng bàn nhưng khác lượt/quyền, đếm 50-move có ghế mất lượt, thiếu lực có vật cản xám, bằng điểm, thưởng Vua sống +20/+40. |
| Timeout | Timeout trước và sau ngưỡng hủy, reconnect sau hết giờ, Vua đi qua quyền kiểm soát của hai phe, bắt quân xám, bị Vua đối địch chặn, không còn nước trong/out of check, hai Vua tự đi, kết thúc khi chỉ còn một người. |
| Phong | FFA vào hàng 8 bằng nước tiến và bắt, cả 4 hướng, không hiện hộp chọn. Vòng đời ID và giá trị sống của Hậu phong đúng sau F5 và phát lại. |
