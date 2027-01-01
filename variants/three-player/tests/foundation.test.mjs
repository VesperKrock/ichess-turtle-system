import test from "node:test";
import assert from "node:assert/strict";
import { CELLS, CELL_BY_ID, SEATS, opposite } from "../topology.mjs";
import { POLYGONS, OUTLINE, hitTest, rotatePoint } from "../geometry.mjs";
import { initialPosition } from "../position.mjs";
import { attacksBySeat, checkingSeats, placeForPreview, previewMoves, pseudoMoves } from "../movement.mjs";
import { GREEN_DIAGRAMS, GREEN_PAWNS } from "./source-fixtures.mjs";

const sorted = values => [...values].sort();
const makePosition = (pieces, activeSeats = ["white", "red", "black"]) => ({ pieces, activeSeats });
const white = type => ({ type, seat: "white" });
const red = type => ({ type, seat: "red" });
const black = type => ({ type, seat: "black" });
const next = id => ({ W: "R", R: "B", B: "W" })[id[0]] + id.slice(1);

test("96 unique cells and 48 unique starting pieces for both rulesets", () => {
  assert.equal(CELLS.length, 96);
  assert.equal(new Set(CELLS.map(cell => cell.id)).size, 96);
  for (const sector of ["W", "R", "B"]) {
    assert.equal(CELLS.filter(cell => cell.id[0] === sector).length, 32);
    assert.equal(CELL_BY_ID[sector + "-a1"].color, "dark");
    assert.equal(CELL_BY_ID[sector + "-d1"].color, "light");
  }
  for (const rulesetId of ["first-checkmate", "last-survivor"]) {
    const start = initialPosition(rulesetId);
    assert.deepEqual(start.activeSeats, ["white", "red", "black"]);
    assert.equal(start.turn, "white");
    assert.equal(start.rulesetId, rulesetId);
    assert.equal(Object.keys(start.pieces).length, 48);
    assert.equal(new Set(Object.values(start.pieces).map(piece => piece.id)).size, 48);
    for (const [sector, seat] of SEATS.entries()) {
      const prefix = ["W-", "R-", "B-"][sector];
      const row = rank => [..."abcdefgh"].map(file => start.pieces[prefix + file + rank]);
      assert.deepEqual(row(1).map(piece => piece.type), [..."rnbqkbnr"]);
      assert.deepEqual(row(2).map(piece => piece.type), [..."pppppppp"]);
      assert.ok([...row(1), ...row(2)].every(piece => piece.seat === seat));
      assert.deepEqual(checkingSeats(start, seat), []);
    }
  }
});

test("straight rails, reciprocal entry IDs, and all 96 cells are connected", () => {
  const seen = new Set();
  const queue = ["W-a1"];
  while (queue.length) {
    const id = queue.pop();
    if (seen.has(id)) continue;
    seen.add(id);
    const cell = CELL_BY_ID[id];
    for (const [side, link] of cell.edges.entries()) {
      if (!link) continue;
      const neighbour = CELL_BY_ID[link.id];
      assert.deepEqual(neighbour.edges[link.entry], { id, entry: side });
      assert.notEqual(neighbour.color, cell.color);
      queue.push(link.id);
    }
    for (const [corner, links] of cell.corners.entries()) {
      for (const link of links) {
        assert.ok(CELL_BY_ID[link.id].corners[link.entry].some(back =>
          back.id === id && back.entry === corner && back.sameColor === link.sameColor));
      }
    }
  }
  assert.equal(seen.size, 96);
  const central = CELLS.filter(cell => cell.vertices.includes("hub"));
  assert.equal(central.length, 6);
  assert.deepEqual(central.map(cell => cell.id), ["W-d4", "W-e4", "R-d4", "R-e4", "B-d4", "B-e4"]);
  assert.deepEqual(CELL_BY_ID["W-e4"].edges[2], { id: "R-d4", entry: 2 });
  assert.deepEqual(CELL_BY_ID["W-d4"].edges[2], { id: "B-e4", entry: 2 });
  assert.equal(CELL_BY_ID["B-e4"].edges[opposite(2)].id, "B-e3");
  assert.ok(CELL_BY_ID["W-d4"].corners.flat().some(link => link.id === "R-e4" && !link.sameColor));
});

