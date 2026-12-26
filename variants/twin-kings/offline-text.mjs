const text = {
  en: {
    board: "Twin Kings board",
    moves: "Twin Kings moves",
    history: "Twin Kings history",
    empty: "No completed games yet.",
    promotion: "Choose a promotion",
    cancel: "Cancel",
    close: "Close",
    first: "First",
    previous: "Previous",
    next: "Next",
    last: "Last",
    live: "Back to current game",
    replay: "Replay",
    botMode: "Player vs Bot",
    onlineMode: "Online",
    thinking: "The Bot is thinking…",
    manualRating: "Manual rating",
    clearRating: "Clear rating",
    comment: "Move comment",
    selectMove: "Select a move to add a rating or comment.",
    copyReview: "Copy moves and notes",
    copied: "Moves and notes copied.",
    copyManually: "Copy the text below.",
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
    moves: "Biên bản Song Vương",
    history: "Lịch sử Song Vương",
    empty: "Chưa có ván hoàn tất.",
    promotion: "Chọn quân phong cấp",
    cancel: "Hủy",
    close: "Đóng",
    first: "Đầu",
    previous: "Lùi",
    next: "Tiến",
    last: "Cuối",
    live: "Về ván hiện tại",
    replay: "Xem lại",
    botMode: "Người chơi vs Bot",
    onlineMode: "Online",
    thinking: "Bot đang suy nghĩ…",
    manualRating: "Chấm nước thủ công",
    clearRating: "Xóa đánh giá",
    comment: "Nhận xét nước đi",
    selectMove: "Chọn một nước để chấm hoặc ghi nhận xét.",
    copyReview: "Sao chép biên bản và nhận xét",
    copied: "Đã sao chép biên bản và nhận xét.",
    copyManually: "Sao chép văn bản bên dưới.",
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

export function resultText(status, copy) {
  return status.winner ? copy[status.winner === "w" ? "white" : "black"] + " " + copy.wins +
    " " + copy[status.reason] : copy[status.reason];
}
