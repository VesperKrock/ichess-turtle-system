import { BOARD_ID, SEATS, cellId } from "./topology.mjs";

export const PROMOTIONS = Object.freeze(["q", "r", "b", "n"]);
export const RULESETS = Object.freeze({
  "first-checkmate": Object.freeze({ label: "Hạ gục đầu tiên thắng", elimination: "end-game" }),
  "last-survivor": Object.freeze({ label: "Sinh tồn đến cuối cùng", elimination: "freeze-army" })
});

export function initialPosition(rulesetId = "first-checkmate") {
  if (!Object.hasOwn(RULESETS, rulesetId)) throw new RangeError("Unknown 3PC ruleset");
  const pieces = {};
  const castling = {};
  for (const [sector, seat] of SEATS.entries()) {
    const backRank = "rnbqkbnr";
    for (let column = 0; column < 8; column++) {
      for (const [row, type] of [[1, backRank[column]], [2, "p"]]) {
        const id = cellId(sector, row, column);
        pieces[id] = { id, seat, type, moved: false };
      }
    }
    castling[seat] = { kingSide: true, queenSide: true };
  }
  return {
    boardId: BOARD_ID, schemaVersion: 1, rulesetId, turn: SEATS[0], ply: 0, quietPly: 0,
    activeSeats: [...SEATS], pieces, castling, enPassant: [],
    lastMove: null, eliminations: [], result: null
  };
}
