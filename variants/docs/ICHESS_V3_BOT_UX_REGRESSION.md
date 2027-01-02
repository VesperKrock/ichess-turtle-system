# Bot · QA hồi quy UX

**PASS local.** Phạm vi là chỉ báo lượt Bot, các thao tác giao diện, giữ nước hợp lệ và trạng thái sau F5.

| Bộ kiểm | Kết quả |
| --- | --- |
| Bot Người Mới, Turtle 1/2/3, Bee 1/2/3 | 19/19 ca Chrome. Bot thực sự đáp trả. Ca desktop dùng cả hai màu, thêm mobile cho Turtle 2/3 và Bee 1/2. Đổi lựa chọn nháp vẫn giữ mode đã áp dụng. |
| 3PC Local/Bot | Worker thật đi hai ghế, hỗ trợ 2 người + 1 Bot. QA có timeout/fallback, Undo/Redo, F5, Review và hủy job cũ. Focus duy trì trong ván có Bot. |
| 3PC Online Bot | Backend PostgreSQL cô lập vẫn ghi hai nước Bot sau khi đóng toàn bộ context. Không dựa vào trình duyệt host. |
| 4PC Online Bot | Cả FFA và Teams ghi đến ply 4 khi toàn bộ context đã đóng. Preview dùng chính hàm xử lý Bot server trên phòng QA. |
| Bot biến thể 8×8 | Chess960 Fixed/Full có nước Bot thực, premove và F5. Duck có nước Bot khi âm thanh đang chạy. Atomic chạy WASM và premove. |

Hotfix `9ecd990` còn nguyên trong lịch sử nhánh. Ngưỡng, evaluator và lịch scheduler của bản phát hành giữ nguyên. Các bài test server cục bộ dùng wake trong tiến trình QA. Cron managed của Production đã có bằng chứng smoke ở checkpoint release trước polish.
