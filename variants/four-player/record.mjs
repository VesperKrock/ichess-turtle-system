import { CLOCK_RULES, FourPlayerGame, RULES_VERSION, SEATS, checkingPieces, legalMoves, squareName, timeoutMoves } from "./engine.mjs";
import { POLICIES } from "./rules.mjs";

export const SESSION_KEY = "ichessVariants.four-player.session.v1";
export const HISTORY_KEY = "ichessVariants.four-player.history.v1";
export const FOCUS_KEY = "ichessVariants.four-player.focus.v1";
export const REVIEW_KEY = "ichessVariants.four-player.replay.v1";
export const HANDOFF_PREFIX = "ichessVariants.four-player.replayHandoff.v1:";
export const GRADES = ["!!","!","!?","?!","?","??"];
export const seatNotation = language => language === "vi" ? "ĐLVX" : "RBYG";
const letters = {en:{k:"K",q:"Q",r:"R",b:"B",n:"N",p:""},vi:{k:"V",q:"H",r:"X",b:"T",n:"M",p:""}};
const shortLabels = new WeakMap();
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

function algebraic(state, move, candidates, language) {
  const from=squareName(move.from), to=squareName(move.to);
  if (move.rookFrom !== undefined) {
    const rook=squareName(move.rookFrom);
    const distance=Math.abs(rook.charCodeAt(0)-from.charCodeAt(0))+Math.abs(Number(rook.slice(1))-Number(from.slice(1)));
    return distance===3 ? "O-O" : "O-O-O";
  }
  const {kind}=state.board[move.from];
  const same=candidates.filter(other=>other.from!==move.from && other.to===move.to && state.board[other.from].kind===kind)
    .map(other=>squareName(other.from));
  const file=from[0], rank=from.slice(1), capture=move.captureAt!==undefined;
  let origin="";
  if (kind==="p" && capture) origin=same.some(square=>square[0]===file)?from:file;
  else if (same.length) {
    origin=same.every(square=>square[0]!==file)?file:same.every(square=>square.slice(1)!==rank)?rank:from;
  }
  const pieces=letters[language] ?? letters.en;
  return pieces[kind]+origin+(capture?"x":"")+to+(move.promotion?"="+pieces[move.promotion]:"");
}

function shortMove(state, frame, language) {
  if (frame.from===undefined) return "";
  const labels=shortLabels.get(frame) ?? {};
  if (labels[language]) return labels[language];
  const moves=frame.timeout===undefined ? legalMoves(state) : timeoutMoves(state);
  const move=moves.find(move=>move.from===frame.from && move.to===frame.to && move.promotion===frame.promotion);
  if (!move) throw new Error("Cannot format illegal 4PC move");
  let label=algebraic(state,move,moves,language);
  if (frame.events.some(event=>event.kind==="points" && event.reason==="mate" && event.seat===frame.seat) ||
      (frame.state.result?.reason==="checkmate" && frame.state.result.winners.includes(frame.seat))) label+="#";
  else if (frame.state.live.some((alive,seat)=>alive && checkingPieces(frame.state,seat).some(source=>source.piece.seat===frame.seat))) label+="+";
  labels[language]=label;
  shortLabels.set(frame,labels);
  return label;
}

export function moveLabel(state, move, language = "en") {
  const label = shortMove(state,move,language);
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

export function encodeRecord(game, players, notes = [], comments = true, language = "en", recordKind) {
  const notation=language==="vi" ? "vi" : "en";
  const seatTokens=seatNotation(notation);
  const tags = [
    ["Variant", "4PC"], ["Format", "iChess-4PC/2"], ["Notation",notation], ["Rules", game.state.ruleset],
    ["RulesVersion", RULES_VERSION], ["Setup", "modern"], ["Players", normalizePlayers(players)]
  ];
  if (game.clockRules) tags.push(["ClockRules",game.clockRules]);
  if (recordKind) tags.push(["Record",recordKind]);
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
      const token = (move.timeout===undefined ? "" : "!")+shortMove(game.frame(slot.ply-1).state,move,notation);
      return seatTokens[seat] + ":" + token;
    }).join(" "));
  return tags.map(([key,value]) => "[" + key + " " + JSON.stringify(value) + "]").join("\n") + "\n\n" + lines.join("\n");
}

