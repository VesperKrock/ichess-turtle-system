# 3PC R3B · Frontend QA

**PASS local trên Chrome và backend PostgreSQL cô lập.** Ba browser context độc lập truy cập phòng thật qua HTTP. Context Ngụy mô phỏng cảm ứng 390×844. Mỗi context có storage độc lập và server cấp quyền theo token ghế. Test máy bàn chạy tại 1366×768.

- Tạo phòng mã `000042`, hai context tham gia theo link, Ready và bắt đầu. Người chưa đến lượt không chọn được quân.
- Kéo quân ở desktop, chạm ở mobile, kiểm lượt ba phe, mất ACK và retry cùng action ID. Thấy một nước chính thức và một âm thanh ở ghế quan sát nước mới.
- Chú thích SVG cục bộ theo ID ô. Nhấp phải để khoanh ô, kéo phải để vẽ mũi tên. Trên mobile, bật Chú thích bàn rồi chạm hoặc kéo. Kiểm lớp này không chặn nước đi và không hiện sang ghế khác.
- F5 giữ ghế, bàn và đồng hồ. Mất mạng không xử bỏ cuộc. Mute giữ qua F5. History và Replay mở trong app shell.
- First Checkmate timeout ghi người thua và hai phe hòa kỹ thuật. Ba người có thể bỏ phiếu tái đấu gần đồng thời, tạo ván mới và xem lại ván trước.
- Các ván fixture riêng kiểm nhập thành, phong cấp, en passant và loại phe qua giao diện. Chơi từ hai phe sống, xác nhận bỏ cuộc và thấy kết quả cuối.
- Hai ghế Bot nhận lượt và ghi hai nước vào PostgreSQL sau khi đóng toàn bộ Chrome context. Không có phụ thuộc tab chủ phòng.
- 96 ô, 48 quân khai cuộc, fit board 100% ở desktop và mobile, ô chọn không có outline chữ nhật. Console không có lỗi JavaScript và không có asset bị thiếu. Ngắt ACK và offline theo kịch bản có lỗi mạng dự kiến.

Bằng chứng ảnh nằm trong `%TEMP%/ichess-3pc-r3/screens/`. Chạy `node variants/three-player/qa/online-browser.mjs` với `PLAYWRIGHT_MODULE` và `ICHESS_PGLITE_MODULE` tương ứng. Test điều khiển thời gian server để quan sát biên timeout và đóng browser trước lượt Bot. Edge managed, Realtime và thiết bị di động vật lý chưa được kiểm ở lượt này.
