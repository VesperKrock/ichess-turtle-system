(function (root) {
  "use strict";

  const files = "abcdefgh";
  const modes = ["fixed-king", "full-960"];

  function backRank(id) {
    const rank = Array(8).fill("");
    rank[(id % 4) * 2 + 1] = "B";
    id = Math.floor(id / 4);
    rank[(id % 4) * 2] = "B";
    id = Math.floor(id / 4);
    const vacancies = () => Array.from(rank.keys()).filter(file => !rank[file]);
    rank[vacancies()[id % 6]] = "Q";
    let knights = Math.floor(id / 6);
    const slots = vacancies();
    let first = 0;
    while (knights >= 4 - first) {
      knights -= 4 - first;
      first++;
    }
    rank[slots[first]] = rank[slots[first + 1 + knights]] = "N";
    vacancies().forEach((file, index) => { rank[file] = "RKR"[index]; });
    return rank.join("");
  }

  const arrangements = Array.from({ length: 960 }, (_, id) => backRank(id));
  const full = Object.freeze(Array.from(arrangements.keys()));
  const fixed = Object.freeze(full.filter(id => arrangements[id][4] === "K"));

  function ids(mode) {
    if (!modes.includes(mode)) throw new Error("Invalid Chess960 setup mode");
    return mode === "fixed-king" ? fixed : full;
  }

  function setup(mode, id) {
    if (!Number.isInteger(id) || !ids(mode).includes(id)) throw new Error("Invalid Chess960 position ID");
    const rank = arrangements[id];
    const rooks = files[rank.lastIndexOf("R")] + files[rank.indexOf("R")];
    const fen = rank.toLowerCase() + "/pppppppp/8/8/8/8/PPPPPPPP/" + rank +
      " w " + rooks.toUpperCase() + rooks + " - 0 1";
    return { mode, id, fen };
  }

  function shuffle(mode, previousId) {
    const candidates = ids(mode);
    const previous = candidates.indexOf(previousId);
    const count = candidates.length - (previous === -1 ? 0 : 1);
    const limit = 2 ** 32 - (2 ** 32 % count);
    const words = new Uint32Array(1);
    do { root.crypto.getRandomValues(words); } while (words[0] >= limit);
    const index = words[0] % count;
    return setup(mode, candidates[index + (previous !== -1 && index >= previous ? 1 : 0)]);
  }

  function fromFen(fen, mode = "full-960") {
    const [board] = String(fen).trim().split(/\s+/);
    return setup(mode, arrangements.indexOf(board.split("/").at(-1)));
  }

  const api = { ids, setup, shuffle, fromFen };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.IChess960Setup = api;
})(globalThis);
