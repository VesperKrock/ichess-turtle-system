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

  window.IChessBoardAnnotations = { create };
})();
