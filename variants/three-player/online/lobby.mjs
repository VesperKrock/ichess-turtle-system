import { SEAT_LABELS, SEATS } from "../topology.mjs";
import { CLOCK_INCREMENTS, CLOCK_MINUTES, timeLeft } from "./room.mjs";
import { onlineClient } from "./client.mjs";

const WORDS = {
  host: ["Tạo phòng", "Create room"], observe: ["Mở phòng", "Open room"], code: ["Mã phòng", "Room code"],
  seat: ["Ghế của bạn", "Your seat"], minutes: ["Phút mỗi phe", "Minutes per side"],
  increment: ["Giây cộng mỗi nước", "Seconds per move"], bots: ["Ghế Bot", "Bot seats"],
  fill: ["Nhận ghế", "Take seat"], ready: ["Sẵn sàng", "Ready"], unready: ["Hủy sẵn sàng", "Unready"],
  start: ["Bắt đầu", "Start"], leave: ["Rời sảnh", "Leave lobby"], forfeit: ["Bỏ cuộc", "Resign"],
  rematch: ["Tái đấu", "Rematch"], draw: ["Đề nghị hòa", "Offer draw"],
  invite: ["Sao chép lời mời", "Copy invite"], copied: ["Đã sao chép", "Invite copied"],
  copyCode: ["Sao chép mã", "Copy code"], codeCopied: ["Đã sao chép mã", "Code copied"],
  close: ["Đóng", "Close"], info: ["Thông tin bàn", "Table information"],
  playOnline: ["Chơi Online", "Play online"],
  connecting: ["Đang kết nối…", "Connecting…"], sending: ["Đang gửi…", "Sending…"],
  playing: ["Đang chơi", "In progress"], finished: ["Đã kết thúc", "Finished"],
  missing: ["Không tìm thấy phòng. Kiểm tra lại mã.", "Room not found. Check the code."],
  seatUnavailable: ["Ghế này đã có người. Hãy chọn ghế khác.", "This seat is taken. Choose another seat."],
  closed: ["Chưa thể tạo phòng mới.", "New rooms are currently unavailable."],
  botsDisabled: ["Chưa thể tạo phòng có Bot.", "Bot rooms are currently unavailable."],
  players: ["Người chơi", "Players"], human: ["Người", "Human"],
  eliminated: ["Đã bị loại", "Eliminated"], waiting: ["Đang chờ", "Waiting"],
  firstMate: ["Hạ gục đầu tiên thắng", "First checkmate wins"],
  survivor: ["Sinh tồn đến cuối cùng", "Last survivor wins"],
  another: ["Phòng khác", "Another room"], past: ["Xem ván trước", "Review previous game"],
  mute: ["Âm thanh", "Sound"], quiet: ["Đang mất kết nối · chờ thử lại", "Disconnected · retrying"],
  invalid: ["Mã phòng gồm sáu chữ số.", "Enter a six-digit room code."],
  games: ["Chờ người chơi", "Waiting for players"], paused: ["Trận đã tạm dừng để kiểm tra", "Game paused for review"],
  you: ["Bạn", "You"], observer: ["Quan sát", "Spectating"], empty: ["Ghế trống", "Open seat"],
  err: ["Máy chủ chưa nhận thao tác", "Server action declined"]
};

const ERROR_MESSAGES = {
  "room-not-found": "missing", "seat-unavailable": "seatUnavailable", "admission-closed": "closed",
  "bots-disabled": "botsDisabled"
};

