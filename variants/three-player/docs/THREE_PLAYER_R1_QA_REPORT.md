# 3PC R1 · Local Gameplay QA

**PARTIAL về chính sách luật. Các tính năng đã khóa qua QA local.**

[Mở ván ba người](http://127.0.0.1:8793/?3pc=1&play=1) · [Mở sơ đồ xuyên tâm R0.1](http://127.0.0.1:8793/?3pc=1)

Trong ván ba người, chọn chế độ thắng rồi bấm **Bắt đầu ván mới**. Lượt đi lần lượt là Thục → Ngô → Ngụy. Lịch sử và Replay thuộc ván hiện tại. Sau F5, trình duyệt nạp lại các nước hợp lệ đã lưu, con trỏ Undo/Redo và vị trí đang xem.

| Kiểm tra | Kết quả |
| --- | --- |
| Đội hình và đường đi | PASS. 96 ô, 48 quân. Giữ 19 bài đối chứng R0. Engine 3PC dùng topology và ID gốc. Nước đi, bắt quân và tự gỡ chiếu được kiểm tra trước khi ghi ván. |
| Nước đặc biệt | PASS. Hai phía nhập thành, Vua chịu kiểm tra từ cả hai phe, bốn lựa chọn phong cấp, en passant ở nước kế tiếp và chặn khi bắt làm lộ Vua. Chrome thực hiện trên bàn, đóng/mở hộp phong cấp và F5 sau en passant. |
| Hai mode thắng | PASS cho chiếu hết đúng lượt theo Green Chess. Fixture hai phe cùng chiếu ghi công theo thứ tự sau nạn nhân. Ở Sinh tồn, ghế bị loại được bỏ khỏi vòng lượt, quân bất động giữ ô và có thể bị bắt. Chrome chạy hết ca loại đầu và xác định người cuối cùng. |
| Hòa | PASS cho fixture stalemate hai/ba phe, vị trí chỉ còn Vua hoạt động, yêu cầu hòa lặp ba lần và ngưỡng 50 vòng. |
| History và Replay | PASS. Undo/Redo, nhánh mới sau Undo, Reset, xem mốc lịch sử, về ván hiện tại và F5 cả trong Replay. Bản lưu sai được từ chối khi phát lại lệnh không hợp lệ. |
| Giao diện | PASS. Bàn A vừa khung ở bốn viewport đã duyệt cho R0.1. Sáu theme, dấu đích/bắt, Debug, tiêu đề và badge VI/EN. Chrome desktop có kéo thả và mobile mô phỏng 320 px có tap/F5. |
| Hồi quy | 196/196 test Node và 37/37 test browser hồi quy PASS. Các suite Atomic R3/Duck R5 chạy đủ trên nền 3PC local, với backend Online thử cô lập. Tài nguyên âm thanh R3/R5 giữ đúng bản Production. |

## Điểm còn mở

Green Chess mô tả thắng tự động khi ghế sắp đi có thể bắt Vua của người chưa tới lượt. First Checkmate đã xử trường hợp có một Vua đích. Với Sinh tồn, đề xuất loại ngay nạn nhân và giữ quân đông cứng. Nếu một thế nhập có hai Vua đích, đề xuất ưu tiên nạn nhân tới lượt sớm hơn. Tới khi chính sách được duyệt, engine giữ kết quả **chờ luật** ở các ca đó và cho phép Hoàn tác. R1 tự hòa do thiếu lực trong trường hợp chắc chắn chỉ còn Vua hoạt động. Đánh giá dead-position rộng hơn vẫn OPEN. [Nguồn, quyết định và fixture](RULES_DECISION_LOG.md)

## Kiểm thử lại

```powershell
node variants/three-player/qa/serve.mjs 8793
node --test variants/three-player/tests/foundation.test.mjs variants/three-player/tests/gameplay.test.mjs
node variants/three-player/qa/ux.mjs
node variants/three-player/qa/browser.mjs
node variants/three-player/qa/gameplay-browser.mjs
```

QA trình duyệt dùng Chrome với Playwright. Ảnh R1 ở `%TEMP%\ichess-3pc-r01\r1`. Ảnh R0/R0.1 cùng viewport và số đo khung bàn ở `before` và `after`. [R0.1 UX](THREE_PLAYER_R01_UX_REPORT.md)

Nền Audio Production là `6a0da5eddaf0ac1c8fd03777a44b07d6ecc28d20`. R0 được lưu ở `8057d05`, R0.1 ở `92afeba`. Thay đổi 3PC ở nhánh local `local/three-player-r01-r1`. API engine dùng dữ liệu tuần tự hóa được cho R2 Worker. Bot và Online 3PC thuộc các checkpoint riêng.
