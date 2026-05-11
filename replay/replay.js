(function (root) {
  "use strict";

  const VI_TO_EN = { M: "N", T: "B", X: "R", H: "Q", V: "K" };
  const EN_TO_VI = { N: "M", B: "T", R: "X", Q: "H", K: "V" };
  const ANNOTATIONS = ["!!", "!?", "?!", "??", "!", "?"];
  const RESULTS = new Set(["1-0", "0-1", "1/2-1/2", "*"]);
  const PIECES = {
    w: { k: "\u265a", q: "\u265b", r: "\u265c", b: "\u265d", n: "\u265e", p: "\u265f" },
    b: { k: "\u265a", q: "\u265b", r: "\u265c", b: "\u265d", n: "\u265e", p: "\u265f" }
  };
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

  const BOARD_THEME_ORDER = ["classic", "ocean", "forest", "rose", "darkWood"];
  const BOARD_THEMES = {
    classic: {
      label: "Classic",
      light: "#eed7ad",
      dark: "#b88761",
      whitePiece: "#f0ece2",
      blackPiece: "#172033",
      pieceOutline: "rgba(0, 0, 0, 0.82)",
      whiteStroke: "rgba(0, 0, 0, 0.9)",
      blackStroke: "rgba(255, 255, 255, 0.12)",
      whiteShadow: "0 1px 0 rgba(0, 0, 0, 0.62), 0 1px 1px rgba(0, 0, 0, 0.35)",
      blackShadow: "0 1px 0 rgba(255, 255, 255, 0.08), 0 1px 1px rgba(0, 0, 0, 0.28)",
      lastMove: "rgba(216, 154, 30, 0.72)"
    },
    ocean: {
      label: "Ocean",
      light: "#cfe2f3",
      dark: "#456fd0",
      whitePiece: "#eef2ec",
      blackPiece: "#18283e",
      pieceOutline: "rgba(0, 0, 0, 0.8)",
      whiteStroke: "rgba(0, 0, 0, 0.9)",
      blackStroke: "rgba(255, 255, 255, 0.14)",
      whiteShadow: "0 1px 0 rgba(0, 0, 0, 0.60), 0 1px 1px rgba(0, 0, 0, 0.34)",
      blackShadow: "0 1px 0 rgba(255, 255, 255, 0.09), 0 1px 1px rgba(0, 0, 0, 0.24)",
      lastMove: "rgba(37, 183, 201, 0.68)"
    },
    forest: {
      label: "Forest",
      light: "#d8f0ab",
      dark: "#527d27",
      whitePiece: "#f0f1e6",
      blackPiece: "#1b2d3d",
      pieceOutline: "rgba(0, 0, 0, 0.82)",
      whiteStroke: "rgba(0, 0, 0, 0.9)",
      blackStroke: "rgba(255, 255, 255, 0.16)",
      whiteShadow: "0 1px 0 rgba(0, 0, 0, 0.62), 0 1px 1px rgba(0, 0, 0, 0.35)",
      blackShadow: "0 1px 0 rgba(255, 255, 255, 0.10), 0 1px 1px rgba(0, 0, 0, 0.24)",
      lastMove: "rgba(51, 170, 85, 0.68)"
    },
    rose: {
      label: "Rose",
      light: "#efd1dc",
      dark: "#a84a65",
      whitePiece: "#e6d6dc",
      blackPiece: "#1d2333",
      pieceOutline: "rgba(0, 0, 0, 0.78)",
      whiteStroke: "rgba(0, 0, 0, 0.88)",
      blackStroke: "rgba(255, 255, 255, 0.12)",
      whiteShadow: "0 1px 0 rgba(0, 0, 0, 0.55), 0 1px 1px rgba(0, 0, 0, 0.28)",
      blackShadow: "0 1px 0 rgba(255, 255, 255, 0.08), 0 1px 1px rgba(0, 0, 0, 0.24)",
      lastMove: "rgba(217, 76, 117, 0.66)"
    },
    darkWood: {
      label: "Dark Wood",
      light: "#d5b07a",
      dark: "#6b452a",
      whitePiece: "#e7dcc9",
      blackPiece: "#161616",
      pieceOutline: "rgba(0, 0, 0, 0.88)",
      whiteStroke: "rgba(0, 0, 0, 0.9)",
      blackStroke: "rgba(255, 255, 255, 0.10)",
      whiteShadow: "0 1px 0 rgba(0, 0, 0, 0.24), 0 0 1px rgba(0, 0, 0, 0.22)",
      blackShadow: "0 1px 0 rgba(255, 255, 255, 0.10), 0 1px 1px rgba(0, 0, 0, 0.18)",
      lastMove: "rgba(208, 134, 25, 0.68)"
    }
  };

  const state = {
    replayGame: null,
    parsedMoves: [],
    currentPlyIndex: 0,
    outputLocale: "EN",
    language: "vi",
    isInputCollapsed: false,
    boardTheme: "classic",
    lastError: ""
  };

  let preventAccidentalZoomInstalled = false;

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

  function t(key, values) {
    const pack = TEXT[state.language] || TEXT.vi;
    const extraPack = EXTRA_TEXT[state.language] || {};
    let text = extraPack[key] || pack[key] || TEXT.vi[key] || key;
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

  function parseMoveText(inputText, locale) {
    const selectedLocale = locale === "AUTO" ? detectNotationLocale(inputText) : locale;
    const game = new root.Chess();
    const tokens = tokenizeMoveText(inputText);
    const commentLines = extractRoundTripCommentLines(inputText);
    const moves = [];

    for (let index = 0; index < tokens.length; index++) {
      const parsed = parseAnnotationFromSan(tokens[index]);
      if (!parsed.san) {
        continue;
      }

      const sanEnInput = selectedLocale === "VI" ? convertViSanToEnSan(parsed.san) : parsed.san;
      const move = game.move(sanEnInput, { sloppy: true });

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
        to: move.to
      });
    }

    const unmatchedComments = attachRoundTripComments(moves, commentLines, selectedLocale);

    return {
      locale: selectedLocale,
      moves: moves,
      unmatchedComments: unmatchedComments
    };
  }

  function buildGameToPly(ply) {
    const game = new root.Chess();
    const safePly = Math.max(0, Math.min(ply, state.parsedMoves.length));

    for (let index = 0; index < safePly; index++) {
      const move = game.move(state.parsedMoves[index].sanEn, { sloppy: true });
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
    const theme = BOARD_THEMES[state.boardTheme] || BOARD_THEMES.classic;
    const target = document.body;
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

    const button = document.getElementById("boardThemeButton");
    if (button) {
      button.textContent = isMobileReplayLayout() ? t("boardThemeMobile") : t("boardTheme", { theme: theme.label });
      button.title = t("boardTheme", { theme: theme.label });
    }
  }

  function cycleBoardTheme() {
    const currentIndex = BOARD_THEME_ORDER.indexOf(state.boardTheme);
    const nextIndex = currentIndex < 0 ? 0 : (currentIndex + 1) % BOARD_THEME_ORDER.length;
    state.boardTheme = BOARD_THEME_ORDER[nextIndex];
    applyBoardTheme();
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

  function renderBoard() {
    const board = document.getElementById("replayBoard");
    if (!board) {
      return;
    }

    const game = buildGameToPly(state.currentPlyIndex);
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

      const piece = game.get(square);
      if (piece) {
        const pieceEl = document.createElement("span");
        pieceEl.className = "piece " + (piece.color === "w" ? "white-piece" : "black-piece");
        pieceEl.textContent = PIECES[piece.color][piece.type] || "";
        squareEl.appendChild(pieceEl);
      }

      if (lastMove && lastMove.to === square) {
        renderBoardAnnotationBadge(squareEl, lastMove);
      }

      board.appendChild(squareEl);
    });
  }

  function formatMoveWithAnnotation(move) {
    if (!move) {
      return "";
    }
    return formatSan(move.sanEn, state.outputLocale) + (move.annotation || "");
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
    san.textContent = formatSan(move.sanEn, state.outputLocale);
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
    for (let index = 0; index < state.parsedMoves.length; index += 2) {
      const row = document.createElement("div");
      const number = document.createElement("span");
      const whiteMove = state.parsedMoves[index];
      const blackMove = state.parsedMoves[index + 1];
      const white = buildMoveChip(whiteMove, index + 1);
      const black = blackMove ? buildMoveChip(blackMove, index + 2) : buildMoveChip(null, index + 2);

      row.className = "move-row";
      number.className = "move-number";
      number.textContent = Math.floor(index / 2) + 1 + ".";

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

    if (replayStatus) {
      replayStatus.textContent = currentMove ?
        t("moveStatus", {
          ply: state.currentPlyIndex,
          total: state.parsedMoves.length,
          moveNumber: currentMove.moveNumber,
          dots: currentMove.color === "b" ? "..." : ".",
          move: formatMoveWithAnnotation(currentMove)
        }) :
        t("moveZero", { total: state.parsedMoves.length });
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
    move.comment = comment || "";
    renderMoveList();
    scrollCurrentMoveIntoView();

    const editor = document.getElementById("commentEditor");
    if (editor) {
      editor.classList.toggle("has-comment", Boolean(move.comment && move.comment.trim()));
    }
  }

  function renderAll() {
    renderBoard();
    renderMoveList();
    renderStatus();
    scrollCurrentMoveIntoView();
  }

  function goToPly(ply) {
    state.currentPlyIndex = Math.max(0, Math.min(ply, state.parsedMoves.length));
    renderAll();
  }

  function setParseStatus(message, kind) {
    const status = document.getElementById("parseStatus");
    if (!status) {
      return;
    }
    status.className = "parse-status" + (kind ? " " + kind : "");
    status.textContent = message || "";
  }

  function loadGameFromInput() {
    const input = document.getElementById("notationInput");
    const inputSelect = document.getElementById("inputNotationSelect");
    const outputSelect = document.getElementById("outputNotationSelect");
    const text = input ? input.value : "";
    const selectedLocale = inputSelect ? inputSelect.value : "AUTO";

    try {
      const parsed = parseMoveText(text, selectedLocale);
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
    } catch (error) {
      state.parsedMoves = [];
      state.currentPlyIndex = 0;
      setParseStatus(error && error.message ? error.message : String(error), "error");
      renderAll();
    }
  }

  function clearInputAndGame() {
    const input = document.getElementById("notationInput");
    if (input) {
      input.value = "";
    }
    state.parsedMoves = [];
    state.currentPlyIndex = 0;
    setInputCollapsed(false);
    setParseStatus("", "");
    renderAll();
  }

  function applyAnnotation(annotation) {
    if (state.currentPlyIndex <= 0 || state.currentPlyIndex > state.parsedMoves.length) {
      setParseStatus(t("noMoveToAnnotate"), "error");
      return;
    }
    state.parsedMoves[state.currentPlyIndex - 1].annotation = annotation || "";
    setParseStatus(annotation ? t("annotationSet", { annotation: annotation }) : t("annotationCleared"), "success");
    renderAll();
  }

  function buildAnnotatedCopyText() {
    const lines = [];
    for (let index = 0; index < state.parsedMoves.length; index += 2) {
      const white = state.parsedMoves[index] ? formatMoveWithAnnotation(state.parsedMoves[index]) : "";
      const black = state.parsedMoves[index + 1] ? formatMoveWithAnnotation(state.parsedMoves[index + 1]) : "";
      lines.push((Math.floor(index / 2) + 1) + ". " + white + (black ? " " + black : ""));
    }
    return lines.join("\n");
  }

  function buildCommentLine(move) {
    const marker = move.color === "b" ? move.moveNumber + "..." : move.moveNumber + ".";
    const comment = (move.comment || "").trim().replace(/\r?\n/g, " / ");
    return "\u2192 " + marker + " " + formatMoveWithAnnotation(move) + ": " + comment;
  }

  function buildAnnotatedCopyTextWithComments() {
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
    return lines.join("\n");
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

    if (loadButton) loadButton.addEventListener("click", loadGameFromInput);
    if (clearButton) clearButton.addEventListener("click", clearInputAndGame);
    if (copyButton) copyButton.addEventListener("click", copyAnnotatedMoves);
    if (copyWithCommentsButton) copyWithCommentsButton.addEventListener("click", copyAnnotatedMovesWithComments);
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
        renderAll();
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
    renderAll();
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
