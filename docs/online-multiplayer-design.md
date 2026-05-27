# Online Multiplayer Room Design

## Scope

This document designs an online room mode for the main IChess Turtle/Bee Review Tool without changing runtime behavior. The online mode should build on the existing local two-player flow and keep bot modes, replay, history, autosave, teacher UX, sounds, and chess core stable.

## Current Move Flow Audit

Main runtime lives in `script.js`.

Important state:

- `game`: active `Chess` instance.
- `currentMode`: selected mode, currently including `local`, `bot`, Turtle modes, and Bee modes.
- `playerColor`: human color in bot modes.
- `redoStack`, `turtleRedoStack`: undo/redo state.
- `isReplayMode`, `replayPly`, `replayGame`: main-page replay review state.
- `botTimer`, `isBotThinking`, `botThinkToken`: bot scheduling guards.
- `bee3Worker`, `pendingBee3RequestId`, `pendingBee3Fen`, `pendingBee3BotColor`: Bee 3 worker state.

Primary UI entry points:

- Board squares are rendered in `renderBoard`.
- Each square click calls `handleSquareClick(square)`.
- Drag/drop eventually also resolves to the same board move path.
- Settings are applied by `applyGameSettings`.
- Undo/redo are handled by `undoMove` and `redoMove`.

Human move call chain:

1. `renderBoard` creates square nodes and attaches click handlers.
2. Square click calls `handleSquareClick(square)`.
3. `handleSquareClick` validates selection, premove, bot turn, replay state, Turtle special rules, and legal target.
4. Standard chess moves call:
   - `makeMove({ from, to })`
5. `makeMove` commits to `game.move`.
6. On success, `makeMove`:
   - clears selection/status
   - clears redo unless `keepRedo`
   - updates `lastMove`
   - plays move/capture/check sound
   - tries premove
   - checks game over and saves completed game to history if needed
   - schedules bot move if needed
   - schedules autosave
7. Caller usually calls `renderBoard`.

Turtle 1 move flow:

- `makeMove` delegates to `makeTurtleMove` when `isTurtle1Mode()`.
- Turtle 1 keeps custom `turtleMoveHistory` because capture-king behavior does not map cleanly to normal chess move history.

Turtle 2 special flow:

- Standard `game.move` is still central, but illegal king-danger attempts can trigger warning/penalty state.

Bot move flow:

- `scheduleBotMove` checks `shouldScheduleBotMove`, debounces with `botTimer`, and calls `makeBotMove`.
- `makeBotMove` chooses the bot move for the active bot mode.
- Turtle 3, Bee 1, Bee 2, and generic bot moves call `makeMove(..., { skipPremove: true })`.
- Bee 3 first tries `requestBee3WorkerMove(fen, botColor)`.
- `handleBee3WorkerMessage` receives `bee3MoveResult`, validates the pending request, then calls `makeMove(..., { skipPremove: true })`.
- Bee 3 can fallback to main thread via `getBee3MainThreadMove`.

History/autosave:

- `createMainGameSnapshot` serializes current main game state.
- `saveMainGameSession` writes `MAIN_GAME_STORAGE_KEY`.
- `scheduleSaveMainGameSession` debounces saves after moves/settings.
- `restoreMainGameSession` restores mode, board, UI state, redo state, Turtle state, replay state, and last move.
- `saveCompletedGameToHistory` records finished games into local history.
- `renderMoveHistory` reads either `game.history({ verbose: true })` or `turtleMoveHistory`.
- Replay handoff is separate in `replay/replay.js` using localStorage keys for replay session/handoff.

Central move commit:

- `makeMove` is the nearest central commit point for standard chess.
- `makeTurtleMove` is a parallel commit point for Turtle 1.
- A future online layer should not let remote/network code call `game.move` directly outside a small move-source boundary.

## Existing Mode Split

`local` mode means two people share one board on one device:

- Both colors are controlled locally.
- No bot scheduling.
- Premove behavior can be used locally.
- Undo/redo is simple local state.

Bot modes differ by:

- `isBotTurn` / `shouldScheduleBotMove`.
- `playerColor` determines the human side.
- After human `makeMove`, bot response is scheduled.
- Bee 3 may use a worker.

Online should not be implemented as a bot mode. It should be a new mode plus a synchronization layer:

- `online` mode controls whose turn is locally playable.
- No bot scheduling.
- The local player only controls their assigned color.
- Remote moves arrive from room sync and commit through a dedicated remote-move path.

## Proposed Move Source Boundary

Before adding real backend, create a small internal move-source API around `makeMove`.

Suggested sources:

- `local-human`
- `bot`
- `remote-opponent`
- `redo`
- `replay-load`
- `system-reset`

Suggested wrapper:

```js
function commitMoveFromSource(moveData, source, options) {
  // validate source-specific rules
  // call makeMove with safe options
  // emit side effects only appropriate to source
}
```

Rules:

- Local human move may send to server only after local legal commit succeeds.
- Bot move should never send to online room.
- Remote opponent move should be accepted only if `expectedPly` matches and the move is legal from rebuilt room state.
- Replay/history load should rebuild board without emitting online send.
- Undo/redo should be disabled for online MVP.

In the first code phase, do not rewrite `makeMove`. Wrap it.

## Online MVP

UI:

- Section/button: `Chơi online`
- `Tạo bàn`
- `Vào bàn`
- 6-digit room input
- `Sao chép mã`
- `Sao chép link`
- `Rời bàn`
- Status messages:
  - `Đang chờ người chơi...`
  - `Đối thủ đã vào bàn`
  - `Tới lượt bạn`
  - `Đang chờ đối thủ`
  - `Mất kết nối`

MVP excludes:

- Clock
- Chat
- Rating
- Account/login
- Online undo
- Draw offer
- Resign flow beyond leaving/closing room
- Spectators
- Reconnect identity transfer beyond same browser `clientId`
- Anti-cheat

## Room Code Design

Room code:

- 6 digits, random.
- Do not use sequential codes like `000001`.
- Generate on create.
- Check backend for active room collision.
- If collision, retry.
- Expire rooms after a TTL.

Client identity:

- Generate a random `clientId` once.
- Store it in localStorage, for example `onlineClientId`.
- No account is required for MVP.

Room join:

- Creator defaults to White.
- Second player joins as Black.
- If a room is already full, reject join.
- If creator reloads, same `clientId` can reclaim their seat while room is active.

Room link:

- URL can include query param, for example `?room=123456`.
- Client may prefill room input from the URL.

## Room State

Use server move list as source of truth, not raw board.

Suggested document:

```json
{
  "roomId": "123456",
  "status": "waiting|playing|finished|closed",
  "createdAt": 0,
  "updatedAt": 0,
  "expiresAt": 0,
  "players": {
    "white": "clientIdA",
    "black": "clientIdB"
  },
  "moves": [
    {
      "moveId": "123456-1-clientIdA",
      "san": "e4",
      "from": "e2",
      "to": "e4",
      "promotion": null,
      "ply": 1,
      "by": "white",
      "ts": 0
    }
  ],
  "turn": "black",
  "lastMoveId": "123456-1-clientIdA"
}
```

Sync principle:

- Server move list is canonical.
- Client rebuilds `game` from moves.
- Every submitted move includes `expectedPly`.
- Backend rejects if `expectedPly` does not match current room ply.
- On mismatch, client refreshes/rebuilds from server.

## Backend Options for GitHub Pages

Because the app is static on GitHub Pages, the backend must be external.

Recommended MVP after backend pivot: Supabase.

Pros:

- Works from static hosting.
- Free Plan is enough for early private testing without enabling Firebase billing.
- SQL tables make room and move state explicit.
- Supabase Realtime can notify clients about room and move changes.
- Row-level security can model rooms/moves.
- Good enough for small classroom/game-room MVP.

Cons:

- RLS policy design is more complex for anonymous room codes.
- Realtime move-list synchronization can need more schema decisions.
- Abuse/rate limiting must be considered.
- Public anon key is normal, but RLS policies must be correct.

Paused alternative: Firebase Firestore.

Pros:

- Realtime subscriptions work from static hosting.
- Firestore document listeners fit a room/move-list model.
- Security rules can enforce room status, seats, and expected ply.

Cons:

- The current path is blocked because creating Firestore requires enabling billing for this project/user.
- The user does not want to enable billing, attach a card, or risk cost for this phase.
- Firebase files may remain as archived/alternative scaffolding, but they are not the main roadmap now.

Recommendation:

- Use Supabase for the first real online MVP.
- Keep backend calls behind a tiny adapter so Firebase or another backend remains possible later.

## Online Adapter Boundary

Create a future module or section:

```js
const OnlineRoom = {
  createRoom,
  joinRoom,
  leaveRoom,
  sendMove,
  subscribeRoom,
  rebuildFromRoomState
};
```

In `script.js`, keep UI flow separated from backend calls:

- UI reads room status.
- `OnlineRoom` owns backend synchronization.
- `commitMoveFromSource` owns local board commit.

## Race Conditions and Safety

Risks:

- Double click sends two moves.
- Two clients submit same ply.
- Client reloads during pending move.
- One browser has stale board.
- GitHub Pages cache serves older JS.
- Room code can be guessed.
- Network delay makes UI look frozen.
- Backend permissions accidentally allow overwriting room moves.
- Autosave conflicts with online room replay.
- Undo online can desync both players.

Mitigations:

- Disable board input while a local move is pending server ack.
- Send `expectedPly`.
- Backend accepts append only if `expectedPly` equals current move count.
- Rebuild board from server after every accepted room update.
- Store `clientId` in localStorage.
- Disable online undo/redo in MVP.
- Do not autosave online room as a normal local game unless marked `mode: "online"`.
- Add cache-busting when deploying online code.
- Security rules should allow only room players to append legal-looking move objects. Client still validates chess legality.

## Supabase Backend Pivot

Firebase Firestore is paused for the first real online backend because creating Firestore required enabling billing in the current user flow. The user chose not to enable billing, attach a card, or risk cost for this phase.

The main backend path is now Supabase-first. Firebase remains an archived/alternative path only because some safe scaffolding already exists and `index.html` currently references `online-firebase.js`.

### Supabase Direction

Recommended first real backend: Supabase Free Plan.

Reasons:

- Supabase Free Plan is suitable for private create/join and move-sync testing.
- Static GitHub Pages can load Supabase JS from CDN or a static script.
- Postgres tables make room and move state explicit.
- Supabase Realtime can subscribe to room and move changes.
- RLS policies can be tightened later around room seats and move order.

Important limits:

- The phase-one client still uses `clientId` in localStorage, which is a weak identity.
- Supabase anon key is expected in frontend apps, but RLS policies are the real protection.
- Do not claim production security until RLS, abuse limits, and optional Auth/room secrets are reviewed.

### Supabase Schema Draft

Room table:

```sql
create table online_rooms (
  room_code text primary key,
  status text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by_client_id text not null,
  white_client_id text,
  black_client_id text,
  white_name text,
  black_name text,
  side_to_move text not null default 'white',
  move_count integer not null default 0,
  last_move_id text,
  result text not null default 'none',
  result_reason text,
  time_control_label text not null default 'Không giới hạn',
  version integer not null default 1
);
```

Move table:

```sql
create table online_moves (
  id uuid primary key default gen_random_uuid(),
  room_code text not null references online_rooms(room_code) on delete cascade,
  ply integer not null,
  from_square text not null,
  to_square text not null,
  promotion text,
  notation text,
  fen_before text,
  fen_after text,
  by_client_id text not null,
  by_color text not null,
  source text not null,
  created_at timestamptz not null default now(),
  unique (room_code, ply)
);
```

Room statuses remain:

- `waiting`: room created, waiting for the second player.
- `active`: both seats are filled and the game is active.
- `finished`: game ended normally.
- `abandoned`: room was left, expired, or abandoned before a normal finish.

### Supabase RLS And Dev Policy Notes

Phase-one private QA can use intentionally loose development policies, but they must not be treated as production security.

Policy goals for later tightening:

- Allow reading a room by `room_code`.
- Allow creating a waiting room with a generated 6-digit `room_code`.
- Allow joining only when `black_client_id` is empty or the current `clientId` already owns a seat.
- Allow move inserts only for the seated side to move.
- Do not allow editing old move rows.
- Keep `online_moves` append-only.

Because there is no Auth yet, `clientId` is only a localStorage value. Later phases can add Supabase Auth, anonymous auth, room secrets, invite tokens, or RPC-only writes.

### Supabase Adapter Plan

Keep UI code behind adapter methods.

Planned files:

- `supabase-config.example.js`
- `online-supabase.js`

Planned adapter:

```js
createSupabaseOnlineRoomAdapter()
```

Future `getOnlineRoomAdapter()` priority:

1. If backend mode is `supabase` and Supabase is available, use `createSupabaseOnlineRoomAdapter()`.
2. If backend mode is `firebase` and Firebase is available, allow legacy `createFirebaseOnlineRoomAdapter()`.
3. Otherwise fallback to `createMockOnlineRoomAdapter()`.

Do not put Supabase calls directly inside board click handlers, modal handlers, or `makeMove`.

### Supabase Roadmap

- `ONLINE-BACKEND-PIVOT-SUPABASE-1`: pause Firebase path and make Supabase the main backend plan.
- `ONLINE-SUPABASE-SETUP-1`: add Supabase config placeholder and safe helper; keep mock fallback.
- `ONLINE-SUPABASE-SCHEMA-1`: add SQL schema/policies draft for `online_rooms` and `online_moves`.
- `ONLINE-SUPABASE-CREATE-JOIN-1`: implement create/join/leave/snapshot for Supabase rooms; no move sync yet.
- `ONLINE-SUPABASE-MOVE-SYNC-1`: submit local moves and apply remote moves with `remote-opponent`.
- `ONLINE-TURN-LOCK-1`: enforce client-side turn lock and add backend transaction/RPC/version checks.
- `ONLINE-RECONNECT-RESTORE-1`: reconnect by `clientId`, reload move list, rebuild board, keep local autosave separate.
- `ONLINE-ENDGAME-SYNC-1`: sync checkmate/draw/resign result fields.
- `ONLINE-TIME-CONTROL-DESIGN-1`: design Online time controls, presets, room-state sync, reconnect, and UI before implementation.
- `ONLINE-TIME-CONTROL-SCHEMA-1`: thêm các cột Supabase cần cho đồng hồ Online.
- `ONLINE-TIME-CONTROL-UI-1`: thêm chọn thời gian khi tạo phòng và hiển thị chỉ đọc trong phòng.
- `ONLINE-TIME-CONTROL-RUNTIME-1`: thêm đồng hồ Online thật sau khi schema và UI ổn định.
- `ONLINE-TIME-CONTROL-QA-FIX-1`: sửa các lỗi timer qua reconnect, rematch, mobile và timeout.
- `ONLINE-TIME-CONTROL-CHANGE-PROPOSAL-DESIGN-1`: thiết kế cơ chế đổi thời gian trong phòng Online.
- `ONLINE-TIME-CONTROL-CHANGE-PROPOSAL-SCHEMA-1`: thêm schema proposal đổi thời gian.
- `ONLINE-TIME-CONTROL-CHANGE-PROPOSAL-REAL-1`: implement đổi trực tiếp khi một người và proposal 15 giây khi đủ hai người.

