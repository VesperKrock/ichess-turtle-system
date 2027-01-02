# Chú thích bàn · QA

**PASS local.** Cùng quy ước nhập cho bàn 8×8, 3PC và 4PC.

- Chuột phải tại ô bật hoặc bỏ vòng tròn. Kéo chuột phải giữa hai ô bật hoặc bỏ mũi tên.
- Trên touch, bật **Chú thích**, chọn **Vòng tròn** hoặc **Mũi tên**. Chạm một ô cho vòng tròn, hai ô cho mũi tên. Tắt chế độ để di chuyển quân.
- Bàn phím dùng **Chọn ô** ở 8×8/4PC, phím mũi tên và Enter hoặc Space. Trên 3PC, dùng focus sẵn trên bàn và các phím tương ứng. **Xóa** bỏ các dấu hiện tại.
- Đã vẽ và xóa thật trên ba board trong Chrome. Với 3PC, xác minh đầu mũi tên bằng tâm `POLYGONS`, vẽ qua touch và bàn phím, giữ dấu khi đổi theme, zoom và Focus, rồi thử xóa và F5.
- Renderer 8×8 và 4PC giữ bộ chuyển tọa độ hiện có. Ô khuyết của bàn 4PC bị loại bởi kiểm tra tọa độ. Layer chú thích không chặn con trỏ.
- 3PC Online thử hai client nhìn thấy trạng thái độc lập. Chú thích không nằm trong request Online. Nạp lại trang hoặc bắt đầu trận mới làm mới lớp chú thích. Replay trở về đúng trạng thái ván và không ghi thêm nước.

Ảnh ưu tiên gồm `standard-annotations-touch-after.png`, `3pc-annotations-pixel-after.png` và `four-player-annotations-touch-after.png`.
