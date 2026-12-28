import { SEATS, SQUARES, squareName, displayCell, checkingPieces } from "./engine.mjs";

const palette = {
  classic: ["#df6570","#5795ee","#f1c34d","#58bd83"],
  ocean: ["#f47680","#5faef2","#f0c55c","#5bc795"],
  forest: ["#ea6a76","#619ef0","#f5c057","#4ed0a0"],
  rose: ["#f57d78","#5698ed","#f8c95c","#55c28a"],
  darkWood: ["#e96a76","#67a7ff","#f3c155","#5fc78a"],
  iChessRed: ["#f57c85","#619df6","#f1c262","#5bc88d"]
};
const lightDark = new Set(["ocean","forest","rose","darkWood","iChessRed"]);
const names = { k:"king", q:"queen", r:"rook", b:"bishop", n:"knight", p:"pawn" };
const viPieces = { k:"Vua", q:"Hậu", r:"Xe", b:"Tượng", n:"Mã", p:"Tốt" };

export const seatLabels = lang => lang === "vi" ? ["Đỏ","Xanh dương","Vàng","Xanh lá"] : ["Red","Blue","Yellow","Green"];
export const seatAbbreviations = lang => lang === "vi" ? ["Đ","L","V","X"] : ["R","B","Y","G"];
export const pieceLabel = (kind, lang) => lang === "vi" ? viPieces[kind] : names[kind];
export const languageText = (lang, vi, en) => lang === "vi" ? vi : en;
const onePointQueen = (piece, ruleset) => ruleset==="FFA" && piece.kind==="q" && piece.promoted;
export const artworkLabel = (piece,language,ruleset) => onePointQueen(piece,ruleset) ?
  languageText(language,"Hậu phong cấp (1 điểm)","Promoted queen (1 point)") : pieceLabel(piece.kind,language);

export function node(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = String(text);
  return element;
}

export function colorPieces(board, theme) {
  const colors = palette[theme] ?? palette.classic;
  for (const [i, seat] of SEATS.entries()) board.style.setProperty("--piece-" + seat, colors[i]);
  board.style.setProperty("--light-edge","#12151b");
  board.style.setProperty("--dark-edge",lightDark.has(theme) ? "#fff4e1" : "#12151b");
}

export function pieceArt(piece, language = "vi", ruleset) {
  const result = node("span","fp-piece seat-" + SEATS[piece.seat] + (piece.dead ? " dead" : ""));
  const layer = node("span","fp-piece-art");
  const image = node("img");
  image.alt = "";
  image.draggable = false;
  const url = new URL("../../assets/pieces/ichess/png/white-" + names[piece.kind] + ".png", import.meta.url).href;
  image.src = url;
  layer.style.setProperty("--art",'url("' + url + '")');
  layer.append(image);
  result.append(layer);
  if (onePointQueen(piece,ruleset)) {
    const mark=node("span","fp-one-point","1");
    mark.setAttribute("aria-hidden","true");
    result.title=artworkLabel(piece,language,ruleset);
    result.append(mark);
  }
  return result;
}

export function renderCrossBoard(board, state, { rotation = 0, selected = -1, targets = [], recent, interactive = false,
  language = "vi", focusSquare = null } = {}) {
  const focus = focusSquare || squareName(selected) || squareName(SQUARES[0]);
  const destinations = new Map(targets.map(move => [move.to,move]));
  const checked = new Set(state.kings.filter((at,seat) => at >= 0 && checkingPieces(state,seat).length));
  const namesBySeat = seatLabels(language);
  const squares = document.createDocumentFragment();
  for (const at of SQUARES) {
    const {col,row} = displayCell(at,rotation);
    const square = squareName(at);
    const dark = (at % 14 + Math.floor(at / 14)) % 2 === 0;
    const cell = node(interactive ? "button" : "div","fp-tile" + (dark ? " dark-square" : ""));
    cell.dataset.square = square;
    cell.style.gridArea = (row + 1) + " / " + (col + 1);
    if (interactive) {
      cell.type = "button";
      cell.tabIndex = square === focus ? 0 : -1;
    }
    if (selected === at) cell.classList.add("fp-selected");
    if (recent?.from === at || recent?.to === at) cell.classList.add("recent");
    if (checked.has(at)) cell.classList.add("fp-in-check");
    if (destinations.has(at)) cell.classList.add(destinations.get(at).captureAt === undefined ? "fp-legal" : "fp-capture");
    const piece = state.board[at];
    if (piece) {
      cell.dataset.piece = SEATS[piece.seat] + ":" + piece.kind;
      cell.append(pieceArt(piece,language,state.ruleset));
    }
    cell.setAttribute("aria-label", square + (piece ? " · " + artworkLabel(piece,language,state.ruleset) + " " +
      namesBySeat[piece.seat] + (piece.dead ? " (" + languageText(language,"xám","inactive") + ")" : "") : ""));
    const left = col === (row < 3 || row > 10 ? 3 : 0);
    const bottom = row === (col < 3 || col > 10 ? 10 : 13);
    if (left) cell.append(node("span","fp-coord rank",rotation % 2 ? square[0] : square.slice(1)));
    if (bottom) cell.append(node("span","fp-coord file",rotation % 2 ? square.slice(1) : square[0]));
    squares.append(cell);
  }
  board.replaceChildren(squares);
}
