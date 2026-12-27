import { CLOCKS, clockAt } from "./clock.mjs";
import { CODE, getConfig, makeTransport, parseLocator, savedSeat } from "./client.mjs";
import { archiveOnline } from "../offline-session.mjs";

const text = {
  en: {
    title: "Play online", info: "Table information", create: "Create table", code: "Enter code", join: "Join table",
    locator: "Room code or invite link", close: "Close", preset: "Time control", custom: "Custom", status: "Status",
    paste: "Paste", pasteFailed: "Paste the room code or invite link into the field.", back: "Back", clear: "Clear", delete: "Delete digit",
    copyCode: "Copy room code", codeCopied: "Room code copied.",
    perMove: "60 seconds per move", minutes: "Minutes", extra: "Extra seconds", increment: "Increment", delay: "Delay",
    seat: "Preferred side", w: "White", b: "Black", leave: "Leave room", ready: "Ready", readyDone: "Ready ✓", switch: "Switch seat",
    link: "Invite link", copied: "Invite link copied.", showLink: "Copy this invite link.",
    waiting: "Waiting for another player…", readyWait: "Waiting for the other player to get ready…",
    both: "Both players are here.", countdown: "Starting in", playing: "Game in progress", finished: "Game finished",
    closed: "Room closed", room: "Room code", game: "Game", draw: "Offer draw", takeback: "Request takeback",
    storage: "The completed game could not be saved on this device.",
    resign: "Resign", rematch: "Offer rematch", swap: "Swap colors in rematch", accept: "Accept", decline: "Decline",
    cancel: "Cancel offer", sent: "Offer sent", received: "Offer received", ply: "half-move(s)",
    accepted: "Offer accepted.", declined: "Offer declined.", cancelled: "Offer canceled.", expired: "Offer expired.",
    leaveConfirm: "Leave this game and lose by forfeit?", resignConfirm: "Resign this game?",
    onlineGuard: "Leave your current Online room before joining another one.",
    reconnecting: "Connection interrupted. Reconnecting…", pendingLeave: "Waiting for the server to confirm you left.",
    retry: "Retry", busy: "Connecting…", invalidCode: "Enter six digits, a room invite, or a TK- / STD- code.",
    ambiguous: "This code matches two rooms. Use the original invite or add TK- for Twin Kings or STD- for Standard.",
    "standard-unavailable": "Standard Online is unavailable here. Open the original Standard invite.",
    "standard-room": "This code or invite is for Standard Chess.",
    standard: "Join Standard Chess",
    vacant: "Waiting…", seated: "Player joined", you: "You",
    "admission-paused": "New room entries are paused. Saved seats can still reconnect.",
    "not-found": "Room not found.", full: "That room is full.", "not-seated": "Your seat could not be recovered.",
    stale: "The room changed. Try again.", "rate-limit": "Please wait before trying again.",
    quota: "You have used both takeback requests.", cooldown: "Wait one minute between takeback requests.",
    "no-own-move": "There is no move of yours to take back.", "offer-pending": "An offer is already pending.",
    "illegal-move": "That move is no longer legal.", "premove-invalid": "Queued move canceled.",
    "not-your-turn": "It is the other player's turn.", left: "The other player left.",
    problem: "The room request could not be completed. Try again."
  },
  vi: {
    title: "Chơi online", info: "Thông tin bàn", create: "Tạo bàn", code: "Nhập mã", join: "Vào bàn",
    locator: "Mã bàn hoặc link mời", close: "Đóng", preset: "Thời gian", custom: "Tùy chỉnh", status: "Trạng thái",
    paste: "Dán", pasteFailed: "Hãy dán mã bàn hoặc link mời vào ô nhập.", back: "Quay lại", clear: "Xóa hết", delete: "Xóa chữ số",
    copyCode: "Sao chép mã bàn", codeCopied: "Đã sao chép mã bàn.",
    perMove: "60 giây mỗi nước", minutes: "Số phút", extra: "Giây cộng thêm", increment: "Cộng giờ", delay: "Trì hoãn",
    seat: "Màu mong muốn", w: "Trắng", b: "Đen", leave: "Rời bàn", ready: "Sẵn sàng", readyDone: "Đã sẵn sàng", switch: "Đổi ghế",
    link: "Link mời", copied: "Đã sao chép link mời.", showLink: "Sao chép link mời bên dưới.",
    waiting: "Đang chờ người chơi thứ hai…", readyWait: "Đang chờ người còn lại sẵn sàng…",
    both: "Hai người đã vào phòng.", countdown: "Bắt đầu sau", playing: "Ván đang diễn ra", finished: "Ván đã kết thúc",
    closed: "Phòng đã đóng", room: "Mã bàn", game: "Ván", draw: "Cầu hòa", takeback: "Xin hoàn tác",
    storage: "Chưa lưu được ván đã kết thúc trên thiết bị này.",
    resign: "Chịu thua", rematch: "Mời tái đấu", swap: "Đổi màu khi tái đấu", accept: "Chấp nhận", decline: "Từ chối",
    cancel: "Hủy đề nghị", sent: "Đã gửi đề nghị", received: "Nhận được đề nghị", ply: "nửa nước",
    accepted: "Đã chấp nhận đề nghị.", declined: "Đã từ chối đề nghị.", cancelled: "Đã hủy đề nghị.", expired: "Đề nghị đã hết hạn.",
    leaveConfirm: "Rời ván này và chấp nhận bị xử thua?", resignConfirm: "Chịu thua ván này?",
    onlineGuard: "Hãy rời phòng Online hiện tại trước khi vào phòng khác.",
    reconnecting: "Mất kết nối. Đang thử kết nối lại…", pendingLeave: "Đang chờ máy chủ xác nhận rời phòng.",
    retry: "Thử lại", busy: "Đang kết nối…", invalidCode: "Nhập mã sáu số, link mời hoặc mã có tiền tố TK- / STD-.",
    ambiguous: "Mã này trùng giữa hai phòng. Dùng link mời gốc, thêm TK- cho Song Vương hoặc STD- cho cờ tiêu chuẩn.",
    "standard-unavailable": "Cờ tiêu chuẩn Online chưa khả dụng tại đây. Hãy mở link mời gốc.",
    "standard-room": "Mã hoặc link mời này thuộc cờ tiêu chuẩn.",
    standard: "Vào bàn cờ tiêu chuẩn",
    vacant: "Đang chờ…", seated: "Đã có người chơi", you: "Bạn",
    "admission-paused": "Đang tạm dừng nhận người chơi mới. Ghế đã lưu vẫn có thể kết nối lại.",
    "not-found": "Không tìm thấy phòng.", full: "Phòng đã đủ người.", "not-seated": "Chưa khôi phục được ghế của bạn.",
    stale: "Phòng vừa thay đổi. Hãy thử lại.", "rate-limit": "Hãy đợi một chút rồi thử lại.",
    quota: "Bạn đã dùng hết hai lượt xin hoàn tác.", cooldown: "Chờ một phút giữa hai lần xin hoàn tác.",
    "no-own-move": "Chưa có nước đi của bạn để hoàn tác.", "offer-pending": "Đang có một đề nghị chờ trả lời.",
    "illegal-move": "Nước đi này không còn hợp lệ.", "premove-invalid": "Đã hủy nước đặt trước.",
    "not-your-turn": "Đến lượt người còn lại.", left: "Người chơi còn lại đã rời phòng.",
    problem: "Chưa thực hiện được yêu cầu với phòng. Hãy thử lại."
  }
};
const opposite = side => side === "w" ? "b" : "w";
const duration = value => {
  const s = Math.max(0, Math.ceil(value / 1000));
  return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
};

