// Coordinates are read from Red's view. Piece strings are seat initial + kind.
export const modernRoyals = [
  ["h1", "rk"], ["g1", "rq"], ["a8", "bk"], ["a7", "bq"],
  ["g14", "yk"], ["h14", "yq"], ["n7", "gk"], ["n8", "gq"]
];

export const castle = [
  { king:"h1", rooks:["d1","k1"], land:["f1","j1"], rookLand:["g1","i1"] },
  { king:"a8", rooks:["a4","a11"], land:["a6","a10"], rookLand:["a7","a9"] },
  { king:"g14", rooks:["d14","k14"], land:["e14","i14"], rookLand:["f14","h14"] },
  { king:"n7", rooks:["n4","n11"], land:["n5","n9"], rookLand:["n6","n8"] }
];

export const promotion = [
  { ffa:["h7","h8"], teams:["h10","h11"] },
  { ffa:["g7","h7"], teams:["j7","k7"] },
  { ffa:["g8","g7"], teams:["g5","g4"] },
  { ffa:["h8","g8"], teams:["e8","d8"] }
];

export const ep = [
  { push:["d2","d4"], capture:["c4","d3"] },
  { push:["b11","d11"], capture:["d12","c11"] },
  { push:["k13","k11"], capture:["l11","k12"] },
  { push:["m4","k4"], capture:["k3","l4"] }
];

export const outside = ["a1","c3","a14","c12","n1","l3","n14","l12"];
// Published Teams game #519084, November 2018, via Wikibooks / Four-Player Chess / Notation.
// https://en.wikibooks.org/wiki/Four-Player_Chess/Notation#Example_PGN4
export const historicalTeams = [
  "d2-d4 b8-c8 k13-k11 m8-l8",
  "d4-d5 b4-d4 k11-k10 n8-m8",
  "e2-e4 a7-b8 g13-g12 n5-l6",
  "f2-f4 b8-f4 h14-f12 l6-k4",
  "i2-i4 f4-h2 f12-b8 k4-j2",
  "h1-h2 a9-b8 k14-k11 m8-i4",
  "g2-g3 b8-g3 k11-j11 i4-h3"
];
export const cases = {
  tripleKnight: { pieces:{ d1:"rk", f7:"rn", f9:"bk", i10:"yk", j7:"gk" }, move:["f7","h8"], points:20 },
  tripleQueen: { pieces:{ d1:"rk", h5:"rq", f8:"bk", j10:"yk", l8:"gk" }, move:["h5","h8"], points:5 },
  doubleKnight: { pieces:{ d1:"rk", f7:"rn", f9:"bk", i10:"yk", n7:"gk" }, move:["f7","h8"], points:5 },
  doubleQueen: { pieces:{ d1:"rk", h5:"rq", f8:"bk", j10:"yk", n7:"gk" }, move:["h5","h8"], points:1 },
  doubleOnOneKing: { pieces:{ d1:"rk", f8:"rn", a8:"rr", j8:"bk", g14:"yk", n7:"gk" }, move:["f8","h9"], points:0 },
  mate: { pieces:{ f13:"rk", e11:"rr", d14:"bk", k14:"yk", n7:"gk" }, move:["e11","d11"] },
  pat: { pieces:{ f13:"rk", h1:"rr", f11:"rb", d14:"bk", k14:"yk", n7:"gk" }, move:["h1","h2"] },
  exposedKing: { pieces:{ d1:"rk", g6:"rr", g8:"bk", g14:"yk", n7:"gk" }, move:["g6","g8"] },
  pendingThenRescue: { pieces:{ d14:"bk", f13:"rk", h1:"rr", d11:"yr", e13:"gr", n7:"gk", i14:"yk" }, turn:2, move:["d11","d12"], reply:["e13","d13"] },
  pinned: { pieces:{ g4:"rk", g5:"rr", g9:"br", a8:"bk", g14:"yk", n7:"gk" }, forbidden:["g5","h5"] },
  gray: { pieces:{ d1:"rk", g6:"rr", g8:"bb", d14:"yk", n7:"gk", h8:"yp" }, inactive:[1], move:["g6","g8"] }
};
