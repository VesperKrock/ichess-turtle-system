/*
 * Destination sets read from the Green Chess rule diagrams. Dot/cross placements were
 * matched to the cell centers on its Try page and translated to the local sector IDs.
 * These are fixed observations, with no imports from the topology or move generator.
 */
export const GREEN_DIAGRAMS = [
  ["r", "W-b3", "W-a3 W-c3 W-d3 W-e3 W-f3 W-g3 W-h3 W-b1 W-b2 W-b4 B-g1 B-g2 B-g3 B-g4"],
  ["r", "W-d3", "W-a3 W-b3 W-c3 W-e3 W-f3 W-g3 W-h3 W-d1 W-d2 W-d4 B-e1 B-e2 B-e3 B-e4"],
  ["b", "W-b4", "W-a3 W-c3 W-d2 W-e1 B-f4 B-h4 B-e3 B-d2 B-c1"],
  ["b", "W-c4", "W-b3 W-d3 W-a2 W-e2 W-f1 B-e4 B-g4 B-d3 B-h3 B-c2 B-b1"],
  ["b", "W-b2", "W-d4 W-a3 W-c3 W-a1 W-c1 R-d4 R-c3 R-b2 R-a1 B-d4 B-c3 B-b2 B-a1"],
  ["q", "W-d4", "W-a4 W-b4 W-c4 W-e4 W-f4 W-g4 W-h4 W-c3 W-d3 W-e3 W-b2 W-d2 W-f2 W-a1 W-d1 W-g1 R-d4 R-c3 R-b2 R-a1 B-d4 B-e4 B-f4 B-c3 B-e3 B-g3 B-b2 B-e2 B-h2 B-a1 B-e1"],
  ["k", "W-d4", "W-c4 W-e4 W-c3 W-d3 W-e3 R-d4 B-d4 B-e4 B-f4"],
  ["n", "W-c3", "W-a4 W-e4 W-a2 W-e2 W-b1 W-d1 B-e4 B-g4"],
  ["n", "W-c4", "W-a3 W-e3 W-b2 W-d2 R-d4 B-d4 B-h4 B-e3 B-g3"],
  ["n", "W-d4", "W-b3 W-f3 W-c2 W-e2 R-c4 R-d3 B-c4 B-g4 B-d3 B-f3"]
];
export const GREEN_PAWNS = [
  ["W-b2", "W-b3 W-b4", "W-a3 W-c3"],
  ["W-e4", "R-d4", "R-c4 R-e4 B-e4"],
  ["R-b4", "R-b3", "R-a3 R-c3"],
  ["B-e4", "B-e3", "B-d3 B-f3"]
];
