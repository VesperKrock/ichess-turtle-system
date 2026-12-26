import { RULES_VERSION, START_FEN, TwinKings, VARIANT_ID } from "./engine.mjs";
import { compactNotation, labels, resultText } from "./offline-text.mjs?v=r2";

export const NOTES_PREFIX = "ichessVariants.twin-kings.notes.v1:";
export const HANDOFF_PREFIX = "ichessVariants.twin-kings.replayHandoff.v1:";
export const REVIEW_KEY = "ichessVariants.twin-kings.replay.v1";
const HEADER = '[Variant "Twin Kings"]';
const GRADES = new Set(["!!", "!", "!?", "?!", "?", "??", ""]);
const SERVER_RESULTS = { timeout: "win", resign: "win", "leave-forfeit": "win", "draw-agreement": "draw" };

export function isTwinReview(text) {
  return /^\s*\[Variant\s+"Twin Kings"\]/i.test(text);
}

function noteFields(item) {
  return {
    grade: GRADES.has(item?.grade) ? item.grade : "",
    comment: typeof item?.comment === "string" ? item.comment : ""
  };
}

function readNotes(storage, id) {
  const data = JSON.parse(storage.getItem(NOTES_PREFIX + id) ?? "{}");
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("Invalid notes");
  return data;
}

export function saveNote(storage, id, move, change) {
  if (!id) return;
  const latest = readNotes(storage, id);
  const note = { ...noteFields(latest[move.noteKey]), ...change };
  if (note.grade || note.comment) latest[move.noteKey] = note;
  else delete latest[move.noteKey];
  storage.setItem(NOTES_PREFIX + id, JSON.stringify(latest));
}

export function createReview(game, result) {
  const { initialFen } = game.exportState();
  return {
    variantId: VARIANT_ID, rulesVersion: RULES_VERSION, initialFen,
    moves: game.history().map(({ from, to, promotion }) => ({ from, to, promotion })),
    ...(result && { result: { state: result.state, winner: result.winner, reason: result.reason } })
  };
}

export function encodeReview(data, moves = data.moves, comments = true) {
  const { variantId, rulesVersion, initialFen, result } = data;
  return HEADER + "\n" + JSON.stringify({
    variantId, rulesVersion, initialFen, ...(result && { result }),
    moves: moves.map(({ from, to, promotion, annotation, comment }) => ({
      from, to, promotion,
      ...(GRADES.has(annotation) && annotation && { grade: annotation }),
      ...(comments && comment && { comment })
    }))
  }, null, 2);
}

export function formatReviewText(data, moves, locale, comments = true) {
  const lines = [HEADER, '[RulesVersion "' + data.rulesVersion + '"]'];
  if (data.initialFen !== START_FEN) lines.push('[FEN "' + data.initialFen + '"]');
  if (data.result) {
    const { state, reason, winner } = data.result;
    lines.push('[Result "' + state + " " + reason + " " + (winner ?? "-") + '"]');
  }
  lines.push("");
  for (const move of moves) {
    const san = locale === "VI" ? move.sanVi : move.sanEn;
    const token = san + move.annotation + (comments && move.comment ? " {" + JSON.stringify(move.comment) + "}" : "");
    const fullMove = move.moveNumber + ". ";
    if (move.color === "b" && lines.at(-1).startsWith(fullMove)) lines[lines.length - 1] += " " + token;
    else lines.push((move.color === "w" ? fullMove : move.moveNumber + "... ") + token);
  }
  return lines.join("\n");
}

