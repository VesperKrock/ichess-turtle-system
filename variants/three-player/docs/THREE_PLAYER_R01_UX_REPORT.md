# 3PC R0.1 · UX local

**PASS kỹ thuật local.** Nền tích hợp là Audio Production `6a0da5e`. R0 đã được chụp ảnh và lưu tại `8057d05` trên nhánh local `local/three-player-r0-approved` trước khi merge nền mới. Bàn A tiếp tục dùng đúng topology đã duyệt.

| Viewport | Bàn R0.1 ở 100% | Toàn bộ bàn và tọa độ | Bàn Standard trước/sau |
| --- | ---: | --- | --- |
| 1440×900 | 784×722 | Trọn vẹn, không scrollbar | Cùng vị trí, 520×520 |
| 1366×768 | 699×644 | Trọn vẹn, không scrollbar | Cùng vị trí, 520×520 |
| 390×844 | 354×326 | Trọn vẹn, không scrollbar | Cùng vị trí, 362×362 |
| 320×568 | 284×262 | Trọn vẹn, không scrollbar | Cùng vị trí, 296×296 |

Ở 200%, bàn pan bằng phép biến đổi SVG, mắt đọc và hit-test dùng chung viewBox. Trang mobile có thể cuộn ngoài khung. Cả 96 ô, 48 quân và các nhãn tọa độ nằm trong viewBox. Playwright kiểm kéo thả bằng chuột và sự kiện cảm ứng, pan, zoom và reset.

Chấm đích, vòng bắt, viền chọn và viền nước vừa đi dùng biến màu đã có của iChess. Lớp dấu bỏ qua pointer. Khi tắt **Hiện nước hợp lệ**, chấm, vòng và danh sách đích ẩn. Click và kéo thả vẫn dùng cùng tập đích.

Tiêu đề chung **Cờ Vua Truyền Cảm Hứng / Inspirational Chess** và badge tên biến thể được kiểm trong cùng app shell. 4PC dùng header sẵn có, với badge ở vùng nhãn góc phải. Preview 3PC đổi đồng thời tiêu đề, badge và các nhãn điều khiển VI/EN.

Ảnh Rượu vang và Standard trước/sau ở cùng bốn viewport có trong thư mục QA `%TEMP%\ichess-3pc-r01\before` và `%TEMP%\ichess-3pc-r01\after`. Tập hồi quy mở được Standard, Song Vương, Ba Lần Chiếu, Lên Đồi, Chess960, Cờ Vịt, Cờ Nổ và 4PC. Các ca 3PC dùng cùng engine hình học R0 và xác minh 19 bài lõi.

Chạy lại bằng `node variants/three-player/qa/ux.mjs` và `node variants/three-player/qa/browser.mjs` với Chrome và Playwright.