test("all connections, colors, polygons and move destinations rotate by 120 degrees", () => {
  for (const cell of CELLS) {
    const rotated = CELL_BY_ID[next(cell.id)];
    assert.equal(rotated.color, cell.color);
    for (const [index, link] of cell.edges.entries()) {
      assert.deepEqual(rotated.edges[index], link && { ...link, id: next(link.id) });
    }
    for (const [index, links] of cell.corners.entries()) {
      assert.deepEqual(sorted(rotated.corners[index].map(link => link.id)), sorted(links.map(link => next(link.id))));
    }
    for (const [index, point] of POLYGONS[cell.id].points.entries()) {
      const actual = POLYGONS[rotated.id].points[index];
      const [x, y] = rotatePoint(...point, 1);
      assert.ok(Math.hypot(x - actual[0], y - actual[1]) < 0.000002);
    }
    for (const type of "rbqknp") {
      const position = makePosition({ [cell.id]: { type, seat: cell.seat } });
      const rotatedPosition = makePosition({ [rotated.id]: { type, seat: rotated.seat } });
      assert.deepEqual(sorted(pseudoMoves(position, cell.id).map(next)), sorted(pseudoMoves(rotatedPosition, rotated.id)));
      if (type === "n") {
        for (const to of pseudoMoves(position, cell.id)) {
          assert.notEqual(CELL_BY_ID[to].color, cell.color);
          assert.ok(pseudoMoves(makePosition({ [to]: white("n") }), to).includes(cell.id));
        }
      }
    }
  }
});

function area(points) {
  return Math.abs(points.reduce((sum, [x, y], i) => {
    const [nx, ny] = points[(i + 1) % points.length];
    return sum + x * ny - y * nx;
  }, 0)) / 2;
}

function strictlyOverlap(first, second) {
  // Separating-axis test for two convex polygons. A touching edge is allowed.
  const normals = [first, second].flatMap(points => points.map(([x, y], i) => {
    const [nx, ny] = points[(i + 1) % points.length];
    const length = Math.hypot(ny - y, nx - x);
    return [(ny - y) / length, (x - nx) / length];
  }));
  return normals.every(([x, y]) => {
    const a = first.map(([px, py]) => x * px + y * py);
    const b = second.map(([px, py]) => x * px + y * py);
    return Math.min(Math.max(...a), Math.max(...b)) - Math.max(Math.min(...a), Math.min(...b)) > 1e-7;
  });
}

test("convex quadrilaterals cover the hexagon without overlaps and hit-test their interiors", () => {
  let total = 0;
  const entries = Object.entries(POLYGONS);
  assert.equal(entries.length, 96);
  for (const [index, [id, { points, center }]] of entries.entries()) {
    assert.equal(new Set(points.map(String)).size, 4);
    assert.equal(hitTest(...center), id);
    total += area(points);
    for (const [corner, point] of points.entries()) {
      const nextPoint = points[(corner + 1) % 4];
      const after = points[(corner + 2) % 4];
      assert.ok((nextPoint[0] - point[0]) * (after[1] - nextPoint[1]) -
        (nextPoint[1] - point[1]) * (after[0] - nextPoint[0]) < 0);
      for (const [edge, [x, y]] of OUTLINE.entries()) {
        const [nx, ny] = OUTLINE[(edge + 1) % 6];
        const side = (nx - x) * (point[1] - y) - (ny - y) * (point[0] - x);
        assert.ok(side >= -0.001);
      }
      assert.equal(hitTest(...point.map((value, axis) => value * 0.97 + center[axis] * 0.03)), id);
    }
    for (const [other, polygon] of entries.slice(index + 1)) {
      assert.equal(strictlyOverlap(points, polygon.points), false, id + " overlaps " + other);
    }
  }
  assert.ok(Math.abs(total - area(OUTLINE)) < 0.001);
  assert.equal(hitTest(0, 0), "W-d4");
  assert.equal(hitTest(405, 0), null);
  assert.equal(hitTest(0, -350), null);
});

for (const [type, from, targets] of GREEN_DIAGRAMS) {
  test(`Green diagram ${type} on ${from}`, () => {
    const position = makePosition({ [from]: white(type) });
    assert.deepEqual(sorted(pseudoMoves(position, from)), sorted(targets.split(" ")));
  });
}

test("Green pawn diagrams, ordinary two-step and two center capture branches", () => {
  for (const [from, advance, attacks] of GREEN_PAWNS) {
    const position = makePosition({ [from]: white("p") });
    assert.deepEqual(sorted(pseudoMoves(position, from)), sorted(advance.split(" ")));
    assert.deepEqual(sorted(attacksBySeat(position, "white")), sorted(attacks.split(" ")));
  }
  const pawn = makePosition({ "W-e4": white("p"), "R-c4": red("p"), "R-e4": red("p"), "B-e4": black("p") });
  assert.deepEqual(sorted(pseudoMoves(pawn, "W-e4")), ["B-e4", "R-c4", "R-d4", "R-e4"]);
  const blocked = makePosition({ "W-b2": white("p"), "W-b3": black("n"), "W-a3": red("p") });
  assert.deepEqual(pseudoMoves(blocked, "W-b2"), ["W-a3"]);
  assert.deepEqual(pseudoMoves(makePosition({ "W-b2": { ...white("p"), moved: true } }), "W-b2"), ["W-b3"]);
});

