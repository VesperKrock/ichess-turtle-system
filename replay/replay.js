(function (root) {
  "use strict";

  const VI_TO_EN = { M: "N", T: "B", X: "R", H: "Q", V: "K" };
  const EN_TO_VI = { N: "M", B: "T", R: "X", Q: "H", K: "V" };
  const ANNOTATIONS = ["!!", "!?", "?!", "??", "!", "?"];
  const RESULTS = new Set(["1-0", "0-1", "1/2-1/2", "*"]);
  const REPLAY_STORAGE_KEY = "ichessReplayReview.v1";
  const REPLAY_STORAGE_VERSION = 1;
  const REPLAY_HISTORY_HANDOFF_KEY = "ichessReplayHandoff.v1";
  const PIECE_ASSET_BASE = "../assets/pieces/ichess/png";
  const PIECE_ASSETS = {
    wk: "white-king.png",
    wq: "white-queen.png",
    wr: "white-rook.png",
    wb: "white-bishop.png",
    wn: "white-knight.png",
    wp: "white-pawn.png",
    bk: "black-king.png",
    bq: "black-queen.png",
    br: "black-rook.png",
    bb: "black-bishop.png",
    bn: "black-knight.png",
    bp: "black-pawn.png"
  };
  const PIECE_VALUES = {
    p: 1,
    n: 3,
    b: 3,
    r: 5,
    q: 9,
    k: 0
  };
  const INITIAL_MATERIAL_COUNTS = {
    p: 8,
    n: 2,
    b: 2,
    r: 2,
    q: 1
  };
  const MATERIAL_PIECE_ORDER = ["q", "r", "b", "n", "p"];
  const TEXT = {
    vi: {
      documentTitle: "Phân tích ván",
      pageTitle: "Phân tích ván",
      pageSubtitle: "Dán biên bản, tua từng nước và chấm thủ công.",
      homeLink: "Về trang chính",
      languageButton: "Ngôn ngữ: VI",
      languageButtonMobile: "VI",
      inputTitle: "Nhập biên bản",
      showInput: "Hiện nhập biên bản",
      hideInput: "Ẩn nhập biên bản",
      inputNotationLabel: "Ký hiệu đầu vào",
      outputNotationLabel: "Ký hiệu xuất ra",
      loadGameButton: "Tải ván",
      clearButton: "Xóa",
      boardTitle: "Bàn cờ",
      moveListTitle: "Biên bản",
      annotationTitle: "Đánh giá nước hiện tại",
      copyAnnotatedButton: "Copy biên bản đã chấm",
      firstMoveButton: "\u23ee Về đầu",
      prevMoveButton: "\u25c0 Lùi",
      nextMoveButton: "\u25b6 Tiến",
      lastMoveButton: "\u23ed Về cuối",
      boardTheme: "Bàn cờ: {theme}",
      boardThemeMobile: "Bàn cờ",
      homeLinkMobile: "Trang chính",
      firstMoveButtonMobile: "\u23ee Đầu",
      prevMoveButtonMobile: "\u25c0 Lùi",
      nextMoveButtonMobile: "\u25b6 Tiến",
      lastMoveButtonMobile: "\u23ed Cuối",
      moveZero: "Nước 0 / {total}",
      moveStatus: "Nước {ply} / {total} - Sau {moveNumber}{dots} {move}",
      materialEqual: "Cân bằng",
      materialWhite: "Trắng +{value}",
      materialBlack: "Đen +{value}",
      annotating: "Đang chấm: {moveNumber}{dots} {move}",
      selectMove: "Chọn một nước để chấm.",
      loadedGame: "Đã tải {count} half-move. Ký hiệu nhận diện: {locale}.",
      invalidMove: "Không đọc được nước thứ {index} ({moveNumber}. {side}): {token}",
      white: "Trắng",
      black: "Đen",
      noMoveToAnnotate: "Chưa có nước nào để chấm.",
      annotationSet: "Đã chấm nước: {annotation}",
      annotationCleared: "Đã xóa đánh giá.",
      copied: "Đã copy biên bản.",
      copyFailed: "Không copy được. Hãy copy thủ công từ ô hiện ra.",
      copyPrompt: "Copy biên bản",
      noMovesToCopy: "Chưa có biên bản để copy.",
      chessLoadError: "Không tải được chess.js.",
      annotations: {
        "!!": "!! Tuyệt hay",
        "!": "! Tốt",
        "!?": "!? Thú vị",
        "?!": "?! Nghi vấn",
        "?": "? Sai lầm",
        "??": "?? Sai lầm lớn",
        "": "Xóa đánh giá"
      }
    },
    en: {
      documentTitle: "Game Review",
      pageTitle: "Game Review",
      pageSubtitle: "Paste moves, replay, and annotate.",
      homeLink: "Back to main",
      languageButton: "Language: EN",
      languageButtonMobile: "EN",
      inputTitle: "Paste moves",
      showInput: "Show input",
      hideInput: "Hide input",
      inputNotationLabel: "Input notation",
      outputNotationLabel: "Output notation",
      loadGameButton: "Load game",
      clearButton: "Clear",
      boardTitle: "Board",
      moveListTitle: "Move list",
      annotationTitle: "Current move rating",
      copyAnnotatedButton: "Copy annotated moves",
      clearSavedReviewButton: "Clear saved review",
      commentLabel: "Move comment",
      commentPlaceholder: "Example: This move develops a piece and controls the center.",
      commentDisabledPlaceholder: "Select a move to comment.",
      copyWithCommentsButton: "Copy with comments",
      firstMoveButton: "\u23ee Start",
      prevMoveButton: "\u25c0 Back",
      nextMoveButton: "\u25b6 Next",
      lastMoveButton: "\u23ed End",
      boardTheme: "Board: {theme}",
      boardThemeMobile: "Board",
      homeLinkMobile: "Main",
      firstMoveButtonMobile: "\u23ee Start",
      prevMoveButtonMobile: "\u25c0 Back",
      nextMoveButtonMobile: "\u25b6 Next",
      lastMoveButtonMobile: "\u23ed End",
      moveZero: "Move 0 / {total}",
      moveStatus: "Move {ply} / {total} - After {moveNumber}{dots} {move}",
      materialEqual: "Equal",
      materialWhite: "White +{value}",
      materialBlack: "Black +{value}",
      annotating: "Annotating: {moveNumber}{dots} {move}",
      selectMove: "Select a move to annotate.",
      loadedGame: "Loaded {count} half-moves. Detected notation: {locale}.",
      invalidMove: "Could not read move {index} ({moveNumber}. {side}): {token}",
      white: "White",
      black: "Black",
      noMoveToAnnotate: "Select a move before annotating.",
      annotationSet: "Annotated move: {annotation}",
      annotationCleared: "Annotation cleared.",
      copied: "Copied annotated moves.",
      copiedWithComments: "Copied moves with comments.",
      savedReviewCleared: "Saved review cleared.",
      savedReviewRestored: "Restored saved review.",
      savedReviewRestoreFailed: "Could not restore saved review.",
      hasComment: "This move has a comment",
      unmatchedComment: "Could not match comment to move.",
      copyFailed: "Copy failed. Please copy manually from the prompt.",
      copyPrompt: "Copy moves",
      noMovesToCopy: "No moves to copy.",
      chessLoadError: "Could not load chess.js.",
      annotations: {
        "!!": "!! Brilliant",
        "!": "! Good",
        "!?": "!? Interesting",
        "?!": "?! Inaccuracy",
        "?": "? Mistake",
        "??": "?? Blunder",
        "": "Clear annotation"
      }
    }
  };
  const EXTRA_TEXT = {
    vi: {
      commentLabel: "Nhận xét nước này",
      commentPlaceholder: "Ví dụ: Nước này tốt vì phát triển quân và kiểm soát trung tâm.",
      commentDisabledPlaceholder: "Chọn một nước để ghi nhận xét.",
      copyWithCommentsButton: "Copy kèm nhận xét",
      copiedWithComments: "Đã copy biên bản kèm nhận xét.",
      hasComment: "Nước này có nhận xét",
      unmatchedComment: "Không khớp được nhận xét với nước đi."
    }
  };

  EXTRA_TEXT.vi = Object.assign(EXTRA_TEXT.vi || {}, {
    openedHistoryInReplay: "Đã mở ván từ lịch sử."
  });

  EXTRA_TEXT.en = Object.assign(EXTRA_TEXT.en || {}, {
    openedHistoryInReplay: "Opened game from history."
  });

  const STORAGE_TEXT = {
    vi: {
      clearSavedReviewButton: "Xóa bài chấm đã lưu",
      savedReviewCleared: "Đã xóa bài chấm đã lưu.",
      savedReviewRestored: "Đã khôi phục bài chấm đã lưu.",
      savedReviewRestoreFailed: "Không khôi phục được bài chấm đã lưu."
    },
    en: {
      clearSavedReviewButton: "Clear saved review",
      savedReviewCleared: "Saved review cleared.",
      savedReviewRestored: "Restored saved review.",
      savedReviewRestoreFailed: "Could not restore saved review."
    }
  };

  const BOARD_THEME_ORDER = ["classic", "ocean", "forest", "rose", "darkWood", "wine"];
  const BOARD_THEMES = {
    classic: {
      label: "Classic",
      labelVi: "Cổ điển",
      light: "#eed7ad",
      dark: "#b88761",
      whitePiece: "#f0ece2",
      blackPiece: "#172033",
      pieceOutline: "rgba(0, 0, 0, 0.82)",
      whiteStroke: "rgba(0, 0, 0, 0.9)",
      blackStroke: "rgba(255, 255, 255, 0.12)",
      whiteShadow: "0 1px 0 rgba(0, 0, 0, 0.62), 0 1px 1px rgba(0, 0, 0, 0.35)",
      blackShadow: "0 1px 0 rgba(255, 255, 255, 0.08), 0 1px 1px rgba(0, 0, 0, 0.28)",
      lastMove: "rgba(216, 154, 30, 0.72)",
      analysisArrow: "rgba(76, 201, 240, 0.88)",
      analysisCircle: "rgba(76, 201, 240, 0.88)"
    },
    ocean: {
      label: "Ocean",
      labelVi: "Đại dương",
      light: "#cfe2f3",
      dark: "#456fd0",
      whitePiece: "#eef2ec",
      blackPiece: "#18283e",
      pieceOutline: "rgba(0, 0, 0, 0.8)",
      whiteStroke: "rgba(0, 0, 0, 0.9)",
      blackStroke: "rgba(255, 255, 255, 0.14)",
      whiteShadow: "0 1px 0 rgba(0, 0, 0, 0.60), 0 1px 1px rgba(0, 0, 0, 0.34)",
      blackShadow: "0 1px 0 rgba(255, 255, 255, 0.09), 0 1px 1px rgba(0, 0, 0, 0.24)",
      lastMove: "rgba(37, 183, 201, 0.68)",
      analysisArrow: "rgba(34, 211, 238, 0.9)",
      analysisCircle: "rgba(34, 211, 238, 0.9)"
    },
    forest: {
      label: "Forest",
      labelVi: "Rừng",
      light: "#d8f0ab",
      dark: "#527d27",
      whitePiece: "#f0f1e6",
      blackPiece: "#1b2d3d",
      pieceOutline: "rgba(0, 0, 0, 0.82)",
      whiteStroke: "rgba(0, 0, 0, 0.9)",
      blackStroke: "rgba(255, 255, 255, 0.16)",
      whiteShadow: "0 1px 0 rgba(0, 0, 0, 0.62), 0 1px 1px rgba(0, 0, 0, 0.35)",
      blackShadow: "0 1px 0 rgba(255, 255, 255, 0.10), 0 1px 1px rgba(0, 0, 0, 0.24)",
      lastMove: "rgba(51, 170, 85, 0.68)",
      analysisArrow: "#00E5FF",
      analysisCircle: "rgba(0, 229, 255, 0.82)"
    },
    rose: {
      label: "Rose",
      labelVi: "Hoa hồng",
      light: "#efd1dc",
      dark: "#a84a65",
      whitePiece: "#e6d6dc",
      blackPiece: "#1d2333",
      pieceOutline: "rgba(0, 0, 0, 0.78)",
      whiteStroke: "rgba(0, 0, 0, 0.88)",
      blackStroke: "rgba(255, 255, 255, 0.12)",
      whiteShadow: "0 1px 0 rgba(0, 0, 0, 0.55), 0 1px 1px rgba(0, 0, 0, 0.28)",
      blackShadow: "0 1px 0 rgba(255, 255, 255, 0.08), 0 1px 1px rgba(0, 0, 0, 0.24)",
      lastMove: "rgba(217, 76, 117, 0.66)",
      analysisArrow: "rgba(45, 212, 191, 0.9)",
      analysisCircle: "rgba(45, 212, 191, 0.9)"
    },
    darkWood: {
      label: "Dark Wood",
      labelVi: "Gỗ tối",
      light: "#d5b07a",
      dark: "#6b452a",
      whitePiece: "#e7dcc9",
      blackPiece: "#161616",
      pieceOutline: "rgba(0, 0, 0, 0.88)",
      whiteStroke: "rgba(0, 0, 0, 0.9)",
      blackStroke: "rgba(255, 255, 255, 0.10)",
      whiteShadow: "0 1px 0 rgba(0, 0, 0, 0.24), 0 0 1px rgba(0, 0, 0, 0.22)",
      blackShadow: "0 1px 0 rgba(255, 255, 255, 0.10), 0 1px 1px rgba(0, 0, 0, 0.18)",
      lastMove: "rgba(208, 134, 25, 0.68)",
      analysisArrow: "#00E5FF",
      analysisCircle: "rgba(0, 229, 255, 0.82)"
    },
    wine: {
      label: "Wine",
      labelVi: "Rượu vang",
      light: "#F8E8D0",
      dark: "#A83246",
      whitePiece: "#fff7ed",
      blackPiece: "#151515",
      pieceOutline: "rgba(0, 0, 0, 0.84)",
      whiteStroke: "rgba(0, 0, 0, 0.9)",
      blackStroke: "rgba(255, 255, 255, 0.12)",
      whiteShadow: "0 1px 0 rgba(0, 0, 0, 0.62), 0 1px 1px rgba(0, 0, 0, 0.34)",
      blackShadow: "0 1px 0 rgba(255, 255, 255, 0.12), 0 1px 1px rgba(0, 0, 0, 0.24)",
      lastMove: "rgba(233, 180, 76, 0.70)",
      analysisArrow: "#00E5FF",
      analysisCircle: "rgba(0, 229, 255, 0.82)"
    }
  };

  const state = {
    replayGame: null,
    twin: null,
    parsedMoves: [],
    currentPlyIndex: 0,
    outputLocale: "EN",
    language: "vi",
    isInputCollapsed: false,
    boardTheme: "classic",
    lastError: ""
  };

  let preventAccidentalZoomInstalled = false;
  let replaySaveTimer = null;
  let twinReview;
  let fourReview;
  let fourInputPreview;
  const fourLocal = () => root.IChessFourPlayerRelease ||
    ["localhost", "127.0.0.1", "[::1]"].includes(root.location.hostname);
  let twinInputPreview;
  let isRestoringReplaySession = false;
  let replayAnnotationStartSquare = null;
  const replayBoardAnnotations = {
    circles: new Set(),
    arrows: new Set()
  };

  function installPreventAccidentalZoom() {
    if (preventAccidentalZoomInstalled || typeof root.addEventListener !== "function") {
      return;
    }
    preventAccidentalZoomInstalled = true;

    root.addEventListener("wheel", function (event) {
      if (event.ctrlKey || event.metaKey) {
        event.preventDefault();
      }
    }, { passive: false });

    root.addEventListener("keydown", function (event) {
      const isZoomKey = event.key === "+" || event.key === "-" || event.key === "=" || event.key === "0";
      if ((event.ctrlKey || event.metaKey) && isZoomKey) {
        event.preventDefault();
      }
    });
  }

  function canUseReplayStorage() {
    try {
      return Boolean(root.localStorage && typeof root.localStorage.getItem === "function");
    } catch (error) {
      return false;
    }
  }

  function getReplayInputState() {
    const input = typeof document !== "undefined" ? document.getElementById("notationInput") : null;
    const inputSelect = typeof document !== "undefined" ? document.getElementById("inputNotationSelect") : null;
    const outputSelect = typeof document !== "undefined" ? document.getElementById("outputNotationSelect") : null;
    return {
      inputText: input ? input.value : "",
      inputLocale: inputSelect ? inputSelect.value : "AUTO",
      outputLocale: outputSelect ? outputSelect.value : state.outputLocale
    };
  }

  function serializeReplayMove(move) {
    return {
      ply: Number(move.ply) || 0,
      moveNumber: Number(move.moveNumber) || 0,
      color: move.color === "b" ? "b" : "w",
      sanEn: String(move.sanEn || ""),
      sanVi: String(move.sanVi || ""),
      annotation: String(move.annotation || ""),
      comment: String(move.comment || ""),
      raw: String(move.raw || ""),
      from: String(move.from || ""),
      to: String(move.to || ""),
      turtleReplay: Boolean(move.turtleReplay),
      kingCaptured: Boolean(move.kingCaptured),
      fenAfter: String(move.fenAfter || "")
    };
  }

  function normalizeStoredMove(move, index) {
    if (!move || typeof move !== "object" || !move.sanEn) {
      return null;
    }
    return {
      ply: Number(move.ply) || index + 1,
      moveNumber: Number(move.moveNumber) || Math.floor(index / 2) + 1,
      color: move.color === "b" ? "b" : "w",
      sanEn: String(move.sanEn || ""),
      sanVi: String(move.sanVi || convertEnSanToViSan(move.sanEn || "")),
      annotation: ANNOTATIONS.includes(move.annotation) ? move.annotation : "",
      comment: String(move.comment || ""),
      raw: String(move.raw || move.sanEn || ""),
      from: String(move.from || ""),
      to: String(move.to || ""),
      turtleReplay: Boolean(move.turtleReplay),
      kingCaptured: Boolean(move.kingCaptured),
      fenAfter: String(move.fenAfter || "")
    };
  }

  const extraRules = root.IChessExtraRules ?? (typeof require === "function" ? require("../variants/extra-check/rules.js") : null);
  const captureRules = root.IChessCaptureRules ?? (typeof require === "function" ? require("../variants/extra-check/capture-rules.js") : null);
  const turtleRecord = "turtle-1";
  const isTurtleRecord = text => /^\s*\[Variant\s+"Turtle1"\]\s*$/im.test(text);
  const recordFen = text => /^\s*\[FEN\s+"([^"\r\n]+)"\]\s*$/im.exec(text)?.[1];
  let duckReplayFrame = null;
  let duckReplayTimer = null;
  const externalResults = new Set(["timeout", "resign", "draw-agreement", "leave-forfeit"]);

  function variantRecordResult(text, game) {
    const termination = /^\s*\[Termination\s+"([^"]+)"\]\s*$/im.exec(text)?.[1];
    if (!externalResults.has(termination)) return game.status();
    const score = /^\s*\[Result\s+"([^"]+)"\]\s*$/im.exec(text)?.[1];
    if (game.status().state !== "ongoing") return game.status();
    if (termination === "draw-agreement" && score === "1/2-1/2") return { state: "draw", winner: null, reason: termination };
    if (termination !== "draw-agreement" && (score === "1-0" || score === "0-1")) {
      return { state: "win", winner: score === "1-0" ? "w" : "b", reason: termination };
    }
    return game.status();
  }

  function createReplaySessionSnapshot() {
    const inputState = getReplayInputState();
    return {
      version: REPLAY_STORAGE_VERSION,
      savedAt: new Date().toISOString(),
      inputText: inputState.inputText,
      inputLocale: ["AUTO", "EN", "VI"].includes(inputState.inputLocale) ? inputState.inputLocale : "AUTO",
      outputLocale: inputState.outputLocale === "VI" ? "VI" : "EN",
      language: state.language === "en" ? "en" : "vi",
      boardTheme: BOARD_THEMES[state.boardTheme] ? state.boardTheme : "classic",
      currentPlyIndex: state.currentPlyIndex,
      isInputCollapsed: Boolean(state.isInputCollapsed),
      variant: state.extraVariant,
      setup: state.extraSetup,
      variantResult: state.extraResult,
      parsedMoves: state.parsedMoves.map(serializeReplayMove)
    };
  }

  function saveReplaySession() {
    if (isRestoringReplaySession || !canUseReplayStorage()) {
      return;
    }
    try {
      if (state.four) {
        root.sessionStorage.setItem(fourReview.REVIEW_KEY, JSON.stringify({
          text: formatFourInput(), ply: state.currentPlyIndex, rotation: state.four.rotation,
          language: state.language, boardTheme: state.boardTheme, isInputCollapsed: state.isInputCollapsed
        }));
        return;
      }
      if (state.twin) {
        const snapshot = {
          text: twinReview.encodeReview(state.twin.data, state.parsedMoves),
          gameId: state.twin.gameId, ply: state.currentPlyIndex, language: state.language,
          outputLocale: state.outputLocale, boardTheme: state.boardTheme, isInputCollapsed: state.isInputCollapsed
        };
        const raw = JSON.stringify(snapshot);
        root.sessionStorage.setItem(twinReview.REVIEW_KEY, raw);
        root.localStorage.setItem(twinReview.REVIEW_KEY, raw);
        return;
      }
      root.localStorage.setItem(REPLAY_STORAGE_KEY, JSON.stringify(createReplaySessionSnapshot()));
    } catch (error) {
      // Ignore storage quota/private-mode errors; the replay page should keep working.
    }
  }

  function scheduleSaveReplaySession(delay) {
    if (isRestoringReplaySession) {
      return;
    }
    if (replaySaveTimer) {
      root.clearTimeout(replaySaveTimer);
    }
    replaySaveTimer = root.setTimeout(function () {
      replaySaveTimer = null;
      saveReplaySession();
    }, typeof delay === "number" ? delay : 300);
  }

  function removeSavedReplaySession() {
    if (!canUseReplayStorage()) {
      return;
    }
    try {
      root.localStorage.removeItem(REPLAY_STORAGE_KEY);
    } catch (error) {
      // Ignore storage errors.
    }
  }

  function restoreReplaySession() {
    if (!canUseReplayStorage()) {
      return false;
    }

    let raw = "";
    try {
      raw = root.localStorage.getItem(REPLAY_STORAGE_KEY);
    } catch (error) {
      return false;
    }

    if (!raw) {
      return false;
    }

    try {
      isRestoringReplaySession = true;
      const saved = JSON.parse(raw);
      if (!saved || saved.version !== REPLAY_STORAGE_VERSION) {
        throw new Error("Unsupported replay session version");
      }

      const input = document.getElementById("notationInput");
      const inputSelect = document.getElementById("inputNotationSelect");
      const outputSelect = document.getElementById("outputNotationSelect");
      const moves = Array.isArray(saved.parsedMoves) ?
        saved.parsedMoves.map(normalizeStoredMove).filter(Boolean) :
        [];

      state.language = saved.language === "en" ? "en" : "vi";
      state.boardTheme = BOARD_THEMES[saved.boardTheme] ? saved.boardTheme : "classic";
      state.outputLocale = saved.outputLocale === "VI" ? "VI" : "EN";
      state.extraVariant = saved.variant === turtleRecord || extraRules.isVariant(saved.variant) ? saved.variant : null;
      state.extraSetup = state.extraVariant === "chess960" ? extraRules.chess960().fromText(saved.inputText) :
        [turtleRecord, "duck-chess", "atomic"].includes(state.extraVariant) ? recordFen(saved.inputText) : null;
      state.extraResult = state.extraVariant ? saved.variantResult : null;
      state.parsedMoves = moves;
      state.currentPlyIndex = Math.max(0, Math.min(Number(saved.currentPlyIndex) || 0, moves.length));
      state.isInputCollapsed = Boolean(saved.isInputCollapsed);
      clearReplayBoardAnnotations();

      if (input) {
        input.value = String(saved.inputText || "");
      }
      if (inputSelect) {
        inputSelect.value = ["AUTO", "EN", "VI"].includes(saved.inputLocale) ? saved.inputLocale : "AUTO";
      }
      if (outputSelect) {
        outputSelect.value = state.outputLocale;
      }

      updateReplayLanguageUI();
      applyBoardTheme();
      renderAll();
      setParseStatus(t("savedReviewRestored"), "success");
      return true;
    } catch (error) {
      removeSavedReplaySession();
      resetReplayToSafeStartPosition(t("savedReviewRestoreFailed"), "error");
      return false;
    } finally {
      isRestoringReplaySession = false;
    }
  }

  function consumeReplayHistoryHandoff() {
    if (!canUseReplayStorage()) {
      return false;
    }

    let raw = "";
    try {
      raw = root.localStorage.getItem(REPLAY_HISTORY_HANDOFF_KEY);
      if (!raw) {
        return false;
      }
      root.localStorage.removeItem(REPLAY_HISTORY_HANDOFF_KEY);
    } catch (error) {
      return false;
    }

    try {
      const handoff = JSON.parse(raw);
      if (!handoff || handoff.source !== "history" || !handoff.inputText) {
        throw new Error("Invalid replay handoff");
      }

      const input = document.getElementById("notationInput");
      const inputSelect = document.getElementById("inputNotationSelect");
      const outputSelect = document.getElementById("outputNotationSelect");
      const inputNotation = ["AUTO", "EN", "VI"].includes(handoff.inputNotation) ? handoff.inputNotation : "AUTO";
      const outputNotation = ["EN", "VI"].includes(handoff.outputNotation) ? handoff.outputNotation : (inputNotation === "VI" ? "VI" : "EN");
      state.language = handoff.language === "en" ? "en" : handoff.language === "vi" ? "vi" : state.language;
      updateReplayLanguageUI();

      if (input) {
        input.value = String(handoff.inputText || "");
      }
      if (inputSelect) {
        inputSelect.value = inputNotation;
      }
      if (outputSelect) {
        outputSelect.value = outputNotation;
      }
      state.outputLocale = outputNotation;

      if (loadGameFromInput()) {
        setParseStatus(t("openedHistoryInReplay"), "success");
        scheduleSaveReplaySession();
        return true;
      }
      return true;
    } catch (error) {
      console.warn("Could not consume replay handoff:", error);
      resetReplayToSafeStartPosition(t("savedReviewRestoreFailed"), "error");
      return true;
    }

    resetReplayToSafeStartPosition(t("savedReviewRestoreFailed"), "error");
    return true;
  }

  function t(key, values) {
    const pack = TEXT[state.language] || TEXT.vi;
    const extraPack = EXTRA_TEXT[state.language] || {};
    const storagePack = STORAGE_TEXT[state.language] || STORAGE_TEXT.vi;
    let text = storagePack[key] || extraPack[key] || pack[key] || TEXT.vi[key] || key;
    Object.keys(values || {}).forEach(function (name) {
      text = text.replace(new RegExp("\\{" + name + "\\}", "g"), values[name]);
    });
    return text;
  }

  function annotationLabel(annotation) {
    const pack = TEXT[state.language] || TEXT.vi;
    return (pack.annotations && pack.annotations[annotation]) || TEXT.vi.annotations[annotation] || annotation;
  }

  function setText(id, text) {
    const element = document.getElementById(id);
    if (element) {
      element.textContent = text;
    }
  }

  function isMobileReplayLayout() {
    return typeof root.matchMedia === "function" && root.matchMedia("(max-width: 768px)").matches;
  }

  function updateInputCollapseUI() {
    if (typeof document === "undefined") {
      return;
    }
    const panel = document.getElementById("inputPanel");
    const button = document.getElementById("inputCollapseButton");
    if (panel) {
      panel.classList.toggle("input-collapsed", state.isInputCollapsed);
    }
    if (button) {
      button.textContent = state.isInputCollapsed ? t("showInput") : t("hideInput");
      button.setAttribute("aria-expanded", state.isInputCollapsed ? "false" : "true");
    }
  }

  function setInputCollapsed(collapsed) {
    state.isInputCollapsed = Boolean(collapsed);
    updateInputCollapseUI();
    scheduleSaveReplaySession();
  }

  function toggleInputCollapsed() {
    setInputCollapsed(!state.isInputCollapsed);
  }

  function updateReplayLanguageUI() {
    if (typeof document === "undefined") {
      return;
    }

    document.documentElement.lang = state.language;
    document.title = t("documentTitle");
    [
      "pageTitle",
      "pageSubtitle",
      "homeLink",
      "inputTitle",
      "inputNotationLabel",
      "outputNotationLabel",
      "loadGameButton",
      "clearButton",
      "boardTitle",
      "moveListTitle",
      "annotationTitle",
      "commentLabel",
      "copyAnnotatedButton",
      "copyWithCommentsButton",
      "clearSavedReviewButton",
      "firstMoveButton",
      "prevMoveButton",
      "nextMoveButton",
      "lastMoveButton"
    ].forEach(function (id) {
      setText(id, t(id));
    });
    if (isMobileReplayLayout()) {
      setText("homeLink", t("homeLinkMobile"));
      setText("replayLanguageButton", t("languageButtonMobile"));
      setText("firstMoveButton", t("firstMoveButtonMobile"));
      setText("prevMoveButton", t("prevMoveButtonMobile"));
      setText("nextMoveButton", t("nextMoveButtonMobile"));
      setText("lastMoveButton", t("lastMoveButtonMobile"));
    } else {
      setText("replayLanguageButton", t("languageButton"));
    }

    Array.from(document.querySelectorAll("[data-annotation]")).forEach(function (button) {
      button.textContent = annotationLabel(button.getAttribute("data-annotation") || "");
    });

    applyBoardTheme();
    updateInputCollapseUI();
    updateCommentEditor(state.currentPlyIndex > 0 ? state.parsedMoves[state.currentPlyIndex - 1] : null);
    renderStatus();
  }

  function toggleReplayLanguage() {
    state.language = state.language === "vi" ? "en" : "vi";
    updateReplayLanguageUI();
    if (state.four) renderAll();
    scheduleSaveReplaySession();
  }

  function detectNotationLocale(inputText) {
    const body = stripHeadersAndComments(removeRoundTripCommentLines(inputText || ""));
    const viMatches = body.match(/[MTXHV]/g) || [];
    const enMatches = body.match(/[NBRQK]/g) || [];
    return viMatches.length > enMatches.length ? "VI" : "EN";
  }

  function convertViSanToEnSan(san) {
    return String(san || "").replace(/[MTXHV]/g, function (letter) {
      return VI_TO_EN[letter] || letter;
    });
  }

  function convertEnSanToViSan(san) {
    return String(san || "").replace(/[NBRQK]/g, function (letter) {
      return EN_TO_VI[letter] || letter;
    });
  }

  function formatSan(sanEn, locale) {
    return locale === "VI" ? convertEnSanToViSan(sanEn) : sanEn;
  }

  function stripHeadersAndComments(text) {
    return String(text || "")
      .split(/\r?\n/)
      .filter(function (line) {
        return !/^\s*\[/.test(line);
      })
      .join(" ")
      .replace(/\{[^}]*\}/g, " ")
      .replace(/\([^)]*\)/g, " ");
  }

  function stripMoveNumbers(text) {
    return String(text || "")
      .replace(/\d+\.(\.\.)?/g, " ")
      .replace(/\.\.\./g, " ");
  }

  function isRoundTripCommentLine(line) {
    return /^\s*(?:\u2192|â†’|\?|->)\s*/.test(String(line || ""));
  }

  function removeRoundTripCommentLines(text) {
    return String(text || "")
      .split(/\r?\n/)
      .filter(function (line) {
        return !isRoundTripCommentLine(line);
      })
      .join("\n");
  }

  function extractRoundTripCommentLines(text) {
    return String(text || "")
      .split(/\r?\n/)
      .filter(isRoundTripCommentLine);
  }

  function normalizeSanToken(token) {
    return String(token || "")
      .trim()
      .replace(/[\u201c\u201d]/g, "\"")
      .replace(/[\u2013\u2014]/g, "-")
      .replace(/^\.*/, "")
      .replace(/[;,]+$/g, "");
  }

  function parseAnnotationFromSan(token) {
    let san = normalizeSanToken(token);
    let annotation = "";

    for (let i = 0; i < ANNOTATIONS.length; i++) {
      const candidate = ANNOTATIONS[i];
      if (san.endsWith(candidate)) {
        annotation = candidate;
        san = san.slice(0, -candidate.length);
        break;
      }
    }

    return { san: san, annotation: annotation };
  }

  function tokenizeMoveText(inputText) {
    return stripMoveNumbers(stripHeadersAndComments(removeRoundTripCommentLines(inputText)))
      .split(/\s+/)
      .map(normalizeSanToken)
      .filter(Boolean)
      .filter(function (token) {
        return !RESULTS.has(token) && !/^\d+$/.test(token);
      });
  }

  function normalizeSanForMatch(san, locale) {
    const parsed = parseAnnotationFromSan(san);
    return locale === "VI" ? convertViSanToEnSan(parsed.san) : parsed.san;
  }

  function parseRoundTripCommentLine(line, locale) {
    const cleaned = String(line || "").replace(/^\s*(?:\u2192|â†’|\?|->)\s*/, "").trim();
    const match = cleaned.match(/^(\d+)(\.\.\.|\.)\s*([^:]+?)\s*:\s*([\s\S]*)$/);
    if (!match) {
      return null;
    }

    const parsedSan = parseAnnotationFromSan(match[3].trim());
    return {
      moveNumber: Number(match[1]),
      color: match[2] === "..." ? "b" : "w",
      sanEn: normalizeSanForMatch(match[3].trim(), locale),
      annotation: parsedSan.annotation,
      comment: match[4].trim()
    };
  }

  function attachRoundTripComments(moves, commentLines, locale) {
    const unmatched = [];
    commentLines.forEach(function (line) {
      const comment = parseRoundTripCommentLine(line, locale);
      if (!comment || !comment.comment) {
        unmatched.push(line);
        return;
      }

      const move = moves.find(function (candidate) {
        return candidate.moveNumber === comment.moveNumber &&
          candidate.color === comment.color &&
          candidate.sanEn === comment.sanEn;
      });

      if (!move) {
        unmatched.push(line);
        return;
      }

      move.comment = move.comment ? move.comment + "\n" + comment.comment : comment.comment;
      if (!move.annotation && comment.annotation) {
        move.annotation = comment.annotation;
      }
    });
    return unmatched;
  }
  function oppositeColor(color) {
    return color === "w" ? "b" : "w";
  }

  function squareToCoords(square) {
    return {
      file: "abcdefgh".indexOf(square[0]),
      rank: Number(square[1])
    };
  }

  function coordsToSquare(file, rank) {
    return "abcdefgh"[file] + rank;
  }

  function isInsideBoard(file, rank) {
    return file >= 0 && file < 8 && rank >= 1 && rank <= 8;
  }

  function getKingSquare(game, color) {
    const rows = game.board();

    for (let row = 0; row < rows.length; row++) {
      for (let col = 0; col < rows[row].length; col++) {
        const piece = rows[row][col];

        if (piece && piece.color === color && piece.type === "k") {
          return "abcdefgh"[col] + (8 - row);
        }
      }
    }

    return null;
  }

  function isPathClear(game, from, to) {
    const fromCoords = squareToCoords(from);
    const toCoords = squareToCoords(to);
    const fileDelta = toCoords.file - fromCoords.file;
    const rankDelta = toCoords.rank - fromCoords.rank;
    const fileStep = Math.sign(fileDelta);
    const rankStep = Math.sign(rankDelta);

    let file = fromCoords.file + fileStep;
    let rank = fromCoords.rank + rankStep;

    while (file !== toCoords.file || rank !== toCoords.rank) {
      if (game.get(coordsToSquare(file, rank))) {
        return false;
      }

      file += fileStep;
      rank += rankStep;
    }

    return true;
  }

  function canTurtlePieceMoveTo(game, from, to, piece, isCapture) {
    const fromCoords = squareToCoords(from);
    const toCoords = squareToCoords(to);
    const fileDelta = toCoords.file - fromCoords.file;
    const rankDelta = toCoords.rank - fromCoords.rank;
    const absFile = Math.abs(fileDelta);
    const absRank = Math.abs(rankDelta);

    if (!piece) {
      return false;
    }

    if (piece.type === "n") {
      return absFile * absRank === 2;
    }

    if (piece.type === "b") {
      return absFile === absRank && isPathClear(game, from, to);
    }

    if (piece.type === "r") {
      return (fileDelta === 0 || rankDelta === 0) && isPathClear(game, from, to);
    }

    if (piece.type === "q") {
      return (absFile === absRank || fileDelta === 0 || rankDelta === 0) && isPathClear(game, from, to);
    }

    if (piece.type === "k") {
      return absFile <= 1 && absRank <= 1;
    }

    if (piece.type === "p") {
      const direction = piece.color === "w" ? 1 : -1;
      const startRank = piece.color === "w" ? 2 : 7;

      if (isCapture) {
        return absFile === 1 && rankDelta === direction;
      }

      if (fileDelta !== 0) {
        return false;
      }

      if (rankDelta === direction && !game.get(to)) {
        return true;
      }

      if (fromCoords.rank === startRank && rankDelta === direction * 2) {
        const middle = coordsToSquare(fromCoords.file, fromCoords.rank + direction);
        return !game.get(middle) && !game.get(to);
      }

      return false;
    }

    return false;
  }

  function parseTurtleReplaySan(san) {
    const cleaned = String(san || "")
      .trim()
      .replace(/[+#]+$/g, "")
      .replace(/^\.*/, "");

    if (cleaned === "O-O" || cleaned === "0-0" || cleaned === "O-O-O" || cleaned === "0-0-0") {
      return null;
    }

    const match = cleaned.match(/^([NBRQK]?)([a-h]?)([1-8]?)(x?)(K|[a-h][1-8])(=([NBRQ]))?$/);

    if (!match) {
      return null;
    }

    return {
      pieceType: (match[1] || "P").toLowerCase(),
      fromFile: match[2] || "",
      fromRank: match[3] || "",
      isCapture: Boolean(match[4]),
      target: match[5],
      promotion: match[7] ? match[7].toLowerCase() : null
    };
  }

  function buildTurtleReplaySan(parsed, targetSquare, capturedPiece) {
    const pieceLetter = {
      p: "",
      n: "N",
      b: "B",
      r: "R",
      q: "Q",
      k: "K"
    }[parsed.pieceType] || "";

    const pawnFile = parsed.pieceType === "p" && (parsed.isCapture || capturedPiece) ? parsed.fromFile : "";
    const captureText = parsed.isCapture || capturedPiece ? "x" : "";
    const targetText = capturedPiece && capturedPiece.type === "k" ? "K" : targetSquare;
    const promotionText = parsed.promotion ? "=" + parsed.promotion.toUpperCase() : "";

    return pieceLetter + pawnFile + captureText + targetText + promotionText;
  }

  function switchTurtleReplayTurn(game, movingColor) {
    const fenParts = game.fen().split(" ");
    fenParts[1] = oppositeColor(movingColor);

    if (movingColor === "b") {
      fenParts[5] = String((Number(fenParts[5]) || 1) + 1);
    }

    game.load(fenParts.join(" "));
  }

  function tryTurtleReplayMove(game, sanEnInput) {
    const parsed = parseTurtleReplaySan(sanEnInput);

    if (!parsed) {
      return null;
    }

    const movingColor = game.turn();
    const targetSquare = parsed.target === "K" ? getKingSquare(game, oppositeColor(movingColor)) : parsed.target;

    if (!targetSquare) {
      return null;
    }

    const targetPiece = game.get(targetSquare);
    const isKingCapture = Boolean(targetPiece && targetPiece.type === "k" && targetPiece.color !== movingColor);

    if (targetPiece && targetPiece.color === movingColor) {
      return null;
    }

    if (parsed.isCapture && !targetPiece && parsed.target !== "K") {
      return null;
    }

    const board = game.board();
    const candidates = [];

    board.forEach(function (row, rowIndex) {
      row.forEach(function (piece, colIndex) {
        const from = "abcdefgh"[colIndex] + (8 - rowIndex);

        if (!piece || piece.color !== movingColor || piece.type !== parsed.pieceType) {
          return;
        }

        if (parsed.fromFile && from[0] !== parsed.fromFile) {
          return;
        }

        if (parsed.fromRank && from[1] !== parsed.fromRank) {
          return;
        }

        if (canTurtlePieceMoveTo(game, from, targetSquare, piece, parsed.isCapture || isKingCapture)) {
          candidates.push({
            from: from,
            piece: piece
          });
        }
      });
    });

    if (candidates.length !== 1) {
      return null;
    }

    const chosen = candidates[0];
    const movingPiece = chosen.piece;
    const capturedPiece = targetPiece || null;
    const san = buildTurtleReplaySan(parsed, targetSquare, capturedPiece);

    game.remove(chosen.from);

    if (capturedPiece) {
      game.remove(targetSquare);
    }

    game.put({
      type: parsed.promotion || movingPiece.type,
      color: movingPiece.color
    }, targetSquare);

    switchTurtleReplayTurn(game, movingColor);

    return {
      color: movingColor,
      from: chosen.from,
      to: targetSquare,
      piece: movingPiece.type,
      captured: capturedPiece ? capturedPiece.type : undefined,
      san: san,
      flags: capturedPiece ? "c" : "n",
      turtleReplay: true,
      kingCaptured: Boolean(capturedPiece && capturedPiece.type === "k")
    };
  }

  function applyReplayMove(game, sanEnInput) {
    if (game.turtleRecord) return applyTaggedTurtleMove(game, sanEnInput);
    const standardMove = game.move(sanEnInput, { sloppy: true });

    if (standardMove) {
      return standardMove;
    }

    return game.variantId ? null : tryTurtleReplayMove(game, sanEnInput);
  }

  function createReplayGame(variant, setup) {
    if (variant !== turtleRecord) return variant ? extraRules.create(root.Chess, variant, setup) : new root.Chess();
    const game = new root.Chess();
    if (!setup || !game.load(setup)) throw new Error(t("chessLoadError"));
    game.turtleRecord = true;
    return game;
  }

  function applyTaggedTurtleMove(game, token) {
    const position = captureRules.parse(game.fen());
    const query = token.replace(/[+#]+$/g, "").replace(/^0-0(-0)?$/, value => value.replaceAll("0", "O"));
    function candidates(color) {
      const moves = captureRules.moves(position, { color });
      return moves.filter(move => captureRules.san(position, move, true, moves) === query);
    }
    let legal = candidates(position.turn);
    if (legal.length === 0 && /xK(?:=[NBRQ])?$/.test(query)) legal = candidates(oppositeColor(position.turn));
    if (legal.length === 0) {
      const forced = /^([NBRQK])([a-h][1-8])xK(?:=([NBRQ]))?$/.exec(query);
      if (forced) {
        const piece = game.get(forced[2]);
        const to = piece && getKingSquare(game, oppositeColor(piece.color));
        if (to && piece.type === forced[1].toLowerCase()) legal = [{
          from: forced[2], to, piece: piece.type, color: piece.color, captured: "k",
          promotion: forced[3]?.toLowerCase(), flags: "c", forcedKingCapture: true
        }];
      }
    }
    if (legal.length !== 1) return null;
    const move = legal[0];
    const next = captureRules.advance(position, move);
    if (!next || !game.load(captureRules.fen(next))) return null;
    return { ...move, san: query, turtleReplay: true, kingCaptured: move.captured === "k" };
  }

  function parseMoveText(inputText, locale) {
    const selectedLocale = locale === "AUTO" ? detectNotationLocale(inputText) : locale;
    const variant = isTurtleRecord(inputText) ? turtleRecord : extraRules.variantFromText(inputText);
    const setup = variant === "chess960" ? extraRules.chess960().fromText(inputText) :
      [turtleRecord, "duck-chess", "atomic"].includes(variant) ? recordFen(inputText) : null;
    const game = createReplayGame(variant, setup);
    const tokens = tokenizeMoveText(inputText);
    const commentLines = extractRoundTripCommentLines(inputText);
    const moves = [];

    for (let index = 0; index < tokens.length; index++) {
      const parsed = parseAnnotationFromSan(tokens[index]);
      if (!parsed.san) {
        continue;
      }

      const sanEnInput = selectedLocale === "VI" ? convertViSanToEnSan(parsed.san) : parsed.san;
      const move = applyReplayMove(game, sanEnInput);

      if (!move) {
        const moveNumber = Math.floor(index / 2) + 1;
        const side = index % 2 === 0 ? t("white") : t("black");
        throw new Error(t("invalidMove", {
          index: index + 1,
          moveNumber: moveNumber,
          side: side,
          token: tokens[index]
        }));
      }

      moves.push({
        ply: moves.length + 1,
        moveNumber: Math.floor(moves.length / 2) + 1,
        color: move.color,
        sanEn: move.san,
        sanVi: convertEnSanToViSan(move.san),
        annotation: parsed.annotation,
        comment: "",
        raw: tokens[index],
        from: move.from,
        to: move.to,
        turtleReplay: Boolean(move.turtleReplay),
        kingCaptured: Boolean(move.kingCaptured),
        fenAfter: game.fen()
      });
    }

    const unmatchedComments = attachRoundTripComments(moves, commentLines, selectedLocale);

    return {
      locale: selectedLocale,
      variant,
      setup,
      result: game.variantId ? variantRecordResult(inputText, game) : null,
      moves: moves,
      unmatchedComments: unmatchedComments
    };
  }

  function buildGameToPly(ply) {
    if (state.twin) return twinReview.replayPosition(state.twin, ply, state.language);
    const game = createReplayGame(state.extraVariant, state.extraSetup);
    const safePly = Math.max(0, Math.min(ply, state.parsedMoves.length));

    if (safePly <= 0) {
      return game;
    }

    const savedFen = state.parsedMoves[safePly - 1] && state.parsedMoves[safePly - 1].fenAfter;

    if ((!state.extraVariant || game.turtleRecord) && savedFen && game.load(savedFen)) {
      return game;
    }

    for (let index = 0; index < safePly; index++) {
      const move = applyReplayMove(game, state.parsedMoves[index].sanEn);
      if (!move) {
        break;
      }
    }

    return game;
  }

  function getBoardSquares() {
    const files = "abcdefgh";
    const ranks = "87654321";
    const squares = [];
    for (let r = 0; r < ranks.length; r++) {
      for (let f = 0; f < files.length; f++) {
        squares.push(files[f] + ranks[r]);
      }
    }
    return squares;
  }

  function renderCoordinates() {
    const rankEl = document.getElementById("rankCoordinates");
    const fileEl = document.getElementById("fileCoordinates");
    if (!rankEl || !fileEl) {
      return;
    }

    rankEl.innerHTML = "";
    fileEl.innerHTML = "";
    "87654321".split("").forEach(function (rank) {
      const cell = document.createElement("div");
      cell.textContent = rank;
      rankEl.appendChild(cell);
    });
    "abcdefgh".split("").forEach(function (file) {
      const cell = document.createElement("div");
      cell.textContent = file;
      fileEl.appendChild(cell);
    });
  }

  function applyBoardTheme() {
    if (!BOARD_THEMES[state.boardTheme]) {
      state.boardTheme = "classic";
    }

    const theme = BOARD_THEMES[state.boardTheme] || BOARD_THEMES.classic;
    const target = document.body;
    const currentLanguage = state.language || "vi";
    const themeLabel = getReplayBoardThemeLabel(state.boardTheme, currentLanguage);
    target.style.setProperty("--replay-board-light", theme.light);
    target.style.setProperty("--replay-board-dark", theme.dark);
    target.style.setProperty("--replay-white-piece", theme.whitePiece);
    target.style.setProperty("--replay-black-piece", theme.blackPiece);
    target.style.setProperty("--replay-piece-outline", theme.pieceOutline);
    target.style.setProperty("--replay-white-stroke", theme.whiteStroke);
    target.style.setProperty("--replay-black-stroke", theme.blackStroke);
    target.style.setProperty("--replay-white-shadow", theme.whiteShadow);
    target.style.setProperty("--replay-black-shadow", theme.blackShadow);
    target.style.setProperty("--replay-last-move", theme.lastMove);
    target.style.setProperty("--replay-analysis-arrow", theme.analysisArrow || "rgba(76, 201, 240, 0.88)");
    target.style.setProperty("--replay-analysis-circle", theme.analysisCircle || theme.analysisArrow || "rgba(76, 201, 240, 0.88)");

    const button = document.getElementById("boardThemeButton");
    if (button) {
      button.textContent = isMobileReplayLayout() ? t("boardThemeMobile") : t("boardTheme", { theme: themeLabel });
      button.title = t("boardTheme", { theme: themeLabel });
    }
  }

  function getReplayBoardThemeLabel(themeKey, lang) {
    const theme = BOARD_THEMES[themeKey] || BOARD_THEMES.classic;
    return lang === "vi" && theme.labelVi ? theme.labelVi : theme.label;
  }

  function cycleBoardTheme() {
    const currentIndex = BOARD_THEME_ORDER.indexOf(state.boardTheme);
    const nextIndex = currentIndex < 0 ? 0 : (currentIndex + 1) % BOARD_THEME_ORDER.length;
    state.boardTheme = BOARD_THEME_ORDER[nextIndex];
    applyBoardTheme();
    if (state.four) renderBoard();
    else renderReplayBoardAnnotations();
    scheduleSaveReplaySession();
  }

  function getPieceAssetPath(piece) {
    if (!piece) {
      return "";
    }

    const assetName = PIECE_ASSETS[piece.color + piece.type];
    return assetName ? PIECE_ASSET_BASE + "/" + assetName : "";
  }

  function createPieceImage(piece, className) {
    const assetPath = getPieceAssetPath(piece);
    if (!assetPath) {
      return null;
    }

    const image = document.createElement("img");
    image.className = className;
    image.alt = "";
    image.draggable = false;
    image.src = assetPath;
    return image;
  }

  function calculateReplayMaterial(game) {
    const totals = { w: 0, b: 0 };
    const counts = {
      w: { p: 0, n: 0, b: 0, r: 0, q: 0 },
      b: { p: 0, n: 0, b: 0, r: 0, q: 0 }
    };

    game.board().forEach(function (row) {
      row.forEach(function (piece) {
        if (!piece) {
          return;
        }

        totals[piece.color] += PIECE_VALUES[piece.type] || 0;
        if (counts[piece.color] && Object.prototype.hasOwnProperty.call(counts[piece.color], piece.type)) {
          counts[piece.color][piece.type] += 1;
        }
      });
    });

    const whitePieces = [];
    const blackPieces = [];

    MATERIAL_PIECE_ORDER.forEach(function (pieceType) {
      const capturedByWhite = Math.max(0, INITIAL_MATERIAL_COUNTS[pieceType] - (counts.b[pieceType] || 0));
      const capturedByBlack = Math.max(0, INITIAL_MATERIAL_COUNTS[pieceType] - (counts.w[pieceType] || 0));
      const netCount = capturedByWhite - capturedByBlack;
      const target = netCount > 0 ? whitePieces : blackPieces;

      for (let count = 0; count < Math.abs(netCount); count += 1) {
        if (netCount !== 0) {
          target.push(pieceType);
        }
      }
    });

    return {
      diff: totals.w - totals.b,
      whitePieces: whitePieces,
      blackPieces: blackPieces
    };
  }

  function createReplayMaterialNode(game) {
    const material = calculateReplayMaterial(game);
    const diff = material.diff;
    const wrapper = document.createElement("span");
    const label = document.createElement("span");
    const pieces = document.createElement("span");
    const winningColor = diff > 0 ? "w" : diff < 0 ? "b" : null;
    const winningPieces = diff > 0 ? material.whitePieces : material.blackPieces;

    wrapper.className = "replay-material";
    label.className = "replay-material__label";
    pieces.className = "replay-material__pieces";

    if (!winningColor) {
      label.textContent = t("materialEqual");
    } else {
      label.textContent = t(winningColor === "w" ? "materialWhite" : "materialBlack", { value: Math.abs(diff) });
      winningPieces.forEach(function (pieceType) {
        const image = createPieceImage({ color: winningColor, type: pieceType }, "replay-material__piece");
        if (image) {
          pieces.appendChild(image);
        }
      });
    }

    wrapper.appendChild(label);
    if (pieces.childNodes.length) {
      wrapper.appendChild(pieces);
    }

    return wrapper;
  }

  function getAnnotationClass(annotation) {
    return annotation ? "annotation-" + annotation.replace(/!/g, "bang").replace(/\?/g, "question") : "";
  }

  function renderBoardAnnotationBadge(squareEl, move) {
    if (!move || !move.annotation) {
      return;
    }
    const badge = document.createElement("span");
    badge.className = "board-annotation-badge " + getAnnotationClass(move.annotation);
    badge.textContent = move.annotation;
    squareEl.appendChild(badge);
  }

  function squareCenter(square) {
    const files = "abcdefgh";
    const file = files.indexOf(square[0]);
    const rank = Number(square[1]);
    const squareSize = getReplayBoardSquareSize();

    return {
      x: file * squareSize + squareSize / 2,
      y: (8 - rank) * squareSize + squareSize / 2
    };
  }

  function getReplayBoardSquareSize() {
    const board = document.getElementById("replayBoard");
    return board ? board.clientWidth / 8 : 0;
  }

  function getReplaySquareFromPointerEvent(event) {
    if (state.four) return null;
    const board = document.getElementById("replayBoard");
    if (!board) {
      return null;
    }

    const rect = board.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;

    if (x < 0 || y < 0 || x > rect.width || y > rect.height) {
      return null;
    }

    const fileIndex = Math.min(7, Math.max(0, Math.floor(x / (rect.width / 8))));
    const rankIndex = Math.min(7, Math.max(0, Math.floor(y / (rect.height / 8))));
    return "abcdefgh"[fileIndex] + "87654321"[rankIndex];
  }

  function toggleReplayCircle(square) {
    if (replayBoardAnnotations.circles.has(square)) {
      replayBoardAnnotations.circles.delete(square);
    } else {
      replayBoardAnnotations.circles.add(square);
    }
  }

  function toggleReplayArrow(from, to) {
    const key = from + "-" + to;
    if (replayBoardAnnotations.arrows.has(key)) {
      replayBoardAnnotations.arrows.delete(key);
    } else {
      replayBoardAnnotations.arrows.add(key);
    }
  }

  function clearReplayBoardAnnotations() {
    replayAnnotationStartSquare = null;
    replayBoardAnnotations.circles.clear();
    replayBoardAnnotations.arrows.clear();
    renderReplayBoardAnnotations();
  }

  function renderReplayBoardAnnotations() {
    const board = document.getElementById("replayBoard");
    if (!board) {
      return;
    }

    const oldLayer = board.querySelector(".replay-annotation-layer");
    if (oldLayer) {
      oldLayer.remove();
    }

    if (!replayBoardAnnotations.circles.size && !replayBoardAnnotations.arrows.size) {
      return;
    }

    const squareSize = getReplayBoardSquareSize();
    if (!squareSize) {
      return;
    }

    const boardSize = squareSize * 8;
    const stroke = Math.max(4, Math.min(7, squareSize * 0.075));
    const markerSize = Math.max(15, Math.min(24, squareSize * 0.3));
    const styles = getComputedStyle(document.body);
    const arrowColor = styles.getPropertyValue("--replay-analysis-arrow").trim() || "rgba(76, 201, 240, 0.88)";
    const circleColor = styles.getPropertyValue("--replay-analysis-circle").trim() || arrowColor;
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    const defs = document.createElementNS("http://www.w3.org/2000/svg", "defs");
    const marker = document.createElementNS("http://www.w3.org/2000/svg", "marker");
    const markerPath = document.createElementNS("http://www.w3.org/2000/svg", "path");

    svg.classList.add("replay-annotation-layer");
    svg.setAttribute("viewBox", "0 0 " + boardSize + " " + boardSize);

    marker.setAttribute("id", "replay-arrow-head");
    marker.setAttribute("markerWidth", String(markerSize));
    marker.setAttribute("markerHeight", String(markerSize));
    marker.setAttribute("refX", String(markerSize - 2));
    marker.setAttribute("refY", String(markerSize / 2));
    marker.setAttribute("orient", "auto");
    marker.setAttribute("markerUnits", "userSpaceOnUse");

    markerPath.setAttribute("d", "M0,0 L0," + markerSize + " L" + markerSize + "," + markerSize / 2 + " z");
    markerPath.setAttribute("fill", arrowColor);
    markerPath.setAttribute("opacity", "0.84");
    marker.appendChild(markerPath);
    defs.appendChild(marker);
    svg.appendChild(defs);

    replayBoardAnnotations.circles.forEach(function (square) {
      const center = squareCenter(square);
      const circle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
      circle.setAttribute("cx", center.x);
      circle.setAttribute("cy", center.y);
      circle.setAttribute("r", squareSize * 0.36);
      circle.setAttribute("fill", "none");
      circle.setAttribute("stroke", circleColor);
      circle.setAttribute("stroke-width", String(stroke));
      circle.setAttribute("opacity", "0.9");
      svg.appendChild(circle);
    });

    replayBoardAnnotations.arrows.forEach(function (arrowKey) {
      const parts = arrowKey.split("-");
      if (parts.length !== 2) {
        return;
      }
      const from = squareCenter(parts[0]);
      const to = squareCenter(parts[1]);
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const length = Math.sqrt(dx * dx + dy * dy);
      if (!length) {
        return;
      }

      const endOffset = markerSize * 0.72;
      const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
      line.setAttribute("x1", from.x);
      line.setAttribute("y1", from.y);
      line.setAttribute("x2", to.x - (dx / length) * endOffset);
      line.setAttribute("y2", to.y - (dy / length) * endOffset);
      line.setAttribute("stroke", arrowColor);
      line.setAttribute("stroke-width", String(stroke));
      line.setAttribute("stroke-linecap", "round");
      line.setAttribute("opacity", "0.86");
      line.setAttribute("marker-end", "url(#replay-arrow-head)");
      svg.appendChild(line);
    });

    board.appendChild(svg);
  }

  function renderBoard() {
    const board = document.getElementById("replayBoard");
    if (!board) {
      return;
    }

    if (state.four) {
      fourReview.renderReviewBoard(board, state.four, state.currentPlyIndex, state.boardTheme, state.language);
      const last = state.parsedMoves[state.currentPlyIndex - 1];
      const square = last && board.querySelector('[data-square="' + last.to + '"]');
      if (square) renderBoardAnnotationBadge(square, last);
      return;
    }
    board.classList.remove("fp-board");

    const frame = duckReplayFrame?.record === state.parsedMoves && duckReplayFrame.ply === state.currentPlyIndex ? duckReplayFrame : null;
    const game = frame?.view ?? buildGameToPly(state.currentPlyIndex);
    const lastMove = state.currentPlyIndex > 0 ? state.parsedMoves[state.currentPlyIndex - 1] : null;
    board.innerHTML = "";

    getBoardSquares().forEach(function (square, index) {
      const squareEl = document.createElement("div");
      const row = Math.floor(index / 8);
      const col = index % 8;
      squareEl.className = "square " + ((row + col) % 2 === 0 ? "light" : "dark");
      squareEl.dataset.square = square;

      if (lastMove && (lastMove.from === square || lastMove.to === square)) {
        squareEl.classList.add("last-move");
      }
      if (game.isChecked?.(square)) squareEl.classList.add("replay-checked-king");

      const piece = game.get(square);
      if (piece) {
        const pieceEl = document.createElement("span");
        pieceEl.className = "piece " + (piece.color === "w" ? "white-piece" : "black-piece");
        const image = createPieceImage(piece, "piece-image");
        if (image) {
          pieceEl.appendChild(image);
        }
        squareEl.appendChild(pieceEl);
      }

      if (game.duckSquare?.() === square) {
        const duck = document.createElement("span");
        duck.className = "replay-duck";
        duck.setAttribute("role", "img");
        duck.setAttribute("aria-label", twinText("Vịt", "Duck"));
        duck.textContent = "🦆";
        squareEl.appendChild(duck);
      }
      if (game.variantId) {
        root.IChessExtraVisual.decorate(squareEl, square, piece, game, [],
          lives => twinText(lives + "/3 mạng", lives + "/3 lives"));
      }
      if (lastMove && lastMove.to === square) {
        renderBoardAnnotationBadge(squareEl, lastMove);
      }

      board.appendChild(squareEl);
    });

    renderReplayBoardAnnotations();
  }

  function formatReviewMove(move) {
    if (state.four) return state.language === "vi" ? move.sanVi : move.sanEn;
    return state.twin && state.outputLocale === "VI" ? move.sanVi : formatSan(move.sanEn, state.outputLocale);
  }

  function formatMoveWithAnnotation(move) {
    if (!move) {
      return "";
    }
    return formatReviewMove(move) + (move.annotation || "");
  }

  function buildMoveChip(move, ply) {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "move-chip";
    chip.dataset.ply = String(ply);

    if (!move) {
      chip.disabled = true;
      chip.setAttribute("aria-hidden", "true");
      return chip;
    }

    const san = document.createElement("span");
    san.className = "move-chip__san";
    san.textContent = formatReviewMove(move);
    if (state.four) chip.title = san.textContent;
    chip.appendChild(san);

    if (move.annotation) {
      const badge = document.createElement("span");
      badge.className = "annotation-badge " + getAnnotationClass(move.annotation);
      badge.textContent = move.annotation;
      chip.classList.add("annotated", getAnnotationClass(move.annotation));
      chip.appendChild(badge);
    }

    if (move.comment && move.comment.trim()) {
      const indicator = document.createElement("span");
      indicator.className = "comment-indicator " + getAnnotationClass(move.annotation);
      indicator.textContent = "•";
      indicator.title = t("hasComment");
      indicator.setAttribute("aria-label", t("hasComment"));
      chip.classList.add("has-comment");
      chip.appendChild(indicator);
    }

    if (state.currentPlyIndex === ply) {
      chip.classList.add("active");
    }

    chip.addEventListener("click", function () {
      goToPly(ply);
    });

    return chip;
  }

  function renderMoveList() {
    const list = document.getElementById("moveList");
    if (!list) {
      return;
    }

    list.innerHTML = "";
    if (state.four) {
      const header = document.createElement("div");
      header.className = "move-row move-row--four";
      header.appendChild(document.createElement("span"));
      fourReview.seatAbbreviations(state.language).forEach(function (label, seat) {
        const item = document.createElement("span");
        item.className = "move-number";
        item.dataset.seat = seat;
        item.textContent = label;
        header.appendChild(item);
      });
      list.appendChild(header);
      for (const [round, slots] of fourReview.moveRows(state.parsedMoves)) {
        const row = document.createElement("div");
        row.className = "move-row move-row--four";
        const number = document.createElement("span");
        number.className = "move-number";
        number.textContent = round + ".";
        row.appendChild(number);
        row.append(...slots.map(slot => buildMoveChip(slot?.move, slot?.ply ?? 0)));
        list.appendChild(row);
      }
      return;
    }
    const start = state.twin && state.parsedMoves[0]?.color === "b" ? -1 : 0;
    for (let index = start; index < state.parsedMoves.length; index += 2) {
      const row = document.createElement("div");
      const number = document.createElement("span");
      const whiteMove = state.parsedMoves[index];
      const blackMove = state.parsedMoves[index + 1];
      const white = buildMoveChip(whiteMove, index + 1);
      const black = blackMove ? buildMoveChip(blackMove, index + 2) : buildMoveChip(null, index + 2);

      row.className = "move-row";
      number.className = "move-number";
      number.textContent = (state.twin ? (whiteMove || blackMove).moveNumber : Math.floor(index / 2) + 1) + ".";

      row.appendChild(number);
      row.appendChild(white);
      row.appendChild(black);
      list.appendChild(row);
    }
  }

  function scrollCurrentMoveIntoView() {
    const list = document.getElementById("moveList");
    if (!list || state.currentPlyIndex <= 0) {
      return;
    }

    const active = list.querySelector(".move-chip.active");
    if (active && typeof active.scrollIntoView === "function") {
      active.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  }

  function renderStatus() {
    const replayStatus = document.getElementById("replayStatus");
    const annotationStatus = document.getElementById("annotationStatus");
    const currentMove = state.currentPlyIndex > 0 ? state.parsedMoves[state.currentPlyIndex - 1] : null;
    const currentGame = state.four ? null : buildGameToPly(state.currentPlyIndex);

    if (replayStatus) {
      replayStatus.textContent = "";
      const statusText = currentMove ?
        t("moveStatus", {
          ply: state.currentPlyIndex,
          total: state.parsedMoves.length,
          moveNumber: currentMove.moveNumber,
          dots: currentMove.color === "b" ? "..." : ".",
          move: formatMoveWithAnnotation(currentMove)
        }) :
        t("moveZero", { total: state.parsedMoves.length });
      const statusLabel = document.createElement("span");
      statusLabel.className = "replay-status__text";
      statusLabel.textContent = statusText;
      if (state.twin) {
        statusLabel.textContent = twinText("Song Vương", "Twin Kings") + " · " + statusText +
          (currentGame.result ? " · " + currentGame.result : "");
      }
      if (currentGame?.variantId) {
        const result = state.currentPlyIndex === state.parsedMoves.length ? state.extraResult : null;
        const reasons = {
          "third-check": twinText("Ba lần chiếu", "Third check"),
          "hill-win": twinText("Chiếm ngọn đồi", "Reached the hill"),
          "capture-king": twinText("Bắt Vua", "King captured"),
          "king-explosion": twinText("Vua bị nổ", "King exploded"),
          "timeout-insufficient": twinText("Hết giờ, không đủ quân để thắng", "Time expired with insufficient material"),
          fowling: twinText("Thắng vì hết nước đi", "Win by fowling"),
          checkmate: twinText("Chiếu bí", "Checkmate"),
          stalemate: twinText("Hết nước đi", "Stalemate"),
          threefold: twinText("Lặp thế ba lần", "Threefold repetition"),
          insufficient: twinText("Thiếu quân", "Insufficient material"),
          draw: twinText("Luật 50 nước", "Fifty-move rule"),
          timeout: twinText("Hết giờ", "Timeout"),
          resign: twinText("Đầu hàng", "Resignation"),
          "leave-forfeit": twinText("Rời phòng", "Left the room"),
          "draw-agreement": twinText("Đồng ý hòa", "Draw agreed")
        };
        statusLabel.textContent = extraRules.names[currentGame.variantId][state.language] + " · " + statusText;
        if (result && reasons[result.reason]) {
          const winner = result.winner === "w" ? twinText("Trắng thắng", "White wins") :
            result.winner === "b" ? twinText("Đen thắng", "Black wins") : twinText("Hòa", "Draw");
          statusLabel.textContent += " · " + winner + " · " + reasons[result.reason];
        }
      }
      if (state.four) {
        const frame = state.four.game.frame(state.currentPlyIndex).state;
        statusLabel.textContent = "4PC · " + frame.ruleset + " · " + statusText +
          (frame.ruleset === "FFA" ? " · " + frame.points.join(" / ") : "");
      }
      replayStatus.appendChild(statusLabel);
      if (!state.twin && !state.four) replayStatus.appendChild(createReplayMaterialNode(currentGame));
    }

    if (annotationStatus) {
      annotationStatus.textContent = currentMove ?
        t("annotating", {
          moveNumber: currentMove.moveNumber,
          dots: currentMove.color === "b" ? "..." : ".",
          move: formatMoveWithAnnotation(currentMove)
        }) :
        t("selectMove");
    }

    ["firstMoveButton", "prevMoveButton"].forEach(function (id) {
      const button = document.getElementById(id);
      if (button) button.disabled = state.currentPlyIndex <= 0;
    });
    ["nextMoveButton", "lastMoveButton"].forEach(function (id) {
      const button = document.getElementById(id);
      if (button) button.disabled = state.currentPlyIndex >= state.parsedMoves.length;
    });

    updateAnnotationControls(currentMove);
    updateCommentEditor(currentMove);
  }

  function updateAnnotationControls(currentMove) {
    Array.from(document.querySelectorAll("[data-annotation]")).forEach(function (button) {
      const annotation = button.getAttribute("data-annotation") || "";
      button.disabled = !currentMove;
      button.classList.toggle("active", Boolean(currentMove) && (currentMove.annotation || "") === annotation);
    });
  }

  function updateCommentEditor(currentMove) {
    const editor = document.getElementById("commentEditor");
    const textarea = document.getElementById("moveCommentInput");
    if (!editor || !textarea) {
      return;
    }

    const annotationClass = currentMove ? getAnnotationClass(currentMove.annotation || "") : "";
    editor.className = "comment-editor" +
      (annotationClass ? " " + annotationClass : "") +
      (currentMove && currentMove.comment && currentMove.comment.trim() ? " has-comment" : "");

    textarea.disabled = !currentMove;
    textarea.placeholder = currentMove ? t("commentPlaceholder") : t("commentDisabledPlaceholder");
    textarea.value = currentMove ? currentMove.comment || "" : "";
  }

  function updateCurrentMoveComment(comment) {
    if (state.currentPlyIndex <= 0 || state.currentPlyIndex > state.parsedMoves.length) {
      return;
    }
    const move = state.parsedMoves[state.currentPlyIndex - 1];
    if (!saveTwinNote(move, { comment })) return;
    move.comment = comment || "";
    refreshTwinInput();
    renderMoveList();
    scrollCurrentMoveIntoView();

    const editor = document.getElementById("commentEditor");
    if (editor) {
      editor.classList.toggle("has-comment", Boolean(move.comment && move.comment.trim()));
    }
    scheduleSaveReplaySession();
  }

  function renderAll() {
    const jsonButton = document.getElementById("copyTwinJsonButton");
    if (jsonButton) {
      jsonButton.hidden = !state.twin;
      jsonButton.title = twinText("Copy JSON (nâng cao)", "Copy JSON (advanced)");
    }
    renderBoard();
    renderMoveList();
    renderStatus();
    scrollCurrentMoveIntoView();
  }

  function resetReplayToSafeStartPosition(message, kind) {
    state.extraVariant = null;
    state.extraResult = null;
    state.parsedMoves = [];
    state.currentPlyIndex = 0;
    clearReplayBoardAnnotations();
    applyBoardTheme();
    renderAll();
    if (message) {
      setParseStatus(message, kind || "error");
    }
  }

  function goToPly(ply) {
    const nextPly = Math.max(0, Math.min(ply, state.parsedMoves.length));
    clearTimeout(duckReplayTimer);
    duckReplayFrame = null;
    if (state.extraVariant === "duck-chess" && nextPly === state.currentPlyIndex + 1 &&
        !root.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const previous = buildGameToPly(state.currentPlyIndex);
      const move = buildGameToPly(nextPly).history({ verbose: true }).at(-1);
      const draft = move && previous.preview(move);
      if (draft?.targets.length) {
        duckReplayFrame = { record: state.parsedMoves, ply: nextPly, view: draft.view };
        duckReplayTimer = setTimeout(function () {
          duckReplayFrame = null;
          renderBoard();
        }, 240);
      }
    }
    if (nextPly !== state.currentPlyIndex) {
      clearReplayBoardAnnotations();
    }
    state.currentPlyIndex = nextPly;
    renderAll();
    scheduleSaveReplaySession();
  }

  function setParseStatus(message, kind) {
    const status = document.getElementById("parseStatus");
    if (!status) {
      return;
    }
    status.className = "parse-status" + (kind ? " " + kind : "");
    status.textContent = message || "";
  }

  function twinText(vi, en) {
    return state.language === "en" ? en : vi;
  }

  function setTwinLocation(active) {
    const url = new URL(root.location.href);
    if (active) url.searchParams.set("variant", "twin-kings");
    else url.searchParams.delete("variant");
    url.hash = "";
    root.history.replaceState(null, "", url);
  }

  function formatTwinInput(comments = true) {
    return twinReview.formatReviewText(state.twin.data, state.parsedMoves, state.outputLocale, comments);
  }

  function refreshTwinInput(force = false) {
    if (state.four) {
      const input = document.getElementById("notationInput");
      if (force || input.value === fourInputPreview) {
        fourInputPreview = formatFourInput();
        if (input.value !== fourInputPreview) input.value = fourInputPreview;
      }
      return;
    }
    if (!state.twin) return;
    const input = document.getElementById("notationInput");
    if (!force && input.value !== twinInputPreview) return;
    twinInputPreview = formatTwinInput();
    if (input.value !== twinInputPreview) input.value = twinInputPreview;
  }

  function installTwinReview(text, options = {}) {
    state.extraVariant = null;
    state.extraResult = null;
    const review = twinReview.decodeReview(text, root.localStorage, options.gameId);
    exitFourReview();
    clearReplayBoardAnnotations();
    state.twin = review;
    state.parsedMoves = review.moves;
    state.currentPlyIndex = Math.max(0, Math.min(review.moves.length, Math.trunc(Number(options.ply)) || 0));
    state.language = options.language === "vi" || options.language === "en" ? options.language : state.language;
    state.outputLocale = options.outputLocale || (state.language === "vi" ? "VI" : "EN");
    if (BOARD_THEMES[options.boardTheme]) state.boardTheme = options.boardTheme;
    refreshTwinInput(true);
    document.getElementById("inputNotationSelect").value = "AUTO";
    document.getElementById("outputNotationSelect").value = state.outputLocale;
    updateReplayLanguageUI();
    applyBoardTheme();
    setInputCollapsed(options.isInputCollapsed ?? isMobileReplayLayout());
    setTwinLocation(true);
    renderAll();
    if (review.notesUnavailable) {
      setParseStatus(twinText("Không đọc được ghi chú đã lưu. Dữ liệu cũ vẫn còn.", "Saved notes could not be read. The original data is still available."), "error");
    } else {
      setParseStatus(twinText("Đã tải ván Song Vương.", "Twin Kings game loaded."), "success");
    }
    saveReplaySession();
  }

  function restoreTwinReview() {
    const id = root.location.hash.slice(1);
    try {
      if (!twinReview) throw new Error("Unavailable Twin Kings module");
      if (id) {
        if (!/^[0-9a-f-]{36}$/.test(id)) throw new Error("Invalid review link");
        const key = twinReview.HANDOFF_PREFIX + id;
        const handoff = JSON.parse(root.localStorage.getItem(key));
        if (!handoff || Math.abs(Date.now() - handoff.createdAt) > 600000) throw new Error("Expired review link");
        installTwinReview(handoff.text, handoff);
        root.localStorage.removeItem(key);
        return;
      }
      const saved = JSON.parse(root.sessionStorage.getItem(twinReview.REVIEW_KEY) ??
        root.localStorage.getItem(twinReview.REVIEW_KEY));
      if (!saved) throw new Error("Missing replay");
      installTwinReview(saved.text, saved);
    } catch {
      setParseStatus(twinText("Chưa mở được ván Song Vương.", "The Twin Kings game could not be opened."), "error");
    }
  }

  function saveTwinNote(move, change) {
    if (!state.twin) return true;
    try {
      twinReview.saveNote(root.localStorage, state.twin.gameId, move, change);
      return true;
    } catch {
      setParseStatus(twinText("Chưa lưu được ghi chú Song Vương.", "The Twin Kings note could not be saved."), "error");
      updateCommentEditor(move);
      return false;
    }
  }

  function exitTwinReview() {
    if (!state.twin) return;
    state.twin = null;
    twinInputPreview = undefined;
    setTwinLocation(false);
  }

  function formatFourInput(comments = true) {
    return fourReview.encodeRecord(state.four.game, state.four.players, state.parsedMoves, comments, state.language,
      state.four.recordKind);
  }

  function exitFourReview() {
    if (!state.four) return;
    state.four = null;
    fourInputPreview = undefined;
    document.body.classList.remove("four-player-review");
    const url = new URL(root.location.href);
    if (url.searchParams.get("variant") === "four-player") url.searchParams.delete("variant");
    root.history.replaceState(null, "", url);
  }

  function installFourReview(text, options = {}) {
    state.extraVariant = null;
    state.extraResult = null;
    const review = fourReview.decodeRecord(text);
    exitTwinReview();
    clearReplayBoardAnnotations();
    state.four = { ...review, rotation: Number.isInteger(options.rotation) && options.rotation >= 0 &&
      options.rotation < 4 ? options.rotation : 0 };
    state.parsedMoves = review.parsed;
    state.currentPlyIndex = Math.max(0, Math.min(review.parsed.length, Math.trunc(Number(options.ply)) || 0));
    if (options.language === "vi" || options.language === "en") state.language = options.language;
    if (Object.hasOwn(BOARD_THEMES, options.boardTheme)) state.boardTheme = options.boardTheme;
    document.body.classList.add("four-player-review");
    const url = new URL(root.location.href);
    url.searchParams.set("variant", "four-player");
    url.hash = "";
    root.history.replaceState(null, "", url);
    refreshTwinInput(true);
    updateReplayLanguageUI();
    setInputCollapsed(options.isInputCollapsed ?? true);
    const recordLabel=review.recordKind === "Exhibition" ? twinText("Biên bản biểu diễn Bot", "Bot exhibition record") :
      review.recordKind === "Official" ? twinText("Biên bản thi đấu chính thức", "Official match record") :
        twinText("Đã tải biên bản 4PC.", "Four-player record loaded.");
    setParseStatus(recordLabel, "success");
    renderAll();
    saveReplaySession();
  }

  async function restoreFourReview() {
    const id = root.location.hash.slice(1);
    try {
      fourReview = await import("../variants/four-player/replay-adapter.mjs?v=4pc-r3");
      if (id && !/^[a-f0-9-]{36}$/i.test(id)) throw new Error("Invalid 4PC handoff");
      const options = JSON.parse(id ? root.localStorage.getItem(fourReview.HANDOFF_PREFIX + id) :
        root.sessionStorage.getItem(fourReview.REVIEW_KEY));
      if (!options || (id && Math.abs(Date.now() - options.createdAt) > 600000)) throw new Error("Missing 4PC review");
      installFourReview(options.text, options);
      if (id) root.localStorage.removeItem(fourReview.HANDOFF_PREFIX + id);
    } catch {
      renderAll();
      setParseStatus(twinText("Chưa mở được biên bản 4PC.", "Four-player review could not be opened."), "error");
    }
  }

  function loadGameFromInput() {
    const input = document.getElementById("notationInput");
    const inputSelect = document.getElementById("inputNotationSelect");
    const outputSelect = document.getElementById("outputNotationSelect");
    const text = input ? input.value : "";
    const selectedLocale = inputSelect ? inputSelect.value : "AUTO";

    if (/^\s*\[Variant\s+"4PC"\]/i.test(text)) {
      if (!fourLocal()) {
        setParseStatus(twinText("Replay 4PC chỉ có trong bản QA cục bộ.", "Four-player replay is available in local QA."), "error");
        return false;
      }
      import("../variants/four-player/replay-adapter.mjs?v=4pc-r3").then(function (module) {
        if (input.value !== text) return;
        fourReview = module;
        installFourReview(text);
      }).catch(function () {
        setParseStatus(twinText("Biên bản 4PC sai hoặc khác phiên bản luật.", "Invalid four-player record or unsupported rules version."), "error");
      });
      return true;
    }

    if (/^\s*(?:(?:TK|SV)[ \t]*(?:\r?\n|$)|\[Variant\s+"Twin Kings"\])/i.test(text)) {
      import("../variants/twin-kings/manual-review.mjs?v=r2-visual").then(function (module) {
        if (input.value !== text) return;
        twinReview = module;
        installTwinReview(text, text === twinInputPreview ? { gameId: state.twin.gameId, outputLocale: state.outputLocale } : {});
      }).catch(function () {
        setParseStatus(twinText("Biên bản Song Vương không hợp lệ hoặc phiên bản luật không được hỗ trợ.",
          "Invalid Twin Kings game or unsupported rules version."), "error");
      });
      return true;
    }
    exitTwinReview();
    exitFourReview();
    try {
      const parsed = parseMoveText(text, selectedLocale);
      clearReplayBoardAnnotations();
      state.extraVariant = parsed.variant;
      state.extraSetup = parsed.setup;
      state.extraResult = parsed.result;
      state.parsedMoves = parsed.moves;
      state.currentPlyIndex = 0;
      state.outputLocale = outputSelect ? outputSelect.value : parsed.locale;
      if (outputSelect && selectedLocale !== "AUTO") {
        outputSelect.value = selectedLocale;
        state.outputLocale = selectedLocale;
      } else if (outputSelect && selectedLocale === "AUTO") {
        outputSelect.value = parsed.locale;
        state.outputLocale = parsed.locale;
      }
      const warning = parsed.unmatchedComments && parsed.unmatchedComments.length ? " " + t("unmatchedComment") : "";
      setParseStatus(t("loadedGame", { count: parsed.moves.length, locale: parsed.locale }) + warning, "success");
      if (isMobileReplayLayout()) {
        setInputCollapsed(true);
      }
      renderAll();
      scheduleSaveReplaySession();
      return true;
    } catch (error) {
      clearReplayBoardAnnotations();
      state.extraVariant = null;
      state.extraResult = null;
      state.parsedMoves = [];
      state.currentPlyIndex = 0;
      setParseStatus(error && error.message ? error.message : String(error), "error");
      renderAll();
      scheduleSaveReplaySession();
      return false;
    }
  }

  function clearInputAndGame() {
    state.extraVariant = null;
    state.extraResult = null;
    if (state.twin || state.four) {
      clearSavedReplaySession();
      return;
    }
    const input = document.getElementById("notationInput");
    if (input) {
      input.value = "";
    }
    state.parsedMoves = [];
    state.currentPlyIndex = 0;
    clearReplayBoardAnnotations();
    state.isInputCollapsed = false;
    updateInputCollapseUI();
    setParseStatus("", "");
    renderAll();
    scheduleSaveReplaySession();
  }

  function applyAnnotation(annotation) {
    if (state.currentPlyIndex <= 0 || state.currentPlyIndex > state.parsedMoves.length) {
      setParseStatus(t("noMoveToAnnotate"), "error");
      return;
    }
    const move = state.parsedMoves[state.currentPlyIndex - 1];
    if (!saveTwinNote(move, { grade: annotation || "" })) return;
    move.annotation = annotation || "";
    refreshTwinInput();
    setParseStatus(annotation ? t("annotationSet", { annotation: annotation }) : t("annotationCleared"), "success");
    renderAll();
    scheduleSaveReplaySession();
  }

  function clearSavedReplaySession() {
    state.extraVariant = null;
    state.extraResult = null;
    if (replaySaveTimer) {
      root.clearTimeout(replaySaveTimer);
      replaySaveTimer = null;
    }
    if (state.four) {
      try { root.sessionStorage.removeItem(fourReview.REVIEW_KEY); } catch {}
      exitFourReview();
    } else if (state.twin) {
      try {
        root.sessionStorage.removeItem(twinReview.REVIEW_KEY);
        root.localStorage.removeItem(twinReview.REVIEW_KEY);
      } catch {
        // Keep the current session usable if storage is blocked.
      }
      exitTwinReview();
    } else {
      removeSavedReplaySession();
    }

    const input = document.getElementById("notationInput");
    const inputSelect = document.getElementById("inputNotationSelect");
    if (input) {
      input.value = "";
    }
    if (inputSelect) {
      inputSelect.value = "AUTO";
    }

    state.parsedMoves = [];
    state.currentPlyIndex = 0;
    clearReplayBoardAnnotations();
    state.isInputCollapsed = false;
    updateInputCollapseUI();
    setParseStatus(t("savedReviewCleared"), "success");
    renderAll();
  }

  function buildAnnotatedCopyText() {
    if (state.four) return formatFourInput(false);
    if (state.twin) return formatTwinInput(false);
    const lines = [];
    for (let index = 0; index < state.parsedMoves.length; index += 2) {
      const white = state.parsedMoves[index] ? formatMoveWithAnnotation(state.parsedMoves[index]) : "";
      const black = state.parsedMoves[index + 1] ? formatMoveWithAnnotation(state.parsedMoves[index + 1]) : "";
      lines.push((Math.floor(index / 2) + 1) + ". " + white + (black ? " " + black : ""));
    }
    return recordReplay(lines.join("\n"));
  }

  function recordReplay(text) {
    return state.extraVariant === turtleRecord ? captureRules.turtleRecord(text, state.extraSetup) :
      extraRules.record(state.extraVariant, text, state.extraResult, state.extraSetup);
  }

  function buildCommentLine(move) {
    const marker = move.color === "b" ? move.moveNumber + "..." : move.moveNumber + ".";
    const comment = (move.comment || "").trim().replace(/\r?\n/g, " / ");
    return "\u2192 " + marker + " " + formatMoveWithAnnotation(move) + ": " + comment;
  }

  function buildAnnotatedCopyTextWithComments() {
    if (state.four) return formatFourInput();
    if (state.twin) return formatTwinInput();
    const lines = [];
    for (let index = 0; index < state.parsedMoves.length; index += 2) {
      const whiteMove = state.parsedMoves[index];
      const blackMove = state.parsedMoves[index + 1];
      const white = whiteMove ? formatMoveWithAnnotation(whiteMove) : "";
      const black = blackMove ? formatMoveWithAnnotation(blackMove) : "";
      lines.push((Math.floor(index / 2) + 1) + ". " + white + (black ? " " + black : ""));

      [whiteMove, blackMove].forEach(function (move) {
        if (move && move.comment && move.comment.trim()) {
          lines.push(buildCommentLine(move));
        }
      });
    }
    return recordReplay(lines.join("\n"));
  }

  function copyAnnotatedMoves() {
    const text = buildAnnotatedCopyText();
    copyReplayText(text, t("copied"));
  }

  function copyAnnotatedMovesWithComments() {
    const text = buildAnnotatedCopyTextWithComments();
    copyReplayText(text, t("copiedWithComments"));
  }

  function copyReplayText(text, successMessage) {
    const success = function () {
      setParseStatus(successMessage, "success");
    };
    const fail = function () {
      setParseStatus(t("copyFailed"), "error");
      if (typeof root.prompt === "function") {
        root.prompt(t("copyPrompt"), text);
      }
    };

    if (!text.trim()) {
      setParseStatus(t("noMovesToCopy"), "error");
      return;
    }

    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      navigator.clipboard.writeText(text).then(success).catch(fail);
      return;
    }

    try {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.setAttribute("readonly", "");
      textarea.style.position = "fixed";
      textarea.style.left = "-9999px";
      document.body.appendChild(textarea);
      textarea.select();
      if (document.execCommand && document.execCommand("copy")) {
        success();
      } else {
        fail();
      }
      textarea.remove();
    } catch (error) {
      fail();
    }
  }

  function bindEvents() {
    const loadButton = document.getElementById("loadGameButton");
    const clearButton = document.getElementById("clearButton");
    const outputSelect = document.getElementById("outputNotationSelect");
    const copyButton = document.getElementById("copyAnnotatedButton");
    const copyWithCommentsButton = document.getElementById("copyWithCommentsButton");
    const boardThemeButton = document.getElementById("boardThemeButton");
    const languageButton = document.getElementById("replayLanguageButton");
    const inputCollapseButton = document.getElementById("inputCollapseButton");
    const commentInput = document.getElementById("moveCommentInput");
    const notationInput = document.getElementById("notationInput");
    const inputSelect = document.getElementById("inputNotationSelect");
    const clearSavedReviewButton = document.getElementById("clearSavedReviewButton");
    const replayBoard = document.getElementById("replayBoard");

    if (loadButton) loadButton.addEventListener("click", loadGameFromInput);
    if (clearButton) clearButton.addEventListener("click", clearInputAndGame);
    if (copyButton) copyButton.addEventListener("click", copyAnnotatedMoves);
    if (copyWithCommentsButton) copyWithCommentsButton.addEventListener("click", copyAnnotatedMovesWithComments);
    document.getElementById("copyTwinJsonButton")?.addEventListener("click", function () {
      if (state.twin) copyReplayText(twinReview.encodeReview(state.twin.data, state.parsedMoves), t("copiedWithComments"));
    });
    if (clearSavedReviewButton) clearSavedReviewButton.addEventListener("click", clearSavedReplaySession);
    if (boardThemeButton) boardThemeButton.addEventListener("click", cycleBoardTheme);
    if (languageButton) languageButton.addEventListener("click", toggleReplayLanguage);
    if (inputCollapseButton) inputCollapseButton.addEventListener("click", toggleInputCollapsed);
    if (commentInput) {
      commentInput.addEventListener("input", function () {
        updateCurrentMoveComment(commentInput.value);
      });
    }
    if (outputSelect) {
      outputSelect.addEventListener("change", function () {
        state.outputLocale = outputSelect.value === "VI" ? "VI" : "EN";
        refreshTwinInput();
        renderAll();
        scheduleSaveReplaySession();
      });
    }
    if (inputSelect) {
      inputSelect.addEventListener("change", function () {
        scheduleSaveReplaySession();
      });
    }
    if (notationInput) {
      notationInput.addEventListener("input", function () {
        scheduleSaveReplaySession(400);
      });
    }
    if (replayBoard) {
      replayBoard.addEventListener("contextmenu", function (event) {
        event.preventDefault();
      });
      replayBoard.addEventListener("pointerdown", function (event) {
        if (event.button === 0 && (replayBoardAnnotations.circles.size || replayBoardAnnotations.arrows.size)) {
          event.preventDefault();
          clearReplayBoardAnnotations();
          return;
        }
        if (event.button !== 2) {
          return;
        }
        const square = getReplaySquareFromPointerEvent(event);
        if (!square) {
          replayAnnotationStartSquare = null;
          return;
        }
        event.preventDefault();
        replayAnnotationStartSquare = square;
      });
      replayBoard.addEventListener("pointerup", function (event) {
        if (event.button !== 2 || !replayAnnotationStartSquare) {
          return;
        }
        const endSquare = getReplaySquareFromPointerEvent(event);
        event.preventDefault();
        if (endSquare) {
          if (endSquare === replayAnnotationStartSquare) {
            toggleReplayCircle(endSquare);
          } else {
            toggleReplayArrow(replayAnnotationStartSquare, endSquare);
          }
          renderReplayBoardAnnotations();
        }
        replayAnnotationStartSquare = null;
      });
      replayBoard.addEventListener("pointercancel", function () {
        replayAnnotationStartSquare = null;
      });
      replayBoard.addEventListener("pointerleave", function (event) {
        if (event.buttons === 0) {
          replayAnnotationStartSquare = null;
        }
      });
    }

    const nav = {
      firstMoveButton: function () { goToPly(0); },
      prevMoveButton: function () { goToPly(state.currentPlyIndex - 1); },
      nextMoveButton: function () { goToPly(state.currentPlyIndex + 1); },
      lastMoveButton: function () { goToPly(state.parsedMoves.length); }
    };
    Object.keys(nav).forEach(function (id) {
      const button = document.getElementById(id);
      if (button) button.addEventListener("click", nav[id]);
    });

    Array.from(document.querySelectorAll("[data-annotation]")).forEach(function (button) {
      button.addEventListener("click", function () {
        applyAnnotation(button.getAttribute("data-annotation") || "");
      });
    });

    document.addEventListener("keydown", function (event) {
      handleReplayKeyboardNavigation(event);
    });

    if (typeof root.addEventListener === "function") {
      root.addEventListener("resize", function () {
        updateReplayLanguageUI();
      });
    }
  }

  function shouldIgnoreReplayHotkey(event) {
    const target = event.target;
    if (!target) {
      return false;
    }
    if (target.isContentEditable) {
      return true;
    }
    return /^(TEXTAREA|INPUT|SELECT|BUTTON)$/.test(target.tagName);
  }

  function handleReplayKeyboardNavigation(event) {
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key) || shouldIgnoreReplayHotkey(event)) {
      return;
    }

    event.preventDefault();
    if (event.key === "ArrowLeft") {
      goToPly(state.currentPlyIndex - 1);
    } else if (event.key === "ArrowRight") {
      goToPly(state.currentPlyIndex + 1);
    } else if (event.key === "ArrowUp") {
      goToPly(0);
    } else if (event.key === "ArrowDown") {
      goToPly(state.parsedMoves.length);
    }
  }

  function initReplayPage() {
    installPreventAccidentalZoom();
    updateReplayLanguageUI();
    if (!root.Chess) {
      setParseStatus(t("chessLoadError"), "error");
      return;
    }
    state.replayGame = new root.Chess();
    renderCoordinates();
    bindEvents();
    applyBoardTheme();
    const variant = new URL(root.location.href).searchParams.get("variant");
    if (variant === "four-player" && fourLocal()) {
      restoreFourReview();
    } else if (variant === "twin-kings") {
      import("../variants/twin-kings/manual-review.mjs?v=r2-visual").then(function (module) {
        twinReview = module;
        restoreTwinReview();
        if (!state.twin) renderAll();
      }).catch(function () {
        renderAll();
        setParseStatus(twinText("Chưa tải được mô-đun Song Vương.", "The Twin Kings module could not be loaded."), "error");
      });
    } else if (!consumeReplayHistoryHandoff() && !restoreReplaySession()) {
      renderAll();
    }
    root.addEventListener("pagehide", function () {
      if (state.twin || state.four || state.extraVariant) saveReplaySession();
    });
  }

  const api = {
    detectNotationLocale: detectNotationLocale,
    convertViSanToEnSan: convertViSanToEnSan,
    convertEnSanToViSan: convertEnSanToViSan,
    stripMoveNumbers: stripMoveNumbers,
    parseMoveText: parseMoveText,
    parseAnnotationFromSan: parseAnnotationFromSan,
    normalizeSanToken: normalizeSanToken,
    handleReplayKeyboardNavigation: handleReplayKeyboardNavigation,
    clearReplayBoardAnnotations: clearReplayBoardAnnotations,
    buildAnnotatedCopyText: buildAnnotatedCopyText,
    buildAnnotatedCopyTextWithComments: buildAnnotatedCopyTextWithComments,
    parseRoundTripCommentLine: parseRoundTripCommentLine
  };

  root.ReplayPage = api;

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }

  if (typeof document !== "undefined") {
    document.addEventListener("DOMContentLoaded", initReplayPage);
  }
})(typeof window !== "undefined" ? window : globalThis);
