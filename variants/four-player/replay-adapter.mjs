export { decodeRecord, encodeRecord, moveRows, HANDOFF_PREFIX, REVIEW_KEY } from "./record.mjs?v=4pc-polish";
export { seatAbbreviations } from "./presentation.mjs?v=4pc-polish";
import { renderCrossBoard, colorPieces } from "./presentation.mjs?v=4pc-polish";

export function renderReviewBoard(board, view, ply, theme, language) {
  if (!document.getElementById("four-player-replay-presentation")) {
    const css = document.createElement("link");
    css.id = "four-player-replay-presentation";
    css.rel = "stylesheet";
    css.href = new URL("./presentation.css?v=4pc-polish",import.meta.url).href;
    document.head.append(css);
  }
  const frame = view.game.frame(ply);
  board.classList.add("fp-board");
  colorPieces(board,theme);
  renderCrossBoard(board,frame.state,{rotation:view.rotation,recent:ply ? frame : null,language});
}
