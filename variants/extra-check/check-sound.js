(function (root) {
  "use strict";

  let context;
  let output;
  const bursts = new Set();

  function unlock() {
    try {
      const Audio = root.AudioContext || root.webkitAudioContext;
      if (!Audio) return;
      context ??= new Audio();
      if (context.state === "suspended") context.resume().catch(() => {});
      if (!output) {
        output = context.createGain();
        output.gain.value = 0.62;
        output.connect(context.destination);
      }
    } catch {
      // Audio availability must not affect the match.
    }
  }

  function envelope(at, duration, level) {
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(level, at + 0.014);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    gain.connect(output);
    return gain;
  }

  function limit(node, filter, at, duration, level) {
    const gain = envelope(at, duration, level);
    node.connect(filter || gain);
    if (filter) filter.connect(gain);
    bursts.add(node);
    node.onended = () => {
      bursts.delete(node);
      node.disconnect();
      filter?.disconnect();
      gain.disconnect();
    };
    node.start(at);
    node.stop(at + duration + 0.01);
  }

  function tone(at, duration, from, to, level, type = "sine") {
    const oscillator = context.createOscillator();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(from, at);
    oscillator.frequency.exponentialRampToValueAtTime(to, at + duration);
    limit(oscillator, null, at, duration, level);
  }

  function impact(at, final) {
    const duration = final ? 0.19 : 0.10;
    const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * duration), context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let index = 0; index < data.length; index++) data[index] = Math.random() * 2 - 1;
    const source = context.createBufferSource();
    source.buffer = buffer;
    const lowpass = context.createBiquadFilter();
    lowpass.type = "lowpass";
    lowpass.frequency.value = final ? 620 : 1050;
    limit(source, lowpass, at, duration, final ? 0.26 : 0.14);
  }

  function play(final, impactDelay) {
    if (context?.state !== "running" || !output) return false;
    try {
      const at = context.currentTime + 0.008;
      tone(at, 0.18, 510, 200, 0.11, "triangle");
      tone(at + 0.065, 0.20, 295, 118, 0.12);
      const dropAt = at + (final ? impactDelay / 1000 : 0.56);
      impact(dropAt, final);
      tone(dropAt, final ? 0.29 : 0.15, final ? 120 : 180, final ? 46 : 82, final ? 0.23 : 0.12);
      return true;
    } catch {
      stop();
      return false;
    }
  }

  function stop() {
    for (const source of bursts) {
      try { source.stop(); } catch {}
    }
    bursts.clear();
  }

  root.IChessCheckSound = { unlock, play, stop };
})(globalThis);
