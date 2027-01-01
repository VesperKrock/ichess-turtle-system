# Topology bàn A · R0

Bàn `hex96-v1` ghép ba nửa bàn 4×8 thành một lục giác đều. Mỗi ô là một tứ giác lồi. Bàn có sáu ô chung đỉnh ở tâm. Bản R0 dùng bộ quy tắc di chuyển theo Green Chess cho topology này.

## Hệ tọa độ

| Phe logic | Nhãn | Sector | ID | Vị trí khi xem từ Thục |
| --- | --- | ---: | --- | --- |
| `white` | Thục | 0 | `W-a1` đến `W-h4` | Dưới |
| `red` | Ngô | 1 | `R-a1` đến `R-h4` | Trên phải |
| `black` | Ngụy | 2 | `B-a1` đến `B-h4` | Trên trái |

Mỗi khu có cột a–h từ trái sang phải theo góc nhìn của ghế đó, cột nội bộ 0–7. Hàng 1 sát mép, hàng 4 sát đường nối. Đổi ghế theo thứ tự Thục → Ngô → Ngụy giữ nguyên hậu tố khi xoay 120°. Ô a1 màu tối ở cả ba khu. Màu tối khi tổng hàng và cột (0–7) lẻ. Mỗi phe có hàng 1 `RNBQKBNR`, hàng 2 tám Tốt. Hậu ở d1, Vua ở e1 ở cả ba góc nhìn. ID là ký pháp nội bộ của iChess R0 và được dùng trực tiếp trong mọi fixture.

| Đường nối của hàng 4 | Bốn cạnh ghép, theo cột bên trái của bảng |
| --- | --- |
| Thục ↔ Ngô | `W-e4 ↔ R-d4`, `W-f4 ↔ R-c4`, `W-g4 ↔ R-b4`, `W-h4 ↔ R-a4` |
| Ngô ↔ Ngụy | `R-e4 ↔ B-d4`, `R-f4 ↔ B-c4`, `R-g4 ↔ B-b4`, `R-h4 ↔ B-a4` |
| Ngụy ↔ Thục | `B-e4 ↔ W-d4`, `B-f4 ↔ W-c4`, `B-g4 ↔ W-b4`, `B-h4 ↔ W-a4` |

## Hướng và đường đi

`topology.mjs` định danh đỉnh bằng số nguyên và ID. Các cặp ô chung cạnh lưu cạnh đi vào tương ứng của ô đích. Các ô chung góc (không chung cạnh) lưu góc đi vào và cờ `sameColor`. Cạnh hoặc góc đối diện trong cùng ô có chỉ số `(entry + 2) mod 4`. Tại tâm, một góc có thể nối hai ô chéo cùng màu và một ô chéo khác màu. Bộ sinh nước chỉ dùng hai liên kết cùng màu cho chéo.

| Quân | Đường đối chứng |
| --- | --- |
| Xe | `W-d3 → W-d4 → B-e4 → B-e3 → B-e2 → B-e1`. Vượt một cạnh mỗi bước, tiếp tục qua cạnh đối diện. |
| Tượng | `W-b2 → W-c3 → W-d4`. Nhánh 1 `R-d4 → R-c3 → R-b2 → R-a1`. Nhánh 2 `B-d4 → B-c3 → B-b2 → B-a1`. Vật cản của mỗi nhánh ảnh hưởng riêng đến nhánh đó. |
| Hậu | Hợp hai nhóm đường của Xe và Tượng. Fixture `W-d4` trên bàn trống có 31 đích. |
| Vua | Tại `W-d4` có 9 ô theo cạnh hoặc góc hợp lệ trên bàn trống. `R-e4` đối diện khác màu ở tâm và bị loại khỏi tập này. Sau đó kiểm tra ô khống chế của cả hai phe còn hoạt động. |
| Mã | Thử hai thứ tự `1+2` và `2+1`. Ở điểm đổi hướng chỉ dùng hai cạnh kề cạnh đi vào. Ví dụ `W-d4 → B-e4 → B-f4 → B-g4` và `W-d4 → W-c4 → W-b4 → W-b3`. Hai thứ tự có thể cho đích khác nhau. Fixture `W-d4` có 10 đích và tất cả khác màu ô xuất phát. |
| Tốt | Tại `W-e4`, Tốt Thục tiến `R-d4`. Ba ô ăn là `R-c4`, `R-e4`, `B-e4`, trong đó hai nhánh xuyên tâm là `R-e4` và `B-e4`. Sau khi sang `R-d4` Tốt tiến ra biên qua `R-d3`. Tốt ở khu gốc tiến về hàng 4; ở khu đối phương tiến về hàng 1. |

## Ánh xạ SVG

`geometry.mjs` dựng lưới riêng từ topology. Ở hệ trục SVG, nửa bàn gốc có mép nhà tại `y = H` từ `−R/2` đến `R/2`. Với `R = 400`, `H = R√3/2`. Đường nối ở đầu bên kia đi từ `(−3R/4, H/2)` qua `(0,0)` tới `(3R/4, H/2)`. Xen đều chín đỉnh trên mép nhà và chín đỉnh trên đường nối, rồi nội suy năm hàng đỉnh tương ứng. Xoay hai khu còn lại 120° và 240°. Mỗi đỉnh đường nối dùng chung một điểm đã định danh, nên SVG không phụ thuộc vào xử lý sai số khi ghép. Tọa độ các đỉnh có thể kiểm tra bằng tổng diện tích, các trục phân tách và đầu mút đường biên.

Lớp giao diện chuyển tọa độ màn hình qua ma trận SVG nghịch đảo rồi tìm đa giác chứa điểm. Tại cạnh hoặc góc chung, thứ tự hàng và cột trong `CELLS` quyết định ô nhận sự kiện. ID là dữ liệu trao đổi với luật. Tọa độ, zoom và xoay CSS thuộc lớp trình bày.

## Nguồn đối chứng

- Sơ đồ Green Chess và bàn tương tác cho phép xác định ô thật giữ dấu chấm hoặc dấu nhân, kể cả gần tâm. `source-fixtures.mjs` lưu danh sách ID đích cố định cho 10 sơ đồ quân và bốn vị trí Tốt. Đối chiếu dùng tâm ô của nguồn để đọc sơ đồ của nguồn. Công thức SVG độc lập. [Green Chess · Movement](https://greenchess.net/rules.php?v=three-player), [Green Chess · Try the rules](https://greenchess.net/game.php?try=&v=three-player)
- Sơ đồ thứ hai cho cùng đường bao, 3×32 tứ giác, màu a1 tối và hai hàng bố trí quân trên ba cạnh luân phiên. Sơ đồ dùng ký pháp dọc mép và màu ghế khác Green Chess. [YMI · Hướng dẫn](https://www.ymimports.com/pages/how-to-play-three-player-chess), [YMI · Sơ đồ khai cuộc](https://cdn.shopify.com/s/files/1/0876/1176/files/Board_Set_up.png?v=1739439733)
- Tài liệu do câu lạc bộ Exeter lưu xác nhận nhóm sáu ô ở tâm, chéo cùng màu và hai lựa chọn đường chéo qua tâm. Phần ví dụ Tốt của họ mô tả thêm lựa chọn tiến thẳng, nên số ô tiến của iChess lấy từ Green Chess. [Exeter Chess Club · Three Player Chess](https://exeterchessclub.org.uk/sites/exeterchessclub.org.uk/files/Three%20Player%20Chess%20Rules.pdf#page=1)
