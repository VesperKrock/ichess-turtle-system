(function () {
  "use strict";

  const BACKEND_PROVIDER = "firebase";
  const CLIENT_ID_STORAGE_KEY = "ichessOnlineClientId";
  const BACKEND_MODE_STORAGE_KEY = "ichessOnlineBackend";
  const DEFAULT_TIME_CONTROL_LABEL = "Không giới hạn";
  const ROOM_STATUSES = {
    WAITING: "waiting",
    ACTIVE: "active",
    FINISHED: "finished",
    ABANDONED: "abandoned"
  };

  function getFirebaseConfig() {
    return window.IChessFirebaseConfig || window.ICHESS_FIREBASE_CONFIG || null;
  }

  function isPlaceholderValue(value) {
    return typeof value === "string" && value.indexOf("YOUR_") === 0;
  }

  function hasUsableFirebaseConfig(config) {
    return Boolean(config &&
      config.apiKey &&
      config.projectId &&
      config.appId &&
      !isPlaceholderValue(config.apiKey) &&
      !isPlaceholderValue(config.projectId) &&
      !isPlaceholderValue(config.appId));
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

  function shouldUseFirebaseOnlineBackend() {
    return getOnlineBackendMode() === BACKEND_PROVIDER && hasUsableFirebaseConfig(getFirebaseConfig());
  }

  function isFirebaseOnlineAvailable() {
    return shouldUseFirebaseOnlineBackend() &&
      Boolean(window.firebase && window.firebase.initializeApp && window.firebase.firestore);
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

  function getServerTimestamp() {
    return window.firebase.firestore.FieldValue.serverTimestamp();
  }

  function getStatusLabel(status) {
    if (status === ROOM_STATUSES.ACTIVE) {
      return "Đã vào bàn";
    }
    if (status === ROOM_STATUSES.FINISHED) {
      return "Ván đã kết thúc";
    }
    if (status === ROOM_STATUSES.ABANDONED) {
      return "Bàn đã bị rời/hủy";
    }

    return "Đang chờ người chơi vào bàn...";
  }

  function getRoomSnapshotFromData(data, clientId) {
    if (!data) {
      return null;
    }

    const status = data.status || ROOM_STATUSES.WAITING;
    const blackName = data.blackName || (status === ROOM_STATUSES.WAITING ? "Đang chờ..." : "Ẩn danh");
    const localSide = data.whiteClientId === clientId ? "white" : data.blackClientId === clientId ? "black" : null;

    return {
      roomCode: data.roomCode || "",
      status: status,
      statusLabel: data.statusLabel || getStatusLabel(status),
      whiteName: data.whiteName || "Ẩn danh",
      blackName: blackName,
      localSide: localSide,
      timeControlLabel: data.timeControlLabel || DEFAULT_TIME_CONTROL_LABEL,
      timeLabel: data.timeControlLabel || data.timeLabel || DEFAULT_TIME_CONTROL_LABEL,
      inviteLink: data.inviteLink || null,
      sideToMove: data.sideToMove || "white",
      moveCount: typeof data.moveCount === "number" ? data.moveCount : 0,
      lastMoveId: data.lastMoveId || null,
      result: data.result || "none",
      resultReason: data.resultReason || null,
      backend: BACKEND_PROVIDER
    };
  }

  function initializeFirestore() {
    if (!isFirebaseOnlineAvailable()) {
      return null;
    }

    try {
      const firebase = window.firebase;
      const config = getFirebaseConfig();
      const app = firebase.apps && firebase.apps.length ? firebase.app() : firebase.initializeApp(config);
      return firebase.firestore(app);
    } catch (error) {
      console.warn("Firebase online backend unavailable:", error);
      return null;
    }
  }

  function createFirebaseOnlineRoomAdapter() {
    const db = initializeFirestore();

    if (!db) {
      return null;
    }

    // Firestore room adapter only. Move sync is intentionally left for ONLINE-MOVE-SYNC-1.
    const clientId = getOnlineClientId();
    const listeners = [];
    let currentRoomRef = null;
    let currentRoomSnapshot = null;
    let unsubscribeRoom = null;

    function emitSnapshot() {
      const snapshot = currentRoomSnapshot ? Object.assign({}, currentRoomSnapshot) : null;
      listeners.slice().forEach(function (callback) {
        callback(snapshot);
      });
    }

    function setCurrentRoomFromData(data) {
      currentRoomSnapshot = getRoomSnapshotFromData(data, clientId);
      emitSnapshot();
      return currentRoomSnapshot ? Object.assign({}, currentRoomSnapshot) : null;
    }

    function stopRoomListener() {
      if (typeof unsubscribeRoom === "function") {
        unsubscribeRoom();
      }
      unsubscribeRoom = null;
    }

    function listenToRoom(roomRef) {
      stopRoomListener();
      currentRoomRef = roomRef;
      unsubscribeRoom = roomRef.onSnapshot(function (docSnapshot) {
        if (!docSnapshot.exists) {
          currentRoomSnapshot = null;
          emitSnapshot();
          return;
        }

        setCurrentRoomFromData(docSnapshot.data());
      }, function (error) {
        console.warn("Firebase room listener failed:", error);
      });
    }

    function getPlayerName(options, fallback) {
      const settings = options || {};
      return settings.playerName || settings.localName || settings.whiteName || settings.blackName || fallback || "Ẩn danh";
    }

    async function createRoom(options) {
      const settings = options || {};
      const whiteName = getPlayerName(settings, "Ẩn danh");
      let roomCode = "";
      let roomRef = null;
      let existingSnapshot = null;

      for (let attempt = 0; attempt < 12; attempt += 1) {
        roomCode = generateRoomCode();
        roomRef = db.collection("rooms").doc(roomCode);
        existingSnapshot = await roomRef.get();

        if (!existingSnapshot.exists) {
          break;
        }

        const existingStatus = (existingSnapshot.data() || {}).status;
        if (existingStatus !== ROOM_STATUSES.WAITING && existingStatus !== ROOM_STATUSES.ACTIVE) {
          break;
        }

        roomRef = null;
      }

      if (!roomRef) {
        throw new Error("Could not allocate an online room code.");
      }

      const roomData = {
        roomCode: roomCode,
        status: ROOM_STATUSES.WAITING,
        createdAt: getServerTimestamp(),
        updatedAt: getServerTimestamp(),
        createdByClientId: clientId,
        whiteClientId: clientId,
        blackClientId: null,
        whiteName: whiteName,
        blackName: "Đang chờ...",
        sideToMove: "white",
        moveCount: 0,
        lastMoveId: null,
        result: "none",
        resultReason: null,
        timeControlLabel: DEFAULT_TIME_CONTROL_LABEL,
        version: 1
      };

      await roomRef.set(roomData);
      listenToRoom(roomRef);
      return setCurrentRoomFromData(roomData);
    }

    async function joinRoom(roomCode, options) {
      const normalizedRoomCode = normalizeRoomCode(roomCode);
      const settings = options || {};
      const blackName = getPlayerName(settings, "Ẩn danh");
      const roomRef = db.collection("rooms").doc(normalizedRoomCode);
      let joinedData = null;

      await db.runTransaction(async function (transaction) {
        const docSnapshot = await transaction.get(roomRef);

        if (!docSnapshot.exists) {
          throw new Error("Online room not found.");
        }

        const roomData = docSnapshot.data() || {};
        const alreadyWhite = roomData.whiteClientId === clientId;
        const alreadyBlack = roomData.blackClientId === clientId;
        const hasOpenBlackSeat = !roomData.blackClientId;

        if (alreadyWhite || alreadyBlack) {
          joinedData = Object.assign({}, roomData, {
            roomCode: normalizedRoomCode
          });
          transaction.update(roomRef, {
            updatedAt: getServerTimestamp()
          });
          return;
        }

        if (roomData.status === ROOM_STATUSES.WAITING && hasOpenBlackSeat) {
          const updates = {
            blackClientId: clientId,
            blackName: blackName,
            status: ROOM_STATUSES.ACTIVE,
            updatedAt: getServerTimestamp()
          };
          joinedData = Object.assign({}, roomData, updates, {
            roomCode: normalizedRoomCode
          });
          transaction.update(roomRef, updates);
          return;
        }

        throw new Error("Online room is full or unavailable.");
      });

      listenToRoom(roomRef);
      return setCurrentRoomFromData(joinedData);
    }

    async function leaveRoom() {
      const roomRef = currentRoomRef;
      const snapshot = currentRoomSnapshot;

      stopRoomListener();
      currentRoomRef = null;
      currentRoomSnapshot = null;
      emitSnapshot();

      if (!roomRef || !snapshot) {
        return null;
      }

      if (snapshot.status === ROOM_STATUSES.WAITING || snapshot.status === ROOM_STATUSES.ACTIVE) {
        try {
          await roomRef.update({
            status: ROOM_STATUSES.ABANDONED,
            updatedAt: getServerTimestamp()
          });
        } catch (error) {
          console.warn("Firebase room leave failed:", error);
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

  window.IChessFirebaseOnline = {
    createFirebaseOnlineRoomAdapter: createFirebaseOnlineRoomAdapter,
    getOnlineClientId: getOnlineClientId,
    getOnlineBackendMode: getOnlineBackendMode,
    isFirebaseOnlineAvailable: isFirebaseOnlineAvailable,
    shouldUseFirebaseOnlineBackend: shouldUseFirebaseOnlineBackend
  };
})();