### Supabase Setup Notes

`ONLINE-SUPABASE-SETUP-1` adds only safe scaffolding:

- `supabase-config.example.js`: sample config; copy to `supabase-config.js` only for local/backend testing.
- `online-supabase.js`: browser helper and placeholder `createSupabaseOnlineRoomAdapter()`.
- `index.html` now loads Supabase JS CDN, optional `supabase-config.js`, `online-supabase.js`, then `script.js`.
- `.gitignore` excludes `supabase-config.js` so local project URL/anon key are not committed by accident.

This phase does not create or join real Supabase rooms yet. It also does not create SQL tables, write database rows, subscribe to Realtime, or sync moves.

Legacy backend mode commands are still useful for debugging, but local/public beta should prefer `supabase-config.js`:

```js
localStorage.setItem("ichessOnlineBackend", "supabase")
localStorage.removeItem("ichessOnlineBackend")
```

After changing the key, reload the page so `getOnlineRoomAdapter()` can choose the correct adapter. If Supabase SDK or `supabase-config.js` is missing, `createSupabaseOnlineRoomAdapter()` returns `null`, the app falls back to mock, and the Online modal should explain the missing config/SDK.

Manual Supabase setup later:

1. Create a Supabase project on the Free Plan.
2. Copy Project URL and anon public key.
3. Copy `supabase-config.example.js` to `supabase-config.js`.
4. Replace placeholder values with the project URL and anon key.
5. Ensure `supabase-config.js` sets `window.IChessOnlineBackendMode = "supabase"` or `window.ICHESS_ONLINE_BACKEND = "supabase"`.
6. Reload the page; console/localStorage commands are no longer required for normal Supabase use.
7. Continue with `ONLINE-SUPABASE-SCHEMA-1` before real create/join.

Future adapter priority:

1. Supabase when backend mode is `supabase` and Supabase helper returns an adapter.
2. Firebase only as optional/legacy when backend mode is `firebase`.
3. Mock fallback otherwise.

### Supabase Schema Notes

`ONLINE-SUPABASE-SCHEMA-1` adds the SQL draft at:

```text
docs/supabase-online-schema.sql
```

How to use it later:

1. Create a Supabase project.
2. Open SQL Editor.
3. Paste or load `docs/supabase-online-schema.sql`.
4. Run the SQL to create `online_rooms`, `online_moves`, indexes, `updated_at` trigger, and dev-only RLS policies.
5. Enable Realtime for `online_rooms` and `online_moves` in Supabase Dashboard if create/join or move sync needs subscriptions.

This schema phase still does not create/join rooms from the app. `ONLINE-SUPABASE-CREATE-JOIN-1` will use these tables through `createSupabaseOnlineRoomAdapter()`.

Security note:

- The included policies are marked DEV ONLY.
- They are intentionally broad so private QA can verify room creation and joining before Auth exists.
- Do not use those policies for public production.
- `clientId` in localStorage is weak; later phases should add Supabase Auth, anonymous auth, room secrets, invite tokens, or RPC-only writes before broader testing.

### Supabase Create/Join Notes

`ONLINE-SUPABASE-CREATE-JOIN-1` implements room-level Supabase create/join only.

`ONLINE-SUPABASE-CREATE-JOIN-QA-FIX-1` tightens QA:

- `docs/supabase-online-schema.sql` includes a safe `supabase_realtime` publication block for `online_rooms` and `online_moves`.
- `online-supabase.js` keeps the current snapshot if Realtime reports `CHANNEL_ERROR` and starts a lightweight polling fallback for the current room.
- Opening the table info modal asks the adapter to refresh the room snapshot when supported.
- Online room create/join uses the current non-default local profile name; the default local profile still maps to anonymous online display.

Runtime loading:

- `index.html` loads Supabase JS CDN before `supabase-config.js`.
- `supabase-config.js` remains local and ignored by git.
- `online-supabase.js` loads before `script.js`.
- If CDN, config, or backend mode is missing, `createSupabaseOnlineRoomAdapter()` returns `null`, the app falls back to mock, and the Online modal should show a clear fallback/config message.

Legacy backend mode commands:

```js
localStorage.setItem("ichessOnlineBackend", "supabase")
localStorage.removeItem("ichessOnlineBackend")
```

Create/join QA:

1. Ensure `supabase-config.js` has the local Project URL and publishable/anon key.
2. Reload the page. A copied `supabase-config.js` from the example enables Supabase mode automatically.
3. Browser A: choose Online and create a table.
4. Confirm `online_rooms` has a row with `status = 'waiting'`.
5. Browser B or Incognito: enable backend mode, reload, enter the same room code, and join.
6. Confirm the row changes to `status = 'active'` and `black_client_id` is set.
7. Confirm both browsers show room info without `undefined`/`null`.
8. If Browser A still shows waiting, run the Realtime publication block in `docs/supabase-online-schema.sql`, reload A/B, and test again.

Still out of scope:

- No writes to `online_moves`.
- No remote move application.
- No turn lock.
- No timer.
- No draw/undo/resign backend behavior.

### Supabase Move Sync Notes

`ONLINE-SUPABASE-MOVE-SYNC-1` adds minimal move sync:

- Local `local-human` moves in Online mode call the current adapter `sendMove()`.
- Supabase adapter inserts one row into `online_moves`.
- The room row is updated with `move_count`, `side_to_move`, and `last_move_id`.
- The adapter subscribes to `online_moves` INSERT events for the current room.
- Remote rows from the other `clientId` are emitted to `script.js`.
- `script.js` applies remote moves through `commitMoveFromSource(..., MOVE_SOURCES.REMOTE_OPPONENT)`.
- Remote moves are not sent back to Supabase and do not schedule bots.
- If move Realtime fails, the adapter starts lightweight polling for moves with higher `ply`.

Still deferred:

- Hard turn lock and backend RPC/transaction validation.
- Reconnect/restore from the full move list.
- Endgame sync.
- Timer.
- Draw/undo/resign backend actions.

Move sync QA:

1. Browser A creates a Supabase room.
2. Browser B joins the room.
3. A plays a legal move.
4. Confirm `online_moves` has row `ply = 1`.
5. Confirm B applies the move once.
6. B plays a legal reply.
7. Confirm `online_moves` has row `ply = 2`.
8. Confirm A applies the reply once.
9. Confirm no bot move is scheduled and no duplicate move is applied.

### Online Turn Lock Notes

`ONLINE-TURN-LOCK-1` adds a basic client-side turn lock for Supabase rooms:

- Local board input is blocked until the room has `game_started = true`.
- The current client must be seated as `white_client_id` or `black_client_id`.
- The current client may only move when `side_to_move` matches its seat.
- After a local move is submitted, the app holds a short submit lock until the room snapshot advances away from that side.
- The Supabase adapter also checks seat, `game_started`, `side_to_move`, and expected `ply = move_count + 1` before inserting `online_moves`.
- Remote moves still apply through `MOVE_SOURCES.REMOTE_OPPONENT`, so the local turn lock does not block opponent moves received from Supabase.
- This is not a perfect backend transaction/RPC lock. Two clients racing through stale snapshots can still require a stricter server-side phase later.

Turn lock QA:

1. Browser A creates a Supabase room.
2. Browser B joins, both players ready, and the countdown completes.
3. Confirm White can move first.
4. Confirm Black is blocked before White moves.
5. After White moves, confirm `side_to_move = 'black'` and Black can move.
6. Confirm White is blocked until Black moves.
7. Confirm no duplicate rows are inserted for the same `(room_code, ply)`.

Still deferred:

- Backend RPC/transaction turn validation.
- Premove.
- Rematch.
- Reconnect/restore from the full move list.
- Timer.
- Public-safe RLS/config hardening.

### Online Player Board UX Notes

`ONLINE-PLAYER-BOARD-UX-1` adds lightweight player identity around the online board:

- Supabase room snapshots expose the local seated side through `currentClientColor`.
- When the local client is seated as Black, the app automatically flips the board to the Black view once for that room/seat.
- When the local client is seated as White, the app keeps the White view.
- The manual View button remains available; later snapshots should not keep forcing the view after the initial room/seat auto-flip.
- Player names are shown near the board using `whiteName` and `blackName`, with Anonymous fallback.
- Labels follow the current board orientation, so the side at the bottom of the visible board is labeled below the board.

Still deferred:

- Premove.
- Rematch.
- Spectator layout.
- Avatars/account identity.

### Online Endgame Sync Notes

`ONLINE-ENDGAME-SYNC-1` syncs completed online games through the room row:

- When a local `local-human` move ends the game, the app updates `online_rooms` with `status = 'finished'`.
- `result` uses the existing schema values: `white-win`, `black-win`, or `draw`.
- `result_reason` stores the local end reason, such as `checkmate`, `stalemate`, `threefold`, `insufficient`, or `draw`.
- Remote clients read the finished room snapshot and show the existing game-over overlay.
- Finished rooms are not deleted, reset, or left automatically.
- `Rời bàn` and `Thông tin bàn` remain available after the game ends.

Still deferred:

- Rematch.
- Cleanup/expiration for old rooms.
- Public-safe result validation through RPC or stricter RLS.
- Resignation/draw-offer backend actions.

### Online Resign Sync Notes

`ONLINE-RESIGN-SYNC-1` enables the Online Resign button for Supabase rooms:

- Resignation uses the same room-level endgame path as `ONLINE-ENDGAME-SYNC-1`.
- If White resigns, the room is updated with `status = 'finished'`, `result = 'black-win'`, and `result_reason = 'resign'`.
- If Black resigns, the room is updated with `status = 'finished'`, `result = 'white-win'`, and `result_reason = 'resign'`.
- Remote clients receive the finished room snapshot and show the existing game-over overlay.
- The players remain in the room after resignation; `Rời bàn` stays as the explicit exit action.

Still deferred:

- Rematch.
- Resign confirmation modal.
- Draw offer backend actions.
- Cleanup/expiration for old rooms.

### Online Draw Offer Sync Notes

`ONLINE-DRAW-OFFER-SYNC-1` adds a room-level draw offer flow:

- `online_rooms` gains `draw_offer_by_client_id`, `draw_offer_by_color`, `draw_offer_at`, and `draw_offer_status`.
- A seated player can offer a draw after `game_started = true`.
- The opponent sees a lightweight draw-offer panel with Accept and Decline actions.
- Accepting a draw uses the room-level endgame path with `result = 'draw'` and `result_reason = 'draw-agreement'`.
- Declining sets `draw_offer_status = 'declined'` and the game continues.
- Players remain in the room; no board reset or rematch is performed.

Still deferred:

- Rematch, including color swap after each game.
- Draw offer expiration.
- Backend RPC/policy validation for public-safe draw actions.

### Online Draw/Resign QA Fix Notes

`ONLINE-DRAW-RESIGN-QA-FIX-1` tightens the first draw/resign QA pass:

- Fixes Supabase resignation so `resign()` uses the shared room-level finish path instead of referencing an out-of-scope `finishGame`.
- Adds a two-step Online Supabase resignation confirmation; the first click arms `Chịu thua?`, the second click sends the resignation.
- Adds a basic submit lock while resignation is being sent.
- Moves the draw-offer panel into the right controls area near `Cầu hòa` and `Chịu thua`.
- Shows declined-draw feedback to the player who sent the offer, not the player who clicked Decline.

Still deferred:

- Rematch.
- Premove.
- Full backend RPC/policy hardening.

### Online Seat Swap UX Notes

`ONLINE-SEAT-SWAP-UX-1` moves Online color choice into the room:

- The main `Người chơi` color dropdown is hidden while the selected mode is Online.
- A seated player can switch between White and Black from the table-info modal while the room is still waiting and the other seat is empty.
- Seat switching clears ready/start/draw-offer state so a waiting room cannot keep stale readiness.
- The second player joins whichever seat is empty; the creator is no longer assumed to always be White.
- Once both seats are occupied, the game has started, or the room is finished, seat switching is locked.
- Board auto-flip and player labels update from the new `currentClientColor` snapshot.

Still deferred:

- Spectator seat handling.
- Reconnect seat recovery beyond the current `clientId` match.

### Online Rematch Notes

`ONLINE-REMATCH-1` adds rematch inside the same Supabase room after an online game is finished:

- Online finished overlay uses `Tái đấu` instead of the local `Chơi ván mới` reset.
- A seated player can send a rematch offer only when `online_rooms.status = 'finished'`.
- The opponent sees a lightweight rematch panel in the right controls area with Accept and Decline actions.
- Accepting a rematch resets the room to a fresh active game, clears result/draw/rematch state, resets ready/start fields, and returns both players to the ready/start countdown flow.
- Rematch swaps the seats: old White becomes Black and old Black becomes White.
- `online_rooms.game_number` and `online_moves.game_number` separate moves from each game so old moves are not applied to the rematch.
- The SQL migration for this phase is in `docs/supabase-online-schema.sql`; run it again in Supabase SQL Editor before QA.
- Local, bot, and replay `Chơi ván mới` behavior remains unchanged.

Still deferred:

- Premove.
- Full reconnect/restore across rematches.
- Cleanup of old rooms/moves.
- Public-safe RPC/RLS validation.

### Online Rematch/Seat UX QA Fix Notes

`ONLINE-REMATCH-SEAT-UX-QA-FIX-1` tightens the first rematch QA pass:

- Replaces the text seat-switch button (`Đổi sang Trắng` / `Đổi sang Đen`) with a compact seat-swap icon in the table-info modal.
- The icon keeps the same guard rules: only a seated player in a waiting Supabase room can swap when the other seat is empty.
- Rematch offer detection now treats an offer from the opposite color as an opponent offer, which protects QA cases where two browser profiles accidentally share the same stored client id.
- The room snapshot fallback polling remains active even when Realtime subscribes successfully, so rematch pending/declined states can still reach the opponent if a Realtime event is missed.
- No SQL change is required beyond the existing `ONLINE-REMATCH-1` migration.

### Online Room Lifecycle UX Notes

`ONLINE-ROOM-LIFECYCLE-UX-1` tightens room lifecycle around rematch and leave:

- After a rematch is accepted and `game_number` changes, both clients reset the board and reopen the table-info modal so the ready button and countdown are visible again.
- If one seated player leaves before the game starts, that seat is cleared and the remaining player stays in the room with the other seat shown as waiting.
- A new player can join the open seat while the room is still `waiting`.
- If the last seated player leaves, the room becomes `abandoned` and should not be joinable by the old code.
- If one player leaves after a finished game, that seat is cleared while the remaining player can still inspect the finished room.
- If a player leaves during an active started game, the app asks for a second confirmation and then marks the room `abandoned` to avoid a half-playable state.
- No new SQL is required for this phase; it reuses the existing seat, ready/start, status, and rematch fields.

Still deferred:

- Treating mid-game leave as a formal resignation/result.
- Reconnect/restore after a player leaves.
- Periodic cleanup of abandoned rooms.

### Online Room Info UX Polish Notes

