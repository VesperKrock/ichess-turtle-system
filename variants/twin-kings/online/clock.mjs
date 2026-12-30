export const CLOCKS = Object.freeze({
  "10+0": { baseMs: 600000, incrementMs: 0, delayMs: 0 },
  "10+5": { baseMs: 600000, incrementMs: 5000, delayMs: 0 },
  "15+10": { baseMs: 900000, incrementMs: 10000, delayMs: 0 },
  "30+0": { baseMs: 1800000, incrementMs: 0, delayMs: 0 },
  "30+20": { baseMs: 1800000, incrementMs: 20000, delayMs: 0 },
  "60": { baseMs: 0, incrementMs: 0, delayMs: 60000 }
});

export function parseClock(preset, custom) {
  if (Object.hasOwn(CLOCKS, preset)) return { ...CLOCKS[preset] };
  if (preset !== "custom" || !custom) return null;
  const { base, mode, extra } = custom;
  if (!Number.isInteger(base) || base < 1 || base > 180 || !Number.isInteger(extra) ||
      extra < 0 || extra > 60 || !["increment", "delay"].includes(mode)) return null;
  return { baseMs: base * 60000, incrementMs: mode === "increment" ? extra * 1000 : 0,
    delayMs: mode === "delay" ? extra * 1000 : 0 };
}

export function clockAt(control, clock, now) {
  const balance = { ...clock.balance };
  const { side, anchor } = clock;
  if (!side || control.untimed) return { balance, side, used: clock.used, flagged: false };
  const elapsed = Math.max(0, now - anchor);
  const free = Math.max(0, control.delayMs - clock.used);
  const charged = Math.max(0, elapsed - free);
  const used = Math.min(control.delayMs, clock.used + elapsed);
  const flagged = control.baseMs ? charged >= balance[side] : elapsed >= free;
  balance[side] = Math.max(0, balance[side] - charged);
  return { balance, side, used, flagged };
}

export function resetClock(control, side = null, anchor = null, balance, used = 0) {
  return { side, anchor, balance: balance ?? { w: control.baseMs, b: control.baseMs }, used };
}

export function rollbackClock(state, estimate, recipient, now) {
  const { offer, control } = state;
  const start = state.engine.moves.length - offer.plies;
  const balance = { ...estimate.balance, [recipient]: offer.clock.balance[recipient] };
  const carry = { ...state.carry };
  for (let index = start; index < state.engine.moves.length; index++) {
    const { color } = state.engine.moves[index];
    balance[color] -= control.incrementMs;
    if (control.delayMs) {
      const extra = offer.plies === 2 && color === offer.by ? estimate.used : 0;
      carry[index + 1] = Math.min(control.delayMs, state.delayHistory[index] + extra);
    }
  }
  if (balance.w < 0 || balance.b < 0) return null;
  if (control.delayMs) {
    const currentPly = state.engine.moves.length + 1;
    if (offer.plies === 2) delete carry[currentPly];
    else carry[currentPly] = control.baseMs ? estimate.used : offer.clock.used;
    if (!control.baseMs && carry[start + 1] >= control.delayMs) return null;
  }
  return { carry, clockState: resetClock(control, offer.by, now, balance, carry[start + 1] ?? 0) };
}
