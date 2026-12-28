# Giao diện 4PC để duyệt

[Hướng dẫn mở preview](../_preview/README.md) · [Ảnh và số đo QA](../qa/evidence/)

## Bố cục

Giữ tiêu đề iChess, heading Cờ Vua Truyền Cảm Hứng, biên bản và lịch sử bên trái, bàn ở giữa, cài đặt bên phải và footer tác giả. Dùng hệ màu nền/surface, chữ Arial và các trạng thái điều khiển kiểu iChess V3. Mô phỏng Online dùng bốn đồng hồ, sát bốn hướng như nguyên tắc bố trí bàn 4PC. Thẻ được đặt trong khoảng góc khuyết, sát hướng chủ của mỗi đội quân. Đỏ dưới-trái, Xanh dương trên-trái, Vàng trên-phải và Xanh lá dưới-phải khi nhìn từ Đỏ. Xoay bàn cập nhật vị trí thẻ và tọa độ hiển thị theo ghế.

- Bàn dùng kích thước nhỏ hơn giữa chiều ngang còn lại của cột giữa và chiều cao còn lại sau trạng thái lượt. Giữ ô vuông và mặt nạ 160/36. Bảng biên bản cuộn nội bộ khi dài.
- Thẻ ghế hiển thị tên, màu, team nếu có, điểm FFA kèm icon quân bắt và đồng hồ nếu Online. Không avatar, Elo, quốc kỳ hoặc chat. Icon lấy hình quân iChess. Trạng thái mẫu phân biệt bị loại, hết giờ còn Vua tự đi và đang kết nối lại. Các clock và tên trong preview là ví dụ.
- Cùng máy không đồng hồ, setup cho 4 ghế tự chọn Người/Bot và tên. Teams hiển thị đội cạnh ghế. Online hiển thị Người ở cả 4 ghế, mục Thông tin bàn nêu mã và time control mẫu. Mẫu Bắt đầu mở setup, submit đưa về vị trí xuất phát đã chọn.
- Focus đặt ngay sau Phân tích ván. Khi mở, giữ nút thoát ở cùng thanh công cụ, bàn, thẻ ghế và trạng thái lượt. Giữ F5 bằng `ichessVariants.four-player.focus.v1`. Ứng dụng sau tích hợp áp class chỉ trong root 4PC để tránh selector ăn sang Standard/Song Vương.
- Tablet ngang 1024×768 có đầy đủ ba cột và điều khiển. Prototype kiểm chiều ngang/cao kết hợp con trỏ coarse. Ở thiết bị chạm dưới ngưỡng 900 px ngang hoặc 570 px cao, hiện “Cờ vua 4 người được tối ưu cho laptop/PC hoặc máy tính bảng nằm ngang.” Desktop cửa sổ hẹp chuyển panel xuống dưới. Không zoom/pan trong bản đầu. Ngưỡng là đề xuất thực dụng dựa trên chiều ô có thể dùng, duyệt lại bằng thiết bị thật.

## Biên bản và phân tích

Mỗi vòng hiển thị bốn ô theo thứ tự Đỏ, Lam, Vàng, Lục. Chọn nước chuyển sang khung mẫu và đánh dấu nước đang xem. Giữ Copy, lịch sử, trước/sau và bố cục công cụ Replay. Dùng header `4PC` và metadata FFA/Teams theo [kiến trúc](ARCHITECTURE.md). Luồng Phân tích ván của preview đọc 12 bước khai cuộc dựng sẵn. Thế trung cuộc và trạng thái người chơi là các fixture minh họa UI riêng. Lịch sử thực, parser và Replay sản phẩm nằm ở chặng sau. Preview ghi `[Sample "true"]` trong biên bản mẫu.

## Màu quân và tương phản

Theme dùng cặp màu sáng/tối đúng `BOARD_THEMES` và key preference `ichessBoardTheme` hiện có. Identity bốn phe lưu theo ghế; màu render là palette xác định theo theme. PNG quân trắng iChess mang silhouette và chi tiết bề mặt. Tô màu bằng mask và lớp artwork, viền sáng `#fff4e1` hoặc tối `#12151b` chọn theo màu ô. Chuyển theme giữ đúng ghế, trả lại theme cũ tái tạo đúng palette. Theme, màu render và Focus thuộc thiết bị.