`ONLINE-ROOM-INFO-UX-POLISH-1` improves the table-info affordance:

- The `Thông tin bàn` control changes to `Thông tin bàn (!)` when an important Supabase room snapshot changes while the modal is closed.
- The alert state uses a subtle amber border/tint and clears when the player opens the table-info modal.
- Important changes include seat changes, player join/leave, ready state, room status, result, draw offer, rematch offer, and game number changes.
- The table-info modal now has a `Đóng` button in its action area. It only closes the modal and never leaves the room or changes ready/game state.
- Rematch accepted can still reopen the modal to show the ready state; the user can close it manually, and the existing game-start auto-close remains.
- No SQL change is required for this phase.

### Online Room Info Invite Link Fix Notes

`ONLINE-ROOM-INFO-INVITE-LINK-FIX-1` tightens the invite and table-info UX:

- The table-info modal has both a header `×` close control and a bottom `Đóng` button; both only close the modal and never leave the room.
- The bottom action layout is ordered as invite/ready above leave/close when space allows, and wraps on narrow screens.
- The `Thông tin bàn (!)` indicator is limited to people/room lifecycle changes: seats changing, seats clearing/filling, or the room closing.
- The indicator no longer fires for game start, game finish, ready countdown, move sync, result changes, draw offers, or rematch offers.
- Invite links keep the current origin/path and add `?room=ROOM_CODE`.
- On page load, `?room=...` is read. If Supabase backend is available, the app attempts to join that room. Otherwise, it opens the Online join flow with the code prefilled.
- Pressing Enter in the room-code input triggers the same join path as the join button.
- Rejoining after leaving works when the room is still open and the seat is empty; abandoned/closed rooms remain blocked.
- No SQL change is required for this phase.

### Online Rejoin Layout Fix Notes

`ONLINE-REJOIN-LAYOUT-FIX-1` fixes the rejoin and table-info layout QA issues:

- A player who leaves a room before the room is closed can join the same code again when their old seat is empty.
- `leaveRoom()` refreshes the latest Supabase row before clearing a seat, so stale local snapshots are less likely to leave an old client id behind.
- `joinRoom()` accepts rooms that are `waiting`, or `active` but not started, when at least one seat is empty.
- A room still becomes `abandoned` when the last seated player leaves; abandoned and finished rooms remain blocked for normal invite/code joins.
- The table-info modal action area uses a 2-column layout: `Link mời` / `Sẵn sàng`, then `Rời bàn` / `Đóng` on desktop and tablet, with a 1-column fallback on very narrow screens.
- The room-code input keeps Enter-to-join behavior and uses the same join path as the join button.
- No SQL change is required for this phase.

### Online Rejoin Finished Room Fix Notes

`ONLINE-REJOIN-FINISHED-ROOM-FIX-1` fixes the finished-room rejoin and join-failure UX:

- A `finished` room can be joined again when it is not `abandoned`, one seat is still occupied, and the other seat is empty.
- Joining a `finished` room only restores the seat for review/rematch. It does not reset the board, clear the result, or allow moves.
- `abandoned` rooms, rooms with no seated players, and full rooms still reject join attempts.
- Same-client reconnect remains lightweight: if the client id is still seated, joining the same code simply restores the room snapshot.
- Join failures stay inside the Online join screen, preserve the typed code, and show a readable modal message instead of relying on the global status behind the modal.
- The generic Online entry text no longer says `online mock`; it now uses neutral Online wording unless a true mock-specific flow says otherwise.
- Join rejection logs include only safe diagnostics: room code, status, seat occupancy, current-client seat flags, and reason. No config or key values are logged.
- No SQL change is required for this phase.

### Online Reconnect Restore Notes

`ONLINE-RECONNECT-RESTORE-1` adds lightweight Supabase reconnect/restore:

- Supabase rooms remember the current `roomCode` in localStorage after a seated create, join, reconnect, or restore.
- Refresh/F5 tries to restore the saved room only when the current client id is still seated as White or Black.
- `?room=ROOM_CODE` remains higher priority than saved localStorage state: links attempt the invite/join path first.
- Restore fetches `online_moves` for the current `room_code` and `game_number`, marks them as seen, and applies them locally with source `restore`.
- Restore moves do not write back to Supabase, do not schedule bots, and do not duplicate already seen remote moves.
- If the saved room is gone or `abandoned`, the saved room code is cleared and the Online join modal can show a clear error.
- Leaving a room clears the saved restore room code; closing the table-info modal does not.
- No SQL change is required for this phase.

### Online Public Config Safe Notes

`ONLINE-PUBLIC-CONFIG-SAFE-1` prepares Supabase config for public beta/GitHub Pages:

- `supabase-config.example.js` is the safe template. Copy it to `supabase-config.js`, fill in the Project URL and publishable/anon key, and do not commit the copied file.
- A copied `supabase-config.js` enables Supabase mode through `window.IChessOnlineBackendMode = "supabase"` / `window.ICHESS_ONLINE_BACKEND = "supabase"`, so normal QA no longer needs console/localStorage commands.
- `supabase-config.js` stays ignored by git; `supabase-config.example.js` remains tracked.
- `supabase-config.public.js` is the tracked public beta config for GitHub Pages. It may contain only the Supabase Project URL and publishable/anon key.
- `index.html` loads `supabase-config.public.js` first, then optional local `supabase-config.js`, so local/private config can override public beta config during local QA.
- If Supabase config is missing/placeholder or the SDK fails to load, the app falls back safely and the Online modal shows a clear message instead of relying on hidden global status.
- The browser may contain a publishable/anon key only when RLS policies are appropriate. Never put a `service_role` key or other secret key in client code.
- Current SQL policies are public-beta hardened, but still not production-hard for unknown public users because there is no Auth/RPC/room secret yet.
- No SQL change is required for this phase.

Local checklist:

1. Copy `supabase-config.example.js` to `supabase-config.js`.
2. Fill Project URL and publishable/anon key.
3. Run locally with Live Server or an equivalent static server.
4. Test create/join, ready/start, move sync, finish, rematch, and restore.
5. Confirm `git status --short` does not show `supabase-config.js`.

GitHub Pages/public checklist:

1. Keep `supabase-config.public.js` tracked only if it contains a publishable/anon key and no secrets.
2. Never expose Supabase secret/service keys, database passwords, JWT secrets, or personal access tokens.
3. Confirm RLS has been reviewed before inviting unknown users.
4. Treat the current build as public beta/dev-safe, not production security.

### Online GitHub Pages Public Config Notes

`ONLINE-GITHUB-PAGES-PUBLIC-CONFIG-1` adds a tracked public config file for GitHub Pages:

- `supabase-config.public.js` is loaded by `index.html` before `supabase-config.js`.
- GitHub Pages can now use Supabase without the ignored local `supabase-config.js`.
- Local QA can keep using `supabase-config.js`; if both files exist, the local file loads later and can override the public config.
- Do not commit `supabase-config.js`.
- Do not put `service_role`, database password, JWT secret, or access token in any frontend config file.
- The publishable/anon key is visible to browsers by design; safety depends on RLS, rate limits, and future Auth/RPC hardening.
- No SQL change is required for this phase.

GitHub Pages manual QA:

1. Open the GitHub Pages URL.
2. Choose Online.
3. Confirm the app no longer reports missing Supabase config.
4. Create a room.
5. Join from another browser/profile by link or room code.
6. Play at least one move each way.
7. Confirm no normal-flow RLS `401`/`403` errors appear in the console.
8. Confirm invite links use the GitHub Pages origin/path, not localhost.

### Online Public Beta QA Notes

`ONLINE-PUBLIC-BETA-QA-1` is the pre-commit public beta review pass:

- This phase should not add large features such as timer, premove, spectator mode, Auth, cleanup jobs, or RPC transaction lock.
- Public beta QA should verify that Supabase create/join/move works from `supabase-config.js` without console/localStorage setup.
- Missing config or missing SDK should not crash the app; the Online modal should show a clear fallback/config message.
- Invite links with `?room=ROOM_CODE` should let another profile join when a seat is available, and should show an in-modal error for full/closed rooms.
- Refresh/F5 should restore the current room, side, board moves, and labels when the client id is still seated.
- Draw, resign, endgame, rematch, seat swap, leave/rejoin, and room abandoned flows should be checked before commit.
- `supabase-config.js` must remain ignored and absent from `git status --short`; `supabase-config.example.js` stays tracked and placeholder-only.
- Current RLS policies are still DEV ONLY/public-beta risk. They are not production-hard until seated updates, append-only moves, turn order, abuse limits, and optional Auth/RPC are reviewed.

Manual public beta checklist:

1. With real `supabase-config.js`: create room, join room, ready/start, play moves, finish, rematch, leave/rejoin, and F5 restore without console setup.
2. Without `supabase-config.js`: load the app, open Online, confirm no crash and a clear fallback/config message inside the modal.
3. From an invite link: join from another profile when a seat is free; confirm full/closed rooms show a clear modal error.
4. During a live game: confirm turn lock, no duplicate moves, no bot scheduling after remote moves, and correct board orientation for Black.
5. After endgame: confirm result overlay, resign/draw/rematch behavior, and no accidental local reset of the online room.
6. GitHub Pages/public config: test separately after deciding whether to publish a browser config and after reviewing RLS exposure.

### ONLINE-BETA-QA-DEVICE-1

Use this checklist before inviting people outside the dev machine to try Online Supabase beta. Mark each group as `PASS`, `PASS WITH LIMITATION`, or `FAIL`.

Local QA:

1. `PASS / PASS WITH LIMITATION / FAIL` - App loads from Live Server with real `supabase-config.js`.
2. `PASS / PASS WITH LIMITATION / FAIL` - Online uses Supabase without console/localStorage setup.
3. `PASS / PASS WITH LIMITATION / FAIL` - Missing or renamed `supabase-config.js` does not crash the app and shows a clear fallback/config message in the Online modal.
4. `PASS / PASS WITH LIMITATION / FAIL` - `git status --short` does not show `supabase-config.js`.

Two browser/profile QA:

1. `PASS / PASS WITH LIMITATION / FAIL` - Profile A creates a room.
2. `PASS / PASS WITH LIMITATION / FAIL` - A copies `Link mời`; profile B opens the link and joins the same room.
3. `PASS / PASS WITH LIMITATION / FAIL` - B can also join by entering the room code and pressing Enter.
4. `PASS / PASS WITH LIMITATION / FAIL` - Ready/start/countdown works for both players.
5. `PASS / PASS WITH LIMITATION / FAIL` - A plays `e4`; B receives and applies the move.
6. `PASS / PASS WITH LIMITATION / FAIL` - B plays a legal move; A receives and applies the move.
7. `PASS / PASS WITH LIMITATION / FAIL` - Turn lock blocks the wrong side from moving.
8. `PASS / PASS WITH LIMITATION / FAIL` - F5 on A restores the same room, side, board, labels, and moves.
9. `PASS / PASS WITH LIMITATION / FAIL` - F5 on B restores Black orientation and move history.
10. `PASS / PASS WITH LIMITATION / FAIL` - Draw offer can be sent, declined, sent again, and accepted.
11. `PASS / PASS WITH LIMITATION / FAIL` - Resign requires two steps and writes the correct result.
12. `PASS / PASS WITH LIMITATION / FAIL` - Rematch resets in the same room, swaps colors, increments `game_number`, and does not mix old moves.
13. `PASS / PASS WITH LIMITATION / FAIL` - One player leaves after `finished`; room returns to waiting and a new player can join the empty seat.
14. `PASS / PASS WITH LIMITATION / FAIL` - Both players leave; room becomes `abandoned` and the old code cannot be joined.

GitHub Pages QA:

1. `PASS / PASS WITH LIMITATION / FAIL` - App loads from the GitHub Pages URL.
2. `PASS / PASS WITH LIMITATION / FAIL` - Project has decided whether a public browser config is deployed.
3. `PASS / PASS WITH LIMITATION / FAIL` - If no public Supabase config is deployed, docs and UI treat GitHub Pages as limited/private beta only.
4. `PASS / PASS WITH LIMITATION / FAIL` - If public Supabase config is deployed, create/join/ready/move works like local QA.
5. `PASS / PASS WITH LIMITATION / FAIL` - Invite links use the GitHub Pages origin/path and do not hardcode localhost.
6. `PASS / PASS WITH LIMITATION / FAIL` - No secret or `service_role` key is present in client files.

Laptop or second machine QA:

1. `PASS / PASS WITH LIMITATION / FAIL` - Open the GitHub Pages URL or local network URL on another machine.
2. `PASS / PASS WITH LIMITATION / FAIL` - Join by invite link and by manual room code.
3. `PASS / PASS WITH LIMITATION / FAIL` - Move sync works across devices.
4. `PASS / PASS WITH LIMITATION / FAIL` - F5 restore works on the second machine.
5. `PASS / PASS WITH LIMITATION / FAIL` - Supabase works without console/localStorage setup.

Mobile/iPhone QA:

1. `PASS / PASS WITH LIMITATION / FAIL` - Main app layout is usable on mobile.
2. `PASS / PASS WITH LIMITATION / FAIL` - Board does not overflow or hide controls needed for Online.
3. `PASS / PASS WITH LIMITATION / FAIL` - Chess pieces still render correctly on iOS; no glyph regression.
4. `PASS / PASS WITH LIMITATION / FAIL` - Join by link or manual code works if a second device is available.
5. `PASS / PASS WITH LIMITATION / FAIL` - At least one move sync test passes on mobile if two devices are available.

Supabase table verification:

1. `PASS / PASS WITH LIMITATION / FAIL` - `online_rooms` gets a new row when a room is created.
2. `PASS / PASS WITH LIMITATION / FAIL` - Join updates the correct white/black seat.
3. `PASS / PASS WITH LIMITATION / FAIL` - `online_moves` gets one row per submitted move.
4. `PASS / PASS WITH LIMITATION / FAIL` - `game_number` increments after rematch or reusable-room reset.
5. `PASS / PASS WITH LIMITATION / FAIL` - `status` becomes `finished` for checkmate/resign/draw agreement.
6. `PASS / PASS WITH LIMITATION / FAIL` - `status` becomes `abandoned` when both seats leave.
7. `PASS / PASS WITH LIMITATION / FAIL` - Normal flows do not produce RLS `401`/`403` errors in the console.

Console/network verification:

1. `PASS / PASS WITH LIMITATION / FAIL` - No serious console errors during create/join/start/move.
2. `PASS / PASS WITH LIMITATION / FAIL` - No warning spam during normal Supabase realtime/polling.
3. `PASS / PASS WITH LIMITATION / FAIL` - Full/closed/abandoned room failures are shown in the Online modal.
4. `PASS / PASS WITH LIMITATION / FAIL` - A favicon `404`, if present, is non-blocking and not an Online beta blocker.
5. `PASS / PASS WITH LIMITATION / FAIL` - Network requests do not expose secret keys.

Config/fallback verification:

