# 3PC R2.1 · Chọn quân

Chrome áp outline chữ nhật mặc định khi polygon có `tabindex` nhận focus từ chuột hoặc chạm. Trên ô W-e2 ở cả desktop và mobile mô phỏng, trạng thái sau khi chọn có `outline: auto` và `:focus-visible` là false. Standard và Atomic trên Pages cùng hiển thị hai chấm hợp lệ khi chọn Tốt e2 trong ván local.

3PC tô ô chọn trực tiếp theo màu theme. Polygon nhận focus bàn phím có stroke nét đứt bám theo tứ giác. Chrome báo `outline: none` ở cả sáu theme sau khi click và chạm. Chấm ô trống và vòng bắt quân là các lớp SVG bỏ qua pointer. Hai ô vừa đi dùng màu last move. Kích thước và hit-testing vẫn theo topology bàn A.

| Kiểm tra | Kết quả |
| --- | --- |
| Click 1366×768 và touch 390×844 | 6 theme × 3 phe × 6 loại quân trên mỗi viewport |
| Tab, phím mũi tên, Enter, Escape | Focus theo polygon, chọn và bỏ chọn đúng |
| Kéo thả | Hai ô nước vừa đi được đánh dấu |
| Viewport 1440×900, 1366×768, 390×844, 320×568 | Bàn 96 ô, 48 quân, fit tại 100% |
| Theme, chấm/vòng, ẩn nước hợp lệ, pan 200%, VI/EN | Kiểm qua Chrome |
| Chiếu, vòng bắt en passant, bốn phong cấp | Kiểm qua gameplay riêng |

Chạy `selection-browser.mjs` trong `variants/three-player/qa/` để tái hiện ma trận chọn quân. Ảnh trước/sau cùng viewport nằm trong `%TEMP%/ichess-3pc-r21/{before,after}/`. Mỗi thư mục có sáu ảnh 1366×768 và sáu ảnh 390×844. Thư mục trước có ảnh Standard và Atomic từ Pages. Thư mục sau có ảnh focus bàn phím. Mobile chạy bằng Chrome mô phỏng cảm ứng.

Nguồn đối chiếu giao diện. [iChess trên GitHub Pages](https://vesperkrock.github.io/ichess-turtle-system/)
