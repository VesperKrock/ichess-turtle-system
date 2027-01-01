export const REVIEW_SCENES = Object.freeze({
  initial: { label: "Vị trí khai cuộc" },
  rook: { label: "Xe · qua đường nối", from: "W-d3", pieces: { "W-d3": "wr" } },
  bishop: { label: "Tượng · hai nhánh tại tâm", from: "W-b2", pieces: { "W-b2": "wb" } },
  knight: { label: "Mã · 10 ô đích quanh tâm", from: "W-d4", pieces: { "W-d4": "wn" } },
  pawn: { label: "Tốt · tiến và bắt qua tâm", from: "W-e4", pieces: {
    "W-e4": "wp", "R-c4": "rp", "R-e4": "rp", "B-e4": "bp"
  } },
  queen: { label: "Hậu · trực giao và đường chéo", from: "W-d4", pieces: { "W-d4": "wq" } },
  king: { label: "Vua · 9 ô kề hợp lệ ở tâm", from: "W-d4", pieces: { "W-d4": "wk" } },
  check: { label: "Vua · hai phe cùng chiếu", from: "W-d4", pieces: {
    "W-d4": "wk", "W-d1": "rr", "B-b2": "bb", "R-e1": "rk", "B-e1": "bk"
  } }
});
