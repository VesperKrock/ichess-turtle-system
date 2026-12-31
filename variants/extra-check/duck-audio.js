(function (root) {
  "use strict";

  const volumes = {
    "discord-quack-sound-effect.mp3": 1,
    "quack-reverb.mp3": 0.64,
    "censor-beep-duck-bird_V2wv2eV.mp3": 1,
    "sms-squeez.mp3": 0.19,
    "duck-toy-sound.mp3": 0.49,
    "duck-sound-meme.mp3": 0.17
  };
  const normal = Object.keys(volumes);
  const revised = new Set(["discord-quack-sound-effect.mp3", "quack-reverb.mp3", "censor-beep-duck-bird_V2wv2eV.mp3"]);
  const angry = "donald-duck-angry.mp3";

  function installPressFeedback(board, isAngry) {
    const view = board.ownerDocument.defaultView;
    const reducedMotion = view.matchMedia("(prefers-reduced-motion: reduce)");
    let press = null;

    function clearPress() {
      press?.piece.classList.remove("duck-pressed");
      press = null;
    }

    function reset() {
      clearPress();
      board.querySelector(".duck-releasing")?.classList.remove("duck-releasing");
    }

    function moved(event) {
      return Math.hypot(event.clientX - press.x, event.clientY - press.y) > 6;
    }

    board.addEventListener("pointerdown", event => {
      if (event.button !== 0 || !event.isPrimary || reducedMotion.matches || isAngry()) return;
      const piece = event.target.closest?.(".square")?.querySelector(".duck-piece");
      if (!piece) return;
      reset();
      press = { piece, id: event.pointerId, x: event.clientX, y: event.clientY };
      piece.classList.add("duck-pressed");
    }, true);
    view.addEventListener("pointermove", event => {
      if (press?.id === event.pointerId && moved(event)) clearPress();
    }, { capture: true, passive: true });
    view.addEventListener("pointerup", event => {
      if (press?.id !== event.pointerId) return;
      const bounce = !moved(event) && !reducedMotion.matches && !isAngry();
      const { piece } = press;
      clearPress();
      if (bounce && piece.isConnected) piece.classList.add("duck-releasing");
    }, true);
    view.addEventListener("pointercancel", event => {
      if (press?.id === event.pointerId) clearPress();
    }, true);
    view.addEventListener("blur", reset);
    view.addEventListener("pagehide", reset);
    board.addEventListener("animationend", event => {
      if (event.animationName === "duck-release") event.target.classList.remove("duck-releasing");
    });
    return reset;
  }

  function create({ base, board, setAngry = () => {}, onAngryEnd = () => {},
      random = Math.random, createAudio = url => new Audio(url) } = {}) {
    let active = null;
    const resetFeedback = board && installPressFeedback(board, () => active?.angryStarted);
    let last = null;
    let count = 0;
    let misses = 0;
    let hasBeenAngry = false;

    function release(clip, abort = false) {
      if (active !== clip) return;
      active = null;
      clip.audio.removeEventListener("ended", clip.ended);
      clip.audio.removeEventListener("error", clip.failed);
      clip.audio.removeEventListener("abort", clip.failed);
      if (clip.angryStarted) setAngry(false);
      if (abort) {
        clip.audio.pause();
        clip.audio.removeAttribute("src");
        clip.audio.load();
      }
    }

    function play() {
      if (active) return;
      const choices = normal.filter(file => file !== last);
      const eligible = last !== angry && (hasBeenAngry || count >= 9);
      const chance = Math.min(100, 5 * (misses + 1)) / 100;
      const file = eligible && random() < chance ? angry :
        choices[Math.floor(random() * choices.length)];
      let audio;
      try {
        const url = new URL(file, base);
        if (revised.has(file)) url.searchParams.set("v", "r2");
        audio = createAudio(url.href);
      } catch {
        return;
      }
      audio.volume = file === angry ? 0.18 : volumes[file];
      const clip = {
        audio,
        angryStarted: false,
        ended() {
          if (active !== clip) return;
          release(clip);
          if (clip.angryStarted) onAngryEnd();
        },
        failed: () => release(clip, true)
      };
      active = clip;
      audio.addEventListener("ended", clip.ended);
      audio.addEventListener("error", clip.failed);
      audio.addEventListener("abort", clip.failed);
      try {
        Promise.resolve(audio.play()).then(() => {
          if (active !== clip) return;
          count++;
          last = file;
          if (file === angry) {
            hasBeenAngry = true;
            misses = 0;
            clip.angryStarted = true;
            resetFeedback?.();
            setAngry(true);
          } else if (eligible) {
            misses++;
          }
        }, clip.failed);
      } catch {
        clip.failed();
      }
    }

    function stop() {
      if (active) release(active, true);
    }

    function reset() {
      stop();
      resetFeedback?.();
      count = 0;
      misses = 0;
      hasBeenAngry = false;
    }

    return { play, stop, count: () => count, reset };
  }

  const api = { create };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.IChessDuckAudio = api;
})(globalThis);
