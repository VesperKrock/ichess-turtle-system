(function (root) {
  "use strict";

  function encode(move) {
    const step = move.from + move.to + (move.promotion ?? "");
    return move.duckAfter && move.captured !== "k" ? step + "," + move.to + move.duckAfter : step;
  }

  function decode(line) {
    const token = /^bestmove (\S+)/.exec(line)?.[1] ?? "";
    const match = /^([a-h][1-8])([a-h][1-8])([qrbn])?(?:,([a-h][1-8])([a-h][1-8]))?$/.exec(token);
    if (!match || (match[4] && match[4] !== match[2])) return null;
    return { from: match[1], to: match[2], promotion: match[3], duck: match[5] };
  }

  const api = { encode, decode };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.IChessDuckUci = api;
})(globalThis);
