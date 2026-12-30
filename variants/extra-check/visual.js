(function (root) {
  "use strict";

  const duration = 1150;
  const fallDuration = 1250;
  const impactDelay = 880;
  const fallenTransform = "translateY(15%) rotate(-74deg) scale(.70)";
  const rest = "translateX(0) rotate(0)";
  const motionEnabled = () => !matchMedia("(prefers-reduced-motion: reduce)").matches;
  const shake = [
    { transform: rest, offset: 0 },
    { transform: "translateX(-9%) rotate(-7deg)", offset: 0.09 },
    { transform: "translateX(9%) rotate(7deg)", offset: 0.17 },
    { transform: "translateX(-7%) rotate(-5deg)", offset: 0.27 },
    { transform: "translateX(5%) rotate(3deg)", offset: 0.37 },
    { transform: rest, offset: 0.58 },
    { transform: rest, offset: 1 }
  ];
  const fall = [
    ...shake.slice(0, 4),
    { transform: "translateX(3%) rotate(16deg) scale(.95)", offset: 0.39 },
    { transform: "translateY(6%) rotate(-29deg) scale(.88)", offset: 0.52, easing: "cubic-bezier(.55,.04,.85,.48)" },
    { transform: fallenTransform, offset: impactDelay / fallDuration },
    { transform: "translateY(11%) rotate(-68deg) scale(.71)", offset: 0.79 },
    { transform: fallenTransform, offset: 0.89 },
    { transform: fallenTransform, offset: 1 }
  ];

  function play(element, frames, event, now) {
    const length = event.final ? fallDuration : duration;
    const elapsed = now - event.started;
    if (elapsed >= length || typeof element.animate !== "function") return;
    const animation = element.animate(frames, { duration: length, easing: "linear" });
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
    if (lives === 0 && game.status().reason === "third-check") {
      square.classList.add("check-loss-square");
      artwork.classList.add("check-king-fallen");
      artwork.style.transform = fallenTransform;
    }

    const hud = document.createElement("span");
    hud.className = "check-hearts";
    hud.setAttribute("role", "img");
    hud.setAttribute("aria-label", label(lives));
    const motion = motionEnabled();
    const active = (events ?? []).filter(event => event.color === piece.color &&
      now - event.started < (event.final ? fallDuration : duration));
    const latest = active.at(-1);
    if (motion && latest) {
      artwork.dataset.checkEvent = latest.id;
      play(artwork, latest.final ? fall : shake, latest, now);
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
        { color: "#a5a5ad", transform: "scale(1)", offset: 0.84 },
        { color: "#a5a5ad", transform: "scale(1)", offset: 1 }
      ], hit, now);
    }
    square.append(hud);
  }

  root.IChessExtraVisual = { decorate, motionEnabled, fallDuration, impactDelay };
})(globalThis);
