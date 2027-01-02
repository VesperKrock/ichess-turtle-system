import { FourPlayerGame, SEATS, SQUARES, displayCell, legalMoves, checkingPieces, squareIndex, squareName } from "./engine.mjs";
import { SESSION_KEY, HISTORY_KEY, FOCUS_KEY, HANDOFF_PREFIX, sessionData, decodeSession, defaultPlayers,
  normalizePlayers, moveLabel, moveRows, encodeRecord } from "./record.mjs?v=4pc-r3";
import { node, renderCrossBoard, pieceArt, pieceLabel, artworkLabel, colorPieces, seatLabels, seatAbbreviations, languageText } from "./presentation.mjs?v=4pc-polish";
import { mountOnline } from "./online/controls.mjs?v=ux-p6";
import { ONLINE_ROTATION_KEY, onlineConfig } from "./online/client.mjs?v=4pc-r3";

const BUDGET = 350;
const ONLINE_ACTIVE = "ichessVariants.four-player.onlineActive.v1";
const labels = {
  title:["Cờ Vua Truyền Cảm Hứng","Inspirational Chess"], variant:["Cờ Vua 4 Người","Four-Player Chess"],
  review:["Phân tích ván","Analyze game"], focus:["Chế độ tập trung","Focus mode"], exitFocus:["Thoát chế độ tập trung","Exit focus mode"],
  record:["Biên bản trận đấu","Scoresheet"], history:["Lịch sử ván","Game history"], historySub:["Xem các ván đã lưu","View saved games"],
  settings:["Cài đặt","Settings"], chessType:["Loại cờ","Chess type"], variantType:["Biến thể","Variant"],
  variantName:["Cờ biến thể","Chess variants"], rules:["Luật chơi","Rules"], mode:["Chế độ","Mode"],
  local:["Cùng máy","Local"], setup:["Thiết lập ván","Game setup"], start:["Bắt đầu","Start"], switch:["Thoát ván","Exit game"],
  player:["Người chơi","Player"], you:["Bạn","You"],
  look:["Giao diện","Appearance"], theme:["Theme bàn cờ","Board theme"], rotate:["Xoay bàn","Rotate board"],
  light:["Sáng / Tối","Light / Dark"], language:["Tiếng Việt / English","English / Tiếng Việt"],
  undo:["Hoàn tác","Undo"], redo:["Làm lại","Redo"], resume:["Tiếp tục Bot","Resume Bot"],
  close:["Đóng","Close"], cancel:["Hủy","Cancel"], human:["Người","Human"], bot:["Bot","Bot"],
  name:["Tên (tùy chọn)","Name (optional)"], promotion:["Phong cấp","Promotion"], team:["Đội","Team"],
  points:["Điểm","Score"], out:["Đã bị loại","Eliminated"], thinking:["Bot đang suy nghĩ","Bot is thinking"],
  turn:["Lượt","Turn"], round:["Vòng","Round"], check:["Chiếu","Check"], winner:["Thắng","Winner"],
  draw:["Hòa","Draw"], sharedFirst:["Đồng hạng nhất","Shared first"], empty:["Chưa có ván đã lưu.","No saved games."],
  needHuman:["Cần ít nhất một ghế Người.","Choose at least one Human seat."],
  allOut:["Tất cả người chơi đã bị loại","All human players have been eliminated"],
  officialSaved:["Ván đấu chính thức đã kết thúc và biên bản đã được lưu. Các Bot vẫn có thể thi đấu tiếp để bạn theo dõi.",
    "The official match has ended and its record has been saved. You can watch the bots continue playing."],
  watch:["Tiếp tục xem Bot chơi","Watch the bots continue"], end:["Kết thúc","Finish"],
  official:["Đã chốt phần thi có người thật","Official match concluded"],
  exhibition:["Đang xem Bot biểu diễn · Không tính vào lịch sử","Bot exhibition · Excluded from history"],
  exhibitionMode:["Bot biểu diễn","Bot exhibition"],
  exhibitionResult:["Kết quả biểu diễn Bot","Bot exhibition result"], stopWatching:["Rời phần xem","Stop watching"],
  mobile:["Cờ vua 4 người được tối ưu cho laptop/PC hoặc máy tính bảng nằm ngang.",
    "Four-Player Chess is optimized for a computer or a tablet in landscape."],
  save:["Không lưu được dữ liệu 4PC.","Unable to save 4PC data."],
  credit:["Phát triển bởi Phạm Đức Thắng · Vesper Krock · Phiên bản V3","Developed by Phạm Đức Thắng · Vesper Krock · Version V3"]
};
const themeNames = [
  ["classic","Cổ điển","Classic"],["ocean","Đại dương","Ocean"],["forest","Rừng","Forest"],
  ["rose","Hoa hồng","Rose"],["darkWood","Gỗ tối","Dark Wood"],["iChessRed","iChess Đỏ","iChess Red"]
];
const reasons = {
  lastStanding:["Đã loại ba ghế","Three seats eliminated"], checkmate:["Chiếu bí","Checkmate"], stalemate:["Hết nước hợp lệ","Stalemate"],
  repetition:["Lặp thế ba lần","Threefold repetition"], fiftyMoves:["Luật 50 nước","Fifty-move rule"], insufficient:["Thiếu lực","Insufficient material"],
  timeout:["Hết giờ","Timeout"]
};

