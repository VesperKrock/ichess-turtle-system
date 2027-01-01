# 3PC R2 · QA Bot và playtest local

**PASS local.** [Chơi thử 3PC](http://127.0.0.1:8793/?3pc=1&play=1). Mở **Người chơi** để chọn Người hoặc Bot ở từng ghế và chọn Dễ, Vừa hoặc Khó. Ván mở mới mặc định Thục Người, Ngô và Ngụy Bot. Bản R1.1 có sẵn được khôi phục với ba Người khi chưa có cấu hình Bot. Đổi chế độ thắng rồi bấm **Bắt đầu ván mới**. Sau Undo/Redo, dùng **Tiếp tục Bot** nếu tới lượt Bot.

| Thế thử | Cách thử |
| --- | --- |
| [Nhập thành](http://127.0.0.1:8793/?3pc=1&play=1&fixture=castling) | Vua Thục ở W-e1 có hai phía nhập thành. |
| [Phong cấp](http://127.0.0.1:8793/?3pc=1&play=1&fixture=promotion) | Đi R-b2 → R-b1 hoặc bắt ở R-a1 rồi chọn Hậu, Xe, Tượng hoặc Mã. |
| [En passant](http://127.0.0.1:8793/?3pc=1&play=1&fixture=en-passant) | Đi W-b2 → W-b4. Ngô có thể bắt W-a4 → W-b3 ngay. |
| [Phán quyết trước lượt](http://127.0.0.1:8793/?3pc=1&play=1&fixture=elimination) | Mã Ngô W-a2 → W-c3. Thục bị loại và Ngụy vẫn được đi. |
| [Kết thúc Sinh tồn](http://127.0.0.1:8793/?3pc=1&play=1&fixture=last-two) | Chọn Ngô và Ngụy làm Bot. Thục đi R-c2 → R-a2, đợi Ngụy đi rồi B-c2 → B-a2. |

Mỗi thế thử lưu riêng với ván thường. History, Replay và F5 dùng cùng bản ghi nước đi R1.1. [Xem sơ đồ R0.1](http://127.0.0.1:8793/?3pc=1)

## Kết quả

- **205/205 Node và 37/37 browser hồi quy.** QA Chromium riêng kiểm thật cả ba cấu hình Người/Bot, nhập thành, en passant, bốn phong cấp, gỡ chiếu, bắt qua tâm, quân đông cứng, cả hai mode, History/Replay và F5.
- Worker chỉ nhận snapshot đúng phiên bản luật, ghế, độ khó và trạng thái quyền yêu cầu hòa. UI kiểm nước trả về bằng engine trước khi ghi. Ca Worker treo dùng nước dự phòng hợp lệ, ca gửi trễ sau Undo hoặc thay thiết lập bị bỏ. F5 trong lúc tính và F5 sau terminal không làm Bot đi trùng. Tablet và mobile ở đây là Chrome mô phỏng.
- Trạng thái Bot nằm ở nhãn ghế. Điều khiển vẫn nhận thao tác trong lượt Khó. Bàn đúng 96 ô, đủ tọa độ, fit ở bốn viewport và có sáu theme. Chrome dùng bố cục Standard khớp checkpoint R0.
- Atomic Sound R3 và Donald Angry R5 đã được kiểm lại trong bản tích hợp local. Chạy smoke cho Standard, Song Vương, Ba Lần Chiếu, Lên Đồi, Chess960, Cờ Vịt, Cờ Nổ và 4PC. Các bài hồi quy mô phỏng Online của biến thể cũ dùng backend thử cô lập.
- Ở 14 thế desktop, p95 end-to-end lần lượt 29,3 ms, 171,2 ms và 752,5 ms. Tập self-play từ khai cuộc kiểm 744 nước Bot hợp lệ với luân chuyển mức giữa các ghế. Các ván khai cuộc chạm trần kiểm thử. Thế cuối ván xác nhận cả hai kết quả. [Benchmark và giới hạn](THREE_PLAYER_R2_BENCHMARK.md)

## Triển khai

Bot dùng engine 3PC R1.1, duyệt Maxⁿ giới hạn thời gian, độ sâu và nhánh. Heuristic xét an toàn Vua trước hai phe, ô bị khống chế, vật chất, quân treo, bắt quân, phong cấp, trung tâm và ảnh hưởng của quân đông cứng. Thắng, thua và loại phe lấy trực tiếp từ adjudication dùng chung. Phân tích theo ghế và thông tin bàn cờ. Cách hủy Worker và ngân sách có tham khảo kiến trúc 4PC.

Log, ảnh và benchmark ở `%TEMP%/ichess-3pc-r2/r2`. Các script chạy lại là `qa/bot-browser.mjs`, `qa/gameplay-browser.mjs`, `qa/ux.mjs`, `qa/browser.mjs` và `qa/bot-benchmark.mjs` trong thư mục 3PC. Worktree ở nhánh `local/three-player-r01-r1` trên nền Audio Production `6a0da5e`. Checkpoint dừng ở playtest local. [Khóa luật R1.1](THREE_PLAYER_R11_RULE_LOCK_REPORT.md)
