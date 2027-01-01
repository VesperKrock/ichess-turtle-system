(function (root) {
  "use strict";

  function create(board, renderPiece) {
    const active = new Map();
    const motion = () => !matchMedia("(prefers-reduced-motion: reduce)").matches;

    function add(parent, className, x, y) {
      const item = document.createElement("div");
      item.className = className;
      item.style.left = x + "px";
      item.style.top = y + "px";
      parent.append(item);
      return item;
    }

    function clear() {
      for (const [layer, timer] of active) {
        clearTimeout(timer);
        layer.remove();
      }
      active.clear();
    }

    function burst(move) {
      if (!motion()) return 0;
      const { center, removed, kingExploded } = move.explosion;
      const area = board.getBoundingClientRect();
      const frame = board.parentElement.getBoundingClientRect();
      if (!area.width) return 0;
      const coords = square => {
        const tile = board.querySelector('[data-square="' + square + '"]').getBoundingClientRect();
        return { x: tile.left - area.left + tile.width / 2, y: tile.top - area.top + tile.height / 2 };
      };
      const origin = coords(center);
      const size = area.width / 8;
      const layer = add(board.parentElement, "atomic-effects", area.left - frame.left, area.top - frame.top);
      layer.setAttribute("aria-hidden", "true");
      layer.style.width = area.width + "px";
      layer.style.height = area.height + "px";
      layer.style.setProperty("--atomic-square", size + "px");
      if (kingExploded) layer.classList.add("atomic-finisher");

      for (const man of removed) {
        const { x, y } = coords(man.square);
        const ghost = add(layer, "atomic-ghost atomic-" + man.role, x, y);
        if (man.role === "mover") {
          const from = coords(move.from);
          ghost.style.setProperty("--origin-x", from.x - x + "px");
          ghost.style.setProperty("--origin-y", from.y - y + "px");
        }
        renderPiece(ghost, man);
      }

      add(layer, "atomic-flash", origin.x, origin.y);
      const plumeX = Math.min(area.width - 0.68 * size, Math.max(0.68 * size, origin.x));
      add(layer, "atomic-plume", plumeX, origin.y);
      for (let direction = 0; direction < 8; direction++) {
        const angle = direction * Math.PI / 4;
        const radius = size / Math.max(Math.abs(Math.cos(angle)), Math.abs(Math.sin(angle)));
        const endX = Math.cos(angle) * radius;
        const endY = Math.sin(angle) * radius;
        if (origin.x + endX < 0 || origin.x + endX > area.width || origin.y + endY < 0 || origin.y + endY > area.height) continue;
        const flame = add(layer, "atomic-ray", origin.x, origin.y);
        flame.style.setProperty("--ray-angle", direction * 45 + "deg");
        flame.style.setProperty("--ray-distance", radius + "px");
      }
      for (const shift of [-0.3, 0.04, 0.28]) {
        const smoke = add(layer, "atomic-smoke", origin.x + shift * size, origin.y);
        smoke.style.setProperty("--smoke-x", shift * size + "px");
      }
      active.set(layer, setTimeout(() => {
        active.delete(layer);
        layer.remove();
      }, 570));
      return kingExploded ? 410 : 0;
    }

    return { burst, clear, motion };
  }

  root.IChessAtomicEffects = { create };
})(globalThis);
