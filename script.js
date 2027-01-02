console.log("script.js loaded");

let preventAccidentalZoomInstalled = false;

function installPreventAccidentalZoom() {
  if (preventAccidentalZoomInstalled || typeof window === "undefined") {
    return;
  }
  preventAccidentalZoomInstalled = true;

  window.addEventListener("wheel", function (event) {
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
    }
  }, { passive: false });

  window.addEventListener("keydown", function (event) {
    const isZoomKey = event.key === "+" || event.key === "-" || event.key === "=" || event.key === "0";
    if ((event.ctrlKey || event.metaKey) && isZoomKey) {
      event.preventDefault();
    }
  });
}

document.addEventListener("DOMContentLoaded", function () {
  installPreventAccidentalZoom();

  if (typeof Chess === "undefined") {
    console.error("chess.js is not loaded. Check the local chess.js file.");
    document.getElementById("status").textContent = "Lỗi: không tải được chess.js";
    return;
  }

  console.log("chess.js loaded");

  let game = new Chess();
  const captureRules = window.IChessCaptureRules;
  let duckDraft = null;
  const extraRules = window.IChessExtraRules;
  let chess960Preview = null;
  let chess960SetupSubmitting = false;
  const extraVisual = window.IChessExtraVisual;
  const extraCheckSound = window.IChessCheckSound;
  const extraMotion = [];
  let extraMotionId = 0;
  let extraResultTimer = null;
  let extraBotWorker = null;
  let extraBotTimeout = null;
  let extraOnlineModule;
  let extraOnlineAdapter = null;
  const extraOnlineConfig = window.IChessExtraOnlineConfig;
  const EXTRA_ACTIVE_KEY = "ichessVariants.active-8x8.v1";
  const board = document.getElementById("board");
  const duckAudio = window.IChessDuckAudio.create({
    board,
    base: new URL("assets/sounds/duck/", document.baseURI),
    setAngry: active => board.classList.toggle("duck-angry", active),
    onAngryEnd: showDuckReminder
  });
  const atomicEffects = window.IChessAtomicEffects.create(board, setPieceContent);
  let atomicVictory = null;
  const boardArea = document.querySelector(".board-area");
  const status = document.getElementById("status");
  const appTitle = document.getElementById("appTitle");
  const authorCredit = document.getElementById("authorCredit");
  const resetButton = document.getElementById("resetButton");
  const undoButton = document.getElementById("undoButton");
  const redoButton = document.getElementById("redoButton");
  const flipButton = document.getElementById("flipButton");
  const soundButton = document.getElementById("soundButton");
  const legalMovesButton = document.getElementById("legalMovesButton");
  const premoveButton = document.getElementById("premoveButton");
  const notationButton = document.getElementById("notationButton");
  const languageButton = document.getElementById("languageButton");
  const themeButton = document.getElementById("themeButton");
  const onlineResignButton = document.getElementById("onlineResignButton");
  const onlineTableInfoButton = document.getElementById("onlineTableInfoButton");
  const onlineDrawButton = document.getElementById("onlineDrawButton");
  const onlineLeaveButton = document.getElementById("onlineLeaveButton");
  const clearSavedMainGameButton = document.getElementById("clearSavedMainGameButton");
  const modeSelect = document.getElementById("modeSelect");
  const chessTypeSelect = document.getElementById("chessTypeSelect");
  const variantSelect = document.getElementById("variantSelect");
  const chess960SetupField = document.getElementById("chess960SetupField");
  const chess960SetupMode = document.getElementById("chess960SetupMode");
  const chess960Shuffle = document.getElementById("chess960Shuffle");
  const chess960Id = document.getElementById("chess960Id");
  const chess960ApplyId = document.getElementById("chess960ApplyId");
  const chess960Phone = matchMedia("(max-width: 760px)");
  const chess960MobileSlot = document.createElement("div");
  chess960MobileSlot.id = "chess960MobileSetupSlot";
  chess960MobileSlot.hidden = true;
  boardArea.querySelector(".board-frame").before(chess960MobileSlot);
  let chess960IdMessage = null;
  const twinModeSelect = document.getElementById("twinKingsModeSelect");
  const twinColorSelect = document.getElementById("twinKingsColorSelect");
  const variantNotice = document.getElementById("variantNotice");
  const fourParams = new URLSearchParams(location.search);
  const fourRoom = fourParams.get("4pcRoom");
  const fourOnlineConfig = window.IChessFourPlayerOnlineConfig;
  let fourInvite = fourOnlineConfig?.enabled && /^[0-9]{6}$/.test(fourRoom ?? "") ? fourRoom : null;
  const fourPlayerQa = Boolean(window.IChessFourPlayerRelease || (["localhost", "127.0.0.1", "[::1]"].includes(location.hostname) &&
    (fourParams.get("4pc") === "1" || fourInvite)));
  const FOUR_PLAYER_ACTIVE_KEY = "ichessVariants.four-player.active.v1";
  let fourPlayerUi;
  if (fourPlayerQa) variantSelect.add(new Option("Cờ vua 4 người", "four-player"));
  const threePlayerLocal = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
  const threePlayerConfig = window.IChessThreePlayerOnline;
  const threePlayerReleased = threePlayerConfig?.released === true;
  const threePlayerAvailable = threePlayerLocal || threePlayerReleased;
  const threePlayerPreview = threePlayerAvailable && fourParams.get("3pc") === "1";
  if (threePlayerAvailable) variantSelect.add(new Option("Cờ Vua 3 Người", "three-player"));
  let threePlayerBadge;
  let twinKingsUi;
  let twinOnlineUi;
  let parseOnlineLocator;
  let standardRouting = false;
  let twinKingsActive = false;
  let appliedTwinDraft = null;
  let variantLoading = false;
  let variantRestoring = false;
  let variantRequest = 0;
  let variantMessage = null;
  let standardSettingsPending = false;
  let pendingOnlineEntries = 0;
  const playerColorSelect = document.getElementById("playerColorSelect");
  const botDifficultySelect = document.getElementById("botDifficultySelect");
  const controlsPanel = document.querySelector(".controls");
  const sidePanel = document.querySelector(".side-panel");
  const applySettingsButton = document.getElementById("applySettingsButton");
  const onlineEntryPanel = document.getElementById("onlineEntryPanel");
  const onlineEntryTitle = document.getElementById("onlineEntryTitle");
  const onlineCreateRoomButton = document.getElementById("onlineCreateRoomButton");
  const onlineShowJoinButton = document.getElementById("onlineShowJoinButton");
  const onlineTimeControlPanel = document.getElementById("onlineTimeControlPanel");
  const onlineTimeControlTitle = document.getElementById("onlineTimeControlTitle");
  const onlineTimePresetSelect = document.getElementById("onlineTimePresetSelect");
  const onlineCustomTimePanel = document.getElementById("onlineCustomTimePanel");
  const onlineCustomTypeLabel = document.getElementById("onlineCustomTypeLabel");
  const onlineCustomTypeSelect = document.getElementById("onlineCustomTypeSelect");
  const onlineMainTimeLabel = document.getElementById("onlineMainTimeLabel");
  const onlineMainTimeSlider = document.getElementById("onlineMainTimeSlider");
  const onlineBonusTimeField = document.getElementById("onlineBonusTimeField");
  const onlineBonusTimeLabel = document.getElementById("onlineBonusTimeLabel");
  const onlineBonusTimeSlider = document.getElementById("onlineBonusTimeSlider");
  const onlineDelayTimeField = document.getElementById("onlineDelayTimeField");
  const onlineDelayTimeLabel = document.getElementById("onlineDelayTimeLabel");
  const onlineDelayTimeSlider = document.getElementById("onlineDelayTimeSlider");
  const onlineEntryMessage = document.getElementById("onlineEntryMessage");
  const onlineJoinPanel = document.getElementById("onlineJoinPanel");
  const onlineJoinCodeLabel = document.getElementById("onlineJoinCodeLabel");
  const onlineJoinCodeInput = document.getElementById("onlineJoinCodeInput");
  const onlinePasteCodeButton = document.getElementById("onlinePasteCodeButton");
  const onlineDeleteDigitButton = document.getElementById("onlineDeleteDigitButton");
  const onlineClearCodeButton = document.getElementById("onlineClearCodeButton");
  const onlineJoinRoomButton = document.getElementById("onlineJoinRoomButton");
  const onlineJoinBackButton = document.getElementById("onlineJoinBackButton");
  const modeLabel = document.getElementById("modeLabel");
  const playerLabel = document.getElementById("playerLabel");
  const botLabel = document.getElementById("botLabel");
  const playerColorGroup = playerLabel ? playerLabel.closest("label") : null;
  const botDifficultyGroup = botLabel ? botLabel.closest("label") : null;
  const reviewToolLink = document.getElementById("reviewToolLink");
  const movesTitle = document.getElementById("movesTitle");
  const copyHistoryButton = document.getElementById("copyHistoryButton");
  const twinKingsCopyHistoryButton = document.getElementById("twinKingsCopyHistoryButton");
  const moveHistory = document.getElementById("moveHistory");
  const moveHistoryScroll = document.getElementById("moveHistoryScroll");
  const materialAdvantage = document.getElementById("materialAdvantage");
  const materialAdvantageLabel = document.getElementById("materialAdvantageLabel");
  const materialAdvantageValue = document.getElementById("materialAdvantageValue");
  let embedMaterialStrip = null;
  let embedMaterialStripLabel = null;
  let embedMaterialStripValue = null;
  let embedFullVersionLink = null;
  const promotionModal = document.getElementById("promotionModal");
  const promotionPicker = document.getElementById("promotionPicker");
  const gameOverOverlay = document.getElementById("gameOverOverlay");
  const duckAudioSummary = document.getElementById("duckAudioSummary");
  const gameOverTitle = document.getElementById("gameOverTitle");
  const gameOverReason = document.getElementById("gameOverReason");
  const newGameOverlayButton = document.getElementById("newGameOverlayButton");
  const reviewGameButton = document.getElementById("reviewGameButton");
  const replayBanner = document.getElementById("replayBanner");
  const replayLabel = document.getElementById("replayLabel");
  const returnToCurrentButton = document.getElementById("returnToCurrentButton");
  const historySlotPanel = document.getElementById("historySlotPanel");
  const gameHistoryButton = document.getElementById("gameHistoryButton");
  const gameHistoryTitle = document.getElementById("gameHistoryTitle");
  const gameHistorySubtitle = document.getElementById("gameHistorySubtitle");
  const gameHistoryModal = document.getElementById("gameHistoryModal");
  const gameHistoryModalTitle = document.getElementById("gameHistoryModalTitle");
  const gameHistoryProfileLabel = document.getElementById("gameHistoryProfileLabel");
  const gameHistoryProfileSelect = document.getElementById("gameHistoryProfileSelect");
  const addProfileButton = document.getElementById("addProfileButton");
  const renameProfileButton = document.getElementById("renameProfileButton");
  const deleteProfileButton = document.getElementById("deleteProfileButton");
  const gameHistoryCloseButton = document.getElementById("gameHistoryCloseButton");
  const gameHistoryList = document.getElementById("gameHistoryList");
  const gameHistoryClearAllButton = document.getElementById("gameHistoryClearAllButton");
  const rankCoordinates = document.getElementById("rankCoordinates");
  const fileCoordinates = document.getElementById("fileCoordinates");
  const onlineRoomModal = document.getElementById("onlineRoomModal");
  const onlineRoomModalTitle = document.getElementById("onlineRoomModalTitle");
  const onlineRoomHeaderCloseButton = document.getElementById("onlineRoomHeaderCloseButton");
  const onlineRoomCodeLabel = document.getElementById("onlineRoomCodeLabel");
  const onlineRoomCodeValue = document.getElementById("onlineRoomCodeValue");
  const onlineWhiteLabel = document.getElementById("onlineWhiteLabel");
  const onlineWhiteValue = document.getElementById("onlineWhiteValue");
  const onlineBlackLabel = document.getElementById("onlineBlackLabel");
  const onlineBlackValue = document.getElementById("onlineBlackValue");
  const onlineTimeLabel = document.getElementById("onlineTimeLabel");
  const onlineTimeValue = document.getElementById("onlineTimeValue");
  const onlineTimeEditModal = document.getElementById("onlineTimeEditModal");
  const onlineTimeEditHeaderCloseButton = document.getElementById("onlineTimeEditHeaderCloseButton");
  const onlineTimeEditCurrentValue = document.getElementById("onlineTimeEditCurrentValue");
  const onlineRoomTimeControlPanel = document.getElementById("onlineRoomTimeControlPanel");
  const onlineRoomTimeControlTitle = document.getElementById("onlineRoomTimeControlTitle");
  const onlineRoomTimeEditButton = document.getElementById("onlineRoomTimeEditButton");
  const onlineRoomTimePresetSelect = document.getElementById("onlineRoomTimePresetSelect");
  const onlineRoomCustomTimePanel = document.getElementById("onlineRoomCustomTimePanel");
  const onlineRoomCustomTimeTitle = document.getElementById("onlineRoomCustomTimeTitle");
  const onlineRoomCustomTypeLabel = document.getElementById("onlineRoomCustomTypeLabel");
  const onlineRoomCustomTypeSelect = document.getElementById("onlineRoomCustomTypeSelect");
  const onlineRoomMainTimeLabel = document.getElementById("onlineRoomMainTimeLabel");
  const onlineRoomMainTimeSlider = document.getElementById("onlineRoomMainTimeSlider");
  const onlineRoomBonusTimeField = document.getElementById("onlineRoomBonusTimeField");
  const onlineRoomBonusTimeLabel = document.getElementById("onlineRoomBonusTimeLabel");
  const onlineRoomBonusTimeSlider = document.getElementById("onlineRoomBonusTimeSlider");
  const onlineRoomDelayTimeField = document.getElementById("onlineRoomDelayTimeField");
  const onlineRoomDelayTimeLabel = document.getElementById("onlineRoomDelayTimeLabel");
  const onlineRoomDelayTimeSlider = document.getElementById("onlineRoomDelayTimeSlider");
  const onlineRoomTimeApplyButton = document.getElementById("onlineRoomTimeApplyButton");
  const onlineRoomTimeCancelButton = document.getElementById("onlineRoomTimeCancelButton");
  const onlineRoomTimeControlNote = document.getElementById("onlineRoomTimeControlNote");
  const onlineTimeProposalPanel = document.getElementById("onlineTimeProposalPanel");
  const onlineTimeProposalTitle = document.getElementById("onlineTimeProposalTitle");
  const onlineTimeProposalText = document.getElementById("onlineTimeProposalText");
  const onlineTimeProposalCountdown = document.getElementById("onlineTimeProposalCountdown");
  const onlineTimeProposalActions = document.getElementById("onlineTimeProposalActions");
  const onlineTimeProposalAcceptButton = document.getElementById("onlineTimeProposalAcceptButton");
  const onlineTimeProposalDeclineButton = document.getElementById("onlineTimeProposalDeclineButton");
  const onlineStatusLabel = document.getElementById("onlineStatusLabel");
  const onlineStatusValue = document.getElementById("onlineStatusValue");
  const onlineBoardTopPlayer = document.getElementById("onlineBoardTopPlayer");
  const onlineBoardBottomPlayer = document.getElementById("onlineBoardBottomPlayer");
  const onlineDrawOfferPanel = document.getElementById("onlineDrawOfferPanel");
  const onlineDrawOfferText = document.getElementById("onlineDrawOfferText");
  const onlineDrawAcceptButton = document.getElementById("onlineDrawAcceptButton");
  const onlineDrawDeclineButton = document.getElementById("onlineDrawDeclineButton");
  const onlineRematchOfferPanel = document.getElementById("onlineRematchOfferPanel");
  const onlineRematchOfferText = document.getElementById("onlineRematchOfferText");
  const onlineRematchAcceptButton = document.getElementById("onlineRematchAcceptButton");
  const onlineRematchDeclineButton = document.getElementById("onlineRematchDeclineButton");
  const onlineCopyCodeButton = document.getElementById("onlineCopyCodeButton");
  const onlineInviteLinkButton = document.getElementById("onlineInviteLinkButton");
  const onlineSwitchSeatButton = document.getElementById("onlineSwitchSeatButton");
  const onlineReadyButton = document.getElementById("onlineReadyButton");
  const onlineRoomCloseButton = document.getElementById("onlineRoomCloseButton");
  let onlineRoomReturnFocus = null;
  const onlineModalLeaveButton = document.getElementById("onlineModalLeaveButton");
  const DEBUG_CLICK_TO_MOVE = false;
  let boardThemeButton = null;
  let boardThemePanel = null;
  let boardThemeTitle = null;
  let boardThemeLabel = null;
  let boardThemeSelect = null;
  let boardThemeAnchor = null;
  let settingsPopoverAnchor = null;
  let settingsPopoverButton = null;
  let settingsPopoverPanel = null;
  let customBackgroundAnchor = null;
  let customBackgroundButton = null;
  let customBackgroundPanel = null;
  let customBackgroundTitle = null;
  let customBackgroundChooseButton = null;
  let customBackgroundRemoveButton = null;
  let customBackgroundNote = null;
  let customBackgroundInput = null;

  let selectedSquare = null;
  let legalMoves = [];
  let lastMove = null;
  let premove = null;
  let premoveSource = null;
  let pointerStart = null;
  let draggedPiece = null;
  let dragFromSquare = null;
  let dragGhostElement = null;
  let isDragging = false;
  let dragPointerId = null;
  let rightClickCanceledDrag = false;
  let suppressNextClick = false;
  let temporaryStatusMessage = null;
  let temporaryStatusTimer = null;
  let duckReminderTimer = null;
  let pendingPromotion = null;
  let redoStack = [];
  let notationLocale = "EN";
  let legalMovesEnabled = true;
  let turtle3LegalMovesEnabled = false;
  let soundEnabled = true;
  let onlinePremoveEnabled = loadOnlinePremovePreference();
  let customBackgroundObjectUrl = "";
  let boardFlipped = false;
  let currentMode = "local";
  let playerColor = "w";
  let botDifficulty = "random";
  let botTimer = null;
  let isBotThinking = false;
  let botThinkToken = 0;
  let bee3Worker = null;
  let bee3WorkerAvailable = typeof Worker !== "undefined";
  let bee3WorkerFallbackLogged = false;
  let bee3RequestId = 0;
  let pendingBee3RequestId = null;
  let pendingBee3Fen = null;
  let pendingBee3BotColor = null;
  let language = loadLanguage();
  notationLocale = language === "vi" ? "VI" : "EN";
  let theme = loadTheme();
  let boardTheme = "classic";
  let pieceTheme = "iChess";
  let turtleGameOver = false;
  let turtleWinner = null;
  let turtleMoveHistory = [];
  let turtleRedoStack = [];
  let undoCount = 0;
  let undoDebtCount = 0;
  let applySettingsPending = false;
  let lastBotMove = null;
  let turtleEndStatusKey = "turtleKingLost";
  let turtleEndStatusParams = {};
  let awaitingTurtleLastResistance = false;
  let turtleLastResistanceState = null;
  let awaitingTurtleKingCapture = false;
  let turtleKingCaptureState = null;
  let turtle2LeftKingCount = 0;
  let turtle2WarningHistory = [];
  let turtle2WarningRedoStack = [];
  let turtle2KingCaptureEnabled = false;
  let turtle2PenaltyGameOver = false;
  let turtle2ActiveWarningKey = null;
  let turtle2WarningKingSquare = null;
  let turtle2PenaltyKingSquare = null;
  let turtle2WarningFlashTimer = null;
  let isReplayMode = false;
  let replayPly = null;
  let replayGame = null;
  let gameOverReviewDismissed = false;
  let isRestoringMainGameSession = false;
  let mainGameSaveTimer = null;
  let savedCurrentGameHistoryId = null;
  let mainGameHistoryId = null;
  const ONLINE_RESTORE_ROOM_CODE_STORAGE_KEY = "ichessOnlineRoomCode";
  const ONLINE_MOCK_DEFAULT_TIME_LABEL = "Không giới hạn";
  const ONLINE_DEFAULT_TIME_CONTROL = Object.freeze({
    preset: "15+10",
    type: "increment",
    baseMinutes: 15,
    incrementSeconds: 10,
    delaySeconds: 0
  });
  const ONLINE_TIME_PRESETS = Object.freeze({
    "10+0": { preset: "10+0", type: "increment", baseMinutes: 10, incrementSeconds: 0, delaySeconds: 0 },
    "10+5": { preset: "10+5", type: "increment", baseMinutes: 10, incrementSeconds: 5, delaySeconds: 0 },
    "15+10": ONLINE_DEFAULT_TIME_CONTROL,
    "30+0": { preset: "30+0", type: "increment", baseMinutes: 30, incrementSeconds: 0, delaySeconds: 0 },
    "30+20": { preset: "30+20", type: "increment", baseMinutes: 30, incrementSeconds: 20, delaySeconds: 0 },
    "move-60s": { preset: "move-60s", type: "delay", baseMinutes: 0, incrementSeconds: 0, delaySeconds: 60 }
  });
  const ONLINE_ROOM_STATUSES = Object.freeze({
    IDLE: "idle",
    WAITING: "waiting",
    JOINED: "joined",
    LEFT: "left"
  });
  let currentOnlineRoomAdapter = null;
  let lastOnlineGameStartedState = null;
  let onlineRoomAutoClosedForStarted = false;
  let onlineMoveSubmitLocked = false;
  let onlineMoveNotice = null;
  window.addEventListener("pagehide", function () { resetOnlineMoveNotice(); });
  let onlineBoardAutoFlipKey = null;
  let onlineFinishedOverlayKey = null;
  let onlineResignConfirmPending = false;
  let onlineResignSubmitting = false;
  let onlineResignConfirmTimer = null;
  let onlineLeaveConfirmPending = false;
  let onlineLeaveConfirmTimer = null;
  let onlineDrawDeclinedNoticeKey = null;
  let onlineOfferBusy = false;
  const onlineBackendPanel = document.getElementById("onlineBackendStatusPanel");
  const onlineBackendText = document.getElementById("onlineBackendStatusText");
  const onlineBackendHint = document.getElementById("onlineBackendStatusHint");
  const onlineBackendRetry = document.getElementById("onlineBackendRetryButton");
  let onlineOfferRenderTimer = null;
  let onlineCanonicalGameKey = null;
  const onlineOfferNoticeKeys = new Set();
  const onlineTakebackPanel = document.getElementById("onlineTakebackOfferPanel");
  const onlineTakebackText = document.getElementById("onlineTakebackOfferText");
  const onlineTakebackHint = document.getElementById("onlineTakebackOfferHint");
  const onlineTakebackAccept = document.getElementById("onlineTakebackAcceptButton");
  const onlineTakebackDecline = document.getElementById("onlineTakebackDeclineButton");
  const onlineTakebackCancel = document.getElementById("onlineTakebackCancelButton");
  const onlineDrawCancel = document.getElementById("onlineDrawCancelButton");
  let onlineRematchDeclinedNoticeKey = null;
  let onlineRoomGameKey = null;
  let onlineRoomInfoAttention = false;
  let lastOnlineRoomInfoSignature = null;
  let lastOnlineRoomInfoSnapshot = null;
  let onlineJoinSubmitting = false;
  let onlinePremove = null;
  let onlinePremoveSource = null;
  let onlinePremoveSubmitting = false;
  let onlineLastCustomTimeType = "none";
  let onlineRoomLastCustomTimeType = "none";
  let onlineRoomTimeControlSyncedKey = null;
  let onlineRoomTimeEditorOpen = false;
  let onlineRoomTimeSubmitting = false;
  let onlineTimeProposalTimer = null;
  let onlineTimeProposalClearing = false;
  let onlineClockRenderTimer = null;

  function isEmbedMode() {
    try {
      return new URLSearchParams(window.location.search).get("embed") === "1";
    } catch (error) {
      return false;
    }
  }

  function applyEmbedMode() {
    document.body.classList.toggle("embed-mode", isEmbedMode());
    updateEmbedFullVersionLink();
  }
  let onlineTimeoutSubmitting = false;
  const MOVE_SOURCES = {
    LOCAL_HUMAN: "local-human",
    BOT: "bot",
    REMOTE_OPPONENT: "remote-opponent",
    REDO: "redo",
    RESTORE: "restore",
    SYSTEM: "system"
  };
  const SOUND_ASSETS = {
    click: "assets/sounds/click.mp3",
    move: "assets/sounds/move.mp3",
    capture: "assets/sounds/capture.mp3",
    confirmation: "assets/sounds/confirmation.mp3"
  };
  const ATOMIC_SOUND_ASSETS = {
    atomicBlast: "assets/sounds/atomic/blast.wav?v=r3",
    atomicKingBlast: "assets/sounds/atomic/king-blast.wav?v=r3"
  };
  const gameSoundPlayers = {};

  const annotations = window.IChessBoardAnnotations.create({
    board, columns: 8,
    positionOf: square => /^[a-h][1-8]$/.test(square) ? squareToDisplay(square) : null
  });
  const boardNoteTools = window.IChessBoardAnnotations.mountTools({
    board, host: boardArea, annotations, language: () => language, kind: "standard"
  });

  const pieces = {
    wp: "♙",
    wr: "♖",
    wn: "♘",
    wb: "♗",
    wq: "♕",
    wk: "♔",
    bp: "♟",
    br: "♜",
    bn: "♞",
    bb: "♝",
    bq: "♛",
    bk: "♚"
  };

  Object.assign(pieces, {
    wp: "\u265f",
    wr: "\u265c",
    wn: "\u265e",
    wb: "\u265d",
    wq: "\u265b",
    wk: "\u265a"
  });

  const promotionOptions = [
    { piece: "q", labelKey: "queen" },
    { piece: "r", labelKey: "rook" },
    { piece: "b", labelKey: "bishop" },
    { piece: "n", labelKey: "knight" }
  ];

  const pieceValues = {
    p: 1,
    n: 3,
    b: 3,
    r: 5,
    q: 9,
    k: 0
  };

  const initialMaterialCounts = {
    p: 8,
    n: 2,
    b: 2,
    r: 2,
    q: 1
  };

  const materialPieceOrder = ["q", "r", "b", "n", "p"];
  const materialSymbols = {
    w: {
      p: "♙",
      n: "♘",
      b: "♗",
      r: "♖",
      q: "♕"
    },
    b: {
      p: "♟",
      n: "♞",
      b: "♝",
      r: "♜",
      q: "♛"
    }
  };

  const BOARD_THEME_STORAGE_KEY = "ichessBoardTheme";
  const PIECE_THEME_STORAGE_KEY = "ichessPieceTheme";
  const CUSTOM_BACKGROUND_IMAGE_STORAGE_KEY = "ichessCustomBackgroundImage";
  const CUSTOM_BACKGROUND_ENABLED_STORAGE_KEY = "ichessCustomBackgroundEnabled";
  const CUSTOM_BACKGROUND_DB_NAME = "ichess-custom-background-db";
  const CUSTOM_BACKGROUND_DB_VERSION = 1;
  const CUSTOM_BACKGROUND_STORE_NAME = "backgrounds";
  const CUSTOM_BACKGROUND_RECORD_KEY = "main";
  const CUSTOM_BACKGROUND_MAX_BYTES = 15 * 1024 * 1024;
  const CUSTOM_BACKGROUND_MAX_EDGE = 2560;
  const CUSTOM_BACKGROUND_SUPPORTED_TYPES = ["image/jpeg", "image/png", "image/webp"];
  const MAIN_GAME_STORAGE_KEY = "ichessMainGame.v1";
  const MAIN_GAME_STORAGE_VERSION = 1;
  const MAIN_GAME_HISTORY_STORAGE_KEY = "ichessGameHistory.v1";
  const MAIN_GAME_HISTORY_LIMIT = 50;
  const PLAYER_PROFILES_STORAGE_KEY = "ichessPlayerProfiles.v1";
  const CURRENT_PROFILE_STORAGE_KEY = "ichessCurrentProfile.v1";
  const REPLAY_HISTORY_HANDOFF_KEY = "ichessReplayHandoff.v1";
  const BOARD_THEMES = {
    classic: {
      boardLight: "#eed7ad",
      boardDark: "#b88761",
      pieceWhite: "#f0ece2",
      pieceBlack: "#172033",
      pieceOutline: "rgba(0, 0, 0, 0.82)",
      whitePieceStroke: "rgba(0, 0, 0, 0.9)",
      blackPieceStroke: "rgba(255, 255, 255, 0.12)",
      whitePieceShadow: "0 1px 0 rgba(0, 0, 0, 0.62), 0 1px 1px rgba(0, 0, 0, 0.35)",
      blackPieceShadow: "0 1px 0 rgba(255, 255, 255, 0.08), 0 1px 1px rgba(0, 0, 0, 0.28)",
      selectedSquare: "#d89a1e",
      legalMove: "rgba(217, 138, 38, 0.64)",
      legalCapture: "rgba(185, 28, 28, 0.78)",
      lastMove: "rgba(216, 154, 30, 0.72)",
      annotationColor: "rgba(87, 200, 77, 0.84)",
      analysisArrow: "#57c84d",
      analysisCircle: "#57c84d"
    },
    ocean: {
      boardLight: "#cfe2f3",
      boardDark: "#456fd0",
      pieceWhite: "#eef2ec",
      pieceBlack: "#18283e",
      pieceOutline: "rgba(0, 0, 0, 0.8)",
      whitePieceStroke: "rgba(0, 0, 0, 0.9)",
      blackPieceStroke: "rgba(255, 255, 255, 0.14)",
      whitePieceShadow: "0 1px 0 rgba(0, 0, 0, 0.60), 0 1px 1px rgba(0, 0, 0, 0.34)",
      blackPieceShadow: "0 1px 0 rgba(255, 255, 255, 0.09), 0 1px 1px rgba(0, 0, 0, 0.24)",
      selectedSquare: "#25b7c9",
      legalMove: "rgba(39, 191, 209, 0.66)",
      legalCapture: "rgba(190, 18, 60, 0.78)",
      lastMove: "rgba(37, 183, 201, 0.68)",
      annotationColor: "rgba(255, 90, 95, 0.84)",
      analysisArrow: "#ff5a5f",
      analysisCircle: "#ff5a5f"
    },
    forest: {
      boardLight: "#d8f0ab",
      boardDark: "#527d27",
      pieceWhite: "#f0f1e6",
      pieceBlack: "#1b2d3d",
      pieceOutline: "rgba(0, 0, 0, 0.82)",
      whitePieceStroke: "rgba(0, 0, 0, 0.9)",
      blackPieceStroke: "rgba(255, 255, 255, 0.16)",
      whitePieceShadow: "0 1px 0 rgba(0, 0, 0, 0.62), 0 1px 1px rgba(0, 0, 0, 0.35)",
      blackPieceShadow: "0 1px 0 rgba(255, 255, 255, 0.10), 0 1px 1px rgba(0, 0, 0, 0.24)",
      selectedSquare: "#33aa55",
      legalMove: "rgba(49, 182, 91, 0.66)",
      legalCapture: "rgba(185, 28, 28, 0.78)",
      lastMove: "rgba(51, 170, 85, 0.68)",
      annotationColor: "rgba(245, 166, 35, 0.86)",
      analysisArrow: "#f5a623",
      analysisCircle: "#f5a623"
    },
    rose: {
      boardLight: "#efd1dc",
      boardDark: "#a84a65",
      pieceWhite: "#e6d6dc",
      pieceBlack: "#1d2333",
      pieceOutline: "rgba(0, 0, 0, 0.78)",
      whitePieceStroke: "rgba(0, 0, 0, 0.88)",
      blackPieceStroke: "rgba(255, 255, 255, 0.12)",
      whitePieceShadow: "0 1px 0 rgba(0, 0, 0, 0.55), 0 1px 1px rgba(0, 0, 0, 0.28)",
      blackPieceShadow: "0 1px 0 rgba(255, 255, 255, 0.08), 0 1px 1px rgba(0, 0, 0, 0.24)",
      selectedSquare: "#d94c75",
      legalMove: "rgba(219, 82, 122, 0.64)",
      legalCapture: "rgba(159, 18, 57, 0.8)",
      lastMove: "rgba(217, 76, 117, 0.66)",
      annotationColor: "rgba(34, 199, 232, 0.86)",
      analysisArrow: "#22c7e8",
      analysisCircle: "#22c7e8"
    },
    darkWood: {
      boardLight: "#d5b07a",
      boardDark: "#6b452a",
      pieceWhite: "#e7dcc9",
      pieceBlack: "#161616",
      pieceOutline: "rgba(0, 0, 0, 0.88)",
      whitePieceStroke: "rgba(0, 0, 0, 0.9)",
      blackPieceStroke: "rgba(255, 255, 255, 0.10)",
      whitePieceShadow: "0 1px 0 rgba(0, 0, 0, 0.24), 0 0 1px rgba(0, 0, 0, 0.22)",
      blackPieceShadow: "0 1px 0 rgba(255, 255, 255, 0.10), 0 1px 1px rgba(0, 0, 0, 0.18)",
      selectedSquare: "#d08619",
      legalMove: "rgba(213, 138, 27, 0.66)",
      legalCapture: "rgba(153, 27, 27, 0.8)",
      lastMove: "rgba(208, 134, 25, 0.68)",
      annotationColor: "rgba(76, 201, 240, 0.88)",
      analysisArrow: "#4CC9F0",
      analysisCircle: "#4CC9F0"
    },
    iChessRed: {
      boardLight: "#F8E8D0",
      boardDark: "#A83246",
      boardBorder: "#5D625E",
      coordinateText: "#F6D6C4",
      coordinateShadow: "0 1px 1px rgba(79, 74, 69, 0.76)",
      pieceWhite: "#fff7ed",
      pieceBlack: "#151515",
      pieceOutline: "rgba(0, 0, 0, 0.84)",
      whitePieceStroke: "rgba(0, 0, 0, 0.9)",
      blackPieceStroke: "rgba(255, 255, 255, 0.12)",
      whitePieceShadow: "0 1px 0 rgba(0, 0, 0, 0.62), 0 1px 1px rgba(0, 0, 0, 0.34)",
      blackPieceShadow: "0 1px 0 rgba(255, 255, 255, 0.12), 0 1px 1px rgba(0, 0, 0, 0.24)",
      selectedSquare: "#E9B44C",
      legalMove: "rgba(246, 214, 196, 0.78)",
      legalCapture: "rgba(37, 99, 235, 0.82)",
      lastMove: "rgba(233, 180, 76, 0.70)",
      checkSquare: "#6D28D9",
      annotationColor: "rgba(246, 214, 196, 0.88)",
      analysisArrow: "#00E5FF",
      analysisCircle: "rgba(0, 229, 255, 0.82)"
    }
  };
  boardTheme = loadBoardTheme();
  const PIECE_THEMES = {
    unicode: {},
    iChess: {
      assetBase: "assets/pieces/ichess"
    }
  };
  const ICHESS_PIECE_ASSETS = {
    wk: "white-king.svg",
    wq: "white-queen.svg",
    wr: "white-rook.svg",
    wb: "white-bishop.svg",
    wn: "white-knight.svg",
    wp: "white-pawn.svg",
    bk: "black-king.svg",
    bq: "black-queen.svg",
    br: "black-rook.svg",
    bb: "black-bishop.svg",
    bn: "black-knight.svg",
    bp: "black-pawn.svg"
  };
  pieceTheme = loadPieceTheme();

  const translations = {
    vi: {
      appTitle: "Cờ Vua Truyền Cảm Hứng",
      authorCredit: "Phát triển bởi Phạm Đức Thắng · Vesper Krock",
      loading: "Đang tải...",
      checkmate: "Chiếu bí",
      check: "Chiếu",
      draw: "Hòa",
      resign: "Chịu thua",
      whiteWins: "Trắng thắng",
      blackWins: "Đen thắng",
      stalemate: "Hết nước hợp lệ",
      threefold: "Lặp thế ba lần",
      insufficient: "Không đủ lực chiếu bí",
      newGame: "Chơi ván mới",
      reviewGame: "Xem lại ván đấu",
      backToCurrent: "Trở về hiện tại",
      reviewingMove: "Đang xem lại: nước",
      reviewingPrefix: "Đang xem lại:",
      moveLabel: "nước",
      whiteSide: "Trắng",
      blackSide: "Đen",
      whiteToMove: "Lượt Trắng",
      blackToMove: "Lượt Đen",
      reset: "Chơi lại",
      undo: "Hoàn tác",
      redo: "Làm lại",
      soundOn: "Âm thanh: Bật",
      soundOff: "Âm thanh: Tắt",
      themeLight: "Giao diện: Sáng",
      themeDark: "Giao diện: Tối",
      customBackgroundTitle: "Ảnh nền",
      customBackgroundChoose: "Chọn ảnh",
      customBackgroundRemove: "Xóa ảnh nền",
      customBackgroundDeviceOnly: "Ảnh nền chỉ lưu trên thiết bị này.",
      customBackgroundTooLarge: "Ảnh quá lớn. Hãy chọn ảnh dưới 15MB.",
      customBackgroundUnsupported: "Chỉ hỗ trợ ảnh JPG, PNG hoặc WEBP.",
      customBackgroundProcessing: "Đang xử lý ảnh nền...",
      customBackgroundLoadFailed: "Không thể đọc ảnh nền.",
      customBackgroundApplied: "Đã đổi ảnh nền.",
      customBackgroundCleared: "Đã xóa ảnh nền.",
      flipBoard: "Lật bàn cờ",
      flipBoardWhite: "Góc nhìn: Trắng",
      flipBoardBlack: "Góc nhìn: Đen",
      moves: "Biên bản trận đấu",
      materialTitle: "Chênh lệch quân",
      embedMaterialTitle: "Chênh lệch quân",
      materialEqual: "Cân bằng",
      materialWhite: "Trắng +{value}",
      materialBlack: "Đen +{value}",
      materialWhiteBehind: "Trắng -{value}",
      materialBlackBehind: "Đen -{value}",
      mode: "Chế độ",
      player: "Người chơi",
      bot: "Máy",
      applySettings: "Bắt đầu / Áp dụng",
      localMode: "2 người cùng máy",
      botMode: "Người chơi vs Máy",
      turtleNewbornMode: "Turtle 1 - Sơ sinh",
      turtleStandardMode: "Turtle 1 - Thi lên lớp",
      turtle2Mode: "Turtle 2 - Thi lên lớp",
      turtle3Mode: "Turtle 3 - Thi lên lớp",
      white: "Trắng",
      black: "Đen",
      bee1Mode: "Bee 1 - Thi lên lớp",
      bee3Mode: "Bee 3 - Boss cuối",
      onlineMode: "Online",
      onlineTimeControlTitle: "Thời gian",
      onlineTimePresetPerMove60: "Mỗi nước 60s",
      onlineTimePresetCustom: "Tùy chỉnh",
      onlineCustomTimeTitle: "Tùy chỉnh thời gian",
      onlineCustomType: "Kiểu",
      onlineChangeShort: "Đổi",
      onlineCancel: "Hủy",
      onlineNoBonus: "Không cộng",
      onlineBonus: "Cộng giây",
      onlineDelay: "Delay",
      onlineMinutesValue: "{value} phút",
      onlineSecondsBonusValue: "+{value} giây",
      onlineSecondsDelayValue: "Delay {value} giây",
      onlineDelayWithBaseLabel: "{minutes} phút + delay {seconds}s",
      onlineChangeTime: "Đổi thời gian",
      onlineCurrentTime: "Thời gian hiện tại: {time}",
      onlineConfirmTimeChange: "Xác nhận",
      onlineTimeProposalTitle: "Đề xuất đổi thời gian",
      onlineTimeProposalAccept: "Đồng ý",
      onlineTimeProposalDecline: "Từ chối",
      onlineTimeProposalExpired: "Hết hạn",
      onlineOpponentTimeProposal: "Đối thủ muốn đổi thời gian thành {time}",
      onlineOwnTimeProposal: "Bạn đã đề xuất đổi thời gian thành {time}",
      onlineTimeProposalCountdown: "Còn {seconds} giây để phản hồi",
      onlineTimeChangeBlocked: "Không thể đổi thời gian khi ván đang diễn ra.",
      onlineActiveGameGuard: "Ván online đang diễn ra, hãy kết thúc ván trước.",
      onlineRoomModeGuard: "Bạn đang ở trong phòng online. Hãy rời bàn trước khi đổi chế độ.",
      onlineRoomCreateGuard: "Bạn đang ở trong phòng online. Hãy rời bàn trước khi tạo bàn mới.",
      onlineRoomControlsGuardTitle: "Rời bàn trước khi đổi chế độ",
      onlineTimeControlUpdated: "Đã đổi thời gian.",
      onlineTimeControlProposed: "Đã đề xuất đổi thời gian.",
      onlineTimeProposalDeclined: "Đã từ chối đổi thời gian.",
      onlineTimeout: "Hết giờ",
      onlineWonOnTime: "Thắng do đối thủ hết giờ",
      onlineLostOnTime: "Thua do hết giờ",
      timeout: "Hết giờ",
      onlineEntryTitle: "Chơi online",
      onlineCreateRoom: "Tạo bàn",
      onlineEnterCode: "Nhập mã",
      onlineJoinRoom: "Vào bàn",
      onlineJoinBack: "Quay lại",
      onlineJoinCode: "Mã bàn",
      onlinePasteCode: "Dán",
      onlineDeleteDigit: "Xóa",
      onlineClearCode: "Xóa hết",
      onlineJoinCodeInvalid: "Hãy nhập mã bàn gồm 6 số.",
      onlineJoinAmbiguous: "Mã này trùng giữa hai phòng. Hãy dùng link mời hoặc thêm tiền tố STD- hay TK-.",
      onlineJoinTwinConfirm: "Đây là phòng Song Vương. Bạn muốn mở phòng này?",
      onlinePasteCodeEmpty: "Clipboard không có mã số phù hợp.",
      onlinePasteCodeUnavailable: "Trình duyệt chưa cho phép dán mã.",
      onlineEntryStatus: "Chọn Tạo bàn hoặc Vào bàn để bắt đầu chơi online.",
      onlineJoinSubmitting: "Đang vào bàn...",
      onlineJoinFailed: "Không thể vào phòng này.",
      onlineJoinFull: "Phòng đã đầy.",
      onlineJoinClosed: "Phòng đã đóng.",
      onlineJoinNotFound: "Phòng không tồn tại hoặc đã bị đóng.",
      onlineSupabaseMissingConfig: "Chưa cấu hình Supabase. Đang dùng online mock.",
      onlineSupabaseMissingSdk: "Supabase SDK chưa tải được. Đang dùng online mock.",
      onlineSupabaseModeOff: "Supabase chưa được bật. Đang dùng online mock.",
      onlineTableInfo: "Thông tin bàn",
      onlineTableInfoAlert: "Thông tin bàn (!)",
      onlineRoomClose: "Đóng",
      onlineOpponentLeft: "Đối thủ đã rời bàn.",
      onlineInviteJoinFailed: "Không thể vào phòng từ link mời.",
      onlineRoomCode: "Mã bàn",
      onlineWhite: "Trắng:",
      onlineWhiteBoard: "Trắng",
      onlineBlack: "Đen:",
      onlineBlackBoard: "Đen",
      onlineTime: "Thời gian:",
      onlineStatus: "Trạng thái:",
      onlineAnonymous: "Ẩn danh",
      onlineWaitingSeat: "Đang chờ...",
      onlineUnlimited: "Không giới hạn",
      onlineWaitingStatus: "Đang chờ người chơi vào bàn...",
      onlineJoinedStatus: "Đã vào bàn",
      onlineLeftStatus: "Đã rời bàn",
      onlineCopyCode: "Sao chép mã",
      onlineInviteLink: "Link mời",
      onlineSwitchSeat: "Đổi ghế",
      onlineSwitchSeatFailed: "Chưa thể đổi ghế.",
      onlineReady: "Sẵn sàng",
      onlineReadyDone: "Đã sẵn sàng",
      onlineNotStarted: "Chưa bắt đầu ván.",
      onlineNotYourTurn: "Chưa tới lượt bạn.",
      onlineWaitingOpponent: "Đang chờ đối thủ.",
      onlineYourTurn: "Tới lượt bạn.",
      onlineMovePending: "Đang gửi nước đi...",
      onlineMoveSlow: "Kết nối chậm, vẫn đang xác nhận nước đi...",
      onlineMoveFailed: "Có lỗi khi gửi nước đi. Kiểm tra kết nối và trạng thái bàn cờ trước khi thử lại.",
      onlinePremoveSet: "Đã đặt nước đi trước",
      onlineNotSeated: "Bạn chưa ngồi vào ghế trong bàn này.",
      onlineGameFinished: "Ván đã kết thúc.",
      onlineLeave: "Rời bàn",
      onlineLeaveConfirm: "Rời bàn?",
      onlineLeaveConfirmStatus: "Bấm Rời bàn lần nữa để xác nhận rời ván đang chơi.",
      onlineResign: "Chịu thua",
      onlineResignConfirm: "Chịu thua?",
      onlineResignConfirmStatus: "Bấm Chịu thua lần nữa để xác nhận.",
      onlineDraw: "Cầu hòa",
      onlineDrawOfferReceived: "Đối thủ đề nghị hòa",
      onlineDrawOfferSent: "Đã gửi đề nghị hòa.",
      onlineBackendSchema: "Online chưa sẵn sàng: cơ sở dữ liệu chưa cập nhật. Vui lòng thử lại sau khi quản trị viên hoàn tất cập nhật.",
      onlineBackendOffline: "Mất kết nối Online. Vị trí và đồng hồ chưa được xác nhận; vui lòng thử lại.",
      onlineBackendChecking: "Đang kiểm tra kết nối Online…",
      onlineBackendSyncing: "Đang tải vị trí đã được máy chủ xác nhận…",
      onlineBackendUnverified: "Bàn cờ đang hiển thị chưa được xác nhận. Không gửi nước đi hoặc thay đổi ván trong lúc này.",
      onlineBackendRetry: "Thử lại kết nối",
      onlineTakeback: "Xin đi lại",
      onlineTakebackSent: "Đã gửi yêu cầu xin đi lại {plies} lượt · còn {seconds}s",
      onlineTakebackReceived: "Đối thủ xin đi lại {plies} lượt · còn {seconds}s",
      onlineTakebackHint: "Bạn có thể tiếp tục đánh cờ để từ chối khi tới lượt.",
      onlineOfferCancel: "Hủy yêu cầu",
      onlineOfferDeclined: "Đối thủ đã từ chối cho đi lại",
      onlineOfferCancelled: "Yêu cầu đã được hủy.",
      onlineOfferExpired: "Yêu cầu đã hết hạn.",
      onlineOfferAccepted: "Đã đồng ý cho đi lại.",
      onlineOfferRetry: "Chưa thể thực hiện yêu cầu. Hãy chờ đồng bộ rồi thử lại.",
      onlineOfferLimit: "Bạn đã dùng hết 2 lần xin đi lại trong ván này.",
      onlineOfferCooldown: "Cần chờ đủ 60 giây giữa hai lần xin đi lại.",
      onlineOfferConflict: "Hãy xử lý yêu cầu đang chờ trước.",
      onlineTakebackAvailability: "Xin đi lại · còn {count}/2 lần · chờ {seconds}s",
      onlineOfferUnsupported: "Backend này chưa hỗ trợ xin đi lại với đối thủ.",
      onlineDrawPending: "Đã gửi cầu hòa · còn {seconds}s",
      onlineDrawReceivedTimer: "Đối thủ cầu hòa · còn {seconds}s. Có thể đánh tiếp để từ chối.",
      onlineDrawOfferDeclined: "Đối thủ đã từ chối cầu hòa",
      onlineDrawAccept: "Chấp nhận",
      onlineDrawDecline: "Từ chối",
      onlineRematch: "Tái đấu",
      onlineRematchOfferReceived: "Đối thủ muốn tái đấu",
      onlineRematchOfferSent: "Đã gửi lời mời tái đấu.",
      onlineRematchSentShort: "Đã gửi tái đấu",
      onlineRematchOfferDeclined: "Đối thủ đã từ chối tái đấu.",
      onlineRematchAccept: "Chấp nhận",
      onlineRematchDecline: "Từ chối",
      onlineRematchReady: "Ván tái đấu đã sẵn sàng.",
      onlineRematchUnavailable: "Chưa thể tái đấu.",
      drawAgreement: "Thỏa thuận hòa",
      onlineCodeCopied: "Đã sao chép mã.",
      onlineInviteCopied: "Đã sao chép link mời.",
      onlineCopyFailed: "Không sao chép được.",
      onlineUndoMock: "Yêu cầu hoàn tác online sẽ được thêm sau.",
      onlineDrawMock: "Cầu hòa online sẽ được thêm sau.",
      onlineResignMock: "Chịu thua online sẽ được thêm sau.",
      onlineLeftTable: "Đã rời bàn online.",
      bee3Thinking: "Bee 3 đang suy nghĩ...",
      copyMoves: "Copy biên bản",
      copyMovesSuccess: "Đã copy biên bản",
      copyMovesFail: "Không copy được biên bản",
      random: "Random",
      greedy: "Greedy",
      minimax: "Minimax",
      queen: "Hậu",
      rook: "Xe",
      bishop: "Tượng",
      knight: "Mã",
      notation: "Ký hiệu: {locale}",
      legalMovesOn: "Gợi ý nước: Bật",
      legalMovesOff: "Gợi ý nước: Tắt",
      premoveOn: "Premove: Bật",
      premoveOff: "Premove: Tắt",
      languageButton: "Ngôn ngữ: VI",
      invalidPremove: "Nước đi trước chưa hợp lệ",
      turtleKingLost: "Ôi mất Vua rồi :< Lần sau nhớ quan sát trước khi đi nha!",
      turtleKingCapturedByPlayer: "Tuyệt vời! Con đã quan sát tốt và ăn được Vua rồi 🎉",
      turtleKingCapturedNeutral: "{winner} đã ăn được Vua!",
      turtle2LeftKingWarning1: "Ôi, con vừa để Vua của mình vào nguy hiểm rồi!",
      turtle2LeftKingWarning2: "Cẩn thận nhé, Vua của con đang bị đe dọa rồi đó!",
      turtle2LeftKingPenalty: "Con đã bỏ Vua 3 lần. Lần này bot bắt Vua thật rồi!",
      undoCounter: "Con đã hoàn tác {count} lần rồi nhé 👀",
      chessLoadError: "Lỗi: không tải được chess.js"
    },
    en: {
      appTitle: "Inspirational Chess",
      authorCredit: "Developed by Phạm Đức Thắng · Vesper Krock",
      loading: "Loading...",
      checkmate: "Checkmate",
      check: "Check",
      draw: "Draw",
      resign: "Resignation",
      whiteWins: "White wins",
      blackWins: "Black wins",
      stalemate: "Stalemate",
      threefold: "Threefold repetition",
      insufficient: "Insufficient material",
      newGame: "New game",
      reviewGame: "Review game",
      backToCurrent: "Back to current",
      reviewingMove: "Reviewing move",
      reviewingPrefix: "Reviewing:",
      moveLabel: "move",
      whiteSide: "White",
      blackSide: "Black",
      whiteToMove: "White to move",
      blackToMove: "Black to move",
      reset: "Reset",
      undo: "Undo",
      redo: "Redo",
      soundOn: "Sound: On",
      soundOff: "Sound: Off",
      themeLight: "Theme: Light",
      themeDark: "Theme: Dark",
      customBackgroundTitle: "Background",
      customBackgroundChoose: "Choose image",
      customBackgroundRemove: "Remove background",
      customBackgroundDeviceOnly: "Background is saved only on this device.",
      customBackgroundTooLarge: "The image is too large. Please choose an image under 15MB.",
      customBackgroundUnsupported: "Only JPG, PNG, or WEBP images are supported.",
      customBackgroundProcessing: "Processing background image...",
      customBackgroundLoadFailed: "Could not read the background image.",
      customBackgroundApplied: "Background updated.",
      customBackgroundCleared: "Background removed.",
      flipBoard: "Flip Board",
      flipBoardWhite: "View: White",
      flipBoardBlack: "View: Black",
      moves: "Moves",
      materialTitle: "Material advantage",
      embedMaterialTitle: "Material",
      materialEqual: "Equal",
      materialWhite: "White +{value}",
      materialBlack: "Black +{value}",
      materialWhiteBehind: "White -{value}",
      materialBlackBehind: "Black -{value}",
      mode: "Mode",
      player: "Player",
      bot: "Bot",
      applySettings: "Start / Apply Settings",
      localMode: "Local 2 Players",
      botMode: "Player vs Bot",
      turtleNewbornMode: "Turtle 1 - Newborn",
      turtleStandardMode: "Turtle 1 - Promotion Test",
      turtle2Mode: "Turtle 2 - Promotion Test",
      turtle3Mode: "Turtle 3 - Promotion Test",
      white: "White",
      black: "Black",
      bee1Mode: "Bee 1 - Promotion Test",
      bee3Mode: "Bee 3 - Final Boss",
      onlineMode: "Online",
      onlineTimeControlTitle: "Time",
      onlineTimePresetPerMove60: "60s per move",
      onlineTimePresetCustom: "Custom",
      onlineCustomTimeTitle: "Custom time",
      onlineCustomType: "Type",
      onlineChangeShort: "Change",
      onlineCancel: "Cancel",
      onlineNoBonus: "No bonus",
      onlineBonus: "Increment",
      onlineDelay: "Delay",
      onlineMinutesValue: "{value} min",
      onlineSecondsBonusValue: "+{value} sec",
      onlineSecondsDelayValue: "Delay {value} sec",
      onlineDelayWithBaseLabel: "{minutes}m delay {seconds}s",
      onlineChangeTime: "Change time",
      onlineCurrentTime: "Current time: {time}",
      onlineConfirmTimeChange: "Confirm",
      onlineTimeProposalTitle: "Time change proposal",
      onlineTimeProposalAccept: "Accept",
      onlineTimeProposalDecline: "Decline",
      onlineTimeProposalExpired: "Expired",
      onlineOpponentTimeProposal: "Opponent wants to change time to {time}",
      onlineOwnTimeProposal: "You proposed changing time to {time}",
      onlineTimeProposalCountdown: "{seconds} seconds left to respond",
      onlineTimeChangeBlocked: "Time control cannot be changed during the game.",
      onlineActiveGameGuard: "An online game is in progress. Please finish it first.",
      onlineRoomModeGuard: "You are in an online room. Leave the table before changing mode.",
      onlineRoomCreateGuard: "You are in an online room. Leave the table before creating a new one.",
      onlineRoomControlsGuardTitle: "Leave the table before changing mode",
      onlineTimeControlUpdated: "Time control updated.",
      onlineTimeControlProposed: "Time change proposed.",
      onlineTimeProposalDeclined: "Time change declined.",
      onlineTimeout: "Timeout",
      onlineWonOnTime: "Won on time",
      onlineLostOnTime: "Lost on time",
      timeout: "Timeout",
      onlineEntryTitle: "Play online",
      onlineCreateRoom: "Create table",
      onlineEnterCode: "Enter code",
      onlineJoinRoom: "Join table",
      onlineJoinBack: "Back",
      onlineJoinCode: "Room code",
      onlinePasteCode: "Paste",
      onlineDeleteDigit: "Delete",
      onlineClearCode: "Clear",
      onlineJoinCodeInvalid: "Enter a 6-digit room code.",
      onlineJoinAmbiguous: "This code matches two rooms. Use the invite link or add STD- or TK-.",
      onlineJoinTwinConfirm: "This is a Twin Kings room. Open it?",
      onlinePasteCodeEmpty: "Clipboard does not contain a usable code.",
      onlinePasteCodeUnavailable: "Browser paste permission is unavailable.",
      onlineEntryStatus: "Choose Create table or Join table to start playing online.",
      onlineJoinSubmitting: "Joining table...",
      onlineJoinFailed: "Could not join this room.",
      onlineJoinFull: "The room is full.",
      onlineJoinClosed: "The room is closed.",
      onlineJoinNotFound: "The room does not exist or has been closed.",
      onlineSupabaseMissingConfig: "Supabase is not configured. Using the online mock.",
      onlineSupabaseMissingSdk: "Supabase SDK did not load. Using the online mock.",
      onlineSupabaseModeOff: "Supabase is not enabled. Using the online mock.",
      onlineTableInfo: "Table info",
      onlineTableInfoAlert: "Table info (!)",
      onlineRoomClose: "Close",
      onlineOpponentLeft: "Opponent left the table.",
      onlineInviteJoinFailed: "Could not join from invite link.",
      onlineRoomCode: "Room code",
      onlineWhite: "White:",
      onlineWhiteBoard: "White",
      onlineBlack: "Black:",
      onlineBlackBoard: "Black",
      onlineTime: "Time:",
      onlineStatus: "Status:",
      onlineAnonymous: "Anonymous",
      onlineWaitingSeat: "Waiting...",
      onlineUnlimited: "Unlimited",
      onlineWaitingStatus: "Waiting for another player...",
      onlineJoinedStatus: "Joined table",
      onlineLeftStatus: "Left table",
      onlineCopyCode: "Copy code",
      onlineInviteLink: "Invite link",
      onlineSwitchSeat: "Switch seat",
      onlineSwitchSeatFailed: "Could not switch seat.",
      onlineReady: "Ready",
      onlineReadyDone: "Ready",
      onlineNotStarted: "Game has not started.",
      onlineNotYourTurn: "It is not your turn.",
      onlineWaitingOpponent: "Waiting for opponent.",
      onlineYourTurn: "Your turn.",
      onlineMovePending: "Sending move...",
      onlineMoveSlow: "Slow connection, still confirming your move...",
      onlineMoveFailed: "There was a problem sending your move. Check the connection and board before trying again.",
      onlinePremoveSet: "Premove set",
      onlineNotSeated: "You are not seated at this table.",
      onlineGameFinished: "Game finished.",
      onlineLeave: "Leave table",
      onlineLeaveConfirm: "Leave table?",
      onlineLeaveConfirmStatus: "Press Leave table again to confirm leaving the active game.",
      onlineResign: "Resign",
      onlineResignConfirm: "Resign?",
      onlineResignConfirmStatus: "Press Resign again to confirm.",
      onlineDraw: "Offer draw",
      onlineDrawOfferReceived: "Opponent offered a draw",
      onlineDrawOfferSent: "Draw offer sent.",
      onlineBackendSchema: "Online is not ready: the database has not been updated. Please retry after the administrator finishes the update.",
      onlineBackendOffline: "Online connection lost. Position and clocks are unverified; please retry.",
      onlineBackendChecking: "Checking the Online connection…",
      onlineBackendSyncing: "Loading the server-confirmed position…",
      onlineBackendUnverified: "The displayed position is unverified. Moves and game changes are unavailable until sync completes.",
      onlineBackendRetry: "Retry connection",
      onlineTakeback: "Request takeback",
      onlineTakebackSent: "Takeback requested: {plies} ply · {seconds}s left",
      onlineTakebackReceived: "Opponent requests {plies} ply back · {seconds}s left",
      onlineTakebackHint: "You can play a legal move on your turn to decline.",
      onlineOfferCancel: "Cancel request",
      onlineOfferDeclined: "Opponent declined the takeback",
      onlineOfferCancelled: "Request cancelled.",
      onlineOfferExpired: "Request expired.",
      onlineOfferAccepted: "Takeback accepted.",
      onlineOfferRetry: "Request could not be completed. Wait for sync and try again.",
      onlineOfferLimit: "You have used both takeback requests for this game.",
      onlineOfferCooldown: "Wait 60 seconds between takeback requests.",
      onlineOfferConflict: "Resolve the pending offer first.",
      onlineTakebackAvailability: "Request takeback · {count}/2 left · wait {seconds}s",
      onlineOfferUnsupported: "This backend does not support takeback requests with an opponent.",
      onlineDrawPending: "Draw offered · {seconds}s left",
      onlineDrawReceivedTimer: "Opponent offers a draw · {seconds}s left. You can play on to decline.",
      onlineDrawOfferDeclined: "Opponent declined the draw.",
      onlineDrawAccept: "Accept",
      onlineDrawDecline: "Decline",
      onlineRematch: "Rematch",
      onlineRematchOfferReceived: "Opponent wants a rematch",
      onlineRematchOfferSent: "Rematch offer sent.",
      onlineRematchSentShort: "Rematch sent",
      onlineRematchOfferDeclined: "Opponent declined the rematch.",
      onlineRematchAccept: "Accept",
      onlineRematchDecline: "Decline",
      onlineRematchReady: "Rematch is ready.",
      onlineRematchUnavailable: "Rematch is unavailable.",
      drawAgreement: "Draw agreement",
      onlineCodeCopied: "Code copied.",
      onlineInviteCopied: "Invite link copied.",
      onlineCopyFailed: "Could not copy.",
      onlineUndoMock: "Online undo requests will be added later.",
      onlineDrawMock: "Online draw offers will be added later.",
      onlineResignMock: "Online resign will be added later.",
      onlineLeftTable: "Left the online table.",
      bee3Thinking: "Bee 3 is thinking...",
      copyMoves: "Copy moves",
      copyMovesSuccess: "Moves copied",
      copyMovesFail: "Could not copy moves",
      random: "Random",
      greedy: "Greedy",
      minimax: "Minimax",
      queen: "Queen",
      rook: "Rook",
      bishop: "Bishop",
      knight: "Knight",
      notation: "Notation: {locale}",
      legalMovesOn: "Hints: On",
      legalMovesOff: "Hints: Off",
      premoveOn: "Premove: On",
      premoveOff: "Premove: Off",
      languageButton: "Language: EN",
      invalidPremove: "Invalid premove",
      turtleKingLost: "Oh no, the King was captured :< Remember to observe before moving!",
      turtleKingCapturedByPlayer: "Great job! You observed well and captured the King 🎉",
      turtleKingCapturedNeutral: "{winner} captured the King!",
      turtle2LeftKingWarning1: "Oops, your King is in danger!",
      turtle2LeftKingWarning2: "Be careful, your King is under attack!",
      turtle2LeftKingPenalty: "You left your King 3 times. This time the bot captures it for real!",
      undoCounter: "Undo used {count} time(s) 👀",
      chessLoadError: "Error: chess.js not loaded"
    }
  };

  const extraTranslations = {
    vi: {
      reviewTool: "Phân tích ván",
      clearSavedMainGame: "Xóa ván đang lưu",
      savedMainGameCleared: "Đã xóa ván đang lưu.",
      savedMainGameRestored: "Đã khôi phục ván đang lưu.",
      savedMainGameRestoreFailed: "Không khôi phục được ván đang lưu.",
      gameHistory: "Lịch sử ván",
      gameHistorySubtitle: "Xem các ván đã lưu",
      gameHistoryEmpty: "Chưa có ván nào được lưu.",
      historySaveFailed: "Không lưu được lịch sử. Ván hiện tại vẫn được giữ.",
      gameHistoryClearAll: "Xóa toàn bộ",
      gameHistoryClose: "Đóng",
      gameHistoryDelete: "Xóa",
      gameHistoryCopy: "Copy",
      gameHistoryCopied: "Đã copy biên bản ván.",
      gameHistoryCleared: "Đã xóa toàn bộ lịch sử ván.",
      gameHistoryDeleted: "Đã xóa ván khỏi lịch sử.",
      gameHistoryClearConfirm: "Xóa toàn bộ lịch sử ván?",
      movesCount: "{count} nước"
    },
    en: {
      reviewTool: "Game Review",
      clearSavedMainGame: "Clear saved game",
      savedMainGameCleared: "Saved game cleared.",
      savedMainGameRestored: "Restored saved game.",
      savedMainGameRestoreFailed: "Could not restore saved game.",
      gameHistory: "Game History",
      gameHistorySubtitle: "View saved games",
      gameHistoryEmpty: "No saved games yet.",
      historySaveFailed: "Could not save history. Your current game is still open.",
      gameHistoryClearAll: "Clear all",
      gameHistoryClose: "Close",
      gameHistoryDelete: "Delete",
      gameHistoryCopy: "Copy",
      gameHistoryCopied: "Copied game notation.",
      gameHistoryCleared: "Cleared game history.",
      gameHistoryDeleted: "Deleted game from history.",
      gameHistoryClearConfirm: "Clear all game history?",
      movesCount: "{count} moves"
    }
  };

  Object.assign(extraTranslations.vi, {
    profile: "Hồ sơ",
    allProfiles: "Tất cả hồ sơ",
    defaultProfileName: "Máy này",
    addProfile: "Thêm hồ sơ",
    enterProfileName: "Nhập tên hồ sơ",
    profileCreated: "Đã thêm hồ sơ.",
    historyReview: "Phân tích",
    openedHistoryInReplay: "Đang mở ván trong trang phân tích..."
  });

  Object.assign(extraTranslations.en, {
    profile: "Profile",
    allProfiles: "All profiles",
    defaultProfileName: "This device",
    addProfile: "Add profile",
    enterProfileName: "Enter profile name",
    profileCreated: "Profile added.",
    historyReview: "Review",
    openedHistoryInReplay: "Opening game in review page..."
  });

  Object.assign(extraTranslations.vi, {
    renameProfile: "Đổi tên",
    deleteProfile: "Xóa hồ sơ",
    enterNewProfileName: "Nhập tên hồ sơ mới",
    chooseProfileToRename: "Hãy chọn một hồ sơ để đổi tên.",
    chooseProfileToDelete: "Hãy chọn một hồ sơ để xóa.",
    defaultProfileCannotRename: "Không thể đổi tên hồ sơ mặc định.",
    defaultProfileCannotDelete: "Không thể xóa hồ sơ mặc định.",
    profileNameExists: "Tên hồ sơ đã tồn tại.",
    profileRenamed: "Đã đổi tên hồ sơ.",
    confirmDeleteProfile: "Xóa hồ sơ này?",
    confirmDeleteProfileMoveGames: "Hồ sơ này có ván đã lưu. Xóa hồ sơ và chuyển các ván đó về \"Máy này\"?",
    profileDeleted: "Đã xóa hồ sơ.",
    profileDeletedMovedGames: "Đã xóa hồ sơ và chuyển ván về hồ sơ mặc định."
  });

  Object.assign(extraTranslations.en, {
    renameProfile: "Rename",
    deleteProfile: "Delete profile",
    enterNewProfileName: "Enter new profile name",
    chooseProfileToRename: "Choose a profile to rename.",
    chooseProfileToDelete: "Choose a profile to delete.",
    defaultProfileCannotRename: "The default profile cannot be renamed.",
    defaultProfileCannotDelete: "The default profile cannot be deleted.",
    profileNameExists: "Profile name already exists.",
    profileRenamed: "Profile renamed.",
    confirmDeleteProfile: "Delete this profile?",
    confirmDeleteProfileMoveGames: "This profile has saved games. Delete the profile and move those games to \"This device\"?",
    profileDeleted: "Profile deleted.",
    profileDeletedMovedGames: "Deleted profile and moved games to the default profile."
  });

  Object.assign(extraTranslations.vi, {
    applySettings: "Bắt đầu",
    localMode: "2 người cùng máy",
    onlineMode: "2 người chơi Online",
    botMode: "Bot Bgười mới",
    turtleNewbornMode: "Bot Người mới",
    turtleStandardMode: "Bot Turtle 1",
    turtle2Mode: "Bot Turtle 2",
    turtle3Mode: "Bot Turtle 3",
    bee1Mode: "Bot Bee 1",
    bee2Mode: "Bot Bee 2",
    randomPlayer: "Ngẫu nhiên",
    undoShort: "Hoàn tác",
    redoShort: "Làm lại",
    flipBoardShort: "Góc nhìn",
    soundShort: "Âm thanh",
    languageShort: "Ngôn ngữ",
    themeShort: "Giao diện",
    backgroundShort: "Ảnh nền",
    embedFullVersion: "Mở bản đầy đủ",
    onShort: "Bật",
    offShort: "Tắt",
    lightShort: "Sáng",
    darkShort: "Tối"
  });

  Object.assign(extraTranslations.en, {
    applySettings: "Start",
    localMode: "Local 2 Players",
    onlineMode: "Online Multiplayer",
    botMode: "Bot Newbie",
    turtleNewbornMode: "Bot Newbie",
    turtleStandardMode: "Bot Turtle 1",
    turtle2Mode: "Bot Turtle 2",
    turtle3Mode: "Bot Turtle 3",
    bee1Mode: "Bot Bee 1",
    bee2Mode: "Bot Bee 2",
    randomPlayer: "Random",
    undoShort: "Undo",
    redoShort: "Redo",
    flipBoardShort: "View",
    soundShort: "Sound",
    languageShort: "Language",
    themeShort: "Theme",
    backgroundShort: "Background",
    embedFullVersion: "Open full version",
    onShort: "On",
    offShort: "Off",
    lightShort: "Light",
    darkShort: "Dark"
  });

  Object.assign(extraTranslations.vi, {
    botMode: "Bot Ng\u01b0\u1eddi M\u1edbi",
    turtleNewbornMode: "Bot Ng\u01b0\u1eddi M\u1edbi",
    settingsButton: "C\u00e0i \u0111\u1eb7t",
    boardThemeShort: "B\u00e0n c\u1edd",
    legalMovesShort: "G\u1ee3i \u00fd",
    premoveShort: "Premove",
    clearSavedShort: "X\u00f3a l\u01b0u"
  });

  Object.assign(extraTranslations.en, {
    settingsButton: "Settings",
    boardThemeShort: "Board",
    legalMovesShort: "Hints",
    premoveShort: "Premove",
    clearSavedShort: "Clear save"
  });

  function loadLanguage() {
    try {
      return localStorage.getItem("chessLanguage") || "vi";
    } catch (error) {
      return "vi";
    }
  }

  function loadTheme() {
    try {
      const savedTheme = localStorage.getItem("chessTheme");

      if (savedTheme === "light" || savedTheme === "dark") {
        return savedTheme;
      }
    } catch (error) {
      // Ignore storage errors and fall back to system preference.
    }

    return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }

  function loadBoardTheme() {
    try {
      const savedTheme = localStorage.getItem(BOARD_THEME_STORAGE_KEY);

      if (savedTheme && BOARD_THEMES[savedTheme]) {
        return savedTheme;
      }
    } catch (error) {
      // Ignore storage errors and fall back to the mode default.
    }

    return isEmbedMode() ? "iChessRed" : "classic";
  }

  function loadPieceTheme() {
    try {
      const savedTheme = localStorage.getItem(PIECE_THEME_STORAGE_KEY);

      if (savedTheme === "unicode") {
        localStorage.setItem(PIECE_THEME_STORAGE_KEY, "iChess");
        return "iChess";
      }

      if (savedTheme && PIECE_THEMES[savedTheme]) {
        return savedTheme;
      }
    } catch (error) {}

    return "iChess";
  }

  function loadCustomBackgroundPreference() {
    try {
      const enabled = localStorage.getItem(CUSTOM_BACKGROUND_ENABLED_STORAGE_KEY) === "true";
      localStorage.removeItem(CUSTOM_BACKGROUND_IMAGE_STORAGE_KEY);
      return enabled;
    } catch (error) {}

    return false;
  }

  function getPieceCode(piece) {
    return piece ? piece.color + piece.type : "";
  }

  function getPieceAssetPath(piece) {
    const themeConfig = PIECE_THEMES[pieceTheme];
    const pieceCode = getPieceCode(piece);
    const assetName = ICHESS_PIECE_ASSETS[pieceCode];

    if (!themeConfig || !themeConfig.assetBase || !assetName) {
      return "";
    }

    return themeConfig.assetBase + "/" + assetName;
  }

  function getIChessPieceAssetPath(color, pieceType) {
    const pieceColor = color === "white" ? "w" : color === "black" ? "b" : color;
    const assetName = ICHESS_PIECE_ASSETS[pieceColor + pieceType];
    return assetName ? "assets/pieces/ichess/" + assetName : "";
  }

  function setPieceContent(container, piece) {
    if (piece?.type === "duck") {
      const token = document.createElement("span");
      token.className = "piece-image duck-piece";
      token.setAttribute("role", "img");
      token.setAttribute("aria-label", t("duckPiece"));
      token.textContent = "🦆";
      container.replaceChildren(token);
      return;
    }
    const pieceCode = getPieceCode(piece);
    const fallbackSymbol = pieces[pieceCode] || "";

    container.textContent = "";

    if (pieceTheme !== "iChess") {
      container.textContent = fallbackSymbol;
      return;
    }

    const assetPath = getPieceAssetPath(piece);
    if (!assetPath) {
      container.textContent = fallbackSymbol;
      return;
    }

    const image = document.createElement("img");
    image.className = "piece-image";
    image.alt = fallbackSymbol;
    image.draggable = false;
    image.src = assetPath;
    image.addEventListener("error", function () {
      image.replaceWith(document.createTextNode(fallbackSymbol));
    }, { once: true });

    container.appendChild(image);
  }

  const extraText = {
    "third-check": { vi: "Chiến thắng bằng ba lần chiếu!", en: "Victory by third check!" },
    "hill-win": { vi: "Vua đã chiếm ngọn đồi!", en: "The king reached the hill!" },
    extraBot: { vi: "Đấu với Bot", en: "Play vs Bot" },
    extraJoinType: { vi: "Hãy mở link mời hoặc chọn đúng biến thể của phòng.", en: "Open the invite link or select the room’s variant." },
    extraBotThinking: { vi: "Bot đang suy nghĩ…", en: "Bot is thinking…" },
    extraBotFailed: { vi: "Không thể khởi động Bot. Hãy thử lại.", en: "Could not start the bot. Please try again." },
    chess960Mode: { vi: "Kiểu xáo trộn", en: "Starting layout" },
    chess960Fixed: { vi: "Vua cố định", en: "Fixed King" },
    chess960Full: { vi: "Chess960 chuẩn", en: "Full 960" },
    chess960Shuffle: { vi: "Xáo trộn", en: "Shuffle" },
    chess960Preview: { vi: "Xem trước thế Chess960", en: "Chess960 preview" },
    chess960Castle: { vi: "Nhập thành: đưa Vua vào ô Xe.", en: "To castle, move the king onto the rook." },
    chess960SetupFailed: { vi: "Chưa đổi được thế xuất phát. Hãy thử lại.", en: "Could not change the starting position. Please try again." },
    chess960SetupTitle: { vi: "Thế xuất phát Chess960", en: "Chess960 starting position" },
    chess960IdLabel: { vi: "Mã thế cờ", en: "Position ID" },
    chess960UseId: { vi: "Dùng mã", en: "Use ID" },
    chess960InvalidId: { vi: "Nhập mã từ 0 đến 959, ví dụ #134.", en: "Enter an ID from 0 to 959, for example #134." },
    chess960InvalidFixed: { vi: "Mã này không có trong Vua cố định. Chọn Full 960 để dùng đúng mã.",
      en: "This ID is unavailable in Fixed King. Select Full 960 to use it." },
    duckPiece: { vi: "Vịt", en: "Duck" },
    duckPlace: { vi: "Hãy đặt Vịt", en: "Place the duck" },
    duckReminder: { vi: "Thôi đừng chọc bạn Vịt nữa, tập trung đánh cờ đi! 🦆", en: "Stop teasing the duck and focus on your game! 🦆" },
    duckPlaceSquare: { vi: "Đặt Vịt ở {square}", en: "Place the duck on {square}" },
    "capture-king": { vi: "Đã bắt Vua!", en: "King captured!" },
    "king-explosion": { vi: "Vua đã bị nổ!", en: "The king exploded!" },
    "timeout-insufficient": { vi: "Hết giờ, đối thủ không đủ quân để thắng", en: "Time expired, opponent cannot win with the remaining material" },
    fowling: { vi: "Thắng vì hết nước đi (fowling).", en: "Win by fowling: no piece move available." }
  };

  function t(key, params) {
    const dictionary = translations[language] || translations.vi;
    const extraDictionary = extraTranslations[language] || extraTranslations.vi;
    let text = extraText[key]?.[language] || extraDictionary[key] || dictionary[key] || translations.en[key] || key;
    const values = params || {};

    Object.keys(values).forEach(function (name) {
      text = text.replace("{" + name + "}", values[name]);
    });

    return text;
  }

  function updateSelectOptionText(select, labels) {
    Array.from(select.options).forEach(function (option) {
      if (labels[option.value]) {
        option.textContent = labels[option.value];
      }
    });
  }

  function ensureOption(select, value) {
    if (!select || Array.from(select.options).some(function (option) {
      return option.value === value;
    })) {
      return;
    }

    const option = document.createElement("option");
    option.value = value;
    select.appendChild(option);
  }

  function configureMainModeOptions() {
    if (!modeSelect) {
      return;
    }

    ["bot", "bee-3"].forEach(function (modeValue) {
      const option = modeSelect.querySelector('option[value="' + modeValue + '"]');
      if (option) {
        option.remove();
      }
    });
  }

  function configurePlayerColorOptions() {
    ensureOption(playerColorSelect, "random");
  }

  function normalizeSelectableMode(mode) {
    if (mode === "bot") {
      return "turtle-newborn";
    }
    if (mode === "bee-3") {
      return "bee-2";
    }
    return mode;
  }

  function updateFlipButtonText() {
    setIconControlButton(flipButton, "⟳", t("flipBoardShort"), boardFlipped ? t("black") : t("white"));
  }

  function setIconControlButton(button, icon, label, stateText) {
    if (!button) {
      return;
    }

    const fullLabel = stateText ? label + ": " + stateText : label;
    button.textContent = "";
    button.classList.add("icon-control-button");
    button.title = fullLabel;
    button.setAttribute("aria-label", fullLabel);

    const iconElement = document.createElement("span");
    iconElement.className = "icon-control-button__icon";
    iconElement.textContent = icon;

    const labelElement = document.createElement("span");
    labelElement.className = "icon-control-button__label";
    labelElement.textContent = label;

    if (stateText) {
      const stateElement = document.createElement("span");
      stateElement.className = "icon-control-button__state";
      stateElement.textContent = stateText;
      button.appendChild(iconElement);
      button.appendChild(labelElement);
      button.appendChild(stateElement);
      return;
    }

    button.appendChild(iconElement);
    button.appendChild(labelElement);
  }

  function updateIconControls() {
    setIconControlButton(undoButton, "↶", getUndoControlLabel(), undoDebtCount > 0 ? String(undoDebtCount) : "");
    setIconControlButton(redoButton, "↷", t("redoShort"));
    updateFlipButtonText();
    setIconControlButton(soundButton, soundEnabled ? "🔊" : "🔇", t("soundShort"), soundEnabled ? t("onShort") : t("offShort"));
    setIconControlButton(languageButton, "🌐", t("languageShort"), language === "vi" ? "VI" : "EN");
    setIconControlButton(themeButton, theme === "dark" ? "☾" : "☀", t("themeShort"), theme === "dark" ? t("darkShort") : t("lightShort"));
  }

  function setToolbarIconButton(button, icon, label, stateText, isDanger, isActive) {
    if (!button) {
      return;
    }

    const fullLabel = stateText ? label + ": " + stateText : label;
    button.textContent = "";
    button.classList.add("toolbar-icon-button");
    button.classList.toggle("toolbar-icon-button--danger", Boolean(isDanger));
    button.classList.toggle("toolbar-icon-button--active", Boolean(isActive));
    button.title = fullLabel;
    button.setAttribute("aria-label", fullLabel);

    const iconElement = document.createElement("span");
    iconElement.className = "toolbar-icon-button__icon";
    iconElement.textContent = icon;
    button.appendChild(iconElement);

    if (stateText) {
      const stateElement = document.createElement("span");
      stateElement.className = "toolbar-icon-button__state";
      stateElement.textContent = stateText;
      button.appendChild(stateElement);
    }
  }

  function updateFlipButtonText() {
    const flipped = twinKingsActive ? twinKingsUi.isFlipped() : boardFlipped;
    setIconControlButton(flipButton, "\u27f3", t("flipBoardShort"), flipped ? t("black") : t("white"));
  }

  function updateBoardThemeUI() {
    if (!boardThemeButton || !boardThemePanel || !boardThemeTitle || !boardThemeLabel || !boardThemeSelect) {
      return;
    }

    const vi = language === "vi";
    boardThemeTitle.textContent = vi ? "Giao di\u1ec7n b\u00e0n c\u1edd" : "Board Theme";
    boardThemeLabel.textContent = vi ? "M\u00e0u b\u00e0n" : "Board colors";

    updateSelectOptionText(boardThemeSelect, {
      iChessRed: vi ? "R\u01b0\u1ee3u vang" : "Wine",
      classic: vi ? "C\u1ed5 \u0111i\u1ec3n" : "Classic",
      ocean: vi ? "\u0110\u1ea1i d\u01b0\u01a1ng" : "Ocean",
      forest: vi ? "R\u1eebng" : "Forest",
      rose: vi ? "Hoa h\u1ed3ng" : "Rose",
      darkWood: vi ? "G\u1ed7 t\u1ed1i" : "Dark Wood"
    });

    boardThemeSelect.value = boardTheme;
    setToolbarIconButton(boardThemeButton, "\u25a6", t("boardThemeShort"));
  }

  function updateBoardThemeUI() {
    if (!boardThemeButton || !boardThemePanel || !boardThemeTitle || !boardThemeLabel || !boardThemeSelect) {
      return;
    }

    const vi = language === "vi";
    boardThemeTitle.textContent = vi ? "Giao di\u1ec7n b\u00e0n c\u1edd" : "Board Theme";
    boardThemeLabel.textContent = vi ? "M\u00e0u b\u00e0n" : "Board colors";

    updateSelectOptionText(boardThemeSelect, {
      iChessRed: vi ? "R\u01b0\u1ee3u vang" : "Wine",
      classic: vi ? "C\u1ed5 \u0111i\u1ec3n" : "Classic",
      ocean: vi ? "\u0110\u1ea1i d\u01b0\u01a1ng" : "Ocean",
      forest: vi ? "R\u1eebng" : "Forest",
      rose: vi ? "Hoa h\u1ed3ng" : "Rose",
      darkWood: vi ? "G\u1ed7 t\u1ed1i" : "Dark Wood"
    });

    boardThemeSelect.value = boardTheme;
    setToolbarIconButton(boardThemeButton, "\u25a6", t("boardThemeShort"));
  }

  function updateIconControls() {
    setIconControlButton(undoButton, "↶", getUndoControlLabel(), undoDebtCount > 0 ? String(undoDebtCount) : "");
    setIconControlButton(redoButton, "↷", t("redoShort"));
    updateFlipButtonText();
    setToolbarIconButton(soundButton, soundEnabled ? "🔊" : "🔇", t("soundShort"), soundEnabled ? t("onShort") : t("offShort"));
    setToolbarIconButton(languageButton, "🌐", t("languageShort"), language === "vi" ? "VI" : "EN");
    setToolbarIconButton(themeButton, theme === "dark" ? "☾" : "☀", t("themeShort"), theme === "dark" ? t("darkShort") : t("lightShort"));
    setToolbarIconButton(clearSavedMainGameButton, "🗑", t("clearSavedShort"), "", true);
  }

  function updateBoardThemeUI() {
    if (!boardThemeButton || !boardThemePanel || !boardThemeTitle || !boardThemeLabel || !boardThemeSelect) {
      return;
    }

    const vi = language === "vi";

    boardThemeButton.textContent = vi ? "Bàn cờ" : "Board";
    boardThemeTitle.textContent = vi ? "Giao diện bàn cờ" : "Board Theme";
    boardThemeLabel.textContent = vi ? "Màu bàn" : "Board colors";

    updateSelectOptionText(boardThemeSelect, {
      iChessRed: vi ? "R\u01b0\u1ee3u vang" : "Wine",
      classic: vi ? "C\u1ed5 \u0111i\u1ec3n" : "Classic",
      ocean: vi ? "\u0110\u1ea1i d\u01b0\u01a1ng" : "Ocean",
      forest: vi ? "R\u1eebng" : "Forest",
      rose: vi ? "Hoa h\u1ed3ng" : "Rose",
      darkWood: vi ? "G\u1ed7 t\u1ed1i" : "Dark Wood"
    });

    boardThemeSelect.value = boardTheme;
    setToolbarIconButton(boardThemeButton, "▦", t("boardThemeShort"));
  }

  function updateIconControls() {
    setIconControlButton(undoButton, "\u21b6", getUndoControlLabel(), undoDebtCount > 0 ? String(undoDebtCount) : "");
    setIconControlButton(redoButton, "\u21b7", t("redoShort"));
    updateFlipButtonText();
    setToolbarIconButton(soundButton, soundEnabled ? "\ud83d\udd0a" : "\ud83d\udd07", t("soundShort"), soundEnabled ? t("onShort") : t("offShort"), false, soundEnabled);
    setToolbarIconButton(languageButton, "", t("languageShort"), language === "vi" ? "VI" : "EN");
    setToolbarIconButton(themeButton, theme === "dark" ? "\u263e" : "\u2600", t("themeShort"), theme === "dark" ? t("darkShort") : t("lightShort"), false, theme === "dark");
    if (premoveButton) premoveButton.hidden = isDuckGame();
    setToolbarIconButton(premoveButton, "\u26a1", t("premoveShort"), onlinePremoveEnabled ? t("onShort") : t("offShort"), false, onlinePremoveEnabled);
    setToolbarIconButton(clearSavedMainGameButton, "\ud83d\uddd1", t("clearSavedShort"), "", true);
    updateCustomBackgroundUI();
    if (settingsPopoverButton) {
      settingsPopoverButton.title = t("settingsButton");
      settingsPopoverButton.setAttribute("aria-label", t("settingsButton"));
    }
  }

  function updateEmbedFullVersionLink() {
    if (!sidePanel) {
      return;
    }

    if (!embedFullVersionLink) {
      embedFullVersionLink = document.createElement("a");
      embedFullVersionLink.id = "embedFullVersionLink";
      embedFullVersionLink.className = "embed-full-version-link hidden";
      embedFullVersionLink.href = "https://vesperkrock.github.io/ichess-turtle-system/";
      embedFullVersionLink.target = "_blank";
      embedFullVersionLink.rel = "noopener noreferrer";
      sidePanel.appendChild(embedFullVersionLink);
    }

    embedFullVersionLink.textContent = t("embedFullVersion");
    embedFullVersionLink.title = t("embedFullVersion");
    embedFullVersionLink.setAttribute("aria-label", t("embedFullVersion"));
    embedFullVersionLink.classList.toggle("hidden", !isEmbedMode());
  }

  function clampNumber(value, min, max, fallback) {
    const number = Number(value);
    if (!Number.isFinite(number)) {
      return fallback;
    }
    return Math.min(max, Math.max(min, Math.round(number)));
  }

  function cloneOnlineTimeControl(control) {
    return {
      preset: control.preset || null,
      type: control.type || "none",
      baseMinutes: Number(control.baseMinutes) || 0,
      incrementSeconds: Number(control.incrementSeconds) || 0,
      delaySeconds: Number(control.delaySeconds) || 0
    };
  }

  function normalizeOnlineTimeControl(input) {
    const raw = input || ONLINE_DEFAULT_TIME_CONTROL;
    const type = raw.type === "delay" ? "delay" : raw.type === "none" ? "none" : raw.type === "increment" ? "increment" : "none";
    let baseMinutes = Number(raw.baseMinutes);
    let incrementSeconds = Number(raw.incrementSeconds);
    let delaySeconds = Number(raw.delaySeconds);

    if (type === "delay") {
      baseMinutes = clampNumber(baseMinutes, 0, 180, 0);
      delaySeconds = clampNumber(delaySeconds, 1, 60, 60);
      incrementSeconds = 0;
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
      preset: raw.preset || null,
      type: type,
      baseMinutes: baseMinutes,
      incrementSeconds: incrementSeconds,
      delaySeconds: delaySeconds
    };
  }

  function getOnlineTimeControlFromFields() {
    const preset = onlineTimePresetSelect ? onlineTimePresetSelect.value : ONLINE_DEFAULT_TIME_CONTROL.preset;

    if (preset !== "custom") {
      return normalizeOnlineTimeControl(ONLINE_TIME_PRESETS[preset] || ONLINE_DEFAULT_TIME_CONTROL);
    }

    const customType = onlineCustomTypeSelect ? onlineCustomTypeSelect.value : "increment";
    const baseMinutes = onlineMainTimeSlider ? onlineMainTimeSlider.value : 15;

    if (customType === "delay") {
      return normalizeOnlineTimeControl({
        preset: "custom",
        type: "delay",
        baseMinutes: baseMinutes,
        incrementSeconds: 0,
        delaySeconds: onlineDelayTimeSlider ? onlineDelayTimeSlider.value : 60
      });
    }

    if (customType === "increment") {
      return normalizeOnlineTimeControl({
        preset: "custom",
        type: "increment",
        baseMinutes: baseMinutes,
        incrementSeconds: onlineBonusTimeSlider ? onlineBonusTimeSlider.value : 10,
        delaySeconds: 0
      });
    }

    return normalizeOnlineTimeControl({
      preset: "custom",
      type: "increment",
      baseMinutes: baseMinutes,
      incrementSeconds: 0,
      delaySeconds: 0
    });
  }

  function getOnlineTimeControlLabel(control) {
    const normalized = normalizeOnlineTimeControl(control);

    if (normalized.type === "none") {
      return t("onlineUnlimited");
    }
    if (normalized.type === "delay") {
      if (normalized.baseMinutes === 0 && normalized.delaySeconds === 60) {
        return t("onlineTimePresetPerMove60");
      }
      return t("onlineDelayWithBaseLabel", {
        minutes: normalized.baseMinutes,
        seconds: normalized.delaySeconds
      });
    }

    return normalized.baseMinutes + "+" + normalized.incrementSeconds;
  }

  function getOnlineTimeControlCreatePayload() {
    const timeControl = getOnlineTimeControlFromFields();
    return Object.assign(cloneOnlineTimeControl(timeControl), {
      label: getOnlineTimeControlLabel(timeControl),
      initialTimeMs: timeControl.baseMinutes * 60 * 1000
    });
  }

  function loadOnlinePremovePreference() {
    try {
      return localStorage.getItem("ichessOnlinePremoveEnabled") === "true";
    } catch (error) {
      return false;
    }
  }

  function saveOnlinePremovePreference() {
    try {
      localStorage.setItem("ichessOnlinePremoveEnabled", onlinePremoveEnabled ? "true" : "false");
    } catch (error) {
      console.warn("Could not save premove preference:", error);
    }
  }

  function getOnlineTimeControlPresetValue(control) {
    const normalized = normalizeOnlineTimeControl(control);
    const keys = Object.keys(ONLINE_TIME_PRESETS);
    for (let index = 0; index < keys.length; index += 1) {
      const preset = ONLINE_TIME_PRESETS[keys[index]];
      if (preset.type === normalized.type &&
          preset.baseMinutes === normalized.baseMinutes &&
          preset.incrementSeconds === normalized.incrementSeconds &&
          preset.delaySeconds === normalized.delaySeconds) {
        return keys[index];
      }
    }
    return "custom";
  }

  function syncOnlineRoomTimeFieldsFromRoom(room) {
    if (!room || !onlineRoomTimePresetSelect) {
      return;
    }

    const control = normalizeOnlineTimeControl(room.timeControl || {
      type: room.timeControlType,
      baseMinutes: room.baseMinutes,
      incrementSeconds: room.incrementSeconds,
      delaySeconds: room.delaySeconds
    });
    const presetValue = getOnlineTimeControlPresetValue(control);
    onlineRoomTimePresetSelect.value = presetValue;
    if (onlineRoomCustomTypeSelect) {
      onlineRoomCustomTypeSelect.value = control.type === "delay" ? "delay" : control.incrementSeconds > 0 ? "increment" : "none";
    }
    if (onlineRoomMainTimeSlider) {
      onlineRoomMainTimeSlider.value = String(control.type === "none" ? 15 : control.baseMinutes);
    }
    if (onlineRoomBonusTimeSlider) {
      onlineRoomBonusTimeSlider.value = String(control.incrementSeconds || 10);
    }
    if (onlineRoomDelayTimeSlider) {
      onlineRoomDelayTimeSlider.value = String(control.delaySeconds || 60);
    }
    onlineRoomLastCustomTimeType = onlineRoomCustomTypeSelect ? onlineRoomCustomTypeSelect.value : "none";
  }

  function getOnlineTimeControlFromRoomFields() {
    const preset = onlineRoomTimePresetSelect ? onlineRoomTimePresetSelect.value : ONLINE_DEFAULT_TIME_CONTROL.preset;

    if (preset !== "custom") {
      return normalizeOnlineTimeControl(ONLINE_TIME_PRESETS[preset] || ONLINE_DEFAULT_TIME_CONTROL);
    }

    const customType = onlineRoomCustomTypeSelect ? onlineRoomCustomTypeSelect.value : "increment";
    const baseMinutes = onlineRoomMainTimeSlider ? onlineRoomMainTimeSlider.value : 15;

    if (customType === "delay") {
      return normalizeOnlineTimeControl({
        preset: "custom",
        type: "delay",
        baseMinutes: baseMinutes,
        incrementSeconds: 0,
        delaySeconds: onlineRoomDelayTimeSlider ? onlineRoomDelayTimeSlider.value : 60
      });
    }

    if (customType === "increment") {
      return normalizeOnlineTimeControl({
        preset: "custom",
        type: "increment",
        baseMinutes: baseMinutes,
        incrementSeconds: onlineRoomBonusTimeSlider ? onlineRoomBonusTimeSlider.value : 10,
        delaySeconds: 0
      });
    }

    return normalizeOnlineTimeControl({
      preset: "custom",
      type: "increment",
      baseMinutes: baseMinutes,
      incrementSeconds: 0,
      delaySeconds: 0
    });
  }

  function getOnlineTimeControlRoomPayload() {
    const timeControl = getOnlineTimeControlFromRoomFields();
    return Object.assign(cloneOnlineTimeControl(timeControl), {
      label: getOnlineTimeControlLabel(timeControl),
      initialTimeMs: timeControl.baseMinutes * 60 * 1000
    });
  }

  function areOnlineTimeControlsSame(left, right) {
    const a = normalizeOnlineTimeControl(left);
    const b = normalizeOnlineTimeControl(right);
    return a.type === b.type &&
      a.baseMinutes === b.baseMinutes &&
      a.incrementSeconds === b.incrementSeconds &&
      a.delaySeconds === b.delaySeconds;
  }

  function getOnlineRoomTimeDisplay(room) {
    if (!room) {
      return t("onlineUnlimited");
    }
    if (room.timeControl && room.timeControl.type) {
      return getOnlineTimeControlLabel(room.timeControl);
    }
    if (room.timeControlType) {
      return getOnlineTimeControlLabel({
        type: room.timeControlType,
        baseMinutes: room.baseMinutes,
        incrementSeconds: room.incrementSeconds,
        delaySeconds: room.delaySeconds
      });
    }
    return room.timeLabel || room.timeControlLabel || t("onlineUnlimited");
  }

  function isOnlineTimedRoom(room) {
    return Boolean(room && room.backend === "supabase" &&
      (room.timeControlType === "increment" || room.timeControlType === "delay"));
  }

  function getOnlineClockAnchorMs(room) {
    const timestamp = room && (room.lastClockUpdateAt || room.clockStartedAt);
    const parsed = timestamp ? Date.parse(timestamp) : NaN;
    return Number.isFinite(parsed) ? parsed : Date.now();
  }

  function getOnlineSnapshotTimeMs(room, side) {
    const value = side === "black" ? room && room.blackTimeMs : room && room.whiteTimeMs;
    const number = Number(value);
    return Number.isFinite(number) ? Math.max(0, number) : 0;
  }

  function getOnlineClockDisplayMs(room, side, nowMs) {
    if (!isOnlineTimedRoom(room)) {
      return null;
    }

    const baseMs = getOnlineSnapshotTimeMs(room, side);
    if (room.status !== "active" || !room.gameStarted || room.clockRunningSide !== side) {
      return baseMs;
    }

    const elapsedMs = Math.max(0, (nowMs || onlineServerNow(room)) - getOnlineClockAnchorMs(room));
    if (room.timeControlType === "delay") {
      if (Number(room.baseMinutes) === 0) {
        return Math.max(0, Math.max(0, (Number(room.delaySeconds) || 0) * 1000 - (Number(room.delayConsumedMs) || 0)) - elapsedMs);
      }
      const spentMs = Math.max(0, elapsedMs - Math.max(0, (Number(room.delaySeconds) || 0) * 1000 - (Number(room.delayConsumedMs) || 0)));
      return Math.max(0, baseMs - spentMs);
    }

    return Math.max(0, baseMs - elapsedMs);
  }

  function formatOnlineClockTime(ms) {
    const totalSeconds = Math.max(0, Math.ceil((Number(ms) || 0) / 1000));
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor(totalSeconds % 3600 / 60);
    const seconds = totalSeconds % 60;
    const two = function (value) {
      return String(value).padStart(2, "0");
    };

    if (hours > 0) {
      return hours + ":" + two(minutes) + ":" + two(seconds);
    }
    return two(minutes) + ":" + two(seconds);
  }

  function getOnlineClockTimeoutSide(room, nowMs) {
    if (!isOnlineTimedRoom(room) || room.status !== "active" || !room.gameStarted || !room.clockRunningSide) {
      return null;
    }

    if (room.timeControlType === "delay") {
      const elapsedMs = Math.max(0, (nowMs || onlineServerNow(room)) - getOnlineClockAnchorMs(room));
      const delayMs = Math.max(0, (Number(room.delaySeconds) || 0) * 1000 - (Number(room.delayConsumedMs) || 0));
      const mainMs = getOnlineSnapshotTimeMs(room, room.clockRunningSide);
      const spentMs = Math.max(0, elapsedMs - delayMs);
      return Number(room.baseMinutes) === 0 ? elapsedMs >= delayMs ? room.clockRunningSide : null : spentMs >= mainMs ? room.clockRunningSide : null;
    }

    return getOnlineClockDisplayMs(room, room.clockRunningSide, nowMs || onlineServerNow(room)) <= 0 ? room.clockRunningSide : null;
  }

  function maybeSubmitOnlineTimeout() {
    const room = getOnlineRoomSnapshot();
    const flaggedSide = getOnlineClockTimeoutSide(room);

    if (!flaggedSide || onlineTimeoutSubmitting || room && room.positionVerified === false) {
      return;
    }

    const adapter = getOnlineRoomAdapter();
    if (!adapter || typeof adapter.flagTimeout !== "function") {
      return;
    }

    onlineTimeoutSubmitting = true;
    Promise.resolve(adapter.flagTimeout(flaggedSide)).catch(function (error) {
      console.warn("Online timeout update failed:", error);
    }).finally(function () {
      onlineTimeoutSubmitting = false;
    });
  }

  function updateOnlineTimeControlOptions() {
    const vi = language === "vi";

    if (onlineTimeControlTitle) {
      onlineTimeControlTitle.textContent = t("onlineTimeControlTitle");
    }
    if (onlineCustomTypeLabel) {
      onlineCustomTypeLabel.textContent = t("onlineCustomType");
    }
    updateSelectOptionText(onlineTimePresetSelect, {
      "10+0": "10+0",
      "10+5": "10+5",
      "15+10": "15+10",
      "30+0": "30+0",
      "30+20": "30+20",
      "move-60s": t("onlineTimePresetPerMove60"),
      custom: t("onlineTimePresetCustom")
    });
    updateSelectOptionText(onlineCustomTypeSelect, {
      none: t("onlineNoBonus"),
      increment: t("onlineBonus"),
      delay: t("onlineDelay")
    });
    if (onlineTimeControlPanel) {
      onlineTimeControlPanel.setAttribute("aria-label", vi ? "Thời gian" : "Time");
    }
  }

  function updateOnlineTimeControlUI() {
    const preset = onlineTimePresetSelect ? onlineTimePresetSelect.value : ONLINE_DEFAULT_TIME_CONTROL.preset;
    const customType = onlineCustomTypeSelect ? onlineCustomTypeSelect.value : "none";
    const isCustom = preset === "custom";
    const isDelay = isCustom && customType === "delay";
    const isBonus = isCustom && customType === "increment";

    if (onlineCustomTimePanel) {
      onlineCustomTimePanel.classList.toggle("hidden", !isCustom);
    }
    if (onlineMainTimeSlider) {
      if (isCustom && customType !== onlineLastCustomTimeType) {
        if (isDelay) {
          onlineMainTimeSlider.value = "0";
        } else if (Number(onlineMainTimeSlider.value) < 10) {
          onlineMainTimeSlider.value = "15";
        }
      }
      onlineMainTimeSlider.min = isDelay ? "0" : "10";
      if (!isDelay && Number(onlineMainTimeSlider.value) < 10) {
        onlineMainTimeSlider.value = "10";
      }
      if (isDelay && onlineMainTimeSlider.value === "") {
        onlineMainTimeSlider.value = "0";
      }
    }
    if (onlineBonusTimeField) {
      onlineBonusTimeField.classList.toggle("hidden", !isBonus);
    }
    if (onlineDelayTimeField) {
      onlineDelayTimeField.classList.toggle("hidden", !isDelay);
    }

    const baseMinutes = onlineMainTimeSlider ? clampNumber(onlineMainTimeSlider.value, isDelay ? 0 : 10, 180, isDelay ? 0 : 15) : 15;
    const bonusSeconds = onlineBonusTimeSlider ? clampNumber(onlineBonusTimeSlider.value, 1, 30, 10) : 10;
    const delaySeconds = onlineDelayTimeSlider ? clampNumber(onlineDelayTimeSlider.value, 1, 60, 60) : 60;

    if (onlineMainTimeLabel) {
      onlineMainTimeLabel.textContent = t("onlineMinutesValue", { value: baseMinutes });
    }
    if (onlineBonusTimeLabel) {
      onlineBonusTimeLabel.textContent = t("onlineSecondsBonusValue", { value: bonusSeconds });
    }
    if (onlineDelayTimeLabel) {
      onlineDelayTimeLabel.textContent = t("onlineSecondsDelayValue", { value: delaySeconds });
    }
    if (isCustom) {
      onlineLastCustomTimeType = customType;
    }
  }

  function updateOnlineRoomModalText() {
    if (onlineRoomModalTitle) {
      onlineRoomModalTitle.textContent = extraOnlineAdapter ? extraRules.names[game.variantId][language] + " · " + t("onlineTableInfo") : t("onlineTableInfo");
    }
    if (onlineRoomCodeLabel) {
      onlineRoomCodeLabel.textContent = t("onlineRoomCode");
    }
    if (onlineWhiteLabel) {
      onlineWhiteLabel.textContent = t("onlineWhite");
    }
    if (onlineBlackLabel) {
      onlineBlackLabel.textContent = t("onlineBlack");
    }
    if (onlineTimeLabel) {
      onlineTimeLabel.textContent = t("onlineTime");
    }
    if (onlineStatusLabel) {
      onlineStatusLabel.textContent = t("onlineStatus");
    }
    if (onlineCopyCodeButton) {
      onlineCopyCodeButton.textContent = "📋";
      onlineCopyCodeButton.title = t("onlineCopyCode");
      onlineCopyCodeButton.setAttribute("aria-label", t("onlineCopyCode"));
    }
    if (onlineInviteLinkButton) {
      onlineInviteLinkButton.textContent = t("onlineInviteLink");
    }
    if (onlineSwitchSeatButton) {
      onlineSwitchSeatButton.textContent = "⇅";
      onlineSwitchSeatButton.title = t("onlineSwitchSeat");
      onlineSwitchSeatButton.setAttribute("aria-label", t("onlineSwitchSeat"));
    }
    if (onlineReadyButton) {
      onlineReadyButton.textContent = t("onlineReady");
    }
    if (onlineRoomCloseButton) {
      onlineRoomCloseButton.textContent = t("onlineRoomClose");
    }
    if (onlineRoomHeaderCloseButton) {
      onlineRoomHeaderCloseButton.title = t("onlineRoomClose");
      onlineRoomHeaderCloseButton.setAttribute("aria-label", t("onlineRoomClose"));
    }
    if (onlineTimeEditHeaderCloseButton) {
      onlineTimeEditHeaderCloseButton.title = t("onlineRoomClose");
      onlineTimeEditHeaderCloseButton.setAttribute("aria-label", t("onlineRoomClose"));
    }
    if (onlineModalLeaveButton) {
      onlineModalLeaveButton.textContent = t("onlineLeave");
    }
  }

  function updateOnlineRoomModalValues() {
    const room = getOnlineRoomSnapshot();

    if (onlineRoomCodeValue) {
      onlineRoomCodeValue.textContent = room ? room.roomCode : "------";
    }
    if (onlineWhiteValue) {
      onlineWhiteValue.textContent = room ? room.whiteName + (room.whiteReady ? " · " + t("onlineReadyDone") : "") : t("onlineAnonymous");
    }
    if (onlineBlackValue) {
      onlineBlackValue.textContent = room ? room.blackName + (room.blackReady ? " · " + t("onlineReadyDone") : "") : t("onlineWaitingSeat");
    }
    if (onlineTimeValue) {
      onlineTimeValue.textContent = getOnlineRoomTimeDisplay(room);
    }
    if (onlineTimeEditCurrentValue) {
      onlineTimeEditCurrentValue.textContent = t("onlineCurrentTime", {
        time: getOnlineRoomTimeDisplay(room)
      });
    }
    if (onlineStatusValue) {
      onlineStatusValue.textContent = room ? room.statusLabel : "";
    }
    if (onlineReadyButton) {
      const canReady = room && room.backend === "supabase" && room.status === "active" && !room.gameStarted && room.localSide;
      const canOfferRematch = room && room.backend === "supabase" && room.status === "finished" &&
        room.localSide && room.whiteClientId && room.blackClientId;
      const alreadyReady = room && (room.localSide === "white" ? room.whiteReady : room.blackReady);
      const rematchSentByMe = canOfferRematch && room.hasPendingRematchOffer && !room.isRematchOfferFromOpponent;

      onlineReadyButton.classList.toggle("hidden", !(canReady || canOfferRematch));
      if (canOfferRematch) {
        onlineReadyButton.disabled = Boolean(rematchSentByMe);
        onlineReadyButton.textContent = rematchSentByMe ? t("onlineRematchSentShort") : t("onlineRematch");
      } else {
        onlineReadyButton.disabled = Boolean(alreadyReady || room?.hasTimeControlProposal && room.variant);
        onlineReadyButton.textContent = alreadyReady ? t("onlineReadyDone") : t("onlineReady");
      }
    }
    if (onlineSwitchSeatButton) {
      const canSwitchToWhite = room && room.backend === "supabase" && room.status === "waiting" &&
        !room.gameStarted && room.localSide === "black" && !room.whiteClientId;
      const canSwitchToBlack = room && room.backend === "supabase" && room.status === "waiting" &&
        !room.gameStarted && room.localSide === "white" && !room.blackClientId;
      onlineSwitchSeatButton.classList.toggle("hidden", !(canSwitchToWhite || canSwitchToBlack));
      onlineSwitchSeatButton.textContent = "⇅";
      onlineSwitchSeatButton.title = t("onlineSwitchSeat");
      onlineSwitchSeatButton.setAttribute("aria-label", t("onlineSwitchSeat"));
    }
  }

  function updateOnlineRoomModal() {
    updateOnlineBackendPanel();
    updateOnlineRoomModalText();
    updateOnlineRoomModalValues();
    updateOnlineRoomTimeControlPanel();
    ensureOnlineTimeProposalTimer();
    updateOnlineBoardPlayerLabels();
    updateOnlineTakebackPanel();
    updateOnlineDrawOfferPanel();
    updateOnlineRematchOfferPanel();
    handleOnlineRematchOfferStatusNotice();
    handleOnlineGameStartedModalAutoClose();
    ensureOnlineClockRenderTimer();
  }

  function getOnlineRoomInfoSignature(room) {
    if (!room || room.backend !== "supabase") {
      return "";
    }

    return [
      room.roomCode || "",
      room.status === "abandoned" ? "abandoned" : "open",
      room.whiteClientId || "",
      room.blackClientId || "",
      room.whiteName || "",
      room.blackName || "",
      room.timeControlType || "",
      room.baseMinutes || "",
      room.incrementSeconds || "",
      room.delaySeconds || "",
      room.timeControlProposalExpiresAt || ""
    ].join("|");
  }

  function updateOnlineTableInfoButtonIndicator() {
    if (!onlineTableInfoButton) {
      return;
    }

    const showAlert = isOnlineMode() && onlineRoomInfoAttention;
    const label = t(showAlert ? "onlineTableInfoAlert" : "onlineTableInfo");
    onlineTableInfoButton.textContent = label;
    onlineTableInfoButton.title = label;
    onlineTableInfoButton.setAttribute("aria-label", label);
    onlineTableInfoButton.classList.toggle("online-table-info-alert", showAlert);
  }

  function clearOnlineRoomInfoAttention() {
    onlineRoomInfoAttention = false;
    lastOnlineRoomInfoSignature = getOnlineRoomInfoSignature(getOnlineRoomSnapshot());
    lastOnlineRoomInfoSnapshot = getOnlineRoomSnapshot();
    updateOnlineTableInfoButtonIndicator();
  }

  function isOnlineRoomModalOpen() {
    return Boolean(onlineRoomModal && !onlineRoomModal.classList.contains("hidden"));
  }

  function handleOnlineRoomInfoAttention() {
    const room = getOnlineRoomSnapshot();

    if (!isOnlineMode() || !room || room.backend !== "supabase") {
      onlineRoomInfoAttention = false;
      lastOnlineRoomInfoSignature = null;
      lastOnlineRoomInfoSnapshot = null;
      updateOnlineTableInfoButtonIndicator();
      return;
    }

    const signature = getOnlineRoomInfoSignature(room);
    if (!lastOnlineRoomInfoSignature) {
      lastOnlineRoomInfoSignature = signature;
      lastOnlineRoomInfoSnapshot = room;
      updateOnlineTableInfoButtonIndicator();
      return;
    }

    if (signature !== lastOnlineRoomInfoSignature) {
      const previous = lastOnlineRoomInfoSnapshot;
      if (isOnlineRoomModalOpen()) {
        onlineRoomInfoAttention = false;
      } else {
        onlineRoomInfoAttention = true;
        if (previous && previous.localSide &&
            (previous.localSide === "white" ? previous.blackClientId && !room.blackClientId : previous.whiteClientId && !room.whiteClientId)) {
          showTemporaryStatus("onlineOpponentLeft", null, 1600);
        }
      }
      lastOnlineRoomInfoSignature = signature;
      lastOnlineRoomInfoSnapshot = room;
    }

    updateOnlineTableInfoButtonIndicator();
  }

  function formatOnlineBoardPlayerLabel(colorKey, name) {
    const labelKey = colorKey === "black" ? "onlineBlackBoard" : "onlineWhiteBoard";
    return t(labelKey) + ": " + (name || t("onlineAnonymous"));
  }

  function renderOnlineBoardPlayer(panel, colorKey, name, room, nowMs) {
    const label = formatOnlineBoardPlayerLabel(colorKey, name);
    const clockMs = getOnlineClockDisplayMs(room, colorKey, nowMs || Date.now());

    panel.classList.toggle("online-board-player--active", Boolean(room && room.positionVerified !== false && room.clockRunningSide === colorKey && room.status === "active" && room.gameStarted));
    panel.classList.toggle("online-board-player--low-time", clockMs !== null && clockMs <= 30000 && room && room.positionVerified !== false && room.clockRunningSide === colorKey);

    panel.innerHTML = "";
    const nameNode = document.createElement("span");
    nameNode.className = "online-board-player__name";
    nameNode.textContent = label;
    panel.appendChild(nameNode);

    const metaNode = document.createElement("span");
    metaNode.className = "online-board-player__meta";
    const materialNode = createOnlinePlayerMaterialNode(colorKey);
    if (materialNode) {
      metaNode.appendChild(materialNode);
    }

    if (clockMs !== null) {
      const clockNode = document.createElement("strong");
      clockNode.className = "online-board-player__clock";
      clockNode.textContent = room.positionVerified === false ? "—" : formatOnlineClockTime(clockMs);
      metaNode.appendChild(clockNode);
    }

    if (metaNode.childNodes.length) {
      panel.appendChild(metaNode);
    }
  }

  function updateOnlineBoardPlayerLabels() {
    if (!onlineBoardTopPlayer || !onlineBoardBottomPlayer) {
      return;
    }

    const room = getOnlineRoomSnapshot();
    const shouldShow = isOnlineMode() && room && room.backend === "supabase";

    onlineBoardTopPlayer.classList.toggle("hidden", !shouldShow);
    onlineBoardBottomPlayer.classList.toggle("hidden", !shouldShow);

    if (!shouldShow) {
      onlineBoardTopPlayer.textContent = "";
      onlineBoardBottomPlayer.textContent = "";
      onlineBoardTopPlayer.classList.remove("online-board-player--active", "online-board-player--low-time");
      onlineBoardBottomPlayer.classList.remove("online-board-player--active", "online-board-player--low-time");
      return;
    }

    const topColor = boardFlipped ? "white" : "black";
    const bottomColor = boardFlipped ? "black" : "white";
    const whiteName = room.whiteName || t("onlineAnonymous");
    const blackName = room.blackName || t("onlineAnonymous");

    const nowMs = onlineServerNow(room);
    renderOnlineBoardPlayer(onlineBoardTopPlayer, topColor, topColor === "white" ? whiteName : blackName, room, nowMs);
    renderOnlineBoardPlayer(onlineBoardBottomPlayer, bottomColor, bottomColor === "white" ? whiteName : blackName, room, nowMs);
    maybeSubmitOnlineTimeout();
  }

  function getOnlineBackendState() {
    const adapter = extraOnlineAdapter || currentOnlineRoomAdapter;
    return isOnlineMode() && adapter?.getConnectionStatus ? adapter.getConnectionStatus() : null;
  }

  function getOnlineBackendStatusKey() {
    const state = getOnlineBackendState();
    if (!state) return null;
    if (state.phase === "schema-mismatch") return "onlineBackendSchema";
    if (state.phase === "offline") return "onlineBackendOffline";
    if (state.phase === "checking") return "onlineBackendChecking";
    const room = getOnlineRoomSnapshot();
    if (room && !room.positionVerified) return "onlineBackendSyncing";
    return null;
  }

  function resetOnlineMoveNotice(expected) {
    if (arguments.length && onlineMoveNotice !== expected) return;
    if (onlineMoveNotice) onlineMoveNotice.timers.forEach(clearTimeout);
    onlineMoveNotice = null;
  }

  function startOnlineMoveNotice() {
    resetOnlineMoveNotice();
    if (temporaryStatusMessage && temporaryStatusMessage.key === "onlineMoveFailed") clearTemporaryStatus();
    const room = getOnlineRoomSnapshot();
    if (!room || room.backend !== "supabase") return null;
    const notice = {
      adapter: currentOnlineRoomAdapter,
      roomKey: room.roomCode + ":" + room.gameNumber,
      revision: room.historyRevision,
      startedAt: performance.now(),
      timers: []
    };
    onlineMoveNotice = notice;
    [1000, 3000].forEach(function (delay) {
      notice.timers.push(setTimeout(function () {
        if (onlineMoveNotice === notice) updateOnlineBackendPanel();
      }, delay + 1));
    });
    return notice;
  }

  function getOnlineMoveNoticeKey() {
    const notice = onlineMoveNotice;
    if (!notice) return null;
    const room = isOnlineMode() && getOnlineRoomSnapshot();
    if (!room || currentOnlineRoomAdapter !== notice.adapter ||
        room.roomCode + ":" + room.gameNumber !== notice.roomKey || room.historyRevision !== notice.revision ||
        !(onlineMoveSubmitLocked || room.moveSubmitPending)) {
      resetOnlineMoveNotice(notice);
      return null;
    }
    const elapsed = performance.now() - notice.startedAt;
    return elapsed > 3000 ? "onlineMoveSlow" : elapsed > 1000 ? "onlineMovePending" : null;
  }

  function updateOnlineBackendPanel() {
    const state = getOnlineBackendState();
    const room = state && getOnlineRoomSnapshot();
    const key = getOnlineBackendStatusKey();
    const pending = Boolean(room && room.moveSubmitPending || state && onlineMoveSubmitLocked);
    const moveNoticeKey = getOnlineMoveNoticeKey();
    onlineBackendPanel.classList.toggle("hidden", !key && !moveNoticeKey);
    onlineBackendText.textContent = key ? t(key) : moveNoticeKey ? t(moveNoticeKey) : "";
    onlineBackendHint.textContent = key ? t("onlineBackendUnverified") : "";
    onlineBackendRetry.textContent = t("onlineBackendRetry");
    onlineBackendRetry.disabled = !state || state.phase === "checking" || pending;
    onlineBackendRetry.style.display = key ? "" : "none";
    const unverified = Boolean(state && (!room || !room.positionVerified));
    if (state) {
      onlineResignButton.disabled = unverified || !room || !room.gameStarted || room.status !== "active";
      if (unverified) { undoButton.disabled = true; onlineDrawButton.disabled = true; }
    }
    board.inert = unverified || Boolean(fourPlayerUi || twinKingsActive);
    board.setAttribute("aria-disabled", unverified ? "true" : "false");
    if (key) {
      clearOnlinePremove();
      hidePromotionPicker();
      cancelActiveDrag();
      if (onlineEntryPanel) onlineEntryPanel.classList.add("hidden");
      if (onlineRoomModal) onlineRoomModal.classList.add("hidden");
      if (onlineTimeEditModal) onlineTimeEditModal.classList.add("hidden");
      onlineRoomTimeEditorOpen = false;
    }
  }

  async function retryOnlineBackendConnection() {
    const adapter = getOnlineRoomAdapter();
    if (!adapter || typeof adapter.retryConnection !== "function") return;
    onlineBackendRetry.disabled = true;
    try {
      await adapter.retryConnection();
      if (adapter.getSnapshot()) await restoreOnlineBoardFromAdapter(adapter);
    } catch (_) { /* persistent diagnostic is rendered from adapter connection state */ }
    updateOnlineBackendPanel();
    updateOnlineEntryPanel();
    updateOnlineRoomModal();
    updateStatus();
  }

  function onlineServerNow(room) {
    return Date.now() + (Number(room && room.serverTimeOffsetMs) || 0);
  }

  function getUndoControlLabel() {
    const room = isOnlineMode() && currentOnlineRoomAdapter && currentOnlineRoomAdapter.getSnapshot();
    return room && room.backend === "supabase" ? t("onlineTakeback") : t("undoShort");
  }

  function getLiveOnlineOffer(room, kind) {
    const offer = room && room.pendingOffer;
    return offer && offer.kind === kind && offer.status === "pending" &&
      offer.game_number === room.gameNumber && offer.history_revision === room.historyRevision &&
      Date.parse(offer.expires_at) > onlineServerNow(room) ? offer : null;
  }

  function updateOnlineTakebackPanel() {
    const room = isOnlineMode() && getOnlineRoomSnapshot();
    const supported = room && room.backend === "supabase";
    const offer = supported && getLiveOnlineOffer(room, "takeback");
    onlineTakebackPanel.classList.toggle("hidden", !offer);
    if (offer) {
      const mine = offer.by_client_id === room.clientId;
      const seconds = Math.max(0, Math.ceil((Date.parse(offer.expires_at) - onlineServerNow(room)) / 1000));
      onlineTakebackText.textContent = t(mine ? "onlineTakebackSent" : "onlineTakebackReceived", { plies: offer.rollback_plies, seconds: seconds });
      onlineTakebackHint.textContent = mine ? "" : t("onlineTakebackHint");
      onlineTakebackAccept.textContent = t("onlineDrawAccept");
      onlineTakebackDecline.textContent = t("onlineDrawDecline");
      onlineTakebackCancel.textContent = t("onlineOfferCancel");
      onlineTakebackAccept.classList.toggle("hidden", mine);
      onlineTakebackDecline.classList.toggle("hidden", mine);
      onlineTakebackCancel.classList.toggle("hidden", !mine);
      [onlineTakebackAccept, onlineTakebackDecline, onlineTakebackCancel].forEach(function (button) { button.disabled = onlineOfferBusy || !room.positionVerified; });
    }
    if (supported) {
      const previous = (room.offers || []).filter(function (item) { return item.kind === "takeback" && item.by_client_id === room.clientId; });
      const lastCreated = previous.reduce(function (time, item) { return Math.max(time, Date.parse(item.created_at)); }, 0);
      const cooldown = Math.max(0, Math.ceil((lastCreated + 60000 - onlineServerNow(room)) / 1000));
      const remaining = Math.max(0, 2 - previous.length);
      const activeOffer = room.pendingOffer && Date.parse(room.pendingOffer.expires_at) > onlineServerNow(room);
      const hasOwnMove = room.moveCount >= (room.sideToMove === room.localSide ? 2 : 1);
      undoButton.disabled = onlineOfferBusy || !room.positionVerified || !room.localSide || room.status !== "active" || !room.gameStarted || !hasOwnMove ||
        !remaining || cooldown > 0 || Boolean(activeOffer);
      undoButton.title = t("onlineTakebackAvailability", { count: remaining, seconds: cooldown });
      undoButton.setAttribute("aria-label", t("onlineTakeback"));
      onlineDrawButton.disabled = onlineOfferBusy || !room.positionVerified || !room.localSide || room.status !== "active" || !room.gameStarted || Boolean(activeOffer);
    } else { undoButton.disabled = Boolean(getOnlineBackendState()); }
    const needsTimer = supported && room.status === "active" && room.gameStarted;
    if (needsTimer && !onlineOfferRenderTimer) onlineOfferRenderTimer = setInterval(function () {
      updateOnlineTakebackPanel(); updateOnlineDrawOfferPanel(); handleOnlineDrawOfferStatusNotice();
    }, 1000);
    if (!needsTimer && onlineOfferRenderTimer) { clearInterval(onlineOfferRenderTimer); onlineOfferRenderTimer = null; }
  }

  function updateOnlineDrawOfferPanel() {
    const room = isOnlineMode() && getOnlineRoomSnapshot();
    const offer = room && room.backend === "supabase" && getLiveOnlineOffer(room, "draw");
    onlineDrawOfferPanel.classList.toggle("hidden", !offer);
    if (!offer) return;
    const mine = offer.by_client_id === room.clientId;
    const seconds = Math.max(0, Math.ceil((Date.parse(offer.expires_at) - onlineServerNow(room)) / 1000));
    onlineDrawOfferText.textContent = t(mine ? "onlineDrawPending" : "onlineDrawReceivedTimer", { seconds: seconds });
    onlineDrawAcceptButton.textContent = t("onlineDrawAccept");
    onlineDrawDeclineButton.textContent = t("onlineDrawDecline");
    onlineDrawCancel.textContent = t("onlineOfferCancel");
    onlineDrawAcceptButton.classList.toggle("hidden", mine);
    onlineDrawDeclineButton.classList.toggle("hidden", mine);
    onlineDrawCancel.classList.toggle("hidden", !mine);
    [onlineDrawAcceptButton, onlineDrawDeclineButton, onlineDrawCancel].forEach(function (button) { button.disabled = onlineOfferBusy; });
  }

  function handleOnlineDrawOfferStatusNotice() {
    const room = isOnlineMode() && getOnlineRoomSnapshot();
    if (!room || room.backend !== "supabase") return;
    (room.offers || []).forEach(function (offer) {
      let status = offer.status;
      if (status === "pending" && Date.parse(offer.expires_at) <= onlineServerNow(room)) status = "expired";
      if (status === "pending") return;
      const key = offer.id + ":" + (status === "expired" ? "expired" : offer.resolution_revision);
      if (onlineOfferNoticeKeys.has(key)) return;
      onlineOfferNoticeKeys.add(key);
      try {
        if (sessionStorage.getItem("ichessOfferNotice:" + key)) return;
        sessionStorage.setItem("ichessOfferNotice:" + key, "1");
      } catch (_) { /* in-memory dedup still applies */ }
      if (offer.by_client_id === room.clientId && status === "declined") {
        showTemporaryStatus(offer.kind === "takeback" ? "onlineOfferDeclined" : "onlineDrawOfferDeclined", null, 2600);
      } else if (status === "accepted" && offer.kind === "takeback") {
        showTemporaryStatus("onlineOfferAccepted", null, 1800);
      } else if (status === "cancelled" || status === "expired") {
        showTemporaryStatus(status === "expired" ? "onlineOfferExpired" : "onlineOfferCancelled", null, 1600);
      }
    });
  }

  async function submitOnlineOfferAction(action) {
    if (onlineOfferBusy) return;
    onlineOfferBusy = true;
    updateOnlineTakebackPanel(); updateOnlineDrawOfferPanel();
    try {
      const result = await action();
      if (!result || !result.ok) {
        const key = { "request-limit": "onlineOfferLimit", cooldown: "onlineOfferCooldown", "offer-pending": "onlineOfferConflict", expired: "onlineOfferExpired" }[result && result.reason] || "onlineOfferRetry";
        showTemporaryStatus(key, null, 2600);
      }
    } catch (_) {
      showTemporaryStatus("onlineOfferRetry", null, 2600);
    } finally {
      onlineOfferBusy = false;
      updateOnlineTakebackPanel(); updateOnlineDrawOfferPanel();
    }
  }

  function applyOnlineCanonicalHistory(bundle) {
    if (!isOnlineMode() || !bundle || !bundle.room || (bundle.room.variant ?? null) !== (game.variantId ?? null)) return;
    const rows = bundle.moves || [];
    const key = bundle.room.room_code + ":" + bundle.room.game_number;
    const history = game.history({ verbose: true });
    const samePrefix = rows.slice(0, history.length).every(function (row, index) {
      const move = history[index];
      return move && move.from === row.from_square && move.to === row.to_square && (move.promotion || null) === (row.promotion || null) &&
        (!isDuckGame() || (duckMoveInput(move).duck ?? null) === (row.duck ?? null));
    });
    const incomingSetup = bundle.room.setup;
    const changedSetup = incomingSetup && (game.setup?.id !== incomingSetup.id || game.setup?.mode !== incomingSetup.mode);
    if (!changedSetup && onlineCanonicalGameKey === key && samePrefix && rows.length === history.length && game.fen() === bundle.room.canonical_fen) return;
    const extension = !changedSetup && onlineCanonicalGameKey === key && samePrefix && rows.length === history.length + 1;
    onlineCanonicalGameKey = key;
    if (changedSetup) game = extraRules.create(Chess, game.variantId, incomingSetup);
    if (extension) {
      const row = rows[rows.length - 1];
      const applied = commitMoveFromSource(onlineRowMove(row), MOVE_SOURCES.REMOTE_OPPONENT, { skipPremove: true });
      if (applied && game.fen() === bundle.room.canonical_fen) { renderBoard(); return; }
    }
    // Rollback, divergent optimistic move, reconnect gap or a new game: rebuild from legal move rows.
    restoreOnlineBoardFromMoveRows(rows);
    const restoredRoom = getOnlineRoomSnapshot();
    onlineMoveSubmitLocked = Boolean(restoredRoom && (restoredRoom.moveSubmitPending || restoredRoom.syncRequired));
    if (game.fen() !== bundle.room.canonical_fen || bundle.room.lives &&
        (game.lives().w !== bundle.room.lives.w || game.lives().b !== bundle.room.lives.b)) {
      console.error("Online canonical position mismatch; refusing further submissions.");
      onlineMoveSubmitLocked = true;
    }
  }

  function updateOnlineRematchOfferPanel() {
    if (!onlineRematchOfferPanel || !onlineRematchOfferText || !onlineRematchAcceptButton || !onlineRematchDeclineButton) {
      return;
    }

    const room = getOnlineRoomSnapshot();
    const shouldShow = isOnlineMode() && room && room.backend === "supabase" &&
      room.status === "finished" && room.isRematchOfferFromOpponent;

    onlineRematchOfferPanel.classList.toggle("hidden", !shouldShow);
    onlineRematchOfferText.textContent = t("onlineRematchOfferReceived");
    onlineRematchAcceptButton.textContent = t("onlineRematchAccept");
    onlineRematchDeclineButton.textContent = t("onlineRematchDecline");
  }

  function handleOnlineRematchOfferStatusNotice() {
    const room = getOnlineRoomSnapshot();

    if (!isOnlineMode() || !room || room.backend !== "supabase") {
      onlineRematchDeclinedNoticeKey = null;
      return;
    }
    if (room.rematchOfferStatus !== "declined") {
      if (room.rematchOfferStatus !== "pending") {
        onlineRematchDeclinedNoticeKey = null;
      }
      return;
    }
    if (!room.localSide || room.rematchOfferByColor !== room.localSide) {
      return;
    }

    const noticeKey = [room.roomCode, room.rematchOfferAt || "no-time", room.rematchOfferByColor].join(":");
    if (onlineRematchDeclinedNoticeKey === noticeKey) {
      return;
    }

    onlineRematchDeclinedNoticeKey = noticeKey;
    showTemporaryStatus("onlineRematchOfferDeclined", null, 1600);
  }

  function applyOnlineBoardOrientationFromSnapshot() {
    const room = getOnlineRoomSnapshot();

    if (!isOnlineMode() || !room || room.backend !== "supabase" || !room.currentClientColor) {
      return;
    }

    const autoFlipKey = room.roomCode + ":" + room.currentClientColor;
    if (onlineBoardAutoFlipKey === autoFlipKey) {
      return;
    }

    onlineBoardAutoFlipKey = autoFlipKey;
    const shouldFlip = room.currentClientColor === "black";
    if (boardFlipped !== shouldFlip) {
      boardFlipped = shouldFlip;
      updateFlipButtonText();
      renderBoard();
    } else {
      updateOnlineBoardPlayerLabels();
    }
  }

  function resetOnlineGameStartedModalAutoClose() {
    resetOnlineMoveNotice();
    if (temporaryStatusMessage && temporaryStatusMessage.key === "onlineMoveFailed") clearTemporaryStatus();
    lastOnlineGameStartedState = null;
    onlineRoomAutoClosedForStarted = false;
    onlineMoveSubmitLocked = false;
    onlineBoardAutoFlipKey = null;
    onlineFinishedOverlayKey = null;
    onlineDrawDeclinedNoticeKey = null;
    onlineRematchDeclinedNoticeKey = null;
    onlineRoomGameKey = null;
    onlineCanonicalGameKey = null;
    if (onlineTakebackPanel) onlineTakebackPanel.classList.add("hidden");
    resetOnlineResignConfirmation();
    if (onlineDrawOfferPanel) {
      onlineDrawOfferPanel.classList.add("hidden");
    }
    if (onlineRematchOfferPanel) {
      onlineRematchOfferPanel.classList.add("hidden");
    }
    onlineRoomInfoAttention = false;
    lastOnlineRoomInfoSignature = null;
    lastOnlineRoomInfoSnapshot = null;
    onlineTimeoutSubmitting = false;
    clearOnlinePremove();
    updateOnlineTableInfoButtonIndicator();
    resetOnlineLeaveConfirmation();
  }

  function resetOnlineResignConfirmation() {
    onlineResignConfirmPending = false;
    onlineResignSubmitting = false;
    if (onlineResignConfirmTimer) {
      clearTimeout(onlineResignConfirmTimer);
      onlineResignConfirmTimer = null;
    }
    if (onlineResignButton) {
      onlineResignButton.textContent = t("onlineResign");
      onlineResignButton.title = t("onlineResign");
      onlineResignButton.setAttribute("aria-label", t("onlineResign"));
    }
  }

  function resetOnlineLeaveConfirmation() {
    onlineLeaveConfirmPending = false;
    if (onlineLeaveConfirmTimer) {
      clearTimeout(onlineLeaveConfirmTimer);
      onlineLeaveConfirmTimer = null;
    }
    if (onlineLeaveButton) {
      onlineLeaveButton.textContent = t("onlineLeave");
      onlineLeaveButton.title = t("onlineLeave");
      onlineLeaveButton.setAttribute("aria-label", t("onlineLeave"));
    }
    if (onlineModalLeaveButton) {
      onlineModalLeaveButton.textContent = t("onlineLeave");
    }
  }

  function handleOnlineGameStartedModalAutoClose() {
    const room = getOnlineRoomSnapshot();
    const gameStarted = Boolean(room && room.backend === "supabase" && room.gameStarted);

    if (lastOnlineGameStartedState === null) {
      lastOnlineGameStartedState = gameStarted;
      return;
    }

    const justStarted = !lastOnlineGameStartedState && gameStarted;
    lastOnlineGameStartedState = gameStarted;

    if (!gameStarted) {
      onlineRoomAutoClosedForStarted = false;
      return;
    }

    if (!justStarted || onlineRoomAutoClosedForStarted || !onlineRoomModal || onlineRoomModal.classList.contains("hidden")) {
      return;
    }

    onlineRoomAutoClosedForStarted = true;
    closeOnlineRoomModal();
    updateStatus();
  }

  function updateOnlineMoveSubmitLockFromSnapshot() {
    const room = getOnlineRoomSnapshot();

    if (!onlineMoveSubmitLocked || !room || room.backend !== "supabase") {
      return;
    }
    if (!room.moveSubmitPending && !room.syncRequired && (room.status === "finished" || !room.localSide || !room.gameStarted || room.sideToMove !== room.localSide)) {
      onlineMoveSubmitLocked = false;
    }
  }

  function handleOnlineRematchGameNumberChange() {
    const room = getOnlineRoomSnapshot();

    if (!isOnlineMode() || !room || room.backend !== "supabase") {
      onlineRoomGameKey = null;
      return;
    }

    const gameKey = [room.roomCode, room.gameNumber || 1].join(":");
    if (!onlineRoomGameKey) {
      onlineRoomGameKey = gameKey;
      return;
    }
    if (onlineRoomGameKey === gameKey) {
      return;
    }

    if (!archiveMainGame(null)) return;
    onlineRoomGameKey = gameKey;
    cancelPendingBee3Move();
    game.reset();
    exitReplayMode(true);
    hideGameOverOverlay();
    resetInteractionState();
    clearOnlinePremove();
    clearLearningState();
    onlineMoveSubmitLocked = false;
    lastOnlineGameStartedState = false;
    onlineRoomAutoClosedForStarted = false;
    onlineFinishedOverlayKey = null;
    onlineDrawDeclinedNoticeKey = null;
    onlineRematchDeclinedNoticeKey = null;
    renderBoard();
    openOnlineRoomModal();
    showTemporaryStatus(room.status === "waiting" ? "onlineWaitingStatus" : "onlineRematchReady", null, 1600);
    scheduleSaveMainGameSession();
  }

  function getOnlineGameOverInfoFromRoom(room) {
    if (!room || room.status !== "finished") {
      return null;
    }

    const reasonKey = room.resultReason === "draw-agreement" ? "drawAgreement" : room.resultReason;

    if (room.result === "white-win") {
      return {
        isGameOver: true,
        winner: "white",
        titleKey: "whiteWins",
        reasonKey: reasonKey || "checkmate"
      };
    }
    if (room.result === "black-win") {
      return {
        isGameOver: true,
        winner: "black",
        titleKey: "blackWins",
        reasonKey: reasonKey || "checkmate"
      };
    }

    return {
      isGameOver: true,
      winner: null,
      titleKey: "draw",
      reasonKey: reasonKey || "draw"
    };
  }

  function handleOnlineFinishedSnapshot() {
    const room = getOnlineRoomSnapshot();
    const info = getOnlineGameOverInfoFromRoom(room);

    if (!info) {
      onlineFinishedOverlayKey = null;
      if (isOnlineMode() && room && room.backend === "supabase") {
        hideGameOverOverlay();
      }
      return;
    }
    if (duckDraft) {
      duckDraft = null;
      cancelActiveDrag(false);
      renderBoard();
    }

    clearOnlinePremove();
    resetOnlineResignConfirmation();
    if ((room.backend !== "supabase" || room.positionVerified && !room.moveSubmitPending &&
        getMainGameHistoryLength() === room.moveCount) && getMainGameHistoryLength()) {
      saveCompletedGameToHistory(info.reasonKey, getWinnerColorFromGameOverInfo(info));
    }
    const overlayKey = [room.roomCode, room.result || "none", room.resultReason || "none"].join(":");
    if (onlineFinishedOverlayKey === overlayKey) {
      return;
    }

    onlineFinishedOverlayKey = overlayKey;
    if (game.variantId !== "three-check" || !isReplayMode) showGameOverOverlay(info);
    updateStatus();
  }

  function updateControlLayout() {
    const isOnline = currentMode === "online";
    const onlineButtons = [onlineResignButton, onlineTableInfoButton, onlineDrawButton, onlineLeaveButton];
    const localOnlyButtons = [redoButton, resetButton];

    populateSettingsPopoverControls();

    if (controlsPanel) {
      controlsPanel.classList.toggle("controls--online", isOnline);
    }
    if (materialAdvantage) {
      materialAdvantage.classList.toggle("hidden", isOnline);
    }
    updateEmbedMaterialStrip();

    onlineButtons.forEach(function (button) {
      if (button) {
        button.classList.toggle("hidden", !isOnline);
      }
    });

    localOnlyButtons.forEach(function (button) {
      if (button) {
        button.classList.toggle("hidden", isOnline);
      }
    });
  }

  function updateOnlineEntryPanel() {
    const shouldShow = currentMode === "online" && !getOnlineRoomSnapshot() && !getOnlineBackendStatusKey() &&
      !twinKingsActive && !twinOnlineUi?.entryOpen();

    if (onlineEntryPanel) {
      onlineEntryPanel.classList.toggle("hidden", !shouldShow);
    }
    if (!shouldShow) {
      hideOnlineJoinPanel();
    } else if (onlineTimeControlPanel && (!onlineJoinPanel || onlineJoinPanel.classList.contains("hidden"))) {
      onlineTimeControlPanel.classList.remove("hidden");
    }
    if (onlineEntryTitle) {
      onlineEntryTitle.textContent = extraOnlineAdapter ? extraRules.names[game.variantId][language] + " · " + t("onlineEntryTitle") : t("onlineEntryTitle");
    }
    if (onlineEntryMessage && onlineEntryMessage.dataset.messageKey) {
      onlineEntryMessage.textContent = t(onlineEntryMessage.dataset.messageKey);
    }
    if (shouldShow && !extraOnlineAdapter && onlineEntryMessage && !onlineEntryMessage.dataset.messageKey) {
      const fallbackMessageKey = getOnlineSupabaseFallbackMessageKey();
      if (fallbackMessageKey) {
        setOnlineEntryMessage(fallbackMessageKey, fallbackMessageKey === "onlineSupabaseModeOff" ? "info" : "error");
      }
    }
    if (onlineCreateRoomButton) {
      onlineCreateRoomButton.textContent = t("onlineCreateRoom");
    }
    if (onlineShowJoinButton) {
      onlineShowJoinButton.textContent = t("onlineEnterCode");
    }
    updateOnlineTimeControlOptions();
    updateOnlineTimeControlUI();
    if (onlineJoinCodeLabel) {
      onlineJoinCodeLabel.textContent = t("onlineJoinCode");
    }
    if (onlineJoinRoomButton) {
      onlineJoinRoomButton.textContent = t("onlineJoinRoom");
      onlineJoinRoomButton.disabled = onlineJoinSubmitting;
    }
    if (onlineJoinBackButton) {
      onlineJoinBackButton.textContent = t("onlineJoinBack");
    }
    if (onlinePasteCodeButton) {
      onlinePasteCodeButton.textContent = t("onlinePasteCode");
    }
    if (onlineDeleteDigitButton) {
      onlineDeleteDigitButton.title = t("onlineDeleteDigit");
      onlineDeleteDigitButton.setAttribute("aria-label", t("onlineDeleteDigit"));
    }
    if (onlineClearCodeButton) {
      onlineClearCodeButton.textContent = t("onlineClearCode");
    }
  }

  function updateOnlineRoomTimeControlOptions() {
    updateSelectOptionText(onlineRoomTimePresetSelect, {
      "10+0": "10+0",
      "10+5": "10+5",
      "15+10": "15+10",
      "30+0": "30+0",
      "30+20": "30+20",
      "move-60s": t("onlineTimePresetPerMove60"),
      custom: t("onlineTimePresetCustom")
    });
    updateSelectOptionText(onlineRoomCustomTypeSelect, {
      none: t("onlineNoBonus"),
      increment: t("onlineBonus"),
      delay: t("onlineDelay")
    });
    if (onlineRoomTimeControlTitle) {
      onlineRoomTimeControlTitle.textContent = t("onlineChangeTime");
    }
    if (onlineRoomTimeEditButton) {
      onlineRoomTimeEditButton.textContent = t("onlineChangeShort");
      onlineRoomTimeEditButton.classList.toggle("online-room-time-edit--active", onlineRoomTimeEditorOpen);
    }
    if (onlineRoomCustomTimeTitle) {
      onlineRoomCustomTimeTitle.textContent = t("onlineCustomTimeTitle");
    }
    if (onlineRoomCustomTypeLabel) {
      onlineRoomCustomTypeLabel.textContent = t("onlineCustomType");
    }
    if (onlineRoomTimeApplyButton) {
      onlineRoomTimeApplyButton.textContent = t("onlineConfirmTimeChange");
    }
    if (onlineRoomTimeCancelButton) {
      onlineRoomTimeCancelButton.textContent = t("onlineCancel");
    }
  }

  function updateOnlineRoomTimeControlUI() {
    const preset = onlineRoomTimePresetSelect ? onlineRoomTimePresetSelect.value : ONLINE_DEFAULT_TIME_CONTROL.preset;
    const customType = onlineRoomCustomTypeSelect ? onlineRoomCustomTypeSelect.value : "none";
    const isCustom = preset === "custom";
    const isDelay = isCustom && customType === "delay";
    const isBonus = isCustom && customType === "increment";

    if (onlineRoomCustomTimePanel) {
      onlineRoomCustomTimePanel.classList.toggle("hidden", !onlineRoomTimeEditorOpen || !isCustom);
    }
    if (onlineRoomMainTimeSlider) {
      if (isCustom && customType !== onlineRoomLastCustomTimeType) {
        if (isDelay) {
          onlineRoomMainTimeSlider.value = "0";
        } else if (Number(onlineRoomMainTimeSlider.value) < 10) {
          onlineRoomMainTimeSlider.value = "15";
        }
      }
      onlineRoomMainTimeSlider.min = isDelay ? "0" : "10";
      if (!isDelay && Number(onlineRoomMainTimeSlider.value) < 10) {
        onlineRoomMainTimeSlider.value = "10";
      }
      if (isDelay && onlineRoomMainTimeSlider.value === "") {
        onlineRoomMainTimeSlider.value = "0";
      }
    }
    if (onlineRoomBonusTimeField) {
      onlineRoomBonusTimeField.classList.toggle("hidden", !isBonus);
    }
    if (onlineRoomDelayTimeField) {
      onlineRoomDelayTimeField.classList.toggle("hidden", !isDelay);
    }

    const baseMinutes = onlineRoomMainTimeSlider ? clampNumber(onlineRoomMainTimeSlider.value, isDelay ? 0 : 10, 180, isDelay ? 0 : 15) : 15;
    const bonusSeconds = onlineRoomBonusTimeSlider ? clampNumber(onlineRoomBonusTimeSlider.value, 1, 30, 10) : 10;
    const delaySeconds = onlineRoomDelayTimeSlider ? clampNumber(onlineRoomDelayTimeSlider.value, 1, 60, 60) : 60;

    if (onlineRoomMainTimeLabel) {
      onlineRoomMainTimeLabel.textContent = t("onlineMinutesValue", { value: baseMinutes });
    }
    if (onlineRoomBonusTimeLabel) {
      onlineRoomBonusTimeLabel.textContent = t("onlineSecondsBonusValue", { value: bonusSeconds });
    }
    if (onlineRoomDelayTimeLabel) {
      onlineRoomDelayTimeLabel.textContent = t("onlineSecondsDelayValue", { value: delaySeconds });
    }
    if (isCustom) {
      onlineRoomLastCustomTimeType = customType;
    }
    updateOnlineRoomTimeControlSubmitState();
  }

  function handleOnlineRoomTimeControlDraftInput() {
    updateOnlineRoomTimeControlUI();
  }

  function openOnlineRoomTimeEditor() {
    const room = getOnlineRoomSnapshot();

    if (!room) {
      return;
    }
    if (!isOnlineRoomTimeChangeAllowed(room)) {
      updateOnlineRoomModal();
      showTemporaryStatus("onlineTimeChangeBlocked", null, 1600);
      return;
    }

    syncOnlineRoomTimeFieldsFromRoom(room);
    onlineRoomTimeControlSyncedKey = [room.roomCode, room.timeControlType, room.baseMinutes, room.incrementSeconds, room.delaySeconds].join("|");
    onlineRoomTimeEditorOpen = true;
    updateOnlineRoomModal();
  }

  function closeOnlineRoomTimeEditor() {
    const room = getOnlineRoomSnapshot();

    onlineRoomTimeEditorOpen = false;
    if (room) {
      syncOnlineRoomTimeFieldsFromRoom(room);
    }
    updateOnlineRoomModal();
  }

  function toggleOnlineRoomTimeEditor() {
    if (onlineRoomTimeEditorOpen) {
      closeOnlineRoomTimeEditor();
    } else {
      openOnlineRoomTimeEditor();
    }
  }

  function isOnlineRoomTimeChangeAllowed(room) {
    return Boolean(room && room.backend === "supabase" &&
      (room.status === "waiting" || room.status === "active") &&
      !room.gameStarted && !room.clockRunningSide && room.localSide);
  }

  function getOnlineCurrentTimeControlFromRoom(room) {
    return normalizeOnlineTimeControl(room && (room.timeControl || {
      type: room.timeControlType,
      baseMinutes: room.baseMinutes,
      incrementSeconds: room.incrementSeconds,
      delaySeconds: room.delaySeconds
    }));
  }

  function isOnlineTimeProposalActive(room) {
    const proposal = getOnlineTimeProposal(room);
    return Boolean(proposal && getOnlineTimeProposalSecondsLeft(proposal) > 0);
  }

  function getOnlineProposedTimeControlFromRoom(room) {
    if (!isOnlineTimeProposalActive(room)) {
      return null;
    }

    return normalizeOnlineTimeControl({
      type: room.proposedTimeControlType,
      baseMinutes: room.proposedBaseMinutes,
      incrementSeconds: room.proposedIncrementSeconds,
      delaySeconds: room.proposedDelaySeconds
    });
  }

  function hasOnlineRoomTimeControlDraftChange(room) {
    if (!room) {
      return false;
    }

    const draft = getOnlineTimeControlFromRoomFields();
    if (areOnlineTimeControlsSame(draft, getOnlineCurrentTimeControlFromRoom(room))) {
      return false;
    }

    const proposed = getOnlineProposedTimeControlFromRoom(room);
    if (proposed && areOnlineTimeControlsSame(draft, proposed)) {
      return false;
    }

    return true;
  }

  function updateOnlineRoomTimeControlSubmitState() {
    const room = getOnlineRoomSnapshot();
    const canChange = isOnlineRoomTimeChangeAllowed(room);
    const hasDraftChange = hasOnlineRoomTimeControlDraftChange(room);

    if (onlineRoomTimeApplyButton) {
      onlineRoomTimeApplyButton.disabled = !canChange || onlineRoomTimeSubmitting || !hasDraftChange;
      onlineRoomTimeApplyButton.classList.toggle("online-room-time-apply--changed", Boolean(canChange && hasDraftChange && !onlineRoomTimeSubmitting));
    }
  }

  function updateOnlineRoomTimeControlPanel() {
    const room = getOnlineRoomSnapshot();
    const canShow = Boolean(room && room.backend === "supabase" && room.localSide &&
      (room.status === "waiting" || room.status === "active"));
    const canChange = isOnlineRoomTimeChangeAllowed(room);

    if (!canShow) {
      onlineRoomTimeEditorOpen = false;
    }
    if (!canChange && onlineRoomTimeEditorOpen) {
      onlineRoomTimeEditorOpen = false;
    }
    if (onlineTimeEditModal) {
      onlineTimeEditModal.classList.toggle("hidden", !canShow || !onlineRoomTimeEditorOpen);
    }
    if (onlineRoomTimeControlPanel) {
      onlineRoomTimeControlPanel.classList.toggle("hidden", !canShow || !onlineRoomTimeEditorOpen);
    }
    if (onlineRoomTimeEditButton) {
      onlineRoomTimeEditButton.classList.toggle("hidden", !canShow);
      onlineRoomTimeEditButton.disabled = onlineRoomTimeSubmitting || !canChange;
    }
    if (room) {
      const timeKey = [room.roomCode, room.timeControlType, room.baseMinutes, room.incrementSeconds, room.delaySeconds].join("|");
      if (timeKey !== onlineRoomTimeControlSyncedKey && !onlineRoomTimeSubmitting) {
        if (onlineRoomTimeEditorOpen) {
          onlineRoomTimeEditorOpen = false;
        }
        syncOnlineRoomTimeFieldsFromRoom(room);
        onlineRoomTimeControlSyncedKey = timeKey;
      }
    } else {
      onlineRoomTimeControlSyncedKey = null;
    }
    updateOnlineRoomTimeControlOptions();
    updateOnlineRoomTimeControlUI();

    [onlineRoomTimePresetSelect, onlineRoomCustomTypeSelect, onlineRoomMainTimeSlider, onlineRoomBonusTimeSlider, onlineRoomDelayTimeSlider].forEach(function (control) {
      if (control) {
        control.disabled = !canChange || onlineRoomTimeSubmitting;
      }
    });
    updateOnlineRoomTimeControlSubmitState();
    if (onlineRoomTimeControlNote) {
      onlineRoomTimeControlNote.textContent = canShow && onlineRoomTimeEditorOpen && !canChange ? t("onlineTimeChangeBlocked") : "";
      onlineRoomTimeControlNote.classList.toggle("hidden", !(canShow && onlineRoomTimeEditorOpen && !canChange));
    }
  }

  function getOnlineTimeProposal(room) {
    if (!room || !room.proposedTimeControlType || !room.timeControlProposalExpiresAt) {
      return null;
    }

    const expiresMs = Date.parse(room.timeControlProposalExpiresAt);
    if (!Number.isFinite(expiresMs)) {
      return null;
    }

    const timeControl = normalizeOnlineTimeControl({
      type: room.proposedTimeControlType,
      baseMinutes: room.proposedBaseMinutes,
      incrementSeconds: room.proposedIncrementSeconds,
      delaySeconds: room.proposedDelaySeconds
    });

    return {
      timeControl: timeControl,
      label: getOnlineTimeControlLabel(timeControl),
      expiresMs: expiresMs,
      proposedBy: room.timeControlProposedBy || null,
      isFromMe: Boolean(room.isTimeControlProposalFromMe),
      isFromOpponent: Boolean(room.isTimeControlProposalFromOpponent)
    };
  }

  function getOnlineTimeProposalSecondsLeft(proposal) {
    return proposal ? Math.max(0, Math.ceil((proposal.expiresMs - Date.now()) / 1000)) : 0;
  }

  function renderOnlineTimeProposalPanel() {
    const room = getOnlineRoomSnapshot();
    const proposal = getOnlineTimeProposal(room);
    const secondsLeft = getOnlineTimeProposalSecondsLeft(proposal);
    const shouldShow = Boolean(proposal && secondsLeft > 0 && room && !room.gameStarted && room.status !== "finished");

    if (onlineTimeProposalPanel) {
      onlineTimeProposalPanel.classList.toggle("hidden", !shouldShow);
    }
    if (!shouldShow) {
      return;
    }

    if (onlineTimeProposalTitle) {
      onlineTimeProposalTitle.textContent = t("onlineTimeProposalTitle");
    }
    if (onlineTimeProposalText) {
      onlineTimeProposalText.textContent = t(proposal.isFromMe ? "onlineOwnTimeProposal" : "onlineOpponentTimeProposal", {
        time: proposal.label
      });
    }
    if (onlineTimeProposalCountdown) {
      onlineTimeProposalCountdown.textContent = t("onlineTimeProposalCountdown", {
        seconds: secondsLeft
      });
    }
    if (onlineTimeProposalActions) {
      onlineTimeProposalActions.classList.toggle("hidden", !proposal.isFromOpponent);
    }
    if (onlineTimeProposalAcceptButton) {
      onlineTimeProposalAcceptButton.textContent = t("onlineTimeProposalAccept");
      onlineTimeProposalAcceptButton.disabled = !proposal.isFromOpponent || onlineRoomTimeSubmitting;
    }
    if (onlineTimeProposalDeclineButton) {
      onlineTimeProposalDeclineButton.textContent = t("onlineTimeProposalDecline");
      onlineTimeProposalDeclineButton.disabled = !proposal.isFromOpponent || onlineRoomTimeSubmitting;
    }
  }

  function ensureOnlineTimeProposalTimer() {
    const room = getOnlineRoomSnapshot();
    const proposal = getOnlineTimeProposal(room);
    const shouldRun = Boolean(proposal && getOnlineTimeProposalSecondsLeft(proposal) > 0 && room && !room.gameStarted);

    if (!shouldRun) {
      if (onlineTimeProposalTimer) {
        clearInterval(onlineTimeProposalTimer);
        onlineTimeProposalTimer = null;
      }
      renderOnlineTimeProposalPanel();
      return;
    }

    if (!onlineTimeProposalTimer) {
      onlineTimeProposalTimer = setInterval(function () {
        renderOnlineTimeProposalPanel();
        maybeClearExpiredOnlineTimeProposal();
      }, 500);
    }
    renderOnlineTimeProposalPanel();
  }

  function maybeClearExpiredOnlineTimeProposal() {
    const room = getOnlineRoomSnapshot();
    const proposal = getOnlineTimeProposal(room);
    if (!proposal || getOnlineTimeProposalSecondsLeft(proposal) > 0 || onlineTimeProposalClearing) {
      return;
    }

    const adapter = getOnlineRoomAdapter();
    if (!adapter || typeof adapter.clearExpiredTimeControlProposal !== "function") {
      return;
    }

    onlineTimeProposalClearing = true;
    Promise.resolve(adapter.clearExpiredTimeControlProposal()).catch(function (error) {
      console.warn("Online time proposal clear failed:", error);
    }).finally(function () {
      onlineTimeProposalClearing = false;
    });
  }

  function ensureOnlineClockRenderTimer() {
    const room = getOnlineRoomSnapshot();
    const shouldRun = isOnlineMode() && isOnlineTimedRoom(room) &&
      room.status === "active" && room.gameStarted && Boolean(room.clockRunningSide);

    if (!shouldRun) {
      if (onlineClockRenderTimer) {
        clearInterval(onlineClockRenderTimer);
        onlineClockRenderTimer = null;
      }
      updateOnlineBoardPlayerLabels();
      return;
    }

    if (!onlineClockRenderTimer) {
      onlineClockRenderTimer = setInterval(function () {
        updateOnlineBoardPlayerLabels();
      }, 250);
    }
    updateOnlineBoardPlayerLabels();
  }

  function isLegalMovesLockedOffMode(mode) {
    return mode === "turtle-newborn" || mode === "turtle-standard" || mode === "turtle-2";
  }

  function updateLegalMovesButtonText(mode) {
    const displayMode = twinKingsActive ? "local" : mode || currentMode;
    const lockedOff = isLegalMovesLockedOffMode(displayMode);
    const enabled = displayMode === "turtle-3" || displayMode === "bee-1" || displayMode === "bee-2" || displayMode === "bee-3" ? turtle3LegalMovesEnabled : legalMovesEnabled;

    legalMovesButton.disabled = lockedOff;
    setToolbarIconButton(legalMovesButton, "◎", t("legalMovesShort"), !lockedOff && enabled ? t("onShort") : t("offShort"), false, !lockedOff && enabled);
  }

  function updateAppHeaderTitle() {
    if (!appTitle) {
      return;
    }
    appTitle.classList.add("app-title");
    appTitle.textContent = (threePlayerPreview ? null
      : extraRules.names[chess960Preview?.variantId ?? game.variantId]?.[language]) || t("appTitle");
    if (threePlayerBadge) threePlayerBadge.textContent = language === "vi" ? "Cờ Vua 3 Người" : "Three-Player Chess";
    fitAppTitleToOneLine();
  }

  function fitAppTitleToOneLine() {
    if (!appTitle || typeof window === "undefined") {
      return;
    }

    appTitle.classList.add("app-title");
    appTitle.style.fontSize = "";

    const parent = appTitle.parentElement || document.documentElement;
    const availableWidth = Math.max(0, Math.floor((parent.clientWidth || window.innerWidth) - 24));
    if (availableWidth > 0) {
      appTitle.style.maxWidth = availableWidth + "px";
    }

    let fontSize = parseFloat(window.getComputedStyle(appTitle).fontSize);
    const minFontSize = window.innerWidth <= 390 ? 20 : 22;
    let guard = 40;

    while (guard > 0 && fontSize > minFontSize && appTitle.scrollWidth > appTitle.clientWidth + 1) {
      fontSize -= 1;
      appTitle.style.fontSize = fontSize + "px";
      guard -= 1;
    }
  }

  function updateLanguageUI() {
    document.title = t("appTitle");
    updateAppHeaderTitle();
    modeLabel.textContent = t("mode");
    playerLabel.textContent = t("player");
    botLabel.textContent = t("bot");
    if (reviewToolLink) {
      reviewToolLink.textContent = t("reviewTool");
    }
    if (authorCredit) {
      authorCredit.textContent = t("authorCredit");
    }
    if (gameHistoryTitle) {
      gameHistoryTitle.textContent = t("gameHistory");
    }
    if (gameHistorySubtitle) {
      gameHistorySubtitle.textContent = t("gameHistorySubtitle");
    }
    if (gameHistoryModalTitle) {
      gameHistoryModalTitle.textContent = t("gameHistory");
    }
    if (gameHistoryCloseButton) {
      gameHistoryCloseButton.textContent = t("gameHistoryClose");
    }
    if (gameHistoryClearAllButton) {
      gameHistoryClearAllButton.textContent = t("gameHistoryClearAll");
    }
    if (gameHistoryProfileLabel) {
      gameHistoryProfileLabel.textContent = t("profile");
    }
    if (addProfileButton) {
      addProfileButton.textContent = t("addProfile");
    }
    if (renameProfileButton) {
      renameProfileButton.textContent = t("renameProfile");
    }
    if (deleteProfileButton) {
      deleteProfileButton.textContent = t("deleteProfile");
    }
    updateGameHistoryProfileSelect();
    movesTitle.textContent = t("moves");
    document.getElementById("twinKingsMovesTitle").textContent = t("moves");
    document.getElementById("twinKingsMaterialLabel").textContent = t("materialTitle");
    if (copyHistoryButton) {
      copyHistoryButton.textContent = "📋";
      copyHistoryButton.title = t("copyMoves");
      copyHistoryButton.setAttribute("aria-label", t("copyMoves"));
    }
    twinKingsCopyHistoryButton.title = t("copyMoves");
    twinKingsCopyHistoryButton.setAttribute("aria-label", t("copyMoves"));
    if (materialAdvantageLabel) {
      materialAdvantageLabel.textContent = t("materialTitle");
    }
    resetButton.textContent = t("reset");
    if (newGameOverlayButton) {
      newGameOverlayButton.textContent = t("newGame");
    }
    if (reviewGameButton) {
      reviewGameButton.textContent = t("reviewGame");
    }
    if (returnToCurrentButton) {
      returnToCurrentButton.textContent = t("backToCurrent");
    }
    renderApplySettingsButton();
    updateEmbedFullVersionLink();
    if (clearSavedMainGameButton) {
      clearSavedMainGameButton.textContent = t("clearSavedMainGame");
    }
    if (onlineResignButton) {
      onlineResignButton.textContent = t("onlineResign");
      onlineResignButton.title = t("onlineResign");
      onlineResignButton.setAttribute("aria-label", t("onlineResign"));
    }
    if (onlineTableInfoButton) {
      updateOnlineTableInfoButtonIndicator();
    }
    if (onlineDrawButton) {
      onlineDrawButton.textContent = t("onlineDraw");
      onlineDrawButton.title = t("onlineDraw");
      onlineDrawButton.setAttribute("aria-label", t("onlineDraw"));
    }
    if (onlineLeaveButton) {
      onlineLeaveButton.textContent = t("onlineLeave");
      onlineLeaveButton.title = t("onlineLeave");
      onlineLeaveButton.setAttribute("aria-label", t("onlineLeave"));
    }
    if (notationButton) {
      notationButton.classList.add("hidden");
    }
    updateLegalMovesButtonText();
    updateIconControls();
    updateBoardThemeUI();
    updateOnlineRoomModal();
    updateOnlineEntryPanel();

    updateSelectOptionText(modeSelect, {
      local: t("localMode"),
      bot: t("botMode"),
      "turtle-newborn": t("turtleNewbornMode"),
      "turtle-standard": t("turtleStandardMode"),
      "turtle-2": t("turtle2Mode"),
      "turtle-3": t("turtle3Mode"),
      "bee-1": t("bee1Mode"),
      "bee-2": language === "vi" ? "Bee 2 - Thi lên lớp" : "Bee 2 - Promotion Test",
      online: t("onlineMode")
    });
    if (modeSelect) {
      const bee2Option = modeSelect.querySelector('option[value="bee-2"]');
      if (bee2Option) {
        bee2Option.textContent = t("bee2Mode");
      }
    }
    updateSelectOptionText(playerColorSelect, {
      w: t("white"),
      b: t("black"),
      random: t("randomPlayer")
    });
    updateSelectOptionText(botDifficultySelect, {
      random: t("random"),
      greedy: t("greedy"),
      minimax: t("minimax")
    });

    updateStatus();
    updateModeControls();
    updateControlLayout();
    updateMaterialAdvantage();
    updateReplayBanner();
    if (gameHistoryModal && !gameHistoryModal.classList.contains("hidden")) {
      renderGameHistoryModal();
    }
    if (gameOverOverlay && !gameOverOverlay.classList.contains("hidden")) {
      const onlineRoom = getOnlineRoomSnapshot();
      const onlineInfo = isOnlineMode() && onlineRoom && onlineRoom.backend === "supabase" ? getOnlineGameOverInfoFromRoom(onlineRoom) : null;
      const info = onlineInfo || getGameOverInfo(game);

      if (info.isGameOver) {
        showGameOverOverlay(info);
      }
    }
    renderMoveHistory();
    if (twinKingsActive) twinKingsUi.render();
  }

  function updateModeControls() {
    const mode = modeSelect.value;
    const variantDraft = choosingTwinKings() || choosingFourPlayer() || choosingThreePlayer() || choosingExtraGame();
    const showBotDifficulty = !variantDraft && mode === "bot";
    const showPlayerColor = !variantDraft && mode !== "online";
    const lockOnlineRoomControls = isInOnlineRoom();

    if (playerColorGroup) {
      playerColorGroup.style.display = showPlayerColor ? "" : "none";
    }
    if (botDifficultyGroup) {
      botDifficultyGroup.style.display = showBotDifficulty ? "" : "none";
    }

    if (mode === "turtle-newborn") {
      botDifficultySelect.value = "greedy";
      botDifficultySelect.disabled = true;
    } else if (mode === "turtle-standard") {
      botDifficultySelect.value = "minimax";
      botDifficultySelect.disabled = true;
    } else if (mode === "turtle-2") {
      botDifficultySelect.value = "minimax";
      botDifficultySelect.disabled = true;
    } else if (mode === "turtle-3") {
      botDifficultySelect.value = "minimax";
      botDifficultySelect.disabled = true;
    } else if (mode === "bee-1" || mode === "bee-2" || mode === "bee-3") {
      botDifficultySelect.value = "minimax";
      botDifficultySelect.disabled = true;
    } else {
      botDifficultySelect.disabled = false;
    }

    if (modeSelect) {
      modeSelect.disabled = lockOnlineRoomControls;
      modeSelect.title = lockOnlineRoomControls ? t("onlineRoomControlsGuardTitle") : "";
    }
    if (applySettingsButton) {
      applySettingsButton.disabled = lockOnlineRoomControls || variantLoading;
      applySettingsButton.title = lockOnlineRoomControls ? t("onlineRoomCreateGuard") : "";
    }

    renderVariantSettings();
    updateLegalMovesButtonText(variantDraft ? currentMode : mode);
    updateControlLayout();
    updateOnlineTableInfoButtonIndicator();
    updateOnlineEntryPanel();
  }

  function setLanguage(lang) {
    language = lang;
    notationLocale = language === "vi" ? "VI" : "EN";

    try {
      localStorage.setItem("chessLanguage", language);
    } catch (error) {
      console.warn("Could not save language preference:", error);
    }

    if (document.documentElement) {
      document.documentElement.lang = language === "vi" ? "vi" : "en";
    }
    updateLanguageUI();
    boardNoteTools.refresh();
  }

  function applyTheme() {
    document.body.classList.toggle("dark-theme", theme === "dark");
    updateAppHeaderTitle();
    updateIconControls();
  }

  function openCustomBackgroundDb() {
    return new Promise(function (resolve, reject) {
      if (!("indexedDB" in window)) {
        reject(new Error("IndexedDB is unavailable."));
        return;
      }

      const request = indexedDB.open(CUSTOM_BACKGROUND_DB_NAME, CUSTOM_BACKGROUND_DB_VERSION);
      request.onupgradeneeded = function () {
        const db = request.result;
        if (!db.objectStoreNames.contains(CUSTOM_BACKGROUND_STORE_NAME)) {
          db.createObjectStore(CUSTOM_BACKGROUND_STORE_NAME);
        }
      };
      request.onsuccess = function () {
        resolve(request.result);
      };
      request.onerror = function () {
        reject(request.error || new Error("Could not open custom background DB."));
      };
    });
  }

  function withCustomBackgroundStore(mode, callback) {
    return openCustomBackgroundDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        const transaction = db.transaction(CUSTOM_BACKGROUND_STORE_NAME, mode);
        const store = transaction.objectStore(CUSTOM_BACKGROUND_STORE_NAME);
        let request = null;

        transaction.oncomplete = function () {
          db.close();
          resolve(request ? request.result : undefined);
        };
        transaction.onerror = function () {
          db.close();
          reject(transaction.error || new Error("Custom background DB transaction failed."));
        };

        request = callback(store);
      });
    });
  }

  function saveCustomBackgroundBlob(blob) {
    return withCustomBackgroundStore("readwrite", function (store) {
      return store.put(blob, CUSTOM_BACKGROUND_RECORD_KEY);
    });
  }

  function loadCustomBackgroundBlob() {
    return withCustomBackgroundStore("readonly", function (store) {
      return store.get(CUSTOM_BACKGROUND_RECORD_KEY);
    });
  }

  function deleteCustomBackgroundBlob() {
    return withCustomBackgroundStore("readwrite", function (store) {
      return store.delete(CUSTOM_BACKGROUND_RECORD_KEY);
    });
  }

  function revokeCustomBackgroundObjectUrl() {
    if (customBackgroundObjectUrl) {
      URL.revokeObjectURL(customBackgroundObjectUrl);
      customBackgroundObjectUrl = "";
    }
  }

  function applyCustomBackground(imageUrl) {
    const hasImage = Boolean(imageUrl);
    document.body.classList.toggle("has-custom-background", hasImage);
    if (hasImage) {
      document.body.style.setProperty("--custom-background-image", "url(\"" + imageUrl.replace(/"/g, "%22") + "\")");
    } else {
      document.body.style.removeProperty("--custom-background-image");
    }
    updateCustomBackgroundUI();
  }

  function applyCustomBackgroundFromBlob(blob) {
    revokeCustomBackgroundObjectUrl();
    if (!blob) {
      applyCustomBackground("");
      return;
    }

    customBackgroundObjectUrl = URL.createObjectURL(blob);
    applyCustomBackground(customBackgroundObjectUrl);
  }

  function clearCustomBackground(options) {
    revokeCustomBackgroundObjectUrl();
    try {
      localStorage.removeItem(CUSTOM_BACKGROUND_IMAGE_STORAGE_KEY);
      localStorage.setItem(CUSTOM_BACKGROUND_ENABLED_STORAGE_KEY, "false");
    } catch (error) {}

    applyCustomBackground("");
    deleteCustomBackgroundBlob().catch(function () {});
    if (!options || !options.silent) {
      showTemporaryStatus("customBackgroundCleared", null, 1300);
    }
  }

  function loadImageFromFile(file) {
    return new Promise(function (resolve, reject) {
      const imageUrl = URL.createObjectURL(file);
      const image = new Image();
      image.onload = function () {
        URL.revokeObjectURL(imageUrl);
        resolve(image);
      };
      image.onerror = function () {
        URL.revokeObjectURL(imageUrl);
        reject(new Error("Could not load background image."));
      };
      image.src = imageUrl;
    });
  }

  function canvasToBlob(canvas, type, quality) {
    return new Promise(function (resolve, reject) {
      canvas.toBlob(function (blob) {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error("Could not encode background image."));
        }
      }, type, quality);
    });
  }

  function resizeAndCompressCustomBackground(file) {
    return loadImageFromFile(file).then(function (image) {
      const originalWidth = image.naturalWidth || image.width;
      const originalHeight = image.naturalHeight || image.height;
      const longestEdge = Math.max(originalWidth, originalHeight);
      const scale = longestEdge > CUSTOM_BACKGROUND_MAX_EDGE ? CUSTOM_BACKGROUND_MAX_EDGE / longestEdge : 1;
      const width = Math.max(1, Math.round(originalWidth * scale));
      const height = Math.max(1, Math.round(originalHeight * scale));
      const canvas = document.createElement("canvas");
      const context = canvas.getContext("2d");

      if (!context) {
        throw new Error("Canvas is unavailable.");
      }

      canvas.width = width;
      canvas.height = height;
      context.drawImage(image, 0, 0, width, height);
      return canvasToBlob(canvas, "image/jpeg", 0.86);
    });
  }

  function handleCustomBackgroundFileChange(event) {
    const input = event && event.target;
    const file = input && input.files && input.files[0];
    if (!file) {
      return;
    }

    if (CUSTOM_BACKGROUND_SUPPORTED_TYPES.indexOf(file.type) === -1) {
      showTemporaryStatus("customBackgroundUnsupported", null, 1800);
      input.value = "";
      return;
    }

    if (file.size > CUSTOM_BACKGROUND_MAX_BYTES) {
      showTemporaryStatus("customBackgroundTooLarge", null, 2200);
      input.value = "";
      return;
    }

    showTemporaryStatus("customBackgroundProcessing", null, 2200);
    resizeAndCompressCustomBackground(file).then(function (blob) {
      return saveCustomBackgroundBlob(blob).then(function () {
        return blob;
      });
    }).then(function (blob) {
      try {
        localStorage.removeItem(CUSTOM_BACKGROUND_IMAGE_STORAGE_KEY);
        localStorage.setItem(CUSTOM_BACKGROUND_ENABLED_STORAGE_KEY, "true");
      } catch (error) {}

      applyCustomBackgroundFromBlob(blob);
      closeCustomBackgroundPanel();
      showTemporaryStatus("customBackgroundApplied", null, 1300);
      input.value = "";
    }).catch(function () {
      showTemporaryStatus("customBackgroundLoadFailed", null, 1600);
      input.value = "";
    });
  }

  function setTheme(nextTheme) {
    theme = nextTheme;

    try {
      localStorage.setItem("chessTheme", theme);
    } catch (error) {
      console.warn("Could not save theme preference:", error);
    }

    applyTheme();
  }

  function applyBoardTheme(themeKey) {
    const nextTheme = BOARD_THEMES[themeKey] ? themeKey : "classic";
    const themeConfig = BOARD_THEMES[nextTheme];

    boardTheme = nextTheme;
    document.body.style.setProperty("--board-light", themeConfig.boardLight);
    document.body.style.setProperty("--board-dark", themeConfig.boardDark);
    document.body.style.setProperty("--white-piece", themeConfig.pieceWhite);
    document.body.style.setProperty("--black-piece", themeConfig.pieceBlack);
    document.body.style.setProperty("--piece-outline", themeConfig.pieceOutline);
    document.body.style.setProperty("--white-piece-stroke", themeConfig.whitePieceStroke);
    document.body.style.setProperty("--black-piece-stroke", themeConfig.blackPieceStroke);
    document.body.style.setProperty("--white-piece-shadow", themeConfig.whitePieceShadow);
    document.body.style.setProperty("--black-piece-shadow", themeConfig.blackPieceShadow);
    document.body.style.setProperty("--selected-square", themeConfig.selectedSquare);
    document.body.style.setProperty("--legal-move", themeConfig.legalMove);
    document.body.style.setProperty("--legal-capture", themeConfig.legalCapture);
    document.body.style.setProperty("--last-move", themeConfig.lastMove);
    ["boardBorder", "coordinateText", "coordinateShadow", "checkSquare"].forEach(function (name) {
      const cssName = "--" + name.replace(/[A-Z]/g, function (letter) {
        return "-" + letter.toLowerCase();
      });

      if (themeConfig[name]) {
        document.body.style.setProperty(cssName, themeConfig[name]);
      } else {
        document.body.style.removeProperty(cssName);
      }
    });
    document.body.style.setProperty("--annotation-color", themeConfig.annotationColor);
    document.body.style.setProperty("--analysis-arrow", themeConfig.analysisArrow);
    document.body.style.setProperty("--analysis-circle", themeConfig.analysisCircle);

    try {
      localStorage.setItem(BOARD_THEME_STORAGE_KEY, boardTheme);
    } catch (error) {
      console.warn("Could not save board theme preference:", error);
    }

    updateBoardThemeUI();
    if (!threePlayerPreview) renderBoard();
  }

  function applyPieceTheme(themeKey) {
    pieceTheme = PIECE_THEMES[themeKey] ? themeKey : "unicode";

    if (document.body) {
      document.body.dataset.pieceTheme = pieceTheme;
    }

    try {
      localStorage.setItem(PIECE_THEME_STORAGE_KEY, pieceTheme);
    } catch (error) {
      console.warn("Could not save piece theme preference:", error);
    }

    updateBoardThemeUI();
    renderBoard();
  }

  function toggleBoardThemePanel() {
    if (!boardThemePanel) {
      return;
    }

    boardThemePanel.classList.toggle("hidden");
  }

  function closeSettingsPopover() {
    if (settingsPopoverPanel) {
      settingsPopoverPanel.classList.add("hidden");
    }
    if (boardThemePanel) {
      boardThemePanel.classList.add("hidden");
    }
    if (settingsPopoverButton) {
      settingsPopoverButton.setAttribute("aria-expanded", "false");
    }
  }

  function toggleSettingsPopover() {
    if (!settingsPopoverPanel || !settingsPopoverButton) {
      return;
    }

    const willOpen = settingsPopoverPanel.classList.contains("hidden");
    settingsPopoverPanel.classList.toggle("hidden", !willOpen);
    settingsPopoverButton.setAttribute("aria-expanded", willOpen ? "true" : "false");
  }

  function populateSettingsPopoverControls() {
    if (!settingsPopoverPanel) {
      return;
    }

    [soundButton, languageButton, flipButton, themeButton, boardThemeAnchor, customBackgroundAnchor, legalMovesButton, premoveButton, clearSavedMainGameButton].forEach(function (control) {
      if (control && control.parentElement !== settingsPopoverPanel) {
        settingsPopoverPanel.appendChild(control);
      }
    });
  }

  function createSettingsPopoverControls() {
    const boardArea = document.querySelector(".board-area");
    const gameLayout = document.querySelector(".game-layout");

    if (!boardArea || !gameLayout || settingsPopoverAnchor) {
      return;
    }

    settingsPopoverAnchor = document.createElement("div");
    settingsPopoverAnchor.className = "settings-popover-anchor";

    settingsPopoverButton = document.createElement("button");
    settingsPopoverButton.id = "settingsPopoverButton";
    settingsPopoverButton.type = "button";
    settingsPopoverButton.className = "settings-popover-button";
    settingsPopoverButton.textContent = "\u2699";
    settingsPopoverButton.title = t("settingsButton");
    settingsPopoverButton.setAttribute("aria-label", t("settingsButton"));
    settingsPopoverButton.setAttribute("aria-expanded", "false");

    settingsPopoverPanel = document.createElement("div");
    settingsPopoverPanel.id = "settingsPopoverPanel";
    settingsPopoverPanel.className = "settings-popover-panel hidden";

    settingsPopoverAnchor.appendChild(settingsPopoverButton);
    settingsPopoverAnchor.appendChild(settingsPopoverPanel);
    gameLayout.insertBefore(settingsPopoverAnchor, boardArea.nextSibling);

    settingsPopoverButton.addEventListener("click", function (event) {
      event.stopPropagation();
      toggleSettingsPopover();
    });

    document.addEventListener("pointerdown", function (event) {
      if (!settingsPopoverPanel || settingsPopoverPanel.classList.contains("hidden")) {
        return;
      }

      if (settingsPopoverAnchor && !settingsPopoverAnchor.contains(event.target)) {
        closeSettingsPopover();
      }
    });
  }

  function createBoardThemeControls() {
    if (!controlsPanel || !legalMovesButton) {
      return;
    }

    boardThemeAnchor = document.createElement("div");
    boardThemeAnchor.className = "board-theme-anchor";

    boardThemeButton = document.createElement("button");
    boardThemeButton.id = "boardThemeButton";
    boardThemeButton.type = "button";

    boardThemePanel = document.createElement("div");
    boardThemePanel.id = "boardThemePanel";
    boardThemePanel.className = "board-theme-panel hidden";

    boardThemeTitle = document.createElement("div");
    boardThemeTitle.id = "boardThemeTitle";
    boardThemeTitle.className = "board-theme-title";

    const boardThemeField = document.createElement("label");
    boardThemeField.className = "board-theme-field";

    boardThemeLabel = document.createElement("span");
    boardThemeLabel.id = "boardThemeLabel";

    boardThemeSelect = document.createElement("select");
    boardThemeSelect.id = "boardThemeSelect";

    ["classic", "iChessRed", "ocean", "forest", "rose", "darkWood"].forEach(function (themeKey) {
      const option = document.createElement("option");
      option.value = themeKey;
      boardThemeSelect.appendChild(option);
    });

    boardThemeField.appendChild(boardThemeLabel);
    boardThemeField.appendChild(boardThemeSelect);
    boardThemePanel.appendChild(boardThemeTitle);
    boardThemePanel.appendChild(boardThemeField);
    boardThemeAnchor.appendChild(boardThemeButton);
    boardThemeAnchor.appendChild(boardThemePanel);
    if (settingsPopoverPanel) {
      settingsPopoverPanel.appendChild(boardThemeAnchor);
    } else {
      controlsPanel.insertBefore(boardThemeAnchor, legalMovesButton);
    }

    boardThemeButton.addEventListener("click", toggleBoardThemePanel);
    boardThemeSelect.addEventListener("change", function () {
      applyBoardTheme(boardThemeSelect.value);
      scheduleSaveMainGameSession();
    });

    document.addEventListener("pointerdown", function (event) {
      if (!boardThemePanel || boardThemePanel.classList.contains("hidden")) {
        return;
      }

      if (boardThemeAnchor && !boardThemeAnchor.contains(event.target)) {
        boardThemePanel.classList.add("hidden");
      }
    });

    updateBoardThemeUI();
    populateSettingsPopoverControls();
  }

  function updateCustomBackgroundUI() {
    if (!customBackgroundButton) {
      return;
    }

    const hasBackground = document.body.classList.contains("has-custom-background");
    setToolbarIconButton(customBackgroundButton, "BG", t("backgroundShort"), hasBackground ? t("onShort") : "", false, hasBackground);

    if (customBackgroundTitle) {
      customBackgroundTitle.textContent = t("customBackgroundTitle");
    }
    if (customBackgroundChooseButton) {
      customBackgroundChooseButton.textContent = t("customBackgroundChoose");
    }
    if (customBackgroundRemoveButton) {
      customBackgroundRemoveButton.textContent = t("customBackgroundRemove");
      customBackgroundRemoveButton.disabled = !hasBackground;
    }
    if (customBackgroundNote) {
      customBackgroundNote.textContent = t("customBackgroundDeviceOnly");
    }
  }

  function closeCustomBackgroundPanel() {
    if (customBackgroundPanel) {
      customBackgroundPanel.classList.add("hidden");
    }
  }

  function toggleCustomBackgroundPanel(event) {
    if (event) {
      event.stopPropagation();
    }
    if (!customBackgroundPanel) {
      return;
    }

    const willOpen = customBackgroundPanel.classList.contains("hidden");
    customBackgroundPanel.classList.toggle("hidden", !willOpen);
    if (willOpen && boardThemePanel) {
      boardThemePanel.classList.add("hidden");
    }
  }

  function createCustomBackgroundControls() {
    if (!controlsPanel || !legalMovesButton || customBackgroundAnchor) {
      return;
    }

    customBackgroundAnchor = document.createElement("div");
    customBackgroundAnchor.className = "custom-background-anchor";

    customBackgroundButton = document.createElement("button");
    customBackgroundButton.id = "customBackgroundButton";
    customBackgroundButton.type = "button";

    customBackgroundPanel = document.createElement("div");
    customBackgroundPanel.id = "customBackgroundPanel";
    customBackgroundPanel.className = "custom-background-panel hidden";

    customBackgroundTitle = document.createElement("div");
    customBackgroundTitle.className = "custom-background-title";

    customBackgroundChooseButton = document.createElement("button");
    customBackgroundChooseButton.id = "customBackgroundChooseButton";
    customBackgroundChooseButton.type = "button";

    customBackgroundRemoveButton = document.createElement("button");
    customBackgroundRemoveButton.id = "customBackgroundRemoveButton";
    customBackgroundRemoveButton.type = "button";

    customBackgroundNote = document.createElement("div");
    customBackgroundNote.className = "custom-background-note";

    customBackgroundInput = document.createElement("input");
    customBackgroundInput.id = "customBackgroundInput";
    customBackgroundInput.type = "file";
    customBackgroundInput.accept = "image/jpeg,image/png,image/webp";
    customBackgroundInput.className = "hidden";

    customBackgroundPanel.appendChild(customBackgroundTitle);
    customBackgroundPanel.appendChild(customBackgroundChooseButton);
    customBackgroundPanel.appendChild(customBackgroundRemoveButton);
    customBackgroundPanel.appendChild(customBackgroundNote);
    customBackgroundPanel.appendChild(customBackgroundInput);
    customBackgroundAnchor.appendChild(customBackgroundButton);
    customBackgroundAnchor.appendChild(customBackgroundPanel);

    if (settingsPopoverPanel) {
      settingsPopoverPanel.appendChild(customBackgroundAnchor);
    } else {
      controlsPanel.insertBefore(customBackgroundAnchor, legalMovesButton);
    }

    customBackgroundButton.addEventListener("click", toggleCustomBackgroundPanel);
    customBackgroundChooseButton.addEventListener("click", function () {
      if (customBackgroundInput) {
        customBackgroundInput.click();
      }
    });
    customBackgroundRemoveButton.addEventListener("click", function () {
      clearCustomBackground();
      closeCustomBackgroundPanel();
    });
    customBackgroundInput.addEventListener("change", handleCustomBackgroundFileChange);

    document.addEventListener("pointerdown", function (event) {
      if (!customBackgroundPanel || customBackgroundPanel.classList.contains("hidden")) {
        return;
      }

      if (customBackgroundAnchor && !customBackgroundAnchor.contains(event.target)) {
        closeCustomBackgroundPanel();
      }
    });

    updateCustomBackgroundUI();
    populateSettingsPopoverControls();
  }

  function cloneForMainGameStorage(value, fallback) {
    try {
      if (value === undefined) {
        return fallback === undefined ? null : fallback;
      }

      return JSON.parse(JSON.stringify(value));
    } catch (error) {
      return fallback === undefined ? null : fallback;
    }
  }

  function updateUndoWarningUI() {
    if (!undoButton) {
      return;
    }

    undoButton.classList.toggle("undo-used-warning", undoDebtCount > 0);
    updateIconControls();
  }

  function markUndoDebtAdded() {
    undoDebtCount += 1;
    updateUndoWarningUI();
  }

  function markUndoDebtRepaid() {
    if (undoDebtCount > 0) {
      undoDebtCount -= 1;
    }

    updateUndoWarningUI();
  }

  function resetUndoWarning() {
    undoDebtCount = 0;
    updateUndoWarningUI();
  }

  function renderApplySettingsButton() {
    if (!applySettingsButton) {
      return;
    }

    applySettingsButton.textContent = "";

    const label = document.createElement("span");
    label.textContent = t("applySettings");
    applySettingsButton.appendChild(label);

    if (applySettingsPending) {
      const star = document.createElement("span");
      star.className = "apply-pending-star";
      star.textContent = "*";
      applySettingsButton.appendChild(star);
    }

    applySettingsButton.classList.toggle("apply-pending", applySettingsPending);
  }

  function setApplySettingsPending(isPending) {
    applySettingsPending = Boolean(isPending);
    renderApplySettingsButton();
  }

  function getMainGameHistoryLength() {
    return isTurtle1Mode() ? turtleMoveHistory.length : game.history().length;
  }

  function createMainGameSnapshot() {
    const gameOverInfo = getGameOverInfo(game);
    const historyLength = getMainGameHistoryLength();
    const storedReplayPly = isReplayMode ? Math.max(0, Math.min(Number(replayPly) || 0, historyLength)) : null;

    return {
      version: MAIN_GAME_STORAGE_VERSION,
      savedAt: new Date().toISOString(),
      fen: game.fen(),
      mode: currentMode === "online" ? "local" : currentMode,
      playerColor: playerColor,
      botDifficulty: botDifficulty,
      currentTurn: game.turn(),
      ...(game.variantId ? { variant: game.variantId, lives: game.lives?.(), setup: game.setup } : {}),
      ...(isDuckGame() ? { duckInitialFen: game.initialFen(), duckDraft: duckDraft?.move } : {}),
      ...(game.variantId === "atomic" ? { atomicInitialFen: game.initialFen() } : {}),
      isGameOver: isTurtle1Mode() ? turtleGameOver : gameOverInfo.isGameOver,
      gameOverInfo: cloneForMainGameStorage(gameOverInfo, null),
      gameOverReviewDismissed: gameOverReviewDismissed,
      savedCurrentGameHistoryId: savedCurrentGameHistoryId,
      mainGameHistoryId: mainGameHistoryId,
      history: cloneForMainGameStorage(game.history({ verbose: true }), []),
      redoStack: cloneForMainGameStorage(redoStack, []),
      turtleMoveHistory: cloneForMainGameStorage(turtleMoveHistory, []),
      ...(isTurtle1Mode() ? { turtleStateVersion: 1 } : {}),
      turtleRedoStack: cloneForMainGameStorage(turtleRedoStack, []),
      turtleGameOver: turtleGameOver,
      turtleWinner: turtleWinner,
      turtleEndStatusKey: turtleEndStatusKey,
      turtleEndStatusParams: cloneForMainGameStorage(turtleEndStatusParams, {}),
      awaitingTurtleLastResistance: awaitingTurtleLastResistance,
      turtleLastResistanceState: cloneForMainGameStorage(turtleLastResistanceState, null),
      awaitingTurtleKingCapture: awaitingTurtleKingCapture,
      turtleKingCaptureState: cloneForMainGameStorage(turtleKingCaptureState, null),
      turtle2LeftKingCount: turtle2LeftKingCount,
      turtle2WarningHistory: cloneForMainGameStorage(turtle2WarningHistory, []),
      turtle2WarningRedoStack: cloneForMainGameStorage(turtle2WarningRedoStack, []),
      turtle2KingCaptureEnabled: turtle2KingCaptureEnabled,
      turtle2PenaltyGameOver: turtle2PenaltyGameOver,
      turtle2ActiveWarningKey: turtle2ActiveWarningKey,
      turtle2WarningKingSquare: turtle2WarningKingSquare,
      turtle2PenaltyKingSquare: turtle2PenaltyKingSquare,
      isReplayMode: isReplayMode,
      replayPly: storedReplayPly,
      language: language,
      notationLocale: notationLocale,
      theme: theme,
      boardTheme: boardTheme,
      pieceTheme: pieceTheme,
      boardFlipped: boardFlipped,
      soundEnabled: soundEnabled,
      legalMovesEnabled: legalMovesEnabled,
      turtle3LegalMovesEnabled: turtle3LegalMovesEnabled,
      lastMove: cloneForMainGameStorage(lastMove, null),
      undoCount: undoCount,
      lastBotMove: cloneForMainGameStorage(lastBotMove, null)
    };
  }

  function gameStorageKey(variant = game.variantId) {
    return variant ? "ichessVariants." + variant + ".session.v1" : MAIN_GAME_STORAGE_KEY;
  }

  function rememberExtraGame(variant) {
    try {
      if (variant) localStorage.setItem(EXTRA_ACTIVE_KEY, variant);
      else localStorage.removeItem(EXTRA_ACTIVE_KEY);
    } catch {}
  }

  function saveMainGameSession() {
    if (twinKingsActive || fourPlayerUi || game.variantId && isOnlineMode()) return;
    if (isOnlineMode() && getOnlineBackendState()) {
      const room = getOnlineRoomSnapshot();
      if (!room || !room.positionVerified || room.moveSubmitPending) return;
    }
    if (isRestoringMainGameSession) {
      return;
    }

    try {
      localStorage.setItem(gameStorageKey(), JSON.stringify(createMainGameSnapshot()));
    } catch (error) {
      console.warn("Could not save main game session:", error);
    }
  }

  function scheduleSaveMainGameSession(delay) {
    if (twinKingsActive || fourPlayerUi || game.variantId && isOnlineMode()) return;
    if (isOnlineMode() && getOnlineBackendState()) {
      const room = getOnlineRoomSnapshot();
      if (!room || !room.positionVerified || room.moveSubmitPending) return;
    }
    if (isRestoringMainGameSession) {
      return;
    }

    if (mainGameSaveTimer) {
      clearTimeout(mainGameSaveTimer);
    }

    mainGameSaveTimer = setTimeout(function () {
      mainGameSaveTimer = null;
      saveMainGameSession();
    }, typeof delay === "number" ? delay : 120);
  }

  function removeSavedMainGameSession(key = gameStorageKey()) {
    if (mainGameSaveTimer) {
      clearTimeout(mainGameSaveTimer);
      mainGameSaveTimer = null;
    }

    try {
      localStorage.removeItem(key);
    } catch (error) {
      console.warn("Could not clear main game session:", error);
    }
  }

  function clearSavedMainGameSession() {
    removeSavedMainGameSession();
    showTemporaryStatus("savedMainGameCleared", {}, 1400);
  }

  function restoreStandardGameHistory(savedHistory, savedFen) {
    const moves = Array.isArray(savedHistory) ? savedHistory : [];

    game.reset();

    if (!moves.length) {
      if (savedFen && savedFen !== game.fen()) {
        return game.variantId === "chess960" ? false : Boolean(game.load(savedFen));
      }
      return true;
    }

    for (let index = 0; index < moves.length; index++) {
      const move = moves[index];
      const appliedMove = game.move(isDuckGame() ? duckMoveInput(move) : {
        from: move.from,
        to: move.to,
        promotion: move.promotion || "q"
      });

      if (!appliedMove) {
        game.reset();
        return !game.variantId && savedFen ? Boolean(game.load(savedFen)) : false;
      }
    }

    return true;
  }

  function restoreTurtleGameState(savedData) {
    const restoredHistory = Array.isArray(savedData.turtleMoveHistory) ? cloneForMainGameStorage(savedData.turtleMoveHistory, []) : [];
    const restoredRedo = Array.isArray(savedData.turtleRedoStack) ? cloneForMainGameStorage(savedData.turtleRedoStack, []) : [];
    let targetFen = savedData.fen || restoredHistory.at(-1)?.fenAfter;
    if (!savedData.turtleStateVersion && targetFen) {
      const future = restoredRedo.slice().reverse().flatMap(group => Array.isArray(group) ? group.slice().reverse() : [group]);
      let previous = captureRules.parse(restoredHistory[0]?.fenBefore ?? future[0]?.fenBefore ?? targetFen);
      function upgrade(move) {
        const before = captureRules.parse(move.fenBefore);
        previous = { ...previous, board: before.board, turn: before.turn };
        const from = captureRules.squares.indexOf(move.from);
        const to = captureRules.squares.indexOf(move.to);
        const captured = before.board[to]?.toLowerCase();
        const flags = move.piece === "p" && Math.abs(to - from) === 16 ? "b" : captured ? "c" : "n";
        const enriched = { ...move, flags, ...(captured ? { captured, capturedSquare: move.to } : {}) };
        const next = captureRules.advance(previous, enriched);
        if (!next) return;
        const after = captureRules.parse(move.fenAfter);
        Object.assign(move, enriched, { fenBefore: captureRules.fen(previous) });
        previous = { ...next, board: after.board, turn: after.turn, fullmove: after.fullmove };
        move.fenAfter = captureRules.fen(previous);
      }
      restoredHistory.forEach(upgrade);
      if (restoredHistory.length) {
        const position = captureRules.parse(targetFen);
        targetFen = captureRules.fen({ ...position, castling: previous.castling, ep: previous.ep, halfmove: previous.halfmove });
      }
      future.forEach(upgrade);
    }

    game.reset();
    if (targetFen && !game.load(targetFen)) {
      return false;
    }

    turtleMoveHistory = restoredHistory;
    turtleRedoStack = restoredRedo;
    return true;
  }

  function restoreMainGameSession(variant) {
    let savedData = null;
    const storageKey = variant ? gameStorageKey(variant) : MAIN_GAME_STORAGE_KEY;

    try {
      const raw = localStorage.getItem(storageKey);
      if (!raw) {
        return false;
      }
      savedData = JSON.parse(raw);
    } catch (error) {
      console.warn("Could not read main game session:", error);
      removeSavedMainGameSession(storageKey);
      showTemporaryStatus("savedMainGameRestoreFailed", {}, 1800);
      return false;
    }

    if (!savedData || savedData.version !== MAIN_GAME_STORAGE_VERSION || (savedData.variant ?? null) !== (variant ?? null)) {
      removeSavedMainGameSession(storageKey);
      return false;
    }

    isRestoringMainGameSession = true;
    try {
      cancelPendingBee3Move();
      resetInteractionState();
      clearLearningState();

      if (variant === "chess960" && !savedData.setup) throw new Error("Missing Chess960 setup");
      game = variant ? extraRules.create(Chess, variant, savedData.setup ?? savedData.duckInitialFen ?? savedData.atomicInitialFen) : new Chess();
      if (variant === "chess960" && savedData.setup.fen !== game.setup.fen) throw new Error("Mismatched Chess960 setup");
      currentMode = variant && savedData.mode === "bot" ? "bot" : normalizeSelectableMode(savedData.mode || "local");
      if (variant) selectExtraGame(variant, currentMode, savedData.playerColor);
      playerColor = savedData.playerColor === "b" ? "b" : "w";
      botDifficulty = savedData.botDifficulty || "random";
      language = savedData.language === "en" ? "en" : "vi";
      notationLocale = language === "vi" ? "VI" : "EN";
      theme = savedData.theme === "dark" ? "dark" : "light";
      boardTheme = BOARD_THEMES[savedData.boardTheme] ? savedData.boardTheme : "classic";
      pieceTheme = savedData.pieceTheme === "unicode" ? "iChess" :
        PIECE_THEMES[savedData.pieceTheme] ? savedData.pieceTheme : loadPieceTheme();
      boardFlipped = Boolean(savedData.boardFlipped);
      soundEnabled = savedData.soundEnabled !== false;
      legalMovesEnabled = savedData.legalMovesEnabled !== false;
      turtle3LegalMovesEnabled = Boolean(savedData.turtle3LegalMovesEnabled);

      if (!variant) modeSelect.value = currentMode;
      playerColorSelect.value = playerColor;
      botDifficultySelect.value = botDifficulty;

      const restoredBoard = isTurtle1Mode() ?
        restoreTurtleGameState(savedData) :
        restoreStandardGameHistory(savedData.history, savedData.fen);

      if (!restoredBoard || variant && game.fen() !== savedData.fen) {
        throw new Error("Could not restore saved board position.");
      }
      if (isDuckGame() && savedData.duckDraft && (currentMode !== "bot" || game.turn() === playerColor)) {
        const draft = game.preview(savedData.duckDraft);
        if (draft?.targets.length) duckDraft = draft;
      }

      redoStack = Array.isArray(savedData.redoStack) ? cloneForMainGameStorage(savedData.redoStack, []) : [];
      turtleGameOver = Boolean(savedData.turtleGameOver);
      turtleWinner = savedData.turtleWinner || null;
      turtleEndStatusKey = savedData.turtleEndStatusKey || "turtleKingLost";
      turtleEndStatusParams = cloneForMainGameStorage(savedData.turtleEndStatusParams, {});
      awaitingTurtleLastResistance = Boolean(savedData.awaitingTurtleLastResistance);
      turtleLastResistanceState = cloneForMainGameStorage(savedData.turtleLastResistanceState, null);
      awaitingTurtleKingCapture = Boolean(savedData.awaitingTurtleKingCapture);
      turtleKingCaptureState = cloneForMainGameStorage(savedData.turtleKingCaptureState, null);
      turtle2LeftKingCount = Number(savedData.turtle2LeftKingCount) || 0;
      turtle2WarningHistory = Array.isArray(savedData.turtle2WarningHistory) ? cloneForMainGameStorage(savedData.turtle2WarningHistory, []) : [];
      turtle2WarningRedoStack = Array.isArray(savedData.turtle2WarningRedoStack) ? cloneForMainGameStorage(savedData.turtle2WarningRedoStack, []) : [];
      turtle2KingCaptureEnabled = Boolean(savedData.turtle2KingCaptureEnabled || turtle2LeftKingCount >= 2);
      turtle2PenaltyGameOver = Boolean(savedData.turtle2PenaltyGameOver);
      turtle2ActiveWarningKey = savedData.turtle2ActiveWarningKey || null;
      turtle2WarningKingSquare = savedData.turtle2WarningKingSquare || null;
      turtle2PenaltyKingSquare = savedData.turtle2PenaltyKingSquare || null;
      gameOverReviewDismissed = Boolean(savedData.gameOverReviewDismissed);
      savedCurrentGameHistoryId = savedData.savedCurrentGameHistoryId || null;
      mainGameHistoryId = savedData.mainGameHistoryId || savedCurrentGameHistoryId;
      undoCount = Number(savedData.undoCount) || 0;
      lastBotMove = cloneForMainGameStorage(savedData.lastBotMove, null);
      lastMove = cloneForMainGameStorage(savedData.lastMove, null);
      if (!lastMove) {
        updateLastMoveFromHistory();
      }

      const historyLength = getReplaySourceHistory().length;
      if (savedData.isReplayMode && historyLength) {
        isReplayMode = true;
        replayPly = Math.max(0, Math.min(Number(savedData.replayPly) || 0, historyLength));
        replayGame = buildReplayGameToPly(replayPly);
      } else {
        isReplayMode = false;
        replayPly = null;
        replayGame = null;
      }

      document.documentElement.lang = language === "vi" ? "vi" : "en";
      applyTheme();
      applyBoardTheme(boardTheme);
      applyPieceTheme(pieceTheme);
      updateModeControls();
      updateLanguageUI();
      renderBoard();
      showTemporaryStatus("savedMainGameRestored", {}, 1400);
      if (!isReplayMode && isBotTurn()) {
        scheduleBotMove();
      }
      return true;
    } catch (error) {
      console.warn("Could not restore main game session:", error);
      removeSavedMainGameSession(storageKey);
      game.reset();
      resetInteractionState();
      clearLearningState();
      showTemporaryStatus("savedMainGameRestoreFailed", {}, 1800);
      return false;
    } finally {
      isRestoringMainGameSession = false;
    }
  }

  function getDefaultProfile() {
    return {
      id: "default",
      name: t("defaultProfileName"),
      createdAt: new Date(0).toISOString()
    };
  }

  function normalizePlayerProfile(profile) {
    if (!profile || typeof profile !== "object") {
      return null;
    }

    const id = String(profile.id || "").trim();
    const name = String(profile.name || "").trim();
    if (!id || !name) {
      return null;
    }

    return {
      id: id,
      name: name,
      createdAt: profile.createdAt || new Date().toISOString()
    };
  }

  function loadPlayerProfiles() {
    let profiles = [];

    try {
      const raw = localStorage.getItem(PLAYER_PROFILES_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      profiles = Array.isArray(parsed) ? parsed.map(normalizePlayerProfile).filter(Boolean) : [];
    } catch (error) {
      console.warn("Could not read player profiles:", error);
      profiles = [];
    }

    const hasDefault = profiles.some(function (profile) {
      return profile.id === "default";
    });
    if (!hasDefault) {
      profiles.unshift(getDefaultProfile());
    }

    return profiles;
  }

  function savePlayerProfiles(profiles) {
    try {
      localStorage.setItem(PLAYER_PROFILES_STORAGE_KEY, JSON.stringify(profiles));
    } catch (error) {
      console.warn("Could not save player profiles:", error);
    }
  }

  function getCurrentProfileId() {
    try {
      const savedId = localStorage.getItem(CURRENT_PROFILE_STORAGE_KEY);
      const profiles = loadPlayerProfiles();
      if (profiles.some(function (profile) { return profile.id === savedId; })) {
        return savedId;
      }
    } catch (error) {
      // Fall through to default.
    }
    return "default";
  }

  function setCurrentProfileId(profileId) {
    try {
      localStorage.setItem(CURRENT_PROFILE_STORAGE_KEY, profileId || "default");
    } catch (error) {
      console.warn("Could not save current profile:", error);
    }
  }

  function getCurrentProfile() {
    const profiles = loadPlayerProfiles();
    const currentId = getCurrentProfileId();
    return profiles.find(function (profile) {
      return profile.id === currentId;
    }) || getDefaultProfile();
  }

  function getHistoryItemProfile(item) {
    const profiles = loadPlayerProfiles();
    const profileId = item && item.profileId ? String(item.profileId) : "default";
    const profile = profiles.find(function (candidate) {
      return candidate.id === profileId;
    });

    if (profile) {
      return profile;
    }

    return {
      id: profileId || "default",
      name: item && item.profileName ? String(item.profileName) : t("defaultProfileName"),
      createdAt: ""
    };
  }

  function getSelectedHistoryProfileFilter() {
    if (!gameHistoryProfileSelect || !gameHistoryProfileSelect.value) {
      return getCurrentProfileId();
    }
    return gameHistoryProfileSelect.value;
  }

  function getSelectedEditableProfileId(actionKey) {
    const selectedId = getSelectedHistoryProfileFilter();
    if (!selectedId || selectedId === "all") {
      showTemporaryStatus(actionKey === "rename" ? "chooseProfileToRename" : "chooseProfileToDelete", {}, 1400);
      return null;
    }
    return selectedId;
  }

  function updateProfileActionButtons() {
    const selectedId = getSelectedHistoryProfileFilter();
    if (renameProfileButton) {
      renameProfileButton.disabled = !selectedId || selectedId === "all" || selectedId === "default";
      renameProfileButton.title = selectedId === "default" ? t("defaultProfileCannotRename") : "";
    }
    if (deleteProfileButton) {
      deleteProfileButton.disabled = !selectedId || selectedId === "all" || selectedId === "default";
      deleteProfileButton.title = selectedId === "default" ? t("defaultProfileCannotDelete") : "";
    }
  }

  function updateGameHistoryProfileSelect() {
    if (!gameHistoryProfileSelect) {
      return;
    }

    const previousValue = gameHistoryProfileSelect.value || getCurrentProfileId();
    const profiles = loadPlayerProfiles();
    gameHistoryProfileSelect.innerHTML = "";

    const allOption = document.createElement("option");
    allOption.value = "all";
    allOption.textContent = t("allProfiles");
    gameHistoryProfileSelect.appendChild(allOption);

    profiles.forEach(function (profile) {
      const option = document.createElement("option");
      option.value = profile.id;
      option.textContent = profile.id === "default" ? t("defaultProfileName") : profile.name;
      gameHistoryProfileSelect.appendChild(option);
    });

    const nextValue = Array.prototype.some.call(gameHistoryProfileSelect.options, function (option) {
      return option.value === previousValue;
    }) ? previousValue : getCurrentProfileId();
    gameHistoryProfileSelect.value = nextValue;
    updateProfileActionButtons();
  }

  function addPlayerProfile() {
    if (typeof window.prompt !== "function") {
      return;
    }

    const name = String(window.prompt(t("enterProfileName")) || "").trim();
    if (!name) {
      return;
    }

    const profiles = loadPlayerProfiles();
    const nameExists = profiles.some(function (profile) {
      return profile.name.trim().toLowerCase() === name.toLowerCase();
    });
    if (nameExists) {
      showTemporaryStatus("profileNameExists", {}, 1400);
      return;
    }

    const profile = {
      id: "profile-" + Date.now() + "-" + profiles.length,
      name: name,
      createdAt: new Date().toISOString()
    };

    profiles.push(profile);
    savePlayerProfiles(profiles);
    setCurrentProfileId(profile.id);
    updateGameHistoryProfileSelect();
    if (gameHistoryProfileSelect) {
      gameHistoryProfileSelect.value = profile.id;
    }
    renderGameHistoryModal();
    showTemporaryStatus("profileCreated", {}, 1200);
  }

  function renameSelectedProfile() {
    const profileId = getSelectedEditableProfileId("rename");
    if (!profileId) {
      return;
    }
    if (profileId === "default") {
      showTemporaryStatus("defaultProfileCannotRename", {}, 1400);
      return;
    }
    if (typeof window.prompt !== "function") {
      return;
    }

    const profiles = loadPlayerProfiles();
    const profile = profiles.find(function (candidate) {
      return candidate.id === profileId;
    });
    if (!profile) {
      return;
    }

    const newName = String(window.prompt(t("enterNewProfileName"), profile.name) || "").trim();
    if (!newName || newName === profile.name) {
      return;
    }

    const nameExists = profiles.some(function (candidate) {
      return candidate.id !== profileId && candidate.name.trim().toLowerCase() === newName.toLowerCase();
    });
    if (nameExists) {
      showTemporaryStatus("profileNameExists", {}, 1400);
      return;
    }

    profile.name = newName;
    savePlayerProfiles(profiles);

    const items = loadGameHistoryItems();
    let changedHistory = false;
    items.forEach(function (item) {
      if (item && item.profileId === profileId) {
        item.profileName = newName;
        changedHistory = true;
      }
    });
    if (changedHistory) {
      saveGameHistoryItems(items);
    }

    updateGameHistoryProfileSelect();
    if (gameHistoryProfileSelect) {
      gameHistoryProfileSelect.value = profileId;
    }
    renderGameHistoryModal();
    showTemporaryStatus("profileRenamed", {}, 1200);
  }

  function deleteSelectedProfile() {
    const profileId = getSelectedEditableProfileId("delete");
    if (!profileId) {
      return;
    }
    if (profileId === "default") {
      showTemporaryStatus("defaultProfileCannotDelete", {}, 1400);
      return;
    }

    const profiles = loadPlayerProfiles();
    const profile = profiles.find(function (candidate) {
      return candidate.id === profileId;
    });
    if (!profile) {
      return;
    }

    const items = loadGameHistoryItems();
    const hasGames = items.some(function (item) {
      return getHistoryItemProfile(item).id === profileId;
    });
    const confirmKey = hasGames ? "confirmDeleteProfileMoveGames" : "confirmDeleteProfile";
    if (typeof window.confirm === "function" && !window.confirm(t(confirmKey))) {
      return;
    }

    savePlayerProfiles(profiles.filter(function (candidate) {
      return candidate.id !== profileId;
    }));

    if (hasGames) {
      const defaultName = t("defaultProfileName");
      items.forEach(function (item) {
        if (getHistoryItemProfile(item).id === profileId) {
          item.profileId = "default";
          item.profileName = defaultName;
        }
      });
      saveGameHistoryItems(items);
    }

    if (getCurrentProfileId() === profileId) {
      setCurrentProfileId("default");
    }
    updateGameHistoryProfileSelect();
    if (gameHistoryProfileSelect) {
      gameHistoryProfileSelect.value = "default";
    }
    renderGameHistoryModal();
    showTemporaryStatus(hasGames ? "profileDeletedMovedGames" : "profileDeleted", {}, 1400);
  }

  function loadGameHistoryItems(strict = false) {
    try {
      const raw = localStorage.getItem(MAIN_GAME_HISTORY_STORAGE_KEY);
      if (!raw) {
        return [];
      }

      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter(function (item) {
        return item && item.id && item.savedAt;
      }) : strict ? null : [];
    } catch (error) {
      console.warn("Could not read game history:", error);
      return strict ? null : [];
    }
  }

  function saveGameHistoryItems(items) {
    const safeItems = Array.isArray(items) ? items.slice(0, MAIN_GAME_HISTORY_LIMIT) : [];

    try {
      localStorage.setItem(MAIN_GAME_HISTORY_STORAGE_KEY, JSON.stringify(safeItems));
      return true;
    } catch (error) {
      console.warn("Could not save game history:", error);
      return false;
    }
  }

  function getModeLabelForHistory(mode, locale) {
    const labels = {
      vi: {
        local: "2 người cùng máy",
        bot: "Người chơi vs Máy",
        "turtle-newborn": "Turtle 1 - Sơ sinh",
        "turtle-standard": "Turtle 1 - Thi lên lớp",
        "turtle-2": "Turtle 2 - Thi lên lớp",
        "turtle-3": "Turtle 3 - Thi lên lớp",
        "bee-1": "Bee 1 - Thi lên lớp",
        "bee-2": "Bee 2 - Thi lên lớp",
        "bee-3": "Bee 3 - Boss cuối"
      },
      en: {
        local: "Local 2 Players",
        bot: "Player vs Bot",
        "turtle-newborn": "Turtle 1 - Newborn",
        "turtle-standard": "Turtle 1 - Promotion Test",
        "turtle-2": "Turtle 2 - Promotion Test",
        "turtle-3": "Turtle 3 - Promotion Test",
        "bee-1": "Bee 1 - Test",
        "bee-2": "Bee 2 - Test",
        "bee-3": "Bee 3 - Final Boss"
      }
    };

    const dictionary = labels[locale] || labels.en;
    return dictionary[mode] || mode || "Unknown";
  }

  function getResultLabelsForHistory(reason, winnerColor) {
    if (reason === "unfinished") return { resultVi: "Chưa hoàn thành", resultEn: "Unfinished" };
    if (winnerColor === "w") {
      return {
        resultVi: "Trắng thắng",
        resultEn: "White wins"
      };
    }

    if (winnerColor === "b") {
      return {
        resultVi: "Đen thắng",
        resultEn: "Black wins"
      };
    }

    return {
      resultVi: "Hòa",
      resultEn: "Draw"
    };
  }

  function getWinnerColorFromGameOverInfo(info) {
    if (!info || !info.winner) {
      return null;
    }

    return info.winner === "white" ? "w" : info.winner === "black" ? "b" : null;
  }

  function buildMoveHistoryTextForLocale(locale, historyInput) {
    const history = historyInput || (isTurtle1Mode() ? turtleMoveHistory : game.history({ verbose: true }));
    const lines = [];

    for (let index = 0; index < history.length; index += 2) {
      const whiteSan = history[index] && history[index].san ? formatMoveSAN(history[index].san, locale) : "";
      const blackSan = history[index + 1] && history[index + 1].san ? formatMoveSAN(history[index + 1].san, locale) : "";
      const line = Math.floor(index / 2) + 1 + ". " + whiteSan + (blackSan ? " " + blackSan : "");
      lines.push(line.trim());
    }

    return lines.join("\n");
  }

  function getExtraModeLabel(variant, mode, locale) {
    return extraRules.names[variant][locale] + " · " +
      (mode === "bot" ? (variant === "chess960" ? "Bot" : extraText.extraBot[locale]) : getModeLabelForHistory(mode, locale));
  }

  function getVariantHistoryClock() {
    const room = getOnlineRoomSnapshot();
    if (!room?.timeControl) return undefined;
    return { control: room.timeControl, whiteMs: room.whiteTimeMs, blackMs: room.blackTimeMs };
  }

  function createCompletedGameHistoryItem(reason, winnerColor) {
    const history = isTurtle1Mode() ? turtleMoveHistory.slice() : game.history({ verbose: true });
    const resultLabels = getResultLabelsForHistory(reason, winnerColor);
    const savedAt = new Date().toISOString();
    const finalFen = game.fen();
    const profile = getCurrentProfile();

    const variant = game.variantId;
    const variantResult = variant ? { winner: winnerColor, state: reason === "unfinished" ? "ongoing" :
      winnerColor ? "win" : "draw", reason: reason === "drawAgreement" ? "draw-agreement" : reason } : null;
    const modeLabel = locale => variant
      ? getExtraModeLabel(variant, currentMode, locale)
      : getModeLabelForHistory(currentMode, locale);
    const notation = locale => {
      const text = buildMoveHistoryTextForLocale(locale, history);
      return isTurtle1Mode() ? captureRules.turtleRecord(text, history[0]?.fenBefore ?? game.fen()) :
        extraRules.record(variant, text, variantResult, game.setup ?? game.initialFen?.());
    };

    return {
      ...(variant ? { variant, lives: game.lives?.(), setup: game.setup } : {}),
      ...(isDuckGame() ? { initialFen: game.initialFen(), duck: game.duckSquare(), turns: history } : {}),
      ...((game.setup || isDuckGame() || game.variantId === "atomic") && isOnlineMode() ? { clock: getVariantHistoryClock() } : {}),
      id: (variant && getOnlineRoomSnapshot()?.roomId ? "room-" + getOnlineRoomSnapshot().roomId + "-" + getOnlineRoomSnapshot().gameNumber : null) ||
        mainGameHistoryId || (mainGameHistoryId = crypto.randomUUID()),
      savedAt: savedAt,
      mode: currentMode,
      modeLabelVi: modeLabel("vi"),
      modeLabelEn: modeLabel("en"),
      profileId: profile.id,
      profileName: profile.name,
      playerColor: playerColor,
      result: resultLabels.resultEn,
      resultVi: resultLabels.resultVi,
      resultEn: resultLabels.resultEn,
      reason: reason || "unknown",
      moveCount: Math.ceil(history.length / 2),
      plyCount: history.length,
      notationLocale: notationLocale,
      movesTextEn: notation("EN"),
      movesTextVi: notation("VI"),
      finalFen: finalFen,
      turtleMoveHistory: isTurtle1Mode() ? cloneForMainGameStorage(turtleMoveHistory, []) : [],
      source: "main"
    };
  }

  function saveCompletedGameToHistory(reason, winnerColor) {
    if (isRestoringMainGameSession || savedCurrentGameHistoryId || !getMainGameHistoryLength()) return true;
    const previous = loadGameHistoryItems(true);
    let item = createCompletedGameHistoryItem(reason, winnerColor);
    const prior = previous?.find(existing => existing.id === item.id);
    if (prior && prior.reason !== "unfinished" && (prior.reason !== item.reason || prior.movesTextEn !== item.movesTextEn)) {
      mainGameHistoryId = null;
      item = createCompletedGameHistoryItem(reason, winnerColor);
    }
    const items = previous?.filter(function (existing) {
      return existing.id !== item.id;
    });
    if (!items || !saveGameHistoryItems([item, ...items])) {
      showTemporaryStatus("historySaveFailed", null, 4000);
      return false;
    }
    if (reason !== "unfinished") savedCurrentGameHistoryId = item.id;
    scheduleSaveMainGameSession();
    return true;
  }

  function archiveMainGame(room = getOnlineRoomSnapshot()) {
    if (turtleGameOver) return saveCompletedGameToHistory("capture-king", turtleWinner);
    if (turtle2PenaltyGameOver) return saveCompletedGameToHistory("capture-king", oppositeColor(playerColor));
    const result = (isOnlineMode() && getOnlineGameOverInfoFromRoom(room)) || getGameOverInfo(game);
    return saveCompletedGameToHistory(result.isGameOver ? result.reasonKey : "unfinished",
      getWinnerColorFromGameOverInfo(result));
  }

  function formatHistoryDate(savedAt) {
    const date = new Date(savedAt);

    if (Number.isNaN(date.getTime())) {
      return savedAt || "";
    }

    if (language === "vi") {
      return date.toLocaleString("vi-VN", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
      });
    }

    return date.toLocaleString("en-CA", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit"
    });
  }

  function copyTextToClipboard(text, successKey, failKey) {
    const onSuccess = function () {
      showTemporaryStatus(successKey, {}, 1200);
    };
    const onFail = function (error) {
      console.warn("Copy failed:", error);
      if (typeof window.prompt === "function") {
        window.prompt(t("copyMoves"), text);
      } else {
        showTemporaryStatus(failKey || "copyMovesFail", {}, 1400);
      }
    };

    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      navigator.clipboard.writeText(text).then(onSuccess).catch(onFail);
      return;
    }

    try {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.setAttribute("readonly", "readonly");
      textarea.style.position = "fixed";
      textarea.style.left = "-9999px";
      document.body.appendChild(textarea);
      textarea.select();
      if (document.execCommand && document.execCommand("copy")) {
        onSuccess();
      } else {
        onFail(new Error("document.execCommand copy returned false"));
      }
      document.body.removeChild(textarea);
    } catch (error) {
      onFail(error);
    }
  }

  function getHistoryModeLabel(item) {
    if (extraRules.isVariant(item.variant) && item.mode === "bot") return getExtraModeLabel(item.variant, item.mode, language);
    return language === "vi" ? item.modeLabelVi || item.mode : item.modeLabelEn || item.mode;
  }

  function copyHistoryItemNotation(item) {
    const text = getCurrentNotationLocale() === "VI" ? item.movesTextVi || item.movesTextEn : item.movesTextEn || item.movesTextVi;

    copyTextToClipboard(text || "", "gameHistoryCopied", "copyMovesFail");
  }

  function openHistoryItemInReplay(item) {
    const outputNotation = getCurrentNotationLocale();
    const inputText = outputNotation === "VI" ? item.movesTextVi || item.movesTextEn : item.movesTextEn || item.movesTextVi;
    const modeLabel = getHistoryModeLabel(item);
    const resultLabel = language === "vi" ? item.resultVi || item.result : item.resultEn || item.result;
    const profile = getHistoryItemProfile(item);
    const handoff = {
      source: "history",
      createdAt: new Date().toISOString(),
      historyItemId: item.id,
      profileId: profile.id,
      profileName: profile.name,
      inputText: inputText || "",
      inputNotation: outputNotation,
      outputNotation: outputNotation,
      language: language,
      title: profile.name + " · " + modeLabel,
      modeLabel: modeLabel,
      resultLabel: resultLabel
    };

    try {
      localStorage.setItem(REPLAY_HISTORY_HANDOFF_KEY, JSON.stringify(handoff));
      showTemporaryStatus("openedHistoryInReplay", {}, 800);
      window.location.href = "replay/";
    } catch (error) {
      console.warn("Could not open history game in replay:", error);
      copyTextToClipboard(inputText || "", "gameHistoryCopied", "copyMovesFail");
    }
  }

  function deleteHistoryItem(id) {
    const items = loadGameHistoryItems().filter(function (item) {
      return item.id !== id;
    });
    saveGameHistoryItems(items);
    renderGameHistoryModal();
    showTemporaryStatus("gameHistoryDeleted", {}, 1200);
  }

  function clearAllGameHistory() {
    if (typeof window.confirm === "function" && !window.confirm(t("gameHistoryClearConfirm"))) {
      return;
    }

    try {
      localStorage.removeItem(MAIN_GAME_HISTORY_STORAGE_KEY);
    } catch (error) {
      console.warn("Could not clear game history:", error);
      saveGameHistoryItems([]);
    }
    renderGameHistoryModal();
    showTemporaryStatus("gameHistoryCleared", {}, 1200);
  }

  function renderGameHistoryModal() {
    if (!gameHistoryList) {
      return;
    }

    updateGameHistoryProfileSelect();
    const profileFilter = getSelectedHistoryProfileFilter();
    const allItems = loadGameHistoryItems();
    const items = profileFilter === "all" ? allItems : allItems.filter(function (item) {
      return getHistoryItemProfile(item).id === profileFilter;
    });
    gameHistoryList.innerHTML = "";

    if (!items.length) {
      const empty = document.createElement("div");
      empty.className = "game-history-empty";
      empty.textContent = t("gameHistoryEmpty");
      gameHistoryList.appendChild(empty);
      return;
    }

    items.forEach(function (item) {
      const row = document.createElement("div");
      const meta = document.createElement("div");
      const date = document.createElement("div");
      const summary = document.createElement("div");
      const actions = document.createElement("div");
      const reviewButton = document.createElement("button");
      const copyButton = document.createElement("button");
      const deleteButton = document.createElement("button");
      const modeLabel = getHistoryModeLabel(item);
      const resultLabel = language === "vi" ? item.resultVi || item.result : item.resultEn || item.result;
      const profile = getHistoryItemProfile(item);
      const profileName = profile.id === "default" ? t("defaultProfileName") : profile.name;
      const profilePrefix = profileFilter === "all" ? profileName + " · " : "";

      row.className = "game-history-item";
      meta.className = "game-history-item__meta";
      date.className = "game-history-item__date";
      summary.className = "game-history-item__summary";
      actions.className = "game-history-item__actions";
      reviewButton.type = "button";
      copyButton.type = "button";
      deleteButton.type = "button";
      reviewButton.textContent = t("historyReview");
      copyButton.textContent = t("gameHistoryCopy");
      deleteButton.textContent = t("gameHistoryDelete");
      date.textContent = formatHistoryDate(item.savedAt);
      summary.textContent = profilePrefix + modeLabel + " · " + resultLabel + " · " + t("movesCount", { count: item.moveCount || 0 });

      reviewButton.addEventListener("click", function () {
        openHistoryItemInReplay(item);
      });
      copyButton.addEventListener("click", function () {
        copyHistoryItemNotation(item);
      });
      deleteButton.addEventListener("click", function () {
        deleteHistoryItem(item.id);
      });

      actions.appendChild(reviewButton);
      actions.appendChild(copyButton);
      actions.appendChild(deleteButton);
      meta.appendChild(date);
      meta.appendChild(summary);
      row.appendChild(meta);
      row.appendChild(actions);
      gameHistoryList.appendChild(row);
    });
  }

  function openGameHistoryModal() {
    if (!gameHistoryModal) {
      return;
    }

    renderGameHistoryModal();
    gameHistoryModal.classList.remove("hidden");
  }

  function closeGameHistoryModal() {
    if (gameHistoryModal) {
      gameHistoryModal.classList.add("hidden");
    }
  }

  function displaySquare(row, col) {
    const files = "abcdefgh";

    if (boardFlipped) {
      return files[7 - col] + (row + 1);
    }

    return files[col] + (8 - row);
  }

  function boardArraySquare(row, col) {
    const files = "abcdefgh";
    return files[col] + (8 - row);
  }

  function squareToDisplay(square) {
    const files = "abcdefgh";
    const fileIndex = files.indexOf(square[0]);
    const rank = Number(square[1]);

    if (boardFlipped) {
      return {
        row: rank - 1,
        col: 7 - fileIndex
      };
    }

    return {
      row: 8 - rank,
      col: fileIndex
    };
  }

  function squareColor(square) {
    const files = "abcdefgh";
    const fileIndex = files.indexOf(square[0]);
    const rank = Number(square[1]);
    return (fileIndex + rank) % 2 === 0 ? "light" : "dark";
  }

  function squareFromEvent(event) {
    const rect = board.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;

    if (x < 0 || y < 0 || x > rect.width || y > rect.height) {
      return null;
    }

    const col = Math.min(7, Math.floor((x / rect.width) * 8));
    const row = Math.min(7, Math.floor((y / rect.height) * 8));
    return displaySquare(row, col);
  }

  function renderCoordinates() {
    const files = boardFlipped ? ["h", "g", "f", "e", "d", "c", "b", "a"] : ["a", "b", "c", "d", "e", "f", "g", "h"];
    const ranks = boardFlipped ? ["1", "2", "3", "4", "5", "6", "7", "8"] : ["8", "7", "6", "5", "4", "3", "2", "1"];

    fileCoordinates.innerHTML = "";
    rankCoordinates.innerHTML = "";

    files.forEach(function (file) {
      const label = document.createElement("span");
      label.textContent = file;
      fileCoordinates.appendChild(label);
    });

    ranks.forEach(function (rank) {
      const label = document.createElement("span");
      label.textContent = rank;
      rankCoordinates.appendChild(label);
    });
  }

  function getSquareElement(square) {
    return board.querySelector('[data-square="' + square + '"]');
  }

  function updateDragGhostPosition(event) {
    if (!dragGhostElement) {
      return;
    }

    dragGhostElement.style.left = event.clientX + "px";
    dragGhostElement.style.top = event.clientY + "px";
  }

  function setDragPageSuppression(active) {
    const enabled = Boolean(active);
    document.documentElement.classList.toggle("dragging-piece", enabled);
    document.body.classList.toggle("dragging-piece", enabled);
  }

  function getDragLayer() {
    let layer = document.getElementById("drag-layer");

    if (!layer) {
      layer = document.createElement("div");
      layer.id = "drag-layer";
      layer.setAttribute("aria-hidden", "true");
      document.body.insertBefore(layer, document.body.firstChild);
    }

    return layer;
  }

  function releaseDragPointerCapture(pointerId) {
    const id = pointerId == null ? dragPointerId : pointerId;

    if (id == null || !board.releasePointerCapture || !board.hasPointerCapture) {
      return;
    }

    try {
      if (board.hasPointerCapture(id)) {
        board.releasePointerCapture(id);
      }
    } catch (error) {
      // Pointer capture can already be gone after tab switches or cancellations.
    }
  }

  function hideOriginPiece() {
    const originSquare = getSquareElement(dragFromSquare);

    if (originSquare) {
      originSquare.textContent = "";
      originSquare.classList.add("drag-origin");
    }
  }

  function createDragGhost(event) {
    if (!draggedPiece || dragGhostElement) {
      return;
    }

    dragGhostElement = document.createElement("div");
    dragGhostElement.className = "drag-ghost";
    if (draggedPiece.type !== "duck") dragGhostElement.classList.add(draggedPiece.color === "w" ? "white-piece" : "black-piece");
    setPieceContent(dragGhostElement, draggedPiece);
    if (game.variantId === "three-check" && draggedPiece.type === "k") {
      extraVisual.decorate(dragGhostElement, dragFromSquare, draggedPiece, game, extraMotion, extraLifeLabel);
    }

    const originSquare = getSquareElement(dragFromSquare);
    dragGhostElement.style.fontSize = originSquare ? window.getComputedStyle(originSquare).fontSize : "46px";

    getDragLayer().appendChild(dragGhostElement);
    setDragPageSuppression(true);
    updateDragGhostPosition(event);
    hideOriginPiece();
  }

  function removeDragGhost() {
    if (dragGhostElement) {
      dragGhostElement.remove();
    }

    dragGhostElement = null;
    setDragPageSuppression(false);
  }

  function hasActiveDrag() {
    return Boolean(dragFromSquare || draggedPiece || isDragging);
  }

  function cancelActiveDrag(redraw = true) {
    if (!hasActiveDrag()) {
      return false;
    }

    releaseDragPointerCapture();
    draggedPiece = null;
    dragFromSquare = null;
    pointerStart = null;
    isDragging = false;
    dragPointerId = null;
    removeDragGhost();
    if (redraw) renderBoard();
    return true;
  }

  function canShowDuckReminder(backendStatusKey) {
    if (!isDuckGame() || isReplayMode || isBotThinking || duckDraft || pendingPromotion ||
        backendStatusKey || temporaryStatusMessage || game.status().state !== "ongoing") return false;
    if (!isOnlineMode()) return true;
    const room = getOnlineRoomSnapshot();
    return room?.status === "active" && room.gameStarted && room.localSide &&
      !onlineMoveSubmitLocked && !room.syncRequired && !room.moveSubmitPending &&
      !getOnlineClockTimeoutSide(room);
  }

  function clearDuckReminder() {
    clearTimeout(duckReminderTimer);
    duckReminderTimer = null;
  }

  function showDuckReminder() {
    if (!canShowDuckReminder(getOnlineBackendStatusKey())) return;
    clearDuckReminder();
    duckReminderTimer = setTimeout(() => {
      clearDuckReminder();
      updateStatus();
    }, 3500);
    updateStatus();
  }

  function updateStatus() {
    if (chess960Preview) {
      status.className = "neutral";
      status.textContent = t("chess960Preview");
      return;
    }
    if (twinKingsActive) {
      twinKingsUi.renderStatus();
      return;
    }
    status.className = "";

    const backendStatusKey = getOnlineBackendStatusKey();
    if (duckReminderTimer !== null) {
      if (canShowDuckReminder(backendStatusKey)) {
        status.textContent = t("duckReminder");
        status.classList.add("neutral");
        return;
      }
      clearDuckReminder();
    }
    if (backendStatusKey) {
      status.textContent = t(backendStatusKey);
      status.classList.add("warning");
      return;
    }

    if (isBotThinking && game.variantId) {
      status.textContent = t("extraBotThinking");
      status.classList.add("neutral");
      return;
    }

    if (temporaryStatusMessage) {
      status.textContent = t(temporaryStatusMessage.key, temporaryStatusMessage.params);
      status.classList.add("warning");
      return;
    }
    if (duckDraft && !isReplayMode) {
      status.textContent = t("duckPlace");
      status.classList.add(game.turn() === "w" ? "white-turn" : "black-turn");
      return;
    }

    if (isBotThinking && isBee3Mode()) {
      status.textContent = t("bee3Thinking");
      status.classList.add("neutral");
      return;
    }

    if (isTurtle1Mode()) {
      if (turtleGameOver) {
        status.textContent = t(turtleEndStatusKey, turtleEndStatusParams);
        status.classList.add("warning");
      } else if (awaitingTurtleLastResistance) {
        status.textContent = language === "vi" ? "Turtle bị dồn vào đường cùng... nhưng vẫn cố chống trả!" : "Turtle is cornered... but still tries one last move!";
        status.classList.add("warning");
      } else if (awaitingTurtleKingCapture) {
        status.textContent = language === "vi" ? "Turtle đã chống trả lần cuối. Hãy ăn Vua để kết thúc." : "Turtle made its last stand. Capture the King to finish.";
        status.classList.add("warning");
      } else if (isTurtle1CheckmateKingCapturePending()) {
        const attackerColor = getTurtle1KingCaptureAttackerColor();
        status.textContent = attackerColor === "w" ? t("whiteToMove") : t("blackToMove");
        status.classList.add(attackerColor === "w" ? "white-turn" : "black-turn");
      } else if (game.turn() === "w") {
        status.textContent = t("whiteToMove");
        status.classList.add("white-turn");
      } else {
        status.textContent = t("blackToMove");
        status.classList.add("black-turn");
      }
      return;
    }

    if (isTurtle2Mode() && turtle2PenaltyGameOver) {
      status.textContent = t("turtle2LeftKingPenalty");
      status.classList.add("danger");
      return;
    }

    if (isTurtle2Mode() && turtle2ActiveWarningKey) {
      status.textContent = t(turtle2ActiveWarningKey);
      status.classList.add(turtle2ActiveWarningKey === "turtle2LeftKingPenalty" ? "danger" : "warning");
      return;
    }

    if (isOnlineMode() && getOnlineRoomSnapshot()) {
      const onlineRoom = getOnlineRoomSnapshot();
      if (onlineRoom.backend === "supabase" && onlineRoom.status === "finished") {
        status.textContent = onlineRoom.statusLabel || t("draw");
      } else if (onlineRoom.backend === "supabase" && onlineRoom.gameStarted) {
        if (!onlineRoom.localSide) {
          status.textContent = t("onlineNotSeated");
        } else {
          status.textContent = onlineRoom.sideToMove === onlineRoom.localSide ? t("onlineYourTurn") : t("onlineWaitingOpponent");
        }
      } else {
        status.textContent = onlineRoom.statusLabel || t("onlineWaitingStatus");
      }
      status.classList.add("neutral");
      return;
    }

    if (isOnlineMode()) {
      status.textContent = t("onlineEntryStatus");
      status.classList.add("neutral");
      return;
    }

    const variantResult = game.variantId && game.status();
    if (variantResult && variantResult.state !== "ongoing") {
      status.textContent = t(variantResult.reason);
      status.classList.add(variantResult.winner ? "danger" : "neutral");
    } else if (isCheckmatePosition(game)) {
      status.textContent = t("checkmate");
      status.classList.add("danger");
    } else if (!game.variantId && isDrawPosition(game)) {
      status.textContent = t("draw");
      status.classList.add("neutral");
    } else if ((typeof game.in_check === "function" && game.in_check() || typeof game.isCheck === "function" && game.isCheck()) && !isTurtle2Mode()) {
      status.textContent = t("check");
      status.classList.add("danger");
    } else if (game.turn() === "w") {
      status.textContent = t("whiteToMove");
      status.classList.add("white-turn");
    } else {
      status.textContent = t("blackToMove");
      status.classList.add("black-turn");
    }
  }

  function showTemporaryStatus(key, params, duration) {
    if (key === "onlineMovePending") { updateOnlineBackendPanel(); return; }
    temporaryStatusMessage = {
      key: key,
      params: params || {}
    };
    updateStatus();

    if (temporaryStatusTimer) {
      clearTimeout(temporaryStatusTimer);
    }

    temporaryStatusTimer = setTimeout(function () {
      temporaryStatusMessage = null;
      temporaryStatusTimer = null;
      updateStatus();
    }, duration || 900);
  }

  function clearTemporaryStatus() {
    temporaryStatusMessage = null;

    if (temporaryStatusTimer) {
      clearTimeout(temporaryStatusTimer);
      temporaryStatusTimer = null;
    }
  }

  function generateOnlineMockRoomCode() {
    return String(Math.floor(Math.random() * 1000000)).padStart(6, "0");
  }

  function getOnlineRoomStatusLabel(statusValue) {
    if (statusValue === ONLINE_ROOM_STATUSES.JOINED) {
      return t("onlineJoinedStatus");
    }
    if (statusValue === ONLINE_ROOM_STATUSES.LEFT) {
      return t("onlineLeftStatus");
    }

    return t("onlineWaitingStatus");
  }

  function cloneOnlineRoomSnapshot(room) {
    if (!room) {
      return null;
    }

    return Object.assign({}, room, {
      statusLabel: getOnlineRoomStatusLabel(room.status)
    });
  }

  function getOnlineRoomTimeLabel() {
    return language === "vi" ? ONLINE_MOCK_DEFAULT_TIME_LABEL : t("onlineUnlimited");
  }

  function createMockOnlineRoomAdapter() {
    let room = null;
    const listeners = [];

    function emitSnapshot() {
      const snapshot = cloneOnlineRoomSnapshot(room);
      listeners.slice().forEach(function (callback) {
        callback(snapshot);
      });
    }

    function buildRoom(options) {
      const settings = options || {};
      const timeControl = settings.timeControl ? normalizeOnlineTimeControl(settings.timeControl) : normalizeOnlineTimeControl({
        type: "none"
      });
      const timeLabel = settings.timeControl && settings.timeControl.label ? settings.timeControl.label : getOnlineTimeControlLabel(timeControl);

      return {
        roomCode: settings.roomCode || generateOnlineMockRoomCode(),
        status: settings.status || ONLINE_ROOM_STATUSES.WAITING,
        whiteName: settings.whiteName || t("onlineAnonymous"),
        blackName: settings.blackName || t("onlineWaitingSeat"),
        localSide: settings.localSide || "white",
        timeControl: timeControl,
        timeControlType: timeControl.type,
        baseMinutes: timeControl.baseMinutes,
        incrementSeconds: timeControl.incrementSeconds,
        delaySeconds: timeControl.delaySeconds,
        whiteTimeMs: timeControl.baseMinutes * 60 * 1000,
        blackTimeMs: timeControl.baseMinutes * 60 * 1000,
        clockRunningSide: null,
        clockStartedAt: null,
        lastClockUpdateAt: null,
        flaggedSide: null,
        timeControlLabel: settings.timeControlLabel || settings.timeLabel || timeLabel || getOnlineRoomTimeLabel(),
        timeLabel: settings.timeControlLabel || settings.timeLabel || timeLabel || getOnlineRoomTimeLabel(),
        inviteLink: settings.inviteLink || null,
        lastMovePayload: null,
        lastMockAction: null
      };
    }

    // Mock adapter only. Replace implementation in ONLINE-BACKEND-SETUP-1.
    return {
      createRoom: function (options) {
        room = buildRoom(options);
        emitSnapshot();
        return cloneOnlineRoomSnapshot(room);
      },
      joinRoom: function (roomCode, options) {
        const settings = Object.assign({}, options || {}, {
          roomCode: roomCode,
          status: ONLINE_ROOM_STATUSES.JOINED,
          blackName: options && options.blackName ? options.blackName : t("onlineWaitingSeat")
        });
        room = buildRoom(settings);
        emitSnapshot();
        return cloneOnlineRoomSnapshot(room);
      },
      leaveRoom: function () {
        if (room) {
          room.status = ONLINE_ROOM_STATUSES.LEFT;
          room.lastMockAction = "leave";
          emitSnapshot();
        }

        room = null;
        emitSnapshot();
        return null;
      },
      getSnapshot: function () {
        return cloneOnlineRoomSnapshot(room);
      },
      onSnapshot: function (callback) {
        if (typeof callback !== "function") {
          return function () {};
        }

        listeners.push(callback);
        callback(cloneOnlineRoomSnapshot(room));
        return function () {
          const index = listeners.indexOf(callback);
          if (index >= 0) {
            listeners.splice(index, 1);
          }
        };
      },
      sendMove: function (movePayload) {
        if (room) {
          room.lastMovePayload = cloneForMainGameStorage(movePayload, null);
          room.lastMockAction = "send-move";
          emitSnapshot();
        }

        return {
          ok: true,
          mock: true
        };
      },
      requestUndo: function () {
        if (room) {
          room.lastMockAction = "request-undo";
          emitSnapshot();
        }

        return { ok: true, mock: true };
      },
      offerDraw: function () {
        if (room) {
          room.lastMockAction = "offer-draw";
          emitSnapshot();
        }

        return { ok: true, mock: true };
      },
      resign: function () {
        if (room) {
          room.lastMockAction = "resign";
          emitSnapshot();
        }

        return { ok: true, mock: true };
      }
    };
  }

  function getOnlineRoomAdapter() {
    if (extraOnlineAdapter) return extraOnlineAdapter;
    if (!currentOnlineRoomAdapter) {
      const supabaseOnline = window.IChessSupabaseOnline;
      const supabaseAdapter = supabaseOnline &&
        typeof supabaseOnline.createSupabaseOnlineRoomAdapter === "function" ?
        supabaseOnline.createSupabaseOnlineRoomAdapter() :
        null;
      const firebaseOnline = window.IChessFirebaseOnline;
      const firebaseAdapter = firebaseOnline &&
        typeof firebaseOnline.createFirebaseOnlineRoomAdapter === "function" ?
        firebaseOnline.createFirebaseOnlineRoomAdapter() :
        null;

      currentOnlineRoomAdapter = supabaseAdapter || firebaseAdapter || createMockOnlineRoomAdapter();
      listenToOnlineAdapter(currentOnlineRoomAdapter);
    }
    return currentOnlineRoomAdapter;
  }

  function listenToOnlineAdapter(adapter) {
    if (typeof adapter.onConnectionStatus === "function") {
      adapter.onConnectionStatus(function () {
        updateOnlineBackendPanel();
        updateStatus();
      });
    }
    if (typeof adapter.onSnapshot === "function") {
      adapter.onSnapshot(function () {
        updateOnlineMoveSubmitLockFromSnapshot();
        handleOnlineRematchGameNumberChange();
        applyOnlineBoardOrientationFromSnapshot();
        updateModeControls();
        updateControlLayout();
        updateOnlineRoomModal();
        ensureOnlineClockRenderTimer();
        handleOnlineRoomInfoAttention();
        handleOnlineFinishedSnapshot();
        tryExecuteOnlinePremove();
        handleOnlineDrawOfferStatusNotice();
        updateStatus();
      });
    }
    if (typeof adapter.onCanonical === "function") adapter.onCanonical(applyOnlineCanonicalHistory);
    if (typeof adapter.onMove === "function") adapter.onMove(handleOnlineRemoteMove);
  }

  function getOnlineRoomSnapshot() {
    return getOnlineRoomAdapter().getSnapshot();
  }

  function getOnlineLocalPlayerName() {
    const profile = getCurrentProfile();

    if (!profile || profile.id === "default") {
      return t("onlineAnonymous");
    }

    return profile.name || t("onlineAnonymous");
  }

  function createOnlineMockRoom() {
    resetOnlineGameStartedModalAutoClose();
    const room = getOnlineRoomAdapter().createRoom({
      playerName: getOnlineLocalPlayerName(),
      timeControl: getOnlineTimeControlCreatePayload(),
      setup: game.setup
    });
    updateOnlineRoomModal();
    return room;
  }

  function joinOnlineMockRoom(roomCode) {
    resetOnlineGameStartedModalAutoClose();
    const room = getOnlineRoomAdapter().joinRoom(roomCode, {
      whiteName: t("onlineAnonymous"),
      blackName: getOnlineLocalPlayerName(),
      playerName: getOnlineLocalPlayerName(),
      localSide: "black"
    });
    updateOnlineRoomModal();
    return room;
  }

  function ensureOnlineMockRoom() {
    return getOnlineRoomSnapshot() || createOnlineMockRoom();
  }

  function openOnlineRoomModal() {
    if (getOnlineBackendStatusKey()) { updateStatus(); return; }
    if (!getOnlineRoomSnapshot()) {
      showTemporaryStatus("onlineEntryStatus", null, 1400);
      return;
    }

    clearOnlineRoomInfoAttention();
    const adapter = getOnlineRoomAdapter();
    if (adapter && typeof adapter.refreshSnapshot === "function") {
      Promise.resolve(adapter.refreshSnapshot()).then(function () {
        clearOnlineRoomInfoAttention();
        updateOnlineRoomModal();
      }).catch(function (error) {
        console.warn("Online room snapshot refresh failed:", error);
      });
    }

    updateOnlineRoomModal();
    if (onlineRoomModal) {
      const wasOpen = isOnlineRoomModalOpen();
      if (!wasOpen) onlineRoomReturnFocus = document.activeElement;
      onlineRoomModal.classList.remove("hidden");
      if (!wasOpen) onlineRoomHeaderCloseButton?.focus({ preventScroll: true });
    }
  }

  function closeOnlineRoomModal() {
    if (onlineRoomModal) {
      const wasOpen = isOnlineRoomModalOpen();
      onlineRoomModal.classList.add("hidden");
      if (wasOpen && onlineRoomReturnFocus?.getClientRects().length) {
        onlineRoomReturnFocus.focus({ preventScroll: true });
      }
    }
    closeOnlineRoomTimeEditor();
  }

  function getOnlineInviteLink() {
    const room = ensureOnlineMockRoom();
    const inviteUrl = new URL(window.location.href);
    inviteUrl.searchParams.delete("variant");
    if (room.variant) inviteUrl.searchParams.set("variant", room.variant);
    inviteUrl.searchParams.set("room", room.roomCode);
    inviteUrl.hash = "";
    return inviteUrl.toString();
  }

  function copyTextToClipboard(text, successKey) {
    if (!navigator.clipboard || typeof navigator.clipboard.writeText !== "function") {
      showTemporaryStatus("onlineCopyFailed", null, 1400);
      return;
    }

    navigator.clipboard.writeText(text).then(function () {
      showTemporaryStatus(successKey, null, 1400);
    }).catch(function (error) {
      console.warn("Clipboard copy failed:", error);
      showTemporaryStatus("onlineCopyFailed", null, 1400);
    });
  }

  function copyOnlineRoomCode() {
    const room = ensureOnlineMockRoom();
    copyTextToClipboard(room.roomCode, "onlineCodeCopied");
  }

  function copyOnlineInviteLink() {
    copyTextToClipboard(getOnlineInviteLink(), "onlineInviteCopied");
  }

  function prepareOnlineModeForRoomEntry() {
    if (modeSelect) {
      modeSelect.value = "online";
    }

    if (!extraOnlineAdapter && (currentMode !== "online" || applySettingsPending)) {
      applyGameSettings();
    }
  }

  function setOnlineEntryMessage(messageKey, tone) {
    if (!onlineEntryMessage) {
      return;
    }

    if (!messageKey) {
      onlineEntryMessage.textContent = "";
      onlineEntryMessage.dataset.messageKey = "";
      onlineEntryMessage.classList.add("hidden");
      onlineEntryMessage.classList.remove("online-modal-status--error", "online-modal-status--info");
      return;
    }

    onlineEntryMessage.dataset.messageKey = messageKey;
    onlineEntryMessage.textContent = t(messageKey);
    onlineEntryMessage.classList.remove("hidden", "online-modal-status--error", "online-modal-status--info");
    if (tone === "error") {
      onlineEntryMessage.classList.add("online-modal-status--error");
    } else if (tone === "info") {
      onlineEntryMessage.classList.add("online-modal-status--info");
    }
  }

  function getOnlineJoinErrorKey(error) {
    const reason = error && (error.reason || error.code) ? String(error.reason || error.code) : "";
    const message = error && error.message ? String(error.message).toLowerCase() : "";

    if (reason === "not-found" || message.indexOf("not found") >= 0) {
      return "onlineJoinNotFound";
    }
    if (reason === "abandoned" || reason === "closed" || message.indexOf("closed") >= 0 || message.indexOf("abandoned") >= 0) {
      return "onlineJoinClosed";
    }
    if (reason === "full" || message.indexOf("full") >= 0) {
      return "onlineJoinFull";
    }

    return "onlineJoinFailed";
  }

  function getOnlineSupabaseFallbackMessageKey() {
    const supabaseOnline = window.IChessSupabaseOnline;

    if (!supabaseOnline || typeof supabaseOnline.getSupabaseOnlineStatus !== "function") {
      return "onlineSupabaseMissingSdk";
    }

    const statusInfo = supabaseOnline.getSupabaseOnlineStatus();
    if (!statusInfo || statusInfo.available) {
      return "";
    }
    if (statusInfo.reason === "missing-config" || statusInfo.reason === "placeholder-config") {
      return "onlineSupabaseMissingConfig";
    }
    if (statusInfo.reason === "missing-sdk") {
      return "onlineSupabaseMissingSdk";
    }
    if (statusInfo.reason === "backend-mode-off") {
      return "onlineSupabaseModeOff";
    }

    return "";
  }

  function getSavedOnlineRestoreRoomCode() {
    try {
      const roomCode = getSanitizedOnlineJoinCode(localStorage.getItem(ONLINE_RESTORE_ROOM_CODE_STORAGE_KEY));
      return roomCode ? roomCode.padStart(6, "0") : "";
    } catch (error) {
      return "";
    }
  }

  function clearSavedOnlineRestoreRoomCode(roomCode) {
    try {
      const savedRoomCode = localStorage.getItem(ONLINE_RESTORE_ROOM_CODE_STORAGE_KEY);
      if (!roomCode || savedRoomCode === roomCode) {
        localStorage.removeItem(ONLINE_RESTORE_ROOM_CODE_STORAGE_KEY);
      }
    } catch (error) {
      // Restore is a convenience only.
    }
  }

  function resetBoardForOnlineRestore() {
    cancelActiveDrag();
    cancelPendingBee3Move();
    game.reset();
    exitReplayMode(true);
    hideGameOverOverlay();
    resetInteractionState({ preserveDuckAudio: true });
    clearLearningState();
    redoStack = [];
    turtle2WarningRedoStack = [];
    onlineMoveSubmitLocked = false;
    clearOnlinePremove();
  }

  function restoreOnlineBoardFromMoveRows(moveRows) {
    const rows = Array.isArray(moveRows) ? moveRows.slice() : [];

    resetBoardForOnlineRestore();
    rows.sort(function (a, b) {
      return (Number(a.ply) || 0) - (Number(b.ply) || 0);
    }).forEach(function (moveRow) {
      const applied = commitMoveFromSource(onlineRowMove(moveRow), MOVE_SOURCES.RESTORE, {
        skipPremove: true,
        skipBotSchedule: true,
        suppressSound: true
      });

      if (!applied) {
        console.warn("Could not restore online move.", moveRow);
      }
    });

    renderBoard();
    updateStatus();
    handleOnlineFinishedSnapshot();
    scheduleSaveMainGameSession();
  }

  function restoreOnlineBoardFromAdapter(adapter) {
    if (adapter === extraOnlineAdapter) return Promise.resolve(adapter.getMoves());
    if (!adapter || typeof adapter.getMoves !== "function") {
      renderBoard();
      updateStatus();
      handleOnlineFinishedSnapshot();
      return Promise.resolve([]);
    }

    return Promise.resolve(adapter.getMoves()).then(function (moveRows) {
      restoreOnlineBoardFromMoveRows(moveRows);
      return moveRows;
    });
  }

  function hideOnlineJoinPanel() {
    if (onlineJoinPanel) {
      onlineJoinPanel.classList.add("hidden");
    }
    if (onlineTimeControlPanel && currentMode === "online" && !getOnlineRoomSnapshot()) {
      onlineTimeControlPanel.classList.remove("hidden");
    }
    if (!onlineJoinSubmitting) {
      setOnlineEntryMessage(null);
    }
  }

  function showOnlineJoinPanel() {
    if (onlineJoinPanel) {
      onlineJoinPanel.classList.remove("hidden");
    }
    if (onlineTimeControlPanel) {
      onlineTimeControlPanel.classList.add("hidden");
    }
    if (onlineJoinCodeInput) {
      onlineJoinCodeInput.focus();
    }
  }

  function getSanitizedOnlineJoinCode(value) {
    return String(value || "").replace(/\D/g, "").slice(0, 6);
  }

  function normalizeOnlineJoinRoomCode(value) {
    return getSanitizedOnlineJoinCode(value).padStart(6, "0");
  }

  function setOnlineJoinCode(value) {
    if (!onlineJoinCodeInput) {
      return;
    }

    onlineJoinCodeInput.value = getSanitizedOnlineJoinCode(value);
  }

  function handleOnlineJoinCodeInput() {
    const entered = onlineJoinCodeInput?.value ?? "";
    if (!parseOnlineLocator && !readExtraInvite(entered)) setOnlineJoinCode(entered);
    if (!onlineJoinSubmitting) {
      setOnlineEntryMessage(null);
    }
  }

  function appendOnlineJoinDigit(digit) {
    const currentCode = onlineJoinCodeInput ? onlineJoinCodeInput.value : "";
    setOnlineJoinCode(currentCode + digit);
  }

  function deleteOnlineJoinDigit() {
    const currentCode = onlineJoinCodeInput ? onlineJoinCodeInput.value : "";
    setOnlineJoinCode(currentCode.slice(0, -1));
  }

  function clearOnlineJoinCode() {
    setOnlineJoinCode("");
  }

  function readExtraInvite(value) {
    try {
      const url = new URL(value);
      const variant = url.searchParams.get("variant");
      const code = url.searchParams.get("room");
      if (/^https?:$/.test(url.protocol) && extraRules.isVariant(variant) &&
          url.searchParams.getAll("room").length === 1 && /^[0-9]{6}$/.test(code ?? "")) return { variant, code };
    } catch {}
    return null;
  }

  function pasteOnlineJoinCode() {
    if (!navigator.clipboard || typeof navigator.clipboard.readText !== "function") {
      setOnlineEntryMessage("onlinePasteCodeUnavailable", "error");
      return;
    }

    navigator.clipboard.readText().then(function (text) {
      if (readExtraInvite(text) || parseOnlineLocator?.(text)) {
        onlineJoinCodeInput.value = text.trim();
        setOnlineEntryMessage(null);
        return;
      }
      const pastedCode = getSanitizedOnlineJoinCode(text);

      if (!pastedCode) {
        setOnlineEntryMessage("onlinePasteCodeEmpty", "error");
        return;
      }

      setOnlineJoinCode(pastedCode);
      setOnlineEntryMessage(null);
    }).catch(function (error) {
      console.warn("Clipboard paste failed:", error);
      setOnlineEntryMessage("onlinePasteCodeUnavailable", "error");
    });
  }

  function createOnlineRoomFromEntry() {
    if (standardRouting || twinOnlineUi?.entering() || twinOnlineUi?.hasSeat() || twinKingsActive) return;
    if (!archiveMainGame()) return;
    prepareOnlineModeForRoomEntry();
    setOnlineEntryMessage(null);

    pendingOnlineEntries++;
    Promise.resolve(createOnlineMockRoom()).then(function () {
      hideOnlineJoinPanel();
      updateOnlineEntryPanel();
      openOnlineRoomModal();
      updateStatus();
      scheduleSaveMainGameSession();
    }).catch(function (error) {
      console.warn("Online room create failed:", error);
      showTemporaryStatus("onlineEntryStatus", null, 1600);
    }).finally(function () {
      pendingOnlineEntries--;
      renderChess960Setup();
    });
  }

  function handleOnlineRoomTimeControlApply() {
    const room = getOnlineRoomSnapshot();
    const adapter = getOnlineRoomAdapter();

    if (!isOnlineRoomTimeChangeAllowed(room)) {
      showTemporaryStatus("onlineTimeChangeBlocked", null, 1600);
      return;
    }
    if (!adapter || typeof adapter.updateTimeControl !== "function") {
      showTemporaryStatus("onlineTimeChangeBlocked", null, 1600);
      return;
    }

    const nextTimeControl = getOnlineTimeControlRoomPayload();
    if (!hasOnlineRoomTimeControlDraftChange(room)) {
      return;
    }

    onlineRoomTimeSubmitting = true;
    updateOnlineRoomTimeControlPanel();
    Promise.resolve(adapter.updateTimeControl(nextTimeControl)).then(function (result) {
      onlineRoomTimeSubmitting = false;
      onlineRoomTimeControlSyncedKey = null;
      onlineRoomTimeEditorOpen = false;
      updateOnlineRoomModal();
      showTemporaryStatus(result && result.mode === "proposal" ? "onlineTimeControlProposed" : "onlineTimeControlUpdated", null, 1400);
    }).catch(function (error) {
      console.warn("Online time control update failed:", error);
      onlineRoomTimeSubmitting = false;
      updateOnlineRoomModal();
      showTemporaryStatus("onlineTimeChangeBlocked", null, 1600);
    });
  }

  function handleOnlineTimeProposalAccept() {
    const adapter = getOnlineRoomAdapter();
    if (!adapter || typeof adapter.acceptTimeControlProposal !== "function") {
      return;
    }

    onlineRoomTimeSubmitting = true;
    updateOnlineRoomModal();
    Promise.resolve(adapter.acceptTimeControlProposal()).then(function () {
      onlineRoomTimeSubmitting = false;
      onlineRoomTimeControlSyncedKey = null;
      onlineRoomTimeEditorOpen = false;
      updateOnlineRoomModal();
      showTemporaryStatus("onlineTimeControlUpdated", null, 1400);
    }).catch(function (error) {
      console.warn("Online time proposal accept failed:", error);
      onlineRoomTimeSubmitting = false;
      updateOnlineRoomModal();
      showTemporaryStatus("onlineTimeChangeBlocked", null, 1600);
    });
  }

  function handleOnlineTimeProposalDecline() {
    const adapter = getOnlineRoomAdapter();
    if (!adapter || typeof adapter.declineTimeControlProposal !== "function") {
      return;
    }

    onlineRoomTimeSubmitting = true;
    updateOnlineRoomModal();
    Promise.resolve(adapter.declineTimeControlProposal()).then(function () {
      onlineRoomTimeSubmitting = false;
      updateOnlineRoomModal();
      showTemporaryStatus("onlineTimeProposalDeclined", null, 1400);
    }).catch(function (error) {
      console.warn("Online time proposal decline failed:", error);
      onlineRoomTimeSubmitting = false;
      updateOnlineRoomModal();
      showTemporaryStatus("onlineTimeChangeBlocked", null, 1600);
    });
  }

  function joinOnlineRoomFromEntry() {
    const rawRoomCode = getSanitizedOnlineJoinCode(onlineJoinCodeInput ? onlineJoinCodeInput.value : "");
    const roomCode = normalizeOnlineJoinRoomCode(rawRoomCode);

    if (onlineJoinSubmitting) {
      return;
    }
    if (!rawRoomCode) {
      setOnlineJoinCode(rawRoomCode);
      showOnlineJoinPanel();
      setOnlineEntryMessage("onlineJoinCodeInvalid", "error");
      return;
    }
    setOnlineJoinCode(roomCode);

    if (!archiveMainGame()) return;
    prepareOnlineModeForRoomEntry();
    showOnlineJoinPanel();
    onlineJoinSubmitting = true;
    setOnlineEntryMessage("onlineJoinSubmitting", "info");
    if (onlineJoinRoomButton) {
      onlineJoinRoomButton.disabled = true;
    }

    Promise.resolve(joinOnlineMockRoom(roomCode)).then(function () {
      const room = getOnlineRoomSnapshot();
      if (room && room.backend === "supabase") {
        return restoreOnlineBoardFromAdapter(getOnlineRoomAdapter());
      }
      return null;
    }).then(function () {
      onlineJoinSubmitting = false;
      if (onlineJoinRoomButton) {
        onlineJoinRoomButton.disabled = false;
      }
      setOnlineEntryMessage(null);
      hideOnlineJoinPanel();
      updateOnlineEntryPanel();
      openOnlineRoomModal();
      updateStatus();
      scheduleSaveMainGameSession();
    }).catch(function (error) {
      console.warn("Online room join failed:", error);
      onlineJoinSubmitting = false;
      if (onlineJoinRoomButton) {
        onlineJoinRoomButton.disabled = false;
      }
      showOnlineJoinPanel();
      setOnlineEntryMessage(getOnlineJoinErrorKey(error), "error");
      updateOnlineEntryPanel();
    });
  }

  function getInviteRoomCodeFromUrl() {
    try {
      const url = new URL(window.location.href);
      if (window.IChessTwinOnlineConfig?.enabled &&
          (url.searchParams.has("tk") || url.searchParams.getAll("room").length > 1)) return "";
      if (extraRules.isVariant(url.searchParams.get("variant"))) return "";
      const roomCode = getSanitizedOnlineJoinCode(url.searchParams.get("room"));
      return roomCode ? roomCode.padStart(6, "0") : "";
    } catch (error) {
      return "";
    }
  }

  function isSupabaseInviteAutoJoinAvailable() {
    const supabaseOnline = window.IChessSupabaseOnline;
    return Boolean(supabaseOnline &&
      typeof supabaseOnline.isSupabaseOnlineAvailable === "function" &&
      supabaseOnline.isSupabaseOnlineAvailable());
  }

  function handleOnlineInviteRoomParam() {
    const roomCode = getInviteRoomCodeFromUrl();
    if (!roomCode) {
      return false;
    }

    setOnlineJoinCode(roomCode);
    prepareOnlineModeForRoomEntry();
    showOnlineJoinPanel();
    updateOnlineEntryPanel();

    if (!isSupabaseInviteAutoJoinAvailable()) {
      setOnlineEntryMessage(null);
      updateStatus();
      return true;
    }

    onlineJoinSubmitting = true;
    setOnlineEntryMessage("onlineJoinSubmitting", "info");
    if (onlineJoinRoomButton) {
      onlineJoinRoomButton.disabled = true;
    }

    Promise.resolve(joinOnlineMockRoom(roomCode)).then(function () {
      const room = getOnlineRoomSnapshot();
      if (room && room.backend === "supabase") {
        return restoreOnlineBoardFromAdapter(getOnlineRoomAdapter());
      }
      return null;
    }).then(function () {
      onlineJoinSubmitting = false;
      if (onlineJoinRoomButton) {
        onlineJoinRoomButton.disabled = false;
      }
      setOnlineEntryMessage(null);
      hideOnlineJoinPanel();
      updateOnlineEntryPanel();
      openOnlineRoomModal();
      updateStatus();
      scheduleSaveMainGameSession();
    }).catch(function (error) {
      console.warn("Online invite join failed:", error);
      onlineJoinSubmitting = false;
      if (onlineJoinRoomButton) {
        onlineJoinRoomButton.disabled = false;
      }
      showOnlineJoinPanel();
      setOnlineEntryMessage(getOnlineJoinErrorKey(error) === "onlineJoinFailed" ? "onlineInviteJoinFailed" : getOnlineJoinErrorKey(error), "error");
      updateOnlineEntryPanel();
    });

    return true;
  }

  function handleOnlineStoredRoomRestore() {
    const roomCode = getSavedOnlineRestoreRoomCode();
    if (!roomCode || !isSupabaseInviteAutoJoinAvailable()) {
      return false;
    }

    prepareOnlineModeForRoomEntry();
    setOnlineJoinCode(roomCode);
    const adapter = getOnlineRoomAdapter();
    if (!adapter || typeof adapter.restoreRoom !== "function") {
      return false;
    }

    pendingOnlineEntries++;
    Promise.resolve(adapter.restoreRoom(roomCode)).then(function () {
      return restoreOnlineBoardFromAdapter(adapter);
    }).then(function () {
      hideOnlineJoinPanel();
      setOnlineEntryMessage(null);
      updateOnlineEntryPanel();
      updateModeControls();
      updateControlLayout();
      updateOnlineRoomModal();
      updateStatus();
      scheduleSaveMainGameSession();
    }).catch(function (error) {
      console.warn("Online room restore failed:", error);
      if (["not-found", "abandoned", "not-seated", "full"].indexOf(error && error.reason) >= 0) clearSavedOnlineRestoreRoomCode(roomCode);
      showOnlineJoinPanel();
      setOnlineEntryMessage(getOnlineJoinErrorKey(error), "error");
      updateOnlineEntryPanel();
      renderBoard();
      updateStatus();
    }).finally(function () {
      pendingOnlineEntries--;
    });

    return true;
  }

  function leaveOnlineMockRoom() {
    if (getOnlineBackendStatusKey()) { updateStatus(); return; }
    const room = getOnlineRoomSnapshot();
    const isActiveSupabaseGame = room && room.backend === "supabase" &&
      room.status === "active" && room.gameStarted;

    if (isActiveSupabaseGame && !onlineLeaveConfirmPending) {
      onlineLeaveConfirmPending = true;
      if (onlineLeaveButton) {
        onlineLeaveButton.textContent = t("onlineLeaveConfirm");
        onlineLeaveButton.title = t("onlineLeaveConfirm");
        onlineLeaveButton.setAttribute("aria-label", t("onlineLeaveConfirm"));
      }
      if (onlineModalLeaveButton) {
        onlineModalLeaveButton.textContent = t("onlineLeaveConfirm");
      }
      showTemporaryStatus("onlineLeaveConfirmStatus", null, 2500);
      onlineLeaveConfirmTimer = setTimeout(function () {
        resetOnlineLeaveConfirmation();
      }, 4000);
      return;
    }

    resetOnlineLeaveConfirmation();
    if (!archiveMainGame(room)) return;
    const leavingRoomCode = room && room.roomCode ? room.roomCode : "";
    Promise.resolve(getOnlineRoomAdapter().leaveRoom()).then(function () {
      if (extraOnlineAdapter) { finishExtraOnlineExit(); return; }
      clearSavedOnlineRestoreRoomCode(leavingRoomCode);
      resetOnlineGameStartedModalAutoClose();
      closeOnlineRoomModal();
      currentMode = "local";
      modeSelect.value = "local";
      updateOnlineBoardPlayerLabels();
      cancelPendingBee3Move();
      clearOnlinePremove();
      updateModeControls();
      updateControlLayout();
      updateOnlineEntryPanel();
      updateStatus();
      setApplySettingsPending(false);
      showTemporaryStatus("onlineLeftTable", null, 1400);
      scheduleSaveMainGameSession();
    }).catch(function (error) {
      console.warn("Online leave failed:", error);
      showTemporaryStatus("onlineOfferRetry", null, 2600);
    });
  }

  function handleOnlineUndoMock() {
    if (getOnlineBackendStatusKey()) { updateStatus(); return; }
    const room = getOnlineRoomSnapshot();
    if (!room || room.backend !== "supabase") { showTemporaryStatus("onlineOfferUnsupported", null, 1800); return; }
    submitOnlineOfferAction(function () { return getOnlineRoomAdapter().requestUndo(); });
  }

  function handleOnlineResignMock() {
    if (getOnlineBackendStatusKey()) { updateStatus(); return; }
    const room = getOnlineRoomSnapshot();
    const adapter = getOnlineRoomAdapter();

    if (!room || room.backend !== "supabase") {
      adapter.resign();
      showTemporaryStatus("onlineResignMock", null, 1400);
      return;
    }
    if (room.status === "finished") {
      showTemporaryStatus("onlineGameFinished", null, 1400);
      return;
    }
    if (!room.gameStarted) {
      showTemporaryStatus("onlineNotStarted", null, 1400);
      return;
    }
    if (!room.localSide) {
      showTemporaryStatus("onlineNotSeated", null, 1400);
      return;
    }
    if (onlineResignSubmitting) {
      return;
    }

    if (!onlineResignConfirmPending) {
      onlineResignConfirmPending = true;
      if (onlineResignButton) {
        onlineResignButton.textContent = t("onlineResignConfirm");
        onlineResignButton.title = t("onlineResignConfirm");
        onlineResignButton.setAttribute("aria-label", t("onlineResignConfirm"));
      }
      showTemporaryStatus("onlineResignConfirmStatus", null, 2500);
      onlineResignConfirmTimer = setTimeout(function () {
        resetOnlineResignConfirmation();
      }, 4000);
      return;
    }

    onlineResignSubmitting = true;
    Promise.resolve(adapter.resign()).then(function (result) {
      if (!result || !result.ok) {
        onlineResignSubmitting = false;
        showTemporaryStatus(result && result.reason === "not-started" ? "onlineNotStarted" : "onlineResignMock", null, 1400);
      }
    }).catch(function (error) {
      onlineResignSubmitting = false;
      console.warn("Online resign failed:", error);
      showTemporaryStatus("onlineResignMock", null, 1400);
    });
  }

  function handleOnlineDrawMock() {
    if (getOnlineBackendStatusKey()) { updateStatus(); return; }
    const room = getOnlineRoomSnapshot();
    const adapter = getOnlineRoomAdapter();
    if (!room || room.backend !== "supabase") {
      adapter.offerDraw();
      showTemporaryStatus("onlineDrawMock", null, 1400);
      return;
    }
    submitOnlineOfferAction(function () { return adapter.offerDraw(); });
  }

  function acceptOnlineDrawOffer() {
    const adapter = getOnlineRoomAdapter();

    if (!adapter || typeof adapter.acceptDrawOffer !== "function") {
      return;
    }

    submitOnlineOfferAction(function () { return adapter.acceptDrawOffer(); });
  }

  function declineOnlineDrawOffer() {
    const adapter = getOnlineRoomAdapter();
    if (adapter && typeof adapter.declineDrawOffer === "function") submitOnlineOfferAction(function () { return adapter.declineDrawOffer(); });
  }

  function requestOnlineRematch() {
    const room = getOnlineRoomSnapshot();
    const adapter = getOnlineRoomAdapter();

    if (!room || room.backend !== "supabase" || room.status !== "finished" ||
        !adapter || typeof adapter.offerRematch !== "function") {
      showTemporaryStatus("onlineRematchUnavailable", null, 1400);
      return;
    }
    if (!room.localSide) {
      showTemporaryStatus("onlineNotSeated", null, 1400);
      return;
    }

    if (!archiveMainGame(room)) return;
    Promise.resolve(adapter.offerRematch()).then(function (result) {
      if (result && result.ok) {
        if (result.reason !== "already-pending") {
          showTemporaryStatus(room.isRematchOfferFromOpponent ? "onlineRematchReady" : "onlineRematchOfferSent", null, 1400);
        } else {
          showTemporaryStatus("onlineRematchOfferSent", null, 1400);
        }
      } else {
        showTemporaryStatus("onlineRematchUnavailable", null, 1400);
      }
    }).catch(function (error) {
      console.warn("Online rematch request failed:", error);
      showTemporaryStatus("onlineRematchUnavailable", null, 1400);
    });
  }

  function acceptOnlineRematchOffer() {
    const adapter = getOnlineRoomAdapter();

    if (!adapter || typeof adapter.acceptRematch !== "function") {
      return;
    }

    if (!archiveMainGame()) return;
    Promise.resolve(adapter.acceptRematch()).catch(function (error) {
      console.warn("Online rematch accept failed:", error);
      showTemporaryStatus("onlineRematchUnavailable", null, 1400);
    });
  }

  function declineOnlineRematchOffer() {
    const adapter = getOnlineRoomAdapter();

    if (!adapter || typeof adapter.declineRematch !== "function") {
      return;
    }

    Promise.resolve(adapter.declineRematch()).catch(function (error) {
      console.warn("Online rematch decline failed:", error);
      showTemporaryStatus("onlineRematchUnavailable", null, 1400);
    });
  }

  function markOnlineReady() {
    const room = getOnlineRoomSnapshot();

    if (room && room.backend === "supabase" && room.status === "finished") {
      requestOnlineRematch();
      return;
    }

    const adapter = getOnlineRoomAdapter();

    if (!adapter || typeof adapter.markReady !== "function") {
      return;
    }

    Promise.resolve(adapter.markReady()).then(function () {
      updateOnlineRoomModal();
      updateStatus();
    }).catch(function (error) {
      console.warn("Online ready failed:", error);
    });
  }

  function switchOnlineSeat() {
    const room = getOnlineRoomSnapshot();
    const adapter = getOnlineRoomAdapter();

    if (!room || room.backend !== "supabase" || !adapter || typeof adapter.switchSeat !== "function") {
      showTemporaryStatus("onlineSwitchSeatFailed", null, 1400);
      return;
    }

    const targetColor = room.localSide === "white" ? "black" : room.localSide === "black" ? "white" : null;
    if (!targetColor) {
      showTemporaryStatus("onlineSwitchSeatFailed", null, 1400);
      return;
    }

    Promise.resolve(adapter.switchSeat(targetColor)).then(function (result) {
      if (!result || !result.ok) {
        showTemporaryStatus("onlineSwitchSeatFailed", null, 1400);
      }
      updateOnlineRoomModal();
      updateStatus();
    }).catch(function (error) {
      console.warn("Online seat switch failed:", error);
      showTemporaryStatus("onlineSwitchSeatFailed", null, 1400);
    });
  }

  function getCurrentMode() {
    return currentMode;
  }

  function isTurtle1Mode() {
    return currentMode === "turtle-newborn" || currentMode === "turtle-standard";
  }

  function isTurtle1NewbornMode() {
    return currentMode === "turtle-newborn";
  }

  function isTurtle1StandardMode() {
    return currentMode === "turtle-standard";
  }

  function isTurtle2Mode() {
    return currentMode === "turtle-2";
  }

  function isTurtle3Mode() {
    return currentMode === "turtle-3";
  }

  function isBee1Mode() {
    return currentMode === "bee-1";
  }

  function isBee2Mode() {
    return currentMode === "bee-2";
  }

  function isBee3Mode() {
    return currentMode === "bee-3";
  }

  function isOnlineMode() {
    return currentMode === "online";
  }

  function getOnlineLocalMoveBlockReason() {
    const backendKey = getOnlineBackendStatusKey();
    if (backendKey) return backendKey;
    const room = getOnlineRoomSnapshot();
    if (isOnlineMode() && getOnlineBackendState() && !room) return "onlineNotStarted";

    if (!isOnlineMode() || !room || room.backend !== "supabase") {
      return null;
    }
    if (room.status === "finished") {
      return "onlineGameFinished";
    }
    if (!room.gameStarted) {
      return "onlineNotStarted";
    }
    if (!room.localSide) {
      return "onlineNotSeated";
    }
    if (onlineMoveSubmitLocked || room.syncRequired || room.moveSubmitPending || room.positionVerified === false) {
      return "onlineMovePending";
    }
    if (room.sideToMove && room.sideToMove !== room.localSide) {
      return "onlineNotYourTurn";
    }

    return null;
  }

  function isOnlineActiveGameInProgress() {
    const room = getOnlineRoomSnapshot();

    return Boolean(isOnlineMode() &&
      room &&
      room.backend === "supabase" &&
      room.status === "active" &&
      room.gameStarted &&
      room.status !== "finished" &&
      !getOnlineGameOverInfoFromRoom(room));
  }

  function isInOnlineRoom() {
    const room = getOnlineRoomSnapshot();

    return Boolean(isOnlineMode() &&
      room &&
      room.roomCode &&
      room.status !== "left" &&
      room.status !== "abandoned");
  }

  function shouldBlockOnlineMoveUntilStarted() {
    const room = getOnlineRoomSnapshot();
    return isOnlineMode() && room && room.backend === "supabase" && !room.gameStarted;
  }

  function shouldBlockOnlineLocalMove() {
    return Boolean(getOnlineLocalMoveBlockReason());
  }

  function getLearningSettings() {
    const legalMovesLockedOff = isTurtle1Mode() || isTurtle2Mode();
    const showLegalMoves = isTurtle3Mode() || isBee1Mode() || isBee2Mode() || isBee3Mode() ? turtle3LegalMovesEnabled : legalMovesEnabled;

    return {
      allowKingCapture: isTurtle1Mode(),
      showLegalMoves: !legalMovesLockedOff && showLegalMoves,
      useCheckRules: !isTurtle1Mode(),
      premoveEnabled: isOnlineMode() && onlinePremoveEnabled
    };
  }

  function isExtraBotMode() {
    return Boolean(game.variantId && currentMode === "bot");
  }

  function isDuckGame() {
    return game.variantId === "duck-chess";
  }

  function duckMoveInput(move) {
    return { from: move.from, to: move.to, promotion: move.promotion, duck: move.captured === "k" ? undefined : move.duckAfter };
  }

  function onlineRowMove(row) {
    return { from: row.from_square, to: row.to_square, promotion: isDuckGame() ? row.promotion : row.promotion || "q",
      ...(isDuckGame() ? { duck: row.duck } : {}) };
  }

  function isBotTurn() {
    const learningOver = isTurtle1Mode() && turtleGameOver;
    const turtle2Over = isTurtle2Mode() && turtle2PenaltyGameOver;
    const standardOver = !isTurtle1Mode() && getGameOverInfo(game).isGameOver;
    return (getCurrentMode() === "bot" || isTurtle1Mode() || isTurtle2Mode() || isTurtle3Mode() || isBee1Mode() || isBee2Mode() || isBee3Mode()) && game.turn() !== playerColor && !learningOver && !turtle2Over && !standardOver && !pendingPromotion;
  }

  function isBotGameMode() {
    return getCurrentMode() === "bot" || isTurtle1Mode() || isTurtle2Mode() || isTurtle3Mode() || isBee1Mode() || isBee2Mode() || isBee3Mode();
  }

  function isKingCaptureAllowedMode() {
    return isTurtle1Mode();
  }

  function isCheckmatePosition(chessGame) {
    if (typeof chessGame.isCheckmate === "function") {
      return chessGame.isCheckmate();
    }

    return typeof chessGame.in_checkmate === "function" && chessGame.in_checkmate();
  }

  function isStalematePosition(chessGame) {
    if (typeof chessGame.isStalemate === "function") {
      return chessGame.isStalemate();
    }

    return typeof chessGame.in_stalemate === "function" && chessGame.in_stalemate();
  }

  function isDrawPosition(chessGame) {
    if (typeof chessGame.isDraw === "function") {
      return chessGame.isDraw();
    }

    return typeof chessGame.in_draw === "function" && chessGame.in_draw();
  }

  function isThreefoldPosition(chessGame) {
    if (typeof chessGame.isThreefoldRepetition === "function") {
      return chessGame.isThreefoldRepetition();
    }

    return typeof chessGame.in_threefold_repetition === "function" && chessGame.in_threefold_repetition();
  }

  function isInsufficientMaterialPosition(chessGame) {
    if (typeof chessGame.isInsufficientMaterial === "function") {
      return chessGame.isInsufficientMaterial();
    }

    return typeof chessGame.insufficient_material === "function" && chessGame.insufficient_material();
  }

  function getGameOverInfo(chessGame) {
    if (chessGame.variantId) {
      const result = chessGame.status();
      const winner = result.winner === "w" ? "white" : result.winner === "b" ? "black" : null;
      return {
        isGameOver: result.state !== "ongoing", winner,
        titleKey: winner === "white" ? "whiteWins" : winner === "black" ? "blackWins" : "draw",
        reasonKey: result.reason
      };
    }
    if (isCheckmatePosition(chessGame)) {
      const winner = chessGame.turn() === "w" ? "black" : "white";
      return {
        isGameOver: true,
        winner: winner,
        titleKey: winner === "white" ? "whiteWins" : "blackWins",
        reasonKey: "checkmate"
      };
    }

    if (isStalematePosition(chessGame)) {
      return {
        isGameOver: true,
        winner: null,
        titleKey: "draw",
        reasonKey: "stalemate"
      };
    }

    if (isThreefoldPosition(chessGame)) {
      return {
        isGameOver: true,
        winner: null,
        titleKey: "draw",
        reasonKey: "threefold"
      };
    }

    if (isInsufficientMaterialPosition(chessGame)) {
      return {
        isGameOver: true,
        winner: null,
        titleKey: "draw",
        reasonKey: "insufficient"
      };
    }

    if (isDrawPosition(chessGame)) {
      return {
        isGameOver: true,
        winner: null,
        titleKey: "draw",
        reasonKey: "draw"
      };
    }

    return {
      isGameOver: false,
      winner: null,
      titleKey: "",
      reasonKey: ""
    };
  }

  function shouldScheduleBotMove() {
    if (chess960Preview || duckDraft) return false;
    if (awaitingTurtleLastResistance && turtleLastResistanceState) {
      return !isReplayMode && turtleLastResistanceState.loserColor !== playerColor;
    }

    const turtle1Pending = isTurtle1CheckmateKingCapturePending();
    if (turtle1Pending) {
      return !isReplayMode && getTurtle1KingCaptureAttackerColor() !== playerColor;
    }

    return !isReplayMode &&
      !getGameOverInfo(game).isGameOver &&
      isBotTurn() &&
      (getCurrentMode() === "bot" || isTurtle1NewbornMode() || isTurtle1StandardMode() || isTurtle2Mode() || isTurtle3Mode() || isBee1Mode() || isBee2Mode() || isBee3Mode());
  }

  function usesPairedBotUndoMode() {
    return getCurrentMode() === "bot" || isTurtle2Mode() || isTurtle3Mode() || isBee1Mode() || isBee2Mode() || isBee3Mode();
  }

  function isLegalBotMoveObject(move) {
    if (!move || !move.from || !move.to) {
      return false;
    }

    return game.moves({ verbose: true }).some(function (candidate) {
      return candidate.from === move.from && candidate.to === move.to && (candidate.promotion || "") === (move.promotion || "");
    });
  }

  function stopExtraBot() {
    clearTimeout(extraBotTimeout);
    extraBotTimeout = null;
    if (extraBotWorker) extraBotWorker.terminate();
    extraBotWorker = null;
  }

  function cancelPendingBee3Move() {
    stopExtraBot();
    pendingBee3RequestId = null;
    pendingBee3Fen = null;
    pendingBee3BotColor = null;
    bee3RequestId++;

    if (botTimer) {
      clearTimeout(botTimer);
      botTimer = null;
    }

    isBotThinking = false;
    botThinkToken++;
    updateStatus();
  }

  function getBee3Worker() {
    if (!bee3WorkerAvailable || typeof Worker === "undefined") {
      if (!bee3WorkerFallbackLogged) {
        console.warn("Bee 3 using main-thread fallback.", {
          worker: false,
          source: "MAIN_THREAD_FALLBACK",
          reason: typeof Worker === "undefined" ? "Worker API unavailable" : "Worker disabled after error"
        });
        bee3WorkerFallbackLogged = true;
      }
      return null;
    }

    if (bee3Worker) {
      return bee3Worker;
    }

    try {
      bee3Worker = new Worker("bots/bee3-worker.js");
      bee3WorkerFallbackLogged = false;
      console.info("Bee 3 worker created.");
      bee3Worker.onmessage = handleBee3WorkerMessage;
      bee3Worker.onerror = function (error) {
        console.error("Bee 3 worker error:", error);
        console.warn("Bee 3 using main-thread fallback.");
        bee3WorkerAvailable = false;
        pendingBee3RequestId = null;
        pendingBee3Fen = null;
        pendingBee3BotColor = null;
        isBotThinking = false;
        botThinkToken++;
        updateStatus();
      };
      return bee3Worker;
    } catch (error) {
      console.error("Bee 3 worker error:", error);
      console.warn("Bee 3 using main-thread fallback.");
      bee3WorkerAvailable = false;
      return null;
    }
  }

  function getBee3MainThreadMove(chessGame, color) {
    if (window.Bee3Bot && typeof window.Bee3Bot.chooseBee3Move === "function") {
      const move = window.Bee3Bot.chooseBee3Move(chessGame, color);
      if (move) {
        return move;
      }
      console.warn("Bee 3 returned no move.");
      return null;
    }

    console.warn("Bee 3 is not loaded.");
    return null;
  }

  function requestBee3WorkerMove(fen, botColor) {
    const worker = getBee3Worker();
    if (!worker) {
      return false;
    }

    const requestId = ++bee3RequestId;
    pendingBee3RequestId = requestId;
    pendingBee3Fen = fen;
    pendingBee3BotColor = botColor;
    isBotThinking = true;
    updateStatus();
    console.info("Bee 3 worker request:", requestId);

    try {
      worker.postMessage({
        type: "chooseBee3Move",
        requestId: requestId,
        fen: fen,
        botColor: botColor
      });
      return true;
    } catch (error) {
      console.error("Bee 3 worker error:", error);
      console.warn("Bee 3 using main-thread fallback.");
      pendingBee3RequestId = null;
      pendingBee3Fen = null;
      pendingBee3BotColor = null;
      isBotThinking = false;
      updateStatus();
      return false;
    }
  }

  function handleBee3WorkerMessage(event) {
    const data = event && event.data ? event.data : {};
    if (data.type === "bee3WorkerLoaded") {
      console.info("Bee 3 worker loaded", {
        worker: data.worker === true,
        hasChess: data.hasChess === true,
        hasBee3: data.hasBee3 === true
      });
      if (!data.hasChess || !data.hasBee3) {
        console.warn("Bee 3 using main-thread fallback.");
        bee3WorkerAvailable = false;
      }
      return;
    }

    if (data.type !== "bee3MoveResult") {
      return;
    }

    console.info("Bee 3 worker result:", data.requestId, data.elapsedMs, {
      source: data.source,
      worker: data.worker === true
    });

    if (data.requestId !== pendingBee3RequestId) {
      return;
    }

    const requestFen = pendingBee3Fen;
    const requestColor = pendingBee3BotColor;
    pendingBee3RequestId = null;
    pendingBee3Fen = null;
    pendingBee3BotColor = null;

    if (isReplayMode || getGameOverInfo(game).isGameOver || !isBee3Mode() || game.fen() !== requestFen || game.turn() !== requestColor) {
      isBotThinking = false;
      updateStatus();
      return;
    }

    if (data.error) {
      console.error("Bee 3 worker returned an error:", data.error);
      console.warn("Bee 3 using main-thread fallback.", {
        worker: false,
        source: "MAIN_THREAD_FALLBACK"
      });
      const fallbackMove = getBee3MainThreadMove(game, requestColor);
      if (fallbackMove && isLegalBotMoveObject(fallbackMove)) {
        commitMoveFromSource({
          from: fallbackMove.from,
          to: fallbackMove.to,
          promotion: fallbackMove.promotion || "q"
        }, MOVE_SOURCES.BOT, { skipPremove: true });
        lastBotMove = {
          piece: fallbackMove.piece,
          from: fallbackMove.from,
          to: fallbackMove.to
        };
      }
      isBotThinking = false;
      renderBoard();
      return;
    }

    if (!isLegalBotMoveObject(data.move)) {
      console.warn("Bee 3 worker returned malformed or illegal move.", data.move);
      isBotThinking = false;
      renderBoard();
      return;
    }

    commitMoveFromSource({
      from: data.move.from,
      to: data.move.to,
      promotion: data.move.promotion || "q"
    }, MOVE_SOURCES.BOT, { skipPremove: true });
    lastBotMove = {
      piece: data.move.piece,
      from: data.move.from,
      to: data.move.to
    };
    isBotThinking = false;
    renderBoard();
  }

  function scheduleBotMove() {
    if (isBotThinking) {
      return;
    }

    if (botTimer) {
      clearTimeout(botTimer);
      botTimer = null;
    }

    if (!shouldScheduleBotMove()) {
      return;
    }

    const scheduledToken = ++botThinkToken;
    const delayMs = awaitingTurtleLastResistance && turtleLastResistanceState ? 3000 : 300;
    botTimer = setTimeout(function () {
      botTimer = null;
      if (scheduledToken !== botThinkToken || !shouldScheduleBotMove() || isBotThinking) {
        return;
      }

      isBotThinking = true;
      if (game.variantId) {
        requestExtraBot();
        return;
      }
      setTimeout(function () {
        try {
          if (scheduledToken !== botThinkToken) {
            return;
          }
          makeBotMove();
        } catch (error) {
          console.error("Bot move failed:", error);
        } finally {
          if (!pendingBee3RequestId) {
            isBotThinking = false;
            updateStatus();
          }
        }
      }, 0);
    }, delayMs);
  }

  function requestExtraBot() {
    const version = isDuckGame() ? "?v=duck" : game.variantId === "atomic" ? "?v=atomic" : game.setup ? "?v=chess960" : "";
    const workerUrl = new URL("variants/extra-check/bot-worker.js" + version, document.baseURI);
    const position = game;
    const fen = game.fen();
    const failed = () => {
      stopExtraBot();
      isBotThinking = false;
      clearPremove();
      cancelActiveDrag(false);
      renderBoard();
      showTemporaryStatus("extraBotFailed", null, 5500);
    };
    try {
      extraBotWorker ??= new Worker(workerUrl);
      const worker = extraBotWorker;
      const token = botThinkToken;
      worker.onerror = failed;
      worker.onmessage = ({ data }) => {
        if (worker !== extraBotWorker || token !== botThinkToken || game !== position || game.fen() !== fen) return;
        clearTimeout(extraBotTimeout);
        const move = data.move;
        if (isDuckGame()) {
          const draft = game.preview(move);
          if (!draft) { failed(); return; }
          if (draft.move.captured === "k") delete move.duck;
          else if (!draft.targets.includes(move.duck)) { failed(); return; }
        } else if (!move || !isLegalBotMoveObject(move)) { failed(); return; }
        isBotThinking = false;
        if (commitMoveFromSource(move, MOVE_SOURCES.BOT)) {
          const origin = dragFromSquare && game.get(dragFromSquare);
          if (!origin || origin.color !== playerColor || game.status().state !== "ongoing") cancelActiveDrag(false);
          renderBoard();
        }
      };
      extraBotTimeout = setTimeout(failed, 8000);
      const mobile = matchMedia("(pointer: coarse)").matches;
      worker.postMessage({ variant: game.variantId, initialFen: game.setup?.fen ?? game.initialFen?.(), moves: game.history({ verbose: true }),
        time: mobile ? 700 : 1300, hash: mobile ? 12 : 24 });
      updateStatus();
    } catch {
      failed();
    }
  }

  function clearExtraCheckEffects() {
    extraMotion.length = 0;
    extraCheckSound.stop();
  }

  function stopAtomicSounds() {
    for (const type of Object.keys(ATOMIC_SOUND_ASSETS)) gameSoundPlayers[type]?.pause();
  }

  function clearAtomicEffects() {
    atomicEffects.clear();
    atomicVictory = null;
    stopAtomicSounds();
  }

  function hideGameOverOverlay() {
    clearTimeout(extraResultTimer);
    extraResultTimer = null;
    if (gameOverOverlay) {
      gameOverOverlay.classList.add("hidden");
    }
  }

  function showGameOverOverlay(info) {
    if (!gameOverOverlay || !gameOverTitle || !gameOverReason) {
      return;
    }

    if (info.reasonKey === "king-explosion" && atomicVictory?.game === game && atomicEffects.motion()) {
      const delay = atomicVictory.until - performance.now();
      if (delay > 0) {
        if (extraResultTimer === null) {
          const victory = atomicVictory;
          extraResultTimer = setTimeout(function () {
            extraResultTimer = null;
            if (atomicVictory === victory && game === victory.game && !isReplayMode) showGameOverOverlay(info);
          }, Math.ceil(delay));
        }
        return;
      }
    }

    const hit = extraMotion.at(-1);
    if (game.variantId === "three-check" && info.reasonKey === "third-check" && hit?.final && extraVisual.motionEnabled()) {
      const delay = extraVisual.fallDuration - (performance.now() - hit.started);
      if (delay > 0) {
        if (extraResultTimer === null) {
          const position = game;
          extraResultTimer = setTimeout(function () {
            extraResultTimer = null;
            if (game === position && !isReplayMode && extraMotion.at(-1) === hit) showGameOverOverlay(info);
          }, Math.ceil(delay));
        }
        return;
      }
    }

    gameOverOverlay.dataset.variant = game.variantId || "";
    gameOverTitle.textContent = t(info.titleKey);
    gameOverReason.textContent = t(info.reasonKey);
    const duckClicks = isDuckGame() ? duckAudio.count() : 0;
    duckAudioSummary.hidden = !duckClicks;
    duckAudioSummary.textContent = duckClicks ? (language === "vi"
      ? `Bạn đã nghịch Vịt ${duckClicks} lần trong ván này. Nhớ tập trung đánh cờ nghen! :Đ`
      : `You played with the duck ${duckClicks} ${duckClicks === 1 ? "time" : "times"} this game. Keep your eyes on the board! :D`) : "";
    if (newGameOverlayButton) {
      const room = getOnlineRoomSnapshot();
      const isOnlineFinished = isOnlineMode() && room && room.backend === "supabase" && room.status === "finished";
      newGameOverlayButton.textContent = isOnlineFinished ? t("onlineRematch") : t("newGame");
    }
    gameOverOverlay.classList.remove("hidden");
  }

  function checkAndShowGameOver() {
    if (isReplayMode || isTurtle1Mode() || isTurtle2Mode() || game.variantId && isOnlineMode()) {
      return false;
    }

    const info = getGameOverInfo(game);

    if (!info.isGameOver) {
      gameOverReviewDismissed = false;
      hideGameOverOverlay();
      return false;
    }

    if (gameOverReviewDismissed) {
      hideGameOverOverlay();
      return true;
    }

    if (botTimer) {
      clearTimeout(botTimer);
      botTimer = null;
    }
    pendingBee3RequestId = null;
    pendingBee3Fen = null;
    pendingBee3BotColor = null;
    bee3RequestId++;
    isBotThinking = false;
    botThinkToken++;

    clearSelection();
    clearPremove();
    showGameOverOverlay(info);
    return true;
  }

  function getReplaySourceHistory() {
    return isTurtle1Mode() ? turtleMoveHistory.slice() : game.history({ verbose: true });
  }

  function buildReplayGameToPly(ply) {
    const nextReplayGame = game.variantId ? extraRules.create(Chess, game.variantId, game.setup ?? game.initialFen?.()) : new Chess();
    const sourceHistory = getReplaySourceHistory();
    const safePly = Math.max(0, Math.min(ply, sourceHistory.length));

    if (isTurtle1Mode() && safePly > 0 && sourceHistory[safePly - 1] && sourceHistory[safePly - 1].fenAfter) {
      nextReplayGame.load(sourceHistory[safePly - 1].fenAfter);
      return nextReplayGame;
    }

    for (let index = 0; index < safePly; index++) {
      const move = sourceHistory[index];

      const appliedMove = nextReplayGame.move(isDuckGame() ? duckMoveInput(move) : {
        from: move.from,
        to: move.to,
        promotion: move.promotion || "q"
      });

      if (!appliedMove) {
        break;
      }
    }

    return nextReplayGame;
  }

  function getDisplayGame() {
    return chess960Preview || (isReplayMode && replayGame ? replayGame : duckDraft?.view ?? game);
  }

  function getReplayMoveLabel(ply) {
    const safePly = Math.max(0, Number(ply) || 0);

    if (!safePly) {
      return t("reviewingPrefix") + " " + t("moveLabel") + " 0";
    }

    const moveNumber = Math.ceil(safePly / 2);
    const side = safePly % 2 === 1 ? t("whiteSide") : t("blackSide");

    return t("reviewingPrefix") + " " + t("moveLabel") + " " + moveNumber + " " + side;
  }

  function updateReplayBanner() {
    if (historySlotPanel) {
      historySlotPanel.classList.toggle("hidden", isReplayMode);
    }

    if (!replayBanner || !replayLabel) {
      return;
    }

    if (!isReplayMode) {
      replayBanner.classList.add("hidden");
      return;
    }

    replayLabel.textContent = getReplayMoveLabel(replayPly);
    replayBanner.classList.remove("hidden");
  }

  function exitReplayMode(skipBotSchedule) {
    const wasReviewing = isReplayMode;
    isReplayMode = false;
    replayPly = null;
    replayGame = null;
    const showOnlineCheckResult = wasReviewing && game.variantId === "three-check" && isOnlineMode() && !gameOverReviewDismissed;
    updateReplayBanner();
    renderBoard();
    scheduleSaveMainGameSession();
    if (showOnlineCheckResult) {
      onlineFinishedOverlayKey = null;
      handleOnlineFinishedSnapshot();
    }
    if (!skipBotSchedule) {
      scheduleBotMove();
    }
  }

  function enterReplayMode(ply) {
    if (chess960Preview) return;
    const historyLength = getReplaySourceHistory().length;

    if (ply >= historyLength && !getGameOverInfo(game).isGameOver) {
      exitReplayMode(true);
      return;
    }

    stopExtraBot();
    clearExtraCheckEffects();
    clearAtomicEffects();
    if (game.variantId) cancelActiveDrag(false);
    isReplayMode = true;
    replayPly = Math.max(0, Math.min(ply, historyLength));
    replayGame = buildReplayGameToPly(replayPly);

    if (botTimer) {
      clearTimeout(botTimer);
      botTimer = null;
    }
    pendingBee3RequestId = null;
    pendingBee3Fen = null;
    pendingBee3BotColor = null;
    bee3RequestId++;
    isBotThinking = false;
    botThinkToken++;

    clearSelection();
    clearPremove();
    clearAnnotations();
    hidePromotionPicker();
    hideGameOverOverlay();
    updateReplayBanner();
    renderBoard();
    scheduleSaveMainGameSession();
  }

  function chooseRandomMove() {
    const moves = game.moves({ verbose: true });

    if (!moves.length) {
      return null;
    }

    return moves[Math.floor(Math.random() * moves.length)];
  }

  function oppositeColor(color) {
    return color === "w" ? "b" : "w";
  }

  function isInsideBoard(file, rank) {
    return file >= 0 && file < 8 && rank >= 1 && rank <= 8;
  }

  function squareFromCoords(file, rank) {
    return "abcdefgh"[file] + rank;
  }

  function coordsFromSquare(square) {
    return {
      file: "abcdefgh".indexOf(square[0]),
      rank: Number(square[1])
    };
  }

  function findKingSquare(color) {
    const rows = game.board();

    for (let row = 0; row < rows.length; row++) {
      for (let col = 0; col < rows[row].length; col++) {
        const piece = rows[row][col];

        if (piece && piece.type === "k" && piece.color === color) {
          return boardArraySquare(row, col);
        }
      }
    }

    return null;
  }

  function getKingSquare(color) {
    return findKingSquare(color);
  }

  function getTurtlePseudoMovesFrom(from) {
    const piece = game.get(from);
    return piece ? captureRules.moves(captureRules.parse(game.fen()), { from, color: piece.color }) : [];
  }

  function getAllTurtlePseudoMoves(color) {
    return captureRules.moves(captureRules.parse(game.fen()), { color })
      .filter(move => !move.promotion || move.promotion === "q")
      .sort((a, b) => Number(b.from[1]) - Number(a.from[1]) || a.from[0].localeCompare(b.from[0]));
  }

  function getTurtle1KingCaptureAttackerColor() {
    if (awaitingTurtleKingCapture && turtleKingCaptureState) {
      return turtleKingCaptureState.winnerColor;
    }

    if (!isKingCaptureAllowedMode() || turtleGameOver || !isCheckmatePosition(game)) {
      return null;
    }

    return oppositeColor(game.turn());
  }

  function getTurtle1KingCaptureCandidates(attackerColor, kingColor) {
    if (!isKingCaptureAllowedMode() || !attackerColor || !kingColor) {
      return [];
    }

    const kingSquare = getKingSquare(kingColor);
    if (!kingSquare) {
      return [];
    }

    return getAllTurtlePseudoMoves(attackerColor).filter(function (move) {
      return move.to === kingSquare && move.captured === "k";
    });
  }

  function getTurtle1FallbackKingCaptureCandidate(attackerColor, kingColor) {
    const kingSquare = kingColor ? getKingSquare(kingColor) : null;
    if (!attackerColor || !kingSquare) {
      return null;
    }

    const pieces = [];
    game.board().forEach(function (row, rowIndex) {
      row.forEach(function (piece, colIndex) {
        if (piece && piece.color === attackerColor) {
          const from = boardArraySquare(rowIndex, colIndex);
          pieces.push({
            from: from,
            to: kingSquare,
            piece: piece.type,
            color: attackerColor,
            captured: "k",
            capturedColor: kingColor,
            forcedKingCapture: true
          });
        }
      });
    });

    return pieces.sort(function (a, b) {
      const distanceDiff = turtleSquareDistance(a.from, kingSquare) - turtleSquareDistance(b.from, kingSquare);
      if (distanceDiff) {
        return distanceDiff;
      }

      const keyA = a.from + a.to;
      const keyB = b.from + b.to;
      return keyA < keyB ? -1 : keyA > keyB ? 1 : 0;
    })[0] || null;
  }

  function getTurtle1PendingKingCaptureInfo() {
    if (awaitingTurtleKingCapture && turtleKingCaptureState) {
      const attackerColor = turtleKingCaptureState.winnerColor;
      const kingColor = turtleKingCaptureState.loserColor;
      let candidates = getTurtle1KingCaptureCandidates(attackerColor, kingColor);
      if (!candidates.length) {
        const fallbackCandidate = getTurtle1FallbackKingCaptureCandidate(attackerColor, kingColor);
        if (fallbackCandidate) {
          candidates = [fallbackCandidate];
        }
      }
      return {
        pending: true,
        attackerColor: attackerColor,
        kingColor: kingColor,
        kingSquare: getKingSquare(kingColor),
        candidates: candidates
      };
    }

    if (awaitingTurtleLastResistance) {
      return {
        pending: false,
        attackerColor: null,
        kingColor: null,
        kingSquare: null,
        candidates: []
      };
    }

    const attackerColor = getTurtle1KingCaptureAttackerColor();
    const kingColor = attackerColor ? oppositeColor(attackerColor) : null;
    const candidates = getTurtle1KingCaptureCandidates(attackerColor, kingColor);

    return {
      pending: Boolean(attackerColor && candidates.length),
      attackerColor: attackerColor,
      kingColor: kingColor,
      kingSquare: kingColor ? getKingSquare(kingColor) : null,
      candidates: candidates
    };
  }

  function clearTurtle1KingCaptureFlow() {
    awaitingTurtleLastResistance = false;
    turtleLastResistanceState = null;
    awaitingTurtleKingCapture = false;
    turtleKingCaptureState = null;
  }

  function isTurtle1BotColor(color) {
    return isTurtle1Mode() && isBotGameMode() && color !== playerColor;
  }

  function enterTurtle1LastResistanceState(loserColor, winnerColor) {
    if (!isTurtle1Mode() || !loserColor || !winnerColor) {
      return false;
    }

    awaitingTurtleKingCapture = false;
    turtleKingCaptureState = null;
    awaitingTurtleLastResistance = true;
    turtleLastResistanceState = {
      loserColor: loserColor,
      winnerColor: winnerColor,
      reason: "checkmate",
      mustAllowKingCaptureAfterResistance: true
    };
    clearSelection();
    clearPremove();
    return true;
  }

  function enterTurtle1KingCaptureState(winnerColor, loserColor) {
    if (!isTurtle1Mode() || !winnerColor || !loserColor) {
      return false;
    }

    awaitingTurtleLastResistance = false;
    turtleLastResistanceState = null;
    awaitingTurtleKingCapture = true;
    turtleKingCaptureState = {
      winnerColor: winnerColor,
      loserColor: loserColor,
      reason: "after_last_resistance",
      kingSquare: getKingSquare(loserColor)
    };
    clearSelection();
    clearPremove();
    return true;
  }

  function isTurtle1CheckmateKingCapturePending() {
    return getTurtle1PendingKingCaptureInfo().pending;
  }

  function isTurtle1KingCaptureMove(from, to) {
    const info = getTurtle1PendingKingCaptureInfo();
    return info.pending && info.candidates.some(function (move) {
      return move.from === from && move.to === to;
    });
  }

  function chooseTurtle1KingCaptureMove() {
    const info = getTurtle1PendingKingCaptureInfo();
    if (!info.pending) {
      return null;
    }

    return info.candidates.slice().sort(function (a, b) {
      const valueDiff = (pieceValues[b.captured] || 0) - (pieceValues[a.captured] || 0);
      if (valueDiff) {
        return valueDiff;
      }

      const keyA = a.from + a.to + (a.promotion || "");
      const keyB = b.from + b.to + (b.promotion || "");
      return keyA < keyB ? -1 : keyA > keyB ? 1 : 0;
    })[0];
  }

  function turtleSquareDistance(left, right) {
    const leftCoords = coordsFromSquare(left);
    const rightCoords = coordsFromSquare(right);
    if (!leftCoords || !rightCoords) {
      return 99;
    }

    return Math.max(Math.abs(leftCoords.file - rightCoords.file), Math.abs(leftCoords.rank - rightCoords.rank));
  }

  function simulateTurtleMove(move, callback) {
    const current = game;
    const next = captureRules.advance(captureRules.parse(current.fen()), move);
    if (!next) return null;
    try {
      game = new Chess(captureRules.fen(next));
      return callback(current.get(move.from), move.captured ? current.get(move.capturedSquare || move.to) : null);
    } finally {
      game = current;
    }
  }

  function turtle1PseudoMoveAllowsKingCaptureAfter(move, state) {
    return Boolean(move && state && simulateTurtleMove(move,
      () => getTurtle1KingCaptureCandidates(state.winnerColor, state.loserColor).length > 0));
  }

  function getTurtle1LastResistancePseudoMoves(state) {
    if (!state || !state.loserColor) {
      return [];
    }

    const kingSquare = getKingSquare(state.loserColor);
    const kingMoves = kingSquare ? getTurtlePseudoMovesFrom(kingSquare).filter(function (move) {
      return move.captured !== "k";
    }) : [];
    if (kingMoves.length) {
      return kingMoves;
    }

    const moves = getAllTurtlePseudoMoves(state.loserColor).filter(function (move) {
      return move.captured !== "k";
    });
    return moves.sort(function (a, b) {
      const aDistance = kingSquare ? turtleSquareDistance(a.from, kingSquare) : 99;
      const bDistance = kingSquare ? turtleSquareDistance(b.from, kingSquare) : 99;
      if (aDistance !== bDistance) {
        return aDistance - bDistance;
      }

      const keyA = a.from + a.to + (a.promotion || "");
      const keyB = b.from + b.to + (b.promotion || "");
      return keyA < keyB ? -1 : keyA > keyB ? 1 : 0;
    });
  }

  function chooseTurtle1LastResistanceMove() {
    if (!awaitingTurtleLastResistance || !turtleLastResistanceState) {
      return null;
    }

    const moves = getTurtle1LastResistancePseudoMoves(turtleLastResistanceState);
    if (!moves.length) {
      console.warn("Turtle last resistance has no pseudo move; entering king capture state.", turtleLastResistanceState);
      enterTurtle1KingCaptureState(turtleLastResistanceState.winnerColor, turtleLastResistanceState.loserColor);
      return null;
    }

    const keepingKingCapturable = moves.filter(function (move) {
      return turtle1PseudoMoveAllowsKingCaptureAfter(move, turtleLastResistanceState);
    });
    const candidates = keepingKingCapturable.length ? keepingKingCapturable : moves;
    return candidates.slice().sort(function (a, b) {
      const aKing = a.piece === "k" ? 0 : 1;
      const bKing = b.piece === "k" ? 0 : 1;
      if (aKing !== bKing) {
        return aKing - bKing;
      }

      const keyA = a.from + a.to + (a.promotion || "");
      const keyB = b.from + b.to + (b.promotion || "");
      return keyA < keyB ? -1 : keyA > keyB ? 1 : 0;
    })[0];
  }

  function resolveTurtle1CheckmateWithoutKingCaptureFallback() {
    if (!isTurtle1Mode() || turtleGameOver || awaitingTurtleLastResistance || awaitingTurtleKingCapture || !isCheckmatePosition(game)) {
      return false;
    }

    const loserColor = game.turn();
    const winnerColor = oppositeColor(loserColor);
    if (isTurtle1BotColor(loserColor)) {
      enterTurtle1LastResistanceState(loserColor, winnerColor);
      scheduleBotMove();
      return true;
    }

    const info = getTurtle1PendingKingCaptureInfo();
    if (info.pending) {
      return false;
    }

    console.warn("Turtle 1 checkmate reached without a king-capture candidate; ending with Turtle 1 fallback.", {
      winnerColor: winnerColor,
      loserColor: loserColor,
      fen: game.fen()
    });
    endByKingCapture(winnerColor);
    return true;
  }

  window.Turtle1BotContext = {
    get game() { return game; },
    pieceValues: pieceValues,
    oppositeColor: oppositeColor,
    getKingSquare: getKingSquare,
    getTurtlePseudoMovesFrom: getTurtlePseudoMovesFrom,
    getAllTurtlePseudoMoves: getAllTurtlePseudoMoves,
    simulateMove: simulateTurtleMove,
    isAttacked: (square, color) => captureRules.attacked(captureRules.parse(game.fen()), square, color),
    getLastBotMove: function () {
      return lastBotMove;
    }
  };

  // Restoring a session or switching variants can replace the game object.
  window.Turtle2BotContext = {
    get game() { return game; },
    pieceValues: pieceValues,
    oppositeColor: oppositeColor,
    getKingSquare: getKingSquare,
    getLastBotMove: function () {
      return lastBotMove;
    }
  };

  window.Turtle3BotContext = {
    get game() { return game; },
    pieceValues: pieceValues,
    oppositeColor: oppositeColor,
    getKingSquare: getKingSquare,
    getLastBotMove: function () {
      return lastBotMove;
    }
  };

  window.Bee1BotContext = {
    get game() { return game; },
    pieceValues: pieceValues,
    oppositeColor: oppositeColor,
    getKingSquare: getKingSquare,
    getLastBotMove: function () {
      return lastBotMove;
    }
  };

  function isKingCaptureMove(from, to) {
    if (!isTurtle1Mode()) {
      return false;
    }

    const targetPiece = game.get(to);
    return Boolean(targetPiece && targetPiece.type === "k" && getTurtlePseudoMovesFrom(from).some(function (move) {
      return move.to === to;
    }));
  }

  function endByKingCapture(winnerColor) {
    if (!isTurtle1Mode()) {
      return;
    }

    clearTurtle1KingCaptureFlow();
    turtleGameOver = true;
    turtleWinner = winnerColor;
    clearPremove();
    clearSelection();

    if (winnerColor === playerColor) {
      turtleEndStatusKey = "turtleKingCapturedByPlayer";
      turtleEndStatusParams = {};
    } else {
      turtleEndStatusKey = "turtleKingLost";
      turtleEndStatusParams = {};
    }

    saveCompletedGameToHistory("capture-king", winnerColor);
    showTemporaryStatus(turtleEndStatusKey, turtleEndStatusParams, 4000);
  }

  function clearLearningState() {
    turtleGameOver = false;
    turtleWinner = null;
    turtleMoveHistory = [];
    turtleRedoStack = [];
    undoCount = 0;
    lastBotMove = null;
    turtleEndStatusKey = "turtleKingLost";
    turtleEndStatusParams = {};
    clearTurtle1KingCaptureFlow();
    turtle2LeftKingCount = 0;
    turtle2WarningHistory = [];
    turtle2WarningRedoStack = [];
    turtle2KingCaptureEnabled = false;
    turtle2PenaltyGameOver = false;
    turtle2ActiveWarningKey = null;
    turtle2WarningKingSquare = null;
    turtle2PenaltyKingSquare = null;
    clearTurtle2WarningFlash();
  }

  function chooseGreedyMove() {
    const moves = game.moves({ verbose: true });
    const captures = moves.filter(function (move) {
      return move.captured;
    });

    if (!captures.length) {
      return chooseRandomMove();
    }

    const bestValue = Math.max.apply(null, captures.map(function (move) {
      return pieceValues[move.captured] || 0;
    }));
    const bestMoves = captures.filter(function (move) {
      return (pieceValues[move.captured] || 0) === bestValue;
    });

    return bestMoves[Math.floor(Math.random() * bestMoves.length)];
  }

  function evaluateBoard(chessGame) {
    let score = 0;
    const rows = chessGame.board();

    rows.forEach(function (row) {
      row.forEach(function (piece) {
        if (!piece) {
          return;
        }

        const value = pieceValues[piece.type] || 0;
        score += piece.color === "w" ? value : -value;
      });
    });

    return score;
  }

  function minimax(chessGame, depth, isMaximizing) {
    if (depth === 0 || chessGame.game_over()) {
      return evaluateBoard(chessGame);
    }

    const moves = chessGame.moves({ verbose: true });

    if (isMaximizing) {
      let bestScore = -Infinity;

      moves.forEach(function (move) {
        chessGame.move({
          from: move.from,
          to: move.to,
          promotion: move.promotion || "q"
        });
        bestScore = Math.max(bestScore, minimax(chessGame, depth - 1, false));
        chessGame.undo();
      });

      return bestScore;
    }

    let bestScore = Infinity;

    moves.forEach(function (move) {
      chessGame.move({
        from: move.from,
        to: move.to,
        promotion: move.promotion || "q"
      });
      bestScore = Math.min(bestScore, minimax(chessGame, depth - 1, true));
      chessGame.undo();
    });

    return bestScore;
  }

  function getBestMove(chessGame) {
    const moves = chessGame.moves({ verbose: true });

    if (!moves.length) {
      return null;
    }

    const botIsWhite = chessGame.turn() === "w";
    let bestScore = botIsWhite ? -Infinity : Infinity;
    let bestMoves = [];

    moves.forEach(function (move) {
      chessGame.move({
        from: move.from,
        to: move.to,
        promotion: move.promotion || "q"
      });

      const score = minimax(chessGame, 1, !botIsWhite);
      chessGame.undo();

      if (botIsWhite && score > bestScore || !botIsWhite && score < bestScore) {
        bestScore = score;
        bestMoves = [move];
      } else if (score === bestScore) {
        bestMoves.push(move);
      }
    });

    return bestMoves[Math.floor(Math.random() * bestMoves.length)];
  }

  function getBotMove(chessGame, color) {
    const mode = getCurrentMode();

    if (mode === "bee-3") {
      return getBee3MainThreadMove(chessGame, color);
    }

    if (mode === "bee-2") {
      if (window.Bee2Bot && typeof window.Bee2Bot.chooseBee2Move === "function") {
        console.log("Bee2 Context:", window.Bee2Bot.buildBee2Context(chessGame, color));
        const move = window.Bee2Bot.chooseBee2Move(chessGame, color);

        if (move) {
          return move;
        }
      }

      if (typeof window.chooseBee1BotMove === "function") {
        return window.chooseBee1BotMove(chessGame, color);
      }

      return null;
    }

    if (mode === "bee-1") {
      return window.chooseBee1BotMove(chessGame, color);
    }

    let move = chooseRandomMove();

    if (botDifficulty === "greedy") {
      move = chooseGreedyMove();
    } else if (botDifficulty === "minimax") {
      move = getBestMove(chessGame);
    }

    return move;
  }

  function makeBotMove() {
    if (isReplayMode || getGameOverInfo(game).isGameOver && !isTurtle1CheckmateKingCapturePending()) {
      if (!(awaitingTurtleLastResistance && turtleLastResistanceState)) {
        return;
      }
    }

    if (awaitingTurtleLastResistance && turtleLastResistanceState) {
      if (turtleLastResistanceState.loserColor === playerColor) {
        return;
      }

      const resistanceMove = chooseTurtle1LastResistanceMove();
      if (!resistanceMove) {
        renderBoard();
        return;
      }

      makeTurtleMove({
        from: resistanceMove.from,
        to: resistanceMove.to,
        promotion: resistanceMove.promotion
      }, { isLastResistance: true, source: MOVE_SOURCES.BOT });
      lastBotMove = {
        piece: resistanceMove.piece,
        from: resistanceMove.from,
        to: resistanceMove.to
      };
      renderBoard();
      return;
    }

    if (isTurtle1CheckmateKingCapturePending()) {
      if (getTurtle1KingCaptureAttackerColor() === playerColor) {
        return;
      }
    } else if (!isBotTurn()) {
      return;
    }

    if (isTurtle1Mode()) {
      const turtleMove = chooseTurtle1KingCaptureMove() || (isTurtle1NewbornMode() ? chooseTurtle1NewbornBotMove() : chooseTurtle1StandardBotMove());

      if (!turtleMove) {
        renderBoard();
        return;
      }

      makeTurtleMove({
        from: turtleMove.from,
        to: turtleMove.to,
        promotion: turtleMove.promotion
      }, { source: MOVE_SOURCES.BOT });
      lastBotMove = {
        piece: turtleMove.piece,
        from: turtleMove.from,
        to: turtleMove.to
      };
      renderBoard();
      return;
    }

    if (isTurtle2Mode()) {
      const turtle2Move = chooseTurtle2BotMove();

      if (!turtle2Move) {
        renderBoard();
        return;
      }

      commitMoveFromSource({
        from: turtle2Move.from,
        to: turtle2Move.to,
        promotion: turtle2Move.promotion || "q"
      }, MOVE_SOURCES.BOT, { skipPremove: true });
      lastBotMove = {
        piece: turtle2Move.piece,
        from: turtle2Move.from,
        to: turtle2Move.to
      };
      renderBoard();
      return;
    }

    if (isTurtle3Mode()) {
      const turtle3Move = chooseTurtle3BotMove();

      if (!turtle3Move) {
        renderBoard();
        return;
      }

      commitMoveFromSource({
        from: turtle3Move.from,
        to: turtle3Move.to,
        promotion: turtle3Move.promotion || "q"
      }, MOVE_SOURCES.BOT, { skipPremove: true });
      lastBotMove = {
        piece: turtle3Move.piece,
        from: turtle3Move.from,
        to: turtle3Move.to
      };
      renderBoard();
      return;
    }

    if (isBee3Mode()) {
      const bee3Fen = game.fen();
      const bee3Color = game.turn();
      if (requestBee3WorkerMove(bee3Fen, bee3Color)) {
        renderBoard();
        return;
      }

      console.info("Bee 3 main-thread fallback request:", {
        worker: false,
        source: "MAIN_THREAD_FALLBACK"
      });
      const bee3Move = getBee3MainThreadMove(game, bee3Color);

      if (!bee3Move) {
        renderBoard();
        return;
      }

      if (!isLegalBotMoveObject(bee3Move)) {
        console.warn("Bee 3 returned malformed or illegal move.", bee3Move);
        renderBoard();
        return;
      }

      commitMoveFromSource({
        from: bee3Move.from,
        to: bee3Move.to,
        promotion: bee3Move.promotion || "q"
      }, MOVE_SOURCES.BOT, { skipPremove: true });
      lastBotMove = {
        piece: bee3Move.piece,
        from: bee3Move.from,
        to: bee3Move.to
      };
      renderBoard();
      return;
    }

    if (isBee1Mode() || isBee2Mode()) {
      const beeMove = getBotMove(game, game.turn());

      if (!beeMove) {
        renderBoard();
        return;
      }

      if (!beeMove.from || !beeMove.to) {
        console.warn("Bot returned malformed move.", beeMove);
        renderBoard();
        return;
      }

      commitMoveFromSource({
        from: beeMove.from,
        to: beeMove.to,
        promotion: beeMove.promotion || "q"
      }, MOVE_SOURCES.BOT, { skipPremove: true });
      lastBotMove = {
        piece: beeMove.piece,
        from: beeMove.from,
        to: beeMove.to
      };
      renderBoard();
      return;
    }

    const move = getBotMove(game, game.turn());

    if (!move) {
      renderBoard();
      return;
    }

    commitMoveFromSource({
      from: move.from,
      to: move.to,
      promotion: move.promotion || "q"
    }, MOVE_SOURCES.BOT, { skipPremove: true });
    renderBoard();
  }

  function resetInteractionState({ preserveDuckAudio = false } = {}) {
    stopExtraBot();
    if (!preserveDuckAudio) {
      duckAudio.reset();
      clearDuckReminder();
    }
    duckDraft = null;
    clearExtraCheckEffects();
    clearAtomicEffects();
    gameOverReviewDismissed = false;
    savedCurrentGameHistoryId = null;
    mainGameHistoryId = null;
    clearTemporaryStatus();
    clearSelection();
    clearAnnotations();
    clearPremove();
    clearOnlinePremove();
    hidePromotionPicker();
    lastMove = null;
    redoStack = [];
    resetUndoWarning();
    turtle2ActiveWarningKey = null;
    turtle2WarningKingSquare = null;
    turtle2PenaltyKingSquare = null;
    clearTurtle2WarningFlash();
    draggedPiece = null;
    dragFromSquare = null;
    pointerStart = null;
    isDragging = false;
    dragPointerId = null;
    removeDragGhost();

    if (botTimer) {
      clearTimeout(botTimer);
      botTimer = null;
    }
    clearTurtle1KingCaptureFlow();
    isBotThinking = false;
    botThinkToken++;
  }

  function choosingTwinKings() {
    return chessTypeSelect.value === "variants" && variantSelect.value === "twin-kings";
  }

  function choosingFourPlayer() {
    return fourPlayerQa && chessTypeSelect.value === "variants" && variantSelect.value === "four-player";
  }

  function choosingThreePlayer() {
    return threePlayerAvailable && chessTypeSelect.value === "variants" && variantSelect.value === "three-player";
  }

  function readThreePlayerMovePreference() {
    try {
      return JSON.parse(localStorage.getItem(MAIN_GAME_STORAGE_KEY))?.legalMovesEnabled !== false;
    } catch {
      return true;
    }
  }

  function rememberFourPlayer(active) {
    try { localStorage.setItem(FOUR_PLAYER_ACTIVE_KEY, active ? "1" : "0"); } catch {}
  }

  function fourPlayerRemembered() {
    try { return fourPlayerQa && localStorage.getItem(FOUR_PLAYER_ACTIVE_KEY) === "1"; } catch { return false; }
  }

  function closeFourPlayer() {
    if (!fourPlayerUi) return;
    fourPlayerUi.close();
    fourPlayerUi = null;
    rememberFourPlayer(false);
    board.inert = false;
    document.body.classList.remove("four-player-active");
  }

  async function startFourPlayer(resume) {
    if (fourPlayerUi) {
      fourPlayerUi.setup();
      return true;
    }
    if (variantBlockedByOnline() || twinOnlineUi?.hasSeat() || twinOnlineUi?.entering()) {
      reportVariant("online");
      return false;
    }
    const request = ++variantRequest;
    variantLoading = true;
    updateModeControls();
    try {
      const module = await import("./variants/four-player/live.mjs?v=4pc-r3-3");
      if (request !== variantRequest || variantBlockedByOnline()) return false;
      if (twinKingsActive) {
        if (!deactivateTwinKings(true)) return false;
      } else if (!resume && !isOnlineMode()) {
        if (!archiveMainGame()) return false;
        saveMainGameSession();
      }
      twinOnlineUi?.dismiss();
      clearTimeout(mainGameSaveTimer);
      mainGameSaveTimer = null;
      cancelPendingBee3Move();
      resetInteractionState();
      currentMode = "local";
      chessTypeSelect.value = "variants";
      variantSelect.value = "four-player";
      board.inert = true;
      document.body.classList.add("four-player-active");
      fourPlayerUi = module.openFourPlayer(document.getElementById("fourPlayerMount"), {
        onlineConfig: fourOnlineConfig,
        onlineInvite: fourInvite,
        preferences: () => ({ language, theme, boardTheme, showLegalMoves: legalMovesEnabled }),
        boardTheme: applyBoardTheme,
        appearance() {
          setTheme(theme === "dark" ? "light" : "dark");
          fourPlayerUi.render();
        },
        language() {
          setLanguage(language === "vi" ? "en" : "vi");
          fourPlayerUi.render();
        },
        sound: playMoveSound,
        async exit() {
          if (fourInvite) {
            fourInvite = null;
            const url = new URL(location.href);
            url.searchParams.delete("4pcRoom");
            window.history.replaceState(null,"",url);
          }
          closeFourPlayer();
          restoreStandardAfterExit();
          updateModeControls();
          chessTypeSelect.focus();
        }
      }, resume);
      rememberFourPlayer(true);
      rememberExtraGame(null);
      return true;
    } catch (error) {
      console.warn("4PC could not start", error);
      board.inert = false;
      document.body.classList.remove("four-player-active");
      reportVariant("fourLoad");
      return false;
    } finally {
      if (request === variantRequest) {
        variantLoading = false;
        updateModeControls();
      }
    }
  }

  function twinDraftSettings() {
    return { mode: twinModeSelect.value, playerColor: twinModeSelect.value === "bot" ? twinColorSelect.value : null };
  }

  function choosingExtraGame() {
    return chessTypeSelect.value === "variants" && extraRules.isVariant(variantSelect.value) ? variantSelect.value : null;
  }

  function setChess960Preview(setup, resume = true) {
    const wasPreviewing = Boolean(chess960Preview);
    chess960Preview = setup ? extraRules.chess960().create(setup) : null;
    document.body.classList.toggle("chess960-preview", Boolean(setup));
    if (!wasPreviewing && setup) {
      cancelPendingBee3Move();
      isBotThinking = false;
      cancelActiveDrag(false);
      clearSelection();
      clearPremove();
      if (twinKingsActive) twinKingsUi.previewOtherGame(true);
    }
    if (twinKingsActive) {
      board.hidden = !setup;
      if (wasPreviewing && !setup && resume) twinKingsUi.previewOtherGame(false);
    }
    if (!setup && resume) scheduleBotMove();
    renderBoard();
    updateAppHeaderTitle();
  }

  function chess960SetupEditable(room) {
    if (variantRestoring || chess960SetupSubmitting || pendingOnlineEntries > 0) return false;
    if (room) return Boolean(room.canEditSetup);
    return Boolean(chess960Preview || game.variantId === "chess960" && isOnlineMode());
  }

  function renderChess960Setup() {
    if (!chess960SetupField) return;
    const room = game.variantId === "chess960" && isOnlineMode() ? getOnlineRoomSnapshot() : null;
    const setup = room?.setup ?? chess960Preview?.setup ?? (game.variantId === "chess960" ? game.setup : null);
    const settingsSlot = document.getElementById("chess960SetupSlot");
    const slot = chess960Phone.matches ? chess960MobileSlot : settingsSlot;
    const visible = Boolean(setup && (room || choosingExtraGame() === "chess960"));
    if (chess960SetupField.parentElement !== slot) slot.append(chess960SetupField);
    settingsSlot.hidden = !visible || slot !== settingsSlot;
    chess960MobileSlot.hidden = !visible || slot !== chess960MobileSlot;
    chess960SetupField.hidden = !visible;
    const onlineSetup = document.getElementById("onlineChess960SetupButton");
    const backRoom = document.getElementById("chess960BackRoom");
    onlineSetup.hidden = backRoom.hidden = !visible || !room;
    onlineSetup.textContent = t("chess960SetupTitle");
    backRoom.textContent = t("onlineTableInfo");
    if (!visible) return;
    const editable = chess960SetupEditable(room);
    document.getElementById("chess960SetupLabel").textContent = t("chess960Mode");
    document.getElementById("chess960SetupTitle").textContent = t("chess960SetupTitle");
    document.getElementById("chess960Position").textContent = "#" + setup.id +
      (!editable && !room ? " · " + t("chess960Castle") : "");
    updateSelectOptionText(chess960SetupMode, { "fixed-king": t("chess960Fixed"), "full-960": t("chess960Full") });
    chess960SetupMode.value = setup.mode;
    chess960SetupMode.disabled = !editable;
    chess960Shuffle.textContent = t("chess960Shuffle");
    chess960Shuffle.disabled = !editable;
    chess960ApplyId.textContent = t("chess960UseId");
    chess960Id.setAttribute("aria-label", t("chess960IdLabel"));
    chess960ApplyId.disabled = chess960Id.disabled = !editable;
    chess960Shuffle.closest(".chess960-setup-actions").hidden = !editable;
    const message = document.getElementById("chess960IdMessage");
    message.hidden = !editable || !chess960IdMessage;
    message.textContent = chess960IdMessage ? t(chess960IdMessage) : "";
    chess960Id.setAttribute("aria-invalid", String(Boolean(chess960IdMessage && chess960IdMessage !== "chess960SetupFailed")));
  }

  async function updateChess960Position(mode, enteredId) {
    const room = game.variantId === "chess960" && isOnlineMode() ? getOnlineRoomSnapshot() : null;
    if (!chess960SetupEditable(room)) return;
    const old = room?.setup ?? chess960Preview?.setup ?? game.setup;
    const codec = extraRules.chess960();
    let next;
    chess960IdMessage = null;
    if (enteredId === undefined) {
      next = codec.shuffle(mode, old?.id);
    } else {
      const entry = /^#?([0-9]{1,3})$/.exec(enteredId.trim());
      const id = entry && Number(entry[1]);
      if (!entry || !codec.ids("full-960").includes(id)) chess960IdMessage = "chess960InvalidId";
      else if (!codec.ids(mode).includes(id)) chess960IdMessage = "chess960InvalidFixed";
      if (chess960IdMessage) {
        renderChess960Setup();
        return;
      }
      next = codec.setup(mode, id);
      if (old?.id === id && old.mode === mode) {
        renderChess960Setup();
        return;
      }
    }
    if (room) {
      chess960SetupSubmitting = true;
      renderChess960Setup();
      try {
        const result = await extraOnlineAdapter.updateSetup(next);
        if (!result.ok) chess960IdMessage = "chess960SetupFailed";
      } catch {
        chess960IdMessage = "chess960SetupFailed";
      } finally {
        chess960SetupSubmitting = false;
      }
    } else if (chess960Preview) {
      setChess960Preview(next);
    } else {
      game = extraRules.create(Chess, "chess960", next);
      renderBoard();
    }
    renderChess960Setup();
  }

  function restartChess960() {
    if (chess960Preview || !archiveMainGame()) return;
    selectExtraGame("chess960", currentMode, playerColor);
    setChess960Preview(game.setup);
    setApplySettingsPending(true);
    updateModeControls();
  }

  function selectExtraGame(variant, mode, color) {
    chessTypeSelect.value = "variants";
    variantSelect.value = variant;
    twinModeSelect.value = mode;
    twinColorSelect.value = color || "w";
    if (variant === "atomic" && soundEnabled) preloadAtomicSounds();
  }

  function restoreStandardAfterExit() {
    extraOnlineAdapter = null;
    rememberExtraGame(null);
    cancelPendingBee3Move();
    game = new Chess();
    exitReplayMode(true);
    hideGameOverOverlay();
    resetInteractionState();
    clearLearningState();
    currentMode = "local";
    chessTypeSelect.value = "standard";
    modeSelect.value = "local";
    playerColor = "w";
    playerColorSelect.value = "w";
    boardFlipped = false;
    standardSettingsPending = false;
    setApplySettingsPending(false);
    if (!restoreMainGameSession()) renderBoard();
    updateAppHeaderTitle();
    updateModeControls();
  }

  function finishExtraOnlineExit() {
    closeOnlineRoomModal();
    resetOnlineGameStartedModalAutoClose();
    const url = new URL(location.href);
    if (extraRules.isVariant(url.searchParams.get("variant"))) {
      url.searchParams.delete("variant");
      url.searchParams.delete("room");
      window.history.replaceState(null, "", url);
    }
    restoreStandardAfterExit();
  }

  async function activateExtraOnline(variant, setup) {
    if (!extraOnlineConfig?.enabled) return false;
    const module = extraOnlineModule ??= await import("./variants/extra-check/online/adapter.mjs?v=chess960");
    const adapter = module.createExtraAdapter(extraOnlineConfig, variant, extraRules, Chess, t);
    if (!adapter) return false;
    cancelPendingBee3Move();
    game = extraRules.create(Chess, variant, setup);
    currentMode = "online";
    modeSelect.value = "online";
    boardFlipped = false;
    extraOnlineAdapter = adapter;
    resetOnlineGameStartedModalAutoClose();
    resetInteractionState();
    clearLearningState();
    exitReplayMode(true);
    hideGameOverOverlay();
    selectExtraGame(variant, currentMode);
    rememberExtraGame(null);
    setApplySettingsPending(false);
    listenToOnlineAdapter(adapter);
    updateAppHeaderTitle();
    updateModeControls();
    renderBoard();
    return true;
  }

  async function restoreExtraOnline() {
    if (!extraOnlineConfig?.enabled || fourInvite || fourPlayerRemembered() || twinOnlineUi?.remembered() ||
        getInviteRoomCodeFromUrl() || getSavedOnlineRestoreRoomCode() || new URL(location.href).searchParams.has("tk")) return false;
    const module = extraOnlineModule ??= await import("./variants/extra-check/online/adapter.mjs?v=chess960");
    const params = new URL(location.href).searchParams;
    const inviteVariant = params.get("variant");
    const code = params.get("room");
    const invited = extraRules.isVariant(inviteVariant) && /^[0-9]{6}$/.test(code ?? "");
    const variant = invited ? inviteVariant : module.rememberedVariant(localStorage, extraRules);
    if (!variant || !await activateExtraOnline(variant)) return false;
    try {
      if (invited) await extraOnlineAdapter.joinRoom(code, { playerName: getOnlineLocalPlayerName() });
      else await extraOnlineAdapter.restoreRoom();
      if (getOnlineRoomSnapshot()?.status !== "finished" && !getOnlineRoomSnapshot()?.gameStarted) openOnlineRoomModal();
    } catch (error) {
      showOnlineJoinPanel();
      if (invited) setOnlineJoinCode(code);
      setOnlineEntryMessage(getOnlineJoinErrorKey(error), "error");
    }
    return true;
  }

  async function applyExtraGame(variant) {
    if (variantBlockedByOnline()) { reportVariant("online"); return; }
    const draft = twinDraftSettings();
    const setup = variant === "chess960" ? chess960Preview?.setup ?? game.setup : undefined;
    const hadTwin = twinKingsActive;
    if (!deactivateTwinKings() || !hadTwin && !archiveMainGame()) return;
    if (!hadTwin && !isOnlineMode()) saveMainGameSession();
    clearTimeout(mainGameSaveTimer);
    mainGameSaveTimer = null;
    if (chess960Preview) setChess960Preview(null, false);
    if (draft.mode === "online") {
      variantLoading = true;
      updateModeControls();
      try {
        if (!await activateExtraOnline(variant, setup)) reportVariant("load");
      } catch {
        reportVariant("load");
      } finally {
        variantLoading = false;
        updateModeControls();
      }
      return;
    }
    extraOnlineAdapter = null;
    cancelPendingBee3Move();
    game = extraRules.create(Chess, variant, setup);
    currentMode = draft.mode === "bot" ? "bot" : "local";
    playerColor = draft.playerColor === "random" ? (Math.random() < .5 ? "w" : "b") : draft.playerColor || "w";
    boardFlipped = currentMode === "bot" && playerColor === "b";
    exitReplayMode(true);
    hideGameOverOverlay();
    resetInteractionState();
    clearLearningState();
    selectExtraGame(variant, currentMode, draft.playerColor);
    rememberExtraGame(variant);
    setApplySettingsPending(false);
    updateAppHeaderTitle();
    updateModeControls();
    renderBoard();
    scheduleBotMove();
    saveMainGameSession();
  }

  function renderVariantSettings() {
    const vi = language === "vi";
    const draft = choosingTwinKings();
    const extraDraft = choosingExtraGame();
    const fourDraft = choosingFourPlayer();
    const threeDraft = choosingThreePlayer();
    const threeMode = threeDraft && threePlayerReleased;
    const text = {
      load: vi ? "Chưa tải được Song Vương. Hãy thử lại." : "Twin Kings could not load. Try again.",
      restore: vi ? "Chưa khôi phục được ván Song Vương. Bản lưu vẫn còn." : "The Twin Kings game could not be restored. Your save is still available.",
      storage: vi ? "Chưa lưu được thay đổi của Song Vương." : "Twin Kings changes could not be saved.",
      fourLoad: vi ? "Chưa mở được Cờ vua 4 người." : "Four-Player Chess could not be opened.",
      online: vi ? "Hãy kết thúc hoặc rời phòng Online trước khi đổi loại cờ." : "Finish or leave the Online room before switching chess types."
    };
    document.getElementById("chessTypeLabel").textContent = vi ? "Loại cờ" : "Chess Type";
    document.getElementById("variantLabel").textContent = vi ? "Biến thể" : "Variant";
    document.getElementById("twinKingsModeLabel").textContent = t("mode");
    document.getElementById("twinKingsColorLabel").textContent = t("player");
    updateSelectOptionText(chessTypeSelect, {
      standard: vi ? "Cờ tiêu chuẩn" : "Standard Chess",
      variants: vi ? "Cờ biến thể" : "Chess Variants"
    });
    updateSelectOptionText(variantSelect, { "twin-kings": vi ? "Song Vương" : "Twin Kings",
      "four-player": vi ? "Cờ vua 4 người" : "Four-Player Chess",
      "three-player": vi ? "Cờ Vua 3 Người" : "Three-Player Chess",
      ...Object.fromEntries(Object.entries(extraRules.names).map(([id, names]) => [id, names[language]])) });
    if (threeMode && threePlayerConfig?.endpoint) ensureOption(twinModeSelect, "online");
    updateSelectOptionText(twinModeSelect, {
      local: threeMode ? (vi ? "3 người cùng máy" : "Three players locally") : vi ? "2 người cùng máy" : "Local Multiplayer",
      bot: extraDraft === "chess960" ? "Bot" : extraDraft ? t("extraBot") : vi ? "Người chơi vs Bot" : "Player vs Bot",
      online: threeMode ? (vi ? "3 người Online" : "Three players online") : vi ? "2 người chơi Online" : "Online Multiplayer"
    });
    updateSelectOptionText(twinColorSelect, { w: t("white"), b: t("black"), random: t("randomPlayer") });
    const onlineOption = twinModeSelect.querySelector('option[value="online"]');
    if (onlineOption) onlineOption.hidden = threeMode ? !threePlayerConfig?.endpoint : Boolean(extraDraft && !extraOnlineConfig?.enabled);
    if (extraDraft && !extraOnlineConfig?.enabled && twinModeSelect.value === "online") twinModeSelect.value = "local";
    document.getElementById("variantField").hidden = !draft && !fourDraft && !threeDraft && !extraDraft;
    chessTypeSelect.disabled = variantRestoring;
    variantSelect.disabled = variantRestoring;
    twinModeSelect.disabled = variantRestoring;
    twinColorSelect.disabled = variantRestoring;
    document.getElementById("standardModeField").hidden = Boolean(draft || fourDraft || threeDraft || extraDraft);
    document.getElementById("twinKingsModeField").hidden = !draft && !extraDraft && !threeMode;
    document.getElementById("twinKingsColorField").hidden = (!draft && !extraDraft) || twinModeSelect.value !== "bot";
    resetButton.textContent = twinKingsActive && !vi ? "Play again" : t("reset");
    const message = variantMessage || ((draft || fourDraft || threeDraft) && isInOnlineRoom() ? "online" : null);
    variantNotice.textContent = text[message] || "";
    variantNotice.hidden = !message;
    renderChess960Setup();
    twinOnlineUi?.render();
  }

  function reportVariant(message) {
    variantMessage = message;
    renderVariantSettings();
  }

  function changeChessType() {
    if (variantRestoring) return;
    variantRequest++;
    variantLoading = false;
    variantMessage = null;
    if (choosingExtraGame() !== "chess960") {
      if (chess960Preview) setChess960Preview(null);
    } else if (!chess960Preview && game.variantId !== "chess960" && !variantBlockedByOnline() &&
        !twinOnlineUi?.hasSeat() && !fourPlayerUi && extraRules.chess960()) {
      setChess960Preview(extraRules.chess960().shuffle("fixed-king"));
    }
    const draft = twinDraftSettings();
    setApplySettingsPending(Boolean(choosingExtraGame() || game.variantId || choosingFourPlayer() || choosingThreePlayer()) || (choosingTwinKings()
      ? !twinKingsActive || draft.mode !== appliedTwinDraft?.mode || draft.playerColor !== appliedTwinDraft?.playerColor
      : twinKingsActive || standardSettingsPending));
    updateModeControls();
  }

  function activateTwinKings(module, session, fresh, draft) {
    const replacingStandard = !twinKingsActive;
    twinKingsUi ??= module.createOfflineController({
      preferences: function () { return { language, soundEnabled, showLegalMoves: legalMovesEnabled }; },
      translate: t,
      renderMaterial(boardState) {
        const pieces = boardState.map(row => row.map(symbol => {
          const type = symbol?.toLowerCase();
          return type && "pnbr".includes(type) ? { type, color: symbol === type ? "b" : "w" } : null;
        }));
        renderMaterialAdvantage(document.getElementById("twinKingsMaterialValue"), calculateMaterialAdvantage(pieces), true);
      },
      renderPiece: setPieceContent,
      createAnnotations: window.IChessBoardAnnotations.create,
      playSound: playMoveSound,
      report: reportVariant
    });
    if (!twinKingsActive) {
      if (fresh && !isOnlineMode()) saveMainGameSession();
      rememberExtraGame(null);
      if (game.variantId) game = new Chess();
      clearTimeout(mainGameSaveTimer);
      mainGameSaveTimer = null;
      cancelPendingBee3Move();
      exitReplayMode(true);
      hideGameOverOverlay();
      closeGameHistoryModal();
      resetInteractionState();
      clearLearningState();
      currentMode = "local";
      ensureOnlineClockRenderTimer();
      twinKingsActive = true;
      board.inert = true;
      board.hidden = true;
      document.body.classList.add("twin-kings-active");
    }
    if (!fresh && session.settings) {
      soundEnabled = session.settings.soundEnabled;
      legalMovesEnabled = session.settings.showLegalMoves;
    }
    if (!twinKingsUi.activate(session, fresh)) {
      if (replacingStandard) {
        twinKingsActive = false;
        board.inert = false;
        board.hidden = false;
        document.body.classList.remove("twin-kings-active", "twin-kings-online-active");
        restoreLegacyPage();
        updateModeControls();
      }
      return;
    }
    if (!fresh) {
      twinModeSelect.value = session.mode;
      twinColorSelect.value = session.playerColor || "w";
    }
    appliedTwinDraft = draft || twinKingsUi.matchSettings();
    updateAppHeaderTitle();
    updateIconControls();
    standardSettingsPending = false;
    setApplySettingsPending(false);
    updateModeControls();
  }

  reviewToolLink?.addEventListener("click", function (event) {
    if (!twinKingsActive) return;
    event.preventDefault();
    twinKingsUi.openReview();
  });

  function variantBlockedByOnline() {
    return isInOnlineRoom() || onlineJoinSubmitting || pendingOnlineEntries > 0 || standardRouting;
  }

  function deactivateTwinKings(keepSession = false) {
    if (!twinKingsActive) return true;
    if (!twinKingsUi.deactivate(keepSession)) return false;
    twinKingsActive = false;
    appliedTwinDraft = null;
    board.inert = false;
    board.hidden = false;
    document.body.classList.remove("twin-kings-active", "twin-kings-online-active");
    return true;
  }

  async function loadTwinOnline() {
    const [onlineModule, controllerModule] = await Promise.all([
      import("./variants/twin-kings/online/ui.mjs?v=r2-final"),
      import("./variants/twin-kings/offline-controller.mjs?v=4pc-r3")
    ]);
    const config = onlineModule.getConfig(window.IChessTwinOnlineConfig);
    if (!config) { reportVariant("load"); return; }
    parseOnlineLocator = onlineModule.parseLocator;
    onlineJoinCodeInput.maxLength = 2048;
    onlineJoinCodeInput.inputMode = "text";
    ensureOption(twinModeSelect, "online");
    twinOnlineUi = onlineModule.createOnlineUI({
      config,
      language: () => language,
      isFlipped: () => twinKingsActive ? twinKingsUi.isFlipped() : undefined,
      formatClock: formatOnlineClockTime,
      canEnter: () => !variantBlockedByOnline() && !variantLoading && (twinKingsActive || archiveMainGame()),
      onConnect(online, { snapshot, boardGame }) {
        clearTimeout(mainGameSaveTimer);
        if (!twinKingsActive && !isOnlineMode()) saveMainGameSession();
        hideOnlineJoinPanel();
        closeOnlineRoomModal();
        chessTypeSelect.value = "variants";
        variantSelect.value = "twin-kings";
        twinModeSelect.value = "online";
        document.body.classList.add("twin-kings-online-active");
        activateTwinKings(controllerModule, {
          online, mode: "online", playerColor: null, game: boardGame, flipped: snapshot.seat === "b",
          gameId: snapshot.roomId + ":" + snapshot.gameNumber
        }, false);
        const url = new URL(location.href);
        if (url.searchParams.has("tk") || url.searchParams.has("room")) {
          url.searchParams.delete("tk");
          url.searchParams.delete("room");
          history.replaceState(null, "", url);
        }
      },
      onState: view => twinKingsUi?.updateOnline(view),
      onEntryVisibility(open) {
        if (open) onlineEntryPanel.classList.add("hidden");
        else if (!twinKingsActive) updateOnlineEntryPanel();
      },
      onLeave() {
        deactivateTwinKings();
        chessTypeSelect.value = "standard";
        twinModeSelect.value = "local";
        setApplySettingsPending(false);
        restoreLegacyPage();
        updateModeControls();
      },
      onStandard(code) {
        if (!isSupabaseInviteAutoJoinAvailable()) return false;
        if (!deactivateTwinKings()) return false;
        chessTypeSelect.value = "standard";
        setOnlineJoinCode(code);
        joinOnlineRoomFromEntry();
        return true;
      }
    });
    renderVariantSettings();
  }

  async function routeOnlineRoomFromEntry() {
    if (variantBlockedByOnline() || twinOnlineUi?.hasSeat() || twinOnlineUi?.entering()) return;
    const value = onlineJoinCodeInput?.value ?? "";
    const variantInvite = readExtraInvite(value);
    if (variantInvite) {
      if (!extraOnlineAdapter || variantInvite.variant !== game.variantId) {
        setOnlineEntryMessage("extraJoinType", "error");
        return;
      }
      setOnlineJoinCode(variantInvite.code);
      joinOnlineRoomFromEntry();
      return;
    }
    if (extraOnlineAdapter) {
      if (!/^[0-9]{6}$/.test(value.trim())) {
        setOnlineEntryMessage("onlineJoinCodeInvalid", "error");
        return;
      }
      joinOnlineRoomFromEntry();
      return;
    }
    if (!twinOnlineUi) { joinOnlineRoomFromEntry(); return; }
    const locator = parseOnlineLocator(value);
    if (!locator) { setOnlineEntryMessage("onlineJoinCodeInvalid", "error"); return; }
    const request = variantRequest;
    standardRouting = true;
    let route;
    try {
      route = locator.explicit ? { ok: true, variant: locator.variant } : await twinOnlineUi.resolve(locator.code);
    } finally {
      standardRouting = false;
    }
    if (request !== variantRequest || variantBlockedByOnline() || twinOnlineUi.hasSeat()) return;
    if (!route.ok) {
      setOnlineEntryMessage(route.reason === "ambiguous" ? "onlineJoinAmbiguous" :
        route.reason === "not-found" ? "onlineJoinNotFound" : "onlineJoinFailed", "error");
      return;
    }
    if (route.variant === "standard") {
      setOnlineJoinCode(locator.code);
      joinOnlineRoomFromEntry();
    } else if (route.variant === "twin-kings" && window.confirm(t("onlineJoinTwinConfirm"))) {
      twinOnlineUi.open(true);
      await twinOnlineUi.join(value);
    }
  }

  async function applySelectedGame() {
    variantMessage = null;
    if (standardRouting) return;
    if (twinOnlineUi?.hasSeat() || twinOnlineUi?.entering()) {
      twinOnlineUi.remindLeave();
      return;
    }
    if (choosingFourPlayer()) {
      if (!variantLoading) await startFourPlayer(false);
      return;
    }
    if (choosingThreePlayer()) {
      if (variantBlockedByOnline()) {
        reportVariant("online");
        return;
      }
      if (!twinKingsActive && !fourPlayerUi) saveMainGameSession();
      const url = new URL(location.href);
      url.searchParams.set("3pc", "1");
      const mode = threePlayerReleased ? twinModeSelect.value : "local";
      if (mode === "online" && threePlayerConfig?.endpoint) {
        url.searchParams.set("online", "1");
      } else {
        url.searchParams.set("play", "1");
        if (threePlayerReleased && mode === "local") url.searchParams.set("seats", "human");
      }
      location.assign(url);
      return;
    }
    const extra = choosingExtraGame();
    if (extra) {
      twinOnlineUi?.dismiss();
      if (!variantLoading) await applyExtraGame(extra);
      return;
    }
    if (!choosingTwinKings()) {
      if (game.variantId) {
        if (variantBlockedByOnline() || !archiveMainGame()) return;
        saveMainGameSession();
        restoreStandardAfterExit();
        return;
      }
      twinOnlineUi?.dismiss();
      const hadTwinKings = twinKingsActive;
      if (!deactivateTwinKings()) return;
      if (hadTwinKings) {
        const draft = [modeSelect.value, playerColorSelect.value, botDifficultySelect.value];
        restoreLegacyPage();
        [modeSelect.value, playerColorSelect.value, botDifficultySelect.value] = draft;
      }
      applyGameSettings();
      return;
    }
    if (variantBlockedByOnline()) {
      reportVariant("online");
      return;
    }
    if (variantLoading) return;
    if (twinModeSelect.value === "online" && twinOnlineUi) {
      twinOnlineUi.open();
      return;
    }
    twinOnlineUi?.dismiss();

    const draft = twinDraftSettings();
    const request = ++variantRequest;
    variantLoading = true;
    updateModeControls();
    try {
      const module = await import("./variants/twin-kings/offline-controller.mjs?v=4pc-r3");
      if (request !== variantRequest) return;
      if (variantBlockedByOnline()) {
        reportVariant("online");
        return;
      }
      if (!twinKingsActive && !archiveMainGame()) return;
      activateTwinKings(module, module.newSession(undefined, draft), true, draft);
    } catch {
      if (request === variantRequest) reportVariant("load");
    } finally {
      if (request === variantRequest) {
        variantLoading = false;
        updateModeControls();
      }
    }
  }

  function applyGameSettings() {
    if (isInOnlineRoom()) {
      if (modeSelect) {
        modeSelect.value = "online";
      }
      showTemporaryStatus("onlineRoomCreateGuard", null, 1800);
      setApplySettingsPending(false);
      updateModeControls();
      return;
    }

    if (!archiveMainGame()) return;
    cancelPendingBee3Move();
    currentMode = normalizeSelectableMode(modeSelect.value);
    if (currentMode === "online") {
      getOnlineRoomAdapter().leaveRoom();
      resetOnlineGameStartedModalAutoClose();
      closeOnlineRoomModal();
      hideOnlineJoinPanel();
    } else {
      getOnlineRoomAdapter().leaveRoom();
      resetOnlineGameStartedModalAutoClose();
      closeOnlineRoomModal();
    }
    playerColor = playerColorSelect.value === "random" ? (Math.random() < 0.5 ? "w" : "b") : playerColorSelect.value;
    botDifficulty = isTurtle1NewbornMode() ? "greedy" : isTurtle1StandardMode() || isTurtle2Mode() || isTurtle3Mode() || isBee1Mode() || isBee2Mode() || isBee3Mode() ? "turtle-standard" : botDifficultySelect.value;
    if (isTurtle3Mode() || isBee1Mode() || isBee2Mode() || isBee3Mode()) {
      turtle3LegalMovesEnabled = false;
    }

    game.reset();
    exitReplayMode(true);
    hideGameOverOverlay();
    resetInteractionState();
    clearLearningState();

    if ((currentMode === "bot" || isTurtle1Mode() || isTurtle2Mode() || isTurtle3Mode() || isBee1Mode() || isBee2Mode() || isBee3Mode()) && playerColor === "b") {
      boardFlipped = true;
      updateFlipButtonText();
    } else {
      boardFlipped = false;
      updateFlipButtonText();
    }

    updateLegalMovesButtonText();
    renderBoard();
    standardSettingsPending = false;
    setApplySettingsPending(false);
    updateControlLayout();
    updateOnlineEntryPanel();
    if (isOnlineMode()) {
      updateStatus();
    } else {
      scheduleBotMove();
    }
    scheduleSaveMainGameSession();
  }

  function getLegalMoves(square) {
    return game.moves({
      square: square,
      verbose: true
    });
  }

  function selectSquare(square) {
    selectedSquare = square;
    premoveSource = null;
    if (isTurtle1Mode()) {
      const pendingKingCapture = getTurtle1PendingKingCaptureInfo();
      legalMoves = pendingKingCapture.pending ?
        pendingKingCapture.candidates.filter(function (move) { return move.from === square; }) :
        getTurtlePseudoMovesFrom(square);
    } else {
      legalMoves = getLegalMoves(square);
    }
    if (DEBUG_CLICK_TO_MOVE) {
      console.log("[ClickMove] selectSquare", square, legalMoves);
    }
  }

  function selectPremoveSource(square) {
    selectedSquare = null;
    legalMoves = [];
    premoveSource = square;
  }

  function clearSelection() {
    selectedSquare = null;
    legalMoves = [];
    premoveSource = null;
  }

  function isLegalTarget(square) {
    return legalMoves.some(function (move) {
      return move.to === square;
    });
  }

  function findCheckedKingSquare(chessGame) {
    const boardGame = chessGame || game;

    if (isTurtle1Mode() || isTurtle2Mode() || !isCheckmatePosition(boardGame) && !(typeof boardGame.in_check === "function" && boardGame.in_check()) && !(typeof boardGame.isCheck === "function" && boardGame.isCheck())) {
      return null;
    }

    const checkedColor = boardGame.turn();
    const rows = boardGame.board();

    for (let row = 0; row < rows.length; row++) {
      for (let col = 0; col < rows[row].length; col++) {
        const piece = rows[row][col];

        if (piece && piece.type === "k" && piece.color === checkedColor) {
          return boardArraySquare(row, col);
        }
      }
    }

    return null;
  }

  function highlightCheckedKing(square, squareNameValue, checkedKingSquare) {
    if (squareNameValue === checkedKingSquare) {
      square.classList.add("checked-king");
    }
  }

  function isPremoveSquare(square) {
    return premove && (square === premove.from || square === premove.to);
  }

  function clearPremove() {
    premove = null;
    premoveSource = null;
  }

  function onlineSideToPieceColor(side) {
    return side === "white" ? "w" : side === "black" ? "b" : null;
  }

  function getOnlinePremoveRoomKey(room) {
    if (!room || !room.roomCode) {
      return null;
    }
    return [room.roomCode, room.gameNumber || 1].join(":");
  }

  function clearOnlinePremove() {
    onlinePremove = null;
    onlinePremoveSource = null;
    onlinePremoveSubmitting = false;
  }

  function isOnlinePremoveSquare(square) {
    return Boolean(onlinePremove && (square === onlinePremove.from || square === onlinePremove.to));
  }

  function canQueueOnlinePremove(room) {
    const snapshot = room || getOnlineRoomSnapshot();

    return Boolean(isOnlineMode() && !isDuckGame() &&
      snapshot &&
      snapshot.backend === "supabase" &&
      snapshot.positionVerified &&
      snapshot.status === "active" &&
      snapshot.gameStarted &&
      snapshot.localSide &&
      onlinePremoveEnabled &&
      !snapshot.flaggedSide &&
      !onlineMoveSubmitLocked &&
      !onlinePremoveSubmitting &&
      !pendingPromotion &&
      snapshot.sideToMove &&
      snapshot.sideToMove !== snapshot.localSide &&
      !getGameOverInfo(game).isGameOver);
  }

  function canQueueOnlinePremoveFrom(square) {
    const room = getOnlineRoomSnapshot();
    const piece = square ? game.get(square) : null;
    const localColor = onlineSideToPieceColor(room && room.localSide);

    return Boolean(canQueueOnlinePremove(room) && piece && localColor && piece.color === localColor);
  }

  function getSquareCoords(square) {
    if (typeof square !== "string" || !/^[a-h][1-8]$/.test(square)) {
      return null;
    }
    return {
      file: square.charCodeAt(0) - 97,
      rank: Number(square[1])
    };
  }

  function isPremoveIntentShape(piece, from, to) {
    const fromCoords = getSquareCoords(from);
    const toCoords = getSquareCoords(to);

    if (!piece || !fromCoords || !toCoords || from === to) {
      return false;
    }

    const fileDelta = toCoords.file - fromCoords.file;
    const rankDelta = toCoords.rank - fromCoords.rank;
    const absFile = Math.abs(fileDelta);
    const absRank = Math.abs(rankDelta);

    if (piece.type === "p") {
      const direction = piece.color === "w" ? 1 : -1;
      const startRank = piece.color === "w" ? 2 : 7;
      return fileDelta === 0 && rankDelta === direction ||
        fileDelta === 0 && fromCoords.rank === startRank && rankDelta === direction * 2 ||
        absFile === 1 && rankDelta === direction;
    }
    if (piece.type === "n") {
      return absFile === 1 && absRank === 2 || absFile === 2 && absRank === 1;
    }
    if (piece.type === "b") {
      return absFile === absRank;
    }
    if (piece.type === "r") {
      return fileDelta === 0 || rankDelta === 0;
    }
    if (piece.type === "q") {
      return fileDelta === 0 || rankDelta === 0 || absFile === absRank;
    }
    if (piece.type === "k") {
      return absFile <= 1 && absRank <= 1 || isChess960RookTarget(from, to);
    }

    return false;
  }

  function isChess960RookTarget(from, to) {
    if (game.variantId !== "chess960" || !from || !to || from[1] !== to[1]) return false;
    const king = game.get(from);
    const rook = game.get(to);
    return king?.type === "k" && rook?.type === "r" && king.color === rook.color;
  }

  function setOnlinePremove(from, to) {
    const room = getOnlineRoomSnapshot();
    const piece = from ? game.get(from) : null;
    const localColor = onlineSideToPieceColor(room && room.localSide);

    if (!canQueueOnlinePremove(room) || !from || !to || from === to || !piece || piece.color !== localColor) {
      clearOnlinePremove();
      return false;
    }

    if (!isPremoveIntentShape(piece, from, to)) {
      clearOnlinePremove();
      showTemporaryStatus("invalidPremove");
      return false;
    }

    const promotion = isPromotionMove(from, to) ? "q" : undefined;
    onlinePremove = {
      from: from,
      to: to,
      color: piece.color,
      promotion: promotion,
      roomKey: getOnlinePremoveRoomKey(room)
    };
    onlinePremoveSource = null;
    clearTemporaryStatus();
    showTemporaryStatus("onlinePremoveSet", null, 700);
    return true;
  }

  function tryExecuteOnlinePremove() {
    const room = getOnlineRoomSnapshot();
    const localColor = onlineSideToPieceColor(room && room.localSide);
    const storedPremove = onlinePremove;

    if (!storedPremove || onlinePremoveSubmitting || onlineMoveSubmitLocked) {
      return false;
    }
    if (getOnlineClockTimeoutSide(room)) {
      clearOnlinePremove();
      maybeSubmitOnlineTimeout();
      return false;
    }
    if (!room || room.backend !== "supabase" || room.status !== "active" || !room.gameStarted ||
        room.flaggedSide || getOnlinePremoveRoomKey(room) !== storedPremove.roomKey ||
        !localColor || game.turn() !== localColor || storedPremove.color !== localColor ||
        room.sideToMove !== room.localSide || getGameOverInfo(game).isGameOver) {
      if (room && (room.status === "finished" || room.flaggedSide || getOnlinePremoveRoomKey(room) !== storedPremove.roomKey)) {
        clearOnlinePremove();
      }
      return false;
    }

    onlinePremoveSubmitting = true;
    clearOnlinePremove();
    if (!makeMove(storedPremove, { skipPremove: true })) {
      clearOnlinePremove();
      renderBoard();
      return false;
    }

    renderBoard();
    return true;
  }

  function isPromotionMove(from, to) {
    const piece = game.get(from);
    const targetRank = to[1];

    return Boolean(piece && piece.type === "p" && ((piece.color === "w" && targetRank === "8") || (piece.color === "b" && targetRank === "1")));
  }

  function clampNumber(value, min, max) {
    return Math.min(Math.max(value, min), max);
  }

  function positionPromotionPicker(targetSquare) {
    if (!promotionModal || !promotionPicker || !board || !targetSquare) {
      return;
    }

    const boardRect = board.getBoundingClientRect();
    const containerRect = promotionModal.getBoundingClientRect();
    const position = squareToDisplay(targetSquare);
    const squareSize = boardRect.width / 8;
    const squareLeft = boardRect.left - containerRect.left + position.col * squareSize;
    const squareTop = boardRect.top - containerRect.top + position.row * squareSize;
    const boardLeft = boardRect.left - containerRect.left;
    const boardTop = boardRect.top - containerRect.top;
    const boardRight = boardLeft + boardRect.width;
    const boardBottom = boardTop + boardRect.height;
    const gap = Math.max(4, Math.min(8, squareSize * 0.12));
    const pickerWidth = promotionPicker.offsetWidth || 260;
    const pickerHeight = promotionPicker.offsetHeight || 72;
    const squareCenterX = squareLeft + squareSize / 2;
    const squareCenterY = squareTop + squareSize / 2;
    const preferBelow = squareCenterY < boardTop + boardRect.height / 2;
    const minLeft = boardLeft + 4;
    const maxLeft = boardRight - pickerWidth - 4;
    const minTop = boardTop + 4;
    const maxTop = boardBottom - pickerHeight - 4;
    const preferredTop = preferBelow ? squareTop + squareSize + gap : squareTop - pickerHeight - gap;
    const left = clampNumber(squareCenterX - pickerWidth / 2, minLeft, Math.max(minLeft, maxLeft));
    const top = clampNumber(preferredTop, minTop, Math.max(minTop, maxTop));

    promotionPicker.style.left = left + "px";
    promotionPicker.style.top = top + "px";
  }

  function showPromotionPicker(from, to, options) {
    pendingPromotion = {
      from: from,
      to: to
    };

    promotionPicker.innerHTML = "";

    options.forEach(function (option) {
      const piece = game.get(from);
      const button = document.createElement("button");
      const promotionPiece = piece ? { color: piece.color, type: option.piece } : null;

      button.type = "button";
      button.title = t(option.labelKey);
      setPieceContent(button, promotionPiece);
      button.addEventListener("click", function () {
        const moveData = {
          from: pendingPromotion.from,
          to: pendingPromotion.to,
          promotion: option.piece
        };

        pendingPromotion = null;
        promotionModal.classList.add("hidden");
        makeMove(moveData);
        renderBoard();
      });

      promotionPicker.appendChild(button);
    });

    promotionModal.classList.remove("hidden");
    requestAnimationFrame(function () {
      positionPromotionPicker(to);
    });
  }

  function hidePromotionPicker() {
    pendingPromotion = null;
    promotionModal.classList.add("hidden");
    promotionPicker.innerHTML = "";
    promotionPicker.removeAttribute("style");
  }

  function repositionPromotionPicker() {
    if (pendingPromotion && promotionModal && !promotionModal.classList.contains("hidden")) {
      positionPromotionPicker(pendingPromotion.to);
    }
  }

  function isLegalPremove(from, to, promotion) {
    const piece = game.get(from);

    if (!piece || piece.color === game.turn()) {
      return false;
    }

    try {
      // Validate from current FEN, but switch active color to the premove side.
      const parts = game.fen().split(" ");
      parts[1] = piece.color;
      parts[3] = "-";

      const tempFen = parts.join(" ");
      const tempGame = game.variantId === "atomic" ? extraRules.create(Chess, game.variantId, tempFen) :
        game.variantId === "chess960" ? extraRules.create(Chess, game.variantId, game.setup) : new Chess(tempFen);
      if (game.variantId === "chess960" && !tempGame.load(tempFen)) return false;
      const move = tempGame.move({
        from: from,
        to: to,
        promotion: promotion || "q"
      });

      return move !== null;
    } catch (error) {
      console.error("isLegalPremove error:", error);
      return false;
    }
  }

  function setPremove(from, to) {
    if (!from || !to || from === to) {
      clearPremove();
      return;
    }

    const piece = game.get(from);

    if (!piece || piece.color === game.turn()) {
      clearPremove();
      return;
    }

    // Promotion premove defaults to Queen for now; it is kept explicit for a future picker.
    const promotion = isPromotionMove(from, to) ? "q" : undefined;

    if (!isLegalPremove(from, to, promotion)) {
      clearPremove();
      showTemporaryStatus("invalidPremove");
      return;
    }

    clearTemporaryStatus();

    premove = {
      from: from,
      to: to,
      color: piece.color,
      promotion: promotion
    };
    premoveSource = null;
  }

  function updateLastMoveFromHistory() {
    const history = game.history({ verbose: true });
    const move = history[history.length - 1];
    lastMove = move ? { from: move.from, to: move.to } : null;
  }

  function clearTurtle2WarningFlash() {
    board.classList.remove("turtle2-king-warning-flash");

    if (turtle2WarningFlashTimer) {
      clearTimeout(turtle2WarningFlashTimer);
      turtle2WarningFlashTimer = null;
    }
  }

  function flashTurtle2Warning() {
    clearTurtle2WarningFlash();
    void board.offsetWidth;
    board.classList.add("turtle2-king-warning-flash");
    turtle2WarningFlashTimer = setTimeout(function () {
      board.classList.remove("turtle2-king-warning-flash");
      turtle2WarningFlashTimer = null;
      if (!turtle2PenaltyGameOver && turtle2WarningKingSquare) {
        turtle2WarningKingSquare = null;
        renderBoard();
      }
    }, 650);
  }

  function clearTurtle2WarningVisual() {
    turtle2ActiveWarningKey = null;
    turtle2WarningKingSquare = null;
    turtle2PenaltyKingSquare = null;
    clearTurtle2WarningFlash();
  }

  function isSquareAttackedTurtle2Basic(square, byColor) {
    const target = coordsFromSquare(square);
    const pawnDirection = byColor === "w" ? 1 : -1;
    const pawnRank = target.rank - pawnDirection;

    for (let pawnIndex = 0; pawnIndex < 2; pawnIndex++) {
      const file = target.file + (pawnIndex === 0 ? -1 : 1);

      if (isInsideBoard(file, pawnRank)) {
        const piece = game.get(squareFromCoords(file, pawnRank));

        if (piece && piece.color === byColor && piece.type === "p") {
          return true;
        }
      }
    }

    const knightOffsets = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
    for (let i = 0; i < knightOffsets.length; i++) {
      const file = target.file + knightOffsets[i][0];
      const rank = target.rank + knightOffsets[i][1];

      if (isInsideBoard(file, rank)) {
        const piece = game.get(squareFromCoords(file, rank));

        if (piece && piece.color === byColor && piece.type === "n") {
          return true;
        }
      }
    }

    const kingOffsets = [[1, 1], [1, 0], [1, -1], [0, 1], [0, -1], [-1, 1], [-1, 0], [-1, -1]];
    for (let i = 0; i < kingOffsets.length; i++) {
      const file = target.file + kingOffsets[i][0];
      const rank = target.rank + kingOffsets[i][1];

      if (isInsideBoard(file, rank)) {
        const piece = game.get(squareFromCoords(file, rank));

        if (piece && piece.color === byColor && piece.type === "k") {
          return true;
        }
      }
    }

    const sliderGroups = [
      { offsets: [[1, 0], [-1, 0], [0, 1], [0, -1]], pieces: ["r", "q"] },
      { offsets: [[1, 1], [1, -1], [-1, 1], [-1, -1]], pieces: ["b", "q"] }
    ];

    for (let groupIndex = 0; groupIndex < sliderGroups.length; groupIndex++) {
      const group = sliderGroups[groupIndex];

      for (let offsetIndex = 0; offsetIndex < group.offsets.length; offsetIndex++) {
        const offset = group.offsets[offsetIndex];
        let file = target.file + offset[0];
        let rank = target.rank + offset[1];

        while (isInsideBoard(file, rank)) {
          const piece = game.get(squareFromCoords(file, rank));

          if (piece) {
            if (piece.color === byColor && group.pieces.includes(piece.type)) {
              return true;
            }

            break;
          }

          file += offset[0];
          rank += offset[1];
        }
      }
    }

    return false;
  }

  function isPathClearTurtle2(fromCoords, toCoords, fileStep, rankStep) {
    let file = fromCoords.file + fileStep;
    let rank = fromCoords.rank + rankStep;

    while (file !== toCoords.file || rank !== toCoords.rank) {
      if (game.get(squareFromCoords(file, rank))) {
        return false;
      }

      file += fileStep;
      rank += rankStep;
    }

    return true;
  }

  function isPseudoLegalTurtle2Attempt(from, to) {
    if (!isTurtle2Mode()) {
      return false;
    }

    const piece = game.get(from);
    const targetPiece = game.get(to);

    if (!piece || piece.color !== game.turn() || targetPiece && targetPiece.color === piece.color) {
      return false;
    }

    const fromCoords = coordsFromSquare(from);
    const toCoords = coordsFromSquare(to);
    const fileDelta = toCoords.file - fromCoords.file;
    const rankDelta = toCoords.rank - fromCoords.rank;
    const absFile = Math.abs(fileDelta);
    const absRank = Math.abs(rankDelta);

    if (!isInsideBoard(toCoords.file, toCoords.rank)) {
      return false;
    }

    if (piece.type === "p") {
      const direction = piece.color === "w" ? 1 : -1;
      const startRank = piece.color === "w" ? 2 : 7;

      if (fileDelta === 0 && rankDelta === direction && !targetPiece) {
        return true;
      }

      if (fileDelta === 0 && rankDelta === direction * 2 && fromCoords.rank === startRank && !targetPiece) {
        return !game.get(squareFromCoords(fromCoords.file, fromCoords.rank + direction));
      }

      if (absFile === 1 && rankDelta === direction) {
        if (targetPiece && targetPiece.color !== piece.color) {
          return true;
        }

        const fenParts = game.fen().split(" ");
        return fenParts[3] === to;
      }

      return false;
    }

    if (piece.type === "n") {
      return absFile * absRank === 2;
    }

    if (piece.type === "k") {
      if (absFile <= 1 && absRank <= 1) {
        return true;
      }

      return from === (piece.color === "w" ? "e1" : "e8") && absFile === 2 && rankDelta === 0;
    }

    if (piece.type === "b") {
      return absFile === absRank && isPathClearTurtle2(fromCoords, toCoords, Math.sign(fileDelta), Math.sign(rankDelta));
    }

    if (piece.type === "r") {
      return (fileDelta === 0 || rankDelta === 0) && isPathClearTurtle2(fromCoords, toCoords, Math.sign(fileDelta), Math.sign(rankDelta));
    }

    if (piece.type === "q") {
      const isDiagonal = absFile === absRank;
      const isStraight = fileDelta === 0 || rankDelta === 0;
      return (isDiagonal || isStraight) && isPathClearTurtle2(fromCoords, toCoords, Math.sign(fileDelta), Math.sign(rankDelta));
    }

    return false;
  }

  function wouldLeaveKingInDangerTurtle2(from, to, promotion) {
    const movingPiece = game.get(from);
    const targetPiece = game.get(to);
    let enPassantCapture = null;

    if (!movingPiece) {
      return false;
    }

    game.remove(from);

    if (targetPiece) {
      game.remove(to);
    }

    if (movingPiece.type === "p" && !targetPiece && from[0] !== to[0]) {
      const capturedPawnSquare = to[0] + from[1];
      const capturedPawn = game.get(capturedPawnSquare);

      if (capturedPawn && capturedPawn.type === "p" && capturedPawn.color !== movingPiece.color) {
        enPassantCapture = {
          square: capturedPawnSquare,
          piece: game.remove(capturedPawnSquare)
        };
      }
    }

    game.put({ type: promotion || movingPiece.type, color: movingPiece.color }, to);

    const kingSquare = movingPiece.type === "k" ? to : getKingSquare(movingPiece.color);
    const kingInDanger = !kingSquare || isSquareAttackedTurtle2Basic(kingSquare, oppositeColor(movingPiece.color));

    game.remove(to);

    if (targetPiece) {
      game.put(targetPiece, to);
    }

    if (enPassantCapture) {
      game.put(enPassantCapture.piece, enPassantCapture.square);
    }

    game.put(movingPiece, from);
    return kingInDanger;
  }

  function isTurtle2LeftKingAttempt(from, to, promotion) {
    return isTurtle2Mode() && isPseudoLegalTurtle2Attempt(from, to) && wouldLeaveKingInDangerTurtle2(from, to, promotion);
  }

  function getTurtle2PlayerKingSquare() {
    return getKingSquare(playerColor);
  }

  function doesTurtle2PieceAttackSquare(from, targetSquare) {
    const piece = game.get(from);
    const targetCoords = coordsFromSquare(targetSquare);
    const fromCoords = coordsFromSquare(from);
    const fileDelta = targetCoords.file - fromCoords.file;
    const rankDelta = targetCoords.rank - fromCoords.rank;
    const absFile = Math.abs(fileDelta);
    const absRank = Math.abs(rankDelta);

    if (!piece) {
      return false;
    }

    if (piece.type === "p") {
      const direction = piece.color === "w" ? 1 : -1;
      return absFile === 1 && rankDelta === direction;
    }

    if (piece.type === "n") {
      return absFile * absRank === 2;
    }

    if (piece.type === "k") {
      return absFile <= 1 && absRank <= 1;
    }

    if (piece.type === "b") {
      return absFile === absRank && isPathClearTurtle2(fromCoords, targetCoords, Math.sign(fileDelta), Math.sign(rankDelta));
    }

    if (piece.type === "r") {
      return (fileDelta === 0 || rankDelta === 0) && isPathClearTurtle2(fromCoords, targetCoords, Math.sign(fileDelta), Math.sign(rankDelta));
    }

    if (piece.type === "q") {
      const isDiagonal = absFile === absRank;
      const isStraight = fileDelta === 0 || rankDelta === 0;
      return (isDiagonal || isStraight) && isPathClearTurtle2(fromCoords, targetCoords, Math.sign(fileDelta), Math.sign(rankDelta));
    }

    return false;
  }

  function getTurtle2AttackersOfSquare(square, byColor) {
    const attackers = [];
    const rows = game.board();

    rows.forEach(function (row, rowIndex) {
      row.forEach(function (piece, colIndex) {
        if (!piece || piece.color !== byColor) {
          return;
        }

        const from = boardArraySquare(rowIndex, colIndex);

        if (doesTurtle2PieceAttackSquare(from, square)) {
          attackers.push({
            from: from,
            piece: piece
          });
        }
      });
    });

    return attackers.sort(function (a, b) {
      return (pieceValues[a.piece.type] || 0) - (pieceValues[b.piece.type] || 0);
    });
  }

  function applyTurtle2PenaltyAttempt(attempt) {
    if (!attempt || !attempt.from || !attempt.to) {
      return null;
    }

    const movingPiece = game.get(attempt.from);

    if (!movingPiece || movingPiece.color !== playerColor) {
      return null;
    }

    const capturedPiece = game.get(attempt.to);
    game.remove(attempt.from);

    if (capturedPiece) {
      game.remove(attempt.to);
    }

    game.put({ type: attempt.promotion || movingPiece.type, color: movingPiece.color }, attempt.to);

    return {
      from: attempt.from,
      to: attempt.to,
      movingPiece: movingPiece,
      capturedPiece: capturedPiece || null,
      promotion: attempt.promotion
    };
  }

  function undoTurtle2PenaltyAttempt(appliedAttempt) {
    if (!appliedAttempt) {
      return;
    }

    game.remove(appliedAttempt.to);

    if (appliedAttempt.capturedPiece) {
      game.put(appliedAttempt.capturedPiece, appliedAttempt.to);
    }

    game.put(appliedAttempt.movingPiece, appliedAttempt.from);
  }

  function captureTurtle2PlayerKing(square, attempt) {
    const kingSquare = square || getTurtle2PlayerKingSquare();

    if (!kingSquare) {
      return null;
    }

    const appliedAttempt = applyTurtle2PenaltyAttempt(attempt);
    const kingPiece = game.get(kingSquare);

    if (!kingPiece || kingPiece.type !== "k" || kingPiece.color !== playerColor) {
      undoTurtle2PenaltyAttempt(appliedAttempt);
      return null;
    }

    const attackers = getTurtle2AttackersOfSquare(kingSquare, oppositeColor(playerColor));
    const attacker = attackers[0] || null;

    if (attacker) {
      const attackerPiece = game.remove(attacker.from);
      game.remove(kingSquare);
      game.put(attackerPiece, kingSquare);

      return {
        square: kingSquare,
        piece: kingPiece,
        appliedAttempt: appliedAttempt,
        attacker: {
          from: attacker.from,
          piece: attackerPiece
        }
      };
    }

    game.remove(kingSquare);
    return {
      square: kingSquare,
      piece: kingPiece,
      appliedAttempt: appliedAttempt,
      attacker: null
    };
  }

  function restoreTurtle2PlayerKing(capturedKing) {
    if (!capturedKing || !capturedKing.square || !capturedKing.piece) {
      return;
    }

    if (capturedKing.attacker) {
      const penaltyAttacker = game.get(capturedKing.square);

      if (penaltyAttacker && penaltyAttacker.color === capturedKing.attacker.piece.color && penaltyAttacker.type === capturedKing.attacker.piece.type) {
        game.remove(capturedKing.square);
      }

      if (!game.get(capturedKing.attacker.from)) {
        game.put(capturedKing.attacker.piece, capturedKing.attacker.from);
      }
    }

    if (!game.get(capturedKing.square)) {
      game.put(capturedKing.piece, capturedKing.square);
    }

    undoTurtle2PenaltyAttempt(capturedKing.appliedAttempt);
  }

  function turtle2WarningKeyForCount(count) {
    if (count >= 3) {
      return "turtle2LeftKingPenalty";
    }

    return count === 2 ? "turtle2LeftKingWarning2" : "turtle2LeftKingWarning1";
  }

  function applyTurtle2WarningEvent(event, options) {
    const settings = options || {};
    turtle2KingCaptureEnabled = Boolean(event.captureEnabledAfter || turtle2KingCaptureEnabled || event.countAfter >= 2);
    turtle2PenaltyGameOver = event.penaltyAfter;
    turtle2ActiveWarningKey = event.messageKey;
    turtle2WarningKingSquare = event.kingSquare || null;
    turtle2PenaltyKingSquare = null;

    if (event.penaltyAfter) {
      const capturedKing = captureTurtle2PlayerKing(event.kingSquare, event.attempt);
      event.capturedKing = event.capturedKing || capturedKing;
      turtle2PenaltyKingSquare = event.capturedKing ? event.capturedKing.square : event.kingSquare || null;
      turtle2WarningKingSquare = turtle2PenaltyKingSquare;
    }

    clearSelection();
    clearPremove();
    clearAnnotations();
    renderBoard();

    if (!settings.skipFlash) {
      flashTurtle2Warning();
    }

    updateStatus();
  }

  function undoTurtle2WarningEvent(event) {
    if (event.penaltyAfter) {
      restoreTurtle2PlayerKing(event.capturedKing);
    }

    turtle2PenaltyGameOver = event.penaltyBefore;
    turtle2KingCaptureEnabled = Boolean(turtle2KingCaptureEnabled || turtle2LeftKingCount >= 2);
    turtle2ActiveWarningKey = null;
    turtle2WarningKingSquare = null;
    turtle2PenaltyKingSquare = null;
    clearTurtle2WarningFlash();
    clearTemporaryStatus();
    clearSelection();
    clearPremove();
    clearAnnotations();
    updateLastMoveFromHistory();
  }

  function triggerTurtle2LeftKingWarning(attempt) {
    if (!isTurtle2Mode()) {
      return false;
    }

    const countBefore = turtle2LeftKingCount;
    const countAfter = countBefore + 1;
    const penaltyAfter = countAfter >= 3;
    const captureEnabledBefore = turtle2KingCaptureEnabled;
    const captureEnabledAfter = captureEnabledBefore || countAfter >= 2;
    const attemptedPiece = attempt && attempt.from ? game.get(attempt.from) : null;
    const kingSquare = attemptedPiece && attemptedPiece.type === "k" ? attempt.to : getTurtle2PlayerKingSquare();
    const event = {
      type: "leftKingWarning",
      countBefore: countBefore,
      countAfter: countAfter,
      fenBefore: game.fen(),
      penaltyBefore: turtle2PenaltyGameOver,
      penaltyAfter: penaltyAfter,
      captureEnabledBefore: captureEnabledBefore,
      captureEnabledAfter: captureEnabledAfter,
      messageKey: turtle2WarningKeyForCount(countAfter),
      kingSquare: kingSquare,
      attempt: attempt || null,
      capturedKing: null,
      timestamp: Date.now()
    };

    turtle2LeftKingCount = countAfter;
    turtle2KingCaptureEnabled = captureEnabledAfter;
    turtle2WarningHistory.push(event);
    turtle2WarningRedoStack = [];
    redoStack = [];
    applyTurtle2WarningEvent(event);
    playMoveSound("check");
    if (penaltyAfter) {
      saveCompletedGameToHistory("capture-king", oppositeColor(playerColor));
    }
    scheduleSaveMainGameSession();
    return true;
  }



  function makeTurtleMove(moveData, options) {
    const settings = options || {};
    const moveSource = settings.source || MOVE_SOURCES.LOCAL_HUMAN;

    if (!isTurtle1Mode()) {
      return false;
    }

    if (turtleGameOver) {
      return false;
    }

    if (isTurtle1CheckmateKingCapturePending() && !isTurtle1KingCaptureMove(moveData.from, moveData.to)) {
      return false;
    }

    const pendingKingCaptureInfo = getTurtle1PendingKingCaptureInfo();
    const forcedKingCaptureMove = pendingKingCaptureInfo.pending ? pendingKingCaptureInfo.candidates.find(function (move) {
      return move.from === moveData.from && move.to === moveData.to && (!moveData.promotion || move.promotion === moveData.promotion || move.forcedKingCapture);
    }) : null;
    const legalMove = forcedKingCaptureMove || getTurtlePseudoMovesFrom(moveData.from).find(function (move) {
      return move.color === game.turn() && move.to === moveData.to && (!moveData.promotion || move.promotion === moveData.promotion);
    });

    if (!legalMove) {
      return false;
    }

    const fenBefore = game.fen();
    const position = captureRules.parse(fenBefore);
    const promotes = isPromotionMove(legalMove.from, legalMove.to);
    if (promotes && !moveData.promotion && moveSource === MOVE_SOURCES.LOCAL_HUMAN) {
      showPromotionPicker(legalMove.from, legalMove.to, promotionOptions);
      return false;
    }
    if (moveData.promotion && (!promotes || !captureRules.promotions.includes(moveData.promotion))) return false;
    const promotion = promotes ? moveData.promotion || legalMove.promotion || "q" : undefined;
    const move = { ...legalMove, promotion, flags: legalMove.flags || (promotion ? "cp" : "c") };
    const next = captureRules.advance(position, move);
    if (!next || !game.load(captureRules.fen(next))) return false;

    const historyItem = {
      ...move,
      isLastResistance: Boolean(settings.isLastResistance),
      san: captureRules.san(position, move, true),
      fenBefore: fenBefore,
      fenAfter: game.fen()
    };

    turtleMoveHistory.push(historyItem);
    if (!settings.keepRedo) {
      turtleRedoStack = [];
    }
    lastMove = {
      from: moveData.from,
      to: moveData.to
    };

    clearSelection();
    clearPremove();
    if (!settings.suppressSound) {
      playMoveSound(move.captured === "k" ? "check" : move.captured ? "capture" : "move");
    }

    if (move.captured === "k") {
      clearTurtle1KingCaptureFlow();
      endByKingCapture(move.color);
    } else if (settings.isLastResistance) {
      const state = turtleLastResistanceState || {
        loserColor: move.color,
        winnerColor: next.turn
      };
      enterTurtle1KingCaptureState(state.winnerColor, state.loserColor);
      const captureInfo = getTurtle1PendingKingCaptureInfo();
      if (!captureInfo.candidates.length) {
        console.warn("Turtle last resistance completed without a king-capture candidate; using fallback state.", state);
      }
    } else if (isCheckmatePosition(game)) {
      const loserColor = game.turn();
      const winnerColor = oppositeColor(loserColor);
      if (isTurtle1BotColor(loserColor)) {
        enterTurtle1LastResistanceState(loserColor, winnerColor);
      } else {
        enterTurtle1KingCaptureState(winnerColor, loserColor);
      }
      if (!settings.skipBotSchedule) {
        scheduleBotMove();
      }
    } else if (!settings.skipBotSchedule) {
      scheduleBotMove();
    }

    handleMoveCommittedBySource(historyItem, {
      source: moveSource,
      moveData: moveData,
      options: settings
    });
    scheduleSaveMainGameSession();
    return true;
  }

  function commitMoveFromSource(moveData, source, options) {
    const settings = options || {};
    return makeMove(moveData, Object.assign({}, settings, {
      source: source || MOVE_SOURCES.LOCAL_HUMAN
    }));
  }

  function shouldNotifyOnlineMoveCommitted(source) {
    return source === MOVE_SOURCES.LOCAL_HUMAN;
  }

  function notifyOnlineMoveCommitted(moveResult, context) {
    if (!isOnlineMode()) {
      return;
    }
    if (shouldBlockOnlineLocalMove()) {
      return;
    }

    onlineMoveSubmitLocked = true;
    const moveNotice = startOnlineMoveNotice();
    updateStatus();
    Promise.resolve(getOnlineRoomAdapter().sendMove({
      move: cloneForMainGameStorage(moveResult, null),
      source: context && context.source ? context.source : MOVE_SOURCES.LOCAL_HUMAN,
      ply: getMainGameHistoryLength(),
      fenAfter: typeof game.fen === "function" ? game.fen() : null
    })).then(function (result) {
      const showFailure = moveNotice && onlineMoveNotice === moveNotice;
      resetOnlineMoveNotice(moveNotice);
      onlineMoveSubmitLocked = false;
      updateOnlineBackendPanel();
      updateStatus();
      if (showFailure && (!result || !result.ok)) showTemporaryStatus("onlineMoveFailed", null, 3000);
      if (result && result.ok) tryExecuteOnlinePremove();
    }).catch(function (error) {
      const showFailure = moveNotice && onlineMoveNotice === moveNotice;
      resetOnlineMoveNotice(moveNotice);
      onlineMoveSubmitLocked = false;
      updateOnlineBackendPanel();
      updateStatus();
      if (showFailure) showTemporaryStatus("onlineMoveFailed", null, 3000);
      console.warn("Online move sync failed:", error);
    });
  }

  function getOnlineResultFromGameOverInfo(info) {
    if (!info || !info.isGameOver) {
      return null;
    }
    if (info.winner === "white") {
      return "white-win";
    }
    if (info.winner === "black") {
      return "black-win";
    }
    return "draw";
  }

  function notifyOnlineGameFinished(info, moveSource) {
    const result = getOnlineResultFromGameOverInfo(info);

    if (!isOnlineMode() || moveSource !== MOVE_SOURCES.LOCAL_HUMAN || !result) {
      return;
    }

    const adapter = getOnlineRoomAdapter();
    if (!adapter || typeof adapter.finishGame !== "function") {
      return;
    }

    Promise.resolve(adapter.finishGame({
      result: result,
      resultReason: info.reasonKey || "draw"
    })).catch(function (error) {
      console.warn("Online endgame sync failed:", error);
    });
  }

  function handleOnlineRemoteMove(moveRow) {
    if (!isOnlineMode() || !moveRow) {
      return;
    }

    const remotePly = Number(moveRow.ply) || 0;
    const currentPly = getMainGameHistoryLength();
    const room = getOnlineRoomSnapshot();

    if (room && room.backend === "supabase" && Number(moveRow.game_number || 1) !== Number(room.gameNumber || 1)) {
      return;
    }

    if (remotePly && remotePly <= currentPly) {
      return;
    }
    if (remotePly && remotePly > currentPly + 1) {
      console.warn("Skipping out-of-order online move.", moveRow);
      return;
    }

    const applied = commitMoveFromSource({
      from: moveRow.from_square,
      to: moveRow.to_square,
      promotion: moveRow.promotion || "q"
    }, MOVE_SOURCES.REMOTE_OPPONENT, {
      skipPremove: true
    });

    if (applied) {
      renderBoard();
      updateStatus();
      tryExecuteOnlinePremove();
    } else {
      console.warn("Could not apply remote online move.", moveRow);
      clearOnlinePremove();
    }
  }

  function handleMoveCommittedBySource(moveResult, context) {
    const moveSource = context && context.source ? context.source : MOVE_SOURCES.LOCAL_HUMAN;

    if (!shouldNotifyOnlineMoveCommitted(moveSource)) {
      return;
    }

    notifyOnlineMoveCommitted(moveResult, context || {
      source: moveSource
    });
  }

  function shouldScheduleBotAfterStandardMove(moveSource) {
    return moveSource !== MOVE_SOURCES.BOT &&
      moveSource !== MOVE_SOURCES.REMOTE_OPPONENT &&
      moveSource !== MOVE_SOURCES.REDO &&
      moveSource !== MOVE_SOURCES.RESTORE &&
      moveSource !== MOVE_SOURCES.SYSTEM;
  }

  function placeDuck(square) {
    if (!duckDraft?.targets.includes(square)) return false;
    return makeMove({ ...duckDraft.move, duck: square });
  }

  function cancelDuckDraft() {
    if (!duckDraft || isReplayMode || onlineMoveSubmitLocked) return false;
    duckDraft = null;
    cancelActiveDrag(false);
    renderBoard();
    scheduleSaveMainGameSession();
    return true;
  }

  function makeMove(moveData, options) {
    if (twinKingsActive || chess960Preview) return false;
    if (DEBUG_CLICK_TO_MOVE) {
      console.log("[ClickMove] makeMove attempt", moveData.from, moveData.to, moveData);
    }

    if (isReplayMode || isBotThinking && !options) {
      return false;
    }

    if (isTurtle1Mode()) {
      return makeTurtleMove(moveData, options);
    }

    if (isTurtle2Mode() && turtle2PenaltyGameOver) {
      return false;
    }

    const settings = options || {};
    const moveSource = settings.source || MOVE_SOURCES.LOCAL_HUMAN;

    if (moveSource === MOVE_SOURCES.LOCAL_HUMAN && isExtraBotMode() && game.turn() !== playerColor) return false;

    if (moveSource === MOVE_SOURCES.LOCAL_HUMAN && shouldBlockOnlineLocalMove()) {
      const reason = getOnlineLocalMoveBlockReason();
      if (reason) {
        showTemporaryStatus(reason, null, 1200);
      }
      return false;
    }

    const duck = isDuckGame();
    const humanDuck = duck && moveSource === MOVE_SOURCES.LOCAL_HUMAN;
    if (humanDuck && duckDraft && moveData.duck === undefined) return false;
    if (!moveData.promotion && isPromotionMove(moveData.from, moveData.to)) {
      if (duck && !game.moves({ square: moveData.from }).some(move => move.to === moveData.to)) return false;
      showPromotionPicker(moveData.from, moveData.to, promotionOptions);
      return false;
    }

    if (humanDuck) {
      const draft = game.preview(moveData);
      if (!draft) return false;
      if (draft.move.captured !== "k" && moveData.duck === undefined) {
        duckDraft = draft;
        clearSelection();
        clearTemporaryStatus();
        scheduleSaveMainGameSession();
        return true;
      }
      if (draft.move.captured !== "k" && !draft.targets.includes(moveData.duck)) return false;
    }

    const onlineRoom = isOnlineMode() && getOnlineRoomSnapshot();
    if (onlineRoom && onlineRoom.backend === "supabase" && moveSource === MOVE_SOURCES.LOCAL_HUMAN) {
      const candidate = game.moves({ verbose: true }).find(function (legal) {
        return legal.from === moveData.from && legal.to === moveData.to && (legal.promotion || "q") === (moveData.promotion || "q");
      });
      if (!candidate) return false;
      clearSelection();
      clearOnlinePremove();
      hidePromotionPicker();
      notifyOnlineMoveCommitted(duck ? { ...candidate, duck: moveData.duck } : candidate, { source: moveSource });
      renderBoard();
      updateOnlineBackendPanel();
      return true; // Board and PGN change only when the canonical server response arrives.
    }

    const move = game.move(duck ? moveData : {
      from: moveData.from,
      to: moveData.to,
      promotion: moveData.promotion || "q"
    });

    if (!move) {
      if (!settings.keepRedo && isTurtle2LeftKingAttempt(moveData.from, moveData.to, moveData.promotion || "q")) {
        triggerTurtle2LeftKingWarning({
          from: moveData.from,
          to: moveData.to,
          promotion: moveData.promotion || "q"
        });
      }

      return false;
    }

    if (duck) duckDraft = null;
    const liveBlast = move.explosion && (moveSource === MOVE_SOURCES.LOCAL_HUMAN ||
      moveSource === MOVE_SOURCES.BOT || moveSource === MOVE_SOURCES.REMOTE_OPPONENT);
    if (liveBlast) {
      const delay = atomicEffects.burst(move);
      if (delay) atomicVictory = { game, until: performance.now() + delay };
      if (!settings.suppressSound) playGameSound(move.explosion.kingExploded ? "atomicKingBlast" : "atomicBlast");
    }
    const hit = game.lastHit?.();
    const liveCheck = hit && (moveSource === MOVE_SOURCES.LOCAL_HUMAN ||
      moveSource === MOVE_SOURCES.BOT || moveSource === MOVE_SOURCES.REMOTE_OPPONENT);
    const finalCheck = liveCheck && hit.heart === 0;
    if (liveCheck) {
      const now = performance.now();
      while (extraMotion.length && now - extraMotion[0].started >= extraVisual.fallDuration) extraMotion.shift();
      extraMotion.push({ ...hit, final: finalCheck, id: ++extraMotionId, started: now });
    }

    clearTemporaryStatus();
    if (moveSource === MOVE_SOURCES.LOCAL_HUMAN) {
      resetOnlineResignConfirmation();
      resetOnlineLeaveConfirmation();
    }
    if (isTurtle2Mode() && move.color === playerColor && !settings.keepRedo) {
      clearTurtle2WarningVisual();
    } else {
      clearTurtle2WarningFlash();
    }

    if (!settings.keepRedo) {
      redoStack = [];
      turtle2WarningRedoStack = [];
    }

    lastMove = {
      from: move.from,
      to: move.to
    };

    clearSelection();
    if (moveSource === MOVE_SOURCES.LOCAL_HUMAN) {
      clearOnlinePremove();
    }
    if (!liveBlast && !settings.suppressSound && (!liveCheck || soundEnabled && !extraCheckSound.play(finalCheck, extraVisual.impactDelay))) {
      playMoveSound(game.in_check() ? "check" : move.captured ? "capture" : "move");
    }

    const extraBotCommit = moveSource === MOVE_SOURCES.BOT && isExtraBotMode();
    if (!settings.skipPremove && !extraBotCommit) {
      tryExecutePremove();
    }

    handleMoveCommittedBySource(move, {
      source: moveSource,
      moveData: moveData,
      options: settings
    });

    const gameOverInfoAfterMove = getGameOverInfo(game);
    if (gameOverInfoAfterMove.isGameOver) {
      if (moveSource !== MOVE_SOURCES.RESTORE && !(game.variantId && isOnlineMode())) {
        saveCompletedGameToHistory(gameOverInfoAfterMove.reasonKey || "unknown", getWinnerColorFromGameOverInfo(gameOverInfoAfterMove));
      }
      notifyOnlineGameFinished(gameOverInfoAfterMove, moveSource);
    }

    if (checkAndShowGameOver()) {
      scheduleSaveMainGameSession();
      return true;
    }

    if (extraBotCommit && !settings.skipPremove && tryExecutePremove()) cancelActiveDrag(false);

    if (!settings.skipBotSchedule && shouldScheduleBotAfterStandardMove(moveSource)) {
      scheduleBotMove();
    }

    scheduleSaveMainGameSession();
    return true;
  }

  function tryExecutePremove() {
    if (!premove || premove.color !== game.turn()) {
      return false;
    }

    const storedPremove = premove;
    clearPremove();

    return makeMove(storedPremove, { skipPremove: true });
  }

  function undoMove() {
    if (chess960Preview) return;
    if (cancelDuckDraft()) return;
    if (isExtraBotMode()) {
      clearPremove();
      cancelActiveDrag(false);
      if (!game.history().length) { renderBoard(); return; }
    }
    cancelPendingBee3Move();
    clearExtraCheckEffects();
    clearAtomicEffects();

    if (isReplayMode) {
      exitReplayMode(true);
    }

    hideGameOverOverlay();
    hidePromotionPicker();
    if (getGameOverInfo(game).isGameOver || turtleGameOver || turtle2PenaltyGameOver) {
      savedCurrentGameHistoryId = null;
    }

    if (isTurtle1Mode()) {
      const undoneGroup = [];
      const undoneTurtleMove = turtleMoveHistory.pop();

      if (!undoneTurtleMove) {
        return;
      }

      undoneGroup.push(undoneTurtleMove);
      game.load(undoneTurtleMove.fenBefore);

      if (isBotGameMode() && game.turn() !== playerColor && turtleMoveHistory.length) {
        const pairedMove = turtleMoveHistory.pop();
        undoneGroup.push(pairedMove);
        game.load(pairedMove.fenBefore);
      }

      turtleRedoStack.push(undoneGroup);
      undoCount += 1;
      markUndoDebtAdded();
      turtleGameOver = false;
      turtleWinner = null;
      clearTurtle1KingCaptureFlow();
      clearTemporaryStatus();
      showTemporaryStatus("undoCounter", { count: undoCount }, 1400);
      clearSelection();
      clearPremove();
      clearAnnotations();

      const previousMove = turtleMoveHistory[turtleMoveHistory.length - 1];
      lastMove = previousMove ? { from: previousMove.from, to: previousMove.to } : null;
      renderBoard();
      scheduleSaveMainGameSession();
      return;
    }

    if (isTurtle2Mode()) {
      const lastWarning = turtle2WarningHistory[turtle2WarningHistory.length - 1];

      if (lastWarning && (game.fen() === lastWarning.fenBefore || turtle2PenaltyGameOver && lastWarning.penaltyAfter)) {
        turtle2WarningHistory.pop();
        turtle2WarningRedoStack.push(lastWarning);
        undoTurtle2WarningEvent(lastWarning);
        markUndoDebtAdded();
        renderBoard();
        scheduleSaveMainGameSession();
        return;
      }

      const undoneGroup = [];
      const undone = game.undo();

      if (!undone) {
        return;
      }

      undoneGroup.push(undone);

      if (game.turn() !== playerColor && game.history().length) {
        const pairedMove = game.undo();

        if (pairedMove) {
          undoneGroup.push(pairedMove);
        }
      }

      redoStack.push(undoneGroup);
      markUndoDebtAdded();
      turtle2ActiveWarningKey = null;
      clearTurtle2WarningFlash();
      clearSelection();
      clearPremove();
      clearAnnotations();
      updateLastMoveFromHistory();
      renderBoard();
      scheduleSaveMainGameSession();
      return;
    }

    if (usesPairedBotUndoMode() && !isTurtle2Mode()) {
      const undoneGroup = [];
      const undone = game.undo();

      if (!undone) {
        return;
      }

      undoneGroup.push(undone);

      if (game.turn() !== playerColor && game.history().length) {
        const pairedMove = game.undo();

        if (pairedMove) {
          undoneGroup.push(pairedMove);
        }
      }

      redoStack.push(undoneGroup);
      markUndoDebtAdded();
      clearSelection();
      clearPremove();
      clearAnnotations();
      updateLastMoveFromHistory();
      renderBoard();
      scheduleSaveMainGameSession();
      return;
    }

    const undone = game.undo();

    if (!undone) {
      return;
    }

    redoStack.push(undone);
    markUndoDebtAdded();
    clearSelection();
    clearPremove();
    clearAnnotations();
    updateLastMoveFromHistory();
    renderBoard();
    scheduleSaveMainGameSession();
  }

  function redoMove() {
    if (chess960Preview || duckDraft) return;
    if (isExtraBotMode()) {
      clearPremove();
      cancelActiveDrag(false);
      if (!redoStack.length) { renderBoard(); return; }
    }
    cancelPendingBee3Move();

    if (isReplayMode) {
      return;
    }

    hidePromotionPicker();

    if (isTurtle1Mode()) {
      const redoItem = turtleRedoStack.pop();

      if (!redoItem) {
        return;
      }

      const moves = Array.isArray(redoItem) ? redoItem.slice().reverse() : [redoItem];
      turtleGameOver = false;
      turtleWinner = null;
      clearTurtle1KingCaptureFlow();

      moves.forEach(function (move) {
        game.load(move.fenAfter);
        turtleMoveHistory.push(move);

        if (move.captured === "k") {
          endByKingCapture(move.color);
        } else if (move.isLastResistance) {
          enterTurtle1KingCaptureState(oppositeColor(move.color), move.color);
        }

        lastMove = {
          from: move.from,
          to: move.to
        };
      });
      markUndoDebtRepaid();
      clearSelection();
      clearPremove();
      clearAnnotations();
      renderBoard();
      scheduleSaveMainGameSession();
      return;
    }

    if (isTurtle2Mode()) {
      const warningRedo = turtle2WarningRedoStack[turtle2WarningRedoStack.length - 1];

      if (warningRedo && game.fen() === warningRedo.fenBefore) {
        turtle2WarningRedoStack.pop();
        turtle2WarningHistory.push(warningRedo);
        applyTurtle2WarningEvent(warningRedo);
        markUndoDebtRepaid();
        renderBoard();
        scheduleSaveMainGameSession();
        return;
      }
    }

    const redoItem = redoStack.pop();

    if (!redoItem) {
      return;
    }

    if (Array.isArray(redoItem)) {
      redoItem.slice().reverse().forEach(function (move) {
        commitMoveFromSource(isDuckGame() ? duckMoveInput(move) : {
          from: move.from,
          to: move.to,
          promotion: move.promotion
        }, MOVE_SOURCES.REDO, { keepRedo: true, skipPremove: true, skipBotSchedule: true, suppressSound: true });
      });
      markUndoDebtRepaid();
      renderBoard();
      if (isExtraBotMode()) scheduleBotMove();
      scheduleSaveMainGameSession();
      return;
    }

    const move = redoItem;

    commitMoveFromSource(isDuckGame() ? duckMoveInput(move) : {
      from: move.from,
      to: move.to,
      promotion: move.promotion
    }, MOVE_SOURCES.REDO, { keepRedo: true, skipPremove: true, skipBotSchedule: true, suppressSound: true });
    markUndoDebtRepaid();
    renderBoard();
    if (isExtraBotMode()) scheduleBotMove();
    scheduleSaveMainGameSession();
  }

  function calculateMaterialAdvantage(boardState = game.board()) {
    const totals = { w: 0, b: 0 };
    const counts = {
      w: { p: 0, n: 0, b: 0, r: 0, q: 0 },
      b: { p: 0, n: 0, b: 0, r: 0, q: 0 }
    };
    boardState.forEach(function (row) {
      row.forEach(function (piece) {
        if (piece) {
          totals[piece.color] += pieceValues[piece.type] || 0;
          if (counts[piece.color] && Object.prototype.hasOwnProperty.call(counts[piece.color], piece.type)) {
            counts[piece.color][piece.type] += 1;
          }
        }
      });
    });

    const details = buildMaterialDetails(counts);

    return {
      diff: totals.w - totals.b,
      whiteDetail: details.whiteDetail,
      blackDetail: details.blackDetail,
      whiteAdvantagePieces: details.whiteAdvantagePieces,
      blackAdvantagePieces: details.blackAdvantagePieces
    };
  }

  function buildMaterialDetails(counts) {
    const details = {
      whiteDetail: [],
      blackDetail: [],
      whiteAdvantagePieces: [],
      blackAdvantagePieces: []
    };

    materialPieceOrder.forEach(function (pieceType) {
      const capturedByWhite = Math.max(0, initialMaterialCounts[pieceType] - (counts.b[pieceType] || 0));
      const capturedByBlack = Math.max(0, initialMaterialCounts[pieceType] - (counts.w[pieceType] || 0));
      const netCount = capturedByWhite - capturedByBlack;

      if (netCount > 0) {
        for (let count = 0; count < netCount; count += 1) {
          details.whiteAdvantagePieces.push(pieceType);
        }
      } else if (netCount < 0) {
        for (let count = 0; count < Math.abs(netCount); count += 1) {
          details.blackAdvantagePieces.push(pieceType);
        }
      }
    });

    return {
      whiteDetail: details.whiteDetail.join(""),
      blackDetail: details.blackDetail.join(""),
      whiteAdvantagePieces: details.whiteAdvantagePieces,
      blackAdvantagePieces: details.blackAdvantagePieces
    };
  }

  function getOnlinePlayerMaterialData(colorKey) {
    const material = calculateMaterialAdvantage();
    const diff = material.diff;

    if (!diff) {
      return null;
    }

    const isWhite = colorKey === "white";
    const sideDiff = isWhite ? diff : -diff;
    const advantagePieces = diff > 0 ? material.whiteAdvantagePieces : material.blackAdvantagePieces;

    if (!sideDiff) {
      return null;
    }

    return {
      scoreText: (sideDiff > 0 ? "+" : "-") + Math.abs(sideDiff),
      pieceColor: colorKey,
      pieceTypes: advantagePieces || []
    };
  }

  function createOnlinePlayerMaterialNode(colorKey) {
    const material = getOnlinePlayerMaterialData(colorKey);

    if (!material) {
      return null;
    }

    const wrapper = document.createElement("span");
    const score = document.createElement("span");
    const piecesNode = document.createElement("span");

    wrapper.className = "online-player-material";
    wrapper.classList.toggle("online-player-material--behind", material.scoreText.charAt(0) === "-");
    score.className = "online-player-material-score";
    piecesNode.className = "online-player-material-pieces";
    score.textContent = material.scoreText;

    material.pieceTypes.slice(0, 5).forEach(function (pieceType) {
      const assetPath = getIChessPieceAssetPath(material.pieceColor, pieceType);
      if (!assetPath) {
        return;
      }

      const image = document.createElement("img");
      image.className = "online-player-material-piece";
      image.alt = "";
      image.draggable = false;
      image.src = assetPath;
      piecesNode.appendChild(image);
    });

    wrapper.appendChild(score);
    if (piecesNode.childNodes.length) {
      wrapper.appendChild(piecesNode);
    }

    return wrapper;
  }

  function appendMaterialLine(target, text) {
    const line = document.createElement("div");
    line.className = "material-advantage__line";
    line.textContent = text;
    target.appendChild(line);
  }

  function appendMaterialPieceAssets(container, colorKey, pieceTypes) {
    (pieceTypes || []).forEach(function (pieceType) {
      const assetPath = getIChessPieceAssetPath(colorKey, pieceType);
      if (!assetPath) {
        return;
      }

      const image = document.createElement("img");
      image.className = "material-detail-piece";
      image.alt = "";
      image.draggable = false;
      image.src = assetPath;
      container.appendChild(image);
    });
  }

  function ensureEmbedMaterialStrip() {
    if (embedMaterialStrip || !boardArea) {
      return;
    }

    embedMaterialStrip = document.createElement("div");
    embedMaterialStrip.id = "embedMaterialStrip";
    embedMaterialStrip.className = "embed-material-strip hidden";
    embedMaterialStrip.setAttribute("aria-live", "polite");

    embedMaterialStripLabel = document.createElement("span");
    embedMaterialStripLabel.className = "embed-material-strip__label";

    embedMaterialStripValue = document.createElement("span");
    embedMaterialStripValue.className = "embed-material-strip__value";

    embedMaterialStrip.appendChild(embedMaterialStripLabel);
    embedMaterialStrip.appendChild(embedMaterialStripValue);

    if (onlineBoardBottomPlayer && onlineBoardBottomPlayer.parentElement === boardArea) {
      onlineBoardBottomPlayer.insertAdjacentElement("afterend", embedMaterialStrip);
    } else if (gameOverOverlay && gameOverOverlay.parentElement === boardArea) {
      boardArea.insertBefore(embedMaterialStrip, gameOverOverlay);
    } else {
      boardArea.appendChild(embedMaterialStrip);
    }
  }

  function appendEmbedMaterialPieceAssets(container, colorKey, pieceTypes) {
    (pieceTypes || []).slice(0, 6).forEach(function (pieceType) {
      const assetPath = getIChessPieceAssetPath(colorKey, pieceType);
      if (!assetPath) {
        return;
      }

      const image = document.createElement("img");
      image.className = "embed-material-strip__piece";
      image.alt = "";
      image.draggable = false;
      image.src = assetPath;
      container.appendChild(image);
    });
  }

  function updateEmbedMaterialStrip() {
    ensureEmbedMaterialStrip();

    if (!embedMaterialStrip || !embedMaterialStripLabel || !embedMaterialStripValue) {
      return;
    }

    const shouldShow = isEmbedMode() && currentMode !== "online";
    embedMaterialStrip.classList.toggle("hidden", !shouldShow);

    if (!shouldShow) {
      return;
    }

    const material = calculateMaterialAdvantage();
    const diff = material.diff;
    const whitePieces = material.whiteAdvantagePieces || [];
    const blackPieces = material.blackAdvantagePieces || [];
    const pieces = document.createElement("span");

    pieces.className = "embed-material-strip__pieces";
    embedMaterialStripLabel.textContent = t("embedMaterialTitle") + ":";
    embedMaterialStripValue.innerHTML = "";

    if (diff > 0) {
      embedMaterialStripValue.appendChild(document.createTextNode(t("materialWhite").replace("{value}", diff)));
      appendEmbedMaterialPieceAssets(pieces, "white", whitePieces);
    } else if (diff < 0) {
      embedMaterialStripValue.appendChild(document.createTextNode(t("materialBlack").replace("{value}", Math.abs(diff))));
      appendEmbedMaterialPieceAssets(pieces, "black", blackPieces);
    } else {
      embedMaterialStripValue.appendChild(document.createTextNode(t("materialEqual")));
      if (whitePieces.length) {
        appendEmbedMaterialPieceAssets(pieces, "white", whitePieces);
      }
      if (blackPieces.length) {
        appendEmbedMaterialPieceAssets(pieces, "black", blackPieces);
      }
    }

    if (pieces.childNodes.length) {
      embedMaterialStripValue.appendChild(pieces);
    }
  }

  function appendMaterialRow(target, sideLabel, scoreText, pieceTypes, colorKey) {
    const row = document.createElement("div");
    const side = document.createElement("span");
    const score = document.createElement("span");
    const detail = document.createElement("span");

    row.className = "material-detail-row";
    side.className = "material-detail-row__side";
    score.className = "material-detail-row__score";
    detail.className = "material-detail-row__pieces";

    side.textContent = sideLabel;
    score.textContent = scoreText;
    appendMaterialPieceAssets(detail, colorKey, pieceTypes);

    row.appendChild(side);
    row.appendChild(score);
    row.appendChild(detail);
    target.appendChild(row);
  }

  function updateMaterialAdvantage() {
    if (!materialAdvantageValue) {
      return;
    }
    renderMaterialAdvantage(materialAdvantageValue, calculateMaterialAdvantage());
    updateEmbedMaterialStrip();
  }

  function renderMaterialAdvantage(target, material, showBalance = false) {
    const diff = material.diff;
    const whitePieces = material.whiteAdvantagePieces || [];
    const blackPieces = material.blackAdvantagePieces || [];
    target.replaceChildren();

    if (diff > 0) {
      appendMaterialRow(target, t("white"), "+" + diff, whitePieces, "white");
      if (blackPieces.length) {
        appendMaterialRow(target, t("black"), "-" + diff, blackPieces, "black");
      }
    } else if (diff < 0) {
      appendMaterialRow(target, t("black"), "+" + Math.abs(diff), blackPieces, "black");
      if (whitePieces.length) {
        appendMaterialRow(target, t("white"), String(diff), whitePieces, "white");
      }
    } else {
      if (!showBalance && (whitePieces.length || blackPieces.length)) {
        if (whitePieces.length) {
          appendMaterialRow(target, t("white"), "0", whitePieces, "white");
        }
        if (blackPieces.length) {
          appendMaterialRow(target, t("black"), "0", blackPieces, "black");
        }
      } else {
        appendMaterialLine(target, t("materialEqual"));
      }
    }

  }

  function renderMoveHistory() {
    const history = isTurtle1Mode() ? turtleMoveHistory : game.history({ verbose: true });
    const locale = getCurrentNotationLocale();
    moveHistory.innerHTML = "";
    if (chess960Preview) return;

    for (let index = 0; index < history.length; index += 2) {
      const row = document.createElement("div");
      const moveNumber = document.createElement("span");
      const whiteMove = document.createElement("span");
      const blackMove = document.createElement("span");

      row.className = "history-row";
      moveNumber.className = "move-number";
      moveNumber.textContent = Math.floor(index / 2) + 1 + ".";
      whiteMove.className = "move-history-item";
      whiteMove.dataset.ply = String(index + 1);
      whiteMove.textContent = formatMoveSAN(history[index].san, locale);

      if (replayPly === index + 1) {
        whiteMove.classList.add("active");
      }

      whiteMove.addEventListener("click", function () {
        enterReplayMode(index + 1);
      });

      blackMove.className = "move-history-item";

      if (history[index + 1]) {
        blackMove.dataset.ply = String(index + 2);
        blackMove.textContent = formatMoveSAN(history[index + 1].san, locale);

        if (replayPly === index + 2) {
          blackMove.classList.add("active");
        }

        blackMove.addEventListener("click", function () {
          enterReplayMode(index + 2);
        });
      } else {
        blackMove.textContent = "";
      }

      row.appendChild(moveNumber);
      row.appendChild(whiteMove);
      row.appendChild(blackMove);
      moveHistory.appendChild(row);
    }

    if (moveHistoryScroll && !isReplayMode) {
      moveHistoryScroll.scrollTop = moveHistoryScroll.scrollHeight;
    }
  }

  function getCurrentNotationLocale() {
    return notationLocale === "VI" ? "VI" : "EN";
  }

  function formatMoveForNotation(san, locale) {
    const targetLocale = locale || getCurrentNotationLocale();
    if (targetLocale !== "VI") {
      return san;
    }

    const map = {
      K: "V",
      Q: "H",
      R: "X",
      B: "T",
      N: "M"
    };

    return san.replace(/[KQRBN]/g, function (letter) {
      return map[letter];
    });
  }

  function formatMoveSAN(san, locale) {
    return formatMoveForNotation(san, locale);
  }

  function buildMoveHistoryCopyText() {
    const text = buildMoveHistoryTextForLocale(getCurrentNotationLocale());
    if (isTurtle1Mode()) return captureRules.turtleRecord(text, turtleMoveHistory[0]?.fenBefore ?? game.fen());
    const info = isOnlineMode() && getOnlineGameOverInfoFromRoom(getOnlineRoomSnapshot());
    const result = info ? { winner: getWinnerColorFromGameOverInfo(info), state: info.winner ? "win" : "draw",
      reason: info.reasonKey === "drawAgreement" ? "draw-agreement" : info.reasonKey } : game.status?.();
    return extraRules.record(game.variantId, text, result, game.setup ?? game.initialFen?.());
  }

  function copyMoveHistoryToClipboard() {
    if (chess960Preview) return;
    const button = twinKingsActive ? twinKingsCopyHistoryButton : copyHistoryButton;
    const text = twinKingsActive ? twinKingsUi.copyMoves() : buildMoveHistoryCopyText();
    const onSuccess = function () {
      if (button) {
        button.textContent = "✓";
        setTimeout(function () {
          button.textContent = "📋";
        }, 1000);
      }
      showTemporaryStatus("copyMovesSuccess", {}, 1200);
    };
    const onFail = function (error) {
      console.warn("Copy move history failed:", error);
      if (typeof window.prompt === "function") {
        window.prompt(t("copyMoves"), text);
      } else {
        showTemporaryStatus("copyMovesFail", {}, 1400);
      }
    };

    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      navigator.clipboard.writeText(text).then(onSuccess).catch(onFail);
      return;
    }

    try {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.setAttribute("readonly", "readonly");
      textarea.style.position = "fixed";
      textarea.style.left = "-9999px";
      document.body.appendChild(textarea);
      textarea.select();
      if (document.execCommand && document.execCommand("copy")) {
        onSuccess();
      } else {
        onFail(new Error("execCommand copy failed"));
      }
      document.body.removeChild(textarea);
    } catch (error) {
      onFail(error);
    }
  }

  function playMoveSound(type) {
    const soundType = type === "check" ? "confirmation" : type || "move";
    playGameSound(soundType);
  }

  function preloadGameSounds() {
    if (typeof window.Audio !== "function") {
      return;
    }

    Object.keys(SOUND_ASSETS).forEach(function (type) {
      getGameSoundPlayer(type);
    });
  }

  function preloadAtomicSounds() {
    Object.keys(ATOMIC_SOUND_ASSETS).forEach(getGameSoundPlayer);
  }

  function getGameSoundPlayer(type) {
    const source = SOUND_ASSETS[type] || ATOMIC_SOUND_ASSETS[type] || SOUND_ASSETS.move;

    if (!source || typeof window.Audio !== "function") {
      return null;
    }

    if (!gameSoundPlayers[type]) {
      const player = new Audio(source);
      player.preload = "auto";
      if (ATOMIC_SOUND_ASSETS[type]) {
        player.addEventListener("error", function () {
          if (gameSoundPlayers[type] === player) delete gameSoundPlayers[type];
        }, { once: true });
      }
      gameSoundPlayers[type] = player;
    }

    return gameSoundPlayers[type];
  }

  function playGameSound(type) {
    if (!soundEnabled) {
      return;
    }

    if (ATOMIC_SOUND_ASSETS[type]) stopAtomicSounds();
    const player = getGameSoundPlayer(type);

    if (!player) {
      return;
    }

    try {
      player.currentTime = 0;
      const playPromise = player.play();

      if (playPromise && typeof playPromise.catch === "function") {
        playPromise.catch(function () {});
      }
    } catch (error) {
      // Missing files or autoplay policy should never interrupt the game.
    }
  }

  function shouldPlayUiClickSound(event) {
    const target = event.target;
    const button = target && typeof target.closest === "function" ? target.closest("button") : null;

    if (!button || button.disabled) {
      return false;
    }

    if (board && board.contains(button)) {
      return false;
    }

    if ((promotionPicker && promotionPicker.contains(button)) ||
        button.closest("#twinKingsBoard, #twinKingsPromotionChoices")) {
      return false;
    }

    return true;
  }

  function handleUiButtonClickSound(event) {
    if (shouldPlayUiClickSound(event)) {
      playGameSound("click");
    }
  }

  function flipBoard() {
    if (twinKingsActive) {
      twinKingsUi.flip();
      updateFlipButtonText();
      return;
    }
    boardFlipped = !boardFlipped;
    updateFlipButtonText();
    updateOnlineBoardPlayerLabels();
    renderBoard();
    scheduleSaveMainGameSession();
  }

  function extraLifeLabel(lives) {
    return language === "vi" ? lives + "/3 mạng" : lives + "/3 lives";
  }

  function renderBoard() {
    if (fourPlayerUi) {
      fourPlayerUi.render();
      return;
    }
    if (twinKingsActive && !chess960Preview) {
      twinKingsUi.render();
      return;
    }
    const displayGame = getDisplayGame();
    const placement = isReplayMode ? null : duckDraft;

    board.innerHTML = "";
    renderCoordinates();

    const checkedKingSquare = findCheckedKingSquare(displayGame);

    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        const square = document.createElement("div");
        const name = displaySquare(row, col);
        const piece = displayGame.get(name);

        square.className = "square " + squareColor(name);
        square.dataset.square = name;

        if (piece) {
          setPieceContent(square, piece);
          square.classList.add(piece.color === "w" ? "white-piece" : "black-piece");
        } else if (displayGame.duckSquare?.() === name) {
          setPieceContent(square, { type: "duck", color: "neutral" });
        }

        if (placement?.targets.includes(name)) {
          square.classList.add("duck-placement-target");
          square.tabIndex = placement.targets[0] === name ? 0 : -1;
          square.setAttribute("role", "button");
          square.setAttribute("aria-label", t("duckPlaceSquare", { square: name }));
          square.addEventListener("keydown", event => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              if (placeDuck(name)) renderBoard();
            } else if (event.key.startsWith("Arrow")) {
              event.preventDefault();
              const next = placement.targets.indexOf(name) + (event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : -1);
              const target = placement.targets.at(next % placement.targets.length);
              square.tabIndex = -1;
              const button = getSquareElement(target);
              button.tabIndex = 0;
              button.focus();
            }
          });
        }

        if (displayGame.variantId) {
          extraVisual.decorate(square, name, piece, displayGame, isReplayMode ? [] : extraMotion, extraLifeLabel);
        }

        if (!chess960Preview && (name === selectedSquare || name === premoveSource || name === onlinePremoveSource)) {
          square.classList.add("selected");
        }

        if (!chess960Preview && !isReplayMode && getLearningSettings().showLegalMoves && isLegalTarget(name)) {
          square.classList.add(piece ? "legal-capture" : "legal-move");
        }

        if (!chess960Preview && !isReplayMode && lastMove && (name === lastMove.from || name === lastMove.to)) {
          square.classList.add("last-move");
        }

        if (!chess960Preview && !isReplayMode && (isPremoveSquare(name) || isOnlinePremoveSquare(name))) {
          square.classList.add("premove");
        }

        if (isTurtle2Mode() && turtle2WarningKingSquare === name && !turtle2PenaltyGameOver) {
          square.classList.add("turtle2-king-warning-square");
        }

        if (isTurtle2Mode() && turtle2PenaltyKingSquare === name && turtle2PenaltyGameOver && !piece) {
          square.classList.add("turtle2-king-captured-square");
        }

        highlightCheckedKing(square, name, checkedKingSquare);

        square.addEventListener("click", function () {
          if (suppressNextClick) {
            if (DEBUG_CLICK_TO_MOVE) {
              console.log("[ClickMove] square click suppressed", name);
            }
            suppressNextClick = false;
            return;
          }

          if (DEBUG_CLICK_TO_MOVE) {
            console.log("[ClickMove] square click", name);
          }
          if (!placement && (!isDuckGame() || game.duckSquare() !== name)) clearAnnotations();
          handleSquareClick(name);
        });

        board.appendChild(square);
      }
    }

    updateStatus();
    updateOnlineBoardPlayerLabels();
    updateMaterialAdvantage();
    renderMoveHistory();
    updateReplayBanner();
    if ((isExtraBotMode() || isDuckGame()) && isDragging && dragGhostElement) hideOriginPiece();

    if (!isReplayMode && !chess960Preview) {
      resolveTurtle1CheckmateWithoutKingCaptureFallback();
      checkAndShowGameOver();
    }
    annotations.draw();

    console.log("board rendered");
  }

  function handleSquareClick(square) {
    if (DEBUG_CLICK_TO_MOVE) {
      console.log("[ClickMove] handleSquareClick", square, {
        selectedSquare: selectedSquare,
        isBotTurn: isBotTurn(),
        mode: modeSelect ? modeSelect.value : null
      });
    }

    if (isReplayMode || chess960Preview) {
      return;
    }
    if (isDuckGame() && game.duckSquare() === square) {
      if (soundEnabled && !pendingPromotion) duckAudio.play();
      return;
    }
    if (duckDraft) {
      if (placeDuck(square)) renderBoard();
      return;
    }

    const onlineMoveBlockReason = getOnlineLocalMoveBlockReason();
    if (onlineMoveBlockReason) {
      if (onlineMoveBlockReason === "onlineNotYourTurn") {
        if (onlinePremoveSource) {
          if (square === onlinePremoveSource || isOnlinePremoveSquare(square)) {
            clearOnlinePremove();
          } else if (canQueueOnlinePremoveFrom(square) && !isChess960RookTarget(onlinePremoveSource, square)) {
            onlinePremoveSource = square;
          } else {
            setOnlinePremove(onlinePremoveSource, square);
          }
          clearSelection();
          renderBoard();
          return;
        }

        if (isOnlinePremoveSquare(square)) {
          clearOnlinePremove();
          clearSelection();
          renderBoard();
          return;
        }

        if (canQueueOnlinePremoveFrom(square)) {
          onlinePremoveSource = square;
          selectedSquare = null;
          legalMoves = [];
          renderBoard();
          return;
        }
      }

      clearSelection();
      clearPremove();
      clearOnlinePremove();
      showTemporaryStatus(onlineMoveBlockReason, null, 1200);
      renderBoard();
      return;
    }

    if (getGameOverInfo(game).isGameOver && !isTurtle1CheckmateKingCapturePending()) {
      return;
    }

    const piece = game.get(square);

    const turtle1KingCaptureInfo = getTurtle1PendingKingCaptureInfo();
    const turtle1HumanKingCaptureTurn = turtle1KingCaptureInfo.pending && turtle1KingCaptureInfo.attackerColor === playerColor;

    if (pendingPromotion ||
      turtle1KingCaptureInfo.pending && !turtle1HumanKingCaptureTurn ||
      turtleGameOver ||
      turtle2PenaltyGameOver) {
      return;
    }

    if (isBotTurn() && !turtle1HumanKingCaptureTurn) {
      if (!isExtraBotMode() || isDuckGame()) return;
      if (isPremoveSquare(square) || square === premoveSource) clearPremove();
      else if (piece?.color === playerColor && !isChess960RookTarget(premoveSource, square)) {
        clearPremove();
        selectPremoveSource(square);
      } else if (premoveSource) setPremove(premoveSource, square);
      renderBoard();
      return;
    }

    if (premoveSource) {
      if (getCurrentMode() === "bot" || isTurtle3Mode() || isBee1Mode() || isBee2Mode() || isBee3Mode()) {
        clearPremove();
        renderBoard();
        return;
      }

      if (piece && piece.color !== game.turn()) {
        selectPremoveSource(square);
      } else {
        clearPremove();
      }

      renderBoard();
      return;
    }

    if (!selectedSquare) {
      if (!piece) {
        clearPremove();
        renderBoard();
        return;
      }

      if (piece.color === game.turn() || turtle1HumanKingCaptureTurn && piece.color === turtle1KingCaptureInfo.attackerColor) {
        selectSquare(square);
      }

      renderBoard();
      return;
    }

    if (isChess960RookTarget(selectedSquare, square) && isLegalTarget(square)) {
      makeMove({ from: selectedSquare, to: square });
      renderBoard();
      return;
    }

    if (piece && (piece.color === game.turn() || turtle1HumanKingCaptureTurn && piece.color === turtle1KingCaptureInfo.attackerColor)) {
      if (square === selectedSquare) {
        clearSelection();
      } else {
        selectSquare(square);
      }

      renderBoard();
      return;
    }

    if (isTurtle1Mode()) {
      if (turtle1KingCaptureInfo.pending && !isTurtle1KingCaptureMove(selectedSquare, square)) {
        clearSelection();
        renderBoard();
        return;
      }

      if (!getTurtlePseudoMovesFrom(selectedSquare).some(function (move) {
        return move.to === square;
      })) {
        clearSelection();
        renderBoard();
        return;
      }

      makeTurtleMove({
        from: selectedSquare,
        to: square
      });
      renderBoard();
      return;
    }

    if (!isLegalTarget(square)) {
      if (isTurtle2LeftKingAttempt(selectedSquare, square, "q")) {
        triggerTurtle2LeftKingWarning({
          from: selectedSquare,
          to: square,
          promotion: "q"
        });
        renderBoard();
        return;
      }

      clearSelection();
      clearPremove();
      clearOnlinePremove();
      renderBoard();
      return;
    }

    makeMove({
      from: selectedSquare,
      to: square
    });
    renderBoard();
  }

  function clearAnnotations() {
    annotations.clear();
  }

  function handleRightClickAnnotation(event) {
    event.preventDefault();
    if (!isExtraBotMode()) clearPremove();
    clearOnlinePremove();

    if (annotations.finish(squareFromEvent(event))) renderBoard();
  }

  function handleDragAndDrop(event) {
    if (isReplayMode) {
      releaseDragPointerCapture(event.pointerId);
      draggedPiece = null;
      dragFromSquare = null;
      pointerStart = null;
      isDragging = false;
      dragPointerId = null;
      removeDragGhost();
      return;
    }

    if (!dragFromSquare) {
      releaseDragPointerCapture(event.pointerId);
      dragPointerId = null;
      setDragPageSuppression(false);
      return;
    }

    const targetSquare = squareFromEvent(event);

    if (!isDragging) {
      draggedPiece = null;
      dragFromSquare = null;
      pointerStart = null;
      dragPointerId = null;
      setDragPageSuppression(false);
      return;
    }

    suppressNextClick = true;

    if (targetSquare) {
      const turtle1KingCaptureInfo = getTurtle1PendingKingCaptureInfo();
      const turtle1HumanKingCaptureTurn = turtle1KingCaptureInfo.pending && turtle1KingCaptureInfo.attackerColor === playerColor;
      if (draggedPiece.type === "duck") {
        placeDuck(targetSquare);
      } else if (draggedPiece.color === game.turn() || turtle1HumanKingCaptureTurn && draggedPiece.color === turtle1KingCaptureInfo.attackerColor) {
        makeMove({
          from: dragFromSquare,
          to: targetSquare
        });
      } else if (isExtraBotMode() && !isDuckGame() && isBotTurn() && draggedPiece.color === playerColor) {
        setPremove(dragFromSquare, targetSquare);
      } else if (isOnlineMode() && canQueueOnlinePremoveFrom(dragFromSquare)) {
        setOnlinePremove(dragFromSquare, targetSquare);
      }
    }

    draggedPiece = null;
    dragFromSquare = null;
    pointerStart = null;
    isDragging = false;
    dragPointerId = null;
    removeDragGhost();
    renderBoard();
  }

  function cancelExtraDragForRightClick(event) {
    if (event.button !== 2 || !(isExtraBotMode() || isDuckGame()) || !hasActiveDrag()) return;
    event.preventDefault();
    rightClickCanceledDrag = cancelActiveDrag();
    suppressNextClick = true;
    annotations.cancel();
  }

  // A mouse pressing a second button while dragging emits mousedown but no second pointerdown.
  board.addEventListener("mousedown", cancelExtraDragForRightClick);

  board.addEventListener("contextmenu", function (event) {
    if (hasActiveDrag()) {
      if (DEBUG_CLICK_TO_MOVE) {
        console.log("[ContextMenu] cancel drag path", {
          targetClass: event.target && event.target.className ? event.target.className : "",
          selectedSquare: selectedSquare
        });
      }
      event.preventDefault();
      rightClickCanceledDrag = cancelActiveDrag();
      return;
    }

    if (DEBUG_CLICK_TO_MOVE) {
      console.log("[ContextMenu] normal path", {
        targetClass: event.target && event.target.className ? event.target.className : "",
        selectedSquare: selectedSquare
      });
    }
    event.preventDefault();
  });

  board.addEventListener("pointerdown", function (event) {
    if (chess960Preview) return;
    if (isExtraBotMode() || isDuckGame()) {
      if (event.button === 0) suppressNextClick = false;
      if (event.button === 2 && !hasActiveDrag()) rightClickCanceledDrag = false;
    }
    if (isReplayMode) {
      if (event.button === 2) {
        const replaySquare = squareFromEvent(event);
        if (replaySquare) {
          event.preventDefault();
          clearPremove();
          annotations.start(replaySquare);
        }
      }
      return;
    }

    const square = squareFromEvent(event);
    if (DEBUG_CLICK_TO_MOVE) {
      console.log("[PointerDown]", {
        button: event.button,
        targetClass: event.target && event.target.className ? event.target.className : "",
        square: square,
        selectedSquare: selectedSquare
      });
    }

    if (event.button === 2) {
      const endedPosition = getGameOverInfo(game).isGameOver || turtleGameOver || turtle2PenaltyGameOver;
      if (isDragging || dragFromSquare || draggedPiece) {
        if (DEBUG_CLICK_TO_MOVE) {
          console.log("[PointerDown] preventDefault right-click cancel", square);
        }
        event.preventDefault();
        rightClickCanceledDrag = cancelActiveDrag();
        if (isExtraBotMode() || isDuckGame()) suppressNextClick = true;
        annotations.cancel();
        return;
      }

      if (!square || pendingPromotion || !endedPosition && isBotTurn() && !isExtraBotMode()) {
        return;
      }

      event.preventDefault();
      if (!isExtraBotMode()) clearPremove();
      annotations.start(square);
      return;
    }

    const turtle1KingCaptureInfo = getTurtle1PendingKingCaptureInfo();
    const turtle1HumanKingCaptureTurn = turtle1KingCaptureInfo.pending && turtle1KingCaptureInfo.attackerColor === playerColor;
    const endedPositionForMove = getGameOverInfo(game).isGameOver && !isTurtle1CheckmateKingCapturePending() || turtleGameOver || turtle2PenaltyGameOver;

    if (!square ||
      pendingPromotion ||
      endedPositionForMove ||
      turtle1KingCaptureInfo.pending && !turtle1HumanKingCaptureTurn ||
      isBotTurn() && !turtle1HumanKingCaptureTurn && !isExtraBotMode() ||
      turtleGameOver) {
      return;
    }

    if (event.button !== 0) {
      return;
    }

    if (duckDraft && square !== game.duckSquare() || isDuckGame() &&
        (isBotTurn() || !duckDraft && square === game.duckSquare())) return;
    if (!duckDraft) clearAnnotations();

    const piece = duckDraft ? { type: "duck", color: "neutral" } : game.get(square);

    if (!piece) {
      if (!isExtraBotMode() || !isBotTurn()) clearPremove();
      return;
    }

    if ((getCurrentMode() === "bot" || isTurtle1Mode() || isTurtle2Mode() || isTurtle3Mode() || isBee1Mode() || isBee2Mode() || isBee3Mode()) &&
      piece.type !== "duck" && piece.color !== playerColor &&
      !(turtle1HumanKingCaptureTurn && piece.color === turtle1KingCaptureInfo.attackerColor)) {
      return;
    }

    pointerStart = {
      x: event.clientX,
      y: event.clientY
    };
    draggedPiece = piece;
    dragFromSquare = square;
    isDragging = false;
    dragPointerId = event.pointerId;

  });

  board.addEventListener("pointermove", function (event) {
    if (isReplayMode) {
      return;
    }

    if (!dragFromSquare || !pointerStart) {
      return;
    }

    const dx = event.clientX - pointerStart.x;
    const dy = event.clientY - pointerStart.y;

    if (!isDragging && Math.sqrt(dx * dx + dy * dy) > 6) {
      isDragging = true;
      if (board.setPointerCapture) {
        if (DEBUG_CLICK_TO_MOVE) {
          console.log("[PointerMove] setPointerCapture", {
            square: dragFromSquare,
            pointerId: event.pointerId
          });
        }
        try {
          board.setPointerCapture(event.pointerId);
        } catch (error) {
          // Some browsers can reject capture for interrupted pointers.
        }
      }
      createDragGhost(event);
    }

    if (isDragging) {
      if (DEBUG_CLICK_TO_MOVE) {
        console.log("[PointerMove] preventDefault dragging", {
          from: dragFromSquare
        });
      }
      event.preventDefault();
      updateDragGhostPosition(event);
    }
  });

  board.addEventListener("dragstart", function (event) {
    event.preventDefault();
  });

  board.addEventListener("pointerup", function (event) {
    if (DEBUG_CLICK_TO_MOVE) {
      console.log("[PointerUp]", {
        button: event.button,
        targetClass: event.target && event.target.className ? event.target.className : "",
        selectedSquare: selectedSquare,
        dragFromSquare: dragFromSquare,
        isDragging: isDragging
      });
    }
    if (event.button === 2) {
      if (rightClickCanceledDrag) {
        rightClickCanceledDrag = false;

        releaseDragPointerCapture(event.pointerId);

        return;
      }

      handleRightClickAnnotation(event);
      return;
    }

    if (event.button === 0) {
      handleDragAndDrop(event);
    }

    releaseDragPointerCapture(event.pointerId);
  });

  board.addEventListener("pointercancel", function (event) {
    releaseDragPointerCapture(event.pointerId);
    cancelActiveDrag();
  });

  board.addEventListener("lostpointercapture", function (event) {
    if (dragPointerId === event.pointerId && hasActiveDrag()) {
      cancelActiveDrag();
    }
  });

  window.addEventListener("pointerup", function (event) {
    if (!hasActiveDrag() || event.pointerId !== dragPointerId || board.contains(event.target)) {
      return;
    }

    if (isDragging && event.button === 0) {
      handleDragAndDrop(event);
    } else {
      cancelActiveDrag();
    }
  });

  window.addEventListener("blur", function () {
    cancelActiveDrag();
  });

  window.addEventListener("pagehide", () => {
    duckAudio.stop();
    stopAtomicSounds();
    if (duckReminderTimer !== null) {
      clearDuckReminder();
      updateStatus();
    }
  });

  document.addEventListener("visibilitychange", function () {
    if (document.hidden) {
      cancelActiveDrag();
    }
  });

  window.addEventListener("resize", function () {
    fitAppTitleToOneLine();
    if (twinKingsActive) twinKingsUi.drawAnnotations();
    else annotations.draw();
    repositionPromotionPicker();
  });

  document.addEventListener("keydown", function (event) {
    if (isOnlineRoomModalOpen() && onlineTimeEditModal?.classList.contains("hidden")) {
      if (event.key === "Escape") {
        event.preventDefault();
        closeOnlineRoomModal();
        return;
      }
      if (event.key === "Tab") {
        const controls = [...onlineRoomModal.querySelectorAll("button:not(:disabled), input:not(:disabled), select:not(:disabled)")]
          .filter(control => control.getClientRects().length && !control.closest("[hidden],.hidden"));
        const edge = event.shiftKey ? controls[0] : controls.at(-1);
        if (controls.length && (!onlineRoomModal.contains(document.activeElement) || edge === document.activeElement)) {
          event.preventDefault();
          (event.shiftKey ? controls.at(-1) : controls[0]).focus();
        }
        return;
      }
    }
    if (threePlayerPreview && document.querySelector("dialog[open]")) return;
    if (event.key === "Escape") {
      if (twinKingsActive) {
        closeSettingsPopover();
        twinKingsUi.clearInput();
        twinKingsUi.render();
        return;
      }
      if (onlineTimeEditModal && !onlineTimeEditModal.classList.contains("hidden")) {
        closeOnlineRoomTimeEditor();
        return;
      }
      closeGameHistoryModal();
      closeSettingsPopover();
      hidePromotionPicker();
      if (cancelDuckDraft()) return;
      cancelActiveDrag();
      clearPremove();
      clearOnlinePremove();
      clearSelection();
      renderBoard();
    }
  });

  function unlockExtraSound(event) {
    if (event.isTrusted && game.variantId === "three-check" && soundEnabled) extraCheckSound.unlock();
  }
  board.addEventListener("pointerup", unlockExtraSound, true);
  document.addEventListener("click", unlockExtraSound, true);
  document.addEventListener("click", handleUiButtonClickSound, true);

  onlineTakebackAccept.addEventListener("click", function () { const o = getLiveOnlineOffer(getOnlineRoomSnapshot(), "takeback"); if (o) submitOnlineOfferAction(function () { return getOnlineRoomAdapter().acceptUndo(o.id); }); });
  onlineTakebackDecline.addEventListener("click", function () { const o = getLiveOnlineOffer(getOnlineRoomSnapshot(), "takeback"); if (o) submitOnlineOfferAction(function () { return getOnlineRoomAdapter().declineUndo(o.id); }); });
  onlineTakebackCancel.addEventListener("click", function () { const o = getLiveOnlineOffer(getOnlineRoomSnapshot(), "takeback"); if (o) submitOnlineOfferAction(function () { return getOnlineRoomAdapter().cancelUndo(o.id); }); });
  onlineDrawCancel.addEventListener("click", function () { submitOnlineOfferAction(function () { return getOnlineRoomAdapter().cancelDrawOffer(); }); });

  onlineBackendRetry.addEventListener("click", retryOnlineBackendConnection);

  undoButton.addEventListener("click", function () {
    if (chess960Preview) return;
    if (cancelDuckDraft()) return;
    if (twinKingsActive) {
      twinKingsUi.undo();
      return;
    }
    if (isOnlineMode()) {
      handleOnlineUndoMock();
      return;
    }

    undoMove();
  });
  redoButton.addEventListener("click", function () {
    if (chess960Preview) return;
    if (twinKingsActive) twinKingsUi.redo();
    else redoMove();
  });
  flipButton.addEventListener("click", flipBoard);
  applySettingsButton.addEventListener("click", applySelectedGame);
  chessTypeSelect.addEventListener("change", changeChessType);
  variantSelect.addEventListener("change", changeChessType);
  chess960SetupMode.addEventListener("change", () => updateChess960Position(chess960SetupMode.value));
  chess960Shuffle.addEventListener("click", () => updateChess960Position(chess960SetupMode.value));
  const applyChess960Id = () => updateChess960Position(chess960SetupMode.value, chess960Id.value);
  chess960ApplyId.addEventListener("click", applyChess960Id);
  chess960Id.addEventListener("keydown", event => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    applyChess960Id();
  });
  chess960Id.addEventListener("input", () => {
    if (!chess960IdMessage) return;
    chess960IdMessage = null;
    renderChess960Setup();
  });
  chess960Phone.addEventListener("change", renderChess960Setup);
  document.getElementById("onlineChess960SetupButton").addEventListener("click", () => {
    closeOnlineRoomModal();
    (chess960SetupMode.disabled ? document.getElementById("chess960Position") : chess960SetupMode).focus();
  });
  document.getElementById("chess960BackRoom").addEventListener("click", openOnlineRoomModal);
  twinModeSelect.addEventListener("change", changeChessType);
  twinColorSelect.addEventListener("change", changeChessType);
  modeSelect.addEventListener("change", function () {
    if (isInOnlineRoom()) {
      modeSelect.value = "online";
      showTemporaryStatus("onlineRoomModeGuard", null, 1800);
      setApplySettingsPending(false);
      updateModeControls();
      return;
    }

    standardSettingsPending = true;
    setApplySettingsPending(true);
    updateModeControls();
  });
  playerColorSelect.addEventListener("change", function () {
    standardSettingsPending = true;
    setApplySettingsPending(true);
  });
  botDifficultySelect.addEventListener("change", function () {
    standardSettingsPending = true;
    setApplySettingsPending(true);
  });

  notationButton.addEventListener("click", function () {
    notationLocale = notationLocale === "EN" ? "VI" : "EN";
    notationButton.textContent = t("notation", { locale: notationLocale });
    renderMoveHistory();
    scheduleSaveMainGameSession();
  });

  languageButton.addEventListener("click", function () {
    setLanguage(language === "vi" ? "en" : "vi");
    scheduleSaveMainGameSession();
  });

  themeButton.addEventListener("click", function () {
    setTheme(theme === "dark" ? "light" : "dark");
    scheduleSaveMainGameSession();
  });

  soundButton.addEventListener("click", function () {
    soundEnabled = !soundEnabled;
    if (!soundEnabled) {
      extraCheckSound.stop();
      duckAudio.stop();
      stopAtomicSounds();
      if (duckReminderTimer !== null) {
        clearDuckReminder();
        updateStatus();
      }
    }
    else if (game.variantId === "three-check") extraCheckSound.unlock();
    else if (game.variantId === "atomic") preloadAtomicSounds();
    updateIconControls();
    if (twinKingsActive) twinKingsUi.savePreferences();
    scheduleSaveMainGameSession();
  });

  legalMovesButton.addEventListener("click", function () {
    if (isTurtle1Mode() || isTurtle2Mode()) {
      turtle3LegalMovesEnabled = false;
    } else if (isTurtle3Mode() || isBee1Mode() || isBee2Mode() || isBee3Mode()) {
      turtle3LegalMovesEnabled = !turtle3LegalMovesEnabled;
    } else {
      legalMovesEnabled = !legalMovesEnabled;
    }

    updateLegalMovesButtonText();
    renderBoard();
    if (twinKingsActive) twinKingsUi.savePreferences();
    scheduleSaveMainGameSession();
  });

  if (premoveButton) {
    premoveButton.addEventListener("click", function () {
      onlinePremoveEnabled = !onlinePremoveEnabled;
      if (!onlinePremoveEnabled) {
        clearOnlinePremove();
        renderBoard();
      }
      saveOnlinePremovePreference();
      updateIconControls();
    });
  }

  if (copyHistoryButton) {
    copyHistoryButton.addEventListener("click", copyMoveHistoryToClipboard);
  }
  twinKingsCopyHistoryButton.addEventListener("click", copyMoveHistoryToClipboard);

  if (gameHistoryButton) {
    gameHistoryButton.addEventListener("click", openGameHistoryModal);
  }

  if (gameHistoryProfileSelect) {
    gameHistoryProfileSelect.addEventListener("change", function () {
      if (gameHistoryProfileSelect.value && gameHistoryProfileSelect.value !== "all") {
        setCurrentProfileId(gameHistoryProfileSelect.value);
      }
      updateProfileActionButtons();
      renderGameHistoryModal();
    });
  }

  if (addProfileButton) {
    addProfileButton.addEventListener("click", addPlayerProfile);
  }

  if (renameProfileButton) {
    renameProfileButton.addEventListener("click", renameSelectedProfile);
  }

  if (deleteProfileButton) {
    deleteProfileButton.addEventListener("click", deleteSelectedProfile);
  }

  if (gameHistoryCloseButton) {
    gameHistoryCloseButton.addEventListener("click", closeGameHistoryModal);
  }

  if (gameHistoryClearAllButton) {
    gameHistoryClearAllButton.addEventListener("click", clearAllGameHistory);
  }

  if (gameHistoryModal) {
    gameHistoryModal.addEventListener("click", function (event) {
      if (event.target === gameHistoryModal) {
        closeGameHistoryModal();
      }
    });
  }

  if (onlineTableInfoButton) {
    onlineTableInfoButton.addEventListener("click", openOnlineRoomModal);
  }

  if (onlineCreateRoomButton) {
    onlineCreateRoomButton.addEventListener("click", createOnlineRoomFromEntry);
  }
  [onlineTimePresetSelect, onlineCustomTypeSelect, onlineMainTimeSlider, onlineBonusTimeSlider, onlineDelayTimeSlider].forEach(function (control) {
    if (control) {
      control.addEventListener("input", updateOnlineTimeControlUI);
      control.addEventListener("change", updateOnlineTimeControlUI);
    }
  });
  [onlineRoomTimePresetSelect, onlineRoomCustomTypeSelect, onlineRoomMainTimeSlider, onlineRoomBonusTimeSlider, onlineRoomDelayTimeSlider].forEach(function (control) {
    if (control) {
      control.addEventListener("input", handleOnlineRoomTimeControlDraftInput);
      control.addEventListener("change", handleOnlineRoomTimeControlDraftInput);
    }
  });
  if (onlineRoomTimeEditButton) {
    onlineRoomTimeEditButton.addEventListener("click", toggleOnlineRoomTimeEditor);
  }
  if (onlineRoomTimeApplyButton) {
    onlineRoomTimeApplyButton.addEventListener("click", handleOnlineRoomTimeControlApply);
  }
  if (onlineRoomTimeCancelButton) {
    onlineRoomTimeCancelButton.addEventListener("click", closeOnlineRoomTimeEditor);
  }
  if (onlineTimeEditHeaderCloseButton) {
    onlineTimeEditHeaderCloseButton.addEventListener("click", closeOnlineRoomTimeEditor);
  }
  if (onlineTimeProposalAcceptButton) {
    onlineTimeProposalAcceptButton.addEventListener("click", handleOnlineTimeProposalAccept);
  }
  if (onlineTimeProposalDeclineButton) {
    onlineTimeProposalDeclineButton.addEventListener("click", handleOnlineTimeProposalDecline);
  }

  if (onlineShowJoinButton) {
    onlineShowJoinButton.addEventListener("click", showOnlineJoinPanel);
  }

  if (onlineJoinCodeInput) {
    onlineJoinCodeInput.addEventListener("input", handleOnlineJoinCodeInput);
    onlineJoinCodeInput.addEventListener("keydown", function (event) {
      if (event.key === "Enter") {
        event.preventDefault();
        routeOnlineRoomFromEntry();
      }
    });
  }

  document.querySelectorAll("[data-online-digit]").forEach(function (button) {
    button.addEventListener("click", function () {
      appendOnlineJoinDigit(button.getAttribute("data-online-digit"));
    });
  });

  if (onlinePasteCodeButton) {
    onlinePasteCodeButton.addEventListener("click", pasteOnlineJoinCode);
  }

  if (onlineDeleteDigitButton) {
    onlineDeleteDigitButton.addEventListener("click", deleteOnlineJoinDigit);
  }

  if (onlineClearCodeButton) {
    onlineClearCodeButton.addEventListener("click", clearOnlineJoinCode);
  }

  if (onlineJoinRoomButton) {
    onlineJoinRoomButton.addEventListener("click", routeOnlineRoomFromEntry);
  }

  if (onlineJoinBackButton) {
    onlineJoinBackButton.addEventListener("click", hideOnlineJoinPanel);
  }

  if (onlineResignButton) {
    onlineResignButton.addEventListener("click", handleOnlineResignMock);
  }

  if (onlineDrawButton) {
    onlineDrawButton.addEventListener("click", handleOnlineDrawMock);
  }

  if (onlineDrawAcceptButton) {
    onlineDrawAcceptButton.addEventListener("click", acceptOnlineDrawOffer);
  }

  if (onlineDrawDeclineButton) {
    onlineDrawDeclineButton.addEventListener("click", declineOnlineDrawOffer);
  }

  if (onlineRematchAcceptButton) {
    onlineRematchAcceptButton.addEventListener("click", acceptOnlineRematchOffer);
  }

  if (onlineRematchDeclineButton) {
    onlineRematchDeclineButton.addEventListener("click", declineOnlineRematchOffer);
  }

  if (onlineLeaveButton) {
    onlineLeaveButton.addEventListener("click", leaveOnlineMockRoom);
  }

  if (onlineCopyCodeButton) {
    onlineCopyCodeButton.addEventListener("click", copyOnlineRoomCode);
  }

  if (onlineInviteLinkButton) {
    onlineInviteLinkButton.addEventListener("click", copyOnlineInviteLink);
  }

  if (onlineReadyButton) {
    onlineReadyButton.addEventListener("click", markOnlineReady);
  }

  if (onlineRoomCloseButton) {
    onlineRoomCloseButton.addEventListener("click", closeOnlineRoomModal);
  }

  if (onlineRoomHeaderCloseButton) {
    onlineRoomHeaderCloseButton.addEventListener("click", closeOnlineRoomModal);
  }

  if (onlineSwitchSeatButton) {
    onlineSwitchSeatButton.addEventListener("click", switchOnlineSeat);
  }

  if (onlineModalLeaveButton) {
    onlineModalLeaveButton.addEventListener("click", leaveOnlineMockRoom);
  }

  if (clearSavedMainGameButton) {
    clearSavedMainGameButton.addEventListener("click", clearSavedMainGameSession);
  }

  resetButton.addEventListener("click", function () {
    if (chess960Preview) return;
    if (game.variantId === "chess960" && !isOnlineMode() && !twinKingsActive) {
      restartChess960();
      return;
    }
    if (twinKingsActive) {
      twinKingsUi.restart();
      updateFlipButtonText();
      return;
    }
    if (!archiveMainGame()) return;
    cancelPendingBee3Move();
    game.reset();
    exitReplayMode(true);
    hideGameOverOverlay();
    resetInteractionState();
    clearLearningState();
    renderBoard();
    scheduleBotMove();
    scheduleSaveMainGameSession();
  });

  if (newGameOverlayButton) {
    newGameOverlayButton.addEventListener("click", function () {
      const room = getOnlineRoomSnapshot();
      if (isOnlineMode() && room && room.backend === "supabase" && room.status === "finished") {
        if (!archiveMainGame(room)) return;
        requestOnlineRematch();
        return;
      }
      if (game.variantId === "chess960" && !isOnlineMode()) {
        restartChess960();
        return;
      }

      if (!archiveMainGame(room)) return;
      cancelPendingBee3Move();
      game.reset();
      exitReplayMode(true);
      hideGameOverOverlay();
      resetInteractionState();
      clearLearningState();
      renderBoard();
      scheduleBotMove();
      scheduleSaveMainGameSession();
    });
  }

  if (reviewGameButton) {
    reviewGameButton.addEventListener("click", function () {
      gameOverReviewDismissed = true;
      hideGameOverOverlay();
      enterReplayMode(getReplaySourceHistory().length);
    });
  }

  if (returnToCurrentButton) {
    returnToCurrentButton.addEventListener("click", function () {
      exitReplayMode();
    });
  }

  configureMainModeOptions();
  if (extraOnlineConfig?.enabled) ensureOption(twinModeSelect, "online");
  configurePlayerColorOptions();
  createSettingsPopoverControls();
  createBoardThemeControls();
  createCustomBackgroundControls();
  preloadGameSounds();
  applyEmbedMode();
  applyTheme();
  if (loadCustomBackgroundPreference()) {
    loadCustomBackgroundBlob().then(function (blob) {
      if (blob) {
        applyCustomBackgroundFromBlob(blob);
      } else {
        clearCustomBackground({ silent: true });
      }
    }).catch(function () {
      applyCustomBackground("");
    });
  } else {
    applyCustomBackground("");
  }
  applyBoardTheme(boardTheme);
  applyPieceTheme(pieceTheme);
  updateLanguageUI();
  function restoreLegacyPage() {
    const restoredMainGameSession = restoreMainGameSession();
    const twinRemembered = twinOnlineUi?.remembered();
    const handledInviteRoom = !twinRemembered && handleOnlineInviteRoomParam();
    const handledStoredOnlineRoom = !twinRemembered && !handledInviteRoom && handleOnlineStoredRoomRestore();
    if (!handledInviteRoom && !handledStoredOnlineRoom && !restoredMainGameSession) {
      renderBoard();
      scheduleSaveMainGameSession();
    }
  }

  async function restoreSelectedGame() {
    if (fourPlayerQa && fourInvite && await startFourPlayer(true)) return;
    if (fourPlayerRemembered() && !twinOnlineUi?.remembered() && !getInviteRoomCodeFromUrl() &&
        !(getSavedOnlineRestoreRoomCode() && isSupabaseInviteAutoJoinAvailable()) &&
        await startFourPlayer(true)) return;
    if (!getInviteRoomCodeFromUrl() && !twinOnlineUi?.remembered() &&
        !(getSavedOnlineRestoreRoomCode() && isSupabaseInviteAutoJoinAvailable())) {
      let variant;
      try { variant = localStorage.getItem(EXTRA_ACTIVE_KEY); } catch {}
      if (extraRules.isVariant(variant) && restoreMainGameSession(variant)) return;
      rememberExtraGame(null);
    }
    let resumeTwinKings = false;
    try {
      resumeTwinKings = localStorage.getItem("ichessVariants.twin-kings.session.v1") !== null;
    } catch {
      // The standard restore path handles unavailable storage.
    }
    if (!resumeTwinKings || getInviteRoomCodeFromUrl() ||
        (getSavedOnlineRestoreRoomCode() && isSupabaseInviteAutoJoinAvailable())) {
      restoreLegacyPage();
      return;
    }

    variantLoading = true;
    variantRestoring = true;
    board.inert = true;
    updateModeControls();
    const request = ++variantRequest;
    try {
      const module = await import("./variants/twin-kings/offline-controller.mjs?v=4pc-r3");
      if (request !== variantRequest) return;
      const session = module.restoreSession(localStorage);
      if (session) {
        chessTypeSelect.value = "variants";
        activateTwinKings(module, session, false);
      }
    } catch {
      if (request === variantRequest) reportVariant("restore");
    } finally {
      variantRestoring = false;
      if (request === variantRequest) variantLoading = false;
      if (!twinKingsActive && !variantLoading && request === variantRequest) {
        board.inert = false;
        restoreLegacyPage();
      }
      updateModeControls();
    }
  }
  async function restoreWithOnline() {
    if (window.IChessTwinOnlineConfig?.enabled) {
      try {
        await loadTwinOnline();
      } catch {
        reportVariant("load");
      }
    }
    try {
      const remembered = twinOnlineUi?.remembered();
      if (await restoreExtraOnline()) return;
      await restoreSelectedGame();
      if (fourPlayerUi) return;
      await twinOnlineUi?.restore();
      if (remembered && !twinOnlineUi.hasSeat() && !twinOnlineUi.remembered() && !twinKingsActive) {
        restoreLegacyPage();
      }
    } catch {
      reportVariant("load");
    }
  }
  window.addEventListener("pagehide", () => { if ((game.variantId || isTurtle1Mode()) && !isOnlineMode()) saveMainGameSession(); });
  if (threePlayerPreview) {
    const statusRow = document.createElement("div");
    statusRow.className = "three-player-status-row";
    threePlayerBadge = document.createElement("span");
    threePlayerBadge.id = "appVariantBadge";
    threePlayerBadge.className = "three-player-variant-badge";
    status.before(statusRow);
    statusRow.append(status, threePlayerBadge);
    updateAppHeaderTitle();
    const exitUrl = new URL(location.href);
    exitUrl.searchParams.delete("3pc");
    exitUrl.searchParams.delete("play");
    exitUrl.searchParams.delete("fixture");
    const onlineConfig = threePlayerConfig?.endpoint ? threePlayerConfig : null;
    const online = onlineConfig && fourParams.get("online") === "1";
    const onlineRealtime = online && onlineConfig.realtimeUrl && onlineConfig.key && window.supabase?.createClient ?
      window.supabase.createClient(onlineConfig.realtimeUrl, onlineConfig.key, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
      }) : null;
    exitUrl.searchParams.delete("online");
    exitUrl.searchParams.delete("room");
    exitUrl.searchParams.delete("seats");
    const playLocal = !online && (threePlayerReleased || fourParams.get("play") === "1");
    const switchUrl = new URL(location.href);
    switchUrl.searchParams.delete("online");
    switchUrl.searchParams.delete("room");
    if (playLocal) switchUrl.searchParams.delete("play");
    else switchUrl.searchParams.set("play", "1");
    const onlineUrl = new URL(location.href);
    onlineUrl.searchParams.set("online", "1");
    onlineUrl.searchParams.delete("play");
    onlineUrl.searchParams.delete("fixture");
    import("./variants/three-player/preview.mjs").then(({ openPreview }) => openPreview({
      boardArea, sidePanel, status, boardTheme, language,
      showLegalMoves: readThreePlayerMovePreference(),
      setLanguage, setBoardTheme: applyBoardTheme, assetPath: getIChessPieceAssetPath, exitUrl,
      playLocal, switchUrl, fixtureName: threePlayerReleased ? null : fourParams.get("fixture"),
      released: threePlayerReleased, humanSeats: fourParams.get("seats") === "human",
      online, onlineConfig: onlineConfig && { ...onlineConfig, realtime: onlineRealtime },
      onlineUrl, roomCode: fourParams.get("room"),
      playOnlineSound: playMoveSound, soundEnabled: () => soundEnabled,
      setOnlineSound(enabled) {
        soundEnabled = enabled;
        if (!enabled) Object.values(gameSoundPlayers).forEach(player => player.pause());
        updateIconControls();
      }
    })).catch(error => {
      console.error("3PC preview failed to load", error);
      status.textContent = "Chưa mở được bản xem trước Cờ vua 3 người.";
      const back = document.createElement("a");
      back.href = exitUrl;
      back.textContent = "Về bàn iChess";
      status.after(back);
    });
  } else {
    restoreWithOnline();
  }
});
