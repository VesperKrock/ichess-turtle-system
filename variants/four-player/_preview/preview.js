(() => {
  const themes = {
    classic: ["Cổ điển", "#eed7ad", "#b88761", "#df6570", "#5795ee", "#f1c34d", "#58bd83"],
    ocean: ["Đại dương", "#cfe2f3", "#456fd0", "#f47680", "#5faef2", "#f0c55c", "#5bc795"],
    forest: ["Rừng", "#d8f0ab", "#527d27", "#ea6a76", "#619ef0", "#f5c057", "#4ed0a0"],
    rose: ["Hoa hồng", "#efd1dc", "#a84a65", "#f57d78", "#5698ed", "#f8c95c", "#55c28a"],
    darkWood: ["Gỗ tối", "#d5b07a", "#6b452a", "#e96a76", "#67a7ff", "#f3c155", "#5fc78a"],
    iChessRed: ["iChess Đỏ", "#F8E8D0", "#A83246", "#f57c85", "#619df6", "#f1c262", "#5bc88d"]
  };
  const seats = [
    { id: "red", label: "Đỏ", name: "Minh", team: "A", clock: "04:32" },
    { id: "blue", label: "Xanh dương", name: "An", team: "B", clock: "03:47" },
    { id: "yellow", label: "Vàng", name: "Linh", team: "A", clock: "04:16" },
    { id: "green", label: "Xanh lá", name: "Vy", team: "B", clock: "04:05" }
  ];
  const pieceNames = { king: "Vua", queen: "Hậu", rook: "Xe", bishop: "Tượng", knight: "Mã", pawn: "Tốt" };
  const files = "abcdefghijklmn";
  const steps = [
    ["h2", "h4"], ["b7", "d7"], ["h13", "h11"], ["m8", "k8"],
    ["e2", "e4"], ["b10", "d10"], ["k13", "k11"], ["m5", "k5"],
    ["e1", "f3"], ["a5", "c6"], ["j14", "i12"], ["n10", "l9"]
  ];
  const examples = [
    [18, [["blue","queen"], ["yellow","bishop"], ["green","knight"], ["blue","pawn"]]],
    [13, [["red","rook"], ["yellow","bishop"], ["green","knight"]]],
    [9, [["green","queen"]]],
    [6, [["red","rook"], ["blue","pawn"]]]
  ];
  const $ = id => document.getElementById(id);
  const themeKey = "ichessBoardTheme";
  const focusKey = "ichessVariants.four-player.focus.v1";
  const read = key => { try { return localStorage.getItem(key); } catch { return null; } };
  const save = (key, value) => { try { localStorage.setItem(key, value); } catch { /* File storage can be disabled. */ } };
  let rules = "FFA";
  let mode = "local";
  let scene = "opening";
  let rotation = 0;
  let replay = null;
  let players = seats.map(({ name }) => ({ name, type: "human" }));
  let setupDraft = [];

  function create(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function art(seat, type, dead = false) {
    const piece = create("span", "piece seat-" + seat + (dead ? " dead" : ""));
    const layer = create("span", "piece-art");
    const image = create("img");
    image.alt = "";
    image.draggable = false;
    const url = "../../../assets/pieces/ichess/png/white-" + type + ".png";
    image.src = url;
    layer.style.setProperty("--art", 'url("' + new URL(url, document.baseURI).href + '")');
    layer.append(image);
    piece.append(layer);
    return piece;
  }

  function logical(x, y) {
    return files[x] + (y + 1);
  }

  function display(x, y) {
    for (let i = 0; i < rotation; i++) [x, y] = [y, 13 - x];
    return [x, 13 - y];
  }

  function startPosition() {
    const position = new Map();
    const order = ["rook","knight","bishop","queen","king","bishop","knight","rook"];
    const home = [(i,d) => [i,d], (i,d) => [d,13-i], (i,d) => [13-i,13-d], (i,d) => [13-d,i]];
    seats.forEach(({id}, seat) => {
      order.forEach((type, i) => {
        if (seat % 2 && (i === 3 || i === 4)) type = order[7 - i];
        position.set(logical(...home[seat](i + 3, 0)), { id, type });
        position.set(logical(...home[seat](i + 3, 1)), { id, type: "pawn" });
      });
    });
    return position;
  }

  function positionForScene() {
    const position = startPosition();
    const count = replay ?? (scene === "initial" ? 0 : steps.length);
    for (const [from, to] of steps.slice(0, count)) {
      position.set(to, position.get(from));
      position.delete(from);
    }
    if (replay === null && ["middle", "status"].includes(scene)) {
      const removed = ["a10","n11","a7","b6","b8","n8","n9","d14","i14","e13","f2","g2","f1","k1","h11","d7","k8"];
      removed.forEach(square => position.delete(square));
      for (const [from, to] of [["g1","g6"],["h1","i3"],["a8","d8"],["g14","g12"],["h14","j9"],["n7","k7"],
        ["a4","d4"],["l9","j8"],["j1","j4"],["i12","h9"],["h4","h5"],["k5","j5"]]) {
        position.set(to, position.get(from));
        position.delete(from);
      }
    }
    return position;
  }

  function stage() {
    const position = positionForScene();
    const fragment = document.createDocumentFragment();
    const recent = replay === 0 || (replay === null && scene === "initial") ? [] :
      replay === null && ["middle", "status"].includes(scene) ? ["k5", "j5"] : steps[(replay ?? steps.length) - 1];
    const showStatus = replay === null && scene === "status";
    const advanced = replay === null && ["middle", "status"].includes(scene);
    const turnIndex = replay === null ? (scene === "middle" ? 1 : 0) : replay % 4;
    for (let y = 0; y < 14; y++) {
      for (let x = 0; x < 14; x++) {
        if ((x < 3 || x > 10) && (y < 3 || y > 10)) continue;
        const square = logical(x, y);
        const [col, row] = display(x, y);
        const cell = create("div", "tile" + ((x + y) % 2 ? "" : " dark-square") + (recent.includes(square) ? " recent" : ""));
        cell.dataset.square = square;
        cell.style.gridArea = (row + 1) + " / " + (col + 1);
        const piece = position.get(square);
        const dead = Boolean(showStatus && rules === "FFA" && (piece?.id === "yellow" || (mode === "online" && piece?.id === "green" && piece.type !== "king")));
        const faction = seats.find(seat => seat.id === piece?.id);
        cell.setAttribute("aria-label", piece ? square + " · " + pieceNames[piece.type] + " " + faction.label + (dead ? " (xám)" : "") : square);
        if (piece) cell.append(art(piece.id, piece.type, dead));
        if (x === (y < 3 || y > 10 ? 3 : 0)) cell.append(create("span", "coord rank", y + 1));
        if (y === (x < 3 || x > 10 ? 3 : 0)) cell.append(create("span", "coord file", files[x]));
        fragment.append(cell);
      }
    }
    $("board").replaceChildren(fragment);
    const cards = seats.map((seat, index) => {
      const card = create("article", "seat seat-" + seat.id + " corner-" + ((index + rotation) % 4) + (index === turnIndex ? " active" : ""));
      card.dataset.seat = seat.id;
      const name = create("strong", "seat-name", players[index].name);
      name.title = players[index].name;
      const who = seat.label + (rules === "Teams" ? " · Đội " + seat.team : "") +
        (players[index].type === "bot" && mode === "local" ? " · Bot" : "");
      card.append(name, create("span", "seat-color", who));
      const line = create("div", "seat-line");
      if (rules === "FFA") line.append(create("strong", "seat-points", "Điểm: " + (advanced ? examples[index][0] : 0)));
      if (advanced) {
        const captures = create("span", "captures");
        captures.setAttribute("aria-label", examples[index][1].map(([id, type]) =>
          pieceNames[type] + " " + seats.find(seat => seat.id === id).label).join(", "));
        for (const [id, type] of examples[index][1]) captures.append(art(id, type));
        line.append(captures);
      }
      if (line.childElementCount) card.append(line);
      if (showStatus && index === 2 && rules === "FFA") card.append(create("span", "seat-state", "Đã bị loại"));
      if (showStatus && index === 3 && mode === "online") card.append(create("span", "seat-state", rules === "FFA" ? "Hết giờ · Vua tự đi" : "Đang kết nối lại"));
      if (mode === "online" && replay === null) {
        const clock = create("span", "clock", showStatus && index === 3 && rules === "FFA" ? "00:00" : seat.clock);
        clock.setAttribute("aria-label", "Đồng hồ " + seat.label + " " + clock.textContent);
        card.append(clock);
      }
      return card;
    });
    $("seats").replaceChildren(...cards);
    $("turn").textContent = replay !== null ? "Xem lại · Nước " + replay + "/" + steps.length :
      "Lượt " + seats[turnIndex].label + " · " + (scene === "initial" ? "Vị trí xuất phát" : "Vòng " + (advanced ? 8 : 4));
  }

  function record() {
    const rows = [];
    for (let i = 0; i < steps.length; i += 4) {
      const row = create("div", "record-row");
      row.append(create("span", "", i / 4 + 1));
      steps.slice(i, i + 4).forEach(([from, to], j) => {
        const step = i + j + 1;
        const abbreviation = (i === 8 ? "M" : "") + to;
        const btn = create("button", "", abbreviation);
        btn.type = "button";
        btn.title = seats[j].label + " " + from + "–" + to;
        btn.setAttribute("aria-label", btn.title);
        btn.dataset.ply = step;
        if (step === replay) btn.setAttribute("aria-current", "step");
        row.append(btn);
      });
      rows.push(row);
    }
    $("moves").replaceChildren(...rows);
    $("replay-controls").hidden = replay === null;
    $("replay-counter").textContent = (replay ?? 0) + " / " + steps.length;
    $("prev").disabled = replay === 0;
    $("next").disabled = replay === steps.length;
    $("review").textContent = replay === null ? "Phân tích ván" : "Về bàn mẫu";
  }

  function render() {
    $("match-heading").textContent = "Cờ vua 4 người · " + rules;
    stage();
    record();
  }

  function applyFocus(focused) {
    document.body.classList.toggle("focus", focused);
    $("focus").textContent = focused ? "Thoát chế độ tập trung" : "Chế độ tập trung";
    $("focus").setAttribute("aria-pressed", String(focused));
    save(focusKey, focused ? "1" : "0");
  }

  function brightness(hex) {
    const rgb = hex.match(/[\da-f]{2}/gi).map(value => parseInt(value, 16) / 255);
    return rgb.map(x => x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4)
      .reduce((sum, x, i) => sum + x * [.2126, .7152, .0722][i], 0);
  }

  function edgeFor(hex) {
    const value = brightness(hex);
    const dark = "#12151b";
    const light = "#fff4e1";
    return (value + .05) / (brightness(dark) + .05) >= (brightness(light) + .05) / (value + .05) ? dark : light;
  }

  function applyTheme(key) {
    const [, light, dark, ...pieces] = themes[key];
    const root = document.documentElement.style;
    root.setProperty("--board-light", light);
    root.setProperty("--board-dark", dark);
    root.setProperty("--light-edge", edgeFor(light));
    root.setProperty("--dark-edge", edgeFor(dark));
    pieces.forEach((value, index) => root.setProperty("--piece-" + seats[index].id, value));
    save(themeKey, key);
  }

  function seatFields() {
    const online = $("setup-mode").value === "online";
    $("setup-seats").replaceChildren(...seats.map((seat, i) => {
      const line = create("div", "setup-seat seat-" + seat.id);
      const label = create("label", "", seat.label + ($("setup-rules").value === "Teams" ? " · " + seat.team : ""));
      label.htmlFor = "seat-type-" + i;
      const type = create("select");
      type.id = label.htmlFor;
      type.name = type.id;
      type.add(new Option("Người", "human"));
      type.add(new Option("Bot", "bot"));
      type.value = online ? "human" : setupDraft[i].type;
      type.disabled = online;
      const name = create("input");
      name.name = "seat-name-" + i;
      name.maxLength = 32;
      name.placeholder = "Tên (tùy chọn)";
      name.setAttribute("aria-label", "Tên ghế " + seat.label);
      name.value = setupDraft[i].name;
      line.append(label, type, name);
      return line;
    }));
    $("setup-note").textContent = online ? "Cần đủ bốn người thật. Đồng hồ hiển thị là dữ liệu mẫu." : "Cùng máy · Không đồng hồ";
  }

  function draftPlayers(keepDisabledType = false) {
    return seats.map((seat, i) => ({
      type: keepDisabledType && $("seat-type-" + i).disabled ? setupDraft[i].type : $("seat-type-" + i).value,
      name: $("setup-form").elements["seat-name-" + i].value
    }));
  }

  function beginReview(ply) {
    replay = ply;
    render();
  }

  async function copyRecord() {
    const rows = [];
    for (let i = 0; i < steps.length; i += 4) rows.push(i / 4 + 1 + ". " +
      steps.slice(i, i + 4).map(([from, to], j) => seats[j].id[0].toUpperCase() + ":" + from + "-" + to).join(" "));
    const value = '[Variant "4PC"]\n[Rules "' + rules + '"]\n[Format "iChess-4PC/1"]\n[Setup "modern"]\n[Sample "true"]\n\n' + rows.join("\n");
    try {
      await navigator.clipboard.writeText(value);
      $("copy-status").textContent = "Đã copy biên bản";
      $("copy").textContent = "Đã copy";
    } catch {
      window.prompt("Copy biên bản", value);
    }
  }

  for (const [key, [label]] of Object.entries(themes)) $("theme").add(new Option(label, key));
  const savedTheme = read(themeKey);
  $("theme").value = Object.hasOwn(themes, savedTheme) ? savedTheme : "classic";
  applyTheme($("theme").value);
  applyFocus(read(focusKey) === "1");
  $("theme").onchange = () => applyTheme($("theme").value);
  $("focus").onclick = () => applyFocus(!document.body.classList.contains("focus"));
  $("appearance").onclick = () => {
    const light = document.body.classList.toggle("light");
    $("appearance").setAttribute("aria-pressed", String(!light));
  };
  $("rotate").onclick = () => { rotation = (rotation + 1) % 4; stage(); };
  $("rules").onchange = () => { rules = $("rules").value; render(); };
  $("mode").onchange = () => { mode = $("mode").value; render(); };
  $("scene").onchange = () => { scene = $("scene").value; beginReview(null); };
  $("review").onclick = () => beginReview(replay === null ? steps.length : null);
  $("moves").onclick = event => {
    const target = event.target.closest("[data-ply]");
    if (target) {
      beginReview(Number(target.dataset.ply));
      $("moves").querySelector('[aria-current="step"]')?.focus();
    }
  };
  $("prev").onclick = () => beginReview(replay - 1);
  $("next").onclick = () => beginReview(replay + 1);
  $("copy").onclick = copyRecord;
  $("history").onclick = () => $("history-dialog").showModal();
  $("open-saved").onclick = () => { $("history-dialog").close(); beginReview(steps.length); };
  $("setup-open").onclick = () => {
    setupDraft = players;
    $("setup-rules").value = rules;
    $("setup-mode").value = mode;
    seatFields();
    $("setup-dialog").showModal();
  };
  $("setup-rules").onchange = $("setup-mode").onchange = () => {
    setupDraft = draftPlayers(true);
    seatFields();
  };
  $("setup-form").onsubmit = event => {
    event.preventDefault();
    players = draftPlayers().map(({ type, name }, i) => ({ type, name: name.trim() || seats[i].label }));
    $("rules").value = rules = $("setup-rules").value;
    $("mode").value = mode = $("setup-mode").value;
    $("scene").value = scene = "initial";
    rotation = 0;
    $("setup-dialog").close();
    beginReview(null);
  };
  $("info-open").onclick = () => {
    const rows = [
      ["Biến thể", "4PC · " + rules], ["Chế độ", mode === "online" ? "Online · Ván mẫu" : "Cùng máy"],
      ["Đồng hồ", mode === "online" ? "05:00 mỗi ghế (mẫu)" : "Không đồng hồ"],
      ...(mode === "online" ? [["Mã phòng mẫu", "482615"]] : [])
    ];
    $("table-info").replaceChildren(...rows.flatMap(([label, value]) => [create("dt", "", label), create("dd", "", value)]));
    $("info-dialog").showModal();
  };
  for (const button of document.querySelectorAll("[data-close]")) button.onclick = () => $(button.dataset.close).close();
  render();
})();
