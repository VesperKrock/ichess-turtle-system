# iChess 4PC Online · Chạy review

Mở thư mục giải nén bằng PowerShell. Node.js 22 và Chrome là môi trường đã kiểm. Các lệnh dưới dùng database PostgreSQL cô lập trong PGlite, với HTTP room API gọi đúng adapter Supabase và migration SQL trong ZIP.

```powershell
$qaTools = Join-Path $env:TEMP 'ichess-4pc-online-review-tools'
npm install --prefix $qaTools @electric-sql/pglite@0.3.14 playwright
$env:ICHESS_PGLITE_MODULE = Join-Path $qaTools 'node_modules/@electric-sql/pglite/dist/index.js'
$env:PLAYWRIGHT_MODULE = Join-Path $qaTools 'node_modules/playwright/index.mjs'
$env:ICHESS_ONLINE_ARTIFACTS = Join-Path $env:TEMP 'ichess-4pc-online-review-evidence'
node --test variants/four-player/tests/engine.test.mjs variants/four-player/tests/bot.test.mjs variants/four-player/tests/rule-lock.test.mjs variants/four-player/tests/online.test.mjs
node variants/four-player/qa/online-browser.mjs
```

Test browser tự mở bốn Chrome context độc lập, tạo phòng QA, kết thúc FFA bằng đồng hồ và Teams bằng mate, thử Replay, F5 và tái đấu. Lệnh chỉ nghe trên loopback. Log, ảnh và mẫu đo có sẵn dưới `qa/online-evidence/`.

Để mở Local thủ công, chạy `node variants/four-player/qa/serve-gameplay.mjs` và mở URL `?4pc=1` được in. Lệnh test `online-production-browser.mjs` với tham số `staged` hoặc `deployed` **tạo phòng QA thật** trên Supabase Vesper Krock. Chỉ chạy khi được phép kiểm Production. Không thay tham số này cho test loopback.

`node variants/four-player/qa/online-production-browser.mjs deployed-final FFA` kiểm một ván FFA bằng đồng hồ 3+2 thật. Test đợi ba ghế hết giờ, thường mất khoảng chín phút. Dùng `deployed-final Teams` để kiểm 28 ply trên website đã publish. Cả hai chỉ tạo và thao tác trên phòng do test mở. `node variants/four-player/qa/online-release-pages.mjs <commit>` chỉ đọc website, so asset với Git và kiểm giao diện Local/Bot, Replay và thiết bị.

`online/stage-edge.mjs <thư-mục-mới>` sinh gói Edge từ chính các module core trong cây source. [Contract và rollback](../docs/ONLINE_AND_ROLLBACK.md) ghi quy trình triển khai riêng cho namespace 4PC, quyền truy cập và điều kiện dừng. [Báo cáo](../../docs/FOUR_PLAYER_ONLINE_RELEASE_REPORT.md) ghi tình trạng cổng Production.

So SHA-256 ZIP với sidecar cùng thư mục. `MANIFEST.sha256` kiểm từng file. `four-player-online-from-rule-bot.diff` lấy ZIP Rule & Bot Hardening làm mốc để tách phần Online khỏi những thay đổi Foundation/Gameplay đã tồn tại trong worktree.