1. `PASS / PASS WITH LIMITATION / FAIL` - Real `supabase-config.js` enables Supabase mode without console setup.
2. `PASS / PASS WITH LIMITATION / FAIL` - Renaming/removing `supabase-config.js` does not crash the app.
3. `PASS / PASS WITH LIMITATION / FAIL` - Missing config/SDK message is visible inside the Online modal.
4. `PASS / PASS WITH LIMITATION / FAIL` - `supabase-config.example.js` contains placeholders only.
5. `PASS / PASS WITH LIMITATION / FAIL` - `supabase-config.js` remains ignored and untracked.

Known limitations:

- No chess clock/timer yet.
- No premove yet.
- No spectator mode yet.
- Cleanup is manual; there is no scheduled cleanup cron yet.
- RLS is hardened for public beta but is not production-hard because there is still no Auth, room secret, RPC-only write path, or server-side transactional turn lock.

Go/No-Go public beta:

- `GO` for public beta only if local QA, two-browser QA, config/fallback checks, and either GitHub Pages or the intended public hosting path pass.
- `PASS WITH LIMITATION` if local/private beta works but GitHub Pages does not yet have a deliberate public Supabase config path.
- `NO-GO` if create/join/move sync, RLS normal-flow access, invite links, or restore fail on the intended public test path.

### Online Supabase Cleanup Notes

`ONLINE-CLEANUP-AND-ENDGAME-FONT-1` adds a manual cleanup helper for public beta test data:

- `docs/supabase-online-schema.sql` defines `cleanup_old_online_rooms(...)` for manual use from Supabase SQL Editor.
- Default cleanup behavior:
  - `waiting` rooms older than 6 hours become `abandoned`.
  - `active` rooms older than 24 hours become `abandoned`.
  - `abandoned` and `finished` rooms older than 3 days are deleted.
- `online_moves` are removed through the existing `online_moves.room_code references online_rooms(room_code) on delete cascade`.
- The helper returns counts for abandoned waiting rooms, abandoned active rooms, and deleted rooms.
- This is not a cron/scheduled job. Run it manually only after reviewing the age thresholds and data risk.
- Do not run cleanup against data you want to keep without a backup/export.
- Running this function definition requires re-running the SQL file or at least the cleanup function block in Supabase SQL Editor.

Manual cleanup example:

```sql
select * from cleanup_old_online_rooms();
```

### Online RLS Hardening Notes

`ONLINE-RLS-HARDENING-1` tightens Supabase policies for public beta without adding Auth:

- `online_rooms` SELECT remains open to anon so room-code links and joins can read room snapshots.
- `online_rooms` INSERT now requires a 6-digit room code, a waiting room, creator as White, empty Black seat, `side_to_move = 'white'`, `move_count = 0`, `result = 'none'`, `game_number = 1`, and valid version.
- `online_rooms` UPDATE is no longer `with check (true)`; it must keep status/result/side/offer status/game number/version within allowed public-beta values.
- `online_moves` SELECT remains open to anon so reconnect/restore and remote move sync can read room moves.
- `online_moves` INSERT is append-only for anon: no UPDATE/DELETE policy is added, source must be `local-human`, squares must look like board coordinates, `ply > 0`, and promotion must be one of `q/r/b/n` or null.
- Additional check constraints are added with `not valid` for `game_number`, `draw_offer_status`, and `rematch_offer_status` so old rows are not immediately forced through validation.
- Cleanup default delete retention changes from 7 days to 3 days for public beta test data.

Important limitation:

- This is still not production-hard. Without Supabase Auth, room secret, or RPC-only writes, RLS cannot prove that a browser really owns `white_client_id` or `black_client_id`.
- A publishable/anon key is acceptable in browser code only with RLS and abuse limits that match the exposure level.
- Do not use `service_role` in frontend code.

Production hardening still needs:

1. Supabase Auth or anonymous Auth.
2. Room secret / invite token or signed room actions.
3. RPC-only writes for join, move submit, resign/draw/rematch, and leave.
4. Transactional turn lock that validates `move_count`, `side_to_move`, and seated player identity server-side.
5. Rate limiting / cleanup automation if the app is opened to unknown users.

### Endgame Vietnamese Font Notes

`ONLINE-CLEANUP-AND-ENDGAME-FONT-1` also improves the result overlay font:

- The shared `.game-over-card` now uses a system UI font stack with good Vietnamese coverage.
- This targets result text such as `Trắng thắng`, `Đen thắng`, `Chiếu bí`, `Hòa`, `Chịu thua`, and `Thỏa thuận hòa`.
- Chess piece fonts are intentionally untouched. Do not change `.square.white-piece`, `.square.black-piece`, `.drag-ghost`, or iOS glyph-specific rules for this polish.

Manual font QA:

1. Trigger White win, Black win, draw, resignation, and draw agreement if possible.
2. Confirm Vietnamese accents look clean in the result overlay.
3. Confirm local, bot, and online endgame overlays still fit.
4. Confirm chess pieces still render exactly as before on desktop and iOS.

### Online Ready/Start Notes

`ONLINE-READY-START-1` adds a start gate before testing live online moves:

- `online_rooms` gains `white_ready`, `black_ready`, `ready_deadline_at`, `start_countdown_at`, `game_started_at`, and `game_started`.
- A newly created room starts with both ready flags false and `game_started = false`.
- When the second player joins, the room becomes `active` but the game is not started yet.
- `ready_deadline_at` is set about 15 seconds after join.
- Each seated client can press Ready.
- If the deadline passes, the client auto-readies its own side.
- When both sides are ready, a 3-second countdown starts.
- After the countdown, the adapter sets `game_started = true` and `game_started_at`.
- Board input in Supabase Online is blocked until `game_started` is true.
- `sendMove()` also skips writes before `game_started`, so `online_moves` should not receive pre-start moves.
- `ONLINE-READY-START-POLISH-1` auto-closes the table-info modal once when the room transitions to `game_started = true`; players can reopen it with the Table Info button.

This is not chess clock/time-control work. It is only a start gate for room readiness. Hard backend turn lock remains a later phase.

Manual QA:

1. Re-run `docs/supabase-online-schema.sql` in Supabase SQL Editor so the new columns exist.
2. Browser A creates a room.
3. Browser B joins the room.
4. Confirm room is `active` but `game_started = false`.
5. Try moving before ready/start; the app should block the move.
6. A and B press Ready, or wait for auto-ready.
7. Confirm countdown starts and then `game_started = true`.
8. Confirm the table-info modal closes automatically once and the board can be used.
9. Reopen the table-info modal with the Table Info button; it should stay open.
10. Test move sync only after `game_started = true`.

### Online Time Control Design Notes

`ONLINE-TIME-CONTROL-DESIGN-1` is a design/docs-only phase. It does not change runtime code, Supabase logic, UI files, or SQL. The goal is to define Online time controls before implementation.

Design intent:

- Timer is for training-oriented Online games.
- The main preset list should avoid very fast blitz presets such as `3+2`, `5+0`, and `5+3`.
- Phase one should support Online first. Local and Bot modes can remain unlimited and may reuse the system later.
- Keep `none`/unlimited for compatibility with existing rooms and fallback behavior.
- When creating a new Online room, the default should be `15+10` or `10+5`, not unlimited. This needs user review before implementation.

Supported time-control states:

- `none`: no clock limit. Kept for compatibility and fallback.
- `increment`: base time plus increment after each legal move.
- `delay`: delay window before main time is consumed.

Do not enable increment and delay at the same time in the first implementation phase.

Preset list:

| Internal value | VI label | EN label | Type | Base | Increment | Delay |
| --- | --- | --- | --- | --- | --- | --- |
| `10+0` | `10+0` - Cờ nhanh | `10+0` - Rapid | `increment` | 10 minutes | 0 seconds | none |
| `10+5` | `10+5` - Cờ nhanh | `10+5` - Rapid | `increment` | 10 minutes | 5 seconds | none |
| `15+10` | `15+10` - Cờ nhanh | `15+10` - Rapid | `increment` | 15 minutes | 10 seconds | none |
| `30+0` | `30+0` - Cờ chậm | `30+0` - Classical | `increment` | 30 minutes | 0 seconds | none |
| `30+20` | `30+20` - Cờ chậm | `30+20` - Classical | `increment` | 30 minutes | 20 seconds | none |
| `move-60s` | `Mỗi nước 60s` | `60s per move` | `delay` | 0 minutes | none | 60 seconds |
| `custom` | `Tùy chỉnh` | `Custom` | user-selected | user-selected | user-selected | user-selected |

The `10+0` and `30+0` presets can still use the `increment` state with `increment_seconds = 0`, or a future implementation may normalize them to `no bonus` in UI while storing them as no-increment clocks. The important rule is that they do not use delay.

Custom mode has three variants:

1. `Không cộng` / `No bonus`
   - Main time min: 10 minutes.
   - Main time max: 180 minutes.
   - Main time step: 1 minute.
   - Main time default: 15 minutes.
   - No increment.
   - No delay.
   - Examples: `10+0`, `30+0`.

2. `Cộng giây` / `Increment`
   - Main time min: 10 minutes.
   - Main time max: 180 minutes.
   - Main time step: 1 minute.
   - Main time default: 15 minutes.
   - Increment min: 1 second.
   - Increment max: 30 seconds.
   - Increment step: 1 second.
   - Increment default: 10 seconds.
   - No delay.
   - Examples: `15+10`, `30+20`.

3. `Delay`
   - Main time min: 0 minutes.
   - Main time max: 180 minutes.
   - Main time step: 1 minute.
   - Main time default needs user review: either 0 minutes for pure per-move training, or 10 minutes for a more familiar clock.
   - Delay min: 1 second.
   - Delay max: 60 seconds.
   - Delay step: 1 second.
   - Delay default: 60 seconds.
   - No increment.
   - Allows the special case `0 minutes + Delay 60s`.
   - Meaning: each turn has up to 60 seconds of protected thinking time. If the player moves during the delay window, main time is not reduced. If the delay expires, main time starts counting down. If main time is 0 and the delay expires before a move, that side loses on time.

Validation rules:

- Custom `Không cộng` and `Cộng giây` must not allow main time below 10 minutes.
- Only Custom `Delay` may allow main time = 0.
- Increment and delay are mutually exclusive in the first implementation.
- Increment should be 1-30 seconds for Custom `Cộng giây`.
- Delay should be 1-60 seconds for Custom `Delay`.

When the timer applies:

- The clock starts only after both players are ready and the game starts.
- The clock does not run while the room is `waiting`.
- Time control cannot be changed once the game has started.
- After `finished`, rematch, or new game, players may choose again only if the room returns to `waiting`.

Who chooses:

- The room creator/owner chooses the time control.
- A joining player can view the selected time control but should not edit it.
- If the implementation does not yet have a clear room owner, the implementation phase must define one. Temporary fallback: allow the current White player/room creator to choose before start.

Online sync principles:

- Time control must be stored in room state and included in the room snapshot.
- Do not use localStorage as the source of truth for an active room clock.
- localStorage may only remember the local user's preference for the next room they create.
- Both clients render from the same room snapshot.

Reconnect and reload:

- Reload/F5 must restore the same time control and active timer state.
- During an active game, remaining time must be derived from room state plus server timestamp fields, not only from an old client interval.
- Reconnect must not duplicate increment or delay effects.
- Client intervals should only render countdown. Room state is the source of truth.

Move sync for `increment`:

1. A legal move is accepted and written.
2. Stop the clock for the side that just moved.
3. Subtract the elapsed thinking time from that side.
4. Add increment to that side.
5. Start the opponent clock.

Move sync for `delay`:

1. When a side gets the turn, start that side's delay window.
2. If the side moves before delay expires, do not subtract main time.
3. If delay expires, begin subtracting main time.
4. If main time is 0 and delay expires before a move, that side loses on time.
5. For `0 minutes + Delay 60s`, delay expiry alone is a timeout.

Timeout result:

- First implementation: timeout means the flagged side loses.
- Limitation: do not try to handle insufficient mating material precisely in the first timer phase.
- Room result should be able to record `result_reason = 'timeout'`.

Supabase room fields used by the schema phase:

```text
time_control_type: none | increment | delay
base_minutes
increment_seconds
delay_seconds
white_time_ms
black_time_ms
clock_running_side
clock_started_at
last_clock_update_at
flagged_side
result_reason
```

`ONLINE-TIME-CONTROL-SCHEMA-1` thêm các cột này vào `docs/supabase-online-schema.sql` với default và constraint an toàn cho dữ liệu cũ.

### Online Time Control Schema Notes

`ONLINE-TIME-CONTROL-SCHEMA-1` chuẩn bị Supabase cho đồng hồ Online. Phase này chỉ sửa SQL/docs, chưa implement UI timer, countdown render, clock runtime, move-clock logic, hoặc gameplay.

`docs/supabase-online-schema.sql` thêm các cột `online_rooms` sau bằng `add column if not exists` để database hiện có có thể nâng cấp an toàn:

- `time_control_type text not null default 'none'`
- `base_minutes integer not null default 0`
- `increment_seconds integer not null default 0`
- `delay_seconds integer not null default 0`
- `white_time_ms bigint`
- `black_time_ms bigint`
- `clock_running_side text`
- `clock_started_at timestamptz`
- `last_clock_update_at timestamptz`
- `flagged_side text`

Backward compatibility:

- Room cũ mặc định có `time_control_type = 'none'`, `base_minutes = 0`, `increment_seconds = 0`, và `delay_seconds = 0`.
- `white_time_ms`, `black_time_ms`, `clock_running_side`, `clock_started_at`, `last_clock_update_at`, và `flagged_side` có thể null cho tới khi đồng hồ thật bắt đầu.
- Flow create/join/move/rematch/restore cũ vẫn nên chạy bình thường vì các cột mới có default an toàn hoặc cho phép null.

Schema constraints:

- `time_control_type` phải là `none`, `increment`, hoặc `delay`.
- `base_minutes` phải nằm trong 0-180.
- `increment_seconds` phải nằm trong 0-30.
- `delay_seconds` phải nằm trong 0-60.
- `white_time_ms` và `black_time_ms` phải null hoặc không âm.
- `clock_running_side` phải null, `white`, hoặc `black`.
- `flagged_side` phải null, `white`, hoặc `black`.
- Các constraint này dùng `not valid` khi phù hợp để giảm rủi ro nâng cấp dữ liệu cũ.

Rule để UI/runtime enforce:

- Với `none`, không chạy clock.
- Với `increment`, UI/runtime phải yêu cầu `base_minutes >= 10`, `increment_seconds` từ 1-30, và `delay_seconds = 0`.
- Với `delay`, UI/runtime có thể cho `base_minutes = 0`, phải yêu cầu `delay_seconds` từ 1-60, và nên giữ `increment_seconds = 0`.
- Phase timer đầu không bật increment và delay cùng lúc.
- SQL không enforce toàn bộ cross-field rule trong phase này để tránh tạo rủi ro không cần thiết cho dữ liệu beta hiện có và thứ tự migration sau này.

RLS/policy notes:

- Phase này không đổi RLS policies.
- Public-beta room insert/update policies hiện có vẫn giữ nguyên.
- Các cột timer mới vẫn nằm dưới table-level RLS và column constraints, nhưng anon update policy hiện tại chưa production-hard. Future RPC/Auth hardening cần validate ai được start clock, update clock, và flag một bên.
- Không thêm `service_role` key hoặc secret.

