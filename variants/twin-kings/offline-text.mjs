const text = {
  en: {
    board: "Twin Kings board",
    moves: "Match record",
    history: "Twin Kings history",
    saved: "View saved games",
    empty: "No completed games yet.",
    promotion: "Choose a promotion",
    cancel: "Cancel",
    close: "Close",
    replay: "Replay",
    botMode: "Player vs Bot",
    onlineMode: "Online",
    thinking: "The Bot is thinking…",
    white: "White",
    black: "Black",
    turn: "to move",
    wins: "wins!",
    check: "One king is in check.",
    doubleCheck: "Both kings are in check!",
    checkmate: "Checkmate!",
    "double-king-checkmate": "Both kings are checkmated! Oh no, both thrones have fallen :<",
    stalemate: "Stalemate! There are no legal moves.",
    "four-kings": "It's a draw! Only the four kings remain.",
    "threefold-repetition": "It's a draw! The same position appeared three times.",
    "fifty-move-rule": "It's a draw by the 50-move rule.",
    timeout: "Time ran out.",
    resign: "The opponent resigned.",
    "leave-forfeit": "The opponent left the game.",
    "draw-agreement": "Both players agreed to a draw.",
    capture: "captures",
    enPassant: "en passant",
    promotes: "promotes to",
    k: "King", r: "Rook", b: "Bishop", n: "Knight", p: "Pawn"
  },
  vi: {
    board: "Bàn Song Vương",
    moves: "Biên bản trận đấu",
    history: "Lịch sử Song Vương",
    saved: "Xem các ván đã lưu",
    empty: "Chưa có ván hoàn tất.",
    promotion: "Chọn quân phong cấp",
    cancel: "Hủy",
    close: "Đóng",
    replay: "Xem lại",
    botMode: "Người chơi vs Bot",
    onlineMode: "Online",
    thinking: "Bot đang suy nghĩ…",
    white: "Trắng",
    black: "Đen",
    turn: "đi",
    wins: "thắng!",
    check: "Một Vua đang bị chiếu.",
    doubleCheck: "Cả hai Vua đang bị chiếu!",
    checkmate: "Chiếu bí!",
    "double-king-checkmate": "Cả hai Vua đều bị chiếu bí! Ôi, cả hai ngai vàng đều thất thủ rồi :<",
    stalemate: "Hòa! Đã hết nước đi hợp lệ.",
    "four-kings": "Hòa rồi! Trên bàn chỉ còn bốn Vua.",
    "threefold-repetition": "Hòa rồi! Thế cờ đã lặp lại ba lần.",
    "fifty-move-rule": "Hòa theo quy tắc 50 nước.",
    timeout: "Đã hết giờ.",
    resign: "Đối thủ đã chịu thua.",
    "leave-forfeit": "Đối thủ đã rời ván.",
    "draw-agreement": "Hai bạn đã đồng ý hòa.",
    capture: "bắt",
    enPassant: "qua đường",
    promotes: "phong",
    k: "Vua", r: "Xe", b: "Tượng", n: "Mã", p: "Tốt"
  }
};

export function labels(language) {
  return text[language] ?? text.vi;
}

export function notation(move, status, copy) {
  const capture = move.captured ? " × " : "–";
  const captured = move.captured ? " (" + copy.capture + " " + copy[move.captured] +
    (move.enPassant ? " " + copy.enPassant : "") + ")" : "";
  const promotion = move.promotion ? " (" + copy.promotes + " " + copy[move.promotion] + ")" : "";
  const marker = ["checkmate", "double-king-checkmate"].includes(status.reason) ? " #" : "+".repeat(status.checkedKings.length);
  return copy[move.piece] + " " + move.from + capture + move.to + captured + promotion + marker;
}

const PIECE_SYMBOLS = {
  VI: { k: "V", r: "X", b: "T", n: "M", p: "" },
  EN: { k: "K", r: "R", b: "B", n: "N", p: "" }
};

export function sourceQualifier(move, legalMoves) {
  if (move.piece === "p") return move.captured ? move.from[0] : "";
  const others = legalMoves.filter(other => other.from !== move.from && other.piece === move.piece && other.to === move.to);
  if (!others.length) return "";
  if (others.every(other => other.from[0] !== move.from[0])) return move.from[0];
  if (others.every(other => other.from[1] !== move.from[1])) return move.from[1];
  return move.from;
}

export function notationStem(move, qualifier, locale) {
  const symbols = PIECE_SYMBOLS[locale];
  return symbols[move.piece] + qualifier + (move.captured ? "x" : "") + move.to +
    (move.promotion ? "=" + symbols[move.promotion] : "");
}

export function checkMarker(status) {
  return status.reason === "double-king-checkmate" ? "##" :
    status.reason === "checkmate" ? "#" : "+".repeat(status.checkedKings.length);
}

export function compactNotation(move, qualifier, status, locale) {
  return notationStem(move, qualifier, locale) + checkMarker(status);
}

export function resultText(status, copy) {
  return status.winner ? copy[status.winner === "w" ? "white" : "black"] + " " + copy.wins +
    " " + copy[status.reason] : copy[status.reason];
}
