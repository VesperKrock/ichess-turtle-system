(function () {
  "use strict";

  const DEBUG_TURTLE2_BOT = false;

  // Turtle 2 nâng cấp từ Turtle 1 bằng cách nhìn rõ hơn chuyện "quân đang treo",
  // "quân bị đe dọa nghiêm trọng", và hậu quả sau khi thử đi một nước thật.
  // Các điểm dưới đây không phải engine sâu; chúng là luật ưu tiên để bot ít blunder hơn.
  const TURTLE2_CHECKMATE_SCORE = 100000; // cộng điểm cực cao cho nước đi dẫn đến chiếu hết
  const TURTLE2_CHECK_BONUS = 70; // cộng điểm nếu nước đi tạo ra chiếu
  const TURTLE2_ESCAPE_CHECK_BONUS = 500; // cộng điểm lớn nếu nước đi giúp thoát khỏi chiếu
  const TURTLE2_CAPTURE_HANGING_BONUS = 120; // cộng điểm nếu nước đi bắt được quân đang bị đe dọa (treo) của đối phương
  const TURTLE2_PROFITABLE_TRADE_BONUS = 85; // cộng điểm nếu nước đi dẫn đến trao đổi có lợi (bắt quân có giá trị cao hơn quân bị mất)
  const TURTLE2_QUEEN_BLUNDER_PENALTY = 1100; // trừ điểm nếu nước đi khiến hậu bị đe dọa mà không có lợi ích rõ ràng
  const TURTLE2_ROOK_BLUNDER_PENALTY = 620; // trừ điểm nếu nước đi khiến xe bị đe dọa mà không có lợi ích rõ ràng
  const TURTLE2_BISHOP_BLUNDER_PENALTY = 240; // trừ điểm nếu nước đi khiến tượng bị đe dọa mà không có lợi ích rõ ràng
  const TURTLE2_KNIGHT_BLUNDER_PENALTY = 240; // trừ điểm nếu nước đi khiến mã bị đe dọa mà không có lợi ích rõ ràng
  const TURTLE2_MINOR_PIECE_UNDER_ATTACK_PENALTY = 95; // trừ điểm nếu nước đi khiến mã hoặc tượng bị đe dọa mà không có lợi ích rõ ràng
  const TURTLE2_MINOR_PIECE_SAVE_BONUS = 125; // cộng điểm nếu nước đi giúp cứu mã hoặc tượng khỏi bị đe dọa
  const TURTLE2_QUEEN_SAVE_BONUS = 760; // cộng điểm nếu nước đi giúp cứu hậu khỏi bị đe dọa
  const TURTLE2_ROOK_SAVE_BONUS = 430; // cộng điểm nếu nước đi giúp cứu xe khỏi bị đe dọa
  const TURTLE2_CASTLING_BONUS = 150; // cộng điểm nếu nước đi là một nước nhập thành
  const TURTLE2_EN_PASSANT_BONUS = 55; // cộng điểm nếu nước đi là bắt tốt qua đường
  const TURTLE2_RANDOM_NOISE_MAX = 12; // mức độ ngẫu nhiên tối đa để thêm vào điểm số của nước đi trong giai đoạn giữa và cuối trận để tránh bị lặp đi lặp lại cùng một nước đi
  const TURTLE2_OPENING_RANDOMNESS = 34; // mức độ ngẫu nhiên tối đa để thêm vào điểm số của nước đi trong giai đoạn mở đầu để tạo ra nhiều nước đi đa dạng hơn
  const TURTLE2_TOP_MOVE_POOL_SIZE = 5; // số lượng nước đi hàng đầu để xem xét khi chọn nước đi, áp dụng một cửa sổ điểm để lọc ra những nước đi có điểm số thấp hơn đáng kể so với nước đi tốt nhất

  // Context là cầu nối sang bàn cờ thật và bảng giá trị quân. Guard này giúp lỗi load
  // hiện ra rõ ràng thay vì bot âm thầm chọn sai.
  function getContext() {
    if (!window.Turtle2BotContext) {
      throw new Error("Turtle 2 bot context is not ready.");
    }

    return window.Turtle2BotContext;
  }

  function boardArraySquare(row, col) {
    return "abcdefgh"[col] + (8 - row);
  }

  function coordsFromSquare(square) {
    return {
      file: "abcdefgh".indexOf(square[0]),
      rank: Number(square[1])
    };
  }

  function isInsideBoard(file, rank) {
    return file >= 0 && file < 8 && rank >= 1 && rank <= 8;
  }

  function squareFromCoords(file, rank) {
    return "abcdefgh"[file] + rank;
  }

  function getKingSquare(chessGame, color) {
    const rows = chessGame.board();

    for (let row = 0; row < rows.length; row++) {
      for (let col = 0; col < rows[row].length; col++) {
        const piece = rows[row][col];

        if (piece && piece.type === "k" && piece.color === color) {
          return boardArraySquare(row, col);
        }
      }
    }

    return null;
  }

  function isSquareAttacked(chessGame, square, byColor) {
    const target = coordsFromSquare(square);
    const pawnDirection = byColor === "w" ? 1 : -1;

    // Tự tính ô bị tấn công thay vì dựa hoàn toàn vào nước hợp lệ của chess.js.
    // Bot cần câu trả lời "quân nào đang nhìn ô này" để đánh giá treo quân sau giả lập.
    for (let i = 0; i < 2; i++) {
      const file = target.file + (i === 0 ? -1 : 1);
      const rank = target.rank - pawnDirection;

      if (isInsideBoard(file, rank)) {
        const piece = chessGame.get(squareFromCoords(file, rank));

        if (piece && piece.color === byColor && piece.type === "p") {
          return true;
        }
      }
    }

    const knightOffsets = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
    for (let i = 0; i < knightOffsets.length; i++) {
      const file = target.file + knightOffsets[i][0];
      const rank = target.rank + knightOffsets[i][1];

      if (isInsideBoard(file, rank)) {
        const piece = chessGame.get(squareFromCoords(file, rank));

        if (piece && piece.color === byColor && piece.type === "n") {
          return true;
        }
      }
    }

    const kingOffsets = [[1, 1], [1, 0], [1, -1], [0, 1], [0, -1], [-1, 1], [-1, 0], [-1, -1]];
    for (let i = 0; i < kingOffsets.length; i++) {
      const file = target.file + kingOffsets[i][0];
      const rank = target.rank + kingOffsets[i][1];

      if (isInsideBoard(file, rank)) {
        const piece = chessGame.get(squareFromCoords(file, rank));

        if (piece && piece.color === byColor && piece.type === "k") {
          return true;
        }
      }
    }

    const sliderLines = [
      { offsets: [[1, 0], [-1, 0], [0, 1], [0, -1]], pieces: ["r", "q"] },
      { offsets: [[1, 1], [1, -1], [-1, 1], [-1, -1]], pieces: ["b", "q"] }
    ];

    // Xe/Hậu/Tượng cần quét theo đường thẳng cho tới khi gặp quân chặn.
    for (let line = 0; line < sliderLines.length; line++) {
      for (let i = 0; i < sliderLines[line].offsets.length; i++) {
        let file = target.file + sliderLines[line].offsets[i][0];
        let rank = target.rank + sliderLines[line].offsets[i][1];

        while (isInsideBoard(file, rank)) {
          const piece = chessGame.get(squareFromCoords(file, rank));

          if (piece) {
            if (piece.color === byColor && sliderLines[line].pieces.includes(piece.type)) {
              return true;
            }

            break;
          }

          file += sliderLines[line].offsets[i][0];
          rank += sliderLines[line].offsets[i][1];
        }
      }
    }

    return false;
  }

  function isPieceHanging(chessGame, square, color) {
    const ctx = getContext();
    const opponentColor = ctx.oppositeColor(color);
    // Quân "treo" là quân không được bên mình bảo vệ nhưng đang bị đối thủ đánh.
    // Đây là tín hiệu đơn giản nhưng rất hữu ích để bot biết lúc nào nên ăn/cứu.
    return !isSquareAttacked(chessGame, square, color) && isSquareAttacked(chessGame, square, opponentColor);
  }

  function isPathClear(chessGame, fromCoords, toCoords, fileStep, rankStep) {
    let file = fromCoords.file + fileStep;
    let rank = fromCoords.rank + rankStep;

    while (file !== toCoords.file || rank !== toCoords.rank) {
      if (chessGame.get(squareFromCoords(file, rank))) {
        return false;
      }

      file += fileStep;
      rank += rankStep;
    }

    return true;
  }

  function doesPieceAttackSquare(chessGame, from, targetSquare) {
    const piece = chessGame.get(from);
    const fromCoords = coordsFromSquare(from);
    const targetCoords = coordsFromSquare(targetSquare);
    const fileDelta = targetCoords.file - fromCoords.file;
    const rankDelta = targetCoords.rank - fromCoords.rank;
    const absFile = Math.abs(fileDelta);
    const absRank = Math.abs(rankDelta);

    if (!piece) {
      return false;
    }

    if (piece.type === "p") {
      const direction = piece.color === "w" ? 1 : -1;
      return absFile === 1 && rankDelta === direction;
    }

    if (piece.type === "n") {
      return absFile * absRank === 2;
    }

    if (piece.type === "k") {
      return absFile <= 1 && absRank <= 1;
    }

    if (piece.type === "b") {
      return absFile === absRank && isPathClear(chessGame, fromCoords, targetCoords, Math.sign(fileDelta), Math.sign(rankDelta));
    }

    if (piece.type === "r") {
      return (fileDelta === 0 || rankDelta === 0) && isPathClear(chessGame, fromCoords, targetCoords, Math.sign(fileDelta), Math.sign(rankDelta));
    }

    if (piece.type === "q") {
      const isDiagonal = absFile === absRank;
      const isStraight = fileDelta === 0 || rankDelta === 0;
      return (isDiagonal || isStraight) && isPathClear(chessGame, fromCoords, targetCoords, Math.sign(fileDelta), Math.sign(rankDelta));
    }

    return false;
  }

  function getAttackersOfSquare(chessGame, square, byColor) {
    const rows = chessGame.board();
    const attackers = [];

    // Danh sách quân tấn công dùng để phân biệt đe dọa nhẹ và đe dọa thật.
    // Ví dụ Hậu bị Tốt đánh nguy hiểm hơn Hậu bị Hậu đánh nếu có thể đổi ngang.
    rows.forEach(function (row, rowIndex) {
      row.forEach(function (piece, colIndex) {
        const from = boardArraySquare(rowIndex, colIndex);

        if (!piece || piece.color !== byColor || from === square) {
          return;
        }

        if (doesPieceAttackSquare(chessGame, from, square)) {
          attackers.push({
            square: from,
            piece: piece
          });
        }
      });
    });

    return attackers;
  }

  function findHangingPieces(chessGame, color, types) {
    const rows = chessGame.board();
    const hangingPieces = [];

    // Tìm các quân đang treo theo nhóm loại quân. Hàm này được gọi riêng cho Hậu/Xe
    // và Mã/Tượng để trọng số cứu quân lớn nhỏ khác nhau.
    rows.forEach(function (row, rowIndex) {
      row.forEach(function (piece, colIndex) {
        if (!piece || piece.color !== color || !types.includes(piece.type)) {
          return;
        }

        const square = boardArraySquare(rowIndex, colIndex);

        if (isPieceHanging(chessGame, square, color)) {
          hangingPieces.push({
            square: square,
            piece: piece,
            attackers: getAttackersOfSquare(chessGame, square, getContext().oppositeColor(color))
          });
        }
      });
    });

    return hangingPieces;
  }

  function findThreatenedPieces(chessGame, color, types) {
    const ctx = getContext();
    const rows = chessGame.board();
    const threatenedPieces = [];

    rows.forEach(function (row, rowIndex) {
      row.forEach(function (piece, colIndex) {
        if (!piece || piece.color !== color || !types.includes(piece.type)) {
          return;
        }

        const square = boardArraySquare(rowIndex, colIndex);
        const attackers = getAttackersOfSquare(chessGame, square, ctx.oppositeColor(color));

        if (attackers.length) {
          threatenedPieces.push({
            square: square,
            piece: piece,
            attackers: attackers
          });
        }
      });
    });

    return threatenedPieces;
  }

  function isSeriousThreat(chessGame, threat) {
    const ctx = getContext();
    const pieceValues = ctx.pieceValues;
    const threatenedValue = pieceValues[threat.piece.type] || 0;

    // Đe dọa nghiêm trọng là khi đối thủ có quân rẻ hơn hoặc Tốt đang đánh quân mình,
    // hoặc quân đó đang treo. Như vậy bot không hoảng trước mọi nước "bị nhìn".
    return threat.attackers.some(function (attacker) {
      const attackerValue = pieceValues[attacker.piece.type] || 0;
      return attacker.piece.type === "p" || attackerValue <= threatenedValue;
    }) || isPieceHanging(chessGame, threat.square, threat.piece.color);
  }

  function isOpeningPhase(chessGame) {
    const historyLength = chessGame.history().length;
    const fullmoveNumber = Number(chessGame.fen().split(" ")[5]) || 1;
    // Giai đoạn khai cuộc được định nghĩa rộng bằng số ply và fullmove,
    // để bot còn ưu tiên phát triển quân trong vài nước đầu.
    return historyLength <= 12 || fullmoveNumber <= 6;
  }

  function blunderPenaltyForPiece(pieceType) {
    // Bảng phạt theo giá trị chiến lược: Hậu nặng nhất, Xe sau đó,
    // Mã/Tượng thấp hơn nhưng vẫn đủ đau để bot tránh tự treo.
    if (pieceType === "q") {
      return TURTLE2_QUEEN_BLUNDER_PENALTY;
    }

    if (pieceType === "r") {
      return TURTLE2_ROOK_BLUNDER_PENALTY;
    }

    if (pieceType === "b") {
      return TURTLE2_BISHOP_BLUNDER_PENALTY;
    }

    if (pieceType === "n") {
      return TURTLE2_KNIGHT_BLUNDER_PENALTY;
    }

    return 0;
  }

  function saveBonusForPiece(pieceType) {
    // Điểm thưởng cứu quân đi cùng bảng phạt blunder để bot biết ưu tiên chữa cháy.
    if (pieceType === "q") {
      return TURTLE2_QUEEN_SAVE_BONUS;
    }

    if (pieceType === "r") {
      return TURTLE2_ROOK_SAVE_BONUS;
    }

    if (pieceType === "b" || pieceType === "n") {
      return TURTLE2_MINOR_PIECE_SAVE_BONUS;
    }

    return 0;
  }

  function countDevelopedMinorPieces(chessGame, color) {
    const homeRank = color === "w" ? "1" : "8";

    return ["b", "c", "f", "g"].reduce(function (count, file) {
      const piece = chessGame.get(file + homeRank);
      return count + (!piece || piece.color !== color || piece.type !== "n" && piece.type !== "b" ? 1 : 0);
    }, 0);
  }

  function centerBonus(square) {
    if (["d4", "e4", "d5", "e5"].includes(square)) {
      return 12;
    }

    if (["c3", "d3", "e3", "f3", "c4", "f4", "c5", "f5", "c6", "d6", "e6", "f6"].includes(square)) {
      return 5;
    }

    return 0;
  }

  function moveFlagIncludes(move, flag) {
    return typeof move.flags === "string" && move.flags.indexOf(flag) !== -1;
  }

  function applyMoveForScore(move, callback) {
    const ctx = getContext();
    const game = ctx.game;
    const appliedMove = game.move({
      from: move.from,
      to: move.to,
      promotion: move.promotion || "q"
    });

    if (!appliedMove) {
      // Nước không áp dụng được bị coi là tệ nhất; không throw để vòng chấm điểm không gãy.
      return -Infinity;
    }

    try {
      return callback(appliedMove);
    } finally {
      // Luôn undo để các lần chấm điểm sau nhìn đúng vị trí ban đầu.
      game.undo();
    }
  }

  // Hàm chấm điểm trung tâm của Turtle 2: cộng điểm trước nước đi cho lợi ích dễ thấy,
  // rồi giả lập nước đi để phạt hậu quả như treo quân, bị chiếu, hoặc bỏ lỡ cứu quân.
  function evaluateTurtle2Move(move) {
    const ctx = getContext();
    const game = ctx.game;
    const pieceValues = ctx.pieceValues;
    const movingPiece = game.get(move.from);

    if (!movingPiece) {
      return -Infinity;
    }

    const botColor = movingPiece.color;
    const opponentColor = ctx.oppositeColor(botColor);
    const botWasInCheck = game.in_check();
    const movingValue = pieceValues[movingPiece.type] || 0;
    const targetValue = pieceValues[move.captured] || 0;
    const targetWasHanging = move.captured ? isPieceHanging(game, move.to, opponentColor) : false;
    const hangingMajorPiecesBefore = findHangingPieces(game, botColor, ["q", "r"]);
    const threatenedMajorPiecesBefore = findThreatenedPieces(game, botColor, ["q", "r"]);
    const seriousMajorThreatsBefore = threatenedMajorPiecesBefore.filter(function (threat) {
      return !isPieceHanging(game, threat.square, botColor) && isSeriousThreat(game, threat);
    });
    const hangingMinorPiecesBefore = findHangingPieces(game, botColor, ["b", "n"]);
    const threatenedMinorPiecesBefore = findThreatenedPieces(game, botColor, ["b", "n"]);
    const seriousMinorThreatsBefore = threatenedMinorPiecesBefore.filter(function (threat) {
      return isSeriousThreat(game, threat);
    });
    let score = centerBonus(move.to);

    // Phần vật chất trực tiếp: bắt càng nhiều giá trị càng tốt, nhưng sẽ bị chỉnh lại
    // nếu ô đến nguy hiểm hoặc quân bị đổi lỗ.
    if (move.captured) {
      score += targetValue * 35;
    }

    if (targetWasHanging) {
      score += TURTLE2_CAPTURE_HANGING_BONUS + targetValue * 18;
    }

    if (move.captured && targetValue > movingValue) {
      score += TURTLE2_PROFITABLE_TRADE_BONUS + (targetValue - movingValue) * 24;
    }

    if (move.captured && targetValue < movingValue && isSquareAttacked(game, move.to, opponentColor)) {
      score -= 45 + (movingValue - targetValue) * 20;
    }

    if (moveFlagIncludes(move, "k") || moveFlagIncludes(move, "q")) {
      // Nhập thành được thưởng rõ vì vừa an toàn Vua vừa nối Xe.
      score += TURTLE2_CASTLING_BONUS;
    }

    if (moveFlagIncludes(move, "e")) {
      // Bắt tốt qua đường thường dễ bị bot bỏ qua nếu không có điểm riêng.
      score += TURTLE2_EN_PASSANT_BONUS;
    }

    if ((movingPiece.type === "n" || movingPiece.type === "b") && move.from[1] === (botColor === "w" ? "1" : "8")) {
      score += 28;
    }

    if (movingPiece.type === "q" && !move.captured && countDevelopedMinorPieces(game, botColor) < 2) {
      score -= 28;
    }

    hangingMajorPiecesBefore.forEach(function (threat) {
      const movesThreatenedPiece = move.from === threat.square;
      const capturesAttacker = threat.attackers.some(function (attacker) {
        return move.to === attacker.square;
      });
      const saveBonus = saveBonusForPiece(threat.piece.type);

      // Nếu Hậu/Xe đang treo, bot được thưởng khi tự chạy quân đó hoặc bắt quân đang đánh.
      if (movesThreatenedPiece) {
        score += saveBonus;
      }

      if (capturesAttacker) {
        score += saveBonus + 55;
      }
    });

    seriousMajorThreatsBefore.forEach(function (threat) {
      const movesThreatenedPiece = move.from === threat.square;
      const capturesAttacker = threat.attackers.some(function (attacker) {
        return move.to === attacker.square;
      });
      const saveBonus = saveBonusForPiece(threat.piece.type);

      if (movesThreatenedPiece) {
        score += saveBonus;
      }

      if (capturesAttacker) {
        score += saveBonus + 55;
      }
    });

    hangingMinorPiecesBefore.forEach(function (threat) {
      const movesThreatenedPiece = move.from === threat.square;
      const capturesAttacker = threat.attackers.some(function (attacker) {
        return move.to === attacker.square;
      });

      if (movesThreatenedPiece) {
        score += TURTLE2_MINOR_PIECE_SAVE_BONUS;
      }

      if (capturesAttacker) {
        score += TURTLE2_MINOR_PIECE_SAVE_BONUS + 25;
      }
    });

    threatenedMinorPiecesBefore.forEach(function (threat) {
      const movesThreatenedPiece = move.from === threat.square;
      const capturesAttacker = threat.attackers.some(function (attacker) {
        return move.to === attacker.square;
      });

      if (movesThreatenedPiece) {
        // Mã/Tượng bị đe dọa nhẹ thì chỉ thưởng nửa điểm; bị đe dọa thật thì thưởng đủ.
        score += isSeriousThreat(game, threat) ? TURTLE2_MINOR_PIECE_SAVE_BONUS : TURTLE2_MINOR_PIECE_SAVE_BONUS / 2;
      }

      if (capturesAttacker) {
        score += isSeriousThreat(game, threat) ? TURTLE2_MINOR_PIECE_SAVE_BONUS : TURTLE2_MINOR_PIECE_SAVE_BONUS / 2;
      }
    });

    score += applyMoveForScore(move, function () {
      const opponentKing = getKingSquare(game, opponentColor);
      const hangingMajorPiecesAfter = findHangingPieces(game, botColor, ["q", "r"]);
      const threatenedMajorPiecesAfter = findThreatenedPieces(game, botColor, ["q", "r"]);
      const hangingMinorPiecesAfter = findHangingPieces(game, botColor, ["b", "n"]);
      const threatenedMinorPiecesAfter = findThreatenedPieces(game, botColor, ["b", "n"]);
      let afterScore = 0;

      // Chiếu hết là điểm tuyệt đối, vượt qua mọi cân nhắc về treo quân.
      if (game.in_checkmate()) {
        return TURTLE2_CHECKMATE_SCORE;
      }

      if (botWasInCheck) {
        // Nếu trước đó đang bị chiếu mà nước này hợp lệ, thưởng để bot ưu tiên thoát chiếu chắc chắn.
        afterScore += TURTLE2_ESCAPE_CHECK_BONUS;
      }

      if (game.in_check()) {
        // Tạo chiếu có giá trị tempo, nhưng không quá cao để tránh chiếu vô nghĩa.
        afterScore += TURTLE2_CHECK_BONUS;
      }

      if (isSquareAttacked(game, move.to, opponentColor)) {
        // Quân vừa đi tới ô bị đánh: phạt theo loại quân để tránh tự đặt quân vào bẫy.
        const movedPiecePenalty = blunderPenaltyForPiece(movingPiece.type);
        afterScore -= movedPiecePenalty || movingValue * 18;
      }

      hangingMajorPiecesAfter.forEach(function (item) {
        afterScore -= blunderPenaltyForPiece(item.piece.type);
      });

      threatenedMajorPiecesAfter.forEach(function (item) {
        if (!isPieceHanging(game, item.square, botColor) && isSeriousThreat(game, item)) {
          afterScore -= blunderPenaltyForPiece(item.piece.type) * 0.75;
        }
      });

      hangingMinorPiecesAfter.forEach(function (item) {
        afterScore -= blunderPenaltyForPiece(item.piece.type);
      });

      threatenedMinorPiecesAfter.forEach(function (item) {
        if (isSeriousThreat(game, item)) {
          afterScore -= TURTLE2_MINOR_PIECE_UNDER_ATTACK_PENALTY;
        }
      });

      hangingMajorPiecesBefore.forEach(function (threat) {
        const pieceStillThere = game.get(threat.square);

        // Nếu sau nước đi quân từng treo không còn treo nữa, xem như đã giải quyết vấn đề.
        if (!pieceStillThere || pieceStillThere.color !== botColor || pieceStillThere.type !== threat.piece.type || !isPieceHanging(game, threat.square, botColor)) {
          afterScore += saveBonusForPiece(threat.piece.type);
        }
      });

      seriousMajorThreatsBefore.forEach(function (threat) {
        const pieceStillThere = game.get(threat.square);

        if (!pieceStillThere || pieceStillThere.color !== botColor || pieceStillThere.type !== threat.piece.type || !isSeriousThreat(game, threat)) {
          afterScore += saveBonusForPiece(threat.piece.type);
        }
      });

      hangingMinorPiecesBefore.forEach(function (threat) {
        const pieceStillThere = game.get(threat.square);

        if (!pieceStillThere || pieceStillThere.color !== botColor || pieceStillThere.type !== threat.piece.type || !isPieceHanging(game, threat.square, botColor)) {
          afterScore += TURTLE2_MINOR_PIECE_SAVE_BONUS;
        }
      });

      threatenedMinorPiecesBefore.forEach(function (threat) {
        const pieceStillThere = game.get(threat.square);

        if (pieceStillThere && pieceStillThere.color === botColor && pieceStillThere.type === threat.piece.type && !isSquareAttacked(game, threat.square, opponentColor)) {
          afterScore += TURTLE2_MINOR_PIECE_SAVE_BONUS / 2;
        }
      });

      seriousMinorThreatsBefore.forEach(function (threat) {
        const pieceStillThere = game.get(threat.square);

        if (!pieceStillThere || pieceStillThere.color !== botColor || pieceStillThere.type !== threat.piece.type || !isSeriousThreat(game, threat)) {
          afterScore += TURTLE2_MINOR_PIECE_SAVE_BONUS;
        }
      });

      if (opponentKing) {
        // Điểm nhỏ để khuyến khích quân tiến gần vùng Vua đối thủ, tạo áp lực nhẹ.
        afterScore += Math.max(0, 4 - Math.abs(coordsFromSquare(move.to).file - coordsFromSquare(opponentKing).file)) * 2;
      }

      return afterScore;
    });

    return score;
  }

  function chooseTurtle2BotMove() {
    const ctx = getContext();
    const game = ctx.game;
    const moves = game.moves({ verbose: true });

    if (!moves.length) {
      return null;
    }

    const scoredMoves = moves.map(function (move) {
      return {
        move: move,
        score: evaluateTurtle2Move(move)
      };
    }).sort(function (a, b) {
      return b.score - a.score;
    });

    if (DEBUG_TURTLE2_BOT) {
      console.log("Turtle 2 candidates", scoredMoves.slice(0, 6).map(function (item) {
        return item.move.san + ": " + item.score;
      }));
    }

    if (scoredMoves[0].score >= TURTLE2_CHECKMATE_SCORE) {
      // Nếu có chiếu hết, chọn ngay, không random.
      return scoredMoves[0].move;
    }

    if (game.in_check()) {
      // Khi đang bị chiếu, chọn nước điểm cao nhất để thoát nạn, không lấy pool ngẫu nhiên.
      return scoredMoves[0].move;
    }

    const botColor = game.turn();
    const opponentColor = ctx.oppositeColor(botColor);
    const urgentMajorPieces = findHangingPieces(game, botColor, ["q", "r"]).concat(
      findThreatenedPieces(game, botColor, ["q", "r"]).filter(function (threat) {
        return isSeriousThreat(game, threat);
      })
    );
    const urgentMinorPieces = findHangingPieces(game, botColor, ["b", "n"]);
    const seriousMinorThreats = findThreatenedPieces(game, botColor, ["b", "n"]).filter(function (threat) {
      return isSeriousThreat(game, threat);
    });
    const freeMajorCapture = moves.some(function (move) {
      return move.captured && (move.captured === "q" || move.captured === "r") && isPieceHanging(game, move.to, opponentColor);
    });

    if (urgentMajorPieces.length || freeMajorCapture) {
      // Có Hậu/Xe nguy cấp hoặc quân lớn đối thủ treo thì chọn nước tốt nhất, tránh random phá chiến thuật.
      return scoredMoves[0].move;
    }

    if (urgentMinorPieces.length || seriousMinorThreats.length) {
      // Mã/Tượng nguy cấp cũng khóa random, vì đây thường là bài học tránh mất quân.
      return scoredMoves[0].move;
    }

    const bestScore = scoredMoves[0].score;
    const openingPhase = isOpeningPhase(game);
    const poolSize = openingPhase ? TURTLE2_TOP_MOVE_POOL_SIZE : 3;
    const scoreWindow = openingPhase ? 55 : 18;
    const noiseMax = openingPhase ? TURTLE2_OPENING_RANDOMNESS : TURTLE2_RANDOM_NOISE_MAX;
    const candidates = scoredMoves.slice(0, poolSize).filter(function (item) {
      return item.score >= bestScore - scoreWindow;
    });
    // Khi không có tình huống bắt buộc, thêm nhiễu nhẹ để bot không luôn đi một nước giống nhau.
    // Cửa sổ khai cuộc rộng hơn để tạo đa dạng, còn trung/cuối trận hẹp hơn để giữ chất lượng.
    const noisyCandidates = candidates.map(function (item) {
      return {
        move: item.move,
        score: item.score + Math.random() * noiseMax
      };
    }).sort(function (a, b) {
      return b.score - a.score;
    });

    return noisyCandidates[0].move;
  }

  window.chooseTurtle2BotMove = chooseTurtle2BotMove;
  window.evaluateTurtle2Move = evaluateTurtle2Move;
})();
