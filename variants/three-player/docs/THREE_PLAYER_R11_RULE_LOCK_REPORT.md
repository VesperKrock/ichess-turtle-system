# 3PC R1.1 · Khóa luật

**PASS local.** Cả hai chế độ xử phán quyết trước lượt từ một nước hợp lệ đã được kiểm chứng. First Checkmate ghi đủ ba vai trò. Last Survivor giữ quân đông cứng trên bàn và giữ lượt cho ghế được ghi công.

Sau một nước hợp lệ, cả attack map của hai đối thủ đều không đánh vào Vua của người vừa đi. Ở lượt kế tiếp, người vừa đi là một trong tối đa hai đối thủ, nên tối đa một Vua đối thủ còn khả năng bị bắt. Mọi lần loại giảm số ghế sống, vì vậy phán quyết không lặp vô hạn. Fixture nhập có hai Vua đích giữ trạng thái dừng và không ghi thắng. Fixture nhập một đích thiếu chuyển tiếp hợp lệ cũng dừng. [Luật ba người](https://greenchess.net/rules.php?type=three-player) · [Luật tự bảo vệ Vua](https://greenchess.net/rules.php?item=check)

| Bài kiểm | Kết quả |
| --- | --- |
| Geometry và luật | 34/34 test Node. Chạy ba hoán vị ghế, chiếu mở, quân ghim, hai Vua đích nhập, chặn đường bằng quân đông cứng, cả hai chế độ thắng. |
| Cập nhật nguyên tử | Kiểm quyền nhập thành của ghế bị loại, en passant của ghế được đi tiếp, vòng lượt, một sự kiện loại ở cùng ply và đích bắt Vua đông cứng. |
| Browser | Tạo sự kiện loại từ nước đi trên bàn. Kiểm sự kiện riêng trong History, xem lại đúng frame, Undo/Redo, F5 và dữ liệu R1 cũ giữ nguyên. |
| Version | `green-3pc-local-v2`. Bản R1 cũ giữ theo khóa cũ, dữ liệu khác version không được replay tự động. |

Worktree 3PC bắt đầu từ `77ef28a` với Audio Production `6a0da5e` trong ancestry. Bàn, ID và các bài fixture R0 được giữ. Log Chrome ở `%TEMP%/ichess-3pc-r2/r11/gameplay.log`. [Nhật ký luật](RULES_DECISION_LOG.md)