Cleanup/rematch notes:

- Manual cleanup helper reset `clock_running_side`, `clock_started_at`, `last_clock_update_at`, và `flagged_side` khi room `waiting` hoặc `active` quá cũ chuyển thành `abandoned`.
- Rematch hoặc ván mới cần reset `flagged_side = null`, `clock_running_side = null`, `clock_started_at = null`, và `last_clock_update_at = null` trước countdown kế tiếp.
- Rematch hoặc ván mới cần khởi tạo `white_time_ms` và `black_time_ms` từ time control đã chọn cho ván mới.
- Nếu người chơi chọn time control khác sau khi room quay về `waiting`, timer fields phải được tính lại từ lựa chọn mới.

SQL/manual notes:

- Phase này cần chạy SQL trong Supabase sau khi user review.
- Copy/run `docs/supabase-online-schema.sql` trong Supabase SQL Editor.
- Kỳ vọng SQL Editor trả về `Success. No rows returned`.
- Manual smoke sau khi chạy SQL:
  - tạo room Online vẫn được;
  - join vẫn được;
  - ready/start vẫn được;
  - nước đi hợp lệ vẫn sync;
  - rematch/leave không lỗi;
  - chưa thấy timer UI là đúng scope.

UI design:

- Add a compact `Thời gian` area in the create-room modal or Online panel.
- Use preset cards or a select with: `10+0`, `10+5`, `15+10`, `30+0`, `30+20`, `Mỗi nước 60s`, `Tùy chỉnh`.
- When `Tùy chỉnh` is selected, show:
  - type: `Không cộng` / `Cộng giây` / `Delay`;
  - main time slider;
  - bonus slider only for `Cộng giây`;
  - delay slider only for `Delay`.
- Sliders must be easy to drag on mobile.
- Slider steps: 1 minute for main time, 1 second for increment/delay.

Display labels:

- Room info examples:
  - `Thời gian: 15+10`
  - `Thời gian: Mỗi nước 60s`
  - `Thời gian: Không giới hạn`
- Game clocks should sit near the board:
  - Black clock above the board.
  - White clock below the board.
- Mobile layout must not overflow or cover board controls.

Manual review needed before implementation:

- Confirm `Mỗi nước 60s` matches the intended training use.
- Confirm main time = 0 is allowed only for `Delay`.
- Confirm increment and delay should not be active together in the first implementation.
- Choose default room preset: `15+10` or `10+5`.
- Choose public label for delay-only preset: `Mỗi nước 60s` or `Delay 60s`.

### Online Time Control Change Proposal Design Notes

`ONLINE-TIME-CONTROL-CHANGE-PROPOSAL-DESIGN-1` designs changing Online time control after a room exists. This phase is design/docs only: no runtime proposal code, no SQL change, no UI implementation, no countdown/timeout changes.

Goals:

- Let the only seated player change time control freely before the game starts.
- Require agreement when both players are seated and the game has not started.
- Never allow changing time control while the game is started or the clock is running.
- Keep old room behavior backward-compatible.
- Keep room state as the source of truth. localStorage may remember preferences later, but must not decide the current room time control.

Vietnamese labels for time-control type:

- `Không cộng`
- `Cộng giây`
- `Delay`

English labels for time-control type:

- `No bonus`
- `Increment`
- `Delay`

Additional UI labels:

| Meaning | VI | EN |
| --- | --- | --- |
| Change command | `Đổi thời gian` | `Change time` |
| Proposal title | `Đề xuất đổi thời gian` | `Time change proposal` |
| Accept | `Đồng ý` | `Accept` |
| Decline | `Từ chối` | `Decline` |
| Expired | `Hết hạn` | `Expired` |
| Opponent proposal | `Đối thủ muốn đổi thời gian thành ...` | `Opponent wants to change time to ...` |
| Own proposal | `Bạn đã đề xuất đổi thời gian thành ...` | `You proposed changing time to ...` |
| Countdown | `Còn 15 giây để phản hồi` | `15 seconds left to respond` |
| Started-game block | `Không thể đổi thời gian khi ván đang diễn ra.` | `Time control cannot be changed during the game.` |

Room state rules:

1. Room has one seated player
   - The seated player may change time control directly.
   - The change applies immediately to room state.
   - Reset clock fields from the new time control:
     - `white_time_ms`
     - `black_time_ms`
     - `clock_running_side = null`
     - `clock_started_at = null`
     - `last_clock_update_at = null`
     - `flagged_side = null`
   - Only allow this while the room is not started and not finished.
   - If the room is `waiting` and one seat is empty, this is the normal direct-edit path.

2. Room has two seated players, game not started
   - A player selecting a new time control does not apply it immediately.
   - The app creates a time-change proposal in room state.
   - The opponent sees: `Đối thủ muốn đổi thời gian thành ...` / `Opponent wants to change time to ...`.
   - The opponent has 15 seconds to `Đồng ý` / `Accept` or `Từ chối` / `Decline`.
   - If accepted:
     - apply proposed time control to the main room fields;
     - reset `white_time_ms` and `black_time_ms` from `base_minutes`;
     - reset `clock_running_side`, `clock_started_at`, `last_clock_update_at`, and `flagged_side` to null;
     - clear proposal fields.
   - If declined:
     - keep the old time control;
     - clear proposal fields.
   - If the 15-second window expires:
     - keep the old time control;
     - hide/clear the proposal in UI;
     - implementation may either clear proposal fields with a client update or treat expired proposal fields as inactive until the next update clears them.

3. Room has started / clock is running
   - Do not allow time-control changes.
   - UI should disable the selector or show `Không thể đổi thời gian khi ván đang diễn ra.` / `Time control cannot be changed during the game.`
   - The adapter must reject update/proposal attempts if `game_started = true`, `status = 'finished'`, or `clock_running_side` is not null.

4. Finished/rematch/new game
   - If the rematch flow returns to waiting/not-started setup, the same one-player/two-player rules may apply again.
   - Phase-one implementation may keep the old time control for rematch and defer choosing again after rematch if the state transitions are too risky.
   - If changing after a finished room becomes waiting is supported, reset timer fields exactly like the direct-edit path.

Proposal expiration:

- Proposal duration: 15 seconds.
- Use room timestamp field `time_control_proposal_expires_at`.
- Client may render a local countdown from `time_control_proposal_expires_at`.
- Room state is still canonical. If a client reloads, it must read the active proposal from room state and compute remaining seconds from the timestamp.
- If expired, the proposal should not be accepted even if a stale button remains visible.

Suggested schema for a later phase:

Preferred option: separate nullable columns on `online_rooms`.

```sql
alter table public.online_rooms
  add column if not exists proposed_time_control_type text,
  add column if not exists proposed_base_minutes integer,
  add column if not exists proposed_increment_seconds integer,
  add column if not exists proposed_delay_seconds integer,
  add column if not exists time_control_proposed_by text,
  add column if not exists time_control_proposed_at timestamptz,
  add column if not exists time_control_proposal_expires_at timestamptz;
```

Optional additional fields if UI needs richer status:

```sql
alter table public.online_rooms
  add column if not exists time_control_proposal_status text;
```

Recommended default: no `time_control_proposal_status` in the first schema pass. Null proposal fields mean no active proposal; an expired proposal is inactive when `time_control_proposal_expires_at <= now()`.

Separate-column benefits:

- Easier to read in existing adapter snapshot mapping.
- Easier to validate with check constraints.
- Easier to inspect in Supabase table editor during QA.
- Easier to add RLS checks later.
- Avoids JSON shape drift across clients.
- Realtime payloads remain simple primitive fields.

Separate-column drawbacks:

- Adds more columns.
- Future proposal metadata needs another migration.

Alternative: one `time_control_proposal jsonb` column.

JSONB benefits:

- One column and flexible shape.
- Easy to store a full proposal object.

JSONB drawbacks:

- Harder to validate with simple SQL constraints.
- Harder to query/debug in Supabase UI.
- RLS/check rules are more complex.
- More room for old clients/new clients to disagree about JSON shape.

Recommendation:

- Use separate nullable columns in `ONLINE-TIME-CONTROL-CHANGE-PROPOSAL-SCHEMA-1`.
- Add them with `add column if not exists`.
- Add `not valid` constraints where safe:
  - `proposed_time_control_type in ('none', 'increment', 'delay')` or null.
  - `proposed_base_minutes between 0 and 180` or null.
  - `proposed_increment_seconds between 0 and 30` or null.
  - `proposed_delay_seconds between 0 and 60` or null.
  - `time_control_proposal_expires_at` must be null unless `time_control_proposed_at` is present.
- Keep complex cross-field rules in UI/runtime for the first implementation:
  - `Không cộng` / `No bonus`: store as `increment` with `proposed_increment_seconds = 0`.
  - `Cộng giây` / `Increment`: `proposed_base_minutes >= 10`, `proposed_increment_seconds = 1..30`, `proposed_delay_seconds = 0`.
  - `Delay`: `proposed_base_minutes = 0..180`, `proposed_increment_seconds = 0`, `proposed_delay_seconds = 1..60`.
  - Do not enable increment and delay together.

`ONLINE-TIME-CONTROL-CHANGE-PROPOSAL-SCHEMA-1`:

- Adds the proposal columns to `online_rooms`:
  - `proposed_time_control_type`
  - `proposed_base_minutes`
  - `proposed_increment_seconds`
  - `proposed_delay_seconds`
  - `time_control_proposed_by`
  - `time_control_proposed_at`
  - `time_control_proposal_expires_at`
- Uses separate nullable columns, not `jsonb`.
- Keeps all proposal fields nullable so old rooms remain valid.
- Adds safe `not valid` constraints for enum/range/timestamp consistency.
- Does not enforce complex proposal rules in SQL. The next runtime phase must enforce min 10 minutes for `Không cộng`/`Cộng giây`, allow main time 0 only for `Delay`, and prevent increment plus delay at the same time.
- Updates the manual cleanup helper so abandoned stale rooms clear proposal fields.
- Requires running `docs/supabase-online-schema.sql` again in Supabase SQL Editor after review. Expected result: `Success. No rows returned`.
- Does not implement proposal UI/runtime, direct apply, accept, decline, or expiry behavior.

RLS/policy notes:

- No RLS change is required for this design phase.
- No RLS change is required for `ONLINE-TIME-CONTROL-CHANGE-PROPOSAL-SCHEMA-1` because the current public-beta update policy is broad enough for these room-field updates. It is still not production-hard.
- If later RLS hardening restricts columns, allow seated players to create/accept/decline proposal only before `game_started = false`.
- Future RPC/Auth hardening should validate:
  - proposer is seated;
  - accepter is the other seated player;
  - proposal is not expired;
  - room is not started/finished;
  - proposed values are valid.

Implementation roadmap:

1. `ONLINE-TIME-CONTROL-CHANGE-PROPOSAL-SCHEMA-1`
   - Add proposal columns.
   - Add safe constraints.
   - Document SQL manual run.
2. `ONLINE-TIME-CONTROL-CHANGE-PROPOSAL-REAL-1`
   - Add UI action and proposal panel.
   - Direct-apply when one player is seated.
   - Proposal/accept/decline/expire when two players are seated.
   - Reset timer fields on accepted/direct changes.
   - Block changes during started games.

`ONLINE-TIME-CONTROL-CHANGE-PROPOSAL-REAL-1`:

- Adds a compact change-time area in the Online room info modal.
- Uses the same preset/custom validation as room creation:
  - `Không cộng` / `No bonus`: 10-180 minutes, no increment, no delay.
  - `Cộng giây` / `Increment`: 10-180 minutes, increment 1-30 seconds, no delay.
  - `Delay`: 0-180 minutes, delay 1-60 seconds, no increment.
- If only one seat is occupied and the room is not started, the selected time control is applied directly to room state.
- If both seats are occupied and the room is not started, selecting a new time control creates a 15-second proposal in room state.
- The proposer sees their pending proposal and countdown. The opponent sees accept/decline actions and countdown.
- Accepting applies the proposed time control, resets clock fields, and clears proposal fields.
- Declining or expiration keeps the old time control and clears/hides proposal fields.
- Starting a game clears any stale proposal.
- Changing time control is blocked when `game_started = true`, the room is finished, or `clock_running_side` is not null.
- Room state remains the source of truth; proposal state is not stored in localStorage.
- Limitation: proposal accept/decline uses ordinary guarded room updates, not a dedicated RPC/transaction yet. Race protection checks the proposer, expiry timestamp, `game_started = false`, and `clock_running_side is null`, but future hardening should move this to RPC/Auth.

## Firebase Backend Archive

This archived section documents the Firebase path explored before the Supabase pivot. It is no longer the main roadmap because Firestore setup was blocked by billing requirements in the current user flow. Do not add Firebase SDK, config, rules, or network calls for the Supabase pivot phase.

### Backend Direction

Archived backend: Firebase Firestore.

Reasons:

- Firestore realtime listeners fit the current room/move-list model.
- It works from a static GitHub Pages deployment.
- The data model can stay close to the current mock adapter: room snapshot plus append-only moves.
- Security rules can later restrict room writes by `clientId`, player seat, turn, and monotonic move count.

Realtime Database remains possible for a simpler tree-shaped implementation, but Firestore is the preferred first implementation because document/subcollection structure maps cleanly to `rooms/{roomCode}` and `rooms/{roomCode}/moves/{moveId}`.

### Room Code Contract

- Room code is always 6 digits.
- The current mock UI may auto-pad short join input with leading zeroes, for example `1312` -> `001312`.
- Backend join must check that the normalized room code exists.
- Backend create must avoid collisions with active rooms.
- If a generated code already exists and is still active, generate a different code and retry.
- Room code is a public join code, not a secret. Security must come from rules and player-seat checks, not from hiding the code.

### Room Document Schema

Suggested Firestore path:

```text
rooms/{roomCode}
```

Suggested room document:

```json
{
  "roomCode": "123456",
  "status": "waiting",
  "createdAt": 0,
  "updatedAt": 0,
  "expiresAt": 0,
  "createdByClientId": "client-a",
  "whiteClientId": "client-a",
  "blackClientId": null,
  "whiteName": "Ẩn danh",
  "blackName": "Đang chờ...",
  "sideToMove": "w",
  "moveCount": 0,
  "lastMoveId": null,
  "result": "none",
  "resultReason": null,
  "timeControl": {
    "type": "none",
    "label": "Không giới hạn"
  },
  "version": 1
}
```

Room statuses:

- `waiting`: room created, waiting for the second player.
- `active`: both seats are filled and the game is active.
- `finished`: game ended normally.
- `abandoned`: room was left, expired, or abandoned before a normal finish.

Mock status mapping:

- Mock `waiting` maps to backend `waiting`.
- Mock `joined` means the local client has entered a mock room; in backend it usually becomes `active` once both seats are filled.
- Mock `left` is local/mock cleanup; backend can map a real leave to `abandoned` or `finished` depending on later rules.
- `idle` is a local/client state, not a persisted backend room status.

