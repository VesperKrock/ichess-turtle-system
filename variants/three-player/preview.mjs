import { CELLS, CELL_BY_ID, SEATS, SEAT_LABELS, FILES } from "./topology.mjs";
import { POLYGONS, OUTLINE, HALF_HEIGHT, hitTest, rotatePoint } from "./geometry.mjs";
import { initialPosition, RULESETS } from "./position.mjs";
import { checkingSeats, placeForPreview, previewMoves } from "./movement.mjs";
import { legalMoves } from "./engine.mjs";
import { LEGACY_LOCAL_KEY, LOCAL_KEY, newSession, restoreSession } from "./local-session.mjs";
import { REVIEW_SCENES } from "./review-scenes.mjs";
import { PLAYTESTS } from "./playtest-positions.mjs";
import { LEVELS } from "./bot.mjs";
import { createBotController } from "./bot-controller.mjs";
import { mountLobby } from "./online/lobby.mjs?v=ux-p6";
import { onlineReplay } from "./online/client.mjs";

const SVG_NS = "http://www.w3.org/2000/svg";
const PIECES = { k: ["Vua", "King"], q: ["Hậu", "Queen"], r: ["Xe", "Rook"],
  b: ["Tượng", "Bishop"], n: ["Mã", "Knight"], p: ["Tốt", "Pawn"] };
const THEMES = {
  iChessRed: ["Rượu vang", "Wine"], classic: ["Cổ điển", "Classic"], ocean: ["Đại dương", "Ocean"],
  forest: ["Rừng", "Forest"], rose: ["Hoa hồng", "Rose"], darkWood: ["Gỗ tối", "Dark Wood"]
};
const BOARD_LABELS = { white: ["Trắng", "White"], red: ["Thứ ba", "Third"], black: ["Đen", "Black"] };
const SCENE_EN = { initial: "Opening position", rook: "Rook · across the seam", bishop: "Bishop · two center branches",
  knight: "Knight · 10 destinations", pawn: "Pawn · advance and capture at the center",
  queen: "Queen · orthogonals and diagonals", king: "King · 9 adjacent cells", check: "King · checked by two opponents" };
const COPY = {
  scene: ["Thế cờ", "Position"], theme: ["Màu bàn", "Board colors"], zoom: ["Phóng to", "Zoom"],
  targets: ["Hiện nước hợp lệ", "Show legal moves"], debug: ["Hiện ID ô (Debug)", "Show cell IDs (Debug)"],
  reset: ["Đặt lại thế cờ", "Reset position"], exit: ["Về bàn iChess", "Back to iChess"],
  ruleset: ["Chế độ thắng", "Win condition"], undo: ["Hoàn tác", "Undo"], redo: ["Làm lại", "Redo"],
  claim: ["Yêu cầu hòa", "Claim draw"], history: ["Lịch sử nước đi", "Move history"],
  replay: ["Xem lại", "Review"], prev: ["Lùi một nước", "Previous move"],
  next: ["Tiến một nước", "Next move"], live: ["Về ván hiện tại", "Back to game"],
  promotion: ["Phong cấp", "Promotion"], cancel: ["Hủy", "Cancel"],
  level: ["Mức Bot", "Bot level"], resumeBot: ["Tiếp tục Bot", "Resume bots"],
  focus: ["Chế độ tập trung", "Focus mode"], exitFocus: ["Thoát tập trung", "Exit focus"],
  match: ["Trận đấu", "Match"], controls: ["Điều khiển", "Controls"], preferences: ["Tùy chỉnh", "Preferences"],
  scoresheet: ["Biên bản trận đấu", "Scoresheet"],
  emptyHistory: ["Chưa có nước đi. Biên bản sẽ tự cập nhật.", "Moves will appear here as you play."],
  annotations: ["Chú thích bàn", "Board annotations"], clearNotes: ["Xóa chú thích", "Clear annotations"],
  noteKind: ["Kiểu chú thích", "Annotation type"], circle: ["Vòng tròn", "Circle"], arrow: ["Mũi tên", "Arrow"]
};
const RULESET_EN = { "first-checkmate": "First checkmate wins", "last-survivor": "Last survivor wins" };
const LEVEL_LABELS = { easy: ["Dễ", "Easy"], medium: ["Vừa", "Medium"], hard: ["Khó", "Hard"] };
const HUMAN = ["Người", "Human"];
const ALL_HUMAN = { white: "human", red: "human", black: "human" };
const DEFAULT_PLAYERS = { white: "human", red: "bot", black: "bot" };
const RESULT_LABELS = {
  timeout: ["Hết giờ", "Time expired"], forfeit: ["Bỏ cuộc", "Resignation"],
  agreement: ["Đồng thuận", "Agreement"],
  checkmate: ["Chiếu hết", "Checkmate"], "capturable-king": ["Vua có thể bị bắt", "Capturable king"],
  "last-survivor": ["Sinh tồn đến cuối cùng", "Last survivor"], stalemate: ["Hết nước hợp lệ", "Stalemate"],
  "insufficient-material": ["Không đủ quân còn hoạt động", "Insufficient active material"],
  "threefold-repetition": ["Lặp thế ba lần", "Threefold repetition"], "fifty-rounds": ["Luật 50 vòng", "Fifty-round rule"],
  "multiple-king-targets": ["Thế nhập có hai Vua có thể bị bắt", "Imported position has two capturable kings"],
  "unverified-king-position": ["Cần nước đi hợp lệ để xác nhận phán quyết Vua", "King ruling requires a verified move"]
};
const TARGET_KEY = "ichessVariants.three-player.showLegalMoves";
const FOCUS_KEY = "ichessVariants.three-player.focus";
const seatFromCode = { w: "white", r: "red", b: "black" };

function svgNode(name, attributes = {}, parent) {
  const node = document.createElementNS(SVG_NS, name);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  parent?.append(node);
  return node;
}

function svgText(parent, point, content) {
  const [x, y] = point;
  const text = svgNode("text", { x, y }, parent);
  text.textContent = content;
  return text;
}

function pointsAttribute(points) {
  return points.map(point => point.join(",")).join(" ");
}

