# Nhật ký quyết định luật · 3PC R0

**Đã đối chiếu** áp dụng cho các kết luận hình học kiểm được trong R0. **Contract** là yêu cầu dữ liệu đã được xác định. **OPEN** cần Owner quyết định hoặc cần fixture vận hành ở R1.

## Khác biệt giữa các nguồn

| Chủ đề | Green Chess | Đối chiếu | Quyết định R0 |
| --- | --- | --- | --- |
| Khu và quân | Ba nửa bàn 4×8, 48 quân, ba dãy `RNBQKBNR` | Sơ đồ YMI có cùng hình bàn và số quân. Ký pháp chu vi và vị trí màu khác | **Đã đối chiếu**. Chọn các sector đối xứng và ID có tiền tố ghế. |
| Lượt | Trắng → Đỏ → Đen, ngược chiều kim đồng hồ | YMI mô tả Đỏ → Trắng → Đen, theo chiều kim đồng hồ | **Contract**. Thục → Ngô → Ngụy. |
| Di chuyển xuyên tâm | Chéo cùng màu, Mã thử hai thứ tự L và Tốt hướng về mép đối phương | Three-man Chess của Dekle dùng một số đường chéo đổi màu, Mã chỉ thử 2+1 và dùng Tốt mũi tên. Exeter có ví dụ Tốt thêm đường tiến | **Đã đối chiếu**. Các đường trong R0 dùng Green Chess. |
| Phong cấp | Dẫn chiếu phong cấp tương tự cờ chuẩn | YMI chỉ nêu Hậu. Dekle bổ sung biên xa trực diện thành hàng phong | **Contract**. Hậu, Xe, Tượng, Mã khi tới hàng 1 của khu đối phương. Thi hành và test ở R1. |
| Thời điểm kết thúc | Luật tổng quát xét người đến lượt. Nếu đã tới lượt và bị mate, kết thúc ngay. Sơ đồ minh họa cho phép phe xen kẽ giải vây trước lượt đó. Có trường hợp riêng khi người sắp đi có thể bắt Vua của phe chưa được đi | YMI mô tả người lâm thế mate bỏ lượt rồi có thể trở lại nếu phe thứ ba giải vây. Exeter cũng mô tả bỏ lượt và xét ai chiếu trước | **OPEN**. Đề xuất dùng mốc xét theo lượt của Green Chess, cộng quy tắc riêng bên dưới nếu Owner duyệt. |
| Quân sau loại | First checkmate kết thúc ván | YMI có cả tiếp quản quân và giữ quân bất động cho đến khi bị bắt | **Contract**. Last survivor giữ quân bất động, không tạo attack, vẫn chiếm và chặn ô, bắt được kể cả Vua đã bị loại. |