const markup = '<div class="four-shell"><div class="app">' +
  '<header class="app-header"><div class="brand"><strong>iChess</strong></div><h1 data-label="title"></h1><div class="match-heading" id="fp-heading"></div></header>' +
  '<div class="workbench"><nav class="review-tools"><button data-action="review" data-label="review"></button><button data-action="focus" aria-pressed="false"></button></nav>' +
  '<aside class="left-panel"><section class="panel score-sheet"><div class="panel-title"><h2 data-label="record"></h2><button data-action="copy">Copy</button></div>' +
  '<div class="record-columns" id="fp-columns"></div><div class="move-history" id="fp-moves"></div></section>' +
  '<button class="history-button" data-action="history"><strong data-label="history"></strong><span data-label="historySub"></span></button>' +
  '<p class="notice" role="status" id="fp-notice"></p></aside>' +
  '<section class="table"><div class="fp-turn-bar"><div id="fp-turn" class="turn" role="status"></div>' +
  '<button id="fp-stop-watch" data-action="endViewing" data-label="stopWatching" hidden></button></div><div class="stage">' +
  '<div id="fp-board" class="fp-board" role="group"></div><div id="fp-seats" class="seats"></div></div></section>' +
  '<aside class="right-panel"><section class="panel settings"><h2 data-label="settings"></h2>' +
  '<label><span data-label="chessType"></span><select disabled><option data-label="variantName"></option></select></label>' +
  '<label><span data-label="variantType"></span><select disabled><option data-label="variant"></option></select></label>' +
  '<label><span data-label="rules"></span><select id="fp-rules" disabled><option>FFA</option><option>Teams</option></select></label>' +
  '<label><span data-label="mode"></span><select disabled><option id="fp-mode" data-label="local"></option></select></label>' +
  '<button class="primary" data-action="setup" data-label="setup"></button><button data-action="switch" data-label="switch"></button></section>' +
  '<section class="panel settings game-controls"><h2 data-label="look"></h2><label><span data-label="theme"></span><select id="fp-theme"></select></label>' +
  '<div class="actions"><button data-action="rotate" data-label="rotate"></button><button data-action="light" data-label="light"></button>' +
  '<button data-action="undo" data-label="undo"></button><button data-action="redo" data-label="redo"></button></div>' +
  '<button data-action="language" data-label="language"></button><button data-action="resume" data-label="resume" hidden></button></section></aside></div>' +
  '<footer data-label="credit"></footer></div><section class="mobile-gate"><strong>iChess</strong><span class="match-heading" data-label="variant"></span><h1 data-label="title"></h1><p data-label="mobile"></p>' +
  '<button data-action="switch" data-label="switch"></button></section>' +
  '<dialog id="fp-setup" aria-labelledby="fp-setup-title"><form id="fp-setup-form"><div class="panel-title"><h2 id="fp-setup-title" data-label="setup"></h2>' +
  '<button type="button" data-action="cancelSetup" data-label="close"></button></div><div class="setup-fields">' +
  '<label><span data-label="variantType"></span><select disabled><option data-label="variant"></option></select></label>' +
  '<label><span data-label="rules"></span><select id="fp-setup-rules"><option>FFA</option><option>Teams</option></select></label></div>' +
  '<div id="fp-setup-seats"></div><p role="status" id="fp-setup-error"></p><div class="dialog-actions"><button type="button" data-action="cancelSetup" data-label="cancel"></button>' +
  '<button class="primary" type="submit" data-label="start"></button></div></form></dialog>' +
  '<dialog id="fp-promotion" aria-labelledby="fp-promotion-title"><div class="panel-title"><h2 id="fp-promotion-title" data-label="promotion"></h2>' +
  '<button data-action="cancelPromotion" data-label="close"></button></div><div class="promotion-options" id="fp-promote-choices"></div></dialog>' +
  '<dialog id="fp-history" aria-labelledby="fp-history-title"><div class="panel-title"><h2 id="fp-history-title" data-label="history"></h2>' +
  '<button data-action="closeHistory" data-label="close"></button></div><div id="fp-history-list" class="history-list"></div></dialog>' +
  '<dialog id="fp-conclusion" aria-labelledby="fp-conclusion-title"><h2 id="fp-conclusion-title" data-label="allOut"></h2>' +
  '<p data-label="officialSaved"></p><div class="dialog-actions"><button data-action="finishOfficial" data-label="end"></button>' +
  '<button class="primary" data-action="watchBots" data-label="watch"></button></div></dialog></div>';