export function mountLobby(parent, {
  bi, config, code, change, busyChange, reviewPast, soundEnabled, setSound, rulesetField, controls, preferences, dialogHost
}) {
  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.id = "threePlayerRoom";
  trigger.setAttribute("aria-haspopup", "dialog");
  const dialog = document.createElement("dialog");
  dialog.className = "ichess-room-dialog three-player-online-dialog";
  dialog.setAttribute("aria-labelledby", "threePlayerRoomTitle");
  const panel = document.createElement("section");
  panel.className = "three-player-online";
  panel.innerHTML = `
    <header class="online-room-modal__header">
      <h2 id="threePlayerRoomTitle" data-text="info"></h2>
      <button class="online-room-modal__x ichess-room-close" type="button" data-command="close">×</button>
    </header>
    <div class="three-player-online-tabs">
      <button type="button" data-tab="create" data-text="host"></button>
      <button type="button" data-tab="join" data-text="observe"></button>
    </div>
    <form data-form="observe" class="online-room-info">
      <label><span data-text="code"></span><input name="code" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required></label>
      <button data-text="observe"></button>
    </form>
    <form data-form="host" class="online-room-info">
      <label><span data-text="seat"></span><select name="seat"></select></label>
      <div class="three-player-clock-settings">
        <label><span data-text="minutes"></span><select name="minutes"></select></label>
        <label><span data-text="increment"></span><select name="increment"></select></label>
      </div>
      <fieldset><legend data-text="bots"></legend><div data-bot-seats></div></fieldset>
      <button data-text="host"></button>
    </form>
    <div data-room class="online-room-info" hidden>
      <div class="online-room-code-section">
        <span class="online-room-code-label" data-text="code"></span>
        <div class="online-room-code-card">
          <strong class="online-room-code-value" data-room-code></strong>
          <button type="button" data-command="copy" class="online-room-code-copy">📋</button>
        </div>
      </div>
      <p data-you></p>
      <p data-room-state></p>
      <p data-room-rules></p>
      <ol class="three-player-room-seats"></ol>
      <form data-form="join" hidden>
        <label><span data-text="seat"></span><select name="seat"></select></label>
        <button data-text="fill"></button>
      </form>
      <div class="three-player-online-actions">
        <button type="button" data-command="invite" data-text="invite"></button>
        <button type="button" data-command="ready"></button>
        <button type="button" data-command="start" data-text="start"></button>
        <button type="button" data-command="leave" data-text="leave"></button>
        <button type="button" data-command="forfeit" data-text="forfeit"></button>
        <button type="button" data-command="draw" data-text="draw"></button>
        <button type="button" data-command="rematch" data-text="rematch"></button>
        <button type="button" data-command="past" data-text="past"></button>
        <button type="button" data-command="another" data-text="another"></button>
      </div>
    </div>
    <label class="three-player-room-sound"><input type="checkbox" data-mute><span data-text="mute"></span></label>
    <p data-online-message role="status"></p>`;
  dialog.append(panel);
  controls.querySelector("h2").after(trigger);
  dialogHost.append(dialog);
  const query = selector => panel.querySelector(selector);
  const form = name => query('[data-form="' + name + '"]');
  const command = name => query('[data-command="' + name + '"]');
  const host = form("host");
  host.prepend(rulesetField);
  const input = form("observe").elements.code;
  const join = form("join").elements.seat;
  const text = name => bi(...WORDS[name]);
  const clockNodes = new Map();
  const roomSeats = new Map();
  let current = null;
  let busy = false;
  let timeOffset = 0;
  let message = null;
  let reading = Boolean(code);
  let tab = code ? "join" : "create";
  let ruleset = "first-checkmate";
  const option = (value, label = value) => new Option(label, value);
  const botNodes = [];
  const syncBotSeat = () => {
    for (const box of botNodes) {
      box.disabled = box.value === host.elements.seat.value;
      if (box.disabled) box.checked = false;
    }
  };
  for (const seat of SEATS) {
    host.elements.seat.add(option(seat, SEAT_LABELS[seat]));
    const label = document.createElement("label");
    const box = document.createElement("input");
    box.type = "checkbox";
    box.name = "bot";
    box.value = seat;
    botNodes.push(box);
    label.append(box, SEAT_LABELS[seat]);
    query("[data-bot-seats]").append(label);
    const card = parent.querySelector('.three-player-seats [data-seat="' + seat + '"]');
    const output = document.createElement("time");
    output.hidden = true;
    card.append(output);
    clockNodes.set(seat, output);
    const item = document.createElement("li");
    const name = document.createElement("strong");
    name.textContent = SEAT_LABELS[seat];
    const detail = document.createElement("span");
    const clock = document.createElement("time");
    clock.hidden = true;
    item.append(name, detail, clock);
    query(".three-player-room-seats").append(item);
    roomSeats.set(seat, { item, detail, clock });
  }
  query("fieldset").hidden = config.bots !== true;
  for (const value of CLOCK_MINUTES) host.elements.minutes.add(option(value));
  host.elements.minutes.value = 5;
  for (const value of CLOCK_INCREMENTS) host.elements.increment.add(option(value));
  host.elements.increment.value = 2;
  host.elements.seat.addEventListener("change", syncBotSeat);
  syncBotSeat();
  const mute = query("[data-mute]");
  const soundLabel = mute.closest("label");
  preferences.querySelector(".three-player-preferences").before(soundLabel);
  const soundKey = "iChess.3pc.online.sound";
  try {
    const preference = localStorage.getItem(soundKey);
    if (preference !== null) setSound(preference === "on");
  } catch {}
  mute.checked = soundEnabled();
  mute.addEventListener("change", event => {
    setSound(event.target.checked);
    try { localStorage.setItem(soundKey, event.target.checked ? "on" : "off"); } catch {}
  });
  if (code) input.value = code;
  const open = () => { if (!dialog.open) dialog.showModal(); };
  trigger.addEventListener("click", open);
  command("close").addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => trigger.focus({ preventScroll: true }));
  for (const button of panel.querySelectorAll("[data-tab]")) button.addEventListener("click", () => {
    tab = button.dataset.tab;
    paint();
    (tab === "join" ? input : host.elements.seat).focus();
  });

  function paintClock() {
    const match = current?.match;
    const left = match ? timeLeft(match, Date.now() + timeOffset) : null;
    for (const [seat, node] of clockNodes) {
      for (const clock of [node, roomSeats.get(seat).clock]) {
        clock.hidden = !left;
        if (!left) continue;
        const secs = Math.ceil(left[seat] / 1000);
        const time = Math.floor(secs / 60) + ":" + String(secs % 60).padStart(2, "0");
        if (clock.textContent !== time) clock.textContent = time;
        clock.dataset.running = String(match.clock.since !== null && match.position.turn === seat);
      }
    }
  }

  function paint() {
    mute.checked = soundEnabled();
    soundLabel.querySelector("[data-text]").textContent = text("mute");
    for (const node of panel.querySelectorAll("[data-text]")) node.textContent = text(node.dataset.text);
    trigger.textContent = text(current ? "info" : "playOnline");
    command("close").setAttribute("aria-label", text("close"));
    command("copy").setAttribute("aria-label", text("copyCode"));
    command("copy").title = text("copyCode");
    query(".three-player-room-seats").setAttribute("aria-label", text("players"));
    const own = current?.you;
    const lobby = current?.phase === "lobby";
    const active = current?.phase === "playing" && current.match.position.activeSeats.includes(own);
    const finished = current?.phase === "finished";
    const roomData = query("[data-room]");
    roomData.hidden = !current;
    panel.dataset.phase = current?.phase ?? "entry";
    panel.dataset.you = own ?? "";
    if (current) {
      panel.dataset.revision = current.revision;
      query("[data-room-code]").textContent = current.code;
      query("[data-you]").textContent = own ? text("you") + " · " + SEAT_LABELS[own] : text("observer");
      query("[data-room-state]").textContent = text(finished ? "finished" :
        current.phase === "playing" ? "playing" : current.phase === "paused" ? "paused" : "games");
      query("[data-room-rules]").textContent = text(current.rulesetId === "last-survivor" ? "survivor" : "firstMate");
      for (const [seat, { item, detail }] of roomSeats) {
        const member = current.seats[seat];
        const eliminated = current.match && !current.match.position.activeSeats.includes(seat);
        detail.textContent = !member ? text("empty") : (member.kind === "bot" ? "Bot" : text("human")) +
          (eliminated ? " · " + text("eliminated") : lobby ? " · " + text(member.ready ? "ready" : "waiting") : "");
        item.toggleAttribute("data-running", current.phase === "playing" && current.match.position.turn === seat);
      }
      command("ready").textContent = text(current.seats[own]?.ready ? "unready" : "ready");
      const available = SEATS.filter(seat => !current.seats[seat]);
      const choice = join.value;
      if (Array.from(join.options, item => item.value).join() !== available.join()) {
        join.replaceChildren(...available.map(seat => option(seat, SEAT_LABELS[seat])));
        if (available.includes(choice)) join.value = choice;
      }
      form("join").hidden = !lobby || Boolean(own) || !available.length;
    }
    query(".three-player-online-tabs").hidden = Boolean(current);
    host.hidden = Boolean(current) || tab !== "create";
    form("observe").hidden = Boolean(current) || tab !== "join";
    for (const button of panel.querySelectorAll("[data-tab]")) {
      button.setAttribute("aria-pressed", String(button.dataset.tab === tab));
    }
    command("ready").hidden = command("leave").hidden = !lobby || !own;
    command("start").hidden = !lobby || !own || current.host !== own;
    command("forfeit").hidden = command("draw").hidden = !active;
    command("rematch").hidden = !finished || !own;
    command("past").hidden = !current?.past;
    for (const button of panel.querySelectorAll("button")) {
      button.disabled = button.dataset.command !== "close" && (busy || reading);
    }
    if (current) {
      command("start").disabled ||= !SEATS.every(seat => current.seats[seat]?.ready);
      command("rematch").disabled ||= current.match?.rematch.includes(own) ?? false;
      command("draw").disabled ||= current.match?.offers.includes(own) ?? false;
    }
    query("[data-online-message]").textContent = message?.startsWith("http") ? message :
      message ? text(Object.hasOwn(WORDS, message) ? message : ERROR_MESSAGES[message] ?? "err") :
      reading ? text("connecting") : busy ? text("sending") : "";
    paintClock();
  }

  const api = onlineClient({
    ...config, code,
    changed(next, update) {
      const enteredGame = current?.phase !== "playing" && next.phase === "playing";
      current = next;
      reading = false;
      timeOffset = next.serverNow - Date.now();
      if (update.fresh) change(next, update);
      if (enteredGame && dialog.open) dialog.close();
      paint();
    },
    connection(state) {
      const didChange = busy !== state.busy;
      busy = state.busy;
      if (state.error) {
        reading = false;
        message = state.error === "network" ? "quiet" : state.error;
      }
      else if (state.connected && message === "quiet") message = null;
      if (didChange) busyChange(busy);
      paint();
    }
  });
  function intent(type, data) {
    message = null;
    return api.mutate(type, data);
  }
  form("observe").addEventListener("submit", event => {
    event.preventDefault();
    if (!/^\d{6}$/.test(input.value)) {
      message = "invalid";
      paint();
      return;
    }
    message = null;
    reading = true;
    paint();
    api.observe(input.value);
  });
  host.addEventListener("submit", event => {
    event.preventDefault();
    intent("create", { seat: host.elements.seat.value, rulesetId: ruleset,
      minutes: +host.elements.minutes.value, increment: +host.elements.increment.value,
      bots: botNodes.filter(box => box.checked).map(box => box.value) });
  });
  form("join").addEventListener("submit", event => {
    event.preventDefault();
    intent("join", { seat: join.value });
  });
  command("start").onclick = () => intent("start");
  command("rematch").onclick = () => intent("rematch");
  command("draw").onclick = () => intent("draw-offer");
  command("ready").onclick = () => intent("ready", { ready: !current.seats[current.you].ready });
  command("forfeit").onclick = () => {
    if (window.confirm(bi("Xác nhận bỏ cuộc ván này?", "Resign this game?"))) intent("forfeit");
  };
  command("leave").onclick = async () => {
    if (await intent("leave")) command("another").click();
  };
  command("past").onclick = () => {
    reviewPast(current.past);
    dialog.close();
  };
  command("another").onclick = () => {
    if (!api.exit()) return;
    current = null;
    message = null;
    reading = false;
    tab = "join";
    change(null, { fresh: true, sound: false });
    paint();
  };
  command("invite").onclick = async () => {
    try { await navigator.clipboard.writeText(location.href); message = "copied"; }
    catch { message = location.href; }
    paint();
  };
  command("copy").onclick = async () => {
    try { await navigator.clipboard.writeText(current.code); message = "codeCopied"; }
    catch { message = "err"; }
    paint();
  };
  setInterval(paintClock, 250);
  paint();
  queueMicrotask(() => {
    open();
    api.tick();
  });
  return { paint, intent, setRuleset: value => { ruleset = value; } };
}