Bảng đo tương phản sRGB từ token thực của preview. Mỗi ô số ghi **lớp màu quân so với ô sáng / ô tối**. Cột viền dùng hai màu viền thực đã chọn và là đường bao đọc được trên ô tương ứng. Các ô số dưới 3 cho biết lý do cần viền. Tỷ lệ token chưa tính khử răng cưa, texture và lớp highlight. QA ảnh dùng cả bốn phe, hai loại ô và art quân bắt.

| Theme và màu ô sáng / tối | Đỏ | Xanh dương | Vàng | Xanh lá | Viền so với ô sáng / tối | Review |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| Cổ điển `#eed7ad / #b88761` | 2.40 / 1.07 | 2.16 / 1.04 | 1.18 / 1.90 | 1.66 / 1.35 | 13.02 / 5.81 | [Ảnh](../qa/evidence/screenshots/theme-classic-1440x900.png) |
| Đại dương `#cfe2f3 / #456fd0` | 2.04 / 1.75 | 1.79 / 1.99 | 1.23 / 2.89 | 1.57 / 2.26 | 13.78 / 4.34 | [Ảnh](../qa/evidence/screenshots/theme-ocean-1440x900.png) |
| Rừng `#d8f0ab / #527d27` | 2.49 / 1.58 | 2.22 / 1.77 | 1.35 / 2.91 | 1.56 / 2.51 | 14.77 / 4.46 | [Ảnh](../qa/evidence/screenshots/theme-forest-1440x900.png) |
| Hoa hồng `#efd1dc / #a84a65` | 1.83 / 2.11 | 2.08 / 1.86 | 1.10 / 3.52 | 1.57 / 2.47 | 12.90 / 5.03 | [Ảnh](../qa/evidence/screenshots/theme-rose-1440x900.png) |
| Gỗ tối `#d5b07a / #6b452a` | 1.52 / 2.70 | 1.21 / 3.41 | 1.22 / 5.01 | 1.03 / 3.99 | 8.98 / 7.68 | [Ảnh](../qa/evidence/screenshots/theme-darkWood-1440x900.png) |
| iChess Đỏ `#f8e8d0 / #a83246` | 2.15 / 2.52 | 2.28 / 2.39 | 1.38 / 3.94 | 1.73 / 3.14 | 15.19 / 6.01 | [Ảnh](../qa/evidence/screenshots/theme-iChessRed-1440x900.png) |

Bảng QA Chrome lấy viewport trước và sau Focus. Desktop và tablet không có overflow ngang. Kích thước document bằng viewport ở chế độ thường và Focus.

| Viewport | Bàn thường | Focus | Evidence |
| --- | ---: | ---: | --- |
| 1920×1080 | 955 px | 1002 px | [Thường](../qa/evidence/screenshots/ffa-1920x1080.png) · [Focus](../qa/evidence/screenshots/focus-1920x1080.png) |
| 1440×900 | 775 px | 822 px | [Thường](../qa/evidence/screenshots/ffa-1440x900.png) · [Focus](../qa/evidence/screenshots/focus-1440x900.png) |
| 1366×768 | 643 px | 690 px | [Thường](../qa/evidence/screenshots/ffa-1366x768.png) · [Focus](../qa/evidence/screenshots/focus-1366x768.png) |
| 1280×720 | 595 px | 642 px | [Thường](../qa/evidence/screenshots/ffa-1280x720.png) · [Focus](../qa/evidence/screenshots/focus-1280x720.png) |
| 1024×768 | 624 px | 690 px | [Tablet cảm ứng](../qa/evidence/screenshots/tablet-touch-1024x768.png) · [Focus](../qa/evidence/screenshots/focus-1024x768.png) |
| 390×844 | Thông báo | — | [Điện thoại cảm ứng](../qa/evidence/screenshots/mobile-390x844.png) |

[Teams Online](../qa/evidence/screenshots/teams-online-1440x900.png) · [Setup](../qa/evidence/screenshots/teams-setup-1440x900.png) · [FFA Online có người bị loại](../qa/evidence/screenshots/ffa-online-status-1440x900.png) · [Focus có đồng hồ và điểm](../qa/evidence/screenshots/focus-online-status-1440x900.png) · [Replay mẫu](../qa/evidence/screenshots/replay-4pc-1440x900.png)
