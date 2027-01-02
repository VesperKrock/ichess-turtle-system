# iChess V3 · Hotfix Bot Turtle/Bee

## Tái hiện trên GitHub Pages

Pages lúc điều tra đang phục vụ commit `6a0da5eddaf0ac1c8fd03777a44b07d6ecc28d20`. SHA-256 của `index.html` và `script.js?v=atomic-sound-r3` tải từ Pages khớp Git. Các module Turtle/Bee và `chess.js` trả HTTP 200.

- Chrome profile sạch. Bot Người Mới, Turtle 1, Turtle 2/3 và Bee 1/2 đều đáp trả ở cấu hình Trắng và Đen. Turtle 2 đáp trên Chrome cảm ứng 390×844.
- Sau khi lưu một ván Standard, F5 để phục hồi, rồi bắt đầu ván Màu Trắng. Turtle 2, Turtle 3 và Bee 1 đứng ở Lượt Đen sau `1.e4`. Cũng tái hiện Turtle 2 trên mobile mô phỏng. Bot đã được gọi nhưng nhận FEN khai cuộc với lượt Trắng và trả nước như `Nf3` hoặc `e4` cho Trắng. Engine từ chối nước vì bàn thật đã sang lượt Đen.
- Bee 2 đáp đúng khi giữ lựa chọn Bee 2 trong profile đã phục hồi. Tái hiện đứng lượt khi đang chơi Bee 2, đi `1.e4`, rồi đổi lựa chọn sang Bee 1 trước lúc callback chạy và chưa bấm Áp dụng. Ván đã áp dụng vẫn là Bee 2 nhưng callback gọi Bee 1 trên bàn cũ.
- Chrome không báo exception từ các nước bị từ chối. Lượt callback hoàn tất và UI vẫn ở Lượt Đen. Việc từ chối đúng luật ngăn ghi một nước Bot trái phép.

Bằng chứng có trong `%TEMP%/ichess-bot-standard-hotfix/pages-reproduction*.json`. [iChess Pages](https://vesperkrock.github.io/ichess-turtle-system/)

## Sửa lỗi

`script.js` dùng getter cho context của Turtle 2/3 và Bee 1, theo mẫu Turtle 1 đang dùng. Việc phục hồi và đổi biến thể có thể thay đối tượng `game`. Getter cho bộ chọn nước đọc đúng bàn đang chơi. `getBotMove()` dùng chế độ đã áp dụng để thay đổi bản nháp trên menu không đổi Bot của ván đang chạy. `index.html` đổi URL script thành `script.js?v=standard-bot-hotfix`.

Không có thay đổi trong module Bot, evaluator, mức khó, luật giáo dục, hình ảnh hoặc âm thanh. Bee 3 giữ cách truy cập hiện tại. QA gọi Worker trực tiếp vì menu Production không hiển thị Bee 3.

## Release QA

`node variants/tests/standard-bot-browser.mjs` kiểm mỗi Bot ở hai màu, các ca mobile bị ảnh hưởng, nhiều lượt hợp lệ, F5 lúc chờ Bot, Undo/Redo, Chơi lại, đổi mode trong lúc đang chờ, bản nháp Bee 2 và Worker Bee 3. Gắn `--production` để chạy lại cùng bộ test trên Pages sau deploy.

Từ đợt này, thay đổi `script.js`, `index.html`, router, game state, scheduler, menu mode hoặc UI dùng chung phải chạy smoke Bot trước khi phát hành, gồm nhiều lượt và F5 nếu ảnh hưởng engine hoặc scheduler. Giữ thêm regression Standard Local và Online, Song Vương, 4PC, Duck, Atomic và 3PC theo phạm vi release.

19/19 ca browser Bot local, 160/160 Node và 37/37 browser regression. Qa Atomic/Duck dùng backend cô lập và đã qua cả gameplay lẫn âm thanh. 3PC qua gameplay và Bot trong worktree riêng. Log lưu tại `%TEMP%/ichess-bot-standard-hotfix/`. Hai request tùy chọn là favicon và cấu hình Supabase local của website được nhận diện theo URL. Bài test báo lỗi nếu thiếu script Bot hoặc gặp lỗi JavaScript.

## Pages checkpoint

Commit hotfix dành riêng cho Bot. Chỉ push fast-forward khi QA đạt. Kết quả Actions, SHA-256 và smoke Production được ghi sau deploy. 3PC ở worktree riêng và chờ hotfix được kiểm trên website thật.