test("branches respect their own blockers and eliminated units block but do not attack", () => {
  const position = makePosition({ "W-b2": white("b"), "R-d4": black("p"), "B-c3": red("r") }, ["white", "red"]);
  assert.ok(pseudoMoves(position, "W-b2").includes("R-d4"));
  assert.ok(pseudoMoves(position, "W-b2").includes("B-c3"));
  assert.ok(!pseudoMoves(position, "W-b2").includes("R-c3"));
  assert.ok(!pseudoMoves(position, "W-b2").includes("B-b2"));
  assert.deepEqual(pseudoMoves(position, "R-d4"), []);
  assert.equal(attacksBySeat(position, "black").size, 0);
});

test("kings account for both opponents, reject the opposite-color middle jump", () => {
  const king = makePosition({ "W-d4": white("k"), "W-d1": red("r"), "B-b2": black("b") });
  assert.deepEqual(checkingSeats(king, "white"), ["red", "black"]);
  assert.ok(!pseudoMoves(king, "W-d4").includes("R-e4"));
  assert.ok(!previewMoves(king, "W-d4").includes("B-e4"));
  assert.ok(previewMoves(king, "W-d4").includes("W-e4"));
  const moved = placeForPreview(king, "W-d4", "W-e4");
  assert.deepEqual(checkingSeats(moved, "white"), []);
  assert.deepEqual(moved.lastMove, { from: "W-d4", to: "W-e4" });
  assert.ok(king.pieces["W-d4"]);
});

test("R1 adjudication fixtures establish double check, interposed turn rescue, and stalemate facts", () => {
  const kings = { "W-a1": white("k"), "R-e1": red("k"), "B-e1": black("k") };
  const doubleCheck = makePosition({ ...kings, "W-a3": red("r"), "W-c1": black("r"), "W-c3": black("b") });
  assert.deepEqual(checkingSeats(doubleCheck, "white"), ["red", "black"]);
  assert.deepEqual(previewMoves(doubleCheck, "W-a1"), []);

  const rescue = makePosition({ ...kings, "W-a3": red("r"), "W-b4": black("r"), "W-c4": black("n") });
  assert.deepEqual(checkingSeats(rescue, "white"), ["red"]);
  assert.deepEqual(previewMoves(rescue, "W-a1"), []);
  assert.ok(previewMoves(rescue, "W-c4").includes("W-a3"));
  const saved = placeForPreview(rescue, "W-c4", "W-a3");
  assert.deepEqual(checkingSeats(saved, "white"), []);
  assert.deepEqual(previewMoves(saved, "W-a1"), ["W-a2"]);
  const ignored = placeForPreview(rescue, "B-e1", "B-f1");
  assert.deepEqual(checkingSeats(ignored, "white"), ["red"]);
  assert.deepEqual(previewMoves(ignored, "W-a1"), []);

  const discovered = makePosition({ ...kings, "W-a4": black("r"), "W-a2": red("n") });
  assert.deepEqual(checkingSeats(discovered, "white"), []);
  assert.ok(previewMoves(discovered, "W-a2").includes("W-c3"));
  assert.deepEqual(checkingSeats(placeForPreview(discovered, "W-a2", "W-c3"), "white"), ["black"]);

  const stalemate = makePosition({ ...kings, "W-b3": red("q") });
  assert.deepEqual(checkingSeats(stalemate, "white"), []);
  assert.deepEqual(previewMoves(stalemate, "W-a1"), []);
});

test("R1 special-move fixture maps both en passant attackers and both castling lanes", () => {
  const ep = makePosition({ "W-b2": white("p"), "W-a4": red("p"), "W-c4": black("p") });
  assert.ok(pseudoMoves(ep, "W-b2").includes("W-b4"));
  assert.ok(attacksBySeat(ep, "red").has("W-b3"));
  assert.ok(attacksBySeat(ep, "black").has("W-b3"));

  const castle = makePosition({
    "W-e1": white("k"), "W-a1": white("r"), "W-h1": white("r"), "W-f3": red("r"), "W-d3": black("r")
  });
  const redAttacks = attacksBySeat(castle, "red");
  const blackAttacks = attacksBySeat(castle, "black");
  assert.deepEqual(["W-e1", "W-f1", "W-g1"].filter(id => redAttacks.has(id)), ["W-f1"]);
  assert.deepEqual(["W-e1", "W-d1", "W-c1"].filter(id => blackAttacks.has(id)), ["W-d1"]);
});
