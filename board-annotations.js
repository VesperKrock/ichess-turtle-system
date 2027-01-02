(function () {
  const svgNamespace = "http://www.w3.org/2000/svg";
  let nextLayerId = 0;

  function node(name, attributes) {
    const element = document.createElementNS(svgNamespace, name);
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, String(value));
    return element;
  }

  // positionOf maps a logical square to its current display cell, or null for a hole.
  function create({ board, columns, rows = columns, positionOf }) {
    const circles = new Set();
    const arrows = new Map();
    const markerId = "ichess-annotation-head-" + ++nextLayerId;
    let layer = null;
    let startSquare = null;

    function position(square) {
      const cell = square == null ? null : positionOf(square);
      if (!cell || !Number.isInteger(cell.row) || !Number.isInteger(cell.col) ||
        cell.row < 0 || cell.row >= rows || cell.col < 0 || cell.col >= columns) return null;
      return cell;
    }

    function draw() {
      layer?.remove();
      if (!board.clientWidth || !board.clientHeight) return;

      const width = board.clientWidth;
      const height = board.clientHeight;
      const cellWidth = width / columns;
      const cellHeight = height / rows;
      const squareSize = Math.min(cellWidth, cellHeight);
      const stroke = Math.max(4, Math.min(6, squareSize * 0.065));
      const markerSize = Math.max(16, Math.min(22, squareSize * 0.28));
      const style = getComputedStyle(board);
      const fallback = style.getPropertyValue("--annotation-color").trim() || "#57c84d";
      const arrowColor = style.getPropertyValue("--analysis-arrow").trim() || fallback;
      const circleColor = style.getPropertyValue("--analysis-circle").trim() || fallback;

      function center(square) {
        const cell = position(square);
        return cell && { x: (cell.col + 0.5) * cellWidth, y: (cell.row + 0.5) * cellHeight };
      }

      layer = node("svg", { class: "annotation-layer", viewBox: "0 0 " + width + " " + height,
        "aria-hidden": "true", focusable: "false" });
      const defs = node("defs", {});
      const marker = node("marker", { id: markerId, markerWidth: markerSize, markerHeight: markerSize,
        refX: markerSize - 2, refY: markerSize / 2, orient: "auto", markerUnits: "userSpaceOnUse" });
      marker.appendChild(node("path", { d: "M0,0 L0," + markerSize + " L" + markerSize + "," + markerSize / 2 + " z",
        fill: arrowColor, opacity: 0.84 }));
      defs.appendChild(marker);
      layer.appendChild(defs);

      for (const square of circles) {
        const at = center(square);
        if (!at) continue;
        layer.appendChild(node("circle", { cx: at.x, cy: at.y, r: squareSize * 0.36,
          fill: "none", stroke: circleColor, "stroke-width": stroke, opacity: 0.88 }));
      }

      for (const [source, target] of arrows.values()) {
        const from = center(source);
        const to = center(target);
        if (!from || !to) continue;
        const dx = to.x - from.x;
        const dy = to.y - from.y;
        const length = Math.hypot(dx, dy);
        if (!length) continue;
        const endOffset = markerSize * 0.72;
        layer.appendChild(node("line", { x1: from.x, y1: from.y,
          x2: to.x - dx / length * endOffset, y2: to.y - dy / length * endOffset,
          stroke: arrowColor, "stroke-width": stroke, "stroke-linecap": "round", opacity: 0.84,
          "marker-end": "url(#" + markerId + ")" }));
      }

      board.appendChild(layer);
    }

    return {
      cellPosition: position,
      start(square) {
        startSquare = position(square) ? square : null;
      },
      cancel() {
        startSquare = null;
      },
      finish(square) {
        const from = startSquare;
        startSquare = null;
        if (!position(from) || !position(square)) return false;
        if (from === square) {
          if (!circles.delete(square)) circles.add(square);
        } else {
          const key = JSON.stringify([from, square]);
          if (!arrows.delete(key)) arrows.set(key, [from, square]);
        }
        return true;
      },
      clear() {
        circles.clear();
        arrows.clear();
        draw();
      },
      draw
    };
  }

  function createSelection(toggle, changed = () => {}) {
    let source = null;
    function reset() {
      source = null;
      changed(null);
    }
    return {
      reset,
      choose(square, arrow) {
        if (!square) return;
        if (!arrow) {
          reset();
          toggle(square, square);
        } else if (source) {
          if (source !== square) toggle(source, square);
          reset();
        } else {
          source = square;
          changed(source);
        }
      }
    };
  }

  function mountTools({ board, host, annotations, language, kind }) {
    const tools = document.createElement("div");
    tools.className = "board-note-tools";
    tools.dataset.notesBoard = kind;
    tools.innerHTML = `<button type="button" data-note-toggle aria-pressed="false"></button>
      <div data-note-options hidden>
        <select data-note-kind><option value="circle"></option><option value="arrow"></option></select>
        <button type="button" data-note-focus></button>
        <button type="button" data-note-clear></button>
        <small data-note-status role="status"></small>
      </div>`;
    host.append(tools);
    const $ = selector => tools.querySelector(selector);
    const toggle = $("[data-note-toggle]");
    const options = $("[data-note-options]");
    const select = $("[data-note-kind]");
    const status = $("[data-note-status]");
    let enabled = false;
    let pointer = null;
    let source = null;
    const copy = (vi, en) => language() === "en" ? en : vi;
    const cells = () => [...board.querySelectorAll("[data-square]")];
    const squareFor = target => target.closest?.("[data-square]")?.dataset.square;
    const selection = createSelection((from,to) => {
      annotations.start(from);
      if (annotations.finish(to)) annotations.draw();
    }, from => {
      source = from;
      refresh();
    });

    function refresh() {
      toggle.textContent = copy("Chú thích", "Annotations");
      toggle.setAttribute("aria-pressed", String(enabled));
      select.setAttribute("aria-label", copy("Kiểu chú thích", "Annotation type"));
      select.options[0].textContent = copy("Vòng tròn", "Circle");
      select.options[1].textContent = copy("Mũi tên", "Arrow");
      $("[data-note-clear]").textContent = copy("Xóa", "Clear");
      $("[data-note-focus]").textContent = copy("Chọn ô", "Focus board");
      status.textContent = source ? copy("Chọn ô đích", "Choose a destination") :
        select.value === "arrow" ? copy("Chọn hai ô", "Choose two squares") : copy("Chọn một ô", "Choose a square");
      const reference = board.querySelector(".is-annotation-source");
      if (reference?.dataset.square !== source) {
        reference?.classList.remove("is-annotation-source");
        if (source) cells().find(node => node.dataset.square === source)?.classList.add("is-annotation-source");
      }
    }

    function setEnabled(next) {
      enabled = next;
      options.hidden = !next;
      selection.reset();
    }
    const choose = square => {
      if (annotations.cellPosition(square)) selection.choose(square, select.value === "arrow");
    };
    function focusCell(cell) {
      if (!cell) return;
      if (!cell.hasAttribute("tabindex")) cell.tabIndex = -1;
      cell.focus({ preventScroll: true });
    }
    toggle.addEventListener("click", () => setEnabled(!enabled));
    select.addEventListener("change", selection.reset);
    $("[data-note-focus]").addEventListener("click", () => focusCell(cells().find(cell => annotations.cellPosition(cell.dataset.square))));
    $("[data-note-clear]").addEventListener("click", () => {
      selection.reset();
      annotations.clear();
    });
    board.addEventListener("pointerdown", event => {
      if (!enabled || !event.isPrimary || event.button !== 0) return;
      const square = squareFor(event.target);
      if (!square) return;
      pointer = { id:event.pointerId, square, x:event.clientX, y:event.clientY };
      event.stopImmediatePropagation();
    }, true);
    board.addEventListener("pointerup", event => {
      if (pointer?.id !== event.pointerId) return;
      if (Math.hypot(event.clientX-pointer.x,event.clientY-pointer.y) < 9) choose(pointer.square);
      pointer = null;
      event.stopImmediatePropagation();
    }, true);
    board.addEventListener("pointercancel", () => { pointer = null; }, true);
    board.addEventListener("click", event => {
      if (!enabled || !squareFor(event.target)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.detail === 0) choose(squareFor(event.target));
    }, true);
    board.addEventListener("keydown", event => {
      if (!enabled) return;
      const square = squareFor(event.target);
      const at = annotations.cellPosition(square);
      if (!at) return;
      const direction = { ArrowLeft:[0,-1], ArrowRight:[0,1], ArrowUp:[-1,0], ArrowDown:[1,0] }[event.key];
      if (event.key === "Enter" || event.key === " ") choose(square);
      else if (event.key === "Escape") {
        setEnabled(false);
        toggle.focus();
      } else if (direction) {
        const [dr,dc] = direction;
        const next = cells().find(cell => {
          const point = annotations.cellPosition(cell.dataset.square);
          return point?.row === at.row + dr && point.col === at.col + dc;
        });
        focusCell(next);
      } else return;
      event.preventDefault();
      event.stopImmediatePropagation();
    }, true);
    refresh();
    return { refresh };
  }

  window.IChessBoardAnnotations = { create, createSelection, mountTools };
})();
