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

Recommended MVP: Firebase Firestore.

Pros:

- Realtime listeners are straightforward.
- Works from static hosting.
- Security rules can enforce room status, seats, and expected ply.
- Good enough for small classroom/game-room MVP.

Cons:

- Requires Firebase project setup and security rules.
- Abuse/rate limiting must be considered.
- Public client config is normal, but rules must be correct.

Alternative: Supabase Realtime.

Pros:

- SQL tables are clear.
- Realtime subscriptions work from static hosting.
- Row-level security can model rooms/moves.

Cons:

- RLS policy design is more complex for anonymous room codes.
- Realtime move-list synchronization can need more schema decisions.

Recommendation:

- Use Firebase Firestore for the first MVP.
- Keep backend calls behind a tiny adapter so Supabase remains possible later.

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

### ONLINE-BACKEND-SETUP-1

- Choose Firebase or Supabase.
- Add config placeholder and backend adapter.
- Add security rules draft.
- Keep feature disabled unless configured.

### ONLINE-MULTIPLAYER-ROOM-1

- Implement real create/join/subscribe/send move.
- Test with two devices.
- Keep undo disabled.
- Add disconnect/reload handling.

## What Not To Touch In MVP

- `chess.js`
- Bot decision logic
- Replay parser
- Existing local history format, except marking online games if they are saved later
- Existing sound/teacher UX
- Turtle 1 capture-king internals
- Bee 3 worker logic

