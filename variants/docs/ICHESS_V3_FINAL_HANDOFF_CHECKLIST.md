# iChess V3 · Handoff polish

Baseline Production `aaefb925ecd8c6ea5c28bc0d8c9d0e54426c7bbd`. Candidate local `f0c06564447cb9411f209866089761a622773020` trên `local/v3-ux-polish`. Bản Production giữ checkpoint trước polish. Nghiệm thu bằng gói `ICHESS_V3_UX_REVIEW.zip` và [preview local](http://127.0.0.1:8818/ichess-turtle-system/).

| Checkpoint | Trạng thái |
| --- | --- |
| P1 Audit và baseline | **PASS.** Ảnh gốc ở cùng viewport cho các cặp so sánh chính. |
| P2 3PC presentation | **PASS.** Bàn 96 ô, 48 quân, scoresheet, Focus, thẻ phe, đồng hồ, Replay và F5. |
| P3 Modal Online và Chess960 | **PARTIAL.** Modal, sao chép mã, ghế, Ready, đồng hồ, luồng phòng và Chess960 đều PASS. Backend 3PC hiện không trả heartbeat theo ghế, nên chưa có chỉ báo riêng khi đối thủ mất mạng. Giữ chỉ báo kết nối lại của máy đang chơi. |
| P4 Annotation | **PASS.** Desktop, touch, bàn phím, zoom/pan, đổi theme và thao tác trên board 8×8/3PC/4PC. |
| P5 Handoff và hồi quy | **PASS local.** Preview và gói ảnh sẵn cho Owner. |

222/222 test Node, 37/37 browser regression, 19/19 Turtle/Bee, 15/15 ca review và 0 lỗi JavaScript/asset bắt buộc trong các ca review. Bộ Chess960, 3PC Online/Bot, 4PC Online/server Bot, Atomic và Duck có kết quả riêng. Danh mục QA và ảnh trước/sau nằm trong ZIP.

## Cách thử

1. Chọn **Loại cờ** rồi **Biến thể**. Chọn **Cùng máy**, **Bot** hoặc **Online** ở nơi có hỗ trợ, sau đó bấm **Áp dụng**. Dòng Turtle/Bee dùng bộ chọn của Cờ Tiêu Chuẩn.
2. [3PC Local](http://127.0.0.1:8818/ichess-turtle-system/?3pc=1&seats=human) và [3PC Bot](http://127.0.0.1:8818/ichess-turtle-system/?3pc=1&play=1) cho phép chọn từng ghế trong **Người chơi**. Chọn chế độ thắng rồi bấm **Bắt đầu ván mới**. Có Hoàn tác, Làm lại và **Xem lại** trong biên bản.
3. [3PC Online](http://127.0.0.1:8818/ichess-turtle-system/?3pc=1&online=1) mở **Thông tin bàn**. Tạo phòng hoặc nhập đúng sáu số, giữ số 0 ở đầu. Chọn ghế và Sẵn sàng. Chủ phòng bấm Bắt đầu. Escape hoặc nút × chỉ đóng thông tin bàn. Dùng **Rời sảnh** hoặc **Bỏ cuộc** theo trạng thái.
4. Trong Chess960, chọn **Full 960**, nhập `#134` và bấm **Dùng mã**. **Xáo trộn** đổi thế ngay trên bàn. Với Online, mở bộ chọn từ **Thế xuất phát Chess960** trong modal. Khách xem thế đang dùng, chủ phòng có quyền sửa trước ván.
5. Chuột phải trên ô tạo vòng tròn. Kéo chuột phải giữa hai ô tạo mũi tên. Trên touch, bật **Chú thích**, chọn vòng tròn hoặc mũi tên rồi chạm một hoặc hai ô. Bấm **Xóa** để dọn lớp chú thích.
6. **Chế độ tập trung** mở rộng bàn 3PC và giữ lượt, đồng hồ cùng nút thoát. Thoát Focus để dùng lại các panel. 4PC tiếp tục dùng nút Focus có sẵn.

## Giới hạn và nghiệm thu

- Chú thích chỉ ở máy đang chơi và bắt đầu trống sau F5. 3PC dùng History/Replay của ván hiện tại và dữ liệu ván trước sẵn có trong phòng. Premove và Undo Online 3PC là N/A. Âm thanh Local 3PC dùng phạm vi hỗ trợ hiện hành.
- 4PC giữ điều kiện kích thước thiết bị hiện có. Kết quả Pixel 7/iPhone 13 là giả lập Chrome. Preview Online nhiều người dùng PostgreSQL cô lập và dữ liệu demo. Modal Standard sử dụng adapter thử cục bộ.
- Owner nghiệm thu bốn nhóm ảnh và tương tác chính gồm bố cục 3PC/Focus, modal Online, Chess960 `#134`, và chú thích ở các bàn. Sau khi Owner duyệt ảnh mới thực hiện checkpoint release riêng với Actions, SHA-256, smoke và mốc rollback `aaefb92`.

## P6 · Phát hành cuối

Owner đã duyệt bốn chỉnh sửa P6 và cho phép phát hành khi QA cùng ZIP cuối đạt gate. [Báo cáo P6](ICHESS_V3_P6_POLISH_REPORT.md)

- [x] Phân nhóm cột phải 3PC, mở biên bản mặc định và giữ bàn ở 100% không cuộn.
- [x] Gọn modal 3PC/Chess960 và giữ nút đóng 44×44 px, thao tác Ready, Escape và chọn vị trí.
- [x] Canh Focus, badge và liên kết phụ. Giữ vị trí dọc của bàn qua thao tác Focus.
- [x] So sánh bố cục trước/sau trên desktop, laptop, iPhone và Pixel giả lập.
- [ ] Xác nhận Actions, commit Pages, SHA-256 và smoke của chính commit đã phát hành. Kết quả sau deploy ghi trong báo cáo release.

Giới hạn presence 3PC từ P3 được chấp nhận cho đợt phát hành giao diện. Mốc rollback là commit Production `aaefb925ecd8c6ea5c28bc0d8c9d0e54426c7bbd`.
