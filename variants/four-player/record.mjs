import { CLOCK_RULES, FourPlayerGame, RULES_VERSION, SEATS, squareName } from "./engine.mjs";
import { POLICIES } from "./rules.mjs";

export const SESSION_KEY = "ichessVariants.four-player.session.v1";
export const HISTORY_KEY = "ichessVariants.four-player.history.v1";
export const FOCUS_KEY = "ichessVariants.four-player.focus.v1";
export const REVIEW_KEY = "ichessVariants.four-player.replay.v1";
export const HANDOFF_PREFIX = "ichessVariants.four-player.replayHandoff.v1:";
export const GRADES = ["!!","!","!?","?!","?","??"];
const seatTokens = "RBYG";
const variantHeader = /^\s*\[Variant\s+"4PC"\]/i;

export const isFourPlayerRecord = text => variantHeader.test(text);
export const loopback = hostname => ["localhost", "127.0.0.1", "[::1]"].includes(hostname);

export function normalizePlayers(players) {
  if (!Array.isArray(players) || players.length !== 4) throw new Error("Four seats required");
  const clean = players.map(player => ({
    name: typeof player?.name === "string" ? player.name.trim().replace(/[\r\n]/g," ").slice(0, 32) : "",
    type: player?.type === "bot" ? "bot" : "human"
  }));
  if (!clean.some(player => player.type === "human")) throw new Error("At least one human required");
  return clean;
}

export const defaultPlayers = () => SEATS.map(() => ({ name:"", type:"human" }));

export function moveLabel(move, language = "en") {
  const label = move.from === undefined ? "" :
    squareName(move.from) + "-" + squareName(move.to) + (move.promotion ? "=" + move.promotion.toUpperCase() : "");
  if (move.timeout === undefined) return label;
  return (language === "vi" ? "Hết giờ" : "Timeout") + (label ? " · " + label : "");
}

export function moveRows(moves) {
  const rows = new Map();
  moves.forEach((move, index) => {
    if (!rows.has(move.round)) rows.set(move.round, Array(4).fill(null));
    rows.get(move.round)[move.seat] = { move, ply: index + 1 };
  });
  return rows;
}

export function encodeRecord(game, players, notes = [], comments = true) {
  const tags = [
    ["Variant", "4PC"], ["Format", "iChess-4PC/1"], ["Rules", game.state.ruleset],
    ["RulesVersion", RULES_VERSION], ["Setup", "modern"], ["Players", normalizePlayers(players)]
  ];
  if (game.clockRules) tags.push(["ClockRules",game.clockRules]);
  const clean = {};
  for (let i = 0; i < Math.min(game.ply, notes.length); i++) {
    const grade = GRADES.includes(notes[i]?.annotation) ? notes[i].annotation : "";
    const comment = comments && typeof notes[i]?.comment === "string" ? notes[i].comment.slice(0, 2000) : "";
    if (grade || comment) clean[i + 1] = { grade, comment };
  }
  if (Object.keys(clean).length) tags.push(["Notes", clean]);
  const lines = [...moveRows(game.history())].map(([round, moves]) =>
    round + ". " + moves.map((slot, seat) => {
      const move = slot?.move;
      if (!move) return seatTokens[seat] + ":--";
      const token = move.timeout === undefined ? moveLabel(move) :
        "!" + (move.from === undefined ? "" : moveLabel({ ...move, timeout:undefined }));
      return seatTokens[seat] + ":" + token;
    }).join(" "));
  return tags.map(([key,value]) => "[" + key + " " + JSON.stringify(value) + "]").join("\n") + "\n\n" + lines.join("\n");
}

export function decodeRecord(text) {
  if (typeof text !== "string" || text.length > 2_000_000 || !isFourPlayerRecord(text)) throw new Error("Invalid 4PC record");
  const [head, moves = "", extra] = text.trim().split(/\r?\n[ \t]*\r?\n/);
  if (extra !== undefined) throw new Error("Invalid 4PC record section");
  const tags = Object.create(null);
  for (const line of head.split(/\r?\n/)) {
    const tag = line.match(/^\[([A-Za-z]+) (.+)\]$/);
    if (!tag || Object.hasOwn(tags, tag[1])) throw new Error("Invalid 4PC header");
    tags[tag[1]] = JSON.parse(tag[2]);
  }
  if (tags.Variant !== "4PC" || tags.Format !== "iChess-4PC/1" || tags.RulesVersion !== RULES_VERSION ||
      tags.Setup !== "modern" || !Object.hasOwn(POLICIES, tags.Rules) || tags.Sample ||
      (tags.ClockRules !== undefined && tags.ClockRules !== CLOCK_RULES)) throw new Error("Unsupported 4PC version");
  const game = new FourPlayerGame(tags.Rules);
  if (tags.ClockRules) game.clockRules = tags.ClockRules;
  for (const line of moves ? moves.split(/\r?\n/) : []) {
    const [round, ...tokens] = line.trim().split(/\s+/);
    if (tokens.length !== 4 || round !== game.state.round + "." ||
        tokens.every((token,seat) => token === seatTokens[seat] + ":--")) throw new Error("Expected four seats in every round");
    for (const [seat, token] of tokens.entries()) {
      if (token === seatTokens[seat] + ":--") continue;
      const match = token.match(/^([RBYG]):(!)?(?:([a-n][1-9]\d?)-([a-n][1-9]\d?)(?:=([QRBN]))?)?$/);
      if (!match || match[1] !== seatTokens[seat] || game.state.turn !== seat || game.state.round + "." !== round ||
          (!match[2] && !match[3])) throw new Error("Illegal 4PC record move");
      const move = { from:match[3], to:match[4], promotion:match[5]?.toLowerCase() };
      const frame = match[2] ? tags.ClockRules === CLOCK_RULES && game.timeout({ ...move, timeout:seat }) : game.play(move);
      if (!frame) throw new Error("Illegal 4PC record move");
      if (game.ply > 10000) throw new Error("4PC record is too long");
    }
  }
  const players = normalizePlayers(tags.Players);
  const parsed = game.history().map((frame, index) => {
    const {from,to,round,seat} = frame;
    const note = tags.Notes?.[index + 1];
    return { from: squareName(from), to: squareName(to), round, moveNumber:round, seat,
      sanEn: moveLabel(frame), sanVi: moveLabel(frame,"vi"), annotation: GRADES.includes(note?.grade) ? note.grade : "",
      comment: typeof note?.comment === "string" ? note.comment.slice(0, 2000) : "" };
  });
  return { game, players, parsed };
}

export function decodeSession(raw) {
  const data = JSON.parse(raw);
  if (!data || !/^[a-f0-9-]{36}$/i.test(data.id) || !Number.isInteger(data.rotation) ||
      data.rotation < 0 || data.rotation > 3) throw new Error("Invalid 4PC session");
  return { id:data.id, rotation:data.rotation, players:normalizePlayers(data.players),
    game:FourPlayerGame.importState(data.game), updatedAt:data.updatedAt };
}

export function sessionData(session) {
  return { id:session.id, players:session.players, rotation:session.rotation,
    game:session.game.exportState(), updatedAt:Date.now() };
}
