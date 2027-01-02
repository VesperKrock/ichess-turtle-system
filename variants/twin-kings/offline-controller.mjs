import { TwinKings } from "./engine.mjs";
import { createBotRunner } from "./bot-runner.mjs";
import { createReview, encodeReview, formatReviewText, HANDOFF_PREFIX } from "./manual-review.mjs?v=r2-visual";
import { compactNotation, labels, notation, resultText, sourceQualifier } from "./offline-text.mjs?v=r2-visual";
import {
  archiveOnline, decodeSession, HISTORY_PREFIX, newSession, preserveUnreadableSession,
  archiveSession, restoreSession, retireSession, savedGames, saveSession
} from "./offline-session.mjs?v=4pc-r3";

export { newSession, restoreSession } from "./offline-session.mjs?v=4pc-r3";

const FILES = "abcdefgh";
const element = id => document.getElementById(id);

function button(text) {
  const node = document.createElement("button");
  node.type = "button";
  node.textContent = text;
  return node;
}

function frame(game, move = null, number = null, legal = []) {
  return { board: game.board(), fen: game.fen(), status: game.status(), turn: game.turn(), move, number,
    qualifier: move ? sourceQualifier(move, legal) : "" };
}

function timeline(game) {
  const replay = new TwinKings(game.exportState().initialFen);
  const frames = [frame(replay)];
  for (const move of game.history()) {
    const number = replay.fen().split(" ")[5];
    const legal = replay.legalMoves();
    replay.makeMove(move);
    frames.push(frame(replay, move, number, legal));
  }
  return frames;
}

