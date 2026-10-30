(function () {
  "use strict";

  const BACKEND_PROVIDER = "supabase";
  const BACKEND_MODE_STORAGE_KEY = "ichessOnlineBackend";
  const CLIENT_ID_STORAGE_KEY = "ichessOnlineClientId";
  const RESTORE_ROOM_CODE_STORAGE_KEY = "ichessOnlineRoomCode";
  const DEFAULT_TIME_CONTROL_LABEL = "Kh\u00f4ng gi\u1edbi h\u1ea1n";
  const ANONYMOUS_NAME = "\u1ea8n danh";
  const WAITING_SEAT_NAME = "\u0110ang ch\u1edd...";
  const READY_SECONDS = 15;
  const COUNTDOWN_SECONDS = 3;
  const ROOM_STATUSES = {
    WAITING: "waiting",
    ACTIVE: "active",
    FINISHED: "finished",
    ABANDONED: "abandoned"
  };

  function getSupabaseOnlineConfig() {
    return window.IChessSupabaseConfig || window.ICHESS_SUPABASE_CONFIG || null;
  }

  function isPlaceholderValue(value) {
    return typeof value === "string" && value.indexOf("YOUR_") === 0;
  }

  function hasUsableSupabaseConfig(config) {
    return Boolean(config &&
      config.url &&
      (config.anonKey || config.publishableKey) &&
      !isPlaceholderValue(config.url) &&
      !isPlaceholderValue(config.anonKey || config.publishableKey));
  }

  function getOnlineBackendMode() {
    if (window.IChessOnlineBackendMode || window.ICHESS_ONLINE_BACKEND) {
      return window.IChessOnlineBackendMode || window.ICHESS_ONLINE_BACKEND;
    }

    try {
      const storedMode = localStorage.getItem(BACKEND_MODE_STORAGE_KEY);
      if (storedMode && storedMode !== "mock") {
        return storedMode;
      }
    } catch (error) {
      // Fall through to config auto-detection.
    }

    return hasUsableSupabaseConfig(getSupabaseOnlineConfig()) ? BACKEND_PROVIDER : "mock";
  }

  function shouldUseSupabaseOnlineBackend() {
    return getOnlineBackendMode() === BACKEND_PROVIDER && hasUsableSupabaseConfig(getSupabaseOnlineConfig());
  }

  function getSupabaseGlobal() {
    return window.supabase || window.Supabase || null;
  }

  function isSupabaseOnlineAvailable() {
    const supabaseGlobal = getSupabaseGlobal();

    return shouldUseSupabaseOnlineBackend() &&
      Boolean(supabaseGlobal && typeof supabaseGlobal.createClient === "function");
  }

  function getSupabaseOnlineStatus() {
    const config = getSupabaseOnlineConfig();
    const supabaseGlobal = getSupabaseGlobal();
    const mode = getOnlineBackendMode();

    if (!config) {
      return {
        available: false,
        mode: mode,
        reason: "missing-config"
      };
    }
    if (!hasUsableSupabaseConfig(config)) {
      return {
        available: false,
        mode: mode,
        reason: "placeholder-config"
      };
    }
    if (!supabaseGlobal || typeof supabaseGlobal.createClient !== "function") {
      return {
        available: false,
        mode: mode,
        reason: "missing-sdk"
      };
    }
    if (mode !== BACKEND_PROVIDER) {
      return {
        available: false,
        mode: mode,
        reason: "backend-mode-off"
      };
    }

    return {
      available: true,
      mode: mode,
      reason: null
    };
  }

  function getOnlineSupabaseClient() {
    if (!isSupabaseOnlineAvailable()) {
      return null;
    }

    try {
      const config = getSupabaseOnlineConfig();
      return getSupabaseGlobal().createClient(config.url, config.anonKey || config.publishableKey);
    } catch (error) {
      console.warn("Supabase online backend unavailable:", error);
      return null;
    }
  }

  function getOnlineClientId() {
    try {
      let clientId = localStorage.getItem(CLIENT_ID_STORAGE_KEY);

      if (!clientId) {
        clientId = "client-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
        localStorage.setItem(CLIENT_ID_STORAGE_KEY, clientId);
      }

      return clientId;
    } catch (error) {
      return "client-memory-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
    }
  }

  function rememberOnlineRoomCode(roomCode) {
    try {
      if (roomCode) {
        localStorage.setItem(RESTORE_ROOM_CODE_STORAGE_KEY, roomCode);
      }
    } catch (error) {
      // Restore is a convenience only.
    }
  }

  function clearRememberedOnlineRoomCode(roomCode) {
    try {
      if (!roomCode || localStorage.getItem(RESTORE_ROOM_CODE_STORAGE_KEY) === roomCode) {
        localStorage.removeItem(RESTORE_ROOM_CODE_STORAGE_KEY);
      }
    } catch (error) {
      // Restore is a convenience only.
    }
  }

  function generateRoomCode() {
    return String(Math.floor(Math.random() * 1000000)).padStart(6, "0");
  }

  function normalizeRoomCode(roomCode) {
    return String(roomCode || "").replace(/\D/g, "").slice(0, 6).padStart(6, "0");
  }

  function clampNumber(value, min, max, fallback) {
    const number = Number(value);
    if (!Number.isFinite(number)) {
      return fallback;
    }
    return Math.min(max, Math.max(min, Math.round(number)));
  }

  function normalizeTimeControl(input) {
    const raw = input || {};
    const type = raw.type === "delay" ? "delay" : raw.type === "increment" ? "increment" : "none";
    let baseMinutes = Number(raw.baseMinutes);
    let incrementSeconds = Number(raw.incrementSeconds);
    let delaySeconds = Number(raw.delaySeconds);

    if (type === "delay") {
      baseMinutes = clampNumber(baseMinutes, 0, 180, 0);
      incrementSeconds = 0;
      delaySeconds = clampNumber(delaySeconds, 1, 60, 60);
    } else if (type === "increment") {
      baseMinutes = clampNumber(baseMinutes, 10, 180, 15);
      incrementSeconds = clampNumber(incrementSeconds, 0, 30, 0);
      delaySeconds = 0;
    } else {
      baseMinutes = 0;
      incrementSeconds = 0;
      delaySeconds = 0;
    }

    return {
      type: type,
      baseMinutes: baseMinutes,
      incrementSeconds: incrementSeconds,
      delaySeconds: delaySeconds,
      label: raw.label || null,
      initialTimeMs: baseMinutes * 60 * 1000
    };
  }

  function getTimeControlLabel(control) {
    const normalized = normalizeTimeControl(control);

    if (normalized.type === "none") {
      return DEFAULT_TIME_CONTROL_LABEL;
    }
    if (normalized.type === "delay") {
      if (normalized.baseMinutes === 0 && normalized.delaySeconds === 60) {
        return "Mỗi nước 60s";
      }
      return normalized.baseMinutes + " phút + delay " + normalized.delaySeconds + "s";
    }
    return normalized.baseMinutes + "+" + normalized.incrementSeconds;
  }

  function getTimeControlFromRow(row) {
    if (!row || !row.time_control_type) {
      return {
        type: "none",
        baseMinutes: 0,
        incrementSeconds: 0,
        delaySeconds: 0
      };
    }

    return normalizeTimeControl({
      type: row.time_control_type,
      baseMinutes: row.base_minutes,
      incrementSeconds: row.increment_seconds,
      delaySeconds: row.delay_seconds,
      label: row.time_control_label || null
    });
  }

  function buildClockResetFields(timeControl) {
    const normalized = normalizeTimeControl(timeControl);
    const initialTimeMs = normalized.baseMinutes * 60 * 1000;

    return {
      white_time_ms: initialTimeMs,
      black_time_ms: initialTimeMs,
      clock_running_side: null,
      clock_started_at: null,
      last_clock_update_at: null,
      flagged_side: null
    };
  }

  function buildProposalClearFields() {
    return {
      proposed_time_control_type: null,
      proposed_base_minutes: null,
      proposed_increment_seconds: null,
      proposed_delay_seconds: null,
      time_control_proposed_by: null,
      time_control_proposed_at: null,
      time_control_proposal_expires_at: null
    };
  }

  function buildTimeControlApplyFields(timeControl) {
    const normalized = normalizeTimeControl(timeControl);
    return Object.assign({
      time_control_label: normalized.label || getTimeControlLabel(normalized),
      time_control_type: normalized.type,
      base_minutes: normalized.baseMinutes,
      increment_seconds: normalized.incrementSeconds,
      delay_seconds: normalized.delaySeconds
    }, buildClockResetFields(normalized), buildProposalClearFields());
  }

  function isRoomBeforeStart(snapshot) {
    return Boolean(snapshot &&
      (snapshot.status === ROOM_STATUSES.WAITING || snapshot.status === ROOM_STATUSES.ACTIVE) &&
      !snapshot.gameStarted &&
      !snapshot.clockRunningSide &&
      snapshot.localSide);
  }

  function hasBothSeats(snapshot) {
    return Boolean(snapshot && snapshot.whiteClientId && snapshot.blackClientId);
  }

  function getStatusLabel(row) {
    const status = row && row.status;
    const now = Date.now();

    if (row && row.game_started) {
      if (status === ROOM_STATUSES.FINISHED) {
        return "V\u00e1n \u0111\u00e3 k\u1ebft th\u00fac";
      }
      return "V\u00e1n \u0111\u00e3 b\u1eaft \u0111\u1ea7u";
    }
    if (row && row.start_countdown_at) {
      const elapsed = Math.floor((now - Date.parse(row.start_countdown_at)) / 1000);
      const remaining = Math.max(0, COUNTDOWN_SECONDS - elapsed);
      return remaining > 0 ? "B\u1eaft \u0111\u1ea7u sau " + remaining + "..." : "V\u00e1n \u0111ang b\u1eaft \u0111\u1ea7u...";
    }
    if (status === ROOM_STATUSES.ACTIVE) {
      if (row.ready_deadline_at) {
        const remainingReady = Math.max(0, Math.ceil((Date.parse(row.ready_deadline_at) - now) / 1000));
        return remainingReady > 0 ? "T\u1ef1 s\u1eb5n s\u00e0ng sau " + remainingReady + " gi\u00e2y..." : "\u0110ang ch\u1edd s\u1eb5n s\u00e0ng...";
      }
      return "\u0110ang ch\u1edd s\u1eb5n s\u00e0ng...";
    }
    if (status === ROOM_STATUSES.FINISHED) {
      return "V\u00e1n \u0111\u00e3 k\u1ebft th\u00fac";
    }
    if (status === ROOM_STATUSES.ABANDONED) {
      return "Ph\u00f2ng \u0111\u00e3 \u0111\u00f3ng";
    }

    return "\u0110ang ch\u1edd ng\u01b0\u1eddi ch\u01a1i v\u00e0o b\u00e0n...";
  }

  function getRoomSnapshotFromRow(row, clientId) {
    if (!row) {
      return null;
    }

    const status = row.status || ROOM_STATUSES.WAITING;
    const whiteName = row.white_client_id ? row.white_name || ANONYMOUS_NAME : WAITING_SEAT_NAME;
    const blackName = row.black_client_id ? row.black_name || ANONYMOUS_NAME : WAITING_SEAT_NAME;
    const localSide = row.white_client_id === clientId ? "white" : row.black_client_id === clientId ? "black" : null;
    const sideToMove = row.side_to_move || "white";
    const timeControl = getTimeControlFromRow(row);
    const timeControlLabel = timeControl.label || row.time_control_label || getTimeControlLabel(timeControl);
    const isDrawOfferFromOpponent = Boolean(row.draw_offer_status === "pending" &&
      (row.draw_offer_by_client_id && row.draw_offer_by_client_id !== clientId ||
        localSide && row.draw_offer_by_color && row.draw_offer_by_color !== localSide));
    const isRematchOfferFromOpponent = Boolean(row.rematch_offer_status === "pending" &&
      (row.rematch_offer_by_client_id && row.rematch_offer_by_client_id !== clientId ||
        localSide && row.rematch_offer_by_color && row.rematch_offer_by_color !== localSide));
    const hasTimeControlProposal = Boolean(row.proposed_time_control_type && row.time_control_proposal_expires_at);
    const isTimeControlProposalFromMe = Boolean(hasTimeControlProposal && row.time_control_proposed_by === clientId);
    const isTimeControlProposalFromOpponent = Boolean(hasTimeControlProposal && row.time_control_proposed_by && row.time_control_proposed_by !== clientId);

    return {
      roomCode: row.room_code || "",
      status: status,
      statusLabel: getStatusLabel(row),
      whiteName: whiteName,
      blackName: blackName,
      localSide: localSide,
      currentClientColor: localSide,
      isMyTurn: Boolean(status === ROOM_STATUSES.ACTIVE && row.game_started && localSide && sideToMove === localSide),
      whiteClientId: row.white_client_id || null,
      blackClientId: row.black_client_id || null,
      whiteReady: Boolean(row.white_ready),
      blackReady: Boolean(row.black_ready),
      readyDeadlineAt: row.ready_deadline_at || null,
      startCountdownAt: row.start_countdown_at || null,
      gameStartedAt: row.game_started_at || null,
      gameStarted: Boolean(row.game_started),
      timeControl: timeControl,
      timeControlType: timeControl.type,
      baseMinutes: timeControl.baseMinutes,
      incrementSeconds: timeControl.incrementSeconds,
      delaySeconds: timeControl.delaySeconds,
      whiteTimeMs: typeof row.white_time_ms === "number" ? row.white_time_ms : row.white_time_ms == null ? null : Number(row.white_time_ms),
      blackTimeMs: typeof row.black_time_ms === "number" ? row.black_time_ms : row.black_time_ms == null ? null : Number(row.black_time_ms),
      clockRunningSide: row.clock_running_side || null,
      clockStartedAt: row.clock_started_at || null,
      lastClockUpdateAt: row.last_clock_update_at || null,
      flaggedSide: row.flagged_side || null,
      historyRevision: Number(row.history_revision) || 0,
      version: Number(row.version) || 1,
      canonicalFen: row.canonical_fen || null,
      delayConsumedMs: Number(row.delay_consumed_ms) || 0,
      timeControlLabel: timeControlLabel,
      timeLabel: timeControlLabel,
      proposedTimeControlType: row.proposed_time_control_type || null,
      proposedBaseMinutes: row.proposed_base_minutes == null ? null : Number(row.proposed_base_minutes),
      proposedIncrementSeconds: row.proposed_increment_seconds == null ? null : Number(row.proposed_increment_seconds),
      proposedDelaySeconds: row.proposed_delay_seconds == null ? null : Number(row.proposed_delay_seconds),
      timeControlProposedBy: row.time_control_proposed_by || null,
      timeControlProposedAt: row.time_control_proposed_at || null,
      timeControlProposalExpiresAt: row.time_control_proposal_expires_at || null,
      hasTimeControlProposal: hasTimeControlProposal,
      isTimeControlProposalFromMe: isTimeControlProposalFromMe,
      isTimeControlProposalFromOpponent: isTimeControlProposalFromOpponent,
      inviteLink: null,
      sideToMove: sideToMove,
      moveCount: typeof row.move_count === "number" ? row.move_count : 0,
      lastMoveId: row.last_move_id || null,
      result: row.result || "none",
      resultReason: row.result_reason || null,
      gameNumber: typeof row.game_number === "number" ? row.game_number : 1,
      drawOfferByClientId: row.draw_offer_by_client_id || null,
      drawOfferByColor: row.draw_offer_by_color || null,
      drawOfferAt: row.draw_offer_at || null,
      drawOfferStatus: row.draw_offer_status || "none",
      hasPendingDrawOffer: row.draw_offer_status === "pending",
      isDrawOfferFromOpponent: isDrawOfferFromOpponent,
      rematchOfferByClientId: row.rematch_offer_by_client_id || null,
      rematchOfferByColor: row.rematch_offer_by_color || null,
      rematchOfferAt: row.rematch_offer_at || null,
      rematchOfferStatus: row.rematch_offer_status || "none",
      hasPendingRematchOffer: row.rematch_offer_status === "pending",
      isRematchOfferFromOpponent: isRematchOfferFromOpponent,
      backend: BACKEND_PROVIDER
    };
  }

  function updateSnapshotStatusLabel(snapshot) {
    if (!snapshot) {
      return null;
    }

    return Object.assign({}, snapshot, {
      statusLabel: getStatusLabel({
        status: snapshot.status,
        ready_deadline_at: snapshot.readyDeadlineAt,
        start_countdown_at: snapshot.startCountdownAt,
        game_started: snapshot.gameStarted
      })
    });
  }

  function createSupabaseOnlineRoomAdapter() {
    const client = getOnlineSupabaseClient();

    if (!client) {
      return null;
    }

    // Supabase lifecycle + authoritative RPC actions and canonical history sync.
    const clientId = getOnlineClientId();
    const listeners = [];
    const moveListeners = [];
    const canonicalListeners = [];
    let canonicalBundle = null;
    let roomEpoch = 0;
    let syncInFlight = null;
    let syncRequired = false;
    const seenMoveIds = {};
    let currentRoomCode = null;
    let currentRoomSnapshot = null;
    let roomChannel = null;
    let roomPollTimer = null;
    let moveChannel = null;
    let movePollTimer = null;
    let readyTimer = null;
    let countdownTimer = null;
    let statusTickTimer = null;
    let lastSeenMovePly = 0;
    let currentMoveGameNumber = 1;
    let pendingMoveSubmit = false;
    const connectionListeners = [];
    let connection = { phase: "unchecked", reason: null };
    let contractVerified = false;
    let contractCheck = null;
    let contractGeneration = 0;
    let contractVerifiedAt = 0;
    let recoveryRoomCode = null;
    let transientFailures = 0;
    let nextBackgroundAttemptAt = 0;

    function connectionError(reason, code) {
      const error = new Error(code || reason);
      error.reason = reason;
      return error;
    }

    function isContractError(error) {
      return Boolean(error && (error.reason === "db-contract-mismatch" || error.status === 404 ||
        ["PGRST202", "PGRST203", "PGRST204", "PGRST205", "42883", "42P01", "42703"].indexOf(error.code) >= 0));
    }

    function setConnection(phase, reason) {
      if (connection.phase === phase && connection.reason === (reason || null)) return;
      connection = { phase: phase, reason: reason || null };
      connectionListeners.slice().forEach(function (callback) { callback(Object.assign({}, connection)); });
    }

    function positionVerified() {
      return Boolean(connection.phase === "ready" && !syncRequired && canonicalBundle && currentRoomSnapshot &&
        canonicalBundle.room.room_code === currentRoomCode && canonicalBundle.room.version === currentRoomSnapshot.version);
    }

    function requireReady() {
      if (!positionVerified()) throw connectionError(connection.phase === "schema-mismatch" ? "db-contract-mismatch" : "online-sync-required");
    }

    function failConnection(error) {
      syncRequired = true;
      clearReadyStartTimers();
      if (isContractError(error)) {
        contractVerified = false;
        contractGeneration += 1;
        contractCheck = null;
        stopRoomListener();
        setConnection("schema-mismatch", "db-contract-mismatch");
      } else {
        contractVerified = false;
        transientFailures += 1;
        nextBackgroundAttemptAt = Date.now() + Math.min(30000, 3000 * Math.pow(2, transientFailures - 1));
        setConnection("offline", "online-sync-required");
      }
      emitSnapshot();
      return connectionError(connection.reason, isContractError(error) ? "online-db-contract-unavailable" : "online-connection-unavailable");
    }

    async function rpc(name, args) {
      const response = await client.rpc(name, args);
      if (response.error) throw Object.assign({}, response.error, { status: response.status || response.error.status });
      return response.data;
    }

    async function verifyContract(force) {
      if (contractVerified && !force && Date.now() - contractVerifiedAt < 30000) return;
      if (connection.phase === "schema-mismatch" && !force) throw connectionError("db-contract-mismatch");
      if (contractCheck) return contractCheck;
      const generation = ++contractGeneration;
      if (!contractVerified || force) {
        syncRequired = true;
        setConnection("checking");
      }
      const check = (async function () {
        // Null room can never match the non-null PK: both probes leave game data untouched.
        const empty = await rpc("online_snapshot", { p_room_code: null });
        if (empty !== null) throw connectionError("db-contract-mismatch", "incompatible-snapshot-probe");
        const action = await rpc("online_action", { p_room_code: null, p_client_id: null, p_action: "contract-check", p_args: {} });
        if (!action || action.ok !== false || action.reason !== "room-not-found") throw connectionError("db-contract-mismatch", "incompatible-action-probe");
        if (generation !== contractGeneration) throw connectionError("online-sync-required");
        contractVerified = true;
        contractVerifiedAt = Date.now();
        setConnection("ready");
      })();
      contractCheck = check;
      try { await check; }
      catch (error) { throw failConnection(error); }
      finally { if (contractCheck === check) contractCheck = null; }
    }

    function backgroundSync() {
      if (connection.phase === "schema-mismatch" || transientFailures >= 3 || Date.now() < nextBackgroundAttemptAt) return;
      // Error remains visible via connection state. No raw URL/token/error logging or duplicate loops.
      syncCanonical().catch(function () {});
    }

    function validateCanonical(bundle) {
      const r = bundle && bundle.room;
      const invalid = !r || r.room_code !== currentRoomCode || !Array.isArray(bundle.moves) || !Array.isArray(bundle.offers) ||
        !Number.isFinite(Date.parse(bundle.server_now)) || !Number.isSafeInteger(r.version) || r.version < 1 ||
        !Number.isSafeInteger(r.history_revision) || r.history_revision < 0 || !Number.isSafeInteger(r.move_count) || r.move_count < 0 ||
        !Number.isSafeInteger(r.game_number) || r.game_number < 1 || typeof r.game_started !== "boolean" ||
        ["waiting", "active", "finished", "abandoned"].indexOf(r.status) < 0 ||
        ["white", "black"].indexOf(r.side_to_move) < 0 || typeof r.canonical_fen !== "string" || r.canonical_fen.split(" ").length !== 6 ||
        r.canonical_fen.split(" ")[1] !== (r.side_to_move === "white" ? "w" : "b") ||
        ["none", "increment", "delay"].indexOf(r.time_control_type) < 0 || !Number.isSafeInteger(r.delay_consumed_ms) || r.delay_consumed_ms < 0 ||
        ["base_minutes", "increment_seconds", "delay_seconds"].some(function (key) { return !Number.isSafeInteger(r[key]) || r[key] < 0; }) ||
        ["white_time_ms", "black_time_ms"].some(function (key) { return r[key] !== null && (!Number.isSafeInteger(r[key]) || r[key] < 0); }) ||
        [null, "white", "black"].indexOf(r.clock_running_side) < 0 ||
        r.last_clock_update_at !== null && !Number.isFinite(Date.parse(r.last_clock_update_at));
      if (invalid) throw connectionError("db-contract-mismatch", "incompatible-canonical-snapshot");
      if (bundle.offers.some(function (offer) {
        return !offer || typeof offer.id !== "string" || offer.game_number !== r.game_number ||
          ["takeback", "draw"].indexOf(offer.kind) < 0 || ["pending", "accepted", "declined", "cancelled", "expired"].indexOf(offer.status) < 0 ||
          !Number.isFinite(Date.parse(offer.created_at)) || !Number.isFinite(Date.parse(offer.expires_at));
      })) throw connectionError("db-contract-mismatch", "incompatible-offer-snapshot");
      const rows = bundle.moves;
      const ids = new Set();
      if (rows.length !== r.move_count || rows.some(function (row, index) {
        if (!row || typeof row.id !== "string" || ids.has(row.id)) return true;
        ids.add(row.id);
        return row.ply !== index + 1 || row.game_number !== r.game_number || row.room_code !== r.room_code ||
          !/^[a-h][1-8]$/.test(row.from_square) || !/^[a-h][1-8]$/.test(row.to_square) ||
          typeof row.fen_before !== "string" || typeof row.fen_after !== "string" ||
          (index > 0 && row.fen_before !== rows[index - 1].fen_after);
      }) || (rows.length ? rows[rows.length - 1].id !== r.last_move_id || rows[rows.length - 1].fen_after !== r.canonical_fen : r.last_move_id !== null)) {
        throw connectionError("db-contract-mismatch", "inconsistent-canonical-history");
      }
    }

    function cloneCurrentSnapshot() {
      return currentRoomSnapshot ? Object.assign({}, currentRoomSnapshot, {
        syncRequired: syncRequired, moveSubmitPending: pendingMoveSubmit,
        positionVerified: positionVerified(), isMyTurn: positionVerified() && currentRoomSnapshot.isMyTurn,
        connectionPhase: connection.phase
      }) : null;
    }

    function emitSnapshot() {
      if (currentRoomSnapshot) {
        currentRoomSnapshot = updateSnapshotStatusLabel(currentRoomSnapshot);
      }
      const snapshot = cloneCurrentSnapshot();
      listeners.slice().forEach(function (callback) {
        callback(snapshot);
      });
    }

    function applyCanonical(bundle, epoch) {
      if (epoch !== roomEpoch || connection.phase === "schema-mismatch") return false;
      validateCanonical(bundle);
      if (currentRoomSnapshot && Number(bundle.room.version) < currentRoomSnapshot.version) return false;
      if (canonicalBundle && Number(bundle.room.version) === Number(canonicalBundle.room.version) &&
          Date.parse(bundle.server_now) < Date.parse(canonicalBundle.server_now)) return false;
      const rows = bundle.moves;
      syncRequired = false;
      transientFailures = 0;
      nextBackgroundAttemptAt = 0;
      setConnection("ready");
      clearMoveTracking();
      currentMoveGameNumber = bundle.room.game_number;
      rows.forEach(markMoveSeen);
      canonicalBundle = bundle;
      currentRoomSnapshot = getRoomSnapshotFromRow(bundle.room, clientId);
      currentRoomSnapshot.offers = bundle.offers || [];
      currentRoomSnapshot.clientId = clientId;
      // Presentation only. All eligibility, elapsed time and refunds are decided by DB.
      currentRoomSnapshot.serverTimeOffsetMs = Date.parse(bundle.server_now) + (Number(bundle.roundTripMs) || 0) / 2 - Date.now();
      currentRoomSnapshot.pendingOffer = currentRoomSnapshot.offers.find(function (offer) { return offer.status === "pending"; }) || null;
      canonicalListeners.slice().forEach(function (callback) { callback(bundle); });
      scheduleReadyStartTimers();
      emitSnapshot();
      return true;
    }

    async function syncCanonical() {
      if (!currentRoomCode) return null;
      if (connection.phase === "schema-mismatch") throw connectionError("db-contract-mismatch");
      if (syncInFlight) return syncInFlight;
      const epoch = roomEpoch;
      const roomCode = currentRoomCode;
      const sentAt = Date.now();
      const promise = (async function () {
        await verifyContract(false);
        const bundle = await rpc("online_snapshot", { p_room_code: roomCode });
        if (epoch !== roomEpoch) return null;
        if (!bundle) throw connectionError("online-sync-required", "room-not-found");
        bundle.roundTripMs = Date.now() - sentAt;
        applyCanonical(bundle, epoch);
        return cloneCurrentSnapshot();
      })();
      syncInFlight = promise;
      try { return await promise; }
      catch (error) {
        if (epoch === roomEpoch) throw failConnection(error);
        throw connectionError("online-sync-required");
      } finally { if (syncInFlight === promise) syncInFlight = null; }
    }

    async function runAction(action, args) {
      if (!currentRoomCode || !currentRoomSnapshot) return { ok: false, reason: "not-seated" };
      if (!positionVerified()) return { ok: false, reason: connection.phase === "schema-mismatch" ? "db-contract-mismatch" : "online-sync-required" };
      const epoch = roomEpoch;
      const baseline = currentRoomSnapshot;
      try {
        const result = await rpc("online_action", {
          p_room_code: currentRoomCode, p_client_id: clientId, p_action: action,
          p_args: Object.assign({ game: baseline.gameNumber, revision: baseline.historyRevision, ply: baseline.moveCount }, args || {})
        });
        if (!result || typeof result.ok !== "boolean") throw connectionError("db-contract-mismatch", "incompatible-action-response");
        if (result.ok && (!result.snapshot || !result.snapshot.room)) throw connectionError("db-contract-mismatch", "missing-action-snapshot");
        if (result.ok && action === "move") {
          const header = result.snapshot.room;
          const rows = result.snapshot.moves;
          const last = Array.isArray(rows) && rows[rows.length - 1];
          if (header.game_number !== baseline.gameNumber || header.move_count !== baseline.moveCount + 1 ||
              header.history_revision !== baseline.historyRevision + 1 || !last || last.from_square !== args.from ||
              last.to_square !== args.to || (last.promotion || null) !== (args.promotion || null)) {
            throw connectionError("db-contract-mismatch", "unconfirmed-move-response");
          }
        }
        if (epoch !== roomEpoch || connection.phase === "schema-mismatch") return { ok: false, reason: "online-sync-required" };
        if (result.snapshot) applyCanonical(result.snapshot, epoch);
        else await syncCanonical();
        return Object.assign({ backend: BACKEND_PROVIDER }, result);
      } catch (error) {
        if (epoch === roomEpoch) failConnection(error);
        if (connection.phase !== "schema-mismatch") {
          try { await syncCanonical(); } catch (_) { /* bounded background retry/manual Retry */ }
        }
        if (canonicalBundle && epoch === roomEpoch) canonicalListeners.slice().forEach(function (callback) { callback(canonicalBundle); });
        return { ok: false, reason: connection.phase === "schema-mismatch" ? "db-contract-mismatch" : "network-error" };
      }
    }

    async function retryConnection() {
      transientFailures = 0;
      nextBackgroundAttemptAt = 0;
      await verifyContract(true);
      if (currentRoomCode) {
        await syncCanonical();
        const code = currentRoomCode;
        listenToRoom(code, true);
        scheduleReadyStartTimers();
      } else if (recoveryRoomCode) {
        return restoreRoom(recoveryRoomCode);
      }
      return cloneCurrentSnapshot();
    }

    function offerAction(kind, verb, id) {
      const pending = currentRoomSnapshot && currentRoomSnapshot.pendingOffer;
      const requestId = id || pending && pending.kind === kind && pending.id;
      return runAction(kind + "-" + verb, { id: requestId || window.crypto.randomUUID() });
    }

    function clearMoveTracking() {
      Object.keys(seenMoveIds).forEach(function (key) {
        delete seenMoveIds[key];
      });
      lastSeenMovePly = 0;
    }

    function resetMoveTrackingForGame(gameNumber) {
      const nextGameNumber = Number(gameNumber) || 1;
      if (currentMoveGameNumber === nextGameNumber) {
        return;
      }

      clearMoveTracking();
      currentMoveGameNumber = nextGameNumber;
    }

    function setCurrentRoomFromRow(row) {
      if (currentRoomSnapshot && row && row.room_code === currentRoomSnapshot.roomCode &&
          Number(row.version) < currentRoomSnapshot.version) return currentRoomSnapshot;
      currentRoomSnapshot = getRoomSnapshotFromRow(row, clientId);
      if (currentRoomSnapshot) {
        if (currentRoomSnapshot.localSide && currentRoomSnapshot.status !== ROOM_STATUSES.ABANDONED) {
          rememberOnlineRoomCode(currentRoomSnapshot.roomCode);
        } else if (currentRoomSnapshot.status === ROOM_STATUSES.ABANDONED) {
          clearRememberedOnlineRoomCode(currentRoomSnapshot.roomCode);
        }
        resetMoveTrackingForGame(currentRoomSnapshot.gameNumber);
      }
      scheduleReadyStartTimers();
      emitSnapshot();
      return cloneCurrentSnapshot();
    }

    function stopRoomListener() {
      if (roomChannel && typeof client.removeChannel === "function") {
        client.removeChannel(roomChannel);
      }
      roomChannel = null;
      stopRoomPolling();
      stopMoveListener();
      clearReadyStartTimers();
    }

    function clearReadyStartTimers() {
      if (readyTimer) {
        clearTimeout(readyTimer);
        readyTimer = null;
      }
      if (countdownTimer) {
        clearTimeout(countdownTimer);
        countdownTimer = null;
      }
      if (statusTickTimer) {
        clearInterval(statusTickTimer);
        statusTickTimer = null;
      }
    }

    function getLocalReadyField(snapshot) {
      if (!snapshot || !snapshot.localSide) {
        return null;
      }
      return snapshot.localSide === "white" ? "white_ready" : "black_ready";
    }

    function isLocalReady(snapshot) {
      if (!snapshot || !snapshot.localSide) {
        return false;
      }
      return snapshot.localSide === "white" ? snapshot.whiteReady : snapshot.blackReady;
    }

    function scheduleStatusTicks() {
      if (statusTickTimer || !currentRoomSnapshot || currentRoomSnapshot.gameStarted) {
        return;
      }
      if (!currentRoomSnapshot.readyDeadlineAt && !currentRoomSnapshot.startCountdownAt) {
        return;
      }

      statusTickTimer = setInterval(function () {
        if (!currentRoomSnapshot || currentRoomSnapshot.gameStarted) {
          clearReadyStartTimers();
          return;
        }
        emitSnapshot();
      }, 1000);
    }

    function scheduleReadyStartTimers() {
      if (readyTimer) {
        clearTimeout(readyTimer);
        readyTimer = null;
      }
      if (countdownTimer) {
        clearTimeout(countdownTimer);
        countdownTimer = null;
      }

      const snapshot = currentRoomSnapshot;
      if (!positionVerified() || !snapshot || snapshot.status !== ROOM_STATUSES.ACTIVE || snapshot.gameStarted) {
        clearReadyStartTimers();
        return;
      }

      scheduleStatusTicks();

      if (!isLocalReady(snapshot) && snapshot.readyDeadlineAt) {
        const readyDelay = Math.max(0, Date.parse(snapshot.readyDeadlineAt) - Date.now() - (Number(snapshot.serverTimeOffsetMs) || 0));
        readyTimer = setTimeout(function () {
          markReady().catch(function (error) {
            console.warn("Supabase auto-ready failed:", error);
          });
        }, readyDelay);
      }

      if (snapshot.whiteReady && snapshot.blackReady && !snapshot.startCountdownAt) {
        maybeStartGame().catch(function (error) {
          console.warn("Supabase start countdown failed:", error);
        });
      }

      if (snapshot.startCountdownAt) {
        const countdownDelay = Math.max(0, Date.parse(snapshot.startCountdownAt) + COUNTDOWN_SECONDS * 1000 - Date.now() - (Number(snapshot.serverTimeOffsetMs) || 0));
        countdownTimer = setTimeout(function () {
          finishStartCountdown().catch(function (error) {
            console.warn("Supabase game start failed:", error);
          });
        }, countdownDelay);
      }
    }

    function stopRoomPolling() {
      if (roomPollTimer) {
        clearInterval(roomPollTimer);
        roomPollTimer = null;
      }
    }

    async function refreshCurrentRoomSnapshot() {
      return syncCanonical();
    }

    function startRoomPolling() {
      if (roomPollTimer || !currentRoomCode || connection.phase === "schema-mismatch") {
        return;
      }

      roomPollTimer = setInterval(function () {
        backgroundSync();
      }, 3000);
    }

    function listenToRoom(roomCode, preserveCanonical) {
      stopRoomListener();
      currentRoomCode = roomCode;
      roomEpoch += 1;
      syncInFlight = null;
      if (!preserveCanonical) { canonicalBundle = null; syncRequired = true; }
      clearMoveTracking();
      currentMoveGameNumber = 1;

      if (typeof client.channel !== "function") {
        startRoomPolling();
        return;
      }

      roomChannel = client
        .channel("ichess-online-room-" + roomCode)
        .on("postgres_changes", {
          event: "*",
          schema: "public",
          table: "online_rooms",
          filter: "room_code=eq." + roomCode
        }, function (payload) {
          if (payload.eventType === "DELETE") {
            currentRoomSnapshot = null;
            emitSnapshot();
            return;
          }

          backgroundSync();
        })
        .subscribe(function (status) {
          if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
            console.warn("Supabase room listener status:", status);
            startRoomPolling();
          }
          if (status === "SUBSCRIBED") {
            startRoomPolling();
          }
        });

      startRoomPolling();
      listenToMoves(roomCode);
    }

    function markMoveSeen(row) {
      seenMoveIds[row.id] = true;
      lastSeenMovePly = Math.max(lastSeenMovePly, Number(row.ply) || 0);
    }

    function stopMoveListener() {
      if (moveChannel && typeof client.removeChannel === "function") {
        client.removeChannel(moveChannel);
      }
      moveChannel = null;
      stopMovePolling();
    }

    function stopMovePolling() {
      if (movePollTimer) {
        clearInterval(movePollTimer);
        movePollTimer = null;
      }
    }

    function startMovePolling() {
      if (movePollTimer || !currentRoomCode || connection.phase === "schema-mismatch") {
        return;
      }

      movePollTimer = setInterval(function () {
        backgroundSync();
      }, 2500);
    }

    function listenToMoves(roomCode) {
      stopMoveListener();

      if (typeof client.channel !== "function") {
        startMovePolling();
        return;
      }

      moveChannel = client
        .channel("ichess-online-moves-" + roomCode)
        .on("postgres_changes", {
          event: "*",
          schema: "public",
          table: "online_moves",
          filter: "room_code=eq." + roomCode
        }, function (payload) {
          backgroundSync();
        })
        .subscribe(function (status) {
          if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
            console.warn("Supabase move listener status:", status);
            startMovePolling();
          }
          if (status === "SUBSCRIBED") {
            stopMovePolling();
          }
        });
    }

    function getPlayerName(options) {
      const settings = options || {};
      return settings.playerName || settings.localName || settings.displayName || ANONYMOUS_NAME;
    }

    async function fetchRoom(roomCode) {
      const response = await client
        .from("online_rooms")
        .select("*")
        .eq("room_code", roomCode)
        .maybeSingle();

      if (response.error) {
        throw failConnection(response.error);
      }

      return response.data || null;
    }

    async function createRoom(options) {
      recoveryRoomCode = null;
      await verifyContract(false);
      const whiteName = getPlayerName(options);
      const timeControl = normalizeTimeControl(options && options.timeControl);
      const timeControlLabel = timeControl.label || getTimeControlLabel(timeControl);
      let roomCode = "";
      let existingRoom = null;

      for (let attempt = 0; attempt < 12; attempt += 1) {
        roomCode = generateRoomCode();
        existingRoom = await fetchRoom(roomCode);

        if (!existingRoom) {
          break;
        }

        roomCode = "";
      }

      if (!roomCode) {
        throw new Error("Could not allocate an online room code.");
      }

      const roomRow = {
        room_code: roomCode,
        status: ROOM_STATUSES.WAITING,
        created_by_client_id: clientId,
        white_client_id: clientId,
        black_client_id: null,
        white_name: whiteName,
        black_name: WAITING_SEAT_NAME,
        side_to_move: "white",
        move_count: 0,
        last_move_id: null,
        result: "none",
        result_reason: null,
        time_control_label: timeControlLabel,
        time_control_type: timeControl.type,
        base_minutes: timeControl.baseMinutes,
        increment_seconds: timeControl.incrementSeconds,
        delay_seconds: timeControl.delaySeconds,
        white_time_ms: timeControl.initialTimeMs,
        black_time_ms: timeControl.initialTimeMs,
        clock_running_side: null,
        clock_started_at: null,
        last_clock_update_at: null,
        flagged_side: null,
        proposed_time_control_type: null,
        proposed_base_minutes: null,
        proposed_increment_seconds: null,
        proposed_delay_seconds: null,
        time_control_proposed_by: null,
        time_control_proposed_at: null,
        time_control_proposal_expires_at: null,
        white_ready: false,
        black_ready: false,
        ready_deadline_at: null,
        start_countdown_at: null,
        game_started_at: null,
        game_started: false,
        draw_offer_by_client_id: null,
        draw_offer_by_color: null,
        draw_offer_at: null,
        draw_offer_status: "none",
        rematch_offer_by_client_id: null,
        rematch_offer_by_color: null,
        rematch_offer_at: null,
        rematch_offer_status: "none",
        game_number: 1,
        version: 1
      };

      const response = await client
        .from("online_rooms")
        .insert(roomRow)
        .select("*")
        .single();

      if (response.error) {
        throw response.error;
      }

      listenToRoom(roomCode);
      setCurrentRoomFromRow(response.data || roomRow);
      return syncCanonical();
    }

    async function restoreRoom(roomCode) {
      const normalizedRoomCode = normalizeRoomCode(roomCode);
      recoveryRoomCode = normalizedRoomCode;
      await verifyContract(false);
      const room = await fetchRoom(normalizedRoomCode);

      if (!room) {
        clearRememberedOnlineRoomCode(normalizedRoomCode);
        const error = new Error("Online room not found.");
        error.reason = "not-found";
        throw error;
      }
      if (room.status === ROOM_STATUSES.ABANDONED) {
        clearRememberedOnlineRoomCode(normalizedRoomCode);
        const error = new Error("Online room is closed.");
        error.reason = "abandoned";
        throw error;
      }
      if (room.white_client_id !== clientId && room.black_client_id !== clientId) {
        const error = new Error("Current client is not seated in this online room.");
        error.reason = room.white_client_id && room.black_client_id ? "full" : "not-seated";
        throw error;
      }

      listenToRoom(normalizedRoomCode);
      setCurrentRoomFromRow(room);
      return syncCanonical();
    }

    async function joinRoom(roomCode, options) {
      const normalizedRoomCode = normalizeRoomCode(roomCode);
      recoveryRoomCode = normalizedRoomCode;
      await verifyContract(false);
      const playerName = getPlayerName(options);
      const room = await fetchRoom(normalizedRoomCode);

      if (!room) {
        const error = new Error("Online room not found.");
        error.reason = "not-found";
        throw error;
      }

      const alreadyWhite = room.white_client_id === clientId;
      const alreadyBlack = room.black_client_id === clientId;
      const hasWhite = Boolean(room.white_client_id);
      const hasBlack = Boolean(room.black_client_id);

      function rejectJoin(reason, message) {
        console.warn("Online room join rejected:", {
          roomCode: normalizedRoomCode,
          status: room.status || ROOM_STATUSES.WAITING,
          hasWhite: hasWhite,
          hasBlack: hasBlack,
          isCurrentClientWhite: alreadyWhite,
          isCurrentClientBlack: alreadyBlack,
          reason: reason
        });
        const error = new Error(message || "Online room is full or unavailable.");
        error.reason = reason;
        throw error;
      }

      if (alreadyWhite || alreadyBlack) {
        listenToRoom(normalizedRoomCode);
        setCurrentRoomFromRow(room);
        return syncCanonical();
      }

      if (room.status === ROOM_STATUSES.ABANDONED) {
        rejectJoin("abandoned", "Online room is closed.");
      }

      const targetSeat = !room.white_client_id ? "white" : !room.black_client_id ? "black" : null;

      if (!hasWhite && !hasBlack) {
        rejectJoin("closed", "Online room is closed.");
      }
      if (!targetSeat) {
        rejectJoin("full", "Online room is full.");
      }

      if (room.status === ROOM_STATUSES.FINISHED && targetSeat) {
        const response = await client.rpc("online_action", { p_room_code: normalizedRoomCode, p_client_id: clientId,
          p_action: "join-finished", p_args: { name: playerName } });
        if (response.error || !response.data || !response.data.ok) rejectJoin("unavailable", "Online room unavailable.");
        listenToRoom(normalizedRoomCode);
        return syncCanonical();
      }

      const isJoinableStatus = room.status === ROOM_STATUSES.WAITING ||
        room.status === ROOM_STATUSES.ACTIVE && !room.game_started;

      if (isJoinableStatus && targetSeat) {
        const updates = {
          status: ROOM_STATUSES.ACTIVE,
          ready_deadline_at: new Date(Date.now() + READY_SECONDS * 1000).toISOString(),
          game_started: false,
          game_started_at: null,
          start_countdown_at: null,
          white_ready: false,
          black_ready: false,
          draw_offer_by_client_id: null,
          draw_offer_by_color: null,
          draw_offer_at: null,
          draw_offer_status: "none",
          rematch_offer_by_client_id: null,
          rematch_offer_by_color: null,
          rematch_offer_at: null,
          rematch_offer_status: "none"
        };

        if (targetSeat === "white") {
          updates.white_client_id = clientId;
          updates.white_name = playerName;
        } else {
          updates.black_client_id = clientId;
          updates.black_name = playerName;
        }

        const response = await client
          .from("online_rooms")
          .update(updates)
          .eq("room_code", normalizedRoomCode)
          .in("status", [ROOM_STATUSES.WAITING, ROOM_STATUSES.ACTIVE])
          .eq("game_started", false)
          .is(targetSeat === "white" ? "white_client_id" : "black_client_id", null)
          .select("*")
          .maybeSingle();

        if (response.error) {
          throw response.error;
        }
        if (!response.data) {
          rejectJoin("full", "Online room is full or unavailable.");
        }

      listenToRoom(normalizedRoomCode);
      setCurrentRoomFromRow(response.data);
        return syncCanonical();
      }

      rejectJoin(room.status === ROOM_STATUSES.FINISHED ? "finished" : "unavailable", "Online room is full or unavailable.");
    }

    async function switchSeat(targetColor) {
      requireReady();
      const snapshot = currentRoomSnapshot;

      if (!snapshot || !currentRoomCode || snapshot.status !== ROOM_STATUSES.WAITING ||
          snapshot.gameStarted || !snapshot.localSide || snapshot.status === ROOM_STATUSES.FINISHED) {
        return { ok: false, backend: BACKEND_PROVIDER, skipped: true };
      }

      const currentColor = snapshot.localSide;
      const nextColor = targetColor === "white" || targetColor === "black" ? targetColor :
        currentColor === "white" ? "black" : "white";
      if (currentColor === nextColor) {
        return { ok: true, backend: BACKEND_PROVIDER, skipped: true };
      }
      if (nextColor === "white" && snapshot.whiteClientId || nextColor === "black" && snapshot.blackClientId) {
        return { ok: false, backend: BACKEND_PROVIDER, skipped: true, reason: "seat-taken" };
      }

      const currentName = currentColor === "white" ? snapshot.whiteName : snapshot.blackName;
      const updates = {
        white_ready: false,
        black_ready: false,
        ready_deadline_at: null,
        start_countdown_at: null,
        game_started_at: null,
        game_started: false,
        draw_offer_by_client_id: null,
        draw_offer_by_color: null,
        draw_offer_at: null,
        draw_offer_status: "none",
        rematch_offer_by_client_id: null,
        rematch_offer_by_color: null,
        rematch_offer_at: null,
        rematch_offer_status: "none"
      };

      if (currentColor === "white") {
        updates.white_client_id = null;
        updates.white_name = WAITING_SEAT_NAME;
        updates.black_client_id = clientId;
        updates.black_name = currentName || ANONYMOUS_NAME;
      } else {
        updates.black_client_id = null;
        updates.black_name = WAITING_SEAT_NAME;
        updates.white_client_id = clientId;
        updates.white_name = currentName || ANONYMOUS_NAME;
      }

      const response = await client
        .from("online_rooms")
        .update(updates)
        .eq("room_code", currentRoomCode)
        .eq("status", ROOM_STATUSES.WAITING)
        .eq(currentColor === "white" ? "white_client_id" : "black_client_id", clientId)
        .is(nextColor === "white" ? "white_client_id" : "black_client_id", null)
        .select("*")
        .maybeSingle();

      if (response.error) {
        console.warn("Supabase seat switch failed:", response.error);
        return { ok: false, backend: BACKEND_PROVIDER, error: response.error };
      }
      if (!response.data) {
        return { ok: false, backend: BACKEND_PROVIDER, skipped: true };
      }

      return {
        ok: true,
        backend: BACKEND_PROVIDER,
        snapshot: setCurrentRoomFromRow(response.data)
      };
    }

    async function markReady() {
      requireReady();
      const snapshot = currentRoomSnapshot;
      const readyField = getLocalReadyField(snapshot);

      if (!snapshot || !currentRoomCode || !readyField || snapshot.gameStarted || isLocalReady(snapshot)) {
        return snapshot ? Object.assign({}, snapshot) : null;
      }

      const updates = {};
      updates[readyField] = true;

      const response = await client
        .from("online_rooms")
        .update(updates)
        .eq("room_code", currentRoomCode)
        .select("*")
        .maybeSingle();

      if (response.error) {
        throw response.error;
      }

      setCurrentRoomFromRow(response.data);
      return syncCanonical();
    }

    async function maybeStartGame() {
      requireReady();
      const snapshot = currentRoomSnapshot;

      if (!snapshot || !currentRoomCode || snapshot.gameStarted || snapshot.startCountdownAt ||
          !snapshot.whiteReady || !snapshot.blackReady) {
        return snapshot ? Object.assign({}, snapshot) : null;
      }

      const response = await client
        .from("online_rooms")
        .update({
          start_countdown_at: new Date().toISOString()
        })
        .eq("room_code", currentRoomCode)
        .eq("game_started", false)
        .is("start_countdown_at", null)
        .select("*")
        .maybeSingle();

      if (response.error) {
        throw response.error;
      }

      return response.data ? setCurrentRoomFromRow(response.data) : snapshot;
    }

    async function finishStartCountdown() {
      return runAction("start");
    }

    async function leaveRoom() {
      const roomCode = currentRoomCode;
      if (!roomCode || !currentRoomSnapshot || !currentRoomSnapshot.localSide) {
        stopRoomListener();
        roomEpoch += 1;
        currentRoomCode = null;
        currentRoomSnapshot = null;
        canonicalBundle = null;
        syncInFlight = null;
        if (roomCode) clearRememberedOnlineRoomCode(roomCode);
        emitSnapshot();
        return null;
      }
      const result = await runAction("leave");
      if (!result.ok) throw new Error(result.reason || "leave-failed");
      stopRoomListener();
      roomEpoch += 1;
      currentRoomCode = null;
      currentRoomSnapshot = null;
      canonicalBundle = null;
      syncInFlight = null;
      clearRememberedOnlineRoomCode(roomCode);
      emitSnapshot();
      return null;
    }

    async function finishGame() {
      // Move commit also checks terminal state atomically; this is a verified retry.
      if (pendingMoveSubmit) return { ok: false, reason: "pending-submit" };
      return runAction("finish");
    }

    async function flagTimeout() { return runAction("flag"); }

    async function offerRematch() {
      if (currentRoomSnapshot && currentRoomSnapshot.isRematchOfferFromOpponent) return acceptRematch();
      return runAction("rematch-offer");
    }

    async function acceptRematch() {
      const result = await runAction("rematch-accept", { offerAt: currentRoomSnapshot && currentRoomSnapshot.rematchOfferAt });
      return Object.assign({}, result, { snapshot: currentRoomSnapshot });
    }

    async function declineRematch() {
      return runAction("rematch-decline", { offerAt: currentRoomSnapshot && currentRoomSnapshot.rematchOfferAt });
    }

    async function updateTimeControl(timeControl) {
      requireReady();
      if (!currentRoomCode || !currentRoomSnapshot || !isRoomBeforeStart(currentRoomSnapshot)) {
        return { ok: false, backend: BACKEND_PROVIDER, skipped: true, reason: "not-changeable" };
      }

      const normalized = normalizeTimeControl(timeControl);
      const label = timeControl && timeControl.label ? timeControl.label : getTimeControlLabel(normalized);
      normalized.label = label;

      if (!hasBothSeats(currentRoomSnapshot)) {
        const response = await client
          .from("online_rooms")
          .update(buildTimeControlApplyFields(normalized))
          .eq("room_code", currentRoomCode)
          .in("status", [ROOM_STATUSES.WAITING, ROOM_STATUSES.ACTIVE])
          .eq("game_started", false)
          .is("clock_running_side", null)
          .is(currentRoomSnapshot.whiteClientId ? "black_client_id" : "white_client_id", null)
          .select("*")
          .maybeSingle();

        if (response.error) {
          throw response.error;
        }
        if (response.data) {
          setCurrentRoomFromRow(response.data);
          return { ok: true, backend: BACKEND_PROVIDER, mode: "direct" };
        }
        refreshCurrentRoomSnapshot().catch(function (error) {
          console.warn("Supabase room snapshot refresh failed:", error);
        });
        return { ok: false, backend: BACKEND_PROVIDER, skipped: true, reason: "race" };
      }

      const nowMs = Date.now();
      const response = await client
        .from("online_rooms")
        .update({
          proposed_time_control_type: normalized.type,
          proposed_base_minutes: normalized.baseMinutes,
          proposed_increment_seconds: normalized.incrementSeconds,
          proposed_delay_seconds: normalized.delaySeconds,
          time_control_proposed_by: clientId,
          time_control_proposed_at: new Date(nowMs).toISOString(),
          time_control_proposal_expires_at: new Date(nowMs + 15000).toISOString()
        })
        .eq("room_code", currentRoomCode)
        .in("status", [ROOM_STATUSES.WAITING, ROOM_STATUSES.ACTIVE])
        .eq("game_started", false)
        .is("clock_running_side", null)
        .select("*")
        .maybeSingle();

      if (response.error) {
        throw response.error;
      }
      if (response.data) {
        setCurrentRoomFromRow(response.data);
        return { ok: true, backend: BACKEND_PROVIDER, mode: "proposal" };
      }
      refreshCurrentRoomSnapshot().catch(function (error) {
        console.warn("Supabase room snapshot refresh failed:", error);
      });
      return { ok: false, backend: BACKEND_PROVIDER, skipped: true, reason: "race" };
    }

    async function acceptTimeControlProposal() {
      requireReady();
      if (!currentRoomCode || !currentRoomSnapshot || !isRoomBeforeStart(currentRoomSnapshot) ||
          !currentRoomSnapshot.isTimeControlProposalFromOpponent) {
        return { ok: false, backend: BACKEND_PROVIDER, skipped: true };
      }

      const expiresMs = Date.parse(currentRoomSnapshot.timeControlProposalExpiresAt || "");
      if (!Number.isFinite(expiresMs) || expiresMs <= Date.now()) {
        return clearExpiredTimeControlProposal();
      }

      const proposed = normalizeTimeControl({
        type: currentRoomSnapshot.proposedTimeControlType,
        baseMinutes: currentRoomSnapshot.proposedBaseMinutes,
        incrementSeconds: currentRoomSnapshot.proposedIncrementSeconds,
        delaySeconds: currentRoomSnapshot.proposedDelaySeconds
      });
      const response = await client
        .from("online_rooms")
        .update(buildTimeControlApplyFields(proposed))
        .eq("room_code", currentRoomCode)
        .in("status", [ROOM_STATUSES.WAITING, ROOM_STATUSES.ACTIVE])
        .eq("game_started", false)
        .is("clock_running_side", null)
        .eq("time_control_proposed_by", currentRoomSnapshot.timeControlProposedBy)
        .eq("time_control_proposal_expires_at", currentRoomSnapshot.timeControlProposalExpiresAt)
        .select("*")
        .maybeSingle();

      if (response.error) {
        throw response.error;
      }
      if (response.data) {
        setCurrentRoomFromRow(response.data);
        return { ok: true, backend: BACKEND_PROVIDER };
      }
      refreshCurrentRoomSnapshot().catch(function (error) {
        console.warn("Supabase room snapshot refresh failed:", error);
      });
      return { ok: false, backend: BACKEND_PROVIDER, skipped: true, reason: "race" };
    }

    async function declineTimeControlProposal() {
      requireReady();
      if (!currentRoomCode || !currentRoomSnapshot || !currentRoomSnapshot.isTimeControlProposalFromOpponent) {
        return { ok: false, backend: BACKEND_PROVIDER, skipped: true };
      }

      const response = await client
        .from("online_rooms")
        .update(buildProposalClearFields())
        .eq("room_code", currentRoomCode)
        .in("status", [ROOM_STATUSES.WAITING, ROOM_STATUSES.ACTIVE])
        .eq("game_started", false)
        .eq("time_control_proposed_by", currentRoomSnapshot.timeControlProposedBy)
        .eq("time_control_proposal_expires_at", currentRoomSnapshot.timeControlProposalExpiresAt)
        .select("*")
        .maybeSingle();

      if (response.error) {
        throw response.error;
      }
      if (response.data) {
        setCurrentRoomFromRow(response.data);
      }
      return { ok: true, backend: BACKEND_PROVIDER };
    }

    async function clearExpiredTimeControlProposal() {
      requireReady();
      if (!currentRoomCode || !currentRoomSnapshot || !currentRoomSnapshot.hasTimeControlProposal) {
        return { ok: false, backend: BACKEND_PROVIDER, skipped: true };
      }

      const expiresMs = Date.parse(currentRoomSnapshot.timeControlProposalExpiresAt || "");
      if (Number.isFinite(expiresMs) && expiresMs > Date.now()) {
        return { ok: false, backend: BACKEND_PROVIDER, skipped: true, reason: "not-expired" };
      }

      const response = await client
        .from("online_rooms")
        .update(buildProposalClearFields())
        .eq("room_code", currentRoomCode)
        .in("status", [ROOM_STATUSES.WAITING, ROOM_STATUSES.ACTIVE])
        .eq("game_started", false)
        .eq("time_control_proposal_expires_at", currentRoomSnapshot.timeControlProposalExpiresAt)
        .select("*")
        .maybeSingle();

      if (response.error) {
        throw response.error;
      }
      if (response.data) {
        setCurrentRoomFromRow(response.data);
      }
      return { ok: true, backend: BACKEND_PROVIDER };
    }

    return {
      getConnectionStatus: function () { return Object.assign({ backend: BACKEND_PROVIDER }, connection); },
      retryConnection: retryConnection,
      onConnectionStatus: function (callback) {
        connectionListeners.push(callback);
        callback(Object.assign({}, connection));
        return function () { const i = connectionListeners.indexOf(callback); if (i >= 0) connectionListeners.splice(i, 1); };
      },
      createRoom: createRoom,
      joinRoom: joinRoom,
      leaveRoom: leaveRoom,
      getSnapshot: function () {
        currentRoomSnapshot = updateSnapshotStatusLabel(currentRoomSnapshot);
        return cloneCurrentSnapshot();
      },
      refreshSnapshot: function () {
        return refreshCurrentRoomSnapshot();
      },
      restoreRoom: function (roomCode) {
        return restoreRoom(roomCode);
      },
      getMoves: function () {
        return syncCanonical().then(function () { return canonicalBundle ? canonicalBundle.moves.slice() : []; });
      },
      markReady: function () {
        return markReady();
      },
      switchSeat: function (targetColor) {
        return switchSeat(targetColor);
      },
      onMove: function (callback) {
        if (typeof callback !== "function") {
          return function () {};
        }

        moveListeners.push(callback);
        return function () {
          const index = moveListeners.indexOf(callback);
          if (index >= 0) {
            moveListeners.splice(index, 1);
          }
        };
      },
      onSnapshot: function (callback) {
        if (typeof callback !== "function") {
          return function () {};
        }

        listeners.push(callback);
        currentRoomSnapshot = updateSnapshotStatusLabel(currentRoomSnapshot);
        callback(cloneCurrentSnapshot());
        return function () {
          const index = listeners.indexOf(callback);
          if (index >= 0) {
            listeners.splice(index, 1);
          }
        };
      },
      onCanonical: function (callback) {
        canonicalListeners.push(callback);
        if (canonicalBundle) callback(canonicalBundle);
        return function () { const i = canonicalListeners.indexOf(callback); if (i >= 0) canonicalListeners.splice(i, 1); };
      },
      sendMove: async function (payload) {
        if (pendingMoveSubmit || !payload || !payload.move) return { ok: false, reason: "pending-submit" };
        pendingMoveSubmit = true;
        try { return await runAction("move", { from: payload.move.from, to: payload.move.to, promotion: payload.move.promotion || null }); }
        finally { pendingMoveSubmit = false; }
      },
      finishGame: finishGame,
      flagTimeout: flagTimeout,
      requestUndo: function (id) { return offerAction("takeback", "create", id); },
      acceptUndo: function (id) { return offerAction("takeback", "accept", id); },
      declineUndo: function (id) { return offerAction("takeback", "decline", id); },
      cancelUndo: function (id) { return offerAction("takeback", "cancel", id); },
      offerDraw: function () {
        if (currentRoomSnapshot && currentRoomSnapshot.pendingOffer && currentRoomSnapshot.pendingOffer.kind === "draw" &&
            currentRoomSnapshot.pendingOffer.by_client_id !== clientId) return offerAction("draw", "accept");
        return offerAction("draw", "create");
      },
      acceptDrawOffer: function () { return offerAction("draw", "accept"); },
      cancelDrawOffer: function () { return offerAction("draw", "cancel"); },
      offerRematch: function () {
        return offerRematch();
      },
      acceptRematch: function () {
        return acceptRematch();
      },
      declineRematch: function () {
        return declineRematch();
      },
      updateTimeControl: function (timeControl) {
        return updateTimeControl(timeControl);
      },
      acceptTimeControlProposal: function () {
        return acceptTimeControlProposal();
      },
      declineTimeControlProposal: function () {
        return declineTimeControlProposal();
      },
      clearExpiredTimeControlProposal: function () {
        return clearExpiredTimeControlProposal();
      },
      declineDrawOffer: function () { return offerAction("draw", "decline"); },
      resign: function () {
        if (!currentRoomSnapshot) {
          return { ok: false, backend: BACKEND_PROVIDER, skipped: true };
        }
        if (currentRoomSnapshot.status === ROOM_STATUSES.FINISHED) {
          return { ok: true, backend: BACKEND_PROVIDER, skipped: true, reason: "already-finished" };
        }
        if (!currentRoomSnapshot.gameStarted) {
          return { ok: false, backend: BACKEND_PROVIDER, skipped: true, reason: "not-started" };
        }
        if (!currentRoomSnapshot.localSide) {
          return { ok: false, backend: BACKEND_PROVIDER, skipped: true, reason: "not-seated" };
        }

        return runAction("resign");
      }
    };
  }

  window.IChessSupabaseOnline = {
    createSupabaseOnlineRoomAdapter: createSupabaseOnlineRoomAdapter,
    getOnlineBackendMode: getOnlineBackendMode,
    getOnlineSupabaseClient: getOnlineSupabaseClient,
    getSupabaseOnlineStatus: getSupabaseOnlineStatus,
    getSupabaseOnlineConfig: getSupabaseOnlineConfig,
    isSupabaseOnlineAvailable: isSupabaseOnlineAvailable,
    shouldUseSupabaseOnlineBackend: shouldUseSupabaseOnlineBackend
  };
})();