export async function openPreview({ boardArea, sidePanel, status, boardTheme, language, showLegalMoves,
  setLanguage, setBoardTheme, setTheme, appearance, assetPath, exitUrl, playLocal, switchUrl, fixtureName,
  online, onlineConfig, onlineUrl, roomCode, playOnlineSound, soundEnabled, setOnlineSound, released, humanSeats }) {
  const playing = playLocal || online;
  const stylesheet = document.createElement("link");
  stylesheet.rel = "stylesheet";
  stylesheet.href = new URL("./preview.css?v=ux-p6", import.meta.url);
  await new Promise((resolve, reject) => {
    stylesheet.onload = resolve;
    stylesheet.onerror = reject;
    document.head.append(stylesheet);
  });

  const stage = document.createElement("section");
  stage.className = "three-player-stage";
  stage.innerHTML = `<div class="three-player-workbench">
      <button id="threePlayerFocus" class="three-player-secondary" type="button" aria-pressed="false"></button>
      <div class="three-player-focus-seats" hidden></div>
    </div>
    <div class="three-player-viewport" tabindex="0"></div>`;
  const panel = document.createElement("section");
  panel.className = "three-player-panel mode-panel";
  panel.innerHTML = `
    <section class="three-player-panel-group" aria-labelledby="threePlayerMatchHeading">
      <h2 id="threePlayerMatchHeading" data-copy="match"></h2>
      <div class="three-player-seat-slot"><div class="three-player-seats" aria-label="Thứ tự lượt"></div></div>
      <label><span data-copy="scene"></span><select id="threePlayerScene"></select></label>
      <label><span data-copy="ruleset"></span><select id="threePlayerRuleset"></select></label>
      <p class="three-player-room-ruleset" hidden></p>
      <details class="three-player-setup" hidden>
        <summary id="threePlayerSetupSummary"></summary>
        <div class="three-player-roster"></div>
        <label><span data-copy="level"></span><select id="threePlayerBotLevel"></select></label>
        <p id="threePlayerSetupNotice" role="status" hidden></p>
      </details>
    </section>
    <section class="three-player-panel-group three-player-control-group" aria-labelledby="threePlayerControlsHeading">
      <h2 id="threePlayerControlsHeading" data-copy="controls"></h2>
      <button type="button" id="threePlayerReset" data-copy="reset"></button>
      <div class="three-player-game-controls" hidden>
        <div class="three-player-turn-buttons">
          <button class="three-player-secondary" type="button" id="threePlayerUndo" data-copy="undo"></button>
          <button class="three-player-secondary" type="button" id="threePlayerRedo" data-copy="redo"></button>
        </div>
        <button type="button" id="threePlayerClaim" data-copy="claim" hidden></button>
        <button type="button" id="threePlayerResumeBot" data-copy="resumeBot" hidden></button>
      </div>
      <div class="three-player-navigation">
        <a class="three-player-switch three-player-secondary"></a>
        <a class="three-player-exit three-player-secondary" data-copy="exit"></a>
      </div>
      <div class="three-player-inspection">
        <p role="status" aria-live="polite"></p>
        <div class="three-player-targets"></div>
        <small id="threePlayerFixture" hidden></small>
      </div>
      <small id="threePlayerLegacy" hidden></small>
    </section>
    <section class="three-player-panel-group three-player-preference-group" aria-labelledby="threePlayerPreferencesHeading">
      <h2 id="threePlayerPreferencesHeading" data-copy="preferences"></h2>
      <label class="three-player-field-row"><span data-copy="theme"></span><select id="threePlayerTheme"></select></label>
      <label class="three-player-field-row three-player-zoom-control">
        <span data-copy="zoom"></span>
        <input id="threePlayerZoom" type="range" min="100" max="200" step="25" value="100">
        <output for="threePlayerZoom">100%</output>
      </label>
      <label class="three-player-debug-control">
        <input id="threePlayerTargets" type="checkbox"><span data-copy="targets"></span>
      </label>
      <label class="three-player-debug-control"><input id="threePlayerDebug" type="checkbox"><span data-copy="debug"></span></label>
      <div class="three-player-note-controls" hidden>
        <label class="three-player-debug-control"><input id="threePlayerAnnotate" type="checkbox"><span data-copy="annotations"></span></label>
        <button class="three-player-secondary" id="threePlayerClearNotes" type="button" data-copy="clearNotes"></button>
        <label id="threePlayerNoteSettings" hidden><span data-copy="noteKind"></span>
          <select id="threePlayerNoteKind"><option value="circle" data-copy="circle"></option>
            <option value="arrow" data-copy="arrow"></option></select>
        </label>
        <small id="threePlayerNotePrompt" role="status"></small>
      </div>
      <div class="three-player-preferences">
        <button class="three-player-secondary" id="threePlayerLanguage" type="button"></button>
        <button class="three-player-secondary" id="threePlayerAppearance" type="button" aria-pressed="false"></button>
      </div>
    </section>
    <details class="three-player-history" open>
        <summary data-copy="history"></summary>
        <div class="three-player-review-buttons">
          <button class="three-player-secondary" type="button" id="threePlayerReplay" data-copy="replay"></button>
          <button class="three-player-secondary" type="button" id="threePlayerPrev" data-copy="prev" hidden></button>
          <button class="three-player-secondary" type="button" id="threePlayerNext" data-copy="next" hidden></button>
          <button class="three-player-secondary" type="button" id="threePlayerLive" data-copy="live" hidden></button>
        </div>
        <p class="three-player-empty-history" data-copy="emptyHistory"></p>
        <ol id="threePlayerMoves"></ol>
    </details>`;

  stage.insertAdjacentHTML("beforeend", `
    <dialog class="three-player-promotion" aria-labelledby="threePlayerPromotionTitle">
      <h2 id="threePlayerPromotionTitle" data-copy="promotion"></h2>
      <div class="three-player-promotion-choices"></div>
      <form method="dialog"><button data-copy="cancel"></button></form>
    </dialog>`);

  const seats = panel.querySelector(".three-player-seats");
  const seatSlot = seats.parentElement;
  const left = boardArea.closest(".game-layout").querySelector(".left-panel");
  const scoresheet = document.createElement("section");
  scoresheet.className = "three-player-scoresheet";
  scoresheet.hidden = !playing;
  const scoresheetTitle = document.createElement("h2");
  const historyPanel = panel.querySelector(".three-player-history");
  scoresheet.append(scoresheetTitle, historyPanel);
  left.prepend(scoresheet);
  const focusButton = stage.querySelector("#threePlayerFocus");
  const focusSeats = stage.querySelector(".three-player-focus-seats");
  for (const seat of SEATS) {
    const item = document.createElement("div");
    item.dataset.seat = seat;
    const name = document.createElement("strong");
    name.textContent = SEAT_LABELS[seat];
    const original = document.createElement("small");
    const state = document.createElement("span");
    state.className = "three-player-seat-state";
    item.append(name, original, state);
    seats.append(item);
  }
  panel.querySelector(".three-player-exit").href = exitUrl;
  const switchLink = panel.querySelector(".three-player-switch");
  switchLink.href = switchUrl;
  switchLink.hidden = Boolean(released && !online);
  const onlineLink = document.createElement("a");
  onlineLink.className = "three-player-secondary";
  onlineLink.hidden = !onlineConfig || online;
  if (onlineConfig) onlineLink.href = onlineUrl;
  panel.querySelector(".three-player-navigation").prepend(onlineLink);
  const themeSelect = panel.querySelector("#threePlayerTheme");
  for (const id of Object.keys(THEMES)) themeSelect.add(new Option("", id));
  themeSelect.value = boardTheme;
  const sceneSelect = panel.querySelector("#threePlayerScene");
  for (const id of Object.keys(REVIEW_SCENES)) sceneSelect.add(new Option("", id));
  const ruleset = panel.querySelector("#threePlayerRuleset");
  for (const id of Object.keys(RULESETS)) ruleset.add(new Option("", id));
  sceneSelect.closest("label").hidden = playing;
  ruleset.closest("label").hidden = !playing;
  panel.querySelector(".three-player-game-controls").hidden = !playing;
  const setup = panel.querySelector(".three-player-setup");
  setup.hidden = !playLocal;
  const roster = panel.querySelector(".three-player-roster");
  const controllerInputs = Object.fromEntries(SEATS.map(seat => {
    const label = document.createElement("label");
    const select = document.createElement("select");
    select.dataset.controllerSeat = seat;
    select.add(new Option("", "human"));
    select.add(new Option("Bot", "bot"));
    label.append(SEAT_LABELS[seat], select);
    roster.append(label);
    return [seat, select];
  }));
  const levelSelect = panel.querySelector("#threePlayerBotLevel");
  for (const level of Object.keys(LEVELS)) levelSelect.add(new Option("", level));
  const setupNotice = panel.querySelector("#threePlayerSetupNotice");
  const resumeBot = panel.querySelector("#threePlayerResumeBot");
  const undo = panel.querySelector("#threePlayerUndo");
  const redo = panel.querySelector("#threePlayerRedo");
  const claim = panel.querySelector("#threePlayerClaim");
  const replay = scoresheet.querySelector("#threePlayerReplay");
  const prev = scoresheet.querySelector("#threePlayerPrev");
  const next = scoresheet.querySelector("#threePlayerNext");
  const live = scoresheet.querySelector("#threePlayerLive");
  const history = scoresheet.querySelector("#threePlayerMoves");
  const promotionDialog = stage.querySelector(".three-player-promotion");
  const zoom = panel.querySelector("#threePlayerZoom");
  const debug = panel.querySelector("#threePlayerDebug");
  if (released) debug.closest("label").remove();
  const showTargets = panel.querySelector("#threePlayerTargets");
  const annotate = panel.querySelector("#threePlayerAnnotate");
  const clearNotes = panel.querySelector("#threePlayerClearNotes");
  const languageButton = panel.querySelector("#threePlayerLanguage");
  const appearanceButton = panel.querySelector("#threePlayerAppearance");
  try { showLegalMoves = JSON.parse(localStorage.getItem(TARGET_KEY)) ?? showLegalMoves; } catch {}
  showTargets.checked = showLegalMoves;
  const info = panel.querySelector(".three-player-inspection p");
  const targetList = panel.querySelector(".three-player-targets");
  targetList.hidden = released;
  const viewport = stage.querySelector(".three-player-viewport");

  const svg = svgNode("svg", {
    viewBox: "-445 -410 890 820", role: "group"
  }, viewport);
  const defs = svgNode("defs", {}, svg);
  const filter = svgNode("filter", { id: "three-player-recolor", "color-interpolation-filters": "sRGB" }, defs);
  svgNode("feColorMatrix", { type: "matrix", values: [
    "0.07 .16 .02 0 .15", ".13 .44 .06 0 .28", ".11 .34 .09 0 .29", "0 0 0 1 0"
  ].join(" ") }, filter);
  svgNode("polygon", { class: "three-player-rim", points: pointsAttribute(OUTLINE) }, svg);
  const cellLayer = svgNode("g", {}, svg);
  const highlights = svgNode("g", { class: "three-player-highlights", "aria-hidden": "true" }, svg);
  const checkLayer = svgNode("g", { class: "three-player-checks", "aria-hidden": "true" }, svg);
  const artwork = svgNode("g", { class: "three-player-artwork", "aria-hidden": "true" }, svg);
  const marks = svgNode("g", { class: "three-player-marks", "aria-hidden": "true" }, svg);
  const noteLayer = playing ? svgNode("g", { class: "three-player-notes", "aria-hidden": "true" }, svg) : null;
  const notes = new Map();
  const noteKind = panel.querySelector("#threePlayerNoteKind");
  const notePrompt = panel.querySelector("#threePlayerNotePrompt");
  let noteSource = null;
  if (noteLayer) {
    const marker = svgNode("marker", { id: "three-player-note-head", viewBox: "0 0 10 10",
      markerWidth: 4, markerHeight: 4, refX: 9, refY: 5, orient: "auto" }, defs);
    svgNode("path", { d: "M0 0 L10 5 L0 10Z" }, marker);
    annotate.closest(".three-player-note-controls").hidden = false;
  }

  function clearBoardNotes() {
    notes.clear();
    noteLayer?.replaceChildren();
    noteSelection.reset();
    clearNotes.disabled = true;
  }

  function toggleBoardNote(from, to) {
    const key = from + "/" + to;
    if (notes.has(key)) {
      notes.get(key).remove();
      notes.delete(key);
      clearNotes.disabled = notes.size === 0;
      return;
    }
    const [x, y] = POLYGONS[from].center;
    if (from === to) {
      notes.set(key, svgNode("circle", { cx: x, cy: y, r: 22 }, noteLayer));
    } else {
      const [x2, y2] = POLYGONS[to].center;
      notes.set(key, svgNode("line", { x1: x, y1: y, x2, y2,
        "marker-end": "url(#three-player-note-head)" }, noteLayer));
    }
    clearNotes.disabled = false;
  }
  const noteSelection = window.IChessBoardAnnotations.createSelection(toggleBoardNote, source => {
    if (noteSource) nodes.get(noteSource)?.classList.remove("is-annotation-source");
    noteSource = source;
    if (source) nodes.get(source)?.classList.add("is-annotation-source");
    updateNotePrompt();
  });
  function updateNotePrompt() {
    notePrompt.textContent = !annotate.checked ? "" : noteSource ? bi("Chọn ô đích", "Choose a destination") :
      noteKind.value === "arrow" ? bi("Chọn hai ô", "Choose two squares") : bi("Chọn một ô", "Choose a square");
  }
  annotate.addEventListener("change", () => {
    panel.querySelector("#threePlayerNoteSettings").hidden = !annotate.checked;
    noteSelection.reset();
  });
  noteKind.addEventListener("change", noteSelection.reset);
  clearNotes.disabled = true;
  clearNotes.addEventListener("click", clearBoardNotes);
  const coordinates = svgNode("g", { class: "three-player-coordinates", "aria-hidden": "true" }, svg);
  const debugLayer = svgNode("g", { class: "three-player-debug", "aria-hidden": "true" }, svg);
  const dragLayer = svgNode("g", { class: "three-player-drag", "aria-hidden": "true" }, svg);
  const nodes = new Map();

  for (const cell of CELLS) {
    const { id, color, sector, row, column } = cell;
    const { points, center: [x, y] } = POLYGONS[id];
    nodes.set(id, svgNode("polygon", {
      points: pointsAttribute(points), class: "three-player-cell", "data-cell": id,
      "data-color": color, tabindex: -1, role: "button"
    }, cellLayer));
    const label = svgText(debugLayer, [x, y + 15], id);
    label.dataset.cellLabel = id;
    if (row === 4 && column >= 4) {
      const [first, second] = points.slice(2);
      svgNode("line", { x1: first[0], y1: first[1], x2: second[0], y2: second[1], class: "three-player-seam" }, coordinates);
    }
    if (row === 1) svgText(coordinates, rotatePoint(-175 + column * 50, HALF_HEIGHT + 15, sector), FILES[column]);
    if (column === 0) {
      const left = points[0].map((value, axis) => (value + points[3][axis]) / 2);
      const [dx, dy] = rotatePoint(-17, -8, sector);
      svgText(coordinates, [left[0] + dx, left[1] + dy], String(row));
    }
  }

  for (const [sector, seat] of SEATS.entries()) {
    const label = svgText(coordinates, rotatePoint(0, HALF_HEIGHT + 39, sector), SEAT_LABELS[seat]);
    label.classList.add("three-player-sector");
    label.dataset.seat = seat;
  }

  function drawPiece(parent, piece, x, y, size) {
    const group = svgNode("g", { "data-piece": piece.seat, "data-type": piece.type }, parent);
    svgNode("image", {
      href: assetPath(piece.seat === "red" ? "white" : piece.seat, piece.type),
      x: x - size / 2, y: y - size / 2, width: size, height: size
    }, group);
    if (piece.seat === "red") {
      const cx = x + size * 0.34;
      const cy = y + size * 0.29;
      svgNode("path", {
        class: "three-player-seat-marker",
        d: `M ${cx} ${cy - 5} l 5 5 -5 5 -5 -5 Z`
      }, group);
    }
    return group;
  }

  let position;
  let selected = null;
  let targets = [];
  let focusId = "W-e2";
  let gesture = null;
  let scale = 1;
  let offset = [0, 0];
  const bi = (vi, en) => language === "vi" ? vi : en;
  let focused = false;
  try { focused = localStorage.getItem(FOCUS_KEY) === "1"; } catch {}
  function paintFocus() {
    focusButton.setAttribute("aria-pressed", String(focused));
    focusButton.textContent = bi(...COPY[focused ? "exitFocus" : "focus"]);
    document.body.classList.toggle("three-player-focus", focused);
    focusSeats.hidden = !focused || !playing;
    const seatHost = focused && playing ? focusSeats : seatSlot;
    if (seats.parentElement !== seatHost) seatHost.append(seats);
  }
  focusButton.addEventListener("click", () => {
    focused = !focused;
    try { localStorage.setItem(FOCUS_KEY, focused ? "1" : "0"); } catch {}
    paintFocus();
  });
  let session;
  let storageError = false;
  let legacySave = false;
  let routes = [];
  let players = ALL_HUMAN;
  let onlineRoom = null;
  let onlineLobby = null;
  let onlineBusy = false;
  let archive = null;
  let replayId = null;
  let level = "medium";
  let botPaused = false;
  let botThinking = false;
  const fixture = playLocal && Object.hasOwn(PLAYTESTS, fixtureName) ? PLAYTESTS[fixtureName] : null;
  const saveKey = fixture ? LOCAL_KEY + "." + fixtureName : LOCAL_KEY;

  if (playLocal) {
    let settings;
    try {
      const data = localStorage.getItem(saveKey);
      session = restoreSession(data);
      if (session) settings = JSON.parse(data)?.settings;
      legacySave = JSON.parse(localStorage.getItem(LEGACY_LOCAL_KEY))?.ruleVersion === "green-3pc-local-v1";
    } catch {}
    const defaultPlayers = session || fixture || humanSeats ? ALL_HUMAN : DEFAULT_PLAYERS;
    players = settings?.players;
    if (!SEATS.every(seat => ["human", "bot"].includes(players?.[seat])) ||
        !SEATS.some(seat => players[seat] === "human")) players = { ...defaultPlayers };
    if (Object.hasOwn(LEVELS, settings?.level)) level = settings.level;
    botPaused = settings?.botPaused === true;
    if (!session) {
      const opening = fixture?.opening();
      session = newSession(opening?.rulesetId, opening);
    }
    ruleset.value = session.state.rulesetId;
    levelSelect.value = level;
    for (const seat of SEATS) controllerInputs[seat].value = players[seat];
  }

  function loadOnlineReplay(match) {
    if (!match) {
      session = newSession((onlineRoom?.rulesetId ?? ruleset.value) || "first-checkmate");
      replayId = null;
      return;
    }
    let review = match.id === replayId ? session?.review : null;
    const frames = onlineReplay(match);
    replayId = match.id;
    session = {
      state: match.position,
      get cursor() { return frames.length - 1; },
      get review() { return review; },
      get view() { return review === null ? match.position : frames[review]; },
      frame: index => frames[index],
      drawReason: () => match.drawReason,
      seek(index) {
        if (index !== null && (index < 0 || index >= frames.length)) return false;
        review = index;
        return true;
      }
    };
  }

  function receiveOnline(room, { sound }) {
    const alreadyReviewing = session?.review != null;
    if (room?.code !== onlineRoom?.code || room?.match?.id !== onlineRoom?.match?.id) clearBoardNotes();
    onlineRoom = room;
    players = room ? Object.fromEntries(SEATS.map(seat => [seat, room.seats[seat]?.kind])) : ALL_HUMAN;
    ruleset.disabled = Boolean(room);
    if (room) ruleset.value = room.rulesetId;
    selected = null;
    if (!archive) loadOnlineReplay(room?.match);
    const move = room?.match?.position.lastMove;
    if (sound && move && !alreadyReviewing) playOnlineSound(move.captured ? "capture" : "move");
    render();
  }

  function canThink(state) {
    return playLocal && session.state === state && session.review === null && !state.result &&
      !botPaused && players[state.turn] === "bot" && ruleset.value === state.rulesetId;
  }

  const bot = playLocal ? createBotController({
    current: canThink,
    apply(answer) {
      if (answer.claim) {
        if (!session.claim()) return false;
        storeSession();
        render();
        return true;
      }
      return Boolean(answer.move && commitMove(answer.move));
    },
    thinking(active) {
      botThinking = active;
      renderSeats();
    }
  }) : null;

  function scheduleBot() {
    if (bot && canThink(session.state)) bot.schedule(session.state, level, Boolean(session.drawReason()));
  }

  function translate() {
    if (!playing) status.textContent = bi("Xem trước R0.1 · Bàn A", "R0.1 preview · Board A");
    svg.setAttribute("aria-label", bi("Bàn lục giác 96 ô", "96-cell hexagonal board"));
    viewport.setAttribute("aria-label", bi("Kéo để di chuyển bàn khi phóng to", "Drag to pan when zoomed in"));
    seats.setAttribute("aria-label", bi("Thứ tự lượt", "Turn order"));
    languageButton.textContent = bi("English", "Tiếng Việt");
    appearanceButton.textContent = bi("Giao diện tối", "Dark appearance");
    appearanceButton.setAttribute("aria-pressed", String(appearance() === "dark"));
    for (const node of [...panel.querySelectorAll("[data-copy]"), ...scoresheet.querySelectorAll("[data-copy]")]) {
      node.textContent = bi(...COPY[node.dataset.copy]);
    }
    scoresheetTitle.textContent = bi(...COPY.scoresheet);
    ruleset.closest("label").querySelector("[data-copy]").textContent = bi(...COPY.ruleset);
    updateNotePrompt();
    paintFocus();
    for (const node of promotionDialog.querySelectorAll("[data-copy]")) node.textContent = bi(...COPY[node.dataset.copy]);
    if (playLocal) panel.querySelector("#threePlayerReset").textContent = bi("Bắt đầu ván mới", "New game");
    for (const select of Object.values(controllerInputs)) select.options[0].textContent = bi(...HUMAN);
    for (const option of levelSelect.options) option.textContent = bi(...LEVEL_LABELS[option.value]);
    const fixtureLabel = panel.querySelector("#threePlayerFixture");
    if (released) fixtureLabel?.remove();
    else {
      fixtureLabel.hidden = !fixture;
      if (fixture) fixtureLabel.textContent = bi(...fixture.labels) + " · " + bi(...fixture.hint);
    }
    if (playLocal) updateSetupSummary();
    const legacy = panel.querySelector("#threePlayerLegacy");
    legacy.hidden = !legacySave;
    legacy.textContent = bi("Bản lưu R1 được giữ riêng theo phiên bản luật cũ.", "The R1 save is preserved under its original rules version.");
    onlineLink.textContent = bi("Chơi Online 3PC", "Play 3PC online");
    onlineLobby?.paint();
    switchLink.textContent = online ? bi("Chơi cùng máy", "Play locally") : playLocal ? bi("Xem sơ đồ nước đi", "Explore move diagrams") : bi("Chơi ván 3 người", "Play a three-player game");
    for (const option of themeSelect.options) option.textContent = bi(...THEMES[option.value]);
    for (const option of sceneSelect.options) option.textContent = bi(REVIEW_SCENES[option.value].label, SCENE_EN[option.value]);
    for (const option of ruleset.options) option.textContent = bi(RULESETS[option.value].label, RULESET_EN[option.value]);
    for (const seat of SEATS) seats.querySelector(`[data-seat="${seat}"] small`).textContent = bi(...BOARD_LABELS[seat]);
  }

  function inspect(checked) {
    const selectedPiece = position.pieces[selected];
    if (selectedPiece) {
      info.textContent = `${bi(...PIECES[selectedPiece.type])} ${SEAT_LABELS[selectedPiece.seat]}` +
        (released ? "" : " · " + selected);
      if (showTargets.checked) info.textContent += ` · ${targets.length} ${bi("ô đích", "destinations")}`;
    } else if (position.lastMove) {
      const label = playing ? bi("Nước vừa đi", "Last move") : bi("Nước vừa thử", "Last move");
      info.textContent = `${label} ${position.lastMove.from} → ${position.lastMove.to}`;
    } else if (!playing || !position.result) {
      info.textContent = playing ? bi("Chạm hoặc kéo quân của phe đến lượt.", "Tap or drag a piece of the side to move.")
        : bi("Chạm hoặc kéo quân để thử nước đi.", "Tap or drag a piece to try a move.");
    } else {
      info.textContent = "";
    }
    if (checked.size) {
      const names = [...checked].map(seat => SEAT_LABELS[seat]).join(", ");
      info.textContent += bi(` Vua ${names} đang bị chiếu.`, ` Check on ${names}.`);
    }
    targetList.textContent = !released && showTargets.checked ? [...targets].sort().join(" · ") : "";
  }

  function storeSession() {
    try {
      localStorage.setItem(saveKey, JSON.stringify({
        ...session.serialize(), settings: { players, level, botPaused }
      }));
      storageError = false;
    } catch {
      storageError = true;
    }
  }

  function outcome(result) {
    const label = bi(...RESULT_LABELS[result.trigger ?? result.reason]);
    if (result.kind === "draw") return bi("Hòa · ", "Draw · ") + label;
    if (result.kind === "pending") return label;
    return bi(`${SEAT_LABELS[result.winner]} thắng · `, `${SEAT_LABELS[result.winner]} wins · `) + label;
  }

  function moveLabel(frame) {
    const move = frame?.lastMove;
    if (!move) return frame?.result ? outcome(frame.result) : "";
    if (move.kind === "castle") return move.side === "kingSide" ? "O-O" : "O-O-O";
    return move.pieceType.toUpperCase() + " " + move.from + (move.captured ? " × " : " → ") + move.to +
      (move.promotion ? "=" + move.promotion.toUpperCase() : "") + (move.kind === "en-passant" ? " e.p." : "");
  }

  function renderSeats() {
    const result = position.result;
    for (const item of seats.children) {
      const seat = item.dataset.seat;
      const out = !position.activeSeats.includes(seat) || result?.loser === seat;
      item.classList.toggle("is-eliminated", out);
      const label = item.querySelector("small");
      const state = item.querySelector(".three-player-seat-state");
      const rosterEntry = onlineRoom?.seats[seat];
      label.textContent = players[seat] === "bot" ? "Bot" + (playLocal ? " · " + bi(...LEVEL_LABELS[level]) : "") :
        online && !rosterEntry ? bi("Ghế trống", "Open seat") : bi(...HUMAN);
      if (out) {
        state.textContent = bi("Đã bị loại", "Eliminated");
      } else if (online && onlineRoom?.phase === "lobby") {
        state.textContent = rosterEntry?.ready ? bi("Sẵn sàng", "Ready") : rosterEntry ? bi("Đang chờ", "Waiting") : "";
      } else if (players[seat] === "bot") {
        const thinking = botThinking || onlineRoom?.phase === "playing";
        state.textContent = thinking && position.turn === seat && !result && session.review === null ?
          bi("Đang suy nghĩ", "Thinking") : "";
      } else {
        state.textContent = position.turn === seat && !result && (!online || onlineRoom?.phase === "playing") ?
          bi("Đến lượt", "To move") : "";
      }
      if (!result && position.turn === seat && (!online || onlineRoom?.phase === "playing")) item.setAttribute("aria-current", "true");
      else item.removeAttribute("aria-current");
    }
  }

  function updateSetupSummary() {
    const humans = SEATS.filter(seat => players[seat] === "human").length;
    panel.querySelector("#threePlayerSetupSummary").textContent =
      `${bi("Người chơi", "Players")} · ${humans} ${bi(...HUMAN)}` + (humans < 3 ? ` + ${3 - humans} Bot` : "");
  }

  function renderGame() {
    const viewing = session.review !== null;
    const result = position.result;
    if (viewing) status.textContent = `${bi("Xem lại", "Review")} · ${session.review}/${session.cursor}`;
    else if (result) status.textContent = outcome(result);
    else if (online && onlineRoom?.phase !== "playing") status.textContent = onlineRoom?.phase === "paused" ?
      bi("Ván tạm dừng", "Match paused") : bi("Sảnh Online 3PC", "3PC online lobby");
    else status.textContent = `${bi("Lượt", "Turn")} · ${SEAT_LABELS[position.turn]}`;
    const drawReason = session.drawReason();
    renderSeats();
    const onlineRuleset = panel.querySelector(".three-player-room-ruleset");
    onlineRuleset.hidden = !onlineRoom;
    if (onlineRoom) onlineRuleset.textContent = bi(RULESETS[onlineRoom.rulesetId].label, RULESET_EN[onlineRoom.rulesetId]);
    if (result?.drawnSeats) info.textContent += bi(
      ` Thua: ${SEAT_LABELS[result.loser]}. Hòa kỹ thuật: ${result.drawnSeats.map(seat => SEAT_LABELS[seat]).join(", ")}.`,
      ` Loss: ${SEAT_LABELS[result.loser]}. Technical draw: ${result.drawnSeats.map(seat => SEAT_LABELS[seat]).join(", ")}.`);
    if (result?.third) info.textContent += bi(` Thua: ${SEAT_LABELS[result.loser]}. Hạng giữa: ${SEAT_LABELS[result.third]}.`,
      ` Loser: ${SEAT_LABELS[result.loser]}. Third seat: ${SEAT_LABELS[result.third]}.`);
    if (ruleset.value !== session.state.rulesetId) info.textContent += bi(" Bấm Bắt đầu ván mới để áp dụng chế độ thắng.",
      " Start a new game to apply the win condition.");
    if (storageError) info.textContent += bi(" Không lưu được ván trên trình duyệt.", " The browser could not save this game.");
    undo.disabled = viewing || session.cursor === 0;
    redo.disabled = viewing || session.cursor === session.length;
    claim.hidden = viewing || !drawReason || players[position.turn] === "bot" ||
      Boolean(online && (onlineRoom?.phase !== "playing" || onlineRoom.you !== position.turn));
    claim.disabled = onlineBusy;
    resumeBot.hidden = viewing || !botPaused || Boolean(result) || players[position.turn] !== "bot" ||
      ruleset.value !== position.rulesetId;
    if (drawReason) claim.title = bi(...RESULT_LABELS[drawReason]);
    replay.hidden = viewing || Boolean(online && !onlineRoom?.match);
    replay.disabled = !session.cursor;
    prev.hidden = next.hidden = live.hidden = !viewing;
    prev.disabled = session.review === 0;
    next.disabled = session.review === session.cursor;
    history.replaceChildren();
    scoresheet.querySelector(".three-player-empty-history").hidden = session.cursor !== 0;
    scoresheet.querySelector(".three-player-review-buttons").hidden = session.cursor === 0;
    function historyRow(index, label, event = false) {
      const row = document.createElement("li");
      if (event) row.className = "three-player-elimination";
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.frame = index;
      if (!event && index === (session.review ?? session.cursor)) button.setAttribute("aria-current", "step");
      button.textContent = label;
      row.append(button);
      history.append(row);
    }
    let round = 1;
    let previousSeat = -1;
    for (let index = 1; index <= session.cursor; index++) {
      const frame = session.frame(index);
      const previous = session.frame(index - 1);
      const move = frame.lastMove;
      const claimed = frame.ply === previous.ply;
      if (!claimed || frame.result) {
        if (!claimed) {
          const seat = SEATS.indexOf(move.seat);
          if (seat <= previousSeat) round++;
          previousSeat = seat;
        }
        historyRow(index, claimed ? outcome(frame.result) :
          `${bi("Vòng", "Round")} ${round} · ${SEAT_LABELS[move.seat]} · ${moveLabel(frame)}`);
      }
      for (const defeat of frame.eliminations.slice(previous.eliminations.length)) {
        const who = SEAT_LABELS[defeat.seat];
        const credit = SEAT_LABELS[defeat.creditedTo];
        const label = bi(`${who} bị loại, ghi công ${credit}`, `${who} eliminated, credit to ${credit}`);
        historyRow(index, (credit ? label : bi(`${who} bị loại`, `${who} eliminated`)) +
          " · " + bi(...RESULT_LABELS[defeat.reason]), true);
      }
    }
  }

  function selectable(id) {
    const piece = position.pieces[id];
    return piece && (!playing || !position.result && session.review === null &&
      piece.seat === position.turn && players[position.turn] === "human" &&
      (!online || !onlineBusy && onlineRoom?.phase === "playing" && onlineRoom.you === position.turn));
  }

  function render() {
    if (playing) position = session.view;
    routes = selected && selectable(selected) && playing ? legalMoves(position, selected) : [];
    targets = selected && selectable(selected) ?
      (playing ? [...new Set(routes.map(move => move.to))] : previewMoves(position, selected)) : [];
    artwork.replaceChildren();
    highlights.replaceChildren();
    checkLayer.replaceChildren();
    marks.replaceChildren();
    const checking = new Set(SEATS.filter(seat => checkingSeats(position, seat).length > 0));
    for (const { id } of CELLS) {
      const node = nodes.get(id);
      const piece = position.pieces[id];
      const target = showTargets.checked && targets.includes(id);
      const checked = piece?.type === "k" && checking.has(piece.seat);
      const [x, y] = POLYGONS[id].center;
      node.classList.toggle("is-selected", id === selected);
      node.classList.toggle("is-last", id === position.lastMove?.from || id === position.lastMove?.to);
      node.classList.toggle("has-piece", Boolean(piece));
      node.classList.toggle("can-select", Boolean(selectable(id)));
      node.classList.toggle("is-target", target);
      node.setAttribute("tabindex", id === focusId ? "0" : "-1");
      node.setAttribute("aria-pressed", String(id === selected));
      node.setAttribute("aria-label", [id, piece && bi(...PIECES[piece.type]) + " " + SEAT_LABELS[piece.seat],
        checked && bi("đang bị chiếu", "in check"), target && bi("ô đích", "destination")].filter(Boolean).join(", "));
      if (id === position.lastMove?.from || id === position.lastMove?.to) {
        const points = POLYGONS[id].points.map(([px, py]) => [x + (px - x) * .87, y + (py - y) * .87]);
        svgNode("polygon", { points: pointsAttribute(points), class: "three-player-outline is-last" }, highlights);
      }
      if (checked) svgNode("circle", { cx: x, cy: y, r: 24 }, checkLayer);
      if (piece) {
        const group = drawPiece(artwork, piece, x, y, 44);
        group.classList.toggle("is-frozen", !position.activeSeats.includes(piece.seat));
      }
      const capture = playing ? routes.some(move => move.to === id && move.capturedAt) : piece;
      if (target) svgNode("circle", { cx: x, cy: y, r: capture ? 24 : 8, class: capture ? "is-capture" : "" }, marks);
    }
    inspect(checking);
    if (playing) renderGame();
  }

  function loadScene() {
    position = initialPosition();
    const scene = REVIEW_SCENES[sceneSelect.value];
    if (scene.pieces) {
      position.pieces = Object.fromEntries(Object.entries(scene.pieces).map(([id, code]) =>
        [id, { id, seat: seatFromCode[code[0]], type: code[1], moved: true }]));
    }
    selected = scene.from ?? null;
    focusId = selected ?? "W-e2";
    render();
  }

  function activate(id) {
    if (id) focusId = id;
    if (targets.includes(id)) {
      if (playing) {
        const matches = routes.filter(move => move.to === id);
        if (matches.length > 1) choosePromotion(matches);
        else commitMove(matches[0]);
        return;
      }
      position = placeForPreview(position, selected, id);
      selected = null;
    } else {
      selected = id !== selected && selectable(id) ? id : null;
    }
    render();
  }

  function commitMove(move) {
    if (online) {
      if (move && selectable(move.from)) onlineLobby.intent("move", { from: move.from, to: move.to, promotion: move.promotion });
      return false;
    }
    if (!session.play(move)) return false;
    selected = null;
    botPaused = false;
    storeSession();
    render();
    scheduleBot();
    return true;
  }

  function choosePromotion(moves) {
    const choices = promotionDialog.querySelector(".three-player-promotion-choices");
    const seat = position.turn;
    choices.replaceChildren();
    for (const move of moves) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.promotion = move.promotion;
      const icon = svgNode("svg", { viewBox: "-24 -24 48 48", width: 40, height: 40, "aria-hidden": "true" }, button);
      drawPiece(icon, { type: move.promotion, seat }, 0, 0, 44);
      button.append(bi(...PIECES[move.promotion]));
      button.addEventListener("click", () => {
        promotionDialog.close();
        commitMove(move);
      }, { once: true });
      choices.append(button);
    }
    promotionDialog.showModal();
  }

  function localPoint(event) {
    const matrix = svg.getScreenCTM();
    return new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
  }

  function pointerCell(event) {
    const { x, y } = localPoint(event);
    return hitTest(x, y);
  }

  svg.addEventListener("pointerdown", event => {
    if (!event.isPrimary) return;
    const from = pointerCell(event);
    const marking = noteLayer && from && (event.button === 2 ? "right" : event.button === 0 && annotate.checked ? "tap" : null);
    if (!marking && event.button !== 0) return;
    gesture = { id: event.pointerId, from, marking, x: event.clientX, y: event.clientY,
      offset, moved: false };
    svg.setPointerCapture(event.pointerId);
  });

  svg.addEventListener("pointermove", event => {
    if (gesture?.id !== event.pointerId || gesture.marking === "right") return;
    const dx = event.clientX - gesture.x;
    const dy = event.clientY - gesture.y;
    if (!gesture.moved && Math.hypot(dx, dy) < 6) return;
    if (gesture.marking === "tap") {
      gesture.moved = true;
      if (scale > 1) pan([gesture.offset[0] + dx, gesture.offset[1] + dy]);
      return;
    }
    if (!gesture.moved) {
      gesture.moved = true;
      if (selectable(gesture.from)) {
        selected = focusId = gesture.from;
        render();
      }
    }
    const piece = selectable(gesture.from) && position.pieces[gesture.from];
    if (piece) {
      const { x, y } = localPoint(event);
      dragLayer.replaceChildren();
      drawPiece(dragLayer, piece, x, y, 48);
    } else if (scale > 1) {
      viewport.classList.add("is-panning");
      pan([gesture.offset[0] + dx, gesture.offset[1] + dy]);
    }
  });

  function cancelPointer() {
    gesture = null;
    dragLayer.replaceChildren();
    viewport.classList.remove("is-panning");
  }

  svg.addEventListener("pointerup", event => {
    if (gesture?.id !== event.pointerId) return;
    const to = pointerCell(event);
    if (gesture.marking === "right") {
      if (to) toggleBoardNote(gesture.from, to);
    } else if (gesture.marking === "tap") {
      if (!gesture.moved && to === gesture.from) noteSelection.choose(to, noteKind.value === "arrow");
    } else if (!gesture.moved || (selectable(gesture.from) && targets.includes(to))) activate(to);
    cancelPointer();
  });
  if (noteLayer) svg.addEventListener("contextmenu", event => {
    if (pointerCell(event)) event.preventDefault();
  });
  svg.addEventListener("pointercancel", cancelPointer);
  svg.addEventListener("lostpointercapture", cancelPointer);
  function activateFocusedCell(id) {
    if (noteLayer && annotate.checked) noteSelection.choose(id, noteKind.value === "arrow");
    else activate(id);
  }
  cellLayer.addEventListener("click", event => {
    if (event.detail === 0 && event.target.dataset.cell) activateFocusedCell(event.target.dataset.cell);
  });
  cellLayer.addEventListener("keydown", event => {
    const id = event.target.dataset.cell;
    if (!id) return;
    const direction = ["ArrowDown", "ArrowRight", "ArrowUp", "ArrowLeft"].indexOf(event.key);
    if (direction >= 0) {
      const next = CELL_BY_ID[id].edges[direction]?.id;
      if (next) {
        nodes.get(focusId).setAttribute("tabindex", "-1");
        focusId = next;
        nodes.get(next).setAttribute("tabindex", "0");
        nodes.get(next).focus();
      }
    } else if (event.key === " " || event.key === "Enter") {
      activateFocusedCell(id);
    } else if (event.key === "Escape") {
      noteSelection.reset();
      selected = null;
      render();
    } else {
      return;
    }
    event.preventDefault();
  });
  sceneSelect.addEventListener("change", loadScene);
  const reset = panel.querySelector("#threePlayerReset");
  if (playLocal) {
    function changeFrame(action, pause = false) {
      if (!action()) return;
      bot.cancel();
      if (pause) botPaused = true;
      selected = null;
      storeSession();
      render();
      scheduleBot();
    }
    reset.addEventListener("click", () => {
      bot.cancel();
      clearBoardNotes();
      const chosen = ruleset.value;
      session = fixture ? newSession(chosen, { ...fixture.opening(), rulesetId: chosen }) : newSession(chosen);
      botPaused = false;
      selected = null;
      focusId = "W-e2";
      storeSession();
      render();
      scheduleBot();
    });
    undo.addEventListener("click", () => changeFrame(session.undo, true));
    redo.addEventListener("click", () => changeFrame(session.redo, true));
    claim.addEventListener("click", () => changeFrame(session.claim));
    replay.addEventListener("click", () => changeFrame(() => session.seek(0)));
    prev.addEventListener("click", () => changeFrame(() => session.seek(session.review - 1)));
    next.addEventListener("click", () => changeFrame(() => session.seek(session.review + 1)));
    live.addEventListener("click", () => changeFrame(() => session.seek(null)));
    history.addEventListener("click", event => {
      const index = event.target.dataset.frame;
      if (index) {
        changeFrame(() => session.seek(Number(index)));
        history.querySelector(`[data-frame="${index}"]`)?.focus();
      }
    });
    resumeBot.addEventListener("click", () => {
      botPaused = false;
      storeSession();
      render();
      scheduleBot();
    });
    ruleset.addEventListener("change", () => {
      bot.cancel();
      render();
      scheduleBot();
    });
    for (const [seat, input] of Object.entries(controllerInputs)) {
      input.addEventListener("change", () => {
        const next = { ...players, [seat]: input.value };
        if (!SEATS.some(side => next[side] === "human")) {
          input.value = players[seat];
          setupNotice.hidden = false;
          setupNotice.textContent = bi("Giữ ít nhất một ghế Người.", "Keep at least one human seat.");
          return;
        }
        bot.cancel();
        setupNotice.hidden = true;
        players = next;
        botPaused = false;
        selected = null;
        updateSetupSummary();
        storeSession();
        render();
        scheduleBot();
      });
    }
    levelSelect.addEventListener("change", () => {
      bot.cancel();
      level = levelSelect.value;
      storeSession();
      render();
      scheduleBot();
    });
  } else if (online) {
    reset.hidden = undo.hidden = redo.hidden = true;
    undo.parentElement.hidden = true;
    loadOnlineReplay(null);
    onlineLobby = mountLobby(panel, {
      bi, config: onlineConfig, code: /^\d{6}$/.test(roomCode ?? "") ? roomCode : null,
      rulesetField: ruleset.closest("label"),
      controls: panel.querySelector(".three-player-control-group"),
      preferences: panel.querySelector(".three-player-preference-group"),
      dialogHost: stage,
      change: receiveOnline, soundEnabled, setSound: setOnlineSound,
      busyChange(value) { onlineBusy = value; },
      reviewPast(match) {
        archive = match;
        loadOnlineReplay(match);
        session.seek(session.cursor);
        selected = null;
        render();
      }
    });
    ruleset.addEventListener("change", () => onlineLobby.setRuleset(ruleset.value));
    claim.addEventListener("click", () => onlineLobby.intent("claim"));
    function seek(index) {
      selected = null;
      if (index === null && archive) {
        archive = null;
        loadOnlineReplay(onlineRoom?.match);
      }
      session.seek(index);
      render();
    }
    replay.addEventListener("click", () => seek(0));
    prev.addEventListener("click", () => seek(session.review - 1));
    next.addEventListener("click", () => seek(session.review + 1));
    live.addEventListener("click", () => seek(null));
    history.addEventListener("click", event => {
      if (event.target.dataset.frame) seek(Number(event.target.dataset.frame));
    });
  } else {
    reset.addEventListener("click", loadScene);
  }
  themeSelect.addEventListener("change", () => setBoardTheme(themeSelect.value));
  debug.addEventListener("change", () => stage.classList.toggle("show-debug", debug.checked));
  showTargets.addEventListener("change", () => {
    try { localStorage.setItem(TARGET_KEY, JSON.stringify(showTargets.checked)); } catch {}
    render();
  });
  languageButton.addEventListener("click", () => {
    language = bi("en", "vi");
    setLanguage(language);
    translate();
    render();
  });
  appearanceButton.addEventListener("click", () => {
    setTheme(appearance() === "dark" ? "light" : "dark");
    translate();
  });

  function pan(values) {
    const size = [viewport.clientWidth, viewport.clientHeight];
    offset = values.map((value, axis) => Math.min(0, Math.max(value, size[axis] * (1 - scale))));
    svg.style.transform = `translate(${offset[0]}px, ${offset[1]}px) scale(${scale})`;
  }

  zoom.addEventListener("input", () => {
    const next = Number(zoom.value) / 100;
    const center = [viewport.clientWidth / 2, viewport.clientHeight / 2];
    const centered = center.map((point, axis) => point - (point - offset[axis]) * next / scale);
    scale = next;
    pan(centered);
    viewport.classList.toggle("is-zoomed", scale > 1);
    panel.querySelector("output").value = zoom.value + "%";
  });
  new ResizeObserver(() => pan(offset)).observe(viewport);

  translate();
  if (playing) render();
  else loadScene();
  boardArea.prepend(stage);
  sidePanel.prepend(panel);
  document.body.classList.add("three-player-preview");
  if (bot) {
    window.addEventListener("pagehide", () => bot.dispose());
    window.addEventListener("pageshow", event => {
      if (event.persisted) scheduleBot();
    });
    scheduleBot();
  }
}
