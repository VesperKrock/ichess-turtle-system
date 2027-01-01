# QA R0 · Cờ vua 3 người iChess V3

**PASS kỹ thuật R0. Chờ Owner duyệt hình bàn và sơ đồ nước đi.**

Mở [preview local](http://127.0.0.1:8793/?3pc=1). Từ trang iChess local cũng có thể chọn **Cờ biến thể → Cờ vua 3 người (R0) → Bắt đầu / Áp dụng**. Phần **Thế cờ** có khai cuộc và các mẫu Xe, Tượng, Mã, Tốt, Hậu, Vua và chiếu từ hai phe. Bấm hoặc kéo quân để thấy ô đích và nước thử vừa đi. **Hiện ID ô** hiển thị đủ 96 ID. Zoom đến 200%, sau đó kéo từ ô trống để dịch bàn. Nút **Đặt lại thế cờ** khôi phục mẫu đang xem. Nút **Về bàn iChess** trở lại ván trước.

## Tiêu chí kiểm thử

| Tiêu chí | Kết quả |
| --- | --- |
| 96 ô, 32 mỗi khu, 48 quân đúng đội hình và ba phe | PASS đối với cả hai ID ruleset. |
| Đường bao lục giác, không trùng và không hở | PASS. Kiểm lồi và diện tích của 96 đa giác, kiểm các trục phân tách giữa từng cặp và hit-test ở tâm cùng bốn điểm gần góc mỗi ô. |
| Kết nối cạnh/góc hai chiều, đích đi xuyên tâm và đổi khu | PASS. Cả 96 ô liên thông. So từng kết nối, màu ô, đa giác, đích đi sau xoay ghế cho cả sáu loại quân. |
| Đối chứng độc lập với Green Chess | PASS cho 10 sơ đồ Xe/Tượng/Hậu/Vua/Mã và bốn vị trí Tốt. Mã có 10 đích tại W-d4. Tượng và Tốt có hai nhánh chéo ở tâm. Vua bị chặn bước chéo khác màu ở tâm. |
| Kiểm tra Vua và vật cản | PASS. Tập kiểm thử có hai phe cùng chiếu, nước xen kẽ giải vây, chiếu mở, thế hết nước không chiếu, quân đông cứng, hình học en passant và ô nhập thành chịu hai nguồn tấn công. |
| Sáu theme và artwork | PASS trong Chrome. Kiểm từng cặp màu gốc của iChess và 12 asset Standard. Phe Ngô giữ silhouette của cùng bộ quân, phủ xanh ngọc và có dấu hình thoi. Màu lõi và viền của dấu đạt tỷ lệ 13,03:1. Trên từng màu ô trong sáu theme, ít nhất một trong hai màu của dấu đạt 4,35:1. Ảnh mô phỏng thang xám Chrome giữ dấu hình thoi phân biệt phe. |
| Desktop và mobile | PASS trên Chrome tại 1440×1000 và mô phỏng cảm ứng 390×844. Chọn, kéo thả, hiển thị chiếu, chuyển thế, zoom, bật ID và khôi phục ván Standard khi rời preview. |
| Standard và biến thể đã phát hành | PASS. Bàn Standard có cùng tọa độ, kích thước và 64 ô như baseline ở hai viewport. Mở được Song Vương, Cờ Ba Lần Chiếu, Cờ Vua Lên Đồi, Chess960, Cờ Vịt, Cờ Nổ và 4PC. Tổng cộng 117 bài Node PASS, gồm 19 bài 3PC và 98 bài hồi quy có sẵn. |
| Trang và asset | PASS. Không có lỗi trang, lỗi console, yêu cầu ra ngoài localhost hoặc HTTP lỗi trong bài kiểm trình duyệt. |
| Phán quyết và nước đặc biệt | OPEN theo phạm vi R1. Các fixture R0 xác minh điều kiện hình học và ô an toàn. Chính sách, ranh giới và fixture phán quyết nằm trong [nhật ký luật](RULES_DECISION_LOG.md). |

## Chạy lại

Tại worktree R0, dùng Node 22 và Chrome. Máy kiểm thử dùng Playwright đã có sẵn thông qua biến môi trường `PLAYWRIGHT_MODULE` trỏ đến `playwright/index.mjs`. Nếu dự án môi trường đã resolve được `playwright`, bỏ biến này. Tập ảnh viết ra thư mục `ichess-3pc-r0-qa` trong thư mục tạm, hoặc theo đường dẫn `THREE_PLAYER_EVIDENCE`.

```powershell
node variants/three-player/qa/serve.mjs 8793
node --test variants/three-player/tests/foundation.test.mjs
node variants/three-player/qa/browser.mjs
```

Server chỉ bind `127.0.0.1`. Nó dùng cấu hình backend local mock và không nạp CDN Supabase, cho phép kiểm regression offline trong cùng app shell. Đường ra Online, replay, Bot và lưu phiên 3PC thuộc các checkpoint sau. Kiểm cảm ứng chạy qua Chrome mô phỏng. Độ chính xác vòng đời thao tác trên Safari và thiết bị thật chưa được kiểm.

## Phạm vi Git

Baseline R0 là `0aa22d0f6a060c42cc5dcb348cdc09f6636f7b45` trong worktree riêng `E:\Cờ Vua\co-vua-3pc-r0` (detached). Worktree `E:\Cờ Vua\co-vua` ở `07172f996e41787038ad02f678670eb8404e760d` có thay đổi có sẵn. Digest của `git status --porcelain=v1 -z -uall` ở worktree gốc khớp trước và sau. Bản R0 chỉ sửa điểm vào trong `script.js` và thêm `variants/three-player/`. Đợt kiểm không thực hiện push, Pages deploy, thao tác Supabase hoặc migration.

Bàn A và đường đi đã kiểm qua nguồn ở [đặc tả topology](BOARD_TOPOLOGY_SPEC.md). [Đề xuất Bot](BOT_ARCHITECTURE_PROPOSAL.md) dành cho R2. Gate Owner là bước kế tiếp trước khi triển khai R1.