### Player And Session Model

Phase-one online does not require login.

- Generate one `clientId` per browser and store it in localStorage, for example `onlineClientId`.
- When creating a room, the creator is White by default.
- When joining a waiting room, the second player becomes Black.
- If the same browser refreshes, the same `clientId` can reclaim its previous seat if it matches `whiteClientId` or `blackClientId`.
- If a third client enters a full room, reject join for the first backend MVP.
- Spectators are out of scope for the first backend MVP.
- If no display name exists, use `Ẩn danh`. Do not reuse the local profile label `Máy này` as an online player name.

### Move Schema

Suggested Firestore path:

```text
rooms/{roomCode}/moves/{moveId}
```

Suggested move document:

```json
{
  "moveId": "123456-1-client-a",
  "ply": 1,
  "from": "e2",
  "to": "e4",
  "promotion": null,
  "san": "e4",
  "fenBefore": "initial-or-previous-fen",
  "fenAfter": "fen-after-move",
  "byClientId": "client-a",
  "byColor": "w",
  "createdAt": 0,
  "source": "local-human"
}
```

Rules:

- `ply` must be monotonic and should equal the expected next ply.
- `moveId` must be unique and stable.
- Clients must track applied move ids or `lastMoveId` to avoid double-apply.
- Remote moves must enter local commit through `MOVE_SOURCES.remote-opponent`.
- Redo is local-only and must not be submitted as an online move.
- Restore/reconnect rebuilds state and must not be submitted as a new move.

### Sync Model

Minimal move sync flow:

1. Local player makes a legal move.
2. The app commits locally with source `local-human`.
3. `notifyOnlineMoveCommitted` sends a move payload through the current online adapter.
4. Backend adapter writes the move only if room state, turn, seat, and expected ply are valid.
5. Opponent listens to room/move updates.
6. Opponent receives a new move from another `clientId`.
7. Opponent validates basic order and applies it with source `remote-opponent`.
8. Applying a remote move must not send the move back to backend.
9. Remote moves must not schedule bot moves.
10. Double-apply is prevented with `lastMoveId`, applied move ids, or both.

The server move list is canonical. Clients should rebuild from the initial position plus sorted moves when recovering from mismatch.

### Turn Lock And Concurrency

Client UX should prevent illegal send attempts:

- Only the client assigned to the side to move can send a move.
- Only send when local board ply matches room `moveCount`.
- Disable or ignore board input while a local online move is awaiting backend acknowledgement if needed.

Backend should also protect the room:

- Reject writes from clients that are not `whiteClientId` or `blackClientId`.
- Reject moves from the wrong side.
- Reject moves whose expected ply does not match the room `moveCount`.
- Use a transaction, batch with version check, or rule-supported monotonic check to handle simultaneous submissions.

### Reconnect And Restore

Reconnect flow:

1. Load or generate local `clientId`.
2. Read `rooms/{roomCode}`.
3. Determine whether this client is White, Black, or neither.
4. If it matches an existing seat, reconnect to that seat.
5. Load moves ordered by `ply`.
6. Rebuild `game` from the initial position plus moves, or from trusted FEN if later code proves it safe.
7. Set local online state from room snapshot.

Online restore must stay separate from normal local autosave/history. Do not load an online room as a normal local game, and do not treat restore as a new move source.

### Endgame Schema

Room result values:

- `none`
- `white-win`
- `black-win`
- `draw`

Suggested `resultReason` values:

- `checkmate`
- `stalemate`
- `resignation`
- `draw-agreement`
- `timeout`
- `abandoned`

The first move-sync backend phase can defer most endgame actions, but the room schema should reserve these fields now.

### Draw, Undo, And Resign

These are later backend actions, not part of first move sync.

Suggested future room fields:

```json
{
  "drawOffer": {
    "byClientId": null,
    "byColor": null,
    "createdAt": null,
    "status": "none"
  },
  "undoRequest": {
    "byClientId": null,
    "targetPly": null,
    "createdAt": null,
    "status": "none"
  }
}
```

Notes:

- Resign is simpler than draw/undo and can be implemented before them if needed.
- Draw offer and undo request need explicit accept/decline state.
- Online undo should remain disabled or mock-only until both clients and backend rules can keep move lists consistent.

### Time Control

Time control is deferred.

- Current mock label remains `Không giới hạn`.
- Real online clocks need server timestamps or a clearly agreed time source.
- Do not implement real time/bonus/delay before basic move sync is stable.
- The schema keeps `timeControl` as a reserved object for later phases.

### Security Rules Notes

- Firebase frontend config is not a secret by itself; security rules are the real protection.
- Do not ship production with public write access to all rooms/moves.
- Dev rules may be temporarily loose only with an explicit TODO to tighten before public use.
- A client may write only to rooms where it is `whiteClientId` or `blackClientId`.
- Moves should be append-only; do not allow editing old move documents.
- If feasible in rules, reject wrong-turn moves and wrong `moveCount` updates.
- Client validation is still required for good UX and defense in depth.

### Adapter Plan

Keep UI code behind adapter methods.

Current mock shape should remain:

```js
createMockOnlineRoomAdapter()
getOnlineRoomAdapter()
```

Future backend shape:

```js
createFirebaseOnlineRoomAdapter()
```

Rules:

- UI handlers call `getOnlineRoomAdapter()`.
- Firebase code should live inside the backend adapter, not inside board click handlers or modal handlers.
- Keep the mock adapter available for offline QA and fallback.
- Later phases can choose adapter based on configuration, feature flag, or Firebase availability.

### Legacy Firebase Phase Roadmap

- `ONLINE-BACKEND-SETUP-1`: add Firebase project config placeholder, load backend helper safely, draft dev rules, keep backend disabled unless configured.
- `ONLINE-ROOM-BACKEND-ADAPTER-1`: implement `createFirebaseOnlineRoomAdapter` with create/join/leave/getSnapshot/onSnapshot, no move sync yet.
- `ONLINE-CREATE-JOIN-BACKEND-1`: wire create/join UI to backend adapter behind a feature flag and test two browsers.
- `ONLINE-MOVE-SYNC-1`: submit local moves and apply remote moves with `remote-opponent`.
- `ONLINE-TURN-LOCK-1`: enforce client-side turn lock and add backend transaction/version checks.
- `ONLINE-RECONNECT-RESTORE-1`: reconnect by `clientId`, reload move list, rebuild board, keep local autosave separate.
- `ONLINE-ENDGAME-SYNC-1`: sync checkmate/draw/resign result fields.
- `ONLINE-TIME-CONTROL-REAL-1`: add real online clocks after move sync and reconnect are stable.

### Firebase Setup Notes - Paused Alternative

Firebase setup is kept only as historical/optional scaffolding. The main path is Supabase.

`ONLINE-BACKEND-SETUP-1` adds only safe scaffolding:

- `online-firebase.js`: browser helper and placeholder `createFirebaseOnlineRoomAdapter()`.
- `firebase-config.example.js`: sample config; copy to `firebase-config.js` only for local/backend testing.
- `docs/firebase-firestore-rules.md`: development rules draft and production TODOs.

`ONLINE-ROOM-BACKEND-ADAPTER-1` upgrades the helper into a room-level Firestore adapter:

- `createRoom()` writes `rooms/{roomCode}` with `status: "waiting"` and the creator seated as White.
- `joinRoom(roomCode)` normalizes a 6-digit room code, joins the open Black seat, and moves the room to `status: "active"`.
- `leaveRoom()` keeps the document and marks an unfinished room as `abandoned`.
- `getSnapshot()` and `onSnapshot(callback)` return UI-safe room fields and listen only to the room document.
- `sendMove()`, `requestUndo()`, `offerDraw()`, and `resign()` remain no-op placeholders. Move sync is still reserved for `ONLINE-MOVE-SYNC-1`.
- The adapter returns `null` unless backend mode is explicitly `firebase`, Firebase config is usable, and the Firebase compat SDK is already loaded. This preserves mock fallback.

Manual Firebase setup later:

1. Create a Firebase project in the Firebase console.
2. Create a web app and copy the web config.
3. Enable Firestore.
4. Copy `firebase-config.example.js` to `firebase-config.js`.
5. Replace placeholder values with the web app config.
6. Load the Firebase compat SDK and `firebase-config.js` before `online-firebase.js` when doing backend testing.
7. Review Firestore rules before any public test.
8. Keep `firebase-config.js` local; `.gitignore` excludes it so real project config is not committed by accident.

Current checked-in `index.html` intentionally loads only `online-firebase.js` before `script.js`. It does not load Firebase SDK scripts or a real `firebase-config.js` by default. This means normal users stay on the mock adapter unless a tester deliberately adds the SDK/config script tags or another safe loading mechanism.

Example test-only script order:

```html
<script src="https://www.gstatic.com/firebasejs/10.12.5/firebase-app-compat.js" defer></script>
<script src="https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore-compat.js" defer></script>
<script src="firebase-config.js" defer></script>
<script src="online-firebase.js" defer></script>
<script src="script.js" defer></script>
```

Do not commit real Firebase config unless the team intentionally accepts that exposure and has reviewed Firestore rules. Firebase web config is not a server secret, but unrestricted database rules are unsafe.

Firebase Console checklist:

1. Open Firebase Console and create a project.
2. Add a Web App.
3. Copy the generated Firebase web config into local `firebase-config.js`.
4. Open Firestore Database and create a database.
5. Use temporary test/dev rules only for private QA.
6. Before any shared/public test, review `docs/firebase-firestore-rules.md` and avoid broad public writes.

Main `index.html` does not load SDK/config by default. For real backend QA, use a temporary local page/script order or temporary local HTML edit that loads the Firebase compat SDK and `firebase-config.js` before `online-firebase.js`. Do not commit that real config.

Important notes:

- The app must keep using the mock adapter when config is missing or Firebase SDK is unavailable.
- Firebase web config is not a server secret, but it should still be treated carefully and paired with strict rules.
- Do not allow broad public writes in production.
- `clientId` in localStorage is only a lightweight seat identity, not strong authentication.
- `clientId` is stored under `ichessOnlineClientId`.
- Backend mode can be enabled by `window.IChessOnlineBackendMode = "firebase"`, `window.ICHESS_ONLINE_BACKEND = "firebase"`, or localStorage key `ichessOnlineBackend` with value `firebase`.
- The room adapter writes only `rooms/{roomCode}` in this phase. It does not write `moves`.
- Phase `ONLINE-MOVE-SYNC-1` will add move writes and remote move application behind the same adapter boundary.

Backend QA console commands:

```js
localStorage.setItem("ichessOnlineBackend", "firebase")
localStorage.removeItem("ichessOnlineBackend")
```

After changing the key, reload the page so `getOnlineRoomAdapter()` can choose the correct adapter. If Firebase SDK or `firebase-config.js` is missing, the adapter returns `null` and the app falls back to mock.

Two-browser create/join QA:

1. Create a local `firebase-config.js` from `firebase-config.example.js`.
2. Load Firebase compat SDK scripts, `firebase-config.js`, `online-firebase.js`, then `script.js` in that order for the QA build/page.
3. In browser A, run `localStorage.setItem("ichessOnlineBackend", "firebase")` and reload.
4. In browser B, run the same command and reload.
5. Browser A: choose Online, create a table, and record the 6-digit `roomCode`.
6. Firebase Console: confirm Firestore has `rooms/{roomCode}` with `status: "waiting"`, `whiteClientId` set, `blackClientId: null`, `moveCount: 0`, `result: "none"`, and `timeControlLabel: "Không giới hạn"`.
7. Browser B: choose Online, enter the same room code, and join.
8. Firebase Console: confirm `rooms/{roomCode}.status` becomes `active` and `blackClientId` is set.
9. Browser A: confirm the room info snapshot updates to active/joined state without reopening the page.
10. Browser B: confirm the room info modal has no `undefined`/`null` values.
11. Press Leave table in either browser and confirm it does not crash. The room may become `abandoned`.
12. Run `localStorage.removeItem("ichessOnlineBackend")` and reload to return to mock mode.

Commit checklist before backend QA:

- Include `online-firebase.js`; `index.html` references it.
- Include `firebase-config.example.js`; real `firebase-config.js` should remain local unless the team explicitly decides otherwise.
- Include `docs/firebase-firestore-rules.md`; rules must be reviewed before broader testing.
- Do not proceed to `ONLINE-MOVE-SYNC-1` until create/join is verified with a real Firebase project in two browsers or devices.

### ONLINE-FINISHED-ROOM-REMATCH-LIFECYCLE-FIX-1

- Fix the Online restore render path so the `Người chơi` color dropdown is hidden immediately when the restored mode is Online.
- When one player leaves a `finished` Supabase room and another player remains, the room becomes reusable instead of trapping the next player in the old result state:
  - clear the leaving seat;
  - clear ready/start, draw offer, and rematch offer state;
  - reset result fields and move counters;
  - increment `game_number` so old `online_moves` do not apply to the next game;
  - set room status back to `waiting`.
- If both seats are empty, the room still becomes `abandoned`.
- The room info modal now exposes `Tái đấu` when a finished room still has both players seated, so rematch is available after the result overlay is closed.
- Pending rematch offers are cleared when a player leaves, so the remaining player returns to the normal waiting flow.
- No SQL/schema change is required for this phase; it reuses the existing `game_number` and rematch fields.

## Future Phase Roadmap

### ONLINE-MOVE-SOURCE-1

- Add source-aware wrapper around `makeMove`.
- No backend yet.
- Ensure bot/local/replay behavior remains identical.
- Add tests or smoke script for source behavior if practical.

### ONLINE-ROOM-MOCK-1

- Add local in-memory/mock room adapter.
- Add UI skeleton for create/join/leave.
- Simulate two clients in one browser/dev harness.
- No Firebase/Supabase yet.

### ONLINE-BACKEND-PIVOT-SUPABASE-1

- Pause Firebase as the main path because Firestore setup required billing.
- Make Supabase the main backend plan.
- Keep mock fallback and Firebase archive intact.

### ONLINE-SUPABASE-SETUP-1

- Add `supabase-config.example.js`.
- Add `online-supabase.js` safe helper.
- Do not load Supabase by default unless backend mode/config are ready.

### ONLINE-SUPABASE-SCHEMA-1

- Add SQL schema for `online_rooms` and `online_moves`.
- Add dev RLS policy draft with clear production warnings.

### ONLINE-SUPABASE-CREATE-JOIN-1

- Implement real create/join/leave/snapshot for Supabase rooms.
- Test two browsers/devices joining the same room.
- Do not sync moves yet.

### ONLINE-SUPABASE-MOVE-SYNC-1

- Submit local moves.
- Subscribe to remote moves.
- Apply remote moves with `MOVE_SOURCES.remote-opponent`.
- Avoid double-apply and bot scheduling.

### ONLINE-TIME-CONTROL-DESIGN-1

- Document Online timer presets, Custom rules, room-state sync, reconnect behavior, move-clock semantics, timeout handling, and UI placement.
- No runtime, SQL, Supabase adapter, or UI implementation changes.

### ONLINE-TIME-CONTROL-SCHEMA-1

