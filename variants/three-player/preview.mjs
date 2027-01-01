import { CELLS, CELL_BY_ID, SEATS, SEAT_LABELS, FILES } from "./topology.mjs";
import { POLYGONS, OUTLINE, HALF_HEIGHT, hitTest, rotatePoint } from "./geometry.mjs";
import { initialPosition } from "./position.mjs";
import { checkingSeats, placeForPreview, previewMoves } from "./movement.mjs";
import { REVIEW_SCENES } from "./review-scenes.mjs";

const SVG_NS = "http://www.w3.org/2000/svg";
const PIECES = { k: "Vua", q: "Hậu", r: "Xe", b: "Tượng", n: "Mã", p: "Tốt" };
const THEMES = {
  iChessRed: "Rượu vang", classic: "Cổ điển", ocean: "Đại dương",
  forest: "Rừng", rose: "Hoa hồng", darkWood: "Gỗ tối"
};
const BOARD_LABELS = { white: "Trắng", red: "Thứ ba", black: "Đen" };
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

export async function openPreview({ boardArea, sidePanel, status, title, boardTheme, setBoardTheme, assetPath, exitUrl }) {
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
  stage.innerHTML = `<div class="three-player-viewport" tabindex="0" aria-label="Bàn cờ có thể cuộn khi phóng to"></div>`;
  const panel = document.createElement("section");
  panel.className = "three-player-panel mode-panel";
  panel.innerHTML = `
    <div class="three-player-seats" aria-label="Thứ tự lượt"></div>
    <label>Thế cờ
      <select id="threePlayerScene"></select>
    </label>
    <label>Màu bàn
      <select id="threePlayerTheme"></select>
    </label>
    <label>Phóng to
      <input id="threePlayerZoom" type="range" min="100" max="200" step="25" value="100">
      <output for="threePlayerZoom">100%</output>
    </label>
    <label class="three-player-debug-control">
      <input id="threePlayerDebug" type="checkbox"> Hiện ID ô (Debug)
    </label>
    <div class="three-player-inspection">
      <p role="status" aria-live="polite"></p>
      <div class="three-player-targets"></div>
    </div>
    <button type="button" id="threePlayerReset">Đặt lại thế cờ</button>
    <a class="three-player-exit">Về bàn iChess</a>`;

  const seats = panel.querySelector(".three-player-seats");
  for (const seat of SEATS) {
    const item = document.createElement("div");
    item.dataset.seat = seat;
    const name = document.createElement("strong");
    name.textContent = SEAT_LABELS[seat];
    const original = document.createElement("small");
    original.textContent = BOARD_LABELS[seat];
    item.append(name, original);
    seats.append(item);
  }
  panel.querySelector(".three-player-exit").href = exitUrl;
  const themeSelect = panel.querySelector("#threePlayerTheme");
  for (const [id, label] of Object.entries(THEMES)) themeSelect.add(new Option(label, id));
  themeSelect.value = boardTheme;
  const sceneSelect = panel.querySelector("#threePlayerScene");
  for (const [id, { label }] of Object.entries(REVIEW_SCENES)) sceneSelect.add(new Option(label, id));
  const zoom = panel.querySelector("#threePlayerZoom");
  const debug = panel.querySelector("#threePlayerDebug");
  const info = panel.querySelector(".three-player-inspection p");
  const targetList = panel.querySelector(".three-player-targets");
  const viewport = stage.firstElementChild;

  const svg = svgNode("svg", {
    viewBox: "-445 -410 890 820", role: "group", "aria-label": "Bàn lục giác 96 ô"
  }, viewport);
  const defs = svgNode("defs", {}, svg);
  const filter = svgNode("filter", { id: "three-player-recolor", "color-interpolation-filters": "sRGB" }, defs);
  svgNode("feColorMatrix", { type: "matrix", values: [
    "0.07 .16 .02 0 .15", ".13 .44 .06 0 .28", ".11 .34 .09 0 .29", "0 0 0 1 0"
  ].join(" ") }, filter);
  svgNode("polygon", { class: "three-player-rim", points: pointsAttribute(OUTLINE) }, svg);
  const cellLayer = svgNode("g", {}, svg);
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

  function inspect() {
    const selectedPiece = position.pieces[selected];
    if (selectedPiece) {
      info.textContent = `${PIECES[selectedPiece.type]} ${SEAT_LABELS[selectedPiece.seat]} · ${selected} · ${targets.length} ô đích`;
    } else if (position.lastMove) {
      info.textContent = `Nước vừa thử ${position.lastMove.from} → ${position.lastMove.to}`;
    } else {
      info.textContent = "Chạm hoặc kéo quân để thử nước đi.";
    }
    const checked = SEATS.filter(seat => checkingSeats(position, seat).length);
    if (checked.length) info.textContent += ` Vua ${checked.map(seat => SEAT_LABELS[seat]).join(", ")} đang bị chiếu.`;
    targetList.textContent = targets.length ? [...targets].sort().join(" · ") : "";
  }

  function render() {
    targets = selected ? previewMoves(position, selected) : [];
    artwork.replaceChildren();
    checkLayer.replaceChildren();
    marks.replaceChildren();
    const checking = new Set(SEATS.filter(seat => checkingSeats(position, seat).length > 0));
    for (const { id } of CELLS) {
      const node = nodes.get(id);
      const piece = position.pieces[id];
      const target = targets.includes(id);
      const checked = piece?.type === "k" && checking.has(piece.seat);
      const [x, y] = POLYGONS[id].center;
      node.classList.toggle("is-selected", id === selected);
      node.classList.toggle("is-last", id === position.lastMove?.from || id === position.lastMove?.to);
      node.classList.toggle("has-piece", Boolean(piece));
      node.classList.toggle("is-target", target);
      node.setAttribute("tabindex", id === focusId ? "0" : "-1");
      node.setAttribute("aria-pressed", String(id === selected));
      node.setAttribute("aria-label", [id, piece && PIECES[piece.type] + " " + SEAT_LABELS[piece.seat],
        checked && "đang bị chiếu", target && "ô đích"].filter(Boolean).join(", "));
      if (checked) svgNode("circle", { cx: x, cy: y, r: 24 }, checkLayer);
      if (piece) drawPiece(artwork, piece, x, y, 44);
      if (target) svgNode("circle", { cx: x, cy: y, r: piece ? 24 : 6, class: piece ? "is-capture" : "" }, marks);
    }
    inspect();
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
      left: viewport.scrollLeft, top: viewport.scrollTop, moved: false };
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
    } else if (Number(zoom.value) > 100) {
      viewport.scrollTo(gesture.left - dx, gesture.top - dy);
    }
  });

  function cancelPointer() {
    gesture = null;
    dragLayer.replaceChildren();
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
  zoom.addEventListener("input", () => {
    const xRatio = (viewport.scrollLeft + viewport.clientWidth / 2) / svg.clientWidth;
    const yRatio = (viewport.scrollTop + viewport.clientHeight / 2) / svg.clientHeight;
    svg.style.width = zoom.value + "%";
    panel.querySelector("output").value = zoom.value + "%";
    viewport.scrollTo(svg.clientWidth * xRatio - viewport.clientWidth / 2,
      svg.clientHeight * yRatio - viewport.clientHeight / 2);
  });

  loadScene();
  boardArea.prepend(stage);
  sidePanel.prepend(panel);
  document.body.classList.add("three-player-preview");
  title.textContent = "Cờ vua 3 người";
  status.textContent = "Xem trước R0 · 96 ô · Bàn A";
}
