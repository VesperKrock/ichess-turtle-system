# 3PC R2 · Benchmark Bot local

Máy thử dùng Intel Core i5-11400H, Node 22 và Chrome. Phép đo mobile dùng cùng máy với viewport cảm ứng 390×844. Bộ đo Worker làm ấm module rồi đo 14 thế trên mỗi cấu hình, gồm khai cuộc, thế từ playout theo seed, nhập thành, phong cấp, qua tâm và thế hai ghế sau loại.

| Viewport | Mức | Ngân sách | Độ sâu hoàn thành | p50 / p95 end-to-end | p50 / p95 node | Hết giờ mềm | Fallback |
| --- | --- | ---: | --- | ---: | ---: | ---: | ---: |
| Desktop 1366×768 | Dễ | 100 ms | 14/14 ở 1 ply | 13,6 / 29,3 ms | 28 / 45 | 0/14 | 0/14 |
| Desktop 1366×768 | Vừa | 300 ms | 14/14 ở 3 ply | 118,3 / 171,2 ms | 137 / 147 | 0/14 | 0/14 |
| Desktop 1366×768 | Khó | 750 ms | 7 ở 3 ply, 7 ở 4 ply | 678,2 / 752,5 ms | 546 / 599 | 7/14 | 0/14 |
| Mobile mô phỏng | Dễ | 100 ms | 14/14 ở 1 ply | 15,8 / 39,1 ms | 28 / 45 | 0/14 | 0/14 |
| Mobile mô phỏng | Vừa | 300 ms | 14/14 ở 3 ply | 110,2 / 171,7 ms | 137 / 147 | 0/14 | 0/14 |
| Mobile mô phỏng | Khó | 750 ms | 6 ở 3 ply, 8 ở 4 ply | 649,6 / 751,2 ms | 536 / 638 | 6/14 | 0/14 |

Dễ chấm toàn bộ nước gốc trong một lớp. Vừa và Khó dùng Maxⁿ với vector lợi ích từng ghế. Vừa trong mẫu hoàn thành cả lượt của hai đối thủ. Khó duyệt nhiều nhánh hơn và thử đi thêm một ply. Khi hết ngân sách, Worker giữ kết quả của vòng đã xong. Controller dùng hạn cứng thêm 160 ms cho khởi động và truyền tin. Dự phòng xuất hiện trong 2/2 ca cưỡng bức Worker treo và cả hai nước đều hợp lệ. Mẫu đo này phân biệt chi phí và độ sâu tìm kiếm. Đánh giá sức mạnh cần thêm ván đối chứng.

## Self-play

Seed `853219` tạo sáu ply mở đầu. Ba hoán đổi Dễ/Vừa/Khó trên ba ghế chạy ở cả hai chế độ. Ngân sách node cố định giúp tái lập log nước đi. Sáu ván đạt trần thử 124 ply Bot/ván với 744 nước hợp lệ, chưa có kết quả tại trần. Hai ca thế chiến thuật cuối ván hoàn thành đúng kết quả, First Checkmate ghi một sự kiện loại và Last Survivor ghi hai sự kiện. Chạy lại cho phép đối chiếu SHA-256 của chuỗi lệnh. Các ca Browser riêng kiểm kết thúc Last Survivor khi người chơi điều khiển Thục.

`node variants/three-player/qa/bot-benchmark.mjs` tạo `worker-benchmark.json` và `self-play.json` trong `%TEMP%/ichess-3pc-r2/r2`. Kết quả ở đây chỉ dùng QA local và không biểu thị Elo.