- Thêm cột Supabase room cho time-control type, base/increment/delay, thời gian còn lại, bên đang chạy clock, timestamp anchor, flagged side và timeout result reason.
- Ghi rõ constraints/defaults/RLS expectations trước khi implement đồng hồ thật.
- Cần chạy `docs/supabase-online-schema.sql` trong Supabase sau khi review.

### ONLINE-TIME-CONTROL-UI-1

- Thêm chọn time control cho Online room bằng preset và Custom đã chốt.
- Hiển thị time control dạng chỉ đọc cho người join và trong room info.
- Chưa chạy clock thật cho tới runtime phase.
- Default tạo room là `15+10`, lưu `time_control_type = 'increment'`, `base_minutes = 15`, `increment_seconds = 10`, `delay_seconds = 0`.
- Khi tạo room Supabase, client ghi `time_control_type`, `base_minutes`, `increment_seconds`, `delay_seconds`, `white_time_ms`, `black_time_ms`, và reset `clock_running_side`, `clock_started_at`, `last_clock_update_at`, `flagged_side` về null.
- Người join/reload/F5 đọc label từ room snapshot, không dùng localStorage làm source of truth cho room hiện tại.
- Room cũ hoặc timer fields null fallback về `Không giới hạn`.
- Rematch giữ time control hiện tại và reset các field clock; chưa có chọn lại time control sau khi room đã tạo trong phase này.
- Limitation đúng scope: chưa có countdown thật, chưa trừ giờ theo nước đi, chưa timeout.

### ONLINE-TIME-CONTROL-RUNTIME-1

- Bắt đầu clock sau ready/start.
- Lưu timer state nguồn sự thật trong room snapshot.
- Áp dụng increment/delay khi move được accept và restore countdown đúng sau reconnect/F5.
- UI render clock Trắng/Đen gần bàn cờ từ `white_time_ms`, `black_time_ms`, `clock_running_side`, `last_clock_update_at`, và `clock_started_at`.
- Supabase adapter cập nhật clock khi start, khi submit move thành công, khi resign/draw/leave/rematch reset, và khi timeout.
- Timeout phase đầu set `flagged_side`, `status = 'finished'`, `result_reason = 'timeout'`, dừng `clock_running_side`, và dùng luật đơn giản: hết giờ là thua, chưa xét thiếu quân chiếu hết.
- Limitation: timestamp dùng `Date.now()`/client timestamp trong phase đầu, chưa có RPC/server transaction chuyên biệt cho clock. Update timeout có điều kiện để giảm race giữa hai client.

### ONLINE-TIME-CONTROL-QA-FIX-1

- Sửa các vấn đề reconnect, timeout, rematch reset, mobile layout, và race condition phát hiện sau runtime QA.

### ONLINE-TIME-CONTROL-CHANGE-PROPOSAL-DESIGN-1

- Thiết kế UX đổi time control trong phòng Online.
- Một người trong phòng được đổi trực tiếp trước khi start.
- Hai người trong phòng cần proposal 15 giây và người còn lại đồng ý.
- Cấm đổi khi ván đang chạy.
- Chốt label VI/EN: `Không cộng` / `Cộng giây` / `Delay` và `No bonus` / `Increment` / `Delay`.
- Đề xuất schema phase sau dùng các cột riêng thay vì `jsonb`.
- Không implement runtime proposal và không sửa SQL trong phase này.

### ONLINE-TIME-CONTROL-CHANGE-PROPOSAL-SCHEMA-1

- Thêm các cột proposal đổi thời gian vào `online_rooms` bằng `add column if not exists`: `proposed_time_control_type`, `proposed_base_minutes`, `proposed_increment_seconds`, `proposed_delay_seconds`, `time_control_proposed_by`, `time_control_proposed_at`, `time_control_proposal_expires_at`.
- Dùng cột riêng nullable, không dùng `jsonb`, để giữ tương thích với room cũ.
- Thêm constraints an toàn dạng `not valid` cho enum/range/timestamp.
- Cleanup helper clear proposal fields khi room cũ bị chuyển `abandoned`.
- Phase này cần chạy lại `docs/supabase-online-schema.sql` trong Supabase SQL Editor.
- Chưa có UI/runtime proposal; phase sau mới xử lý đổi trực tiếp, đồng ý, từ chối và hết hạn 15 giây.

### ONLINE-TIME-CONTROL-CHANGE-PROPOSAL-REAL-1

- Implement đổi trực tiếp khi phòng chỉ có một người.
- Implement proposal/accept/decline/expire 15 giây khi phòng đủ hai người trước start.
- Reset clock fields khi áp dụng time control mới.
- Block thay đổi khi game đã started hoặc clock đang chạy.
- UI dùng label `Không cộng` / `Cộng giây` / `Delay` và `No bonus` / `Increment` / `Delay`.
- Proposal render từ room snapshot, không dùng localStorage làm source of truth.
- Limitation phase đầu: chưa có RPC/transaction chuyên biệt cho proposal; update có guard theo proposer, expiry timestamp, trạng thái chưa started, và clock chưa chạy.

### ONLINE-PREMOVE-DESIGN-1

Phase này chỉ thiết kế Online premove, chưa implement runtime, chưa sửa SQL, chưa đổi flow move hiện có.

#### Kết quả rà soát premove hiện có

- `script.js` hiện vẫn có premove local thật, không chỉ là dấu vết cũ.
- State chính:
  - `premove`
  - `premoveSource`
- Các function liên quan:
  - `selectPremoveSource(square)`: chọn quân dự định đi trước.
  - `clearPremove()`: xóa premove hiện tại.
  - `isPremoveSquare(square)`: dùng cho render highlight.
  - `isLegalPremove(from, to, promotion)`: tạo FEN tạm với lượt của quân premove để validate bằng `Chess`.
  - `setPremove(from, to)`: đặt premove, thay premove cũ, promotion premove hiện mặc định queen.
  - `tryExecutePremove()`: sau một move, nếu premove tới lượt thì clear trước rồi gọi `makeMove(storedPremove, { skipPremove: true })`.
  - `handleSquareClick(square)` và `handleDragAndDrop(event)`: chỉ cho đặt premove khi `getCurrentMode() === "local"`.
  - `renderBoard()`: thêm class `.premove` cho source/target.
- `style.css` hiện có class `.premove` và rule `.selected.premove`.
- Bot/Turtle/Bee gọi `makeMove(..., { skipPremove: true })` để không kích hoạt premove sau nước bot.
- Kết luận tái dùng:
  - Có thể tham khảo và tái dùng ý tưởng validate bằng FEN tạm trong `isLegalPremove`.
  - Có thể tái dùng visual class `.premove` hoặc tách thành `.premove-source` / `.premove-target`.
  - Không nên dùng trực tiếp state global `premove` hiện tại cho Online nếu chưa tách mode, vì nó đang phục vụ local cùng máy và có logic đặc thù `getCurrentMode() === "local"`.

#### Định nghĩa Online premove

- Premove là nước dự định của người chơi, chỉ được đặt khi chưa tới lượt mình.
- Khi tới lượt, client tự kiểm tra lại trên board mới:
  - hợp lệ thì submit như một nước Online bình thường;
  - không hợp lệ thì tự hủy.
- Phase đầu mỗi bên chỉ có tối đa 1 premove.
- Đặt premove mới thay premove cũ của cùng bên.
- Premove là ý định riêng của người chơi, đối thủ không nên nhìn thấy trước.

#### Điều kiện đặt premove

- Chỉ áp dụng Online room đang started/running.
- Game chưa `finished`, chưa có `flagged_side`, chưa timeout.
- Không phải lượt của mình.
- Người chơi phải đang ngồi đúng màu:
  - Trắng chỉ đặt premove quân Trắng khi đang tới lượt Đen.
  - Đen chỉ đặt premove quân Đen khi đang tới lượt Trắng.
- Spectator hoặc client không thuộc bên đó không được đặt premove.
- Không đặt premove khi đang có promotion picker bắt buộc.
- Piece được chọn phải là quân của mình.

#### Execute premove

- Chỉ thử execute sau khi đối thủ đi nước hợp lệ và room snapshot/move mới đã được áp dụng vào board local.
- Điều kiện trước khi execute:
  - room hiện tại vẫn là room chứa premove;
  - room chưa finished;
  - không có `flagged_side`;
  - `side_to_move`/`game.turn()` đã là màu của mình;
  - premove chưa từng được submit;
  - không đang có online move submit pending.
- Nếu hợp lệ:
  - clear premove local trước khi submit để tránh duplicate từ Realtime/polling/F5 event lặp;
  - gọi lại cùng flow submit move online hiện tại, không viết đường submit riêng;
  - Timer runtime xử lý như move thường.
- Nếu submit fail:
  - phase đầu clear premove để tránh loop submit;
  - có thể hiển thị status nhẹ, ví dụ `Nước đi trước chưa hợp lệ`.

#### Timer và timeout

- Premove khi execute là một move thật.
- Không bypass clock:
  - bên vừa đi trước đó vẫn bị trừ giờ/cộng increment/delay theo flow hiện tại;
  - premove submit cũng chạy qua cùng clock move integration.
- Nếu người chơi đã timeout/flag trước khi premove execute, không execute premove.
- Nếu snapshot sau nước đối thủ vừa khiến tới lượt mình nhưng timeout cũng đã được xác định, timeout ưu tiên trước premove.

#### Promotion

- Local premove hiện mặc định promotion là queen trong `setPremove`.
- Online phase đầu nên chọn phương án an toàn:
  - không mở promotion popover khi đặt premove;
  - nếu premove là promotion, mặc định queen giống local hiện tại, hoặc chặn promotion premove trong `ONLINE-PREMOVE-REAL-1` nếu QA thấy dễ gây hiểu nhầm.
- Đề xuất cho phase đầu: hỗ trợ promotion premove mặc định queen chỉ khi dùng lại được validation rõ ràng; không làm UI chọn quân phong cấp trước.
- Limitation cần ghi trong UI/QA: chưa có picker chọn promotion cho premove.

#### Capture, check và legality

- Premove capture được phép nếu legal tại thời điểm execute.
- Nếu quân/ô đích thay đổi khiến move không còn legal, clear premove.
- Nếu move để vua bị chiếu hoặc vi phạm luật, clear premove.
- Không tự suy luận bằng tọa độ; phải validate bằng legal move function/`Chess.move` trên board mới.

#### Visual

- Khi đặt premove:
  - highlight source/target bằng màu premove riêng.
  - Có thể dùng class hiện có `.premove`, hoặc tách rõ `.premove-source` và `.premove-target` nếu cần style tinh hơn.
- Highlight không được lẫn với:
  - selected square;
  - legal move;
  - last move;
  - checked king.
- Khi premove clear hoặc execute, bỏ highlight ngay.
- Mobile/touch dùng cùng click/tap path với board.

#### Hủy premove

- Phase đầu đề xuất UX đơn giản:
  - đặt premove mới thay premove cũ;
  - click/tap vào premove source/target để clear;
  - click/tap ô trống không bắt đầu premove cũng clear;
  - `Escape` gọi `clearPremove` như hiện tại có thể tiếp tục clear selection/premove.
- Không thêm nút UI riêng trong phase đầu trừ khi QA thấy cần.

#### Nơi lưu state

Đánh giá hai hướng:

- Local-only:
  - Ưu điểm: không cần SQL, không lộ ý định cho đối thủ, đơn giản, ít race hơn.
  - Nhược điểm: F5/reload mất premove.
- Supabase-backed:
  - Ưu điểm: F5/reconnect giữ premove.
  - Nhược điểm: room state public beta hiện đọc được, đối thủ có thể thấy premove; cần schema/RLS/RPC phức tạp hơn.

Đề xuất phase đầu: local-only premove.

- Không thêm cột Supabase trong `ONLINE-PREMOVE-REAL-1`.
- Chấp nhận F5 mất premove.
- Nếu user muốn reconnect giữ premove, làm phase schema riêng sau với thiết kế private/player-scoped state, không lưu thẳng ý định vào room public.

#### Race và Realtime duplicate

- Realtime snapshot/polling có thể đến nhiều lần.
- Cần guard execute:
  - lưu `onlinePremoveRoomCode`;
  - lưu `onlinePremoveGameNumber` hoặc snapshot move count khi đặt;
  - lưu cờ `onlinePremoveSubmitting`;
  - clear local premove trước khi gọi submit;
  - không submit nếu adapter đang bận hoặc không phải lượt mình.
- Nếu board nhận cùng snapshot hai lần, premove đã clear nên không submit lần hai.
- Nếu submit trả về lỗi, không restore premove trong phase đầu.

#### Tích hợp với move submit

- Không viết đường submit move riêng cho premove.
- Nên thêm helper ở `script.js` phase runtime:
  - `queueOnlinePremove(from, to)`
  - `clearOnlinePremove()`
  - `isOnlinePremoveSquare(square)`
  - `tryExecuteOnlinePremove(reason)`
  - `canQueueOnlinePremoveFrom(square)`
- `tryExecuteOnlinePremove` nên gọi cùng helper đang được dùng khi người chơi đi online thật, để tái dùng:
  - validation;
  - Supabase update;
  - timer update;
  - notation/history;
  - status/result.
- Nếu flow hiện chỉ có `makeMove` rồi adapter submit, cần đặt hook sau khi remote move đã apply và trước khi render ổn định.

#### Không ảnh hưởng local/bot/replay

- Không xóa premove local hiện có.
- Không đổi `getCurrentMode() === "local"` behavior trong phase design.
- Online premove nên dùng state riêng hoặc mode guard rõ ràng để không làm hỏng:
  - local 2 player premove;
  - bot/Turtle/Bee;
  - replay;
  - promotion popover hiện có.

#### Roadmap đề xuất

- Nếu chốt local-only: đi tiếp `ONLINE-PREMOVE-REAL-1`.
- Nếu chốt cần giữ premove sau F5/reconnect: tạo `ONLINE-PREMOVE-SCHEMA-1` trước, nhưng cần giải quyết vấn đề đối thủ đọc được premove.

### ONLINE-PREMOVE-REAL-1

- Implement Online premove bằng state local-only trên client:
  - `onlinePremove`
  - `onlinePremoveSource`
  - `onlinePremoveSubmitting`
- Không lưu premove vào Supabase, không thêm SQL/schema, không để đối thủ đọc được ý định premove.
- Local 2 player không còn đặt premove nữa:
  - nhánh click local premove cũ trong `handleSquareClick` bị vô hiệu hóa;
  - nhánh drag/drop local premove cũ bị vô hiệu hóa;
  - local vẫn đi nước bình thường theo lượt.
- Online premove chỉ đặt được khi:
  - mode Online;
  - room Supabase đang `active`;
  - game đã started;
  - chưa finished, chưa `flaggedSide`;
  - client đang ngồi đúng màu;
  - chưa tới lượt mình;
  - quân được chọn là quân của mình;
  - không có promotion picker đang mở;
  - không có move submit pending.
- Click/tap flow:
  - click quân của mình khi chưa tới lượt để chọn premove source;
  - click ô đích để đặt premove;
  - đặt premove mới thay premove cũ;
  - click lại source/target hoặc click không hợp lệ sẽ clear premove.
