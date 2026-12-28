# Kiến trúc iChess V3 · 4PC

Gameplay Offline v1 hiện nằm ở `engine.mjs`, `rules.mjs`, `live.mjs`, `record.mjs`, Worker và adapter Replay. Bộ chọn xuất hiện tại loopback với `?4pc=1`. Bản này dùng journal nước và frame để phục hồi Undo/Redo, giữ phiên bản luật thống nhất, bảo toàn dự án Foundation. Contract Online phía dưới dành cho lượt sau. [Báo cáo Gameplay](../../docs/FOUR_PLAYER_GAMEPLAY_REPORT.md)

## Tích hợp sau phê duyệt

Một ứng dụng iChess và một bộ chọn Loại cờ. Mở rộng cổng hiện có trong `script.js` để chọn renderer/controller theo biến thể. Người dùng qua Cờ biến thể → Cờ vua 4 người → thiết lập. Offline và Online cùng dùng contract bốn ghế. Offline chọn Người/Bot độc lập. “Chế độ” phân biệt cùng máy và Online. Bốn cấu hình Offline dùng cùng một controller.

| Lớp | Trách nhiệm |
| --- | --- |
| App shell | Ba cột, thanh Phân tích ván và Focus, theme, preferences, Copy, lịch sử, điều hướng và modal. Gắn presenter 4PC chỉ khi chọn 4PC. |
| 4PC presenter | Grid 14×14, 4 thẻ ghế, board orientation, dự thảo setup, biến đổi trạng thái/biên bản thành view. |
| 4PC controller | Thu nhận intent chọn, kéo, click, premove hoặc Bot. Xuất snapshot cho view. Giải chạy Offline và Online theo interface match, giữ một state đầu vào. |
| 4PC core chung | Mặt nạ ô, chuyển động, attack map, replay sự kiện, kiểm quyền nước, resolve lượt, trạng thái quân và kết quả. Thuần dữ liệu để chạy trong Worker và server. |
| Policy FFA / Teams | Quan hệ ghế, hàng và cơ chế phong, bốc nước Vua tự đi, vòng đời loại/kết thúc, điểm, chính sách hòa. Dùng cùng move generator và khung chuyển trạng thái. |
| Persistence / transport | Storage cục bộ theo namespace 4PC. Adapter Online tương lai xác minh seat, clocks, revision, idempotency và reconnect. |

Preview trong `_preview` là artifact duyệt độc lập. Các thế minh họa dựng từ dữ liệu tĩnh, và demo phân tích dùng các bước dựng sẵn. Bản đưa vào sản phẩm sau này gắn vào app shell.

## Contract dữ liệu đề xuất

| Kiểu | Trường chính và bất biến |
| --- | --- |
| Ghế | `SeatId = red | blue | yellow | green`. `teamId` suy ra từ ruleset và ghế. `occupant = human | bot` Offline, hoặc human và trạng thái ghế trống/đã giữ ở lobby Online. |
| Quân | `pieceId, seatId, kind, square, life = active | dead | autoKing, promotedFrom, moved`. Vua chính có ID sống xuyên suốt cho sổ FFA. Hậu phong giữ dấu nguồn Tốt. |
| Trạng thái | `variant: "4PC", ruleVersion, ruleset: "FFA" | "Teams", setupId, board, seatStates, seatToMove, phase, castleRights, enPassantRights, drawCounters, eventSeq, result`. Đồng hồ nằm ở match state. Quân xám chiếm ô, `autoKing` chỉ là Vua còn sống của ghế đã mất quyền chơi. |
| Intent | `from, to, promotion, seatId, expectedRevision, actionId`. Core trả sự kiện được xác thực hoặc mã từ chối. Màu trang trí, rotation, focus, chú thích và premove nháp thuộc presenter cục bộ. |
| Sự kiện | Nước, bắt, phong, chiếu, bỏ lượt, loại, timeout, auto move, cộng điểm, kết thúc. Snapshot và log có `gameId`, `gameNumber`, `revision` theo thứ tự. |

Chọn một chỉ số ô ổn định `rankIndex * 14 + fileIndex`; dùng mặt nạ 196 vị trí có 160 ô hợp lệ. Quân lưu trên chỉ số logic. `toDisplay(square, quarterTurns)` và nghịch đảo dùng góc xoay 0/90/180/270, giữ ID và lượt. Sinh ray mỗi ô theo mặt nạ một lần. Dùng kiểm đường chạy và thử trạng thái sau nước trước khi tối ưu. Tách tấn công hình học, danh sách nguồn chiếu, nước hợp lệ và phán quyết. Chính sách chưa có chứng cứ từ Chess.com để ở cấu hình chưa khóa và có fixture, tránh mặc định theo engine 8×8.

Bước chuyển dự kiến. Xác thực intent và lượt, áp nước động học, ghi bắt/phong, tính lại map tấn công và điểm tại nước, adjudicate khi vào lượt, chạy Vua tự đi hoặc bỏ ghế chết, xác định kết thúc và cập nhật đồng hồ. Tranh chấp timeout và nước gửi đúng hạn do giờ server quyết định. Phiên bản đầu phải có fixture thứ tự sự kiện cho mate/pat, thưởng, hòa và timeout cùng mốc trước khi sinh ván chính thức.

