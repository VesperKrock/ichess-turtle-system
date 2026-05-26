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

  function isTimedControl(timeControl) {
    return timeControl && (timeControl.type === "increment" || timeControl.type === "delay");
  }

  function getClockAnchorMs(snapshot) {
    const timestamp = snapshot && (snapshot.lastClockUpdateAt || snapshot.clockStartedAt);
    const parsed = timestamp ? Date.parse(timestamp) : NaN;
    return Number.isFinite(parsed) ? parsed : Date.now();
  }

  function getClockElapsedMs(snapshot, nowMs) {
    return Math.max(0, nowMs - getClockAnchorMs(snapshot));
  }

  function getSnapshotTimeMs(snapshot, side) {
    const value = side === "black" ? snapshot && snapshot.blackTimeMs : snapshot && snapshot.whiteTimeMs;
    const number = Number(value);
    return Number.isFinite(number) ? Math.max(0, number) : 0;
  }

  function getDisplayTimeMs(snapshot, side, nowMs) {
    if (!snapshot || snapshot.status !== ROOM_STATUSES.ACTIVE || !snapshot.gameStarted ||
        snapshot.clockRunningSide !== side || !isTimedControl(snapshot.timeControl)) {
      return getSnapshotTimeMs(snapshot, side);
    }

    const elapsedMs = getClockElapsedMs(snapshot, nowMs || Date.now());
    if (snapshot.timeControl.type === "delay") {
      if (getSnapshotTimeMs(snapshot, side) <= 0) {
        return Math.max(0, snapshot.timeControl.delaySeconds * 1000 - elapsedMs);
      }
      const spentMs = Math.max(0, elapsedMs - snapshot.timeControl.delaySeconds * 1000);
      return Math.max(0, getSnapshotTimeMs(snapshot, side) - spentMs);
    }

    return Math.max(0, getSnapshotTimeMs(snapshot, side) - elapsedMs);
  }

  function getPersistedClockTimeMs(snapshot, side, nowMs) {
    if (!snapshot || snapshot.status !== ROOM_STATUSES.ACTIVE || !snapshot.gameStarted ||
        snapshot.clockRunningSide !== side || !isTimedControl(snapshot.timeControl)) {
      return getSnapshotTimeMs(snapshot, side);
    }

    const elapsedMs = getClockElapsedMs(snapshot, nowMs || Date.now());
    if (snapshot.timeControl.type === "delay") {
      const spentMs = Math.max(0, elapsedMs - snapshot.timeControl.delaySeconds * 1000);
      return Math.max(0, getSnapshotTimeMs(snapshot, side) - spentMs);
    }

    return Math.max(0, getSnapshotTimeMs(snapshot, side) - elapsedMs);
  }

  function buildRunningClockFields(snapshot, runningSide, nowIso) {
    if (!snapshot || !isTimedControl(snapshot.timeControl)) {
      return {
        clock_running_side: null,
        clock_started_at: null,
        last_clock_update_at: null,
        flagged_side: null
      };
    }

    const baseMs = snapshot.timeControl.baseMinutes * 60 * 1000;
    return {
      white_time_ms: Number.isFinite(Number(snapshot.whiteTimeMs)) ? Math.max(0, Number(snapshot.whiteTimeMs)) : baseMs,
      black_time_ms: Number.isFinite(Number(snapshot.blackTimeMs)) ? Math.max(0, Number(snapshot.blackTimeMs)) : baseMs,
      clock_running_side: runningSide || snapshot.sideToMove || "white",
      clock_started_at: nowIso,
      last_clock_update_at: nowIso,
      flagged_side: null
    };
  }

  function buildMoveClockFields(snapshot, movedSide, nextSide, nowIso) {
    if (!snapshot || !isTimedControl(snapshot.timeControl)) {
      return {
        clock_running_side: null,
        clock_started_at: null,
        last_clock_update_at: null
      };
    }

    const nowMs = Date.parse(nowIso);
    const elapsedMs = getClockElapsedMs(snapshot, nowMs);
    let whiteTime = getSnapshotTimeMs(snapshot, "white");
    let blackTime = getSnapshotTimeMs(snapshot, "black");
    let movedTime = movedSide === "black" ? blackTime : whiteTime;
    let timedOut = false;

    if (snapshot.timeControl.type === "delay") {
      const delayMs = snapshot.timeControl.delaySeconds * 1000;
      const spentMs = Math.max(0, elapsedMs - delayMs);
      movedTime = Math.max(0, movedTime - spentMs);
      timedOut = getSnapshotTimeMs(snapshot, movedSide) <= 0 ? elapsedMs >= delayMs : spentMs >= getSnapshotTimeMs(snapshot, movedSide);
    } else {
      movedTime = Math.max(0, movedTime - elapsedMs);
      timedOut = movedTime <= 0;
    }

    if (movedSide === "black") {
      blackTime = movedTime;
    } else {
      whiteTime = movedTime;
    }
    const updates = {
      white_time_ms: whiteTime,
      black_time_ms: blackTime,
      clock_started_at: nowIso,
      last_clock_update_at: nowIso
    };

    if (timedOut) {
      updates.clock_running_side = null;
      updates.flagged_side = movedSide;
      updates.status = ROOM_STATUSES.FINISHED;
      updates.result = movedSide === "white" ? "black-win" : "white-win";
      updates.result_reason = "timeout";
      return updates;
    }

    if (snapshot.timeControl.type === "increment") {
      const bonusMs = snapshot.timeControl.incrementSeconds * 1000;
      if (movedSide === "black") {
        updates.black_time_ms = blackTime + bonusMs;
      } else {
        updates.white_time_ms = whiteTime + bonusMs;
      }
    }

    updates.clock_running_side = nextSide;
    updates.flagged_side = null;
    return updates;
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

    // Supabase adapter with room state, ready/start, and minimal move sync.
    const clientId = getOnlineClientId();
    const listeners = [];
    const moveListeners = [];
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
    let pendingGameFinish = false;

    function emitSnapshot() {
      if (currentRoomSnapshot) {
        currentRoomSnapshot = updateSnapshotStatusLabel(currentRoomSnapshot);
      }
      const snapshot = currentRoomSnapshot ? Object.assign({}, currentRoomSnapshot) : null;
      listeners.slice().forEach(function (callback) {
        callback(snapshot);
      });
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
      return currentRoomSnapshot ? Object.assign({}, currentRoomSnapshot) : null;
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
      if (!snapshot || snapshot.status !== ROOM_STATUSES.ACTIVE || snapshot.gameStarted) {
        clearReadyStartTimers();
        return;
      }

      scheduleStatusTicks();

      if (!isLocalReady(snapshot) && snapshot.readyDeadlineAt) {
        const readyDelay = Math.max(0, Date.parse(snapshot.readyDeadlineAt) - Date.now());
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
        const countdownDelay = Math.max(0, Date.parse(snapshot.startCountdownAt) + COUNTDOWN_SECONDS * 1000 - Date.now());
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
      if (!currentRoomCode) {
        return null;
      }

      const row = await fetchRoom(currentRoomCode);
      return setCurrentRoomFromRow(row);
    }

    function startRoomPolling() {
      if (roomPollTimer || !currentRoomCode) {
        return;
      }

      roomPollTimer = setInterval(function () {
        refreshCurrentRoomSnapshot().catch(function (error) {
          console.warn("Supabase room snapshot refresh failed:", error);
        });
      }, 3000);
    }

    function listenToRoom(roomCode) {
      stopRoomListener();
      currentRoomCode = roomCode;
      clearMoveTracking();
      currentMoveGameNumber = 1;

      if (typeof client.channel !== "function") {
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

          setCurrentRoomFromRow(payload.new);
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

    function emitMove(moveRow) {
      moveListeners.slice().forEach(function (callback) {
        callback(Object.assign({}, moveRow));
      });
    }

    function markMoveSeen(moveRow) {
      if (!moveRow) {
        return false;
      }

      const moveId = moveRow.id || moveRow.room_code + "-" + (moveRow.game_number || currentMoveGameNumber) + "-" + moveRow.ply;
      if (seenMoveIds[moveId]) {
        return false;
      }

      seenMoveIds[moveId] = true;
      lastSeenMovePly = Math.max(lastSeenMovePly, Number(moveRow.ply) || 0);
      return true;
    }

    function handleIncomingMove(moveRow) {
      if (!moveRow || Number(moveRow.game_number || 1) !== currentMoveGameNumber ||
          moveRow.by_client_id === clientId || !markMoveSeen(moveRow)) {
        return;
      }

      emitMove(moveRow);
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

    async function fetchNewMoves() {
      if (!currentRoomCode) {
        return [];
      }

      const response = await client
        .from("online_moves")
        .select("*")
        .eq("room_code", currentRoomCode)
        .eq("game_number", currentMoveGameNumber)
        .gt("ply", lastSeenMovePly)
        .order("ply", { ascending: true });

      if (response.error) {
        throw response.error;
      }

      return response.data || [];
    }

    async function fetchMovesForRoom(roomCode, gameNumber) {
      const normalizedRoomCode = normalizeRoomCode(roomCode || currentRoomCode);
      const targetGameNumber = Number(gameNumber || currentMoveGameNumber || 1) || 1;

      if (!normalizedRoomCode) {
        return [];
      }

      const response = await client
        .from("online_moves")
        .select("*")
        .eq("room_code", normalizedRoomCode)
        .eq("game_number", targetGameNumber)
        .order("ply", { ascending: true });

      if (response.error) {
        throw response.error;
      }

      return (response.data || []).map(function (row) {
        markMoveSeen(row);
        return row;
      });
    }

    function startMovePolling() {
      if (movePollTimer || !currentRoomCode) {
        return;
      }

      movePollTimer = setInterval(function () {
        fetchNewMoves().then(function (rows) {
          rows.forEach(handleIncomingMove);
        }).catch(function (error) {
          console.warn("Supabase move polling failed:", error);
        });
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
          event: "INSERT",
          schema: "public",
          table: "online_moves",
          filter: "room_code=eq." + roomCode
        }, function (payload) {
          handleIncomingMove(payload.new);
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
        throw response.error;
      }

      return response.data || null;
    }

    async function createRoom(options) {
      const whiteName = getPlayerName(options);
      const timeControl = normalizeTimeControl(options && options.timeControl);
      const timeControlLabel = timeControl.label || getTimeControlLabel(timeControl);
      let roomCode = "";
      let existingRoom = null;

      for (let attempt = 0; attempt < 12; attempt += 1) {
        roomCode = generateRoomCode();
        existingRoom = await fetchRoom(roomCode);

        if (!existingRoom ||
            (existingRoom.status !== ROOM_STATUSES.WAITING && existingRoom.status !== ROOM_STATUSES.ACTIVE)) {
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
        .upsert(roomRow, { onConflict: "room_code" })
        .select("*")
        .single();

      if (response.error) {
        throw response.error;
      }

      listenToRoom(roomCode);
      return setCurrentRoomFromRow(response.data || roomRow);
    }

    async function restoreRoom(roomCode) {
      const normalizedRoomCode = normalizeRoomCode(roomCode);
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
      return setCurrentRoomFromRow(room);
    }

    async function joinRoom(roomCode, options) {
      const normalizedRoomCode = normalizeRoomCode(roomCode);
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
        return setCurrentRoomFromRow(room);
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
        const updates = {};
        if (targetSeat === "white") {
          updates.white_client_id = clientId;
          updates.white_name = playerName;
          updates.white_ready = false;
        } else {
          updates.black_client_id = clientId;
          updates.black_name = playerName;
          updates.black_ready = false;
        }

        const response = await client
          .from("online_rooms")
          .update(updates)
          .eq("room_code", normalizedRoomCode)
          .eq("status", ROOM_STATUSES.FINISHED)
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
        return setCurrentRoomFromRow(response.data);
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
      return setCurrentRoomFromRow(response.data);
      }

      rejectJoin(room.status === ROOM_STATUSES.FINISHED ? "finished" : "unavailable", "Online room is full or unavailable.");
    }

    async function switchSeat(targetColor) {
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

      return setCurrentRoomFromRow(response.data);
    }

    async function maybeStartGame() {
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
      const snapshot = currentRoomSnapshot;

      if (!snapshot || !currentRoomCode || snapshot.gameStarted || !snapshot.startCountdownAt) {
        return snapshot ? Object.assign({}, snapshot) : null;
      }

      const nowIso = new Date().toISOString();
      const response = await client
        .from("online_rooms")
        .update(Object.assign({
          game_started: true,
          game_started_at: nowIso
        }, buildRunningClockFields(snapshot, snapshot.sideToMove || "white", nowIso), buildProposalClearFields()))
        .eq("room_code", currentRoomCode)
        .eq("game_started", false)
        .select("*")
        .maybeSingle();

      if (response.error) {
        throw response.error;
      }

      return response.data ? setCurrentRoomFromRow(response.data) : snapshot;
    }

    async function leaveRoom() {
      const snapshot = currentRoomSnapshot;
      const roomCode = currentRoomCode;

      stopRoomListener();
      currentRoomCode = null;
      currentRoomSnapshot = null;
      emitSnapshot();

      if (!roomCode) {
        return null;
      }

      let latestRoom = null;
      try {
        latestRoom = await fetchRoom(roomCode);
      } catch (error) {
        console.warn("Supabase room leave refresh failed:", error);
      }

      const latestSnapshot = latestRoom ? getRoomSnapshotFromRow(latestRoom, clientId) : snapshot;
      const leavingSide = latestRoom && latestRoom.white_client_id === clientId ? "white" :
        latestRoom && latestRoom.black_client_id === clientId ? "black" :
        latestSnapshot && latestSnapshot.localSide ? latestSnapshot.localSide : null;

      if (!latestSnapshot || !leavingSide) {
        return null;
      }

      const leavingWhite = leavingSide === "white";
      const otherSeatOccupied = leavingWhite ? Boolean(latestSnapshot.blackClientId) : Boolean(latestSnapshot.whiteClientId);
      const updates = {
        rematch_offer_by_client_id: null,
        rematch_offer_by_color: null,
        rematch_offer_at: null,
        rematch_offer_status: "none"
      };
      Object.assign(updates, buildProposalClearFields());
      Object.assign(updates, buildClockResetFields(latestSnapshot.timeControl || {
        type: latestSnapshot.timeControlType,
        baseMinutes: latestSnapshot.baseMinutes,
        incrementSeconds: latestSnapshot.incrementSeconds,
        delaySeconds: latestSnapshot.delaySeconds
      }));

      if (leavingWhite) {
        updates.white_client_id = null;
        updates.white_name = WAITING_SEAT_NAME;
        updates.white_ready = false;
      } else {
        updates.black_client_id = null;
        updates.black_name = WAITING_SEAT_NAME;
        updates.black_ready = false;
      }

      if (!otherSeatOccupied) {
        updates.status = ROOM_STATUSES.ABANDONED;
        updates.white_ready = false;
        updates.black_ready = false;
        updates.ready_deadline_at = null;
        updates.start_countdown_at = null;
        updates.game_started = false;
        updates.game_started_at = null;
        updates.draw_offer_by_client_id = null;
        updates.draw_offer_by_color = null;
        updates.draw_offer_at = null;
        updates.draw_offer_status = "none";
      } else if (latestSnapshot.status === ROOM_STATUSES.ACTIVE && latestSnapshot.gameStarted) {
        updates.status = ROOM_STATUSES.ABANDONED;
        updates.white_ready = false;
        updates.black_ready = false;
        updates.ready_deadline_at = null;
        updates.start_countdown_at = null;
        updates.game_started = false;
        updates.game_started_at = null;
        updates.draw_offer_by_client_id = null;
        updates.draw_offer_by_color = null;
        updates.draw_offer_at = null;
        updates.draw_offer_status = "none";
      } else if (latestSnapshot.status === ROOM_STATUSES.ACTIVE) {
        updates.status = ROOM_STATUSES.WAITING;
        updates.white_ready = false;
        updates.black_ready = false;
        updates.ready_deadline_at = null;
        updates.start_countdown_at = null;
        updates.game_started = false;
        updates.game_started_at = null;
        updates.draw_offer_by_client_id = null;
        updates.draw_offer_by_color = null;
        updates.draw_offer_at = null;
        updates.draw_offer_status = "none";
      } else if (latestSnapshot.status === ROOM_STATUSES.FINISHED) {
        updates.status = ROOM_STATUSES.WAITING;
        updates.white_ready = false;
        updates.black_ready = false;
        updates.ready_deadline_at = null;
        updates.start_countdown_at = null;
        updates.game_started = false;
        updates.game_started_at = null;
        updates.side_to_move = "white";
        updates.move_count = 0;
        updates.last_move_id = null;
        updates.result = "none";
        updates.result_reason = null;
        updates.draw_offer_by_client_id = null;
        updates.draw_offer_by_color = null;
        updates.draw_offer_at = null;
        updates.draw_offer_status = "none";
        updates.game_number = (Number(latestSnapshot.gameNumber) || 1) + 1;
      } else {
        updates.status = latestSnapshot.status;
      }

      const response = await client
        .from("online_rooms")
        .update(updates)
        .eq("room_code", roomCode)
        .eq(leavingWhite ? "white_client_id" : "black_client_id", clientId)
        .select("room_code")
        .maybeSingle();

      if (response.error) {
        console.warn("Supabase room leave failed:", response.error);
      } else if (!response.data) {
        console.warn("Supabase room leave skipped: seat was already empty.");
      }

      clearRememberedOnlineRoomCode(roomCode);
      return null;
    }

    async function finishGame(resultPayload) {
      if (!currentRoomCode || !currentRoomSnapshot || !resultPayload) {
        return { ok: false, backend: BACKEND_PROVIDER, skipped: true };
      }
      if (currentRoomSnapshot.status === ROOM_STATUSES.FINISHED) {
        return { ok: true, backend: BACKEND_PROVIDER, skipped: true, reason: "already-finished" };
      }
      if (pendingGameFinish) {
        return { ok: false, backend: BACKEND_PROVIDER, skipped: true, reason: "pending-finish" };
      }

      pendingGameFinish = true;
      try {
        const nowIso = new Date().toISOString();
        const nowMs = Date.parse(nowIso);
        const response = await client
          .from("online_rooms")
          .update(Object.assign({
            status: ROOM_STATUSES.FINISHED,
            result: resultPayload.result || "draw",
            result_reason: resultPayload.resultReason || null,
            white_time_ms: getPersistedClockTimeMs(currentRoomSnapshot, "white", nowMs),
            black_time_ms: getPersistedClockTimeMs(currentRoomSnapshot, "black", nowMs),
            clock_running_side: null,
            clock_started_at: null,
            last_clock_update_at: nowIso,
            draw_offer_status: resultPayload.drawOfferStatus || currentRoomSnapshot.drawOfferStatus || "none",
            rematch_offer_by_client_id: null,
            rematch_offer_by_color: null,
            rematch_offer_at: null,
            rematch_offer_status: "none"
          }, buildProposalClearFields()))
          .eq("room_code", currentRoomCode)
          .neq("status", ROOM_STATUSES.FINISHED)
          .select("*")
          .maybeSingle();

        if (response.error) {
          console.warn("Supabase game finish update failed:", response.error);
          return { ok: false, backend: BACKEND_PROVIDER, error: response.error };
        }
        if (response.data) {
          setCurrentRoomFromRow(response.data);
        } else {
          refreshCurrentRoomSnapshot().catch(function (error) {
            console.warn("Supabase room snapshot refresh failed:", error);
          });
        }

        return { ok: true, backend: BACKEND_PROVIDER };
      } finally {
        pendingGameFinish = false;
      }
    }

    async function flagTimeout(flaggedSide) {
      const side = flaggedSide === "black" ? "black" : flaggedSide === "white" ? "white" : null;
      if (!side || !currentRoomCode || !currentRoomSnapshot || currentRoomSnapshot.status === ROOM_STATUSES.FINISHED) {
        return { ok: false, backend: BACKEND_PROVIDER, skipped: true };
      }

      const nowIso = new Date().toISOString();
      const nowMs = Date.parse(nowIso);
      const updateFields = Object.assign({
        status: ROOM_STATUSES.FINISHED,
        result: side === "white" ? "black-win" : "white-win",
        result_reason: "timeout",
        flagged_side: side,
        clock_running_side: null,
        clock_started_at: null,
        last_clock_update_at: nowIso,
        white_time_ms: getPersistedClockTimeMs(currentRoomSnapshot, "white", nowMs),
        black_time_ms: getPersistedClockTimeMs(currentRoomSnapshot, "black", nowMs),
        rematch_offer_by_client_id: null,
        rematch_offer_by_color: null,
        rematch_offer_at: null,
        rematch_offer_status: "none"
      }, buildProposalClearFields());

      const response = await client
        .from("online_rooms")
        .update(updateFields)
        .eq("room_code", currentRoomCode)
        .eq("status", ROOM_STATUSES.ACTIVE)
        .eq("game_started", true)
        .is("flagged_side", null)
        .select("*")
        .maybeSingle();

      if (response.error) {
        console.warn("Supabase timeout update failed:", response.error);
        return { ok: false, backend: BACKEND_PROVIDER, error: response.error };
      }
      if (response.data) {
        setCurrentRoomFromRow(response.data);
        return { ok: true, backend: BACKEND_PROVIDER };
      }

      refreshCurrentRoomSnapshot().catch(function (error) {
        console.warn("Supabase room snapshot refresh failed:", error);
      });
      return { ok: false, backend: BACKEND_PROVIDER, skipped: true };
    }

    async function offerRematch() {
      if (!currentRoomCode || !currentRoomSnapshot) {
        return { ok: false, backend: BACKEND_PROVIDER, skipped: true };
      }
      if (currentRoomSnapshot.status !== ROOM_STATUSES.FINISHED) {
        return { ok: false, backend: BACKEND_PROVIDER, skipped: true, reason: "not-finished" };
      }
      if (!currentRoomSnapshot.localSide) {
        return { ok: false, backend: BACKEND_PROVIDER, skipped: true, reason: "not-seated" };
      }
      if (currentRoomSnapshot.hasPendingRematchOffer && currentRoomSnapshot.isRematchOfferFromOpponent) {
        return acceptRematch();
      }
      if (currentRoomSnapshot.hasPendingRematchOffer) {
        return { ok: true, backend: BACKEND_PROVIDER, skipped: true, reason: "already-pending" };
      }

      const response = await client
        .from("online_rooms")
        .update({
          rematch_offer_by_client_id: clientId,
          rematch_offer_by_color: currentRoomSnapshot.localSide,
          rematch_offer_at: new Date().toISOString(),
          rematch_offer_status: "pending"
        })
        .eq("room_code", currentRoomCode)
        .eq("status", ROOM_STATUSES.FINISHED)
        .select("*")
        .maybeSingle();

      if (response.error) {
        console.warn("Supabase rematch offer failed:", response.error);
        return { ok: false, backend: BACKEND_PROVIDER, error: response.error };
      }
      if (response.data) {
        setCurrentRoomFromRow(response.data);
      }

      return { ok: true, backend: BACKEND_PROVIDER };
    }

    async function acceptRematch() {
      if (!currentRoomCode || !currentRoomSnapshot || !currentRoomSnapshot.isRematchOfferFromOpponent) {
        return { ok: false, backend: BACKEND_PROVIDER, skipped: true };
      }
      if (!currentRoomSnapshot.whiteClientId || !currentRoomSnapshot.blackClientId) {
        return { ok: false, backend: BACKEND_PROVIDER, skipped: true, reason: "missing-seat" };
      }

      const nextGameNumber = (Number(currentRoomSnapshot.gameNumber) || 1) + 1;
      const rematchClockFields = buildClockResetFields(currentRoomSnapshot.timeControl || {
        type: currentRoomSnapshot.timeControlType,
        baseMinutes: currentRoomSnapshot.baseMinutes,
        incrementSeconds: currentRoomSnapshot.incrementSeconds,
        delaySeconds: currentRoomSnapshot.delaySeconds
      });
      const response = await client
        .from("online_rooms")
        .update(Object.assign({
          status: ROOM_STATUSES.ACTIVE,
          white_client_id: currentRoomSnapshot.blackClientId,
          black_client_id: currentRoomSnapshot.whiteClientId,
          white_name: currentRoomSnapshot.blackName || ANONYMOUS_NAME,
          black_name: currentRoomSnapshot.whiteName || ANONYMOUS_NAME,
          white_ready: false,
          black_ready: false,
          ready_deadline_at: new Date(Date.now() + READY_SECONDS * 1000).toISOString(),
          start_countdown_at: null,
          game_started_at: null,
          game_started: false,
          side_to_move: "white",
          move_count: 0,
          last_move_id: null,
          result: "none",
          result_reason: null,
          draw_offer_by_client_id: null,
          draw_offer_by_color: null,
          draw_offer_at: null,
          draw_offer_status: "none",
          rematch_offer_by_client_id: null,
          rematch_offer_by_color: null,
          rematch_offer_at: null,
          rematch_offer_status: "none",
          game_number: nextGameNumber
        }, rematchClockFields, buildProposalClearFields()))
        .eq("room_code", currentRoomCode)
        .eq("status", ROOM_STATUSES.FINISHED)
        .eq("rematch_offer_status", "pending")
        .select("*")
        .maybeSingle();

      if (response.error) {
        console.warn("Supabase rematch accept failed:", response.error);
        return { ok: false, backend: BACKEND_PROVIDER, error: response.error };
      }
      if (!response.data) {
        refreshCurrentRoomSnapshot().catch(function (error) {
          console.warn("Supabase room snapshot refresh failed:", error);
        });
        return { ok: false, backend: BACKEND_PROVIDER, skipped: true };
      }

      return { ok: true, backend: BACKEND_PROVIDER, snapshot: setCurrentRoomFromRow(response.data) };
    }

    async function declineRematch() {
      if (!currentRoomCode || !currentRoomSnapshot || !currentRoomSnapshot.isRematchOfferFromOpponent) {
        return { ok: false, backend: BACKEND_PROVIDER, skipped: true };
      }

      const response = await client
        .from("online_rooms")
        .update({
          rematch_offer_status: "declined"
        })
        .eq("room_code", currentRoomCode)
        .eq("rematch_offer_status", "pending")
        .select("*")
        .maybeSingle();

      if (response.error) {
        console.warn("Supabase rematch decline failed:", response.error);
        return { ok: false, backend: BACKEND_PROVIDER, error: response.error };
      }
      if (response.data) {
        setCurrentRoomFromRow(response.data);
      }

      return { ok: true, backend: BACKEND_PROVIDER };
    }

    async function updateTimeControl(timeControl) {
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
      createRoom: createRoom,
      joinRoom: joinRoom,
      leaveRoom: leaveRoom,
      getSnapshot: function () {
        currentRoomSnapshot = updateSnapshotStatusLabel(currentRoomSnapshot);
        return currentRoomSnapshot ? Object.assign({}, currentRoomSnapshot) : null;
      },
      refreshSnapshot: function () {
        return refreshCurrentRoomSnapshot();
      },
      restoreRoom: function (roomCode) {
        return restoreRoom(roomCode);
      },
      getMoves: function () {
        return fetchMovesForRoom(currentRoomCode, currentMoveGameNumber);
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
        callback(currentRoomSnapshot ? Object.assign({}, currentRoomSnapshot) : null);
        return function () {
          const index = listeners.indexOf(callback);
          if (index >= 0) {
            listeners.splice(index, 1);
          }
        };
      },
      sendMove: async function (movePayload) {
        if (!currentRoomCode || !currentRoomSnapshot || !movePayload || !movePayload.move) {
          return { ok: false, backend: BACKEND_PROVIDER, skipped: true };
        }
        if (!currentRoomSnapshot.gameStarted) {
          return { ok: false, backend: BACKEND_PROVIDER, skipped: true, reason: "not-started" };
        }
        if (currentRoomSnapshot.status !== ROOM_STATUSES.ACTIVE) {
          return { ok: false, backend: BACKEND_PROVIDER, skipped: true, reason: "not-active" };
        }
        if (!currentRoomSnapshot.localSide) {
          return { ok: false, backend: BACKEND_PROVIDER, skipped: true, reason: "not-seated" };
        }
        if (pendingMoveSubmit) {
          return { ok: false, backend: BACKEND_PROVIDER, skipped: true, reason: "pending-submit" };
        }
        if (currentRoomSnapshot.sideToMove !== currentRoomSnapshot.localSide) {
          return { ok: false, backend: BACKEND_PROVIDER, skipped: true, reason: "not-your-turn" };
        }

        const move = movePayload.move;
        const moveColor = move.color === "b" || move.color === "black" ? "black" : "white";
        if (moveColor !== currentRoomSnapshot.localSide) {
          return { ok: false, backend: BACKEND_PROVIDER, skipped: true, reason: "wrong-color" };
        }

        const expectedPly = currentRoomSnapshot.moveCount + 1;
        const requestedPly = Number(movePayload.ply) || expectedPly;
        const ply = requestedPly === expectedPly ? requestedPly : expectedPly;
        const moveRow = {
          room_code: currentRoomCode,
          game_number: currentRoomSnapshot.gameNumber || 1,
          ply: ply,
          from_square: move.from,
          to_square: move.to,
          promotion: move.promotion || null,
          notation: move.san || null,
          fen_before: movePayload.fenBefore || null,
          fen_after: movePayload.fenAfter || null,
          by_client_id: clientId,
          by_color: move.color === "b" || move.color === "black" ? "black" : "white",
          source: "local-human"
        };

        pendingMoveSubmit = true;
        try {
          const insertResponse = await client
            .from("online_moves")
            .insert(moveRow)
            .select("id, ply")
            .single();

          if (insertResponse.error) {
            console.warn("Supabase move insert failed:", insertResponse.error);
            return { ok: false, backend: BACKEND_PROVIDER, error: insertResponse.error };
          }

          const insertedMove = insertResponse.data || {};
          seenMoveIds[insertedMove.id || currentRoomCode + "-" + ply] = true;
          lastSeenMovePly = Math.max(lastSeenMovePly, ply);

          const nextSide = moveColor === "black" ? "white" : "black";
          const moveClockFields = buildMoveClockFields(currentRoomSnapshot, moveColor, nextSide, new Date().toISOString());
          const updateResponse = await client
            .from("online_rooms")
            .update(Object.assign({
              move_count: ply,
              side_to_move: nextSide,
              last_move_id: insertedMove.id || null
            }, moveClockFields))
            .eq("room_code", currentRoomCode)
            .eq("game_number", currentRoomSnapshot.gameNumber || 1)
            .eq("move_count", currentRoomSnapshot.moveCount)
            .eq("side_to_move", currentRoomSnapshot.localSide)
            .eq("status", ROOM_STATUSES.ACTIVE)
            .select("*")
            .maybeSingle();

          if (updateResponse.error) {
            console.warn("Supabase room move_count update failed:", updateResponse.error);
          } else if (updateResponse.data) {
            setCurrentRoomFromRow(updateResponse.data);
          } else {
            console.warn("Supabase room move_count update skipped by turn guard.");
            refreshCurrentRoomSnapshot().catch(function (error) {
              console.warn("Supabase room snapshot refresh failed:", error);
            });
          }

          return {
            ok: true,
            backend: BACKEND_PROVIDER,
            moveId: insertedMove.id || null
          };
        } finally {
          pendingMoveSubmit = false;
        }
      },
      finishGame: finishGame,
      flagTimeout: function (flaggedSide) {
        return flagTimeout(flaggedSide);
      },
      requestUndo: function () {
        return { ok: true, backend: BACKEND_PROVIDER, skipped: true };
      },
      offerDraw: async function () {
        if (!currentRoomCode || !currentRoomSnapshot) {
          return { ok: false, backend: BACKEND_PROVIDER, skipped: true };
        }
        if (currentRoomSnapshot.status === ROOM_STATUSES.FINISHED) {
          return { ok: false, backend: BACKEND_PROVIDER, skipped: true, reason: "already-finished" };
        }
        if (!currentRoomSnapshot.gameStarted) {
          return { ok: false, backend: BACKEND_PROVIDER, skipped: true, reason: "not-started" };
        }
        if (!currentRoomSnapshot.localSide) {
          return { ok: false, backend: BACKEND_PROVIDER, skipped: true, reason: "not-seated" };
        }
        if (currentRoomSnapshot.hasPendingDrawOffer && currentRoomSnapshot.isDrawOfferFromOpponent) {
          return acceptDrawOffer();
        }
        if (currentRoomSnapshot.hasPendingDrawOffer) {
          return { ok: true, backend: BACKEND_PROVIDER, skipped: true, reason: "already-pending" };
        }

        const response = await client
          .from("online_rooms")
          .update({
            draw_offer_by_client_id: clientId,
            draw_offer_by_color: currentRoomSnapshot.localSide,
            draw_offer_at: new Date().toISOString(),
            draw_offer_status: "pending"
          })
          .eq("room_code", currentRoomCode)
          .eq("status", ROOM_STATUSES.ACTIVE)
          .eq("game_started", true)
          .select("*")
          .maybeSingle();

        if (response.error) {
          console.warn("Supabase draw offer failed:", response.error);
          return { ok: false, backend: BACKEND_PROVIDER, error: response.error };
        }
        if (response.data) {
          setCurrentRoomFromRow(response.data);
        }

        return { ok: true, backend: BACKEND_PROVIDER };
      },
      acceptDrawOffer: function () {
        if (!currentRoomSnapshot || !currentRoomSnapshot.isDrawOfferFromOpponent) {
          return { ok: false, backend: BACKEND_PROVIDER, skipped: true };
        }

        return finishGame({
          result: "draw",
          resultReason: "draw-agreement",
          drawOfferStatus: "accepted"
        });
      },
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
      declineDrawOffer: async function () {
        if (!currentRoomCode || !currentRoomSnapshot || !currentRoomSnapshot.isDrawOfferFromOpponent) {
          return { ok: false, backend: BACKEND_PROVIDER, skipped: true };
        }

        const response = await client
          .from("online_rooms")
          .update({
            draw_offer_status: "declined"
          })
          .eq("room_code", currentRoomCode)
          .eq("draw_offer_status", "pending")
          .select("*")
          .maybeSingle();

        if (response.error) {
          console.warn("Supabase draw decline failed:", response.error);
          return { ok: false, backend: BACKEND_PROVIDER, error: response.error };
        }
        if (response.data) {
          setCurrentRoomFromRow(response.data);
        }

        return { ok: true, backend: BACKEND_PROVIDER };
      },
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

        return finishGame({
          result: currentRoomSnapshot.localSide === "white" ? "black-win" : "white-win",
          resultReason: "resign"
        });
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