export function openFourPlayer(host, callbacks, resume = false) {
  const root = host.shadowRoot ?? host.attachShadow({mode:"open"});
  root.innerHTML = markup;
  for (const resource of ["../../assets/room-controls.css?v=ux-p6","./layout.css","./presentation.css?v=4pc-polish","./live.css?v=ux-p6"]) {
    const style = node("link");
    style.rel = "stylesheet";
    style.href = new URL(resource, import.meta.url).href;
    root.prepend(style);
  }
  const $ = id => root.getElementById(id);
  const board = $("fp-board");
  const shell = root.querySelector(".four-shell");
  const findAction = type => root.querySelector('[data-action="' + type + '"]');
  let preferences = callbacks.preferences();
  let storageFailed = false;
  const read = key => { try { return localStorage.getItem(key); } catch { storageFailed = true; return null; } };
  const announce = value => { $("fp-notice").textContent = value; };
  const copy = key => languageText(preferences.language,...labels[key]);
  const makeSession = (ruleset,players) => ({ id:crypto.randomUUID(),rotation:0,players,game:new FourPlayerGame(ruleset) });
  let session;
  const saved = read(SESSION_KEY);
  if (saved) {
    try { session = decodeSession(saved); } catch { storageFailed = true; }
  }
  session ??= makeSession("FFA",defaultPlayers());
  let offlineSession = session;
  let onlineView = null;
  let canonicalSession = null;
  let exhibition = false;
  let observedConclusion = null;
  let exhibitionTimer;
  let selected = -1;
  let pointer = null;
  let ghost = null;
  let promotion = [];
  let worker = null;
  let request = 0;
  let pending = null;
  let watchdog = null;
  let continuePast = false;
  let disposed = false;
  let suppressClick = false;
  let focusMode = read(FOCUS_KEY) === "1";
  const annotations = window.IChessBoardAnnotations.create({ board, columns:14,
    positionOf: square => displayCell(squareIndex(square),session.rotation) });
  const noteTools = window.IChessBoardAnnotations.mountTools({
    board, host: root.querySelector(".settings.game-controls"), annotations, language: () => preferences.language, kind: "four-player"
  });

  const activeGame = () => session.game;
  const seatName = seat => session.players[seat].name || seatLabels(preferences.language)[seat];
  const appears = () => !matchMedia("(pointer: coarse) and (max-width: 900px), (pointer: coarse) and (max-height: 570px)").matches;
  const humanTurn = () => {
    const state = activeGame().state;
    return !exhibition && !state.result && !onlineView?.match.official && (onlineView ? state.turn === onlineView.seat && !state.walking?.[state.turn] :
      session.players[state.turn].type === "human");
  };
  const botPast = () => activeGame().ply < activeGame().length && !continuePast;
  const stopBot = () => {
    request++;
    pending = null;
    clearTimeout(watchdog);
    clearTimeout(exhibitionTimer);
    exhibitionTimer = null;
    worker?.terminate();
    worker = null;
  };

  function history(strict = false) {
    try {
      const data = JSON.parse(localStorage.getItem(HISTORY_KEY) ?? "[]");
      if (strict && !Array.isArray(data)) throw new Error("Invalid history");
      return Array.isArray(data) ? data : [];
    } catch (error) { if (strict) throw error; storageFailed = true; return []; }
  }

  function persist(archive = false, target = session) {
    if (target.recordKind==="Exhibition") return true;
    try {
      const data = sessionData(target);
      if (!onlineView) localStorage.setItem(SESSION_KEY,JSON.stringify(data));
      if (archive && target.game.length) {
        localStorage.setItem(HISTORY_KEY,JSON.stringify([data,...history(true).filter(game=>game.id !== data.id)].slice(0,24)));
      }
      return true;
    } catch { storageFailed = true; announce(copy("save")); return false; }
  }

  function renderRecord() {
    const lang = preferences.language;
    $("fp-columns").replaceChildren(node("span","",copy("round")), ...seatAbbreviations(lang)
      .map((name,seat)=>node("span","seat-" + SEATS[seat],name)));
    const rows = [];
    for (const [round,slots] of moveRows(activeGame().history())) {
      const row = node("div","record-row");
      row.append(node("span","",round));
      slots.forEach(slot => {
        const label = slot ? moveLabel(activeGame().frame(slot.ply-1).state,slot.move,lang) : "–";
        const button = node("button",slot?.ply === activeGame().ply ? "record-active" : "");
        button.type = "button";
        button.textContent=label;
        if (slot) {
          if (slot.move.from!==undefined) button.dataset.move=squareName(slot.move.from)+"-"+squareName(slot.move.to);
          button.dataset.reviewPly = slot.ply;
          button.title = label;
        } else {
          button.disabled = true;
        }
        row.append(button);
      });
      rows.push(row);
    }
    const list = $("fp-moves");
    list.replaceChildren(...rows);
    list.scrollTop = list.scrollHeight;
  }

  function renderSeats() {
    const game = activeGame();
    const { points,live,turn,result,ruleset } = game.state;
    const captures = [[],[],[],[]];
    for (const frame of game.history()) {
      for (const event of frame.events) if (event.kind === "capture") captures[frame.seat].push(event.piece);
    }
    const cards = SEATS.map((side,i) => {
      const card = node("article","seat seat-" + side + " corner-" + ((i+session.rotation)%4) +
        (!result && (exhibition || !onlineView?.match.official) && turn===i ? " active" : ""));
      card.dataset.seat = side;
      const name = node("strong","seat-name",seatName(i));
      name.title = name.textContent;
      const tags = [];
      if (session.players[i].name) tags.push(seatLabels(preferences.language)[i]);
      if (ruleset === "Teams") tags.push(copy("team") + " " + (i%2 ? "B":"A"));
      const role=session.players[i].type==="bot" ? "Bot" : copy(onlineView?.seat===i?"you":"player");
      card.append(name);
      if (tags.length) card.append(node("span","seat-color",tags.join(" · ")));
      card.append(node("span","seat-role",role));
      if (ruleset === "FFA") card.append(node("strong","seat-points",copy("points") + ": " + points[i]));
      if (captures[i].length) {
        const strip = node("span","captures");
        // Keep the card inside the cutout in late games while retaining the full list as text.
        strip.title = captures[i].map(piece=>artworkLabel(piece,preferences.language,ruleset)).join(", ");
        strip.setAttribute("aria-label",strip.title);
        strip.append(...captures[i].slice(-4).map(piece=>pieceArt(piece,preferences.language,ruleset)));
        if (captures[i].length > 4) strip.append(node("span","seat-state","+"+(captures[i].length-4)));
        card.append(strip);
      }
      if (onlineView && !exhibition) {
        const seconds=Math.max(0,Math.ceil(onlineView.match.remaining[i]/1000));
        const clock=node("time","seat-clock",Math.floor(seconds/60)+":"+String(seconds%60).padStart(2,"0"));
        clock.dataset.clockSeat=i;
        card.append(clock);
        if (game.state.walking?.[i] && live[i]) card.append(node("span","seat-state",online.tr("timed")));
      }
      if (!live[i]) card.append(node("span","seat-state",copy("out")));
      return card;
    });
    $("fp-seats").replaceChildren(...cards);
  }

  function render() {
    if (disposed) return;
    preferences = callbacks.preferences();
    shell.classList.toggle("light",preferences.theme !== "dark");
    shell.classList.toggle("focus",focusMode);
    const {language,boardTheme} = preferences;
    const game = activeGame();
    const state = game.state;
    for (const item of root.querySelectorAll("[data-label]")) item.textContent = copy(item.dataset.label);
    $("fp-heading").textContent = copy("variant") + " · " + state.ruleset;
    $("fp-stop-watch").hidden=!exhibition;
    if (onlineView) $("fp-mode").textContent=exhibition ? copy("exhibitionMode") : online.tr("online");
    $("fp-rules").value = state.ruleset;
    const theme = $("fp-theme");
    theme.replaceChildren(...themeNames.map(([key,vi,en])=>new Option(languageText(language,vi,en),key)));
    theme.value = boardTheme;
    findAction("focus").textContent = copy(focusMode ? "exitFocus" : "focus");
    findAction("focus").setAttribute("aria-pressed",String(focusMode));
    findAction("undo").disabled = Boolean(onlineView) || game.ply === 0;
    findAction("redo").disabled = Boolean(onlineView) || game.ply === game.length;
    findAction("resume").hidden = !botPast() || humanTurn() || Boolean(state.result);
    board.setAttribute("aria-label",copy("variant") + " · 14 × 14");
    const atFocus = root.activeElement?.dataset.square;
    colorPieces(board,boardTheme);
    for (const name of SEATS) shell.style.setProperty("--piece-" + name,board.style.getPropertyValue("--piece-" + name));
    renderCrossBoard(board,state,{rotation:session.rotation,selected,
      targets:selected >= 0 && preferences.showLegalMoves ? legalMoves(state,selected) : [],
      recent:game.ply ? game.frame() : null,interactive:true,language,focusSquare:atFocus});
    if (atFocus) board.querySelector('[data-square="' + atFocus + '"]')?.focus({preventScroll:true});
    annotations.draw();
    noteTools.refresh();
    renderSeats();
    renderRecord();
    const {result,turn,round} = state;
    let status = copy("turn") + " " + seatLabels(language)[turn] + " · " + copy("round") + " " + round;
    if (checkingPieces(state,turn).length && !result) status += " · " + copy("check");
    if (pending) status += " · " + copy("thinking");
    if (result) {
      const winners = state.ruleset === "Teams" ? (result.winnerTeam === null ? "" : copy("team") + " " + (result.winnerTeam ? "B":"A")) :
        result.winners.map(seatName).join(" / ");
      status = (winners ? copy(state.ruleset === "FFA" && result.winners.length > 1 ? "sharedFirst" : "winner") +
        " · " + winners : copy("draw")) +
        " · " + languageText(language,...reasons[result.reason]);
    }
    if (exhibition) status=copy(result ? "exhibitionResult" : "exhibition")+" · "+status;
    else if (onlineView?.match.official && !result) status=copy("official");
    $("fp-turn").textContent = status;
    $("fp-turn").className="turn"+(result || !exhibition && onlineView?.match.official ? "" : " seat-"+SEATS[turn]);
    if (online) {
      findAction("online").hidden=exhibition;
      findAction("online").textContent=online.tr(online.room ? "info" : "online");
      findAction("setup").hidden=Boolean(online.room);
      findAction("switch").hidden=exhibition;
      findAction("switch").textContent=online.room ? online.tr("leave") : copy("switch");
      online.draw();
    }
    if (storageFailed) announce(copy("save"));
  }

  function apply(move, fromBot = false) {
    if (onlineView && !exhibition) {
      if (!humanTurn() || online.pending) return false;
      clearSelection();
      annotations.clear();
      online.move({from:squareName(move.from),to:squareName(move.to),...(move.promotion ? {promotion:move.promotion} : {})});
      render();
      return true;
    }
    const frame = activeGame().play(move);
    if (!frame) return false;
    if (!fromBot) clearSelection();
    annotations.clear();
    const kind = frame.events.some(event=>event.kind==="capture") ? "capture" :
      checkingPieces(frame.state,frame.state.turn).length ? "check" : "move";
    callbacks.sound(kind);
    persist(Boolean(frame.state.result));
    render();
    scheduleBot();
    return true;
  }

  function fallback(id, available, reason) {
    if (pending?.id !== id) return;
    const snapshot = pending;
    stopBot();
    host.dataset.botFallbacks = String(Number(host.dataset.botFallbacks ?? 0) + 1);
    host.dataset.lastBotFallback = reason;
    if (snapshot.state === activeGame().state && !disposed && appears()) apply(available,true);
  }

  function scheduleBot(afterDelay = false) {
    const state = activeGame().state;
    if (disposed || onlineView && !exhibition || state.result || !appears() || humanTurn() || botPast() || pending ||
        $("fp-setup").open || $("fp-history").open || document.hidden) return;
    if (exhibition && !afterDelay) {
      if (!exhibitionTimer) exhibitionTimer=setTimeout(()=>{exhibitionTimer=null;scheduleBot(true);},450);
      return;
    }
    const moves=legalMoves(state);
    const available = moves[0];
    if (!available) return;
    if (exhibition && state.walking?.[state.turn]) {
      apply(moves[Math.floor(Math.random()*moves.length)],true);
      return;
    }
    const id = ++request;
    pending = {id,state};
    try {
      worker ??= new Worker(new URL("./bot-worker.mjs",import.meta.url),{type:"module"});
      worker.onmessage = event => {
        const {id:responseId,move,elapsedMs,depth,error} = event.data ?? {};
        if (responseId !== id || pending?.id !== id || pending.state !== activeGame().state || disposed) return;
        if (error || !move || !Number.isFinite(elapsedMs) || !Number.isInteger(depth)) {
          fallback(id,available,"response");
          return;
        }
        clearTimeout(watchdog);
        pending = null;
        host.dataset.lastBotMs = elapsedMs.toFixed(1);
        host.dataset.lastBotDepth = String(depth);
        if (!apply(move,true)) {
          pending = {id,state};
          fallback(id,available,"illegal");
        }
      };
      worker.onerror = () => fallback(id,available,"worker");
      worker.postMessage({id,state,budgetMs:BUDGET});
      watchdog = setTimeout(()=>fallback(id,available,"deadline"),BUDGET+1800);
      render();
    } catch { fallback(id,available,"startup"); }
  }

  function clearSelection() {
    selected = -1;
    const id=pointer?.id;
    pointer = null;
    if (id!==undefined && board.hasPointerCapture(id)) board.releasePointerCapture(id);
    board.querySelector(".fp-drag-source")?.classList.remove("fp-drag-source");
    ghost?.remove();
    ghost = null;
  }

  function attempt(from,to) {
    if (!humanTurn() || from < 0 || to < 0) return false;
    const options = legalMoves(activeGame().state,from).filter(move=>move.to===to);
    if (!options.length) return false;
    if (options.length === 1) return apply(options[0]);
    promotion = options;
    $("fp-promote-choices").replaceChildren(...options.map(move=>{
      const button = node("button");
      button.type = "button";
      button.dataset.promote = move.promotion;
      button.setAttribute("aria-label",pieceLabel(move.promotion,preferences.language));
      button.append(pieceArt({seat:activeGame().state.turn,kind:move.promotion}));
      return button;
    }));
    $("fp-promotion").showModal();
    return true;
  }

  function squareClick(square) {
    if (!humanTurn()) return;
    annotations.clear();
    const to = squareIndex(square), state = activeGame().state;
    if (attempt(selected,to)) return;
    const chosen = state.board[to];
    selected = selected !== to && chosen?.seat === state.turn && !chosen.dead ? to : -1;
    render();
  }

  const tileAt = event => {
    const tile=root.elementFromPoint(event.clientX,event.clientY)?.closest(".fp-tile");
    return board.contains(tile) ? tile.dataset.square : undefined;
  };
  function cancelGesture() {
    if (!pointer && selected<0) return false;
    clearSelection();
    annotations.cancel();
    suppressClick=true;
    render();
    return true;
  }
  board.addEventListener("contextmenu",event=>{event.preventDefault(); if (pointer) cancelGesture();});
  // Chorded right-clicks fire mousedown even when the left pointer is already down.
  board.addEventListener("mousedown",event=>{ if (event.button===2 && pointer) cancelGesture(); });
  board.addEventListener("pointerdown",event=>{
    const square = event.target.closest("[data-square]")?.dataset.square;
    if (event.button === 2) { event.preventDefault(); if (!cancelGesture() && square) annotations.start(square); return; }
    if (!square) return;
    if (event.button !== 0 || !humanTurn()) return;
    suppressClick=false;
    annotations.cancel();
    annotations.clear();
    const at = squareIndex(square), piece = activeGame().state.board[at];
    if (piece?.seat === activeGame().state.turn && !piece.dead) pointer = {id:event.pointerId,at,x:event.clientX,y:event.clientY};
  });
  board.addEventListener("pointermove",event=>{
    if (pointer?.id !== event.pointerId) return;
    if (!ghost && Math.hypot(event.clientX-pointer.x,event.clientY-pointer.y)>6) {
      try { board.setPointerCapture(event.pointerId); } catch { cancelGesture(); return; }
      const source=board.querySelector('[data-square="'+squareName(pointer.at)+'"]');
      const art=source.querySelector(".fp-piece");
      ghost=art.cloneNode(true);
      ghost.classList.add("floating");
      ghost.style.width=art.getBoundingClientRect().width+"px";
      ghost.style.setProperty("--piece-edge",getComputedStyle(source).getPropertyValue("--piece-edge"));
      source.classList.add("fp-drag-source");
      shell.append(ghost);
    }
    if (ghost) {
      ghost.style.left=event.clientX+"px";
      ghost.style.top=event.clientY+"px";
    }
  });
  board.addEventListener("pointerup",event=>{
    if (event.button === 2) {
      event.preventDefault();
      if (annotations.finish(tileAt(event))) annotations.draw();
      return;
    }
    if (event.button !== 0 || pointer?.id !== event.pointerId) return;
    const from = pointer.at;
    const dragged = Boolean(ghost);
    const destination = squareIndex(tileAt(event));
    if (dragged) {
      clearSelection();
      suppressClick = true;
      if (!attempt(from,destination)) render();
    } else pointer = null;
  });
  board.addEventListener("pointercancel", ()=>{ cancelGesture(); annotations.cancel(); });
  board.addEventListener("lostpointercapture",()=>{if (pointer) cancelGesture();});
  board.addEventListener("pointerleave", event=>{ if (!(event.buttons & 2)) annotations.cancel(); });
  board.addEventListener("click",event=>{
    if (!suppressClick || event.detail===0) squareClick(event.target.closest("[data-square]")?.dataset.square);
    suppressClick = false;
  });
  board.addEventListener("keydown",event=>{
    const step = { ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1] }[event.key];
    if (!step) return;
    const at = squareIndex(event.target.dataset.square);
    const start = displayCell(at,session.rotation);
    if (!start) return;
    event.preventDefault();
    const to = SQUARES.find(candidate=>{
      const { col,row } = displayCell(candidate,session.rotation);
      return col === start.col+step[0] && row === start.row+step[1];
    });
    if (to === undefined) return;
    event.target.tabIndex=-1;
    const tile=board.querySelector('[data-square="' + squareName(to) + '"]');
    tile.tabIndex=0;
    tile.focus({preventScroll:true});
  });

  function review(target = session, ply = target.game.ply) {
    try {
      const id = crypto.randomUUID();
      localStorage.setItem(HANDOFF_PREFIX+id,JSON.stringify({text:encodeRecord(target.game,target.players,[],true,preferences.language,target.recordKind),
        language:preferences.language,boardTheme:preferences.boardTheme,rotation:target.rotation,ply,createdAt:Date.now()}));
      const url = new URL("../../replay/",import.meta.url);
      url.searchParams.set("variant","four-player");
      url.hash = id;
      window.open(url.href,"_blank","noopener");
    } catch { announce(copy("save")); }
  }

  function renderSetup(draft) {
    const rules = $("fp-setup-rules").value;
    const rows = draft.map((player,i)=>{
      const line = node("div","setup-seat seat-" + SEATS[i]);
      const label = node("label","",seatLabels(preferences.language)[i] + (rules==="Teams" ? " · " + (i%2 ? "B":"A") : ""));
      label.htmlFor = "fp-type-"+i;
      const type = node("select");
      type.id=label.htmlFor;
      type.add(new Option(copy("human"),"human"));
      type.add(new Option(copy("bot"),"bot"));
      type.value=player.type;
      const input=node("input");
      input.id="fp-name-"+i;
      input.value=player.name;
      input.maxLength=32;
      input.placeholder=copy("name");
      input.setAttribute("aria-label",label.textContent + " " + copy("name"));
      line.append(label,type,input);
      return line;
    });
    $("fp-setup-seats").replaceChildren(...rows);
  }

  const readSetup = () => SEATS.map((_,i)=>({type:$("fp-type-"+i).value,name:$("fp-name-"+i).value}));
  function setup() {
    if (online?.room) { online.open(); return; }
    stopBot();
    $("fp-setup-rules").value=activeGame().state.ruleset;
    $("fp-setup-error").textContent="";
    renderSetup(session.players);
    render();
    $("fp-setup").showModal();
  }

  $("fp-setup-rules").addEventListener("change",()=>renderSetup(readSetup()));
  $("fp-theme").addEventListener("change",event=>callbacks.boardTheme(event.target.value));
  $("fp-setup-form").addEventListener("submit",event=>{
    event.preventDefault();
    let players;
    try { players=normalizePlayers(readSetup()); } catch { $("fp-setup-error").textContent=copy("needHuman"); return; }
    if (!persist(true)) { $("fp-setup-error").textContent=copy("save"); return; }
    const next=makeSession($("fp-setup-rules").value,players);
    try { localStorage.setItem(SESSION_KEY,JSON.stringify(sessionData(next))); }
    catch { $("fp-setup-error").textContent=copy("save"); return; }
    stopBot();
    session=next;
    offlineSession=session;
    continuePast=false;
    promotion=[];
    clearSelection();
    annotations.cancel();
    annotations.clear();
    $("fp-setup").close();
    render();
    scheduleBot();
  });
  $("fp-setup").addEventListener("close",scheduleBot);
  $("fp-history").addEventListener("close",scheduleBot);

  function showHistory() {
    stopBot();
    const entries=history();
    const list=$("fp-history-list");
    list.replaceChildren(...entries.map(entry=>{
      const button=node("button","",(entry.game?.ruleset ?? "4PC") + " · " +
        new Date(entry.updatedAt).toLocaleString(preferences.language) + " · " + (entry.game?.ply ?? 0) +
        (entry.concluded===false ? languageText(preferences.language," · Chưa hoàn thành"," · Unfinished") : ""));
      button.type="button";
      button.onclick=()=>{
        try { review(decodeSession(JSON.stringify(entry))); } catch { announce(copy("save")); }
      };
      return button;
    }));
    if (!entries.length) list.textContent=copy("empty");
    $("fp-history").showModal();
    render();
  }

  const actions = {
    setup, review:()=>review(), history:showHistory,
    switch:()=>{
      if (exhibition) { endViewing(); return; }
      if (!persist(true)) return;
      if (online?.room) online.exit(callbacks.exit);
      else callbacks.exit();
    },
    endViewing,
    finishOfficial:()=>$('fp-conclusion').close(),
    watchBots:()=>{
      if (!session.official?.allHumansEliminated || session.game.state.ruleset!=="FFA") return;
      session={...session, id:crypto.randomUUID(), game:FourPlayerGame.importState(session.game.exportState()),
        official:undefined, recordKind:"Exhibition"};
      exhibition=true;
      $("fp-conclusion").close();
      render();
      scheduleBot();
    },
    cancelSetup:()=>$("fp-setup").close(),
    cancelPromotion:()=>$("fp-promotion").close(),
    closeHistory:()=>$("fp-history").close(),
    focus:()=>{
      focusMode=!focusMode;
      try { localStorage.setItem(FOCUS_KEY,focusMode?"1":"0"); } catch { storageFailed=true; }
      render();
    },
    rotate:()=>{
      annotations.cancel();
      clearSelection();
      session.rotation=(session.rotation+1)%4;
      if (onlineView && !exhibition) { try {localStorage.setItem(ONLINE_ROTATION_KEY,JSON.stringify({code:onlineView.code,seat:onlineView.seat,rotation:session.rotation}));} catch {} }
      else persist();
      render();
    },
    light:callbacks.appearance, language:callbacks.language,
    online:()=>{
      $("fp-setup").close();
      try { localStorage.setItem(ONLINE_ACTIVE,"1"); } catch {}
      online?.open();
    },
    undo:()=>step("undo"), redo:()=>step("redo"),
    resume:()=>{continuePast=true;scheduleBot();},
    copy:async()=>{
      const text=encodeRecord(activeGame(),session.players,[],true,preferences.language,session.recordKind);
      try {
        await navigator.clipboard.writeText(text);
        const button = findAction("copy");
        button.textContent = "✓";
        setTimeout(()=>{ button.textContent="Copy"; },1200);
      } catch { window.prompt("Copy",text); }
    }
  };
  function endViewing() {
    if (!exhibition) return;
    stopBot();
    exhibition=false;
    session=canonicalSession;
    clearSelection();
    annotations.clear();
    render();
    showConclusion();
  }
  function showConclusion() {
    if (!exhibition && session.game.state.ruleset==="FFA" && session.official?.allHumansEliminated &&
        observedConclusion!==session.id && appears()) {
      observedConclusion=session.id;
      $("fp-conclusion").showModal();
    }
  }
  function step(method) {
    if (onlineView) return;
    stopBot();
    clearSelection();
    promotion=[];
    continuePast=false;
    annotations.cancel();
    annotations.clear();
    if (activeGame()[method]()) persist();
    render();
    scheduleBot();
  }

  root.addEventListener("click",route);
  function route(event) {
    const button=event.target.closest("button");
    if (!button) return;
    if (button.dataset.action) actions[button.dataset.action]?.();
    else if (button.dataset.reviewPly) review(session,Number(button.dataset.reviewPly));
    else if (button.dataset.promote) {
      const chosen=promotion.find(move=>move.promotion===button.dataset.promote);
      $("fp-promotion").close();
      if (chosen) apply(chosen);
    }
  }
  const observer = new ResizeObserver(()=>{
    annotations.draw();
    const list=$("fp-moves");
    list.scrollTop=list.scrollHeight;
    if (!appears()) stopBot();
    else scheduleBot();
  });
  observer.observe(board);
  function visibility() { if (document.hidden) stopBot(); else scheduleBot(); }
  function cancelRight(event) { annotations.cancel(); if (event.type==="blur" || pointer && event.button===0) cancelGesture(); }
  document.addEventListener("visibilitychange",visibility);
  window.addEventListener("pointerup",cancelRight);
  window.addEventListener("blur",cancelRight);
  window.addEventListener("pagehide",stopBot);
  window.addEventListener("pageshow",scheduleBot);
  const config=onlineConfig(callbacks.onlineConfig);
  const online=config ? mountOnline(root,config,{
    language:()=>preferences.language,visible:appears,announce,refresh:render,
    accept(next,view) {
      const newMatch=onlineView?.match.id!==view.match.id;
      const prev=onlineView?.match.ply ?? 0;
      if (!onlineView) { persist(true); offlineSession=session; }
      next.official=view.match.official;
      next.recordKind=next.official ? "Official" : undefined;
      canonicalSession=next;
      onlineView=view;
      if (next.official || next.game.state.result || newMatch && next.game.ply) persist(true,next);
      if (exhibition) return;
      stopBot();
      clearSelection();
      $("fp-setup").close();
      $("fp-promotion").close();
      if (newMatch) {annotations.cancel();annotations.clear();}
      session=next;
      if (!newMatch && next.game.ply>prev) {
        const frame=next.game.frame();
        callbacks.sound(frame.events.some(event=>event.kind==="capture") ? "capture" : "move");
      }
      render();
      showConclusion();
    },
    disconnect() {
      stopBot();
      exhibition=false;
      canonicalSession=null;
      $("fp-conclusion").close();
      if (onlineView) session=offlineSession;
      onlineView=null;
      clearSelection();
      annotations.cancel();
      annotations.clear();
      try { localStorage.removeItem(ONLINE_ACTIVE); } catch {}
      render();
      scheduleBot();
    }
  }) : null;
  if (online) {
    const button=node("button","",online.tr("online"));
    button.dataset.action="online";
    findAction("switch").before(button);
  }
  host.hidden=false;
  render();
  const invite=callbacks.onlineInvite;
  if (online && appears() && (invite || (online.hasSeat && read(ONLINE_ACTIVE)==="1"))) {
    try { localStorage.setItem(ONLINE_ACTIVE,"1"); } catch {}
    online.open(invite);
  } else if (!resume && !saved && appears()) setup();
  else scheduleBot();
  return {
    render,
    setup,
    close() {
      disposed=true;
      online?.close();
      stopBot();
      observer.disconnect();
      root.removeEventListener("click",route);
      document.removeEventListener("visibilitychange",visibility);
      window.removeEventListener("pointerup",cancelRight);
      window.removeEventListener("blur",cancelRight);
      window.removeEventListener("pagehide",stopBot);
      window.removeEventListener("pageshow",scheduleBot);
      root.replaceChildren();
      host.hidden=true;
    }
  };
}