## Annotation đã giao

`board-annotations.js` xuất `IChessBoardAnnotations.create({ board, columns, rows, positionOf })`. `rows` mặc định bằng `columns`. `positionOf(squareId)` trả `{row, col}` theo hướng đang hiển thị, hoặc `null` cho ô khuyết và ID ngoài bàn. API `start`, `finish`, `cancel`, `clear`, `draw` dùng lại SVG, bán kính, stroke, marker, glow trong CSS và token màu của Standard. ID marker riêng theo instance. Mỗi controller chọn thời điểm xử pointer, clear và render. SVG không nhận hit-test. Dữ liệu Set/Map bám tọa độ logic và chỉ tồn tại trong JS đang mở. Clear khi lật áp dụng theo hành vi từng bàn. Hai bàn hiện giữ dấu khi lật và xóa khi chọn ô, khởi tạo ván hoặc F5. Song Vương giữ premove khi dùng nút phải, còn Standard giữ logic hủy premove vốn có.

## Cùng máy, lưu và Replay

- Storage đề xuất `ichessVariants.four-player.session.v1` và `ichessVariants.four-player.history.v1`. Giữ `gameId`, `ruleVersion` và revision để restore F5. Một transaction logic ghi snapshot cùng log hoặc replay sự kiện từ checkpoint. Không lưu chuột đang kéo hay overlay. Undo/Redo Offline di chuyển con trỏ sự kiện theo ply, tính lại điểm và phán quyết, hủy Worker cũ. Quyết định số ply mặc định khi có Bot cần chủ sở hữu chọn ở giai đoạn gameplay.
- Copy kèm `[Variant "4PC"]`, `[Rules "FFA"]` hoặc `[Rules "Teams"]`, `[Format "iChess-4PC/1"]`, `[Setup "modern"]`, metadata ghế, `Result` và `RuleVersion`. Bốn cột theo vòng, giữ các slot đã loại bằng ký hiệu bỏ lượt. Nước dùng tọa độ dài ở v1, đính kèm kết quả sự kiện và thứ tự để Replay kiểm. Phân tích ký pháp, suy đoán và parser 4PC chỉ nằm ở checkpoint sau. [Ký pháp tham khảo PGN4/FEN4](https://en.wikibooks.org/wiki/Four-Player_Chess/Notation)
- Router Replay tương lai nhận dạng header 4PC trước parser Standard và Song Vương, kiểm version rồi chuyển presenter 4PC. Bản Foundation chỉ xuất mẫu có `[Sample "true"]` trong preview và dùng bộ bước dựng sẵn của preview. Tuyệt đối không tự nạp mẫu 4PC vào parser đang phục vụ Standard/Song Vương. Không gọi replay đang chạy khi bấm Phân tích ván trong prototype.

## Contract Online để duyệt

- Mã phòng sáu chữ số là string, giữ số 0 ở đầu. Định tuyến mời `?variant=four-player&room=012345`. Invite Standard và Song Vương giữ schema hiện tại. Room lookup 4PC kiểm cả namespace lẫn mã, không nhập vào route cũ khi thất bại.
- Lobby giữ bốn ghế người thật, yêu cầu bốn ghế được nhận và sẵn sàng rồi mới bắt đầu. Mỗi thiết bị nhận quyền ghế từ phòng ở lần vào hoặc reconnect, quyền được kiểm ở server. Không tài khoản hoặc OTP. Mã phòng tra cứu, quyền ghế gắn với token phiên ngẫu nhiên. Không chuyển ghế trống thành Bot. Đổi chủ nếu cần là quyết định lobby riêng ở giai đoạn Online.
- `create/join/ready/reconnect` tách khỏi `submitMove/observe`. Snapshot công khai trong phòng có bàn, phase, lượt, bốn `remainingMs`, `serverNow`, thời điểm tới lượt và revision. Token quyền ghế chỉ gửi cho đúng client và không xuất ra Replay. UI nội suy đồng hồ active cho hiển thị. Timer chính thức, apply increment/delay, timeout, điểm và nước auto do server xác nhận. Disconnect không dừng đồng hồ.
- Cập nhật có điều kiện dựa trên revision, khóa idempotency action theo phòng/ván/ghế, dedup khi reconnect và bỏ snapshot cũ. ACK và snapshot cùng revision chỉ apply một lần. Có thể dùng dạng subscription hoặc polling hiện hành theo hạ tầng được duyệt. Không mang giả định `white/black`, hai đồng hồ và Ready hai ghế sang 4PC.
- Chú thích, theme, focus, rotation, công cụ Replay cục bộ và premove nháp nằm ngoài Online payload. Khi đến lượt, premove hợp lệ trở thành intent thông thường. Không Resign. Không triển khai schema, RPC, Edge, Bot hoặc nguồn dữ liệu 4PC trong Foundation.
