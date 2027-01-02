# Chess960 · QA bộ chọn thế

**PASS local.** Bộ chọn xem được cạnh bàn trên desktop và sát bàn trên mobile. Đổi mode, xáo và nhập ID dùng cùng mapping của `chess960-setup.js`. Modal thông tin bàn có lối sang bộ chọn và nút mở lại.

| Ca | Bằng chứng |
| --- | --- |
| Ánh xạ | 960 ID Full 960, 204 ID Fixed King dùng chính ID gốc. Khoảng hợp lệ của Full là 0–959. |
| Fixed King `#134` | Hiện giải thích và giữ thế đang dùng. |
| Full 960 `#134` | Dùng đúng FEN `nrbqnbkr/pppppppp/8/8/8/8/PPPPPPPP/NRBQNBKR w HBhb - 0 1`. Đã đối chiếu từng quân hàng cuối trên hai Chrome context. |
| Online | Khách thấy cùng mode/ID, bị khóa quyền sửa, vẫn thấy `#134` sau F5. Host trở lại modal để Ready. Escape đóng modal và giữ mã phòng. |
| Hồi quy | Cả Fixed King và Full 960 đi qua nhập thành, hai mức vị trí trong Online, đồng hồ, Undo/Redo Local, Replay, biên bản, F5 và tái đấu. |
| Responsive | 1366×768 và iPhone 13 giả lập. Test bộ Chess960 chuyên biệt đi qua đủ sáu theme, kéo và touch. |

Ảnh ưu tiên trong ZIP gồm `chess960-room-laptop-before.png`, `chess960-room-laptop-after.png`, `chess960-invalid-fixed-laptop-after.png`, `chess960-id134-laptop-after.png` và `chess960-id134-iphone-online-after.png`. Backend QA là PostgreSQL cô lập. Quyền đổi setup, cache và history ép đúng mode/ID theo route hiện có.
