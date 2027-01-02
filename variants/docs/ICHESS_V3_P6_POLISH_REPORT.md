# iChess V3 · P6 Final Quality Polish

Bản Production trước P6 là `aaefb925ecd8c6ea5c28bc0d8c9d0e54426c7bbd`. So sánh với candidate P1–P5 `f0c06564447cb9411f209866089761a622773020` và ZIP 42 ảnh Owner đã xem.

| Hạng mục | Kết quả | Bằng chứng hình ảnh |
| --- | --- | --- |
| P6-01 · Cột phải 3PC | **PASS.** Trận đấu, Điều khiển và Tùy chỉnh có thứ tự rõ. Bắt đầu ván mới hoặc mở phòng ở ngay nhóm Điều khiển. Thiết lập ghế vẫn có thể mở khi cần. | `3pc-local-desktop`, `3pc-bot-laptop`, `3pc-local-pixel`, `3pc-local-iphone` |
| P6-02 · Modal | **PASS.** X nhỏ trong vùng chạm 44×44 CSS px. Modal 3PC và Chess960 vẫn giữ Escape, focus, mã phòng, Ready, cùng điều khiển chính trong tầm nhìn. Đã kiểm màu sáng và tối. | `3pc-online-lobby-laptop`, `3pc-online-ready-iphone`, `3pc-online-lobby-pixel-dark`, `chess960-room-laptop`, `chess960-room-iphone`, `standard-online-desktop` |
| P6-03 · Focus, badge và nút phụ | **PASS.** Focus ở cùng vị trí trước và sau khi bật, bàn mở rộng trên desktop, giữ lượt và đồng hồ. Các liên kết 3PC có kiểu nút phụ và focus bàn phím. | `3pc-focus-desktop`, `3pc-focus-wine-dark-desktop`, `3pc-local-iphone`, `4pc-ffa-online` |
| P6-04 · Bố cục ba cột | **PASS.** Biên bản hiển thị trạng thái rỗng ngắn rồi ghi nước đi vào đúng panel. Bàn giữ tỷ lệ và không có cuộn lồng ở 100%. Mobile xếp bàn, điều khiển, tùy chỉnh và biên bản. | `3pc-local-desktop`, `3pc-bot-laptop`, `3pc-local-pixel` |

Các cặp PNG có cùng theme, viewport và trạng thái chơi. Ảnh Chess960 trên iPhone và phòng tối 3PC trên Pixel bổ sung từ bản lưu Git chính xác của P1–P5. Mã phòng trong ZIP là mã thử từ backend ở localhost đã đóng sau khi chụp. Manifest chỉ rõ nguồn của từng ảnh.

## QA và phạm vi

- 222/222 test Node, 37/37 ca browser, 19/19 ca Turtle/Bee có nước Bot thật. Ca Replay Song Vương dùng Worker giả lập từng chạm watchdog khi nhiều suite chạy đồng thời. Ca đối chứng P1–P5 và lượt chạy tuần tự toàn bộ suite đều PASS. Runtime Bot giữ nguyên.
- 3PC Local, Bot và PostgreSQL cô lập qua luật hai mode, Focus, liên kết phòng, reconnect, F5, đồng hồ, Replay, mute và chú thích. QA Bot server 3PC ghi nước khi toàn bộ Chrome context đã đóng.
- 4PC qua FFA/Teams Online và canary Bot server trên database cô lập. Chess960 qua cả hai mode, nhập thành, xáo, F5 và ID `#134`. Standard Online modal, Duck Audio R5 và Atomic Sound R3 qua hồi quy.
- Đối chiếu Git giữ nguyên luật, hình học, replay semantics, Bot, artwork, tệp âm thanh, Online protocol, Supabase, Edge và Cron. URL phiên bản cập nhật ở các điểm tải UI để trình duyệt nhận đúng tài nguyên.
- Trạng thái đối thủ 3PC mất mạng theo ghế vẫn chưa có trong hợp đồng server. UI tiếp tục báo kết nối của chính client, và test reconnect giữ ghế cùng đồng hồ. Không suy diễn presence. Mobile được kiểm bằng Chrome giả lập.
