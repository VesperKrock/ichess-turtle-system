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
- `index.html` loads `online-supabase.js` before `script.js`, but does not load Supabase SDK or real config by default.
- `.gitignore` excludes `supabase-config.js` so local project URL/anon key are not committed by accident.

This phase does not create or join real Supabase rooms yet. It also does not create SQL tables, write database rows, subscribe to Realtime, or sync moves.

Backend mode commands:

```js
localStorage.setItem("ichessOnlineBackend", "supabase")
localStorage.removeItem("ichessOnlineBackend")
```

After changing the key, reload the page so `getOnlineRoomAdapter()` can choose the correct adapter. If Supabase SDK or `supabase-config.js` is missing, `createSupabaseOnlineRoomAdapter()` returns `null` and the app falls back to mock.

Manual Supabase setup later:

1. Create a Supabase project on the Free Plan.
2. Copy Project URL and anon public key.
3. Copy `supabase-config.example.js` to `supabase-config.js`.
4. Replace placeholder values with the project URL and anon key.
5. Load Supabase JS from CDN or a static local script before `online-supabase.js` for backend testing.
6. Run `localStorage.setItem("ichessOnlineBackend", "supabase")` and reload.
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
- If CDN, config, or backend mode is missing, `createSupabaseOnlineRoomAdapter()` returns `null` and the app falls back to mock.

Backend mode commands:

```js
localStorage.setItem("ichessOnlineBackend", "supabase")
localStorage.removeItem("ichessOnlineBackend")
```

Create/join QA:

1. Ensure `supabase-config.js` has the local Project URL and publishable/anon key.
2. Run `localStorage.setItem("ichessOnlineBackend", "supabase")` and reload.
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