[Green Chess · Biến thể](https://greenchess.net/rules.php?v=three-player), [Green Chess · Luật tổng quát](https://greenchess.net/rules.php?type=three-player), [Yellow Mountain Imports](https://www.ymimports.com/pages/how-to-play-three-player-chess), [Three-man Chess của Dekle](https://en.wikipedia.org/wiki/Three-man_chess), [Exeter Chess Club](https://exeterchessclub.org.uk/sites/exeterchessclub.org.uk/files/Three%20Player%20Chess%20Rules.pdf#page=1)

## Contract trạng thái

`position.mjs` tạo snapshot `schemaVersion: 1`, `boardId: "hex96-v1"`, `rulesetId`, `turn`, `ply`, `activeSeats`, `pieces`, `castling`, `enPassant`, `lastMove`, `eliminations` và `result`. Các trường là dữ liệu thuần, tuần tự hóa được. Mỗi quân có ID cố định từ ô khai cuộc, seat và type. Key của `pieces` là ID ô hiện tại. Giữ `id` khi di chuyển hoặc đổi loại sau phong cấp.

- **Hạ gục đầu tiên thắng** (`first-checkmate`). `eliminations` có một sự kiện gồm `seat`, `creditedTo`, `checkingSeats`, `ply` và `reason`. `result` có `kind: "win"`, `winner`, `loser`, `third`, và điểm `scoreBySeat` là 1/0/0.5 theo vai trò. Thứ tự tự nhiên của danh sách `checkingSeats` thuộc topology lượt. Phe được ghi công có trường riêng.
- **Sinh tồn đến cuối cùng** (`last-survivor`). Dùng cùng sự kiện loại, bỏ ghế đó khỏi `activeSeats` và bỏ quyền nhập thành/en passant của quân đã đông cứng. Giữ quân trên ô theo chính sách ở bảng trên. `result` có `kind: "win"`, `winner`, `reason: "last-survivor"` và `placements` theo thứ tự ngược lúc loại. Trường hợp hòa dùng `kind: "draw"` cùng `reason`.
- `lastMove` của engine dự kiến lưu `from`, `to`, `seat`, `pieceId`, và tùy loại nước đi có `capturedAt`, `promotion` hoặc cặp ID cho Xe của nước nhập thành. `enPassant` có thể lưu nhiều bản ghi với `pawnId`, `pawnAt`, `through`, `offeredAtPly`, `eligibleSeats`, `expiresAfterPly`. Giá trị cụ thể phụ thuộc cửa sổ đã duyệt.
- R0 có `pseudoMoves`, `attacksBySeat`, `checkingSeats` và bộ lọc tự chiếu để Owner thử đặt quân. Vua còn hoạt động không phải đích bắt trong preview. API hợp lệ đầy đủ của R1 cần thêm lượt, nhập thành, en passant, phong cấp, terminal và adjudication chạy sau khi áp dụng nước. Replay, Bot và Online sau này nhận cùng snapshot và ID, với version luật rõ ràng trước khi ghi dữ liệu ván thật.

## Đề xuất và fixture chờ R1

Ký hiệu `WK@W-a1` là Vua Thục tại ô W-a1. Với thế rút gọn, đặt Vua Ngô tại `R-e1` và Vua Ngụy tại `B-e1` nếu không ghi vị trí khác. Fixture ở cột cuối nêu đầu vào và kết quả mong đợi của chính sách. R0 chỉ chạy các assertion di chuyển, attack và ô an toàn độc lập với phán quyết R1.

| Trạng thái | Đề xuất | Fixture |
| --- | --- | --- |
| **OPEN** · Hai phe cùng chiếu và ghi công | Khi ghế đến lượt không có nước hợp lệ và bị chiếu bởi hai phe, chọn phe chiếu có lượt sớm hơn sau nạn nhân. Người đi nước gần nhất có thể là phe thứ ba. Cùng chính sách ghi công cho cả hai mode. | Lượt Thục. `WK@W-a1, RR@W-a3, BR@W-c1, BB@W-c3`. Hai phe đang chiếu, ba ô thoát đều bị khống chế. Ngô được ghi công; nếu First checkmate thì Ngụy hạng giữa. |
| **OPEN** · Phe xen kẽ giải vây | Đánh giá mate lúc ghế nạn nhân tới lượt sau khi áp dụng nước xen kẽ hợp lệ. Khi xác nhận mate thì xử ngay theo mode. | Lượt Ngụy. `WK@W-a1, RR@W-a3, BR@W-b4, BN@W-c4`. Ngụy đi `W-c4 → W-a3` để bắt Xe và cho Thục ô thoát `W-a2`. Nếu Ngụy chỉ đi `B-e1 → B-f1`, Thục tới lượt trong thế mate của Ngô. |
| **OPEN** · Phe tới lượt có thể bắt Vua khác | Green Chess xử thắng tự động khi phe sắp đi có thể bắt Vua của phe chưa được đi. Đề xuất một lý do phán quyết riêng và xác định thứ tự ưu tiên so với xét mate ở ghế tới lượt. Cần chốt hiệu ứng trong Last survivor. | `WK@W-a1, BR@W-a4, RN@W-a2`, lượt Ngô. Nếu Mã Ngô rời đường Xe tới ô hợp lệ `W-c3`, Ngụy tới lượt với đường thẳng tới Vua Thục. First checkmate theo trường hợp đặc biệt ghi Ngụy thắng tự động; policy Last survivor còn mở. |
| **OPEN** · Stalemate ba và hai phe | First checkmate đề xuất hòa khi ghế tới lượt hết nước mà không bị chiếu. Last survivor đề xuất bỏ lượt khi còn ba, xét lại sau mỗi nước; hòa nếu hết lượt cả vòng không có nước hoặc khi hai phe còn lại rơi vào stalemate. | Lượt Thục. `WK@W-a1, RQ@W-b3` phủ a2/b1/b2 mà không chiếu a1. Chạy ở ba ghế cho cả hai mode và ở hai ghế trong Last survivor. |
| **OPEN** · Lặp thế và không đủ quân | Đề xuất xét lặp khi vị trí, lượt, ghế sống, quân đông cứng, các quyền nhập thành/en passant lặp lại. Chốt mốc claim/auto riêng. Dùng kiểm tra dead position thận trọng vì quân đông cứng có thể tạo lồng. Nguồn Green Chess nêu 50 vòng cho luật 50 nước; cách đếm khi có phe bị loại cần chốt. | Lặp đủ ba lần với cùng quân nhưng lượt hoặc quyền EP khác phải tính là thế khác. Ba Vua trống và một thế hai Vua có vật cản cố định cần đánh giá riêng trước khi mở hòa tự động. |
| **OPEN** · En passant qua hai lượt đối thủ | Đề xuất thử cửa sổ một ply toàn cục, theo cách đọc trực tiếp quy tắc Green Chess “nước kế tiếp”. Cửa sổ mỗi đối thủ một cơ hội sẽ là lựa chọn riêng nếu Owner muốn. Kiểm tra ô đi qua trống, Tốt đích vẫn còn hoạt động và bắt không làm lộ Vua. | Tốt Thục `W-b2 → W-b4` đi qua `W-b3`, Tốt Ngô `W-a4` và Tốt Ngụy `W-c4`. Cả hai hình học đều ăn được ô W-b3. Ngô được bắt ngay. Nếu Ngô đi nước khác, Ngụy hết quyền theo đề xuất một ply. Nếu duyệt hai lượt, kiểm lại khi Ngô bắt Tốt, chiếm W-b3 hoặc làm lộ Vua Ngụy. |
| **Contract** · Nhập thành trước hai phe | Quyền gắn với Vua và Xe gốc. Giữa hai quân phải trống. Hợp attack map của các phe sống tại ô xuất phát, ô qua và ô đến, theo occupancy của từng bước. Kiểm tra cả trường hợp Xe bị bắt hoặc từng di chuyển về lại ô cũ. | Thục có `WK@W-e1, WR@W-a1, WR@W-h1`. Phía Vua `e1→g1, h1→f1`; phía Hậu `e1→c1, a1→d1`. `RR@W-f3` chặn phía Vua và `BR@W-d3` chặn phía Hậu. Bỏ từng Xe địch để kiểm tra quyền còn lại. Xoay cả thế sang Ngô và Ngụy. |
| **Contract** · Phong cấp | Đặt lựa chọn Q/R/B/N vào move trước khi xét chiếu sau nước. | Tốt Thục `R-a2 → R-a1` và bắt phong cấp `R-a2 → R-b1`; cả hai tạo đúng bốn cách. `W-a2 → W-a3` giữ Tốt. |
| **OPEN** · Online hòa hoặc hết giờ | Đề xuất đề nghị hòa cần mọi ghế còn sống đồng ý, xử thời gian theo policy riêng của từng mode. Phải chốt người hưởng điểm khi First checkmate hết giờ, và chu kỳ loại/revision khi Last survivor hết giờ. | Ba đồng hồ, Ngô hết giờ. First checkmate cần kết quả với đủ vai trò; Last survivor đề xuất loại Ngô rồi chuyển tới ghế hợp lệ. Kiểm fixture khi Ngô là người duy nhất đồng ý hòa hoặc ván có revision hết giờ trùng nước đến. |

[Green Chess · En passant](https://greenchess.net/rules.php?item=en-passant), [Green Chess · Castling](https://greenchess.net/rules.php?item=castling)

## Áp dụng trong R1 Local

| Quy tắc | Chính sách R1 và đối chứng |
| --- | --- |
| Thời điểm xét chiếu hết | **Khóa theo nguồn.** Xét sau khi ván chuyển tới ghế đang hoạt động kế tiếp. Nếu ghế tới lượt đang bị chiếu và hết nước hợp lệ, xác nhận chiếu hết tại đó. Phe xen kẽ có thể giải vây bằng nước hợp lệ trước lượt nạn nhân. Fixture Ngụy bắt Xe tại W-a3 giải vây cho Thục. Nước chờ Ngụy dẫn đến chiếu hết của Ngô. |
| Hai đối thủ cùng chiếu | **Khóa theo nguồn.** Ghi công cho phe chiếu có lượt sớm nhất sau nạn nhân. Fixture Thục ở W-a1 ghi Ngô thắng, Thục thua, Ngụy ở giữa. |
| Vua có thể bị bắt trước lượt | **Khóa cho First Checkmate với một Vua đích.** Khi ghế sắp đi có nước có thể bắt một Vua còn hoạt động và giữ Vua mình an toàn, Green Chess ghi thắng tự động. Fixture Mã Ngô rời W-a2 cho Xe Ngụy chiếu mở. **OPEN** cho Sinh tồn và cho nhiều Vua đích trong thế nhập. Engine lưu trạng thái chờ luật, hiển thị lý do và cho phép Hoàn tác. Đề xuất xử loại rồi đông cứng quân trong Sinh tồn, ưu tiên nạn nhân có lượt kế tiếp gần nhất khi cần chọn. |
| Vua và quân bị ghim | **Khóa theo nguồn.** Attack map vẫn tính đòn của quân bị ghim. Nước của người đến lượt phải giữ Vua của người đó an toàn trước tất cả phe sống. |
| En passant | **Khóa theo nguồn.** Chỉ ghế thực sự đến lượt kế tiếp được thực hiện, trên đúng ô đi qua và chỉ khi bắt vẫn giữ Vua an toàn. Quyền hết sau nước đó. Fixture với Tốt Ngô và Ngụy cùng đánh W-b3 cho thấy cửa sổ một ply. Nếu Ngô đã bị loại, Ngụy là ghế kế tiếp. |
| Stalemate | **Áp dụng cách xét hòa của Green Chess.** Ghế tới lượt hết nước và không bị chiếu làm ván hòa cả khi còn hai phe. Đây là chính sách iChess Local của cả hai mode, thay cho đề xuất bỏ lượt thử ở R0. |
| Lặp thế và 50 vòng | **Khóa theo nguồn cho ba ghế.** Người chơi có thể yêu cầu hòa khi xuất hiện lần ba cùng quân, ghế đến lượt, các ghế còn hoạt động, quyền nhập thành và quyền en passant sử dụng được. Yêu cầu theo 50 vòng từ Green Chess đếm 150 ply khi đủ ba ghế. Với Sinh tồn, lần loại mở giai đoạn mới, bộ đếm bắt đầu lại và ngưỡng hai ghế là 100 ply. |
| Không đủ quân | **Đã kiểm cho chỉ còn Vua hoạt động.** Các quân bất động có thể chặn ô nhưng không thể tạo chiếu. **OPEN** cho một quy tắc dead-position rộng hơn. R1 chỉ tự hòa ở trường hợp bảo đảm; vị trí có Tượng/Mã còn sống tiếp tục dùng luật chiếu hết, stalemate và quyền yêu cầu hòa. |
| Phong cấp và nhập thành | **Đã chạy fixture R1.** Phong cấp Q/R/B/N ở biên đối phương. Nhập thành kiểm Vua tại ô xuất phát, ô qua và ô đến với hai attack map, đồng thời dùng ID của Xe/Vua gốc để theo dõi quyền. |
| Online | **OPEN cho R3.** Hết giờ và hòa theo đồng hồ dành cho đặc tả Online riêng. |

[Green Chess · Luật ba người](https://greenchess.net/rules.php?type=three-player) · [Quy tắc chiếu](https://greenchess.net/rules.php?item=check) · [En passant](https://greenchess.net/rules.php?item=en-passant) · [Stalemate và yêu cầu hòa](https://greenchess.net/rules.php)

API thuần `legalMoves(state)`, `playMove(state, intent)`, `checkingSeats(state, seat)`, `positionKey(state)` và `claimableDraw(state, occurrences)` dùng snapshot tuần tự hóa được với `RULE_VERSION`. Bộ session của R1 dựa trên lệnh hợp lệ và con trỏ lịch sử để áp dụng lại khi F5.

## R1.1 · Phán quyết Vua trước lượt

- **First Checkmate.** Từ trạng thái sau một nước đã được engine xác nhận, ghế kế tiếp được ghi thắng nếu có thể bắt đúng một Vua sống trước lượt của nạn nhân. Xác minh nước bắt giả định giữ Vua ghế đó an toàn. Kết quả ghi người thắng, người thua và ghế giữa. [Green Chess · phán quyết trước lượt](https://greenchess.net/rules.php?type=three-player), [Green Chess · quy tắc chiếu](https://greenchess.net/rules.php?item=check)
- **Last Survivor.** iChess áp dụng cùng điều kiện để loại và đông cứng nạn nhân. Ghế đã được ghi công tiếp tục đúng lượt, với quyền nhập thành và en passant cập nhật ở cùng frame. Vua đông cứng có thể bị bắt ở một nước sau. History và Replay hiển thị sự kiện loại riêng dưới nước gây ra sự kiện.
- **Nhiều Vua đích.** Trạng thái đầu chuẩn có ba Vua an toàn. Sau mỗi nước hợp lệ, ghế vừa đi giữ Vua mình ngoài mọi attack map đối địch, nên ghế kế tiếp chỉ còn tối đa một Vua đối phương có thể bắt. Sau khi loại một ghế, còn tối đa một đối thủ sống. Fixture nhập hai Vua đích bị dừng mà không gán thắng, thua hoặc điểm. Thế nhập có một đích nhưng thiếu nước chuyển tiếp đã kiểm chứng cũng dừng để tránh gán kết quả từ snapshot tự tạo.
- **Hòa.** Giữ stalemate, lặp thế, 50 vòng và tự hòa khi chỉ còn các Vua hoạt động. Một Tượng hoặc Mã còn sống chưa đủ căn cứ để xét tự hòa, đặc biệt khi quân đông cứng có thể chặn ô.
- **Phiên bản.** R1.1 dùng `green-3pc-local-v2`. Bản R1 lưu ở khóa riêng và hiển thị thông báo khi mở giao diện mới. Lệnh R1.1 được phát lại qua engine đúng phiên bản để khôi phục frame, quyền, sự kiện và con trỏ Replay.
