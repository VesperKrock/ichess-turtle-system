# 3PC R2.1 · Benchmark Bot dài

Seed `853219`, sáu ply mở đầu, 42 node/nước, trần 320 ply Bot. Ba cách luân phiên ghế Dễ/Vừa/Khó được chạy trên cả hai chế độ. Hai chế độ có cùng trace ở ba ván tương ứng vì không có loại phe trước khi hòa. Đây là mẫu ba quỹ đạo khác nhau, chạy sáu lần.

| Cấu hình theo Thục/Ngô/Ngụy | Kết quả R2 cho mỗi ruleset | Ply Bot | Số lần gặp lại thế | Thử phạt lặp khi đang có lợi |
| --- | --- | ---: | ---: | --- |
| Dễ / Vừa / Khó | Hòa lặp ba lần | 183 | 7 | Hòa thiếu lực, 207 ply |
| Vừa / Khó / Dễ | Hòa lặp ba lần | 175 | 8 | Hòa 50 vòng, 289 ply |
| Khó / Dễ / Vừa | Hòa lặp ba lần | 197 | 7 | Chưa kết thúc tại 320 ply |

R2 hoàn thành 6/6 ván khai cuộc bằng hòa hợp lệ với 1.110 nước Bot hợp lệ. Phép thử phạt lặp cùng seed và node giảm số lần gặp lại thế, nhưng chỉ hoàn thành 4/6 ván, mọi ván hoàn thành đều hòa và không tạo thêm thắng. Giữ evaluator R2. Hai ván chạm trần của phép thử không được tính hòa.

Trong mẫu R2 từ khai cuộc, mỗi ván có 42–43 lượt bắt quân và 2–3 phong cấp. Không bỏ phong cấp khả dụng, không để Vua phe vừa đi bị chiếu, và không bỏ nước thắng ngay ở 72 lượt được rà hết. Các thế bắt đầu từ cuối ván thắng trong cả hai chế độ. Thế hai ghế sau loại tự động có 18 nước an toàn, bốn lượt gây chiếu, không bắt thêm quân và còn vòng lặp ở trần ngắn của fixture. Ở ván dài, các chuỗi chiếu và né chiếu lặp lại khi còn 5–6 quân. Mẫu này chỉ ra việc chuyển ưu thế thành chiếu hết là phần yếu cần nghiên cứu thêm. Chưa có mẫu đủ để đo Elo hay kết luận thiên lệch ghế.

`node variants/three-player/qa/bot-longgame.mjs` xuất trace SHA-256 và số liệu vào `%TEMP%/ichess-3pc-r21/bot/`. Kết quả thử nghiệm đối chứng và patch thử nằm cùng thư mục. Browser QA đã kiểm Bot Worker, timeout/fallback, Undo/Redo, Reset, F5, cấu hình ghế và hai chế độ.
