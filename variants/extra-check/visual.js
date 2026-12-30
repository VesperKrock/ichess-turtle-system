(function (root) {
  "use strict";

  const duration = 1150;

  function play(element, frames, event, now) {
    const elapsed = now - event.started;
    if (elapsed >= duration || typeof element.animate !== "function") return;
    const animation = element.animate(frames, { duration, easing: "linear" });
    animation.currentTime = elapsed;
  }

  function decorate(square, squareName, piece, game, events, label, now = performance.now()) {
    if (game.variantId === "king-of-the-hill" && root.IChessExtraRules.isHill(squareName)) {
      square.classList.add("hill-square");
      if (game.status().square === squareName) square.classList.add("hill-won");
    }
    if (game.variantId !== "three-check" || piece?.type !== "k") return;

    const artwork = document.createElement("span");
    artwork.className = "check-king-art";
    while (square.firstChild) artwork.append(square.firstChild);
    square.append(artwork);
    const lives = game.lives()[piece.color];
    const hud = document.createElement("span");
    hud.className = "check-hearts";
    hud.setAttribute("role", "img");
    hud.setAttribute("aria-label", label(lives));
    const motion = !matchMedia("(prefers-reduced-motion: reduce)").matches;
    const active = (events ?? []).filter(event => event.color === piece.color && now - event.started < duration);
    const latest = active.at(-1);
    if (motion && latest) {
      artwork.dataset.checkEvent = latest.id;
      play(artwork, [
        { transform: "translateX(0) rotate(0)", offset: 0 },
        { transform: "translateX(-9%) rotate(-7deg)", offset: 0.09 },
        { transform: "translateX(9%) rotate(7deg)", offset: 0.17 },
        { transform: "translateX(-7%) rotate(-5deg)", offset: 0.27 },
        { transform: "translateX(5%) rotate(3deg)", offset: 0.37 },
        { transform: "translateX(0) rotate(0)", offset: 0.58 },
        { transform: "translateX(0) rotate(0)", offset: 1 }
      ], latest, now);
    }
    for (let index = 0; index < 3; index++) {
      const heart = document.createElement("span");
      heart.className = index < lives ? "check-heart" : "check-heart spent";
      heart.textContent = "♥";
      heart.setAttribute("aria-hidden", "true");
      hud.append(heart);
      const hit = active.find(event => event.heart === index);
      if (!motion || !hit || index < lives) continue;
      play(heart, [
        { color: "#ff3c50", transform: "scale(1)", offset: 0 },
        { color: "#fff1da", transform: "translateX(-22%) scale(1.8)", textShadow: "0 0 7px #ff203f", offset: 0.14 },
        { color: "#f51a39", transform: "translateX(20%) scale(1.35)", offset: 0.24 },
        { color: "#fff1da", transform: "translateX(-15%) scale(1.6)", textShadow: "0 0 7px #ff203f", offset: 0.33 },
        { color: "#fb485b", transform: "scale(1.16)", offset: 0.50 },
        { transform: "scale(1)", offset: 0.84 },
        { transform: "scale(1)", offset: 1 }
      ], hit, now);
    }
    square.append(hud);
  }

  root.IChessExtraVisual = { decorate, duration };
})(globalThis);