function readMove(state, token, timeout, language) {
  if (timeout && !token) return {};
  const legacy=token.match(/^([a-n][1-9]\d?)-([a-n][1-9]\d?)(?:=([QRBNHMXT]))?$/);
  if (legacy) {
    const promotion=Object.keys(letters.en).find(kind=>letters[language]?.[kind]===legacy[3] || letters.en[kind]===legacy[3]);
    return {from:legacy[1],to:legacy[2],promotion};
  }
  const plain=token.replace(/[+#]$/,"");
  const bare=/^0-0(?:-0)?$/.test(plain) ? plain.replaceAll("0","O") : plain;
  const destination=bare.match(/([a-n](?:1[0-4]|[1-9]))(?:=[QRBNHMXT])?$/)?.[1];
  const candidates=timeout ? timeoutMoves(state) : legalMoves(state);
  const matches=candidates.filter(move=>(!destination || squareName(move.to)===destination) &&
    algebraic(state,move,candidates,language)===bare);
  if (matches.length!==1) throw new Error("Invalid or ambiguous 4PC move");
  return matches[0];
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
  if (tags.Variant !== "4PC" || !["iChess-4PC/1","iChess-4PC/2"].includes(tags.Format) || tags.RulesVersion !== RULES_VERSION ||
      tags.Setup !== "modern" || !Object.hasOwn(POLICIES, tags.Rules) || tags.Sample ||
      (tags.ClockRules !== undefined && tags.ClockRules !== CLOCK_RULES) ||
      (tags.Notation!==undefined && !Object.hasOwn(letters,tags.Notation))) throw new Error("Unsupported 4PC version");
  const game = new FourPlayerGame(tags.Rules);
  if (tags.ClockRules) game.clockRules = tags.ClockRules;
  for (const line of moves ? moves.split(/\r?\n/) : []) {
    const [round, ...tokens] = line.trim().split(/\s+/);
    if (tokens.length !== 4 || round !== game.state.round + "." ||
        tokens.every(token=>token.endsWith(":--"))) throw new Error("Expected four seats in every round");
    for (const [seat, token] of tokens.entries()) {
      const [prefix,label,extra]=token.split(":");
      const notation=tags.Notation ?? (seatNotation("vi").includes(prefix)?"vi":"en");
      if (extra!==undefined || prefix!==seatNotation(notation)[seat]) throw new Error("Invalid 4PC seat");
      if (label==="--") continue;
      if (!label || game.state.turn!==seat || game.state.round+"."!==round) throw new Error("Illegal 4PC record move");
      const timeout=label.startsWith("!");
      const move=readMove(game.state,timeout?label.slice(1):label,timeout,notation);
      const frame = timeout ? tags.ClockRules === CLOCK_RULES && game.timeout({ ...move, timeout:seat }) : game.play(move);
      if (!frame) throw new Error("Illegal 4PC record move");
      if (game.ply > 10000) throw new Error("4PC record is too long");
    }
  }
  const players = normalizePlayers(tags.Players);
  const parsed = game.history().map((frame, index) => {
    const {from,to,round,seat} = frame;
    const note = tags.Notes?.[index + 1];
    return { from: squareName(from), to: squareName(to), round, moveNumber:round, seat,
      sanEn: moveLabel(game.frame(index).state,frame), sanVi: moveLabel(game.frame(index).state,frame,"vi"), annotation: GRADES.includes(note?.grade) ? note.grade : "",
      comment: typeof note?.comment === "string" ? note.comment.slice(0, 2000) : "" };
  });
  const recordKind=["Official","Exhibition"].includes(tags.Record) ? tags.Record : undefined;
  return { game, players, parsed, recordKind };
}

export function decodeSession(raw) {
  const data = JSON.parse(raw);
  if (!data || !/^[a-f0-9-]{36}$/i.test(data.id) || !Number.isInteger(data.rotation) ||
      data.rotation < 0 || data.rotation > 3) throw new Error("Invalid 4PC session");
  return { id:data.id, rotation:data.rotation, players:normalizePlayers(data.players),
    game:FourPlayerGame.importState(data.game), updatedAt:data.updatedAt, recordKind:data.recordKind,
    official:data.official };
}

export function sessionData(session) {
  return { id:session.id, players:session.players, rotation:session.rotation,
    game:session.game.exportState(), updatedAt:session.official?.endedAt ?? Date.now(),
    concluded:Boolean(session.official || session.game.state.result), recordKind:session.recordKind, official:session.official };
}
