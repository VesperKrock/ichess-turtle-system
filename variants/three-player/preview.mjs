import { CELLS, CELL_BY_ID, SEATS, SEAT_LABELS, FILES } from "./topology.mjs";
import { POLYGONS, OUTLINE, HALF_HEIGHT, hitTest, rotatePoint } from "./geometry.mjs";
import { initialPosition } from "./position.mjs";
import { checkingSeats, placeForPreview, previewMoves } from "./movement.mjs";
import { REVIEW_SCENES } from "./review-scenes.mjs";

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
  reset: ["Đặt lại thế cờ", "Reset position"], exit: ["Về bàn iChess", "Back to iChess"]
};
const TARGET_KEY = "ichessVariants.three-player.showLegalMoves";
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
  setLanguage, setBoardTheme, assetPath, exitUrl }) {
  const stylesheet = document.createElement("link");
  stylesheet.rel = "stylesheet";
  stylesheet.href = new URL("./preview.css", import.meta.url);
  await new Promise((resolve, reject) => {
    stylesheet.onload = resolve;
    stylesheet.onerror = reject;
    document.head.append(stylesheet);
  });

  const stage = document.createElement("section");
  stage.className = "three-player-stage";
  stage.innerHTML = `<div class="three-player-viewport" tabindex="0"></div>`;
  const panel = document.createElement("section");
  panel.className = "three-player-panel mode-panel";
  panel.innerHTML = `
    <div class="three-player-seats" aria-label="Thứ tự lượt"></div>
    <label><span data-copy="scene"></span>
      <select id="threePlayerScene"></select>
    </label>
    <label><span data-copy="theme"></span>
      <select id="threePlayerTheme"></select>
    </label>
    <label><span data-copy="zoom"></span>
      <input id="threePlayerZoom" type="range" min="100" max="200" step="25" value="100">
      <output for="threePlayerZoom">100%</output>
    </label>
    <div class="three-player-preferences">
      <label class="three-player-debug-control">
        <input id="threePlayerTargets" type="checkbox"><span data-copy="targets"></span>
      </label>
      <button id="threePlayerLanguage" type="button"></button>
    </div>
    <label class="three-player-debug-control"><input id="threePlayerDebug" type="checkbox"><span data-copy="debug"></span></label>
    <div class="three-player-inspection">
      <p role="status" aria-live="polite"></p>
      <div class="three-player-targets"></div>
    </div>
    <button type="button" id="threePlayerReset" data-copy="reset"></button>
    <a class="three-player-exit" data-copy="exit"></a>`;

  const seats = panel.querySelector(".three-player-seats");
  for (const seat of SEATS) {
    const item = document.createElement("div");
    item.dataset.seat = seat;
    const name = document.createElement("strong");
    name.textContent = SEAT_LABELS[seat];
    const original = document.createElement("small");
    item.append(name, original);
    seats.append(item);
  }
  panel.querySelector(".three-player-exit").href = exitUrl;
  const themeSelect = panel.querySelector("#threePlayerTheme");
  for (const id of Object.keys(THEMES)) themeSelect.add(new Option("", id));
  themeSelect.value = boardTheme;
  const sceneSelect = panel.querySelector("#threePlayerScene");
  for (const id of Object.keys(REVIEW_SCENES)) sceneSelect.add(new Option("", id));
  const zoom = panel.querySelector("#threePlayerZoom");
  const debug = panel.querySelector("#threePlayerDebug");
  const showTargets = panel.querySelector("#threePlayerTargets");
  const languageButton = panel.querySelector("#threePlayerLanguage");
  try { showLegalMoves = JSON.parse(localStorage.getItem(TARGET_KEY)) ?? showLegalMoves; } catch {}
  showTargets.checked = showLegalMoves;
  const info = panel.querySelector(".three-player-inspection p");
  const targetList = panel.querySelector(".three-player-targets");
  const viewport = stage.firstElementChild;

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

  function translate() {
    status.textContent = bi("Xem trước R0.1 · Bàn A", "R0.1 preview · Board A");
    svg.setAttribute("aria-label", bi("Bàn lục giác 96 ô", "96-cell hexagonal board"));
    viewport.setAttribute("aria-label", bi("Kéo để di chuyển bàn khi phóng to", "Drag to pan when zoomed in"));
    seats.setAttribute("aria-label", bi("Thứ tự lượt", "Turn order"));
    languageButton.textContent = bi("English", "Tiếng Việt");
    for (const node of panel.querySelectorAll("[data-copy]")) node.textContent = bi(...COPY[node.dataset.copy]);
    for (const option of themeSelect.options) option.textContent = bi(...THEMES[option.value]);
    for (const option of sceneSelect.options) option.textContent = bi(REVIEW_SCENES[option.value].label, SCENE_EN[option.value]);
    for (const seat of SEATS) seats.querySelector(`[data-seat="${seat}"] small`).textContent = bi(...BOARD_LABELS[seat]);
  }

  function inspect(checked) {
    const selectedPiece = position.pieces[selected];
    if (selectedPiece) {
      info.textContent = `${bi(...PIECES[selectedPiece.type])} ${SEAT_LABELS[selectedPiece.seat]} · ${selected}`;
      if (showTargets.checked) info.textContent += ` · ${targets.length} ${bi("ô đích", "destinations")}`;
    } else if (position.lastMove) {
      info.textContent = `${bi("Nước vừa thử","Last move")} ${position.lastMove.from} → ${position.lastMove.to}`;
    } else {
      info.textContent = bi("Chạm hoặc kéo quân để thử nước đi.", "Tap or drag a piece to try a move.");
    }
    if (checked.size) {
      const names = [...checked].map(seat => SEAT_LABELS[seat]).join(", ");
      info.textContent += bi(` Vua ${names} đang bị chiếu.`, ` Check on ${names}.`);
    }
    targetList.textContent = showTargets.checked ? [...targets].sort().join(" · ") : "";
  }

  function render() {
    targets = selected ? previewMoves(position, selected) : [];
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
      node.classList.toggle("is-target", target);
      node.setAttribute("tabindex", id === focusId ? "0" : "-1");
      node.setAttribute("aria-pressed", String(id === selected));
      node.setAttribute("aria-label", [id, piece && bi(...PIECES[piece.type]) + " " + SEAT_LABELS[piece.seat],
        checked && bi("đang bị chiếu", "in check"), target && bi("ô đích", "destination")].filter(Boolean).join(", "));
      if (id === selected || id === position.lastMove?.from || id === position.lastMove?.to) {
        const points = POLYGONS[id].points.map(([px, py]) => [x + (px - x) * .87, y + (py - y) * .87]);
        svgNode("polygon", { points: pointsAttribute(points), class: "three-player-outline " + (id === selected ? "is-selected" : "is-last") }, highlights);
      }
      if (checked) svgNode("circle", { cx: x, cy: y, r: 24 }, checkLayer);
      if (piece) drawPiece(artwork, piece, x, y, 44);
      if (target) svgNode("circle", { cx: x, cy: y, r: piece ? 24 : 8, class: piece ? "is-capture" : "" }, marks);
    }
    inspect(checking);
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
      position = placeForPreview(position, selected, id);
      selected = null;
    } else {
      selected = id !== selected && position.pieces[id] ? id : null;
    }
    render();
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
    if (!event.isPrimary || event.button !== 0) return;
    const from = pointerCell(event);
    gesture = { id: event.pointerId, from, x: event.clientX, y: event.clientY,
      offset, moved: false };
    svg.setPointerCapture(event.pointerId);
  });

  svg.addEventListener("pointermove", event => {
    if (gesture?.id !== event.pointerId) return;
    const dx = event.clientX - gesture.x;
    const dy = event.clientY - gesture.y;
    if (!gesture.moved && Math.hypot(dx, dy) < 6) return;
    if (!gesture.moved) {
      gesture.moved = true;
      if (position.pieces[gesture.from]) {
        selected = focusId = gesture.from;
        render();
      }
    }
    const piece = position.pieces[gesture.from];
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
    if (!gesture.moved || (position.pieces[gesture.from] && targets.includes(to))) activate(to);
    cancelPointer();
  });
  svg.addEventListener("pointercancel", cancelPointer);
  svg.addEventListener("lostpointercapture", cancelPointer);
  cellLayer.addEventListener("click", event => {
    if (event.detail === 0 && event.target.dataset.cell) activate(event.target.dataset.cell);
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
      activate(id);
    } else if (event.key === "Escape") {
      selected = null;
      render();
    } else {
      return;
    }
    event.preventDefault();
  });
  sceneSelect.addEventListener("change", loadScene);
  panel.querySelector("#threePlayerReset").addEventListener("click", loadScene);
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
  loadScene();
  boardArea.prepend(stage);
  sidePanel.prepend(panel);
  document.body.classList.add("three-player-preview");
}
