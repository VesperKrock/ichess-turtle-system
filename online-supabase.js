(function () {
  "use strict";

  const BACKEND_PROVIDER = "supabase";
  const BACKEND_MODE_STORAGE_KEY = "ichessOnlineBackend";
  const CLIENT_ID_STORAGE_KEY = "ichessOnlineClientId";
  const DEFAULT_TIME_CONTROL_LABEL = "Kh\u00f4ng gi\u1edbi h\u1ea1n";
  const ANONYMOUS_NAME = "\u1ea8n danh";
  const WAITING_SEAT_NAME = "\u0110ang ch\u1edd...";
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
      return localStorage.getItem(BACKEND_MODE_STORAGE_KEY) || "mock";
    } catch (error) {
      return "mock";
    }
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

  function generateRoomCode() {
    return String(Math.floor(Math.random() * 1000000)).padStart(6, "0");
  }

  function normalizeRoomCode(roomCode) {
    return String(roomCode || "").replace(/\D/g, "").slice(0, 6).padStart(6, "0");
  }

  function getStatusLabel(status) {
    if (status === ROOM_STATUSES.ACTIVE) {
      return "\u0110\u00e3 v\u00e0o b\u00e0n";
    }
    if (status === ROOM_STATUSES.FINISHED) {
      return "V\u00e1n \u0111\u00e3 k\u1ebft th\u00fac";
    }
    if (status === ROOM_STATUSES.ABANDONED) {
      return "B\u00e0n \u0111\u00e3 b\u1ecb r\u1eddi/h\u1ee7y";
    }

    return "\u0110ang ch\u1edd ng\u01b0\u1eddi ch\u01a1i v\u00e0o b\u00e0n...";
  }

  function getRoomSnapshotFromRow(row, clientId) {
    if (!row) {
      return null;
    }

    const status = row.status || ROOM_STATUSES.WAITING;
    const blackName = row.black_name || (status === ROOM_STATUSES.WAITING ? WAITING_SEAT_NAME : ANONYMOUS_NAME);
    const localSide = row.white_client_id === clientId ? "white" : row.black_client_id === clientId ? "black" : null;

    return {
      roomCode: row.room_code || "",
      status: status,
      statusLabel: getStatusLabel(status),
      whiteName: row.white_name || ANONYMOUS_NAME,
      blackName: blackName,
      localSide: localSide,
      timeControlLabel: row.time_control_label || DEFAULT_TIME_CONTROL_LABEL,
      timeLabel: row.time_control_label || DEFAULT_TIME_CONTROL_LABEL,
      inviteLink: null,
      sideToMove: row.side_to_move || "white",
      moveCount: typeof row.move_count === "number" ? row.move_count : 0,
      lastMoveId: row.last_move_id || null,
      result: row.result || "none",
      resultReason: row.result_reason || null,
      backend: BACKEND_PROVIDER
    };
  }

  function createSupabaseOnlineRoomAdapter() {
    const client = getOnlineSupabaseClient();

    if (!client) {
      return null;
    }

    // Room-level adapter only. Move sync is intentionally left for ONLINE-SUPABASE-MOVE-SYNC-1.
    const clientId = getOnlineClientId();
    const listeners = [];
    let currentRoomCode = null;
    let currentRoomSnapshot = null;
    let roomChannel = null;
    let roomPollTimer = null;

    function emitSnapshot() {
      const snapshot = currentRoomSnapshot ? Object.assign({}, currentRoomSnapshot) : null;
      listeners.slice().forEach(function (callback) {
        callback(snapshot);
      });
    }

    function setCurrentRoomFromRow(row) {
      currentRoomSnapshot = getRoomSnapshotFromRow(row, clientId);
      emitSnapshot();
      return currentRoomSnapshot ? Object.assign({}, currentRoomSnapshot) : null;
    }

    function stopRoomListener() {
      if (roomChannel && typeof client.removeChannel === "function") {
        client.removeChannel(roomChannel);
      }
      roomChannel = null;
      stopRoomPolling();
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
            stopRoomPolling();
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
        time_control_label: DEFAULT_TIME_CONTROL_LABEL,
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

    async function joinRoom(roomCode, options) {
      const normalizedRoomCode = normalizeRoomCode(roomCode);
      const blackName = getPlayerName(options);
      const room = await fetchRoom(normalizedRoomCode);

      if (!room) {
        throw new Error("Online room not found.");
      }

      const alreadyWhite = room.white_client_id === clientId;
      const alreadyBlack = room.black_client_id === clientId;

      if (alreadyWhite || alreadyBlack) {
        listenToRoom(normalizedRoomCode);
        return setCurrentRoomFromRow(room);
      }

      if (room.status === ROOM_STATUSES.WAITING && !room.black_client_id) {
        const response = await client
          .from("online_rooms")
          .update({
            black_client_id: clientId,
            black_name: blackName,
            status: ROOM_STATUSES.ACTIVE
          })
          .eq("room_code", normalizedRoomCode)
          .eq("status", ROOM_STATUSES.WAITING)
          .is("black_client_id", null)
          .select("*")
          .maybeSingle();

        if (response.error) {
          throw response.error;
        }
        if (!response.data) {
          throw new Error("Online room is full or unavailable.");
        }

        listenToRoom(normalizedRoomCode);
        return setCurrentRoomFromRow(response.data);
      }

      throw new Error("Online room is full or unavailable.");
    }

    async function leaveRoom() {
      const snapshot = currentRoomSnapshot;
      const roomCode = currentRoomCode;

      stopRoomListener();
      currentRoomCode = null;
      currentRoomSnapshot = null;
      emitSnapshot();

      if (!snapshot || !roomCode || !snapshot.localSide) {
        return null;
      }

      if (snapshot.status === ROOM_STATUSES.WAITING || snapshot.status === ROOM_STATUSES.ACTIVE) {
        const response = await client
          .from("online_rooms")
          .update({
            status: ROOM_STATUSES.ABANDONED
          })
          .eq("room_code", roomCode);

        if (response.error) {
          console.warn("Supabase room leave failed:", response.error);
        }
      }

      return null;
    }

    return {
      createRoom: createRoom,
      joinRoom: joinRoom,
      leaveRoom: leaveRoom,
      getSnapshot: function () {
        return currentRoomSnapshot ? Object.assign({}, currentRoomSnapshot) : null;
      },
      refreshSnapshot: function () {
        return refreshCurrentRoomSnapshot();
      },
      onSnapshot: function (callback) {
        if (typeof callback !== "function") {
          return function () {};
        }

        listeners.push(callback);
        callback(currentRoomSnapshot ? Object.assign({}, currentRoomSnapshot) : null);
        return function () {
          const index = listeners.indexOf(callback);
          if (index >= 0) {
            listeners.splice(index, 1);
          }
        };
      },
      sendMove: function () {
        return {
          ok: true,
          backend: BACKEND_PROVIDER,
          skipped: true
        };
      },
      requestUndo: function () {
        return { ok: true, backend: BACKEND_PROVIDER, skipped: true };
      },
      offerDraw: function () {
        return { ok: true, backend: BACKEND_PROVIDER, skipped: true };
      },
      resign: function () {
        return { ok: true, backend: BACKEND_PROVIDER, skipped: true };
      }
    };
  }

  window.IChessSupabaseOnline = {
    createSupabaseOnlineRoomAdapter: createSupabaseOnlineRoomAdapter,
    getOnlineBackendMode: getOnlineBackendMode,
    getOnlineSupabaseClient: getOnlineSupabaseClient,
    getSupabaseOnlineConfig: getSupabaseOnlineConfig,
    isSupabaseOnlineAvailable: isSupabaseOnlineAvailable,
    shouldUseSupabaseOnlineBackend: shouldUseSupabaseOnlineBackend
  };
})();
