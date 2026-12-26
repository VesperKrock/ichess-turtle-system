# Song Vương V3 · Production và rollback

Phạm vi chỉ gồm Vesper Krock Pages và project `wbdegnlpcetjugkqaszn`. Mốc Pages trước release là `759b21da04cb4071e08af554201f6829944255e1`. Catalog trước triển khai xác nhận Standard có hai RPC với quyền anon, bốn bảng bật RLS, namespace Song Vương chưa tồn tại và chưa có Edge `tk-online`. Supabase Backups API trả danh sách trống và PITR tắt. Đã giữ bản chụp catalog Standard ngoài repository và SHA-256 trong evidence. Migration chỉ tạo đối tượng Song Vương, không chụp hay sửa hàng dữ liệu Standard để triển khai.

## Backend

1. Dùng file `variants/twin-kings/online/migration.sql`. Kiểm catalog và SHA trước/sau. Migration đã kiểm thử transaction và chỉ chạm schema Song Vương cùng năm RPC `tk_*`. Standard Online giữ nguyên grants, schema và RPC. Lookup mã phòng Standard dùng publishable key và quyền đọc anon hiện có.
2. Đóng `supabase/functions/tk-online/index.ts` để import `./online/edge-entry.ts`, chép các module server trong `online/` và `engine.mjs` vào đúng vị trí để import tương đối. Deploy riêng slug `tk-online`; endpoint nhận publishable key bằng `apikey`, CORS chỉ cho origin Vesper Krock và credential ghế riêng cho từng thao tác. Service-role lấy từ biến môi trường Supabase cung cấp. [Supabase Edge environment variables](https://supabase.com/docs/guides/functions/secrets) · [Edge authentication](https://supabase.com/docs/guides/functions/auth)
3. Để tạm dừng cấp phòng hoặc ghế mới, đặt `TK_ACCEPT_NEW_ROOMS=false` qua quyền chỉnh secret. Nếu tài khoản chỉ được deploy Edge, redeploy cùng source với một dòng `const allowAdmission = false` trong entry point. Giữ origin, RPC, route và logic snapshot/action hiện có để các ghế cũ khôi phục, đánh tiếp hoặc rời. Chờ drain trước khi tắt UI; giữ dữ liệu phòng để khôi phục theo chính sách lưu trữ.
4. File `variants/tools/twin-kings-release-rollback-empty.sql` dùng cho rollback SQL *chỉ khi bảng phòng còn trống* và Edge đã dừng cấp phòng. Rehearsal local xác minh rollback giữ nguyên Standard catalog và từ chối rollback nếu có phòng. Sau khi đã có trận, giữ schema và rollback ở lớp triển khai.

## GitHub Pages

Pages của Vesper Krock xuất bản từ `main` ở root. Đối chiếu latest deployment và byte asset với Git commit. Nếu cần rollback frontend, tạo commit revert riêng cho release commit rồi push vào `main`. Giữ config public Standard của commit trước và kiểm lại Standard Online với phòng QA mới. Nếu còn ghế Song Vương đang dùng, ưu tiên drain theo bước backend rồi mới bỏ UI.

Các kiểm thử production chỉ tạo phòng synthetic qua API thông thường. Giao diện rời các phòng do test mở. Không chạy tác vụ xóa hàng phòng trên production cho rollback.