export function createOfflineController({ preferences, translate, renderMaterial, renderPiece, playSound, report, createAnnotations }) {
  const board = element("twinKingsBoard");
  const ranks = element("rankCoordinates");
  const files = element("fileCoordinates");
  const status = element("status");
  const undo = element("undoButton");
  const redo = element("redoButton");
  const gamePanel = element("twinKingsHistoryPanel");
  const historySlot = element("twinKingsHistorySlot");
  const moves = element("twinKingsMoves");
  const historyDialog = element("twinKingsHistoryDialog");
  const savedList = element("twinKingsSavedGames");
  const promotionDialog = element("twinKingsPromotion");
  const choices = element("twinKingsPromotionChoices");
  let session = null;
  let frames = [];
  let selected = null;
  let pendingPromotion = null;
  let pointer = null;
  let ghost = null;
  const bot = createBotRunner();
  let botTicket = null;
  let roomView = null;
  let premove = null;
  const annotations = createAnnotations({
    board, columns: 8,
    positionOf(square) {
      if (!session || !/^[a-h][1-8]$/.test(square)) return null;
      const file = FILES.indexOf(square[0]);
      const rank = Number(square[1]);
      return session.flipped ? { row: rank - 1, col: 7 - file } : { row: 8 - rank, col: file };
    }
  });
  const noteTools = window.IChessBoardAnnotations.mountTools({
    board, host: board.closest(".board-area"), annotations, language: () => preferences().language, kind: "twin-kings"
  });

  function clearPointer() {
    const id = pointer?.id;
    pointer = null;
    if (id !== undefined && board.hasPointerCapture(id)) board.releasePointerCapture(id);
    ghost?.remove();
    ghost = null;
  }

  function clearInput() {
    clearPointer();
    selected = null;
    pendingPromotion = null;
    if (promotionDialog.open) promotionDialog.close();
  }

  function persist() {
    if (!session || session.online) return;
    try {
      const { soundEnabled, showLegalMoves } = preferences();
      session.settings = { soundEnabled, showLegalMoves };
      saveSession(localStorage, session);
    } catch {
      report("storage");
    }
  }

  function displayedFrame() {
    return frames.at(-1);
  }

  function pieceAt(square) {
    return displayedFrame().board[8 - Number(square[1])][FILES.indexOf(square[0])];
  }

  function pieceOf(symbol) {
    return { type: symbol.toLowerCase(), color: symbol === symbol.toUpperCase() ? "w" : "b" };
  }

  function editing() {
    return session && !pendingPromotion && !historyDialog.open && frames.at(-1).status.state === "ongoing" &&
      (!session.online || roomView.connected && !roomView.busy && roomView.snapshot.phase === "playing");
  }

  function botTurn() {
    return editing() && session.mode === "bot" && session.game.turn() === session.botColor;
  }

  function playable() {
    return editing() && !botTurn() && (!session.online || roomView.snapshot.seat === session.game.turn());
  }

  function queuing() {
    return session?.online && editing() && roomView.snapshot.seat !== session.game.turn();
  }

  function canUndo() {
    if (session.online) return false;
    const opening = session.mode === "bot" && frames[1]?.move.color === session.botColor ? 1 : 0;
    return editing() && frames.length - 1 > opening;
  }

  function cancelBot() {
    botTicket = null;
    bot.cancel();
  }

  function scheduleBot() {
    if (!botTurn() || botTicket) return;
    const { game, gameId } = session;
    const ticket = { gameId, fen: game.fen() };
    botTicket = ticket;
    bot.request(game, gameId).then(answer => {
      if (botTicket !== ticket) return;
      botTicket = null;
      if (!answer || !botTurn() || session.game !== game || session.gameId !== ticket.gameId || game.fen() !== ticket.fen) return;
      commit(answer.move);
    });
  }

  function ownPiece(square) {
    const symbol = pieceAt(square);
    return symbol && pieceOf(symbol).color === (session.online ? roomView.snapshot.seat : session.game.turn());
  }

  function renderStatus() {
    const view = displayedFrame();
    const copy = labels(preferences().language);
    const outcome = view.status;
    const room = roomView?.snapshot;
    status.className = "";
    if (outcome.state !== "ongoing") {
      status.textContent = resultText(outcome, copy);
      status.classList.add(!room && outcome.state === "win" ? "danger" : "neutral");
    } else if (room && !roomView.connected) {
      status.textContent = translate("onlineBackendOffline");
      status.classList.add("warning");
    } else if (room?.phase === "lobby") {
      status.textContent = translate(room.occupied.w && room.occupied.b ? "onlineNotStarted" : "onlineWaitingStatus");
      status.classList.add("neutral");
    } else {
      const color = view.turn === "w" ? copy.white : copy.black;
      const checks = outcome.checkedKings.length;
      const turn = room ? translate(room.seat === view.turn ? "onlineYourTurn" : "onlineWaitingOpponent") :
        botTurn() ? color + " · " + copy.thinking : translate(view.turn === "w" ? "whiteToMove" : "blackToMove");
      status.textContent = turn + (checks ? " · " + (checks === 2 ? copy.doubleCheck : copy.check) : "");
      status.classList.add(checks ? "danger" : room ? "neutral" : view.turn === "w" ? "white-turn" : "black-turn");
    }
    board.setAttribute("aria-label", copy.board);
  }

  function renderBoard() {
    const view = displayedFrame();
    const { showLegalMoves, language } = preferences();
    const copy = labels(language);
    const targets = showLegalMoves && selected && playable() ?
      new Map(session.game.legalMoves().filter(move => move.from === selected).map(move => [move.to, move])) :
      new Map();
    const focused = board.contains(document.activeElement) ? document.activeElement.dataset.square : null;
    const rankNodes = [];
    const fileNodes = [];
    const squares = document.createDocumentFragment();
    let focusTarget = null;
    for (let row = 0; row < 8; row++) {
      const rank = session.flipped ? row + 1 : 8 - row;
      const separator = document.createElement("span");
      separator.textContent = rank;
      rankNodes.push(separator);
      for (let column = 0; column < 8; column++) {
        const file = session.flipped ? 7 - column : column;
        if (row === 0) {
          const label = document.createElement("span");
          label.textContent = FILES[file];
          fileNodes.push(label);
        }
        const name = FILES[file] + rank;
        const node = button("");
        node.dataset.square = name;
        node.className = "square " + ((file + rank) % 2 ? "dark" : "light");
        const code = view.board[8 - rank][file];
        if (code) {
          const piece = pieceOf(code);
          node.dataset.piece = code;
          renderPiece(node, piece);
          node.classList.add(piece.color === "w" ? "white-piece" : "black-piece");
          node.setAttribute("aria-label", name + " · " + copy[piece.type] + " " +
            copy[piece.color === "w" ? "white" : "black"]);
        } else {
          node.setAttribute("aria-label", name);
        }
        if (name === selected) node.classList.add("selected");
        if (name === premove?.from || name === premove?.to) node.classList.add("twin-online-premove");
        const target = targets.get(name);
        if (target) node.classList.add(target.captured ? "legal-capture" : "legal-move");
        if (name === view.move?.from || name === view.move?.to) node.classList.add("last-move");
        if (view.status.checkedKings.includes(name)) node.classList.add("checked-king");
        if (name === focused) focusTarget = node;
        squares.append(node);
      }
    }
    ranks.replaceChildren(...rankNodes);
    files.replaceChildren(...fileNodes);
    board.replaceChildren(squares);
    annotations.draw();
    board.setAttribute("aria-disabled", String(!playable() && !queuing()));
    focusTarget?.focus({ preventScroll: true });
  }

  function renderMoves() {
    const { language } = preferences();
    const copy = labels(language);
    const locale = language === "vi" ? "VI" : "EN";
    const fragment = document.createDocumentFragment();
    for (let ply = 1; ply < frames.length;) {
      const turn = frames[ply];
      const row = document.createElement("div");
      const number = document.createElement("span");
      row.className = "history-row";
      number.className = "move-number";
      number.textContent = turn.number + ".";
      row.append(number);
      for (const color of ["w", "b"]) {
        const cell = document.createElement("span");
        cell.className = "move-history-item";
        cell.dataset.color = color;
        const current = frames[ply];
        if (current?.move.color === color) {
          cell.textContent = compactNotation(current.move, current.qualifier, current.status, locale);
          cell.title = notation(current.move, current.status, copy);
          cell.dataset.ply = ply;
          if (ply === frames.length - 1) {
            cell.classList.add("active");
            cell.setAttribute("aria-current", "step");
          }
          ply++;
        }
        row.append(cell);
      }
      fragment.append(row);
    }
    moves.replaceChildren(fragment);
    moves.scrollTop = moves.scrollHeight;
  }

  function render() {
    if (!session) return;
    const copy = labels(preferences().language);
    for (const node of document.querySelectorAll("[data-twin-label]")) node.textContent = copy[node.dataset.twinLabel];
    renderBoard();
    noteTools.refresh();
    renderStatus();
    renderMoves();
    renderMaterial(displayedFrame().board);
    undo.disabled = !canUndo();
    redo.disabled = Boolean(session.online) || !editing() || !session.game.exportState().redo.length;
  }

  function commit(move) {
    if (session.online) {
      const { from, to, promotion } = move;
      const queue = move.queue;
      clearInput();
      if (queue) {
        if (queuing()) premove = { from, to, promotion };
        renderBoard();
        return;
      }
      if (playable()) {
        premove = null;
        session.online.act("move", { from, to, promotion });
      }
      return;
    }
    const legal = session.game.legalMoves();
    const result = session.game.makeMove(move);
    if (!result) return;
    frames.push(frame(session.game, result, frames.at(-1).fen.split(" ")[5], legal));
    clearInput();
    persist();
    render();
    playSound(result.captured ? "capture" : frames.at(-1).status.checkedKings.length ? "check" : "move");
    scheduleBot();
  }

  function choosePromotion(options) {
    pendingPromotion = options;
    const copy = labels(preferences().language);
    choices.replaceChildren(...options.map(move => {
      const option = button("");
      option.dataset.promotion = move.promotion;
      option.setAttribute("aria-label", copy[move.promotion]);
      renderPiece(option, { type: move.promotion, color: move.color });
      return option;
    }));
    render();
    promotionDialog.showModal();
  }

  function tap(square) {
    if ((!playable() && !queuing()) || !square) return;
    if (queuing() && selected && selected !== square && !ownPiece(square)) {
      const color = roomView.snapshot.seat;
      const move = { from: selected, to: square, color, queue: true };
      if (pieceAt(selected)?.toLowerCase() === "p" && square[1] === (color === "w" ? "8" : "1")) {
        choosePromotion(["r", "b", "n"].map(promotion => ({ ...move, promotion })));
      } else {
        commit(move);
      }
      return;
    }
    if (queuing() && !selected && square === premove?.to) premove = null;
    const options = selected ? session.game.legalMoves().filter(move => move.from === selected && move.to === square) : [];
    if (options.length) {
      if (options[0].promotion) choosePromotion(options);
      else commit(options[0]);
      return;
    }
    selected = selected !== square && ownPiece(square) ? square : null;
    renderBoard();
  }

  function findSquare(target) {
    const node = target?.closest("[data-square]");
    return board.contains(node) ? node.dataset.square : null;
  }

  board.addEventListener("contextmenu", event => event.preventDefault());
  board.addEventListener("pointerdown", event => {
    const square = findSquare(event.target);
    if (!session || !square || !event.isPrimary) return;
    if (event.button === 2) {
      event.preventDefault();
      if (!pointer && !pendingPromotion) annotations.start(square);
      return;
    }
    if (event.button !== 0) return;
    annotations.cancel();
    annotations.clear();
    if (!playable() && !queuing()) return;
    pointer = { id: event.pointerId, square, x: event.clientX, y: event.clientY };
    board.setPointerCapture(event.pointerId);
  });
  board.addEventListener("pointermove", event => {
    if (!pointer || pointer.id !== event.pointerId) return;
    if (!ghost && Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) >= 6 && ownPiece(pointer.square)) {
      selected = pointer.square;
      ghost = document.createElement("div");
      const piece = pieceOf(pieceAt(selected));
      ghost.className = "drag-ghost " + (piece.color === "w" ? "white-piece" : "black-piece");
      renderPiece(ghost, piece);
      element("drag-layer").append(ghost);
      renderBoard();
    }
    if (ghost) {
      ghost.style.left = event.clientX + "px";
      ghost.style.top = event.clientY + "px";
    }
  });
  board.addEventListener("pointerup", event => {
    if (event.button === 2) {
      event.preventDefault();
      if (annotations.finish(findSquare(document.elementFromPoint(event.clientX, event.clientY)))) annotations.draw();
      return;
    }
    if (event.button !== 0 || !pointer || pointer.id !== event.pointerId) return;
    const start = pointer.square;
    const destination = findSquare(document.elementFromPoint(event.clientX, event.clientY));
    const dragged = Boolean(ghost);
    clearPointer();
    if (destination && (dragged ? destination !== start : destination === start)) tap(destination);
  });
  board.addEventListener("pointercancel", clearPointer);
  board.addEventListener("pointercancel", annotations.cancel);
  board.addEventListener("lostpointercapture", clearPointer);
  window.addEventListener("blur", clearPointer);
  window.addEventListener("blur", annotations.cancel);
  window.addEventListener("pointerup", event => {
    if (event.button === 2) annotations.cancel();
  });
  board.addEventListener("click", event => {
    const square = findSquare(event.target);
    if (event.detail !== 0 || !square) return;
    annotations.clear();
    tap(square);
  });

  choices.addEventListener("click", event => {
    const type = event.target.closest("[data-promotion]")?.dataset.promotion;
    const move = pendingPromotion?.find(candidate => candidate.promotion === type);
    if (move) commit(move);
  });
  promotionDialog.addEventListener("close", () => {
    if (!session || !pendingPromotion || promotionDialog.open) return;
    pendingPromotion = null;
    render();
  });

  element("twinKingsHistoryButton").addEventListener("click", () => {
    premove = null;
    const copy = labels(preferences().language);
    try {
      const entries = savedGames(localStorage);
      const locale = preferences().language === "vi" ? "vi-VN" : "en-GB";
      savedList.replaceChildren(...entries.map(entry => {
        const date = new Date(entry.finishedAt ?? entry.archivedAt).toLocaleString(locale);
        const mode = entry.mode === "bot" ? " · " + copy.botMode +
          " (" + copy[entry.playerColor === "w" ? "white" : "black"] + ")" :
          entry.mode === "online" ? " · " + copy.onlineMode : "";
        const result=entry.phase==="playing" ? (preferences().language==="vi" ? "Chưa hoàn thành" : "Unfinished") : resultText(entry,copy);
        const node = button(date + " · " + (result ?? copy.replay) + mode);
        node.dataset.gameId = entry.gameId;
        return node;
      }));
      if (!entries.length) savedList.textContent = copy.empty;
      cancelBot();
      historyDialog.showModal();
      render();
    } catch {
      report("storage");
    }
  });
  historyDialog.addEventListener("close", () => {
    if (!session) return;
    render();
    scheduleBot();
  });
  savedList.addEventListener("click", event => {
    const gameId = event.target.closest("[data-game-id]")?.dataset.gameId;
    if (!gameId) return;
    try {
      const saved = decodeSession(localStorage.getItem(HISTORY_PREFIX + gameId));
      historyDialog.close();
      openReview(saved);
    } catch {
      historyDialog.close();
      report("restore");
    }
  });
  function openReview(saved = session) {
    const id = crypto.randomUUID();
    const key = HANDOFF_PREFIX + id;
    const url = new URL("replay/", location.href);
    url.searchParams.set("variant", "twin-kings");
    url.hash = id;
    try {
      const result = saved === session && session.online ? roomView.snapshot.result : saved.result;
      const review = createReview(saved.game, result);
      localStorage.setItem(key, JSON.stringify({ text: encodeReview(review), gameId: saved.gameId,
        language: preferences().language, createdAt: Date.now() }));
      window.open(url.href, "_blank", "noopener");
    } catch {
      report("storage");
    }
  }

  function load(next) {
    const nextFrames = timeline(next.game);
    cancelBot();
    clearInput();
    annotations.cancel();
    annotations.clear();
    premove = null;
    session = next;
    roomView = next.online?.state() ?? null;
    frames = nextFrames;
    if (roomView) updateOnline(roomView, true);
    render();
    scheduleBot();
  }

  function updateOnline(view, initial = false) {
    if (!session?.online || !view.snapshot) return;
    const previous = roomView;
    const next = view.snapshot;
    const changed = initial || next.revision !== previous.snapshot.revision;
    roomView = view;
    if (changed) {
      const restarted = next.gameNumber !== previous.snapshot.gameNumber;
      const oldPly = session.game.history().length;
      const newPly = view.boardGame.history().length;
      const moved = session.game.fen() !== view.boardGame.fen() || newPly !== oldPly;
      if (restarted || newPly < oldPly) {
        annotations.cancel();
        annotations.clear();
      }
      if (restarted || next.seat !== previous.snapshot.seat) session.flipped = next.seat === "b";
      if (restarted || newPly < oldPly || next.phase !== "playing") premove = null;
      if (moved || restarted || next.phase !== "playing") clearInput();
      session.game = view.boardGame;
      session.gameId = next.roomId + ":" + next.gameNumber;
      frames = timeline(session.game);
      if (next.result) Object.assign(frames.at(-1).status, next.result);
      if (next.result || next.completed.length) {
        try { archiveOnline(localStorage, next); } catch { report("storage"); }
      }
      if (!initial && !restarted && newPly > oldPly) {
        const latest = frames.at(-1);
        playSound(latest.move.captured ? "capture" : latest.status.checkedKings.length ? "check" : "move");
      }
    }
    if (premove && playable()) {
      const queued = premove;
      premove = null;
      const move = session.game.legalMoves().find(item =>
        item.from === queued.from && item.to === queued.to && item.promotion === queued.promotion);
      if (move) commit(move);
      else session.online.say("premove-invalid");
      render();
      return;
    }
    if (changed || previous.connected !== view.connected || previous.busy !== view.busy) render();
  }

  window.addEventListener("pagehide", cancelBot);
  window.addEventListener("pageshow", event => {
    if (event.persisted) scheduleBot();
  });

  return {
    previewOtherGame(active) {
      board.hidden = active;
      clearInput();
      if (active) cancelBot();
      else scheduleBot();
    },
    activate(next, save) {
      if (save || next.online && session && !session.online) {
        try {
          if (session && !session.online) archiveSession(localStorage,session);
          if (save) {
            preserveUnreadableSession(localStorage);
            const {soundEnabled,showLegalMoves}=preferences();
            next.settings={soundEnabled,showLegalMoves};
            saveSession(localStorage,next);
          }
        } catch {
          report("storage");
          return false;
        }
      }
      gamePanel.hidden = false;
      historySlot.hidden = false;
      board.hidden = false;
      load(next);
      return true;
    },
    deactivate(keepSession = false) {
      try {
        if (session && !session.online) {
          if (keepSession) archiveSession(localStorage,session);
          else retireSession(localStorage, session);
        }
      } catch {
        report("storage");
        return false;
      }
      clearInput();
      cancelBot();
      if (historyDialog.open) historyDialog.close();
      board.hidden = true;
      annotations.cancel();
      annotations.clear();
      gamePanel.hidden = true;
      historySlot.hidden = true;
      session = null;
      roomView = null;
      premove = null;
      return true;
    },
    render,
    drawAnnotations: annotations.draw,
    openReview,
    copyMoves() {
      const review = createReview(session.game, session.online ? roomView.snapshot.result : null);
      const turns = frames.slice(1).map(({ move, qualifier, status, number }) => ({
        color: move.color, moveNumber: number, annotation: "",
        sanVi: compactNotation(move, qualifier, status, "VI"),
        sanEn: compactNotation(move, qualifier, status, "EN")
      }));
      return formatReviewText(review, turns, preferences().language === "vi" ? "VI" : "EN", false);
    },
    renderStatus,
    updateOnline,
    clearInput,
    savePreferences: persist,
    flip() {
      session.flipped = !session.flipped;
      clearInput();
      persist();
      render();
    },
    isFlipped: () => session.flipped,
    matchSettings: () => ({ mode: session.mode, playerColor: session.playerColor }),
    undo() {
      if (!canUndo()) return;
      annotations.clear();
      cancelBot();
      const pair = session.mode === "bot" && session.game.turn() === session.playerColor;
      session.game.undoMove();
      frames.pop();
      if (pair && canUndo()) {
        session.game.undoMove();
        frames.pop();
      }
      clearInput();
      persist();
      render();
      scheduleBot();
    },
    redo() {
      if (session.online || !editing()) return;
      cancelBot();
      const legal = session.game.legalMoves();
      const move = session.game.redoMove();
      if (!move) {
        scheduleBot();
        return;
      }
      annotations.clear();
      frames.push(frame(session.game, move, frames.at(-1).fen.split(" ")[5], legal));
      if (botTurn()) {
        const replies = session.game.legalMoves();
        const reply = session.game.redoMove();
        if (reply) frames.push(frame(session.game, reply, frames.at(-1).fen.split(" ")[5], replies));
      }
      clearInput();
      persist();
      render();
      scheduleBot();
    },
    restart() {
      if (session.online) return;
      this.activate(newSession(session.flipped, session), true);
    }
  };
}
