import { CELLS } from "./topology.mjs";

export const RADIUS = 400;
export const HALF_HEIGHT = RADIUS * Math.sqrt(3) / 2;

export function rotatePoint(x, y, sector) {
  const angle = -sector * 2 * Math.PI / 3;
  return [x * Math.cos(angle) - y * Math.sin(angle), x * Math.sin(angle) + y * Math.cos(angle)];
}

function chartPoint(row, column, sector) {
  const file = (column - 4) / 4;
  const t = row / 4;
  const x = file * RADIUS * (0.5 + t * 0.25);
  const y = HALF_HEIGHT * (1 - t + t * Math.abs(file) / 2);
  return rotatePoint(x, y, sector).map(value => Number(value.toFixed(6)));
}

const vertices = new Map();
const polygons = Object.fromEntries(CELLS.map(cell => {
  const { row, column, sector } = cell;
  const chartVertices = [[row - 1, column], [row - 1, column + 1], [row, column + 1], [row, column]];
  const points = Object.freeze(cell.vertices.map((id, index) => {
    if (!vertices.has(id)) vertices.set(id, Object.freeze(chartPoint(...chartVertices[index], sector)));
    return vertices.get(id);
  }));
  const center = Object.freeze([0, 1].map(axis => points.reduce((sum, point) => sum + point[axis], 0) / 4));
  return [cell.id, Object.freeze({ points, center })];
}));
export const POLYGONS = Object.freeze(polygons);
export const OUTLINE = Object.freeze([
  [-RADIUS, 0], [-RADIUS / 2, -HALF_HEIGHT], [RADIUS / 2, -HALF_HEIGHT],
  [RADIUS, 0], [RADIUS / 2, HALF_HEIGHT], [-RADIUS / 2, HALF_HEIGHT]
].map(Object.freeze));

export function hitTest(x, y) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  // Closed polygons use stable CELLS order to resolve exact edge and vertex hits.
  for (const { id } of CELLS) {
    const { points } = polygons[id];
    const inside = points.every(([a, b], index) => {
      const [c, d] = points[(index + 1) % 4];
      return (c - a) * (y - b) - (d - b) * (x - a) <= 1e-7;
    });
    if (inside) return id;
  }
  return null;
}
