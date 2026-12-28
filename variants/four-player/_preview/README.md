# Mở preview Cờ vua 4 người

Giải nén toàn bộ ZIP hoặc dùng workspace iChess. Từ thư mục gốc, chạy lệnh dưới đây bằng Node.js.

```powershell
node variants/four-player/_preview/serve-preview.mjs
```

Mở [preview trong Chrome](http://127.0.0.1:8784/). Khi xem xong, nhấn Ctrl+C trong terminal. Server chỉ nghe trên máy hiện tại và phục vụ HTML, CSS, JS của preview cùng sáu ảnh quân. Dùng HTTP local cho artwork, lưu Focus và Copy.

- Chọn FFA hoặc Teams ở bên phải. Chọn Online để xem bốn đồng hồ, sau đó chọn Trạng thái người chơi để xem quân xám, Vua còn sống khi hết giờ hoặc reconnect.
- Chọn Bắt đầu để xem hộp thiết lập bốn ghế và đặt Người/Bot trong Cùng máy. Gõ tên hoặc để trống để dùng tên ghế.
- Chọn sáu theme bàn. Dùng Xoay bàn để kiểm tra hướng và thẻ ghế. Bấm Chế độ tập trung bên cạnh Phân tích ván rồi F5 để kiểm tra preference.
- Dùng Phân tích ván hoặc Lịch sử ván để xem biên bản khai cuộc mẫu. Copy xuất dữ liệu có header 4PC và luật đang chọn.
- Có thể đổi kích thước cửa sổ Chrome. Dùng Device Toolbar với loại thiết bị cảm ứng để xem tablet ngang 1024×768 hoặc màn hình điện thoại 390×844.

Preview dùng dữ liệu mẫu và có nút điều hướng/thiết lập thật để duyệt bố cục. Xem [thông số UI](../docs/UI_UX_SPEC.md), [ảnh và số đo](../qa/evidence/) hoặc [báo cáo Foundation](../../docs/FOUR_PLAYER_FOUNDATION_REPORT.md).
