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
  another: ["Phòng khác", "Another room"], past: ["Xem ván trước", "Review previous game"],
  mute: ["Âm thanh", "Sound"], quiet: ["Đang mất kết nối · chờ thử lại", "Disconnected · retrying"],
  invalid: ["Mã phòng gồm sáu chữ số.", "Enter a six-digit room code."],
  games: ["Chờ người chơi", "Waiting for players"], paused: ["Trận đã tạm dừng để kiểm tra", "Game paused for review"],
  you: ["Bạn", "You"], observer: ["Quan sát", "Spectating"], empty: ["Ghế trống", "Open seat"],
  err: ["Máy chủ chưa nhận thao tác", "Server action declined"]
};

export function mountLobby(parent, { bi, config, code, change, busyChange, reviewPast, soundEnabled, setSound }) {
  const panel = document.createElement("section");
  panel.className = "three-player-online";
  panel.innerHTML = `
    <form data-form="observe">
      <label><span data-text="code"></span><input name="code" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required></label>
      <button data-text="observe"></button>
    </form>
    <form data-form="host">
      <label><span data-text="seat"></span><select name="seat"></select></label>
      <div class="three-player-clock-settings">
        <label><span data-text="minutes"></span><select name="minutes"></select></label>
        <label><span data-text="increment"></span><select name="increment"></select></label>
      </div>
      <fieldset><legend data-text="bots"></legend><div data-bot-seats></div></fieldset>
      <button data-text="host"></button>
    </form>
    <div data-room hidden>
      <div class="three-player-online-room">
        <strong data-room-code></strong>
        <button type="button" data-command="invite" data-text="invite"></button>
      </div>
      <p data-you></p>
      <form data-form="join" hidden>
        <label><span data-text="seat"></span><select name="seat"></select></label>
        <button data-text="fill"></button>
      </form>
      <div class="three-player-online-actions">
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
    <label class="three-player-debug-control"><input type="checkbox" data-mute><span data-text="mute"></span></label>
    <p data-online-message role="status"></p>`;
  parent.prepend(panel);
  const query = selector => panel.querySelector(selector);
  const form = name => query('[data-form="' + name + '"]');
  const command = name => query('[data-command="' + name + '"]');
  const host = form("host");
  const input = form("observe").elements.code;
  const join = form("join").elements.seat;
  const text = name => bi(...WORDS[name]);
  const clockNodes = new Map();
  let current = null;
  let busy = false;
  let timeOffset = 0;
  let message = null;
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
  }
  query("fieldset").hidden = config.bots !== true;
  for (const value of CLOCK_MINUTES) host.elements.minutes.add(option(value));
  host.elements.minutes.value = 5;
  for (const value of CLOCK_INCREMENTS) host.elements.increment.add(option(value));
  host.elements.increment.value = 2;
  host.elements.seat.addEventListener("change", syncBotSeat);
  syncBotSeat();
  const mute = query("[data-mute]");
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

  function paintClock() {
    const match = current?.match;
    const left = match ? timeLeft(match, Date.now() + timeOffset) : null;
    for (const [seat, node] of clockNodes) {
      node.hidden = !left;
      if (!left) continue;
      const secs = Math.ceil(left[seat] / 1000);
      const time = Math.floor(secs / 60) + ":" + String(secs % 60).padStart(2, "0");
      if (node.textContent !== time) node.textContent = time;
      node.dataset.running = String(match.clock.since !== null && match.position.turn === seat);
    }
  }

  function paint() {
    mute.checked = soundEnabled();
    for (const node of panel.querySelectorAll("[data-text]")) node.textContent = text(node.dataset.text);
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
      command("ready").textContent = text(current.seats[own]?.ready ? "unready" : "ready");
      const available = SEATS.filter(seat => !current.seats[seat]);
      const choice = join.value;
      if (Array.from(join.options, item => item.value).join() !== available.join()) {
        join.replaceChildren(...available.map(seat => option(seat, SEAT_LABELS[seat])));
        if (available.includes(choice)) join.value = choice;
      }
      form("join").hidden = !lobby || Boolean(own) || !available.length;
    }
    host.hidden = form("observe").hidden = Boolean(current);
    command("ready").hidden = command("leave").hidden = !lobby || !own;
    command("start").hidden = !lobby || !own || current.host !== own;
    command("forfeit").hidden = command("draw").hidden = !active;
    command("rematch").hidden = !finished || !own;
    command("past").hidden = !current?.past;
    for (const button of panel.querySelectorAll("button")) button.disabled = busy;
    if (current) {
      command("start").disabled ||= !SEATS.every(seat => current.seats[seat]?.ready);
      command("rematch").disabled ||= current.match?.rematch.includes(own) ?? false;
      command("draw").disabled ||= current.match?.offers.includes(own) ?? false;
    }
    query("[data-online-message]").textContent = !message ? "" : Object.hasOwn(WORDS, message) ? text(message) :
      text("err") + " · " + message;
    paintClock();
  }

  const api = onlineClient({
    ...config, code,
    changed(next, update) {
      current = next;
      timeOffset = next.serverNow - Date.now();
      if (update.fresh) change(next, update);
      paint();
    },
    connection(state) {
      const didChange = busy !== state.busy;
      busy = state.busy;
      if (state.error) message = state.error === "network" ? "quiet" : state.error;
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
  command("past").onclick = () => reviewPast(current.past);
  command("another").onclick = () => {
    if (!api.exit()) return;
    current = null;
    message = null;
    change(null, { fresh: true, sound: false });
    paint();
  };
  command("invite").onclick = async () => {
    try { await navigator.clipboard.writeText(location.href); message = "copied"; }
    catch { message = location.href; }
    paint();
  };
  setInterval(paintClock, 250);
  paint();
  queueMicrotask(api.tick);
  return { paint, intent, setRuleset: value => { ruleset = value; } };
}
