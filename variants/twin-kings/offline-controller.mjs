import { TwinKings } from "./engine.mjs";
import { createBotRunner } from "./bot-runner.mjs";
import { createManualReview } from "./manual-review.mjs";
import { labels, notation, resultText } from "./offline-text.mjs";
import {
  archiveOnline, decodeSession, HISTORY_PREFIX, newSession, preserveUnreadableSession,
  restoreSession, retireSession, savedGames, saveSession
} from "./offline-session.mjs";

export { newSession, restoreSession } from "./offline-session.mjs";

const FILES = "abcdefgh";
const element = id => document.getElementById(id);

function button(text) {
  const node = document.createElement("button");
  node.type = "button";
  node.textContent = text;
  return node;
}

function frame(game, move = null, number = null) {
  return { board: game.board(), fen: game.fen(), status: game.status(), turn: game.turn(), move, number };
}

function timeline(game) {
  const replay = new TwinKings(game.exportState().initialFen);
  const frames = [frame(replay)];
  for (const move of game.history()) {
    const number = replay.fen().split(" ")[5];
    replay.makeMove(move);
    frames.push(frame(replay, move, number));
  }
  return frames;
}

export function createOfflineController({ preferences, renderPiece, playSound, report }) {
  const board = element("twinKingsBoard");
  const ranks = element("rankCoordinates");
  const files = element("fileCoordinates");
  const status = element("status");
  const undo = element("undoButton");
  const redo = element("redoButton");
  const gamePanel = element("twinKingsHistoryPanel");
  const moves = element("twinKingsMoves");
  const replayInfo = element("twinKingsReplayInfo");
  const replayControls = element("twinKingsReplayControls");
  const historyDialog = element("twinKingsHistoryDialog");
  const savedList = element("twinKingsSavedGames");
  const promotionDialog = element("twinKingsPromotion");
  const choices = element("twinKingsPromotionChoices");
  let session = null;
  let frames = [];
  let replay = null;
  let selected = null;
  let pendingPromotion = null;
  let pointer = null;
  let ghost = null;
  let preserveBeforeSave = false;
  const bot = createBotRunner();
  const manual = createManualReview({ report, refreshMoves: renderMoves });
  let botTicket = null;
  let roomView = null;
  let premove = null;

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
      if (preserveBeforeSave) {
        preserveUnreadableSession(localStorage);
        preserveBeforeSave = false;
      }
      const { soundEnabled, showLegalMoves } = preferences();
      session.settings = { soundEnabled, showLegalMoves };
      saveSession(localStorage, session);
    } catch {
      report("storage");
    }
  }

  function displayedFrame() {
    return replay ? replay.frames[replay.ply] : frames.at(-1);
  }

  function pieceAt(square) {
    return displayedFrame().board[8 - Number(square[1])][FILES.indexOf(square[0])];
  }

  function pieceOf(symbol) {
    return { type: symbol.toLowerCase(), color: symbol === symbol.toUpperCase() ? "w" : "b" };
  }

  function editing() {
    return session && !replay && !pendingPromotion && !historyDialog.open && frames.at(-1).status.state === "ongoing" &&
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
    status.className = "";
    if (outcome.state !== "ongoing") {
      status.textContent = resultText(outcome, copy);
      status.classList.add(outcome.state === "win" ? "danger" : "neutral");
    } else {
      const color = view.turn === "w" ? copy.white : copy.black;
      const checks = outcome.checkedKings.length;
      const turn = botTurn() ? color + " · " + copy.thinking : color + " " + copy.turn;
      status.textContent = turn + (checks ? " · " + (checks === 2 ? copy.doubleCheck : copy.check) : "");
      status.classList.add(checks ? "danger" : view.turn === "w" ? "white-turn" : "black-turn");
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
        if (!replay && (name === premove?.from || name === premove?.to)) node.classList.add("twin-online-premove");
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
    board.setAttribute("aria-disabled", String(!playable() && !queuing()));
    focusTarget?.focus({ preventScroll: true });
  }

  function renderMoves() {
    const copy = labels(preferences().language);
    const viewed = replay?.frames ?? frames;
    const gameId = replay?.gameId ?? session.gameId;
    const fragment = document.createDocumentFragment();
    for (let ply = 1; ply < viewed.length; ply++) {
      const turn = viewed[ply];
      const row = document.createElement("div");
      row.className = "history-row";
      const number = document.createElement("span");
      number.className = "move-number";
      number.textContent = turn.number + (turn.move.color === "w" ? "." : "…");
      const review = manual.note(gameId, viewed, ply);
      const action = button(notation(turn.move, turn.status, copy) + (review.grade ? " " + review.grade : ""));
      if (review.comment) action.title = review.comment;
      action.classList.add("move-history-item");
      action.dataset.ply = ply;
      if (replay?.ply === ply || (!replay && ply === viewed.length - 1)) {
        action.classList.add("active");
        action.setAttribute("aria-current", "step");
      }
      row.append(number, action);
      fragment.append(row);
    }
    const scrollTop = moves.scrollTop;
    moves.replaceChildren(fragment);
    moves.scrollTop = replay ? scrollTop : moves.scrollHeight;
    replayInfo.hidden = !replay;
    replayControls.hidden = !replay;
    if (replay) {
      const last = viewed.length - 1;
      const outcome = viewed[last].status;
      const result = outcome.state === "ongoing" ? "" : " · " + resultText(outcome, copy);
      replayInfo.textContent = copy.replay + " · " + replay.ply + " / " + last + result;
      for (const node of replayControls.querySelectorAll("button")) {
        const command = node.dataset.twinReplay;
        node.disabled = (["first", "previous"].includes(command) && replay.ply === 0) ||
          (["last", "next"].includes(command) && replay.ply === last);
      }
    }
    manual.render(replay, copy);
  }

  function render() {
    if (!session) return;
    const copy = labels(preferences().language);
    for (const node of document.querySelectorAll("[data-twin-label]")) node.textContent = copy[node.dataset.twinLabel];
    renderBoard();
    renderStatus();
    renderMoves();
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
    const result = session.game.makeMove(move);
    if (!result) return;
    frames.push(frame(session.game, result, frames.at(-1).fen.split(" ")[5]));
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

  board.addEventListener("pointerdown", event => {
    const square = findSquare(event.target);
    if ((!playable() && !queuing()) || !square || event.button !== 0 || !event.isPrimary) return;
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
    if (!pointer || pointer.id !== event.pointerId) return;
    const start = pointer.square;
    const destination = findSquare(document.elementFromPoint(event.clientX, event.clientY));
    const dragged = Boolean(ghost);
    clearPointer();
    if (destination && (dragged ? destination !== start : destination === start)) tap(destination);
  });
  board.addEventListener("pointercancel", clearPointer);
  board.addEventListener("lostpointercapture", clearPointer);
  window.addEventListener("blur", clearPointer);
  board.addEventListener("click", event => {
    if (event.detail === 0) tap(findSquare(event.target));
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
        const date = new Date(entry.finishedAt).toLocaleString(locale);
        const mode = entry.mode === "bot" ? " · " + copy.botMode +
          " (" + copy[entry.playerColor === "w" ? "white" : "black"] + ")" :
          entry.mode === "online" ? " · " + copy.onlineMode : "";
        const node = button(date + " · " + (resultText(entry, copy) ?? copy.replay) + mode);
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
      const savedFrames = timeline(saved.game);
      if (saved.result) Object.assign(savedFrames.at(-1).status, saved.result);
      clearInput();
      cancelBot();
      historyDialog.close();
      replay = { frames: savedFrames, gameId: saved.gameId, ply: savedFrames.length - 1 };
      render();
    } catch {
      historyDialog.close();
      report("restore");
    }
  });
  moves.addEventListener("click", event => {
    const ply = event.target.closest("[data-ply]")?.dataset.ply;
    if (ply === undefined) return;
    premove = null;
    clearInput();
    cancelBot();
    replay = { frames: replay?.frames ?? frames, gameId: replay?.gameId ?? session.gameId, ply: Number(ply) };
    render();
    moves.querySelector('[data-ply="' + ply + '"]')?.focus({ preventScroll: true });
  });
  replayControls.addEventListener("click", event => {
    const command = event.target.closest("[data-twin-replay]")?.dataset.twinReplay;
    if (!replay || !command) return;
    const last = replay.frames.length - 1;
    if (command === "live") replay = null;
    else if (command === "first") replay.ply = 0;
    else if (command === "last") replay.ply = last;
    else if (command === "next") replay.ply = Math.min(last, replay.ply + 1);
    else replay.ply = Math.max(0, replay.ply - 1);
    render();
    if (command === "live") scheduleBot();
  });

  function load(next, save) {
    const nextFrames = timeline(next.game);
    cancelBot();
    clearInput();
    replay = null;
    premove = null;
    session = next;
    roomView = next.online?.state() ?? null;
    frames = nextFrames;
    if (roomView) updateOnline(roomView, true);
    if (save) persist();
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
      if (restarted || next.seat !== previous.snapshot.seat) session.flipped = next.seat === "b";
      if (restarted || newPly < oldPly || next.phase !== "playing") premove = null;
      if (moved || restarted || next.phase !== "playing") clearInput();
      if (replay?.gameId === session.gameId && (restarted || newPly < oldPly)) replay = null;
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
    activate(next, save) {
      if (save && session?.finishedAt && !session.online) {
        try {
          retireSession(localStorage, session);
        } catch {
          report("storage");
          return false;
        }
      }
      preserveBeforeSave = save;
      gamePanel.hidden = false;
      board.hidden = false;
      load(next, save);
      return true;
    },
    deactivate() {
      try {
        if (!session.online) retireSession(localStorage, session);
      } catch {
        report("storage");
      }
      clearInput();
      cancelBot();
      if (historyDialog.open) historyDialog.close();
      board.hidden = true;
      gamePanel.hidden = true;
      session = null;
      replay = null;
      roomView = null;
      premove = null;
    },
    render,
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
      const move = session.game.redoMove();
      if (!move) {
        scheduleBot();
        return;
      }
      frames.push(frame(session.game, move, frames.at(-1).fen.split(" ")[5]));
      if (botTurn()) {
        const reply = session.game.redoMove();
        if (reply) frames.push(frame(session.game, reply, frames.at(-1).fen.split(" ")[5]));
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
