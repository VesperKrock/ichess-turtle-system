# iChess V3 · Quy ước giao diện

Tiêu đề chính là **Cờ Vua Truyền Cảm Hứng** hoặc **Inspirational Chess**. Badge ở bên phải ghi biến thể. Bàn 4PC giữ nhãn FFA/Teams. Ba phe 3PC dùng tên Thục, Ngô và Ngụy ở cả hai ngôn ngữ.

## Bố cục và trạng thái

- Dùng khung iChess, màu và token sáng/tối hiện có. Sáu theme bàn dùng bộ artwork và quy tắc highlight hiện hành.
- Desktop 3PC đặt biên bản bên trái, bàn lục giác giữa, thẻ người chơi và điều khiển bên phải. Mobile ưu tiên bàn, tiếp theo là điều khiển và biên bản. Bàn không cuộn bên trong ở 100%.
- Focus 3PC giữ lượt, đồng hồ Online, thẻ phe và nút thoát. Trình duyệt nhớ thiết lập Focus khi F5. Đổi Focus giữ ván đang chạy.
- Biên bản ghi vòng và phe, đánh dấu nước đang xem và có nút về ván hiện tại. Trật tự vòng theo ghế thực sự đi. Dữ liệu và thứ tự nước của Replay giữ định dạng hiện hành.

## Phòng Online và thiết lập

- Modal Standard tham chiếu cho bề mặt, tiêu đề, mã phòng và nút đóng. Modal nhiều người giữ đủ hàng ghế. Mở, đóng hoặc Escape là thao tác giao diện. Rời phòng là hành động riêng.
- Modal có một vùng cuộn theo theme khi nội dung vượt chiều cao. Chess960 dùng bộ chọn ngoài modal. Trên desktop bộ chọn ở cạnh bàn. Trên mobile bộ chọn nằm sát bàn để xem trực tiếp thế cờ.
- 3PC hiển thị ghế trống, Người/Bot, Ready, lượt, đồng hồ, loại phe và trạng thái kết nối của máy đang chơi. Hợp đồng hiện tại chưa có heartbeat theo ghế để hiển thị đối thủ 3PC mất mạng.
- Mã phòng là sáu chữ số. Quyền ghế, retry, đồng hồ và kết quả dùng backend hiện có.

## Phạm vi tích hợp

`index.html`, `script.js` và `style.css` chứa shell, badge, focus của modal Standard và điểm gắn bộ chọn Chess960. `assets/room-controls.css` dùng chung cho shell và shadow DOM 4PC. `board-annotations.js` thêm thao tác nhập trên renderer hiện có. Thay đổi trong các module 3PC, 4PC và Song Vương thuộc phần trình bày và điều khiển chú thích. Engine, evaluator, Edge, migration, Cron, RLS, audio và artwork khớp baseline.
