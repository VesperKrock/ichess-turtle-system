# iChess V3 · Audit UX

Baseline `aaefb925ecd8c6ea5c28bc0d8c9d0e54426c7bbd`. Actions `53277374366` thành công và Pages đang phục vụ đúng commit. 3PC Production đã qua 14 ca Online người thật, ba phòng Bot và hồi quy các biến thể. Worktree polish tách từ chính commit đó.

| Biến thể | Hỗ trợ ở baseline | Điểm cần xử lý hoặc giới hạn |
| --- | --- | --- |
| Tiêu chuẩn | Local, Bot, Online, modal phòng chuẩn, lịch sử ván và Replay, annotation chuột phải | Dùng làm chuẩn. Bổ sung thao tác chú thích thay thế theo yêu cầu. |
| Turtle và Bee | Dòng Bot giáo dục, F5 và giới hạn trợ giúp theo chế độ | Giữ hotfix getter và mode đã áp dụng. Online dùng luồng Standard. |
| Song Vương | Local, Bot, Online, Replay và renderer riêng | Tái sử dụng khung modal hiện tại. Luật và Bot giữ nguyên. |
| Ba Lần Chiếu, Lên Đồi | Local, Bot, Online theo cấu hình hiện có, modal chung, Replay | Tách tên biến thể khỏi H1. |
| Chess960 | Local, Bot, Online, hai tập ID, preview, F5 và Replay | P1 modal che bàn lúc xáo. P1 thiếu nhập ID trực tiếp. Tái sử dụng quyền sửa và API setup hiện có. |
| Vịt và Nổ | Audio chuyên biệt, Local/Bot/Online, Replay và highlight | Chỉ hồi quy âm thanh và thao tác. Premove phụ thuộc luật hiện hành. |
| 3PC | Bàn A, Local/Bot/Online, hai luật thắng, Replay, đồng hồ Online, chú thích Online | P1 thiếu Focus và biên bản bên trái. P1 sảnh gắn cứng ở panel phải. P1 chú thích chưa có ở Local/Bot. Premove và Undo Online là N/A. |
| 4PC FFA và Teams | Bố cục nhiều cột, thẻ phe, Focus, modal Online, Bot server, Replay, chú thích chuột | Mượn bố cục cho 3PC. P2 điều chỉnh bề mặt modal và đường nhập chú thích. Giữ điều kiện thiết bị đang phát hành. |

Không xác định P0 ở baseline. P1 là vấn đề trực tiếp ảnh hưởng thao tác. P2 là khoảng cách về trình bày hoặc cách truy cập.

Audit chung kiểm âm thanh/mute, chọn ô, vòng bắt quân, lượt và chiếu, lịch sử/Replay, điều khiển bàn, đồng hồ/tái đấu, VI/EN, giao diện sáng tối, sáu theme, responsive, bàn phím/touch, reduced motion, F5, trạng thái rỗng/kết thúc và network. Phần so sánh chức năng và bằng chứng sau sửa nằm trong báo cáo handoff và các báo cáo QA chuyên đề.