- Drag/drop Online:
  - kéo quân của mình khi chưa tới lượt sẽ thử đặt premove;
  - không submit move thật khi chưa tới lượt.
- Execute:
  - thử execute sau khi remote move được apply hoặc khi snapshot mới xác nhận đã tới lượt mình;
  - validate lại trên board hiện tại;
  - clear premove trước khi submit để tránh duplicate từ Realtime/polling;
  - submit bằng flow `makeMove(..., { skipPremove: true })` hiện có để timer/move sync/history/status xử lý như nước thường;
  - nếu submit/legality fail thì clear premove để tránh loop.
- Timer/timeout:
  - premove không bypass timer;
  - nếu timeout được detect trước execute thì timeout ưu tiên, premove bị clear.
- Promotion premove:
  - phase này dùng mặc định queen giống local premove cũ;
  - chưa có picker chọn quân phong cấp cho premove.
- Visual:
  - tái dùng class `.premove` hiện có cho source/target;
  - highlight chỉ local client thấy vì state không sync.
- Clear premove khi:
  - execute thành công;
  - illegal khi tới lượt;
  - user clear/replace;
  - room finished/timeout;
  - leave room;
  - rematch/new game;
  - switch mode/reset interaction;
  - F5/reload.

### ONLINE-PREMOVE-PSEUDOLEGAL-SETTING-FIX-1

- Thêm setting `Premove` trong nhóm toolbar/settings, mặc định tắt và lưu bằng localStorage.
- Setting này chỉ ảnh hưởng Online premove:
  - tắt thì không queue premove;
  - nếu đang có premove pending mà tắt setting thì clear ngay;
  - Local 2 player, Bot và Replay vẫn không có premove.
- Đổi bước đặt premove từ full legal validation sang pseudo-legal intent/shape validation:
  - kiểm tra mode Online, đúng màu, chưa tới lượt, room đang chạy, chưa timeout/finished;
  - kiểm tra target nằm trong bàn và hình dạng nước đi phù hợp với quân;
  - không yêu cầu nước phải legal trên board hiện tại.
- Pawn:
  - cho đi thẳng 1 ô;
  - cho đi thẳng 2 ô từ hàng xuất phát;
  - cho ăn chéo 1 ô phía trước dù target hiện tại trống, có quân mình, hoặc có quân đối thủ;
  - en passant không tự quyết định lúc đặt, chỉ validate khi execute.
- Knight:
  - cho shape chữ L, không quan tâm target hiện tại.
- Bishop/Rook/Queen:
  - cho đúng hướng chéo/ngang/dọc;
  - không reject vì đường hiện tại đang bị chắn.
- King:
  - cho đi 1 ô quanh vua;
  - không hỗ trợ castling premove trong phase này.
- Promotion premove:
  - tiếp tục mặc định queen như `ONLINE-PREMOVE-REAL-1`;
  - không thêm picker promotion premove.
- Execute vẫn giữ full legal validation bằng flow `makeMove(..., { skipPremove: true })` trên board mới:
  - hợp lệ thì submit như move Online thường;
  - bất hợp lệ thì clear;
  - timeout vẫn ưu tiên trước premove;
  - timer vẫn xử lý như nước thường.

### ONLINE-ACTIVE-GAME-CONTROLS-GUARD-1

- Guard nút `Bắt đầu / Áp dụng` và select `Chế độ` khi ván Online đang diễn ra.
- Nếu handler bị gọi khi game Online active, không gọi `leaveRoom`, không reset board, không abandon room.
- Hiển thị cảnh báo:
  - VI: `Ván online đang diễn ra, hãy kết thúc ván trước.`
  - EN: `An online game is in progress. Please finish it first.`
- Chọn phương án disable control thay vì ẩn để tránh ảnh hưởng layout.
- Không chặn các nút phòng cần thiết như `Thông tin bàn`, `Rời bàn`, `Chịu thua`, `Cầu hòa`.

### ONLINE-ROOM-MEMBERSHIP-CONTROLS-GUARD-1

- Mở rộng guard từ active game sang toàn bộ trạng thái đang ở trong Online room.
- Khi `currentMode === "online"` và còn `roomCode` hiện tại, trừ trạng thái `left`/`abandoned`:
  - disable select `Chế độ`;
  - disable nút `Bắt đầu / Áp dụng`;
  - guard handler để không tạo room mới, không gọi `leaveRoom`, không reset board.
- Bao phủ:
  - room waiting/chờ người chơi;
  - room có hai người/ready;
  - game started/running;
  - game finished nhưng user chưa rời bàn.
- Cảnh báo khi cố đổi mode:
  - VI: `Bạn đang ở trong phòng online. Hãy rời bàn trước khi đổi chế độ.`
  - EN: `You are in an online room. Leave the table before changing mode.`
- Cảnh báo khi cố tạo/start flow mới:
  - VI: `Bạn đang ở trong phòng online. Hãy rời bàn trước khi tạo bàn mới.`
  - EN: `You are in an online room. Leave the table before creating a new one.`
- Sau khi user bấm `Rời bàn` và room state được clear/current mode quay về local, controls enable lại theo logic cũ.
- Không sửa SQL, Timer, Premove, Time Control proposal, hoặc các flow kết thúc ván.

### ONLINE-PLAYER-BAR-MATERIAL-1

- Phase này chỉ thêm material trực quan vào thanh player/clock Online.
- Local/Bot vẫn giữ box `Chênh lệch quân` trong cột biên bản như hiện tại.
- Material Online dùng cùng logic điểm hiện có:
  - Pawn = 1.
  - Knight/Bishop = 3.
  - Rook = 5.
  - Queen = 9.
  - King không tính.
- Nếu material cân bằng thì thanh player không hiện thêm thông tin để giữ sạch.
- Nếu một bên hơn chất:
  - bên hơn hiện `+<score>`;
  - bên kém hiện `-<score>`;
  - icon đi kèm dùng loại quân tương ứng với phần chênh lệch.
- Icon trên thanh Online render bằng asset SVG iChess trong `assets/pieces/ichess`, không dùng Unicode glyph.
- Material gắn theo màu quân `white`/`black`, không theo vị trí top/bottom, nên vẫn đúng khi flip board.
- Không sửa Timer, Premove, proposal đổi thời gian, guard Online room, SQL, hoặc replay.

### MATERIAL-PANEL-ASSETS-AND-ONLINE-QA-FINAL-LOCK-1

- Box `Chênh lệch quân` ở cột biên bản vẫn giữ nguyên vị trí cho Local/Bot.
- Phase này chỉ đổi phần hiển thị quân trong box từ glyph Unicode sang asset SVG iChess nhỏ.
- Logic điểm, text `Trắng`/`Đen`/`Cân bằng`, dấu `+`/`-`, và vị trí box không đổi.
- Asset dùng cùng helper `getIChessPieceAssetPath()` với đường dẫn `assets/pieces/ichess`.
- Không chuyển Local/Bot sang material trên player bar.
- Online player bar material giữ nguyên thiết kế phase trước.
- QA final cần user kiểm tra lại:
  - Online create/join/ready/start/F5/leave/guard.
  - Timer preset/custom/timeout/rematch/F5.
  - Proposal đổi thời gian accept/decline/expire.
  - Premove setting, pseudo intent, execute, timeout ưu tiên.
  - Online player bar material bằng asset.
  - Local/Bot material panel bằng asset, không còn phụ thuộc font quân cờ.
  - Mobile 390-430px và iPhone/Safari/Zalo WebView nếu có thiết bị thật.

### THEME-CUSTOM-BACKGROUND-PICTURE-DESIGN-1

- Mục tiêu:
  - Cho người dùng chọn ảnh nền từ máy tính.
  - Ảnh chỉ lưu local trên trình duyệt/thiết bị của người dùng.
  - Không upload lên server, Supabase, hoặc chia sẻ với đối thủ Online.
  - Mỗi thiết bị tự có nền riêng.
- UI đề xuất:
  - Thêm vào nhóm theme/settings trong phase implement.
  - Tùy chọn chính: `Nền mặc định`, `Ảnh từ máy`, `Xóa ảnh nền`.
  - Có thể thêm slider `Độ mờ nền` và `Làm mờ ảnh`.
  - VI: `Ảnh nền`, `Chọn ảnh`, `Xóa ảnh nền`, `Độ mờ nền`, `Làm mờ ảnh`.
  - EN: `Background`, `Choose image`, `Remove background`, `Background dim`, `Blur image`.
- Hành vi:
  - Phase implement dùng `<input type="file" accept="image/jpeg,image/png,image/webp">`.
  - Không hỗ trợ GIF trong phase đầu.
  - Không lưu ảnh gốc quá lớn trực tiếp.
  - Nên resize/compress client-side trước khi lưu.
  - Dùng IndexedDB để lưu Blob ảnh nền, localStorage chỉ giữ flag/preference nhẹ.
- Contrast/readability:
  - Ảnh nền là layer phía sau app.
  - Theme sáng/tối vẫn quyết định màu panel/text.
  - Cần overlay dim và tùy chọn blur nhẹ để chữ, nút, board vẫn đọc được.
  - Panel chính nên giữ nền bán trong suốt vừa phải, không quá trong.
- Performance:
  - Không dùng ảnh gốc dung lượng lớn để render trực tiếp.
  - Mobile cần ảnh nhẹ.
  - Không làm chậm board render hoặc replay render.
- Privacy:
  - Ảnh không gửi lên server.
  - Opponent Online không thấy ảnh nền của mình.
- Rủi ro:
  - Ảnh quá sáng/tối làm chữ khó đọc.
  - localStorage đầy hoặc mobile Safari giới hạn storage.
  - GIF/ảnh động có thể nặng.
  - Cần nút reset/xóa ảnh nền.
- Phase sau: `THEME-CUSTOM-BACKGROUND-PICTURE-REAL-1`.

### THEME-CUSTOM-BACKGROUND-PICTURE-REAL-1

- Implement cho trang chính, không áp dụng cho Replay trong phase này.
- UI:
  - Thêm nút `BG` trong popover cài đặt.
  - Nút mở panel nhỏ `Ảnh nền` / `Background`.
  - Panel có `Chọn ảnh` / `Choose image`, `Xóa ảnh nền` / `Remove background`.
  - Có note: `Ảnh nền chỉ lưu trên thiết bị này.` / `Background is saved only on this device.`
- Hành vi:
  - Dùng `<input type="file" accept="image/jpeg,image/png,image/webp">`.
  - Chỉ nhận JPG/JPEG, PNG, WEBP; không hỗ trợ GIF.
  - File gốc tối đa 15MB.
  - Load ảnh vào `Image`, vẽ qua canvas, không upload server.
  - Nếu cạnh dài nhất lớn hơn 2560px thì resize xuống 2560px, giữ tỉ lệ.
  - Nếu ảnh nhỏ hơn hoặc bằng 2560px thì không upscale.
  - Encode lại bằng `canvas.toBlob("image/jpeg", 0.86)`.
  - Lưu Blob vào IndexedDB, không lưu base64 lớn trong localStorage.
  - IndexedDB:
    - DB: `ichess-custom-background-db`.
    - Store: `backgrounds`.
    - Key: `main`.
  - localStorage chỉ giữ flag nhẹ `ichessCustomBackgroundEnabled`.
  - Không upload lên server, Supabase, hoặc room state Online.
  - Không log dữ liệu ảnh ra console.
- Giới hạn phase đầu:
  - Chặn file lớn hơn 15MB.
  - Không cảnh báo/chặn ảnh nhỏ; nếu ảnh nhỏ bị mờ khi `cover` toàn màn hình thì đó là lựa chọn của user.
  - Chưa có slider dim/blur; dùng overlay dim cố định.
- CSS:
  - Body có class `.has-custom-background`.
  - Ảnh nền đi qua CSS variable `--custom-background-image`.
  - Hiển thị bằng `background-size: cover`, `background-position: center center`, `background-repeat: no-repeat`.
  - Overlay dim nằm phía sau nội dung app, không che board, modal, annotation.
  - Theme sáng/tối vẫn quyết định panel/text; ảnh chỉ là layer nền.
- Xóa ảnh:
  - Nút `Xóa ảnh nền` xóa record IndexedDB, tắt flag localStorage, revoke object URL, và bỏ class/style nền.
  - Reload sau khi xóa không còn ảnh nền.
- Không sửa Online Timer, Premove, Guard, Supabase schema, hoặc Replay.

### EMBED-ICHESS-WIDGET-DESIGN-1

- Mục tiêu:
  - Cho website iChess nhúng app vào bài viết/web bằng iframe qua link do tác giả quản lý.
  - Không cần copy source vào hệ thống website iChess.
  - Source gốc vẫn ở repo/tài khoản của tác giả; tác giả có thể cập nhật, sửa, hoặc tắt bản nhúng khi cần.
- Cách bật:
  - Thêm query `?embed=1` vào URL trang chính.
  - App detect query bằng `isEmbedMode()`.
  - Khi bật, body có class `.embed-mode`.
- Full mode:
  - Không có `embed=1` thì layout trang chính giữ nguyên.
- Embed mode:
  - Ẩn title lớn và cột biên bản bên trái để iframe gọn hơn.
  - Giữ board, status, control panel, player bars Online nếu có, settings popover, và credit tác giả nhỏ.
  - Không xóa DOM/logic; chỉ dùng CSS để thu gọn.
  - Không sửa Online Timer, Premove, Guard, Supabase, hoặc Replay.
- Credit:
  - Giữ `Phát triển bởi Phạm Đức Thắng · Vesper Krock`.
  - Credit nằm dưới app, không đè lên board.
- Snippet iframe mẫu:

```html
<div style="width:100%;max-width:1200px;margin:0 auto;">
  <iframe
    src="https://vesperkrock.github.io/ichess-turtle-system/?embed=1"
    width="100%"
    height="760"
    style="display:block;width:100%;border:0;border-radius:16px;overflow:hidden;"
    loading="lazy"
    allowfullscreen>
  </iframe>
</div>
```

- Note gửi iChess:
  - Bản nhúng chạy từ link do tác giả quản lý.
  - Không cần copy source vào website.
  - Nếu cần chỉnh giao diện, tích hợp chính thức, hoặc bàn giao source, liên hệ tác giả.
- Phase sau nếu cần: `EMBED-REPLAY-WIDGET-1` cho trang `/replay/`.

### EMBED-RESPONSIVE-DESKTOP-LIKE-BLOCK-1

- Mẫu iframe desktop nên dùng wrapper khoảng `max-width:1200px` để `?embed=1` render thành block ngang.
- Nếu iframe bị ép vào cột bài viết hẹp, embed mode tự chuyển về layout dọc/mobile.
- Giữ height `760` trước; chỉ tăng nếu nội dung thực tế cần thêm chiều cao.

## What Not To Touch In MVP

- `chess.js`
- Bot decision logic
- Replay parser
- Existing local history format, except marking online games if they are saved later
- Existing sound/teacher UX
- Turtle 1 capture-king internals
- Bee 3 worker logic
