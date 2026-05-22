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
- `ONLINE-TIME-CONTROL-REAL-1`: add real online clocks after move sync and reconnect are stable.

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

## What Not To Touch In MVP

- `chess.js`
- Bot decision logic
- Replay parser
- Existing local history format, except marking online games if they are saved later
- Existing sound/teacher UX
- Turtle 1 capture-king internals
- Bee 3 worker logic
