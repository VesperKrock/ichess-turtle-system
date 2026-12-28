# Kiểm kê tái sử dụng iChess

HEAD xác minh `b89f8bc719a1d8646a89fd701a621c2ad48c6ca9`, nhánh `main`, origin `VesperKrock/ichess-turtle-system`. Worktree lúc bắt đầu có tệp untracked từ các đợt trước. Foundation làm việc tại chỗ và giữ các tệp đó.

| Thành phần | Quyết định | Evidence và ranh giới |
| --- | --- | --- |
| Shell ba cột và footer | Dùng nguyên | `index.html` có `.left-panel`, `.board-area`, `.side-panel` và `#authorCredit`. `style.css` cung cấp token, shell bài trí và thiết lập giao diện. 4PC dùng grid riêng trong vùng bàn do hình học chữ thập. |
| Board renderer | Mở rộng | Standard `renderBoard`, `displaySquare`, `squareToDisplay` trong `script.js`. Song Vương dùng các ô `.square[data-square]` và ưu tiên input/promotion trong `offline-controller.mjs`. Giữ cấu trúc presenter, mở rộng hợp đồng hình học, dùng renderer 4×4 cánh trên grid 14×14 và mask 160 ô. |
| Artwork quân cờ | Dùng nguyên | `assets/pieces/ichess` PNG/SVG hiện có và `setPieceContent`. 4PC dùng hình và texture gốc rồi tô sắc phe và viền, như preview dùng sáu PNG quân trắng. |
| Theme và preferences | Dùng nguyên | `BOARD_THEMES`, `applyBoardTheme`, `ichessBoardTheme`, biến CSS trong `script.js` / `style.css`. Sáu theme Classic/Ocean/Forest/Rose/Dark Wood/iChess Red. Dùng bảng màu bàn có sẵn. Thêm palette bốn ghế và Focus 4PC ở preferences local. |
| Chú thích bàn | Trích xuất phần dùng chung, đã áp dụng | `board-annotations.js` lấy SVG và toggle Standard. `script.js` giữ adapter Standard, `offline-controller.mjs` bọc Local/Bot/Online. `style.css` giữ lớp `.annotation-layer`. `replay/replay.js` có overlay và chấm nước riêng, giữ ngoài bản trích xuất gameplay này. |
| Modal tạo phòng / Thông tin bàn | Mở rộng | Các modal Standard trong `index.html`, luồng Song Vương `online/ui.mjs`, `online/client.mjs`. Tái dùng thành phần form, status, picker và code 6 số. Thiết kế lobby 4 ghế có readiness và team labels. |
| Biên bản, Copy, Replay | Mở rộng | `moveHistoryScroll`, `copyHistoryButton`, `replay/`; Song Vương có `twinKingsMoves` và `manual-review.mjs` xuất variant header. Dùng lại bố cục, router theo header, bảng 4 cột, bản ghi 4PC riêng. |
| Lịch sử, Undo/Redo và F5 | Mở rộng | `ichessMainGame.v1`, `ichessGameHistory.v1`, `offline-session.mjs`, `restoreSession`, `undo/redo` của controller. 4PC cần format version riêng và con trỏ event cho bốn lượt/điểm, phục hồi ghế, Bot ticket và Online token. |
| Menu Loại cờ và Chế độ | Mở rộng | `#chessTypeSelect`, `#variantSelect`, `#modeSelect`, `applySettingsButton`. Thêm nhánh 4PC và setup bốn ghế trong lần được duyệt, cơ chế đổi biến thể dùng cách hiện tại. |
| Đồng hồ / trạng thái | Mở rộng | Status trong `script.js`, ghế top/bottom trong `index.html`, `online/clock.mjs` và `online/ui.mjs`. Tái dùng trình bày đồng hồ và nội suy thời gian, cần 4 ô ghế, thời điểm tới lượt và reason code riêng. |
| Worker Bot | Mở rộng | `bots/bee3-worker.js`, `variants/twin-kings/bot-runner.mjs` và `bot-worker.mjs` có vòng đời/cancel. Dùng lại mẫu tích hợp, 4PC cần đánh giá và thuật toán riêng như tài liệu Bot. |
| Supabase adapter và phòng | Mở rộng | `online-supabase.js`, `variants/twin-kings/online/` có transport, service, snapshot, CAS và clock. Mượn interface và mô hình lỗi. Tạo contract cho bốn người và route tường minh do storage/logic 2 ghế khác. |
| Engine 4PC | Bắt buộc viết mới | `chess.js` và `variants/twin-kings/engine.mjs` fixed 8×8 và hai phe, Bot Turtle/Bee dùng move generator và mode Standard. Core mới dùng chung FFA/Teams. Foundation ghi contract. |

Hành vi Standard được giữ nguyên với click xóa, toggle phải, mũi tên theo theme, trước/sau flip, giải Replay nội tuyến và các lệnh hủy premove hiện có. Song Vương gom Local/Bot/Online vào controller đã có, giữ chọn quân và premove khi dùng chuột phải. Cùng một CSS overlay không bắt sự kiện. Chỉ `index.html`, `script.js`, `offline-controller.mjs` và module mới thuộc thay đổi gameplay. Media, engine, Bot, Replay sản phẩm và code backend nằm ngoài diff. Bài QA Online viết vào PostgreSQL WASM cô lập.

Quy ước “mở rộng” ở đây là thay đổi được đề xuất cho các chặng sau, ngoại trừ chú thích đã thực hiện. [Kiến trúc](ARCHITECTURE.md) · [Báo cáo](../../docs/FOUR_PLAYER_FOUNDATION_REPORT.md)
