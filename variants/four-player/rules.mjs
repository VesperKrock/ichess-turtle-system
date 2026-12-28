export const RULES_VERSION = "ichess-4pc-offline/1";
export const SEATS = ["red", "blue", "yellow", "green"];
export const PIECE_POINTS = Object.freeze({ p: 1, n: 3, b: 5, r: 5, q: 9, k: 20 });
export const POLICIES = Object.freeze({
  FFA: Object.freeze({ promotionRank: 8, promotions: ["q"], team: false, royalCapture: true, score: true }),
  Teams: Object.freeze({ promotionRank: 11, promotions: ["q", "r", "b", "n"], team: true, royalCapture: false, score: false })
});
export const teamOf = seat => seat % 2;
export const enemies = (ruleset, a, b) => a !== b && (!POLICIES[ruleset].team || teamOf(a) !== teamOf(b));
