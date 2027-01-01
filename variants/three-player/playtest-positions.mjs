import { initialPosition } from "./position.mjs";
import { SEATS } from "./topology.mjs";

const SEAT = { W: "white", R: "red", B: "black" };
const KINGS = { "W-e1": "Wk", "R-e1": "Rk", "B-e1": "Bk" };
export function composedPosition(pieces, options = {}) {
  const { rulesetId, turn = "white", castling = {}, activeSeats = [...SEATS], eliminations = [] } = options;
  return {
    ...initialPosition(rulesetId), turn, activeSeats, eliminations,
    castling: Object.fromEntries(SEATS.map(seat => [seat, castling[seat] ?? { kingSide: false, queenSide: false }])),
    pieces: Object.fromEntries(Object.entries(pieces).map(([id, code]) => [id, {
      id, seat: SEAT[code[0]], type: code[1], moved: false
    }]))
  };
}

export const PLAYTESTS = Object.freeze({
  castling: {
    labels: ["Nhập thành hai phía", "Both castling sides"],
    hint: ["Chọn Vua Thục ở W-e1 rồi đi W-g1 hoặc W-c1.", "Move Thục's king from W-e1 to W-g1 or W-c1."],
    opening: () => composedPosition({ ...KINGS, "W-a1": "Wr", "W-h1": "Wr" },
      { castling: { white: { kingSide: true, queenSide: true } } })
  },
  promotion: {
    labels: ["Phong cấp", "Promotion"],
    hint: ["Đi Tốt Thục R-b2 → R-b1 hoặc bắt ở R-a1.", "Advance Thục's pawn R-b2 → R-b1 or capture at R-a1."],
    opening: () => composedPosition({ ...KINGS, "R-b2": "Wp", "R-a1": "Rn" })
  },
  "en-passant": {
    labels: ["En passant", "En passant"],
    hint: ["Đi Tốt Thục W-b2 → W-b4. Ngô bắt W-a4 → W-b3.", "Move W-b2 → W-b4. Ngô can capture W-a4 → W-b3."],
    opening: () => composedPosition({ ...KINGS, "W-b2": "Wp", "W-a4": "Rp", "W-c4": "Bp" })
  },
  elimination: {
    labels: ["Loại phe trước lượt", "Automatic elimination"],
    hint: ["Đi Mã Ngô W-a2 → W-c3. Thục bị loại và Ngụy vẫn được đi.", "Move Ngô's knight W-a2 → W-c3. Thục is eliminated and Ngụy keeps the turn."],
    opening: () => composedPosition({ "W-a1": "Wk", "R-e1": "Rk", "B-e1": "Bk", "W-a4": "Br", "W-a2": "Rn" },
      { rulesetId: "last-survivor", turn: "red" })
  },
  "last-two": {
    labels: ["Thắng Sinh tồn", "Last survivor finish"],
    hint: ["Đi Xe R-c2 → R-a2. Sau lượt Ngụy, đi Xe B-c2 → B-a2.", "Move R-c2 → R-a2. After Ngụy's turn, move B-c2 → B-a2."],
    opening: () => composedPosition({ "W-e1": "Wk", "R-a1": "Rk", "B-a1": "Bk",
      "R-b3": "Wq", "B-b3": "Wq", "R-c2": "Wr", "B-c2": "Wr", "R-g2": "Rp", "B-g2": "Bp" },
      { rulesetId: "last-survivor" })
  }
});
