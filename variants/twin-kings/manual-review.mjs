import { RULES_VERSION, START_FEN, TwinKings, VARIANT_ID } from "./engine.mjs";
import { checkMarker, compactNotation, labels, notationStem, resultText, sourceQualifier } from "./offline-text.mjs?v=r2-visual";

export const NOTES_PREFIX = "ichessVariants.twin-kings.notes.v1:";
export const HANDOFF_PREFIX = "ichessVariants.twin-kings.replayHandoff.v1:";
export const REVIEW_KEY = "ichessVariants.twin-kings.replay.v1";
const HEADER = '[Variant "Twin Kings"]';
const SHORT_HEADER = /^(?:TK|SV)[ \t]*(?:\r?\n|$)/i;
const LEGACY_HEADER = /^\[Variant\s+"Twin Kings"\]/i;
const GRADES = new Set(["!!", "!", "!?", "?!", "?", "??", ""]);
const SERVER_RESULTS = { timeout: "win", resign: "win", "leave-forfeit": "win", "draw-agreement": "draw" };

export function isTwinReview(text) {
  const start = text.trimStart();
  return SHORT_HEADER.test(start) || LEGACY_HEADER.test(start);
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
  const lines = ["TK"];
  if (data.rulesVersion !== 1) lines.push('[RulesVersion "' + data.rulesVersion + '"]');
  if (data.initialFen !== START_FEN) lines.push('[FEN "' + data.initialFen + '"]');
  if (data.result) {
    const { state, reason, winner } = data.result;
    lines.push('[Result "' + state + " " + reason + " " + (winner ?? "-") + '"]');
  }
  for (const move of moves) {
    const san = locale === "VI" ? move.sanVi : move.sanEn;
    const token = san + move.annotation + (comments && move.comment ? " {" + JSON.stringify(move.comment) + "}" : "");
    const fullMove = move.moveNumber + ". ";
    if (move.color === "b" && lines.at(-1).startsWith(fullMove)) lines[lines.length - 1] += " " + token;
    else lines.push((move.color === "w" ? fullMove : move.moveNumber + "... ") + token);
  }
  return lines.join("\n");
}

function importReadableText(body, short) {
  const header = body.match(/^(?:\[RulesVersion "(\d+)"\](?:\r?\n|$))?(?:\[FEN "([^"\r\n]+)"\](?:\r?\n|$))?(?:\[Result "(win|draw) ([a-z-]+) ([wb-])"\](?:\r?\n|$))?/);
  const [, version = "1", initialFen = START_FEN, state, reason, winner] = header;
  const promotionTypes = { R: "r", X: "r", B: "b", T: "b", N: "n", M: "n" };
  const moves = [];
  for (const line of body.slice(header[0].length).split(/\r?\n/)) {
    if (!line.trim()) continue;
    const row = line.trim().match(/^\d+\.(?:\.\.)?\s+(.+)$/);
    if (!row) throw new Error("Invalid Twin Kings move row");
    let remaining = row[1];
    while (remaining) {
      const token = remaining.match(/^([A-Za-z0-9=–-]+)(##?|\+{1,2})?([!?]{1,2})?(?: \{("(?:[^"\\]|\\.)*")\})?(?:\s+|$)/);
      if (!token) throw new Error("Invalid Twin Kings move");
      const [, stem, marker, grade, comment] = token;
      const move = { grade, comment: comment ? JSON.parse(comment) : "", marker };
      if (short) {
        move.stem = stem;
      } else {
        const coordinates = stem.match(/^[KRVXBTNM]?([a-h][1-8])[x–-]([a-h][1-8])(?:=([RXBTNM]))?$/);
        if (!coordinates) throw new Error("Invalid Twin Kings coordinates");
        const [, from, to, promotion] = coordinates;
        Object.assign(move, { from, to, promotion: promotionTypes[promotion] ?? null });
      }
      moves.push(move);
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
  const start = text.trim();
  const short = SHORT_HEADER.test(start);
  const body = start.replace(short ? SHORT_HEADER : LEGACY_HEADER, "").trimStart();
  const data = short ? importReadableText(body, true) : body.startsWith("{") ? JSON.parse(body) :
    body.startsWith("[RulesVersion") ? importReadableText(body, false) : importPreviousText(body);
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
    const legal = game.legalMoves();
    const candidates = short ? legal.filter(move => {
      const qualifier = sourceQualifier(move, legal);
      return ["VI", "EN"].some(locale => notationStem(move, qualifier, locale) === input.stem);
    }) : [input];
    if (candidates.length !== 1) throw new Error("Unrecognized or ambiguous Twin Kings move " + ply);
    const move = game.makeMove(candidates[0]);
    if (!move) throw new Error("Illegal Twin Kings move " + ply);
    const noteKey = ply + "|" + fen + "|" + move.from + move.to + (move.promotion ?? "");
    const note = noteFields(Object.hasOwn(notes, noteKey) ? notes[noteKey] : input);
    const status = game.status();
    if (short && input.marker && input.marker !== checkMarker(status)) {
      throw new Error("Incorrect check marker at move " + ply);
    }
    const qualifier = sourceQualifier(move, legal);
    frames.push({ board: game.board(), status });
    return { ...move, ply, moveNumber: Number(fen.split(" ")[5]), noteKey,
      sanEn: compactNotation(move, qualifier, status, "EN"), sanVi: compactNotation(move, qualifier, status, "VI"),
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
