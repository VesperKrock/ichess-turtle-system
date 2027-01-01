export const SEATS = Object.freeze(["white", "red", "black"]);
export const SEAT_LABELS = Object.freeze({ white: "Thục", red: "Ngô", black: "Ngụy" });
export const FILES = "abcdefgh";
export const BOARD_ID = "hex96-v1";
export const SIDES = Object.freeze(["home", "right", "center", "left"]);
export const CORNERS = Object.freeze(["homeLeft", "homeRight", "centerRight", "centerLeft"]);
const PREFIXES = ["W", "R", "B"];
const ROWS = 4;

export const opposite = index => (index + 2) % 4;
export const sectorAfter = sector => (sector + 1) % SEATS.length;

export function cellId(sector, row, column) {
  return PREFIXES[sector] + "-" + FILES[column] + row;
}

function vertexId(sector, row, column) {
  if (row < ROWS) return `${sector}/${row}/${column}`;
  if (column === 4) return "hub";
  return column > 4 ? `seam/${sector}/${column - 4}`
    : `seam/${(sector + 2) % 3}/${4 - column}`;
}

const edgeKey = (first, second) => [first, second].sort().join("|");
const mutableCells = SEATS.flatMap((seat, sector) => Array.from({ length: 32 }, (_, index) => {
  const row = Math.floor(index / 8) + 1;
  const column = index % 8;
  return {
    id: cellId(sector, row, column), seat, sector, row, column,
    color: (row + column) % 2 ? "dark" : "light",
    vertices: [
      vertexId(sector, row - 1, column), vertexId(sector, row - 1, column + 1),
      vertexId(sector, row, column + 1), vertexId(sector, row, column)
    ],
    edges: Array(4).fill(null),
    corners: []
  };
}));

const edgesByKey = new Map();
const cornersByVertex = new Map();
for (const cell of mutableCells) {
  for (let index = 0; index < 4; index++) {
    const vertex = cell.vertices[index];
    const key = edgeKey(vertex, cell.vertices[(index + 1) % 4]);
    const other = edgesByKey.get(key);
    if (other) {
      cell.edges[index] = Object.freeze({ id: other.cell.id, entry: other.index });
      other.cell.edges[other.index] = Object.freeze({ id: cell.id, entry: index });
    } else {
      edgesByKey.set(key, { cell, index });
    }
    if (!cornersByVertex.has(vertex)) cornersByVertex.set(vertex, []);
    cornersByVertex.get(vertex).push({ cell, index });
  }
}
for (const cell of mutableCells) {
  cell.corners = cell.vertices.map(vertex => Object.freeze(cornersByVertex.get(vertex)
    .filter(({ cell: other }) => other !== cell && !cell.edges.some(edge => edge?.id === other.id))
    .map(({ cell: other, index }) => Object.freeze({ id: other.id, entry: index, sameColor: other.color === cell.color }))));
  Object.freeze(cell.vertices);
  Object.freeze(cell.edges);
  Object.freeze(cell.corners);
  Object.freeze(cell);
}
export const CELLS = Object.freeze(mutableCells);
export const CELL_BY_ID = Object.freeze(Object.fromEntries(CELLS.map(cell => [cell.id, cell])));