export { getConfig, parseLocator, savedSeat };

export function createOnlineUI({ config, language, isFlipped, formatClock, canEnter, onConnect, onState, onLeave, onStandard, onEntryVisibility }) {
  const root = document.getElementById("twinKingsOnlinePanel");
  const info = document.getElementById("tkoInfoButton");
  const boardPlayers = ["Top", "Bottom"].map(position => {
    const panel = document.getElementById("tkoBoard" + position + "Player");
    return { panel, name: panel.querySelector(".online-board-player__name"), clock: panel.querySelector(".online-board-player__clock") };
  });
  root.innerHTML = `
    <dialog id="tkoEntryDialog" class="tko-dialog online-entry-card" aria-labelledby="tkoEntryTitle">
    <header class="online-entry-header">
      <h2 id="tkoEntryTitle" class="online-entry-title" data-tko-label="title"></h2>
      <button class="online-room-modal__x" type="button" data-command="close" data-tko-aria="close">×</button>
    </header>
    <div class="online-entry-actions">
      <button type="button" data-command="create" data-tko-label="create"></button>
      <button type="button" data-command="join-step" data-tko-label="code"></button>
    </div>
    <form id="tkoEntry" class="online-join-panel" hidden>
      <label class="online-join-field" for="tkoCode">
        <span data-tko-label="locator"></span>
        <span class="online-join-code-row">
          <input id="tkoCode" autocomplete="one-time-code" maxlength="2048" placeholder="000000" autocapitalize="off" spellcheck="false">
          <button type="button" data-command="paste" data-tko-label="paste"></button>
        </span>
      </label>
      <div class="online-keypad">
        ${Array.from("123456789", digit => '<button type="button" data-code-key="' + digit + '">' + digit + "</button>").join("")}
        <button type="button" data-code-key="delete" data-tko-aria="delete">⌫</button>
        <button type="button" data-code-key="0">0</button>
        <button type="button" class="tko-clear-code" data-code-key="clear" data-tko-label="clear"></button>
      </div>
      <div class="online-join-actions">
        <button type="button" data-command="join-back" data-tko-label="back"></button>
        <button type="submit" data-tko-label="join"></button>
      </div>
    </form>
      <fieldset id="tkoCreateFields" class="online-time-control-panel">
        <label class="online-time-field"><span data-tko-label="preset"></span><select id="tkoPreset">
          ${Object.keys(CLOCKS).map(value => '<option value="' + value + '"' +
            (value === "60" ? ' data-tko-label="perMove"' : '') + '>' + value + '</option>').join("")}
          <option value="custom" data-tko-label="custom"></option>
        </select></label>
        <div id="tkoCustom" class="online-custom-time-panel" hidden>
          <label class="online-time-field"><span data-tko-label="minutes"></span><input id="tkoBase" type="number" min="1" max="180" value="15"></label>
          <label class="online-time-field"><span data-tko-label="extra"></span><input id="tkoExtra" type="number" min="0" max="60" value="5"></label>
          <label class="online-time-field"><select id="tkoCustomMode" aria-label="Clock mode"><option value="increment" data-tko-label="increment"></option><option value="delay" data-tko-label="delay"></option></select></label>
        </div>
        <label class="online-time-field tko-seat-field"><span data-tko-label="seat"></span><select id="tkoSeat"><option value="w" data-tko-label="w"></option><option value="b" data-tko-label="b"></option></select></label>
      </fieldset>
      <button type="button" data-command="restore" data-tko-label="retry" hidden></button>
      <p id="tkoEntryMessage" class="online-modal-status" role="status" hidden></p>
      <button type="button" data-command="standard" data-tko-label="standard" hidden></button>
    </dialog>
    <dialog id="tkoRoomDialog" class="tko-dialog online-room-modal__card" aria-labelledby="tkoRoomTitle">
    <header class="online-room-modal__header">
      <h2 id="tkoRoomTitle" data-tko-label="info"></h2>
      <button class="online-room-modal__x" type="button" data-command="close-info" data-tko-aria="close">×</button>
    </header>
    <div class="online-room-info" id="tkoRoom">
      <div class="online-room-code-section">
        <div class="online-room-code-label tko-code-label"><span data-tko-label="room"></span><span id="tkoGameNumber"></span></div>
        <div class="online-room-code-card">
          <strong id="tkoHeading" class="online-room-code-value"></strong>
          <button type="button" data-command="copy-code" data-tko-aria="copyCode" class="online-room-code-copy">📋</button>
        </div>
      </div>
      <div class="online-room-main-info">
        <div class="online-room-info__row"><span data-tko-label="w" data-tko-field></span>
          <div class="tko-player-value"><strong id="tkoWhitePlayer"></strong><output id="tkoWhite"></output></div>
        </div>
        <button type="button" data-command="seat" data-tko-aria="switch" class="online-room-seat-swap">⇅</button>
        <div class="online-room-info__row"><span data-tko-label="b" data-tko-field></span>
          <div class="tko-player-value"><strong id="tkoBlackPlayer"></strong><output id="tkoBlack"></output></div>
        </div>
        <div class="online-room-info__row"><span data-tko-label="preset" data-tko-field></span><strong id="tkoTimeValue"></strong></div>
        <div class="online-room-info__row"><span data-tko-label="status" data-tko-field></span><strong id="tkoPhase" role="status"></strong></div>
      </div>
    </div>
    <div class="online-room-modal__actions">
        <button data-command="link" data-tko-label="link"></button>
        <button data-command="ready" data-tko-label="ready"></button>
        <button data-command="draw" data-tko-label="draw"></button>
        <button data-command="takeback" data-tko-label="takeback"></button>
        <button data-command="resign" data-tko-label="resign"></button>
        <button data-command="rematch" data-tko-label="rematch"></button>
        <label id="tkoSwapLabel"><input id="tkoSwap" type="checkbox"><span data-tko-label="swap"></span></label>
        <button data-command="leave" data-tko-label="leave"></button>
        <button data-command="close-table" data-tko-label="close"></button>
    </div>
    <input id="tkoInvite" readonly hidden>
    <div id="tkoOffer" class="online-time-proposal-panel" hidden>
        <p id="tkoOfferText" role="status"></p>
        <div class="online-time-proposal-actions">
          <button data-command="accept" data-tko-label="accept"></button>
          <button data-command="decline" data-tko-label="decline"></button>
          <button data-command="cancel" data-tko-label="cancel"></button>
        </div>
    </div>
    <p id="tkoMessage" class="online-modal-status" role="status" hidden></p>
    </dialog>
    <p id="tkoLiveNotice" class="tko-live-notice" role="status" hidden></p>`;
  const el = id => root.querySelector("#tko" + id);
  const controls = new Map(Array.from(root.querySelectorAll("[data-command]"), node => [node.dataset.command, node]));
  const copy = () => text[language()] ?? text.vi;
  let opened = false;
  let entering = false;
  let leaving = false;
  let message = null;
  let tick = null;
  let step = null;
  let roomOpened = false;
  let lastEntryOpen = false;
  let standardCode = null;
  let previousPhase;
  const transport = makeTransport(config, { onChange(view) {
    const phase = view.snapshot?.phase;
    if (phase === "playing" && previousPhase !== phase) roomOpened = false;
    previousPhase = phase;
    if (view.snapshot) onState(view);
    render();
  } });

  function say(reason) {
    message = reason;
    render();
  }

  function open(entryOnly = false) {
    step = entryOnly ? "join" : null;
    standardCode = null;
    opened = true;
    say(null);
  }

  function render() {
    const words = copy();
    info.textContent = words.info;
    info.hidden = !hasSeat();
    for (const { panel } of boardPlayers) panel.classList.toggle("hidden", !hasSeat());
    for (const node of root.querySelectorAll("[data-tko-label]")) {
      node.textContent = words[node.dataset.tkoLabel] + (node.hasAttribute("data-tko-field") ? ":" : "");
    }
    const { snapshot: room, busy, connected } = transport.state();
    for (const node of root.querySelectorAll("[data-tko-aria]")) {
      node.title = words[node.dataset.tkoAria];
      node.setAttribute("aria-label", node.title);
    }
    const entry = el("EntryDialog");
    const table = el("RoomDialog");
    if ((!opened || room) && entry.open) entry.close();
    if ((!room || !roomOpened) && table.open) table.close();
    if (opened && !room && !entry.open) entry.showModal();
    if (room && roomOpened && !table.open) table.showModal();
    if (entry.open !== lastEntryOpen) {
      lastEntryOpen = entry.open;
      onEntryVisibility?.(entry.open);
    }
    el("Entry").hidden = step !== "join";
    el("Code").disabled = entering;
    for (const button of el("Entry").querySelectorAll("button")) button.disabled = entering;
    el("CreateFields").hidden = step === "join";
    el("CreateFields").disabled = entering;
    el("Custom").hidden = el("Preset").value !== "custom";
    el("CustomMode").setAttribute("aria-label", words.preset);
    controls.get("close").disabled = entering;
    for (const command of ["create", "join-step"]) controls.get(command).disabled = entering;
    controls.get("standard").hidden = !standardCode;
    controls.get("restore").hidden = !savedSeat(localStorage);
    controls.get("restore").disabled = entering;
    if (room) {
      const lobby = room.phase === "lobby";
      const playing = room.phase === "playing";
      const finished = room.phase === "finished";
      const seat = room.seat;
      const activeOffer = room.offer;
      info.classList.toggle("online-table-info-alert", Boolean(activeOffer && activeOffer.by !== seat));
      for (const [side, id] of [["w", "WhitePlayer"], ["b", "BlackPlayer"]]) {
        el(id).textContent = words[side === seat ? "you" : room.occupied[side] ? "seated" : "vacant"];
      }
      const hide = (key, value) => { controls.get(key).hidden = value; };
      const roomCommands = ["seat", "ready", "draw", "takeback", "resign", "rematch", "accept", "decline", "cancel", "leave"];
      for (const key of roomCommands) controls.get(key).disabled = busy || !connected || leaving;
      hide("seat", !lobby || !seat || room.occupied[opposite(seat)]);
      hide("ready", !lobby || !seat);
      controls.get("ready").disabled ||= !seat || !room.occupied[opposite(seat)] || room.ready[seat];
      controls.get("ready").textContent = words[room.ready[seat] ? "readyDone" : "ready"];
      for (const kind of ["draw", "takeback", "resign"]) hide(kind, !playing);
      hide("rematch", !finished || Boolean(activeOffer) || room.departed[opposite(seat)]);
      el("SwapLabel").hidden = controls.get("rematch").hidden;
      el("Offer").hidden = !activeOffer;
      if (activeOffer) {
        const sent = activeOffer.by === seat;
        hide("accept", sent);
        hide("decline", sent);
        hide("cancel", !sent);
      }
      el("Heading").textContent = "TK-" + room.roomCode;
      el("GameNumber").textContent = words.game + " " + room.gameNumber;
      const { baseMs, incrementMs, delayMs } = room.control;
      el("TimeValue").textContent = !baseMs ? words.perMove : baseMs / 60000 + "+" +
        (delayMs ? delayMs / 1000 + " " + words.delay : incrementMs / 1000);
      root.dataset.revision = room.revision;
      root.dataset.phase = room.phase;
      root.dataset.seat = seat ?? "";
      root.dataset.connected = String(connected);
      root.dataset.ackMs = transport.state().latency ?? "";
      drawClock();
    }
    const notice = entering ? "busy" : leaving ? "pendingLeave" : room && !connected ? "reconnecting" :
      message || room?.notice?.reason;
    const readable = words[notice] || (message ? words.problem : "");
    for (const [id, visible] of [["EntryMessage", !room], ["Message", Boolean(room)], ["LiveNotice", Boolean(room) && !table.open]]) {
      el(id).textContent = visible ? readable : "";
      el(id).hidden = !visible || !readable;
    }
  }

  function drawClock() {
    const { snapshot: room, serverNow, connected } = transport.state();
    if (!room) return;
    const now = serverNow();
    const words = copy();
    const { control, clockState } = room;
    const estimate = clockAt(control, clockState, now);
    const bottom = (isFlipped() ?? (room.seat === "b")) ? "b" : "w";
    for (const [side, id] of [["w", "White"], ["b", "Black"]]) {
      const active = clockState.side === side;
      const clock = el(id);
      const ms = control.baseMs ? estimate.balance[side] : active ? control.delayMs - estimate.used : control.delayMs;
      const clockText = formatClock(ms);
      if (clock.textContent !== clockText) clock.textContent = clockText;
      clock.classList.toggle("running", active);
      clock.dataset.ms = Math.round(ms);
      const outside = boardPlayers[side === bottom ? 1 : 0];
      const label = words[side] + ": " + el(id + "Player").textContent;
      if (outside.name.textContent !== label) outside.name.textContent = label;
      const display = connected ? clockText : "—";
      if (outside.clock.textContent !== display) outside.clock.textContent = display;
      outside.panel.dataset.side = side;
      outside.panel.classList.toggle("online-board-player--active", active && connected && room.phase === "playing");
      outside.panel.classList.toggle("online-board-player--low-time", active && connected && ms <= 30000);
    }
    const state = room.phase === "lobby" ?
      room.startAt ? words.countdown + " " + Math.max(0, Math.ceil((room.startAt - now) / 1000)) :
        !room.occupied.w || !room.occupied.b ? words.waiting : room.ready[room.seat] ? words.readyWait : words.both :
      words[room.phase];
    if (el("Phase").textContent !== state) el("Phase").textContent = state;
    if (room.offer) {
      const offer = room.offer;
      const label = (offer.by === room.seat ? words.sent : words.received) + " · " + words[offer.kind] +
        (offer.plies ? " · " + offer.plies + " " + words.ply : offer.swap ? " · " + words.swap : "") +
        " · " + duration(offer.expiresAt - now);
      if (el("OfferText").textContent !== label) el("OfferText").textContent = label;
    }
  }

  function hasSeat() {
    return Boolean(transport.state().snapshot);
  }

  async function enter(op, code, options) {
    if (entering || hasSeat()) return;
    if (!canEnter()) { open(true); say("onlineGuard"); return; }
    opened = true;
    entering = true;
    say(null);
    try {
      if (op === "join") {
        const route = options.explicit ? { ok: true, variant: options.variant } : await transport.resolve(code);
        if (!route.ok) { say(route.reason); return; }
        if (!canEnter()) { say("onlineGuard"); return; }
        if (route.variant === "standard") {
          standardCode = code;
          say("standard-room");
          return;
        }
        if (route.variant !== "twin-kings") { say("problem"); return; }
      }
      const response = await transport.connect(op, code, options);
      if (!response.ok) { say(response.reason); return; }
      const { snapshot } = transport.state();
      if (!snapshot.seat || snapshot.departed[snapshot.seat]) {
        let reason = "left";
        if (snapshot.result) {
          try { archiveOnline(localStorage, snapshot); } catch { reason = "storage"; }
        }
        transport.stop({ forget: true });
        say(reason);
        return;
      }
      onConnect({ state: transport.state, act, say }, transport.state());
      previousPhase = snapshot.phase;
      roomOpened = snapshot.phase === "lobby";
      tick = setInterval(drawClock, 250);
    } catch {
      say("problem");
    } finally {
      entering = false;
      render();
    }
  }

  function finishLeave(value) {
    if (value.ok || value.snapshot?.departed?.[value.snapshot.seat]) {
      onState(transport.state());
      transport.stop({ forget: true });
      clearInterval(tick);
      opened = false;
      roomOpened = false;
      leaving = false;
      render();
      onLeave();
    } else if (!["network", "unavailable", "busy"].includes(value.reason)) {
      leaving = false;
      say(value.reason);
    }
  }

  async function act(kind, args) {
    if (leaving) return;
    if (kind === "leave") leaving = true;
    message = null;
    const prior = transport.state().snapshot;
    const recover = recovered => {
      if (kind === "leave") finishLeave(recovered);
      else if (!recovered.ok) say(recovered.reason);
    };
    let value = await transport.send(kind, args, recover);
    const updated = transport.state().snapshot;
    const sameSeat = updated?.roomId === prior.roomId && updated.gameNumber === prior.gameNumber && updated.seat === prior.seat;
    const retryReady = kind === "ready" && updated?.phase === "lobby" && !updated.ready[updated.seat];
    const retryLeave = kind === "leave" && (updated?.phase === prior.phase || updated?.phase === "finished");
    if (value.reason === "stale" && sameSeat && (retryReady || retryLeave)) {
      value = await transport.send(kind, args, recover);
    }
    if (kind === "leave") finishLeave(value);
    else if (!value.ok) say(value.reason);
  }

  function join(value) {
    standardCode = null;
    const locator = parseLocator(value);
    if (!locator) { open(true); say("invalidCode"); return; }
    const prefix = locator.variant === "standard" ? "STD-" : "TK-";
    el("Code").value = locator.explicit ? prefix + locator.code : locator.code;
    return enter("join", locator.code, { ...locator, route: locator.explicit ? "explicit" : "directory", seat: el("Seat").value });
  }

  info.addEventListener("click", () => { if (hasSeat()) { roomOpened = true; render(); } });
  el("EntryDialog").addEventListener("cancel", event => {
    event.preventDefault();
    if (!entering) { opened = false; render(); }
  });
  el("RoomDialog").addEventListener("cancel", event => {
    event.preventDefault();
    roomOpened = false;
    render();
  });
  el("Entry").addEventListener("submit", event => { event.preventDefault(); join(el("Code").value); });
  el("Preset").addEventListener("change", render);
  root.addEventListener("click", async event => {
    const key = event.target.closest("[data-code-key]")?.dataset.codeKey;
    if (key) {
      const input = el("Code");
      const digits = /^\d{0,6}$/.test(input.value) ? input.value : "";
      if (key === "clear") input.value = "";
      else if (key === "delete") input.value = input.value.slice(0, -1);
      else input.value = (digits + key).slice(0, 6);
      return;
    }
    const command = event.target.closest("[data-command]")?.dataset.command;
    if (!command) return;
    const { snapshot } = transport.state();
    if (command === "close") { opened = false; render(); return; }
    if (command === "close-info" || command === "close-table") { roomOpened = false; render(); return; }
    if (command === "join-back" || command === "join-step") {
      step = command === "join-step" ? "join" : null;
      standardCode = null;
      say(null);
      if (step === "join") el("Code").focus();
      return;
    }
    if (command === "paste") {
      try {
        const code = await navigator.clipboard.readText();
        if (el("EntryDialog").open && step === "join" && !entering) el("Code").value = code.trim();
      } catch {
        if (el("EntryDialog").open && step === "join") { say("pasteFailed"); el("Code").focus(); }
      }
      return;
    }
    if (command === "standard" && standardCode && canEnter()) {
      const code = standardCode;
      standardCode = null;
      opened = false;
      render();
      if (!onStandard(code)) { open(true); say("standard-unavailable"); }
      return;
    }
    if (command === "restore") { await enter("restore"); return; }
    if (command === "create") {
      const custom = { base: Number(el("Base").value), extra: Number(el("Extra").value), mode: el("CustomMode").value };
      await enter("create", undefined, { seat: el("Seat").value, preset: el("Preset").value, custom });
      return;
    }
    if (!snapshot) return;
    if (command === "copy-code") {
      const code = "TK-" + snapshot.roomCode;
      try {
        await navigator.clipboard.writeText(code);
        if (transport.state().snapshot?.roomId === snapshot.roomId) say("codeCopied");
      } catch {
        if (transport.state().snapshot?.roomId === snapshot.roomId) window.prompt(copy().copyCode, code);
      }
      return;
    }
    if (command === "link") {
      const invite = new URL(location.pathname, location.origin);
      invite.searchParams.set("tk", snapshot.roomCode);
      el("Invite").value = invite.href;
      try {
        await navigator.clipboard.writeText(invite.href);
        say("copied");
      } catch {
        el("Invite").hidden = false;
        el("Invite").setAttribute("aria-label", copy().link);
        el("Invite").select();
        say("showLink");
      }
      return;
    }
    if ((command === "leave" && snapshot.phase === "playing" &&
         !window.confirm(copy().leaveConfirm)) || (command === "resign" && !window.confirm(copy().resignConfirm))) return;
    await act(command, {
      confirm: true, seat: opposite(snapshot.seat), offerId: snapshot.offer?.id, swap: el("Swap").checked
    });
  });
  window.addEventListener("online", transport.sync);
  window.addEventListener("pageshow", () => { if (hasSeat()) transport.sync(); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden && hasSeat()) transport.sync(); });
  render();

  return {
    open, render, join, hasSeat, entering: () => entering, resolve: transport.resolve,
    entryOpen: () => el("EntryDialog").open,
    remembered: () => Boolean(savedSeat(localStorage)),
    dismiss() { if (!hasSeat() && !entering) { opened = false; render(); } },
    remindLeave() { if (hasSeat()) roomOpened = true; say("onlineGuard"); },
    async restore() {
      const url = new URL(location.href);
      if (!canEnter()) return;
      if (savedSeat(localStorage)) {
        open(true);
        await enter("restore");
      } else if (url.searchParams.has("room")) {
        if (!parseLocator(url.href)) { open(true); say("invalidCode"); }
        return;
      } else if (CODE.test(url.searchParams.get("tk"))) {
        open(true);
        await join(url.href);
      }
    }
  };
}
