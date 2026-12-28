# Roadmap 4PC · cổng duyệt

Gameplay Offline, Bot và Replay đã chạy trong bản local QA với `ichess-4pc-offline/1`. Luật còn các mục đối chứng PARTIAL. Cổng duyệt đang mở cho chủ sở hữu, chưa sang Online. [Báo cáo Gameplay](../../docs/FOUR_PLAYER_GAMEPLAY_REPORT.md)

| Chặng | Phạm vi | Điều kiện qua cổng |
| --- | --- | --- |
| Foundation (lượt hiện tại) | Chú thích dùng chung đã áp dụng cho Song Vương, đối chiếu luật, preview 4PC, theme, kiến trúc, Bot design, ZIP | Chủ sở hữu xem ZIP, screenshots, QA và danh sách quyết định. Foundation dừng tại đây. |
| 1. Luật và fixture | Đối chứng preset hiện hành, đóng điểm mơ hồ, quyết định khác biệt iChess, version ruleset và fixture độc lập cho FFA/Teams | Có biên bản đối chứng chính thức của các nhánh khó. Bảng luật, sổ điểm và quyền timeout được duyệt. |
| 2. Shared core và cùng máy | Một engine core, ruleset, renderer 4PC gắn vào iChess và cấu hình bốn ghế; theme, focus, lịch sử/F5; tích hợp chú thích khi có bàn thật | Fixture core, đồng nhất trạng thái/điểm qua Undo/Redo, iChess hiện hành qua regression, tablet chơi được. |
| 3. Replay và Bot | Copy/Replay có router version, Worker cùng core, benchmark FFA/Teams và đủ cấu hình Người/Bot | Luật nhất quán giữa ván, replay và Worker. Baseline chuẩn và mục tiêu thời gian được nghiệm thu. |
| 4. Contract Online và nghiệm thu cô lập | Bốn người thật, phòng sáu số, bốn clocks, reconnect, timeout, idempotency, adapter và test bốn trình duyệt | Có phê duyệt riêng về thay đổi hạ tầng. Qua fixture concurrent/clock/endgame, giữ rooms cũ và quyền truy cập. |
| 5. Release gate | Soát tích hợp cuối, rollback/canary theo rollout được chủ sở hữu duyệt | Có bản phê duyệt phát hành riêng. |

## Quyết định trước lần triển khai kế tiếp

1. Duyệt ngoại hình bốn phe và vị trí thẻ ghế, kích thước tối thiểu tablet, Focus giữ trạng thái theo biến thể, bảng vòng 4 cột. Preview dùng thẻ trong góc khuyết và Teams hiển thị phe/đội và quân bắt.
2. Chốt cách xử hòa điểm và Claim Win. Đề xuất bỏ Claim Win ở bản đầu để nhất quán với yêu cầu bỏ Resign. Cần fixture Chess.com cho ngưỡng thưởng +40, pat theo số ghế, quy công multi-check/mate, bắt Vua trái lượt và cách đếm 50-move.
3. Trước Online, duyệt cửa sổ reconnect/timeout, ngoại lệ hủy ván sớm và time control mặc định. Quyết định tính hợp lệ điểm do Vua tự đi nhận. Fixture Vua không có nước và bắt quân được bảo vệ là điều kiện trước khi áp contract.
4. Trước triển khai Bot/Replay, chốt Undo khi có Bot, giới hạn thời gian thiết bị mục tiêu và định dạng trao đổi nội bộ 4PC. Kiểm có cần xuất chuẩn PGN4 ở chặng đó.

Foundation không phải phê duyệt để bắt đầu gameplay. [FFA](RULES_FFA.md) · [Teams](RULES_TEAMS.md) · [UI](UI_UX_SPEC.md)