function importReadableText(body) {
  const header = body.match(/^\[RulesVersion "(\d+)"\](?:\r?\n\[FEN "([^"\r\n]+)"\])?(?:\r?\n\[Result "(win|draw) ([a-z-]+) ([wb-])"\])?(?:\r?\n|$)/);
  if (!header) throw new Error("Invalid Twin Kings headers");
  const [, version, initialFen = START_FEN, state, reason, winner] = header;
  const promotionTypes = { R: "r", X: "r", B: "b", T: "b", N: "n", M: "n" };
  const moves = [];
  for (const line of body.slice(header[0].length).split(/\r?\n/)) {
    if (!line.trim()) continue;
    const row = line.trim().match(/^\d+\.(?:\.\.)?\s+(.+)$/);
    if (!row) throw new Error("Invalid Twin Kings move row");
    let remaining = row[1];
    while (remaining) {
      const token = remaining.match(/^[KRVXBTNM]?([a-h][1-8])[x–-]([a-h][1-8])(?:=([RXBTNM]))?(?:##?|\+{1,2})?([!?]{1,2})?(?: \{("(?:[^"\\]|\\.)*")\})?(?:\s+|$)/);
      if (!token) throw new Error("Invalid Twin Kings move");
      const [, from, to, promotion, grade, comment] = token;
      moves.push({ from, to, promotion: promotionTypes[promotion] ?? null, grade, comment: comment ? JSON.parse(comment) : "" });
      remaining = remaining.slice(token[0].length);
    }
  }
  return { variantId: VARIANT_ID, rulesVersion: Number(version), initialFen, moves,
    ...(state && { result: { state, reason, winner: winner === "-" ? null : winner } }) };
}

function importPreviousText(body) {
  const [header, ...lines] = body.split(/\r?\n/);
  const initialFen = header.match(/^\[FEN "([^"]+)"\]$/)?.[1];
  const names = { Xe: "r", "Tượng": "b", "Mã": "n", Rook: "r", Bishop: "b", Knight: "n" };
  const moves = lines.filter(line => line.trim()).map(line => {
    const [, from, to] = line.match(/([a-h][1-8])(?:–| × )([a-h][1-8])/) ?? [];
    const promotion = names[line.match(/\((?:phong|promotes to) ([^)]+)\)/)?.[1]] ?? null;
    const comment = line.match(/ \{("(?:[^"\\]|\\.)*")\}$/);
    const grade = line.slice(0, comment?.index ?? line.length).match(/ ([?!]{1,2})$/)?.[1];
    if (!from || !to) throw new Error("Invalid Twin Kings notation");
    return { from, to, promotion, grade, comment: comment ? JSON.parse(comment[1]) : "" };
  });
  return { variantId: VARIANT_ID, rulesVersion: RULES_VERSION, initialFen, moves };
}

export function decodeReview(text, storage, gameId) {
  if (!isTwinReview(text)) throw new Error("Missing variant header");
  const body = text.trim().replace(/^\[Variant\s+"Twin Kings"\]\s*/i, "");
  const data = body.startsWith("{") ? JSON.parse(body) :
    body.startsWith("[RulesVersion") ? importReadableText(body) : importPreviousText(body);
  if (data?.variantId !== VARIANT_ID || data.rulesVersion !== RULES_VERSION ||
      typeof data.initialFen !== "string" || !Array.isArray(data.moves)) throw new Error("Invalid Twin Kings review");

  let notes = {};
  let notesUnavailable = false;
  if (gameId) {
    try { notes = readNotes(storage, gameId); } catch { notesUnavailable = true; }
  }
  const game = new TwinKings(data.initialFen);
  const frames = [{ board: game.board(), status: game.status() }];
  const moves = data.moves.map((input, index) => {
    const ply = index + 1;
    const fen = game.fen();
    const move = game.makeMove(input);
    if (!move) throw new Error("Illegal Twin Kings move " + ply);
    const noteKey = ply + "|" + fen + "|" + move.from + move.to + (move.promotion ?? "");
    const note = noteFields(Object.hasOwn(notes, noteKey) ? notes[noteKey] : input);
    const status = game.status();
    frames.push({ board: game.board(), status });
    return { ...move, ply, moveNumber: Number(fen.split(" ")[5]), noteKey,
      sanEn: compactNotation(move, status, "EN"), sanVi: compactNotation(move, status, "VI"),
      annotation: note.grade, comment: note.comment };
  });
  const { result } = data;
  const last = frames.at(-1);
  if (result) {
    const { state, winner, reason } = result;
    if (last.status.state === "ongoing" ?
      !Object.hasOwn(SERVER_RESULTS, reason) || SERVER_RESULTS[reason] !== state ||
        (state === "win" ? !["w", "b"].includes(winner) : winner !== null) :
      state !== last.status.state || winner !== last.status.winner || reason !== last.status.reason) {
      throw new Error("Invalid Twin Kings result");
    }
    last.status = { ...last.status, state, winner, reason };
  }
  return { data: createReview(game, result), moves, frames, gameId, notesUnavailable };
}

export function replayPosition(review, ply, language) {
  const { board, status } = review.frames[ply];
  return {
    get(square) {
      const symbol = board[8 - Number(square[1])]["abcdefgh".indexOf(square[0])];
      return symbol && { type: symbol.toLowerCase(), color: symbol === symbol.toUpperCase() ? "w" : "b" };
    },
    isChecked: square => status.checkedKings.includes(square),
    result: status.state === "ongoing" ? "" : resultText(status, labels(language))
  };
}
