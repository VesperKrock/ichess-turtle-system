import { getConfig, makeTransport, savedSeat } from "../../twin-kings/online/client.mjs";

const version = "extra-8x8.v1";
const side = { w: "white", b: "black" };
const iso = value => value == null ? null : new Date(value).toISOString();
function displayTime(control) {
  return {
    type: control.untimed ? "none" : control.delayMs ? "delay" : "increment",
    baseMinutes: control.baseMs / 60000,
    incrementSeconds: control.incrementMs / 1000,
    delaySeconds: control.delayMs / 1000
  };
}
export const seatKey = id => "ichessVariants." + id + ".online-seat.v1";

export function rememberedVariant(storage, rules) {
  return Object.keys(rules.names).find(id => savedSeat(storage, seatKey(id))) ?? null;
}

export function createExtraAdapter(value, variant, rules, Chess, translate) {
  const config = getConfig(value);
  if (!config) return null;
  const snapshots = new Set();
  const canonicals = new Set();
  const connections = new Set();
  let snapshot = null;
  let bundle = null;
  let notifiedPosition = null;
  let noticeKey = "";
  let connection = null;

  function notify({ snapshot: room, connected, busy, serverNow }) {
    const phase = !room ? null : connected ? "ready" : "offline";
    const connectionChanged = phase !== connection;
    connection = phase;
    if (!room) {
      snapshot = bundle = notifiedPosition = null;
    } else {
      const { occupied, ready, control, clockState, offer, result } = room;
      const status = room.phase === "finished" ? "finished" : room.phase === "closed" ? "abandoned" :
        occupied.w && occupied.b ? "active" : "waiting";
      const offerKind = offer?.kind;
      const clientId = room.seat;
      const winner = side[result?.winner];
      const localSide = side[clientId] ?? null;
      const timeControl = displayTime(control);
      const proposed = offer?.control && displayTime(offer.control);
      snapshot = {
        roomCode: room.roomCode, roomId: room.roomId, backend: "supabase", variant,
        status, statusLabel: winner ? translate(winner === "white" ? "whiteWins" : "blackWins") :
          result ? translate("draw") : translate("onlineWaitingStatus"),
        clientId, localSide, currentClientColor: localSide, sideToMove: side[room.sideToMove],
        whiteName: occupied.w ? room.names?.w || translate("onlineAnonymous") : translate("onlineWaitingSeat"),
        blackName: occupied.b ? room.names?.b || translate("onlineAnonymous") : translate("onlineWaitingSeat"),
        whiteClientId: occupied.w ? "w" : null, blackClientId: occupied.b ? "b" : null,
        whiteReady: ready.w, blackReady: ready.b, startCountdownAt: room.startAt ? iso(room.startAt - 3000) : null,
        gameStarted: ["playing", "finished"].includes(room.phase),
        gameNumber: room.gameNumber, historyRevision: room.revision, version: room.revision,
        moveCount: room.engine.moves.length, canonicalFen: room.engine.fen, lives: room.engine.lives,
        setup: room.engine.setup, canEditSetup: connected && !busy && room.canEditSetup,
        positionVerified: connected, syncRequired: !connected, moveSubmitPending: busy,
        serverTimeOffsetMs: serverNow() - Date.now(), timeControl, timeControlType: timeControl.type,
        ...timeControl, whiteTimeMs: clockState.balance.w, blackTimeMs: clockState.balance.b,
        clockRunningSide: control.untimed ? null : side[clockState.side], lastClockUpdateAt: iso(clockState.anchor),
        delayConsumedMs: clockState.used,
        result: winner ? winner + "-win" : result ? "draw" : "none",
        resultReason: result?.reason ?? null,
        pendingOffer: offer && {
          id: offer.id, kind: offer.kind, status: "pending", by_client_id: offer.by, by_color: side[offer.by],
          expires_at: iso(offer.expiresAt), game_number: room.gameNumber, history_revision: room.revision,
          rollback_plies: offer.plies
        },
        hasTimeControlProposal: Boolean(proposed),
        isTimeControlProposalFromMe: Boolean(proposed && offer.by === clientId),
        isTimeControlProposalFromOpponent: Boolean(proposed && offer.by !== clientId),
        proposedTimeControlType: proposed?.type, proposedBaseMinutes: proposed?.baseMinutes,
        proposedIncrementSeconds: proposed?.incrementSeconds, proposedDelaySeconds: proposed?.delaySeconds,
        timeControlProposalExpiresAt: proposed ? iso(offer.expiresAt) : null,
        timeControlProposedBy: proposed ? offer.by : null,
        offers: [], hasPendingDrawOffer: offerKind === "draw", hasPendingRematchOffer: offerKind === "rematch",
        drawOfferByClientId: offerKind === "draw" ? offer.by : null,
        drawOfferByColor: offerKind === "draw" ? side[offer.by] : null,
        rematchOfferByColor: offerKind === "rematch" ? side[offer.by] : null,
        isDrawOfferFromOpponent: offerKind === "draw" && offer.by !== clientId,
        isRematchOfferFromOpponent: offerKind === "rematch" && offer.by !== clientId,
        drawOfferStatus: offerKind === "draw" ? "pending" : "none",
        rematchOfferStatus: offerKind === "rematch" ? "pending" : "none"
      };
      if (room.departed?.w) snapshot.whiteClientId = null;
      if (room.departed?.b) snapshot.blackClientId = null;
      if (room.engine !== notifiedPosition) {
        const moves = room.engine.moves.map((move, index) => ({
          id: room.gameNumber + ":" + (index + 1), ply: index + 1,
          from_square: move.from, to_square: move.to, promotion: move.promotion,
          ...(variant === "duck-chess" ? { duck: move.duck } : {})
        }));
        bundle = {
          room: { room_code: room.roomCode, game_number: room.gameNumber, canonical_fen: room.engine.fen, variant,
            lives: room.engine.lives, setup: room.engine.setup },
          moves
        };
        notifiedPosition = room.engine;
        canonicals.forEach(fn => fn(bundle));
      }
    }
    if (connectionChanged) connections.forEach(fn => fn());
    const nextKey = JSON.stringify([snapshot?.roomId, snapshot?.version, busy, connected]);
    if (noticeKey !== nextKey) {
      noticeKey = nextKey;
      snapshots.forEach(fn => fn(snapshot));
    }
  }

  const transport = makeTransport(config, {
    variantId: variant, rulesVersion: version, storageKey: seatKey(variant), scopeRequests: true,
    fromState: state => rules.fromState(Chess, variant, state), onChange: notify
  });

  async function enter(op, code, options) {
    const result = await transport.connect(op, code, options);
    if (!result.ok) throw Object.assign(new Error(result.reason), { reason: result.reason, code: result.reason });
    notify(transport.state());
    return snapshot;
  }

  function offer(kind, decision) {
    if (snapshot?.pendingOffer?.kind !== kind) return { ok: false, reason: "stale-offer" };
    return transport.send(decision, { offerId: snapshot.pendingOffer.id });
  }

  function clearSeat() {
    transport.stop({ forget: true });
    notify(transport.state());
  }

  return {
    getSnapshot: () => snapshot,
    getMoves: () => bundle?.moves ?? [],
    getConnectionStatus: () => connection ? { phase: connection } : null,
    onSnapshot: fn => snapshots.add(fn),
    onCanonical: fn => canonicals.add(fn),
    onConnectionStatus: fn => connections.add(fn),
    refreshSnapshot: () => transport.sync(),
    retryConnection: () => transport.sync(),
    createRoom: ({ playerName, timeControl, setup }) => enter("create", null, {
      seat: "w", name: playerName, preset: "custom", custom: timeControl,
      ...(variant === "chess960" ? { setup: { mode: setup.mode, id: setup.id } } : {})
    }),
    joinRoom: (code, { playerName }) => enter("join", code, { seat: "b", name: playerName }),
    restoreRoom: () => enter("restore"),
    async leaveRoom() {
      if (!snapshot) return;
      let result = await transport.send("leave", { confirm: true }, recovered => {
        if (recovered.ok) clearSeat();
      });
      if (result.reason === "stale") result = await transport.send("leave", { confirm: true });
      if (!result.ok) throw new Error(result.reason);
      clearSeat();
    },
    async markReady() {
      const result = await transport.send("ready");
      if (result.reason === "stale" && result.snapshot?.phase === "lobby" &&
          !result.snapshot.ready[result.snapshot.seat]) return transport.send("ready");
      return result;
    },
    switchSeat: color => transport.send("seat", { seat: color === "black" ? "b" : "w" }),
    async updateSetup({ mode, id }) {
      const gameNumber = snapshot?.gameNumber;
      const args = { setup: { mode, id } };
      const result = await transport.send("setup", args);
      if (result.reason === "stale" && result.snapshot?.gameNumber === gameNumber && result.snapshot.canEditSetup) {
        return transport.send("setup", args);
      }
      return result;
    },
    sendMove: ({ move }) => transport.send("move", { from: move.from, to: move.to, promotion: move.promotion,
      ...(variant === "duck-chess" ? { duck: move.duck } : {}) }),
    flagTimeout: () => transport.sync(),
    async updateTimeControl(control) {
      const result = await transport.send("time", { control });
      if (!result.ok) throw new Error(result.reason);
      return { mode: result.snapshot.offer?.kind === "time" ? "proposal" : "direct" };
    },
    acceptTimeControlProposal: () => offer("time", "accept"),
    declineTimeControlProposal: () => offer("time", "decline"),
    clearExpiredTimeControlProposal: () => transport.sync(),
    resign: () => transport.send("resign", { confirm: true }),
    requestUndo: () => transport.send("takeback"),
    acceptUndo: () => offer("takeback", "accept"),
    declineUndo: () => offer("takeback", "decline"),
    cancelUndo: () => offer("takeback", "cancel"),
    offerDraw: () => transport.send("draw"),
    acceptDrawOffer: () => offer("draw", "accept"),
    declineDrawOffer: () => offer("draw", "decline"),
    cancelDrawOffer: () => offer("draw", "cancel"),
    offerRematch: () => transport.send("rematch", { swap: true }),
    acceptRematch: () => offer("rematch", "accept"),
    declineRematch: () => offer("rematch", "decline")
  };
}
