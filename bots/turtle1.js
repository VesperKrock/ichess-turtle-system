(function () {
  "use strict"; // Các hằng số điểm số để đánh giá nước đi của bot

  // Turtle 1 cố tình dùng hệ điểm đơn giản: bắt quân, giữ vua an toàn,
  // phát triển quân nhẹ, và tránh treo Hậu/Xe. Đây là bot nền nên comment
  // tập trung giải thích "vì sao cộng/trừ", không thêm lớp chiến thuật phức tạp.
  const KING_CAPTURE_SCORE = 10000; // cộng điểm cao để ưu tiên bắt vua đối phương
  const KING_DANGER_PENALTY = 5000; // trừ điểm lớn nếu nước đi khiến vua bị đe dọa (bỏ vua)
  const QUEEN_BLUNDER_PENALTY = 900; // trừ điểm nếu nước đi khiến hậu bị đe dọa mà không có lợi ích rõ ràng
  const ROOK_BLUNDER_PENALTY = 420; // trừ điểm nếu nước đi khiến xe bị đe dọa mà không có lợi ích rõ ràng
  const FREE_CAPTURE_BONUS = 130; //  cộng điểm nếu nước đi bắt được quân đối phương mà không bị đe dọa ngay sau đó
  const PROFITABLE_TRADE_BONUS = 90; // cộng điểm nếu nước đi bắt được quân có giá trị cao hơn quân đang di chuyển
  const DEVELOPMENT_BONUS = 30; // cộng điểm cho việc phát triển mã cờ (kỵ sĩ và tượng ra khỏi hàng đầu)
  const REPEATED_PIECE_PENALTY = 35; // trừ điểm nếu cùng một quân cờ di chuyển liên tiếp mà không có lý do chiến thuật rõ ràng
  const EARLY_ROOK_MOVE_PENALTY = 55; // trừ điểm nếu xe di chuyển ra khỏi hàng đầu quá sớm mà không có lý do chiến thuật rõ ràng
  const EARLY_QUEEN_MOVE_PENALTY = 45; // trừ điểm nếu hậu di chuyển ra khỏi hàng đầu quá sớm mà không có lý do chiến thuật rõ ràng
  const DEBUG_TURTLE_BOT = false; // đặt thành true để bật log gợi ý nước đi của bot

  // Bot lấy mọi helper từ context chung trong script chính. Guard này giúp báo lỗi sớm
  // nếu file bot được load trước khi script chuẩn bị xong Turtle1BotContext.
  function getContext() {
    if (!window.Turtle1BotContext) {
      throw new Error("Turtle 1 bot context is not ready.");
    }

    return window.Turtle1BotContext;
  }

  function boardArraySquare(row, col) {
    return "abcdefgh"[col] + (8 - row);
  }

  function isSquareAttackedBasic(square, byColor) {
    const ctx = getContext();
    return ctx.getAllTurtlePseudoMoves(byColor).some(function (move) {
      return move.to === square;
    });
  }

  function isKingUnderBasicThreat(color) {
    const ctx = getContext();
    const kingSquare = ctx.getKingSquare(color);
    return Boolean(kingSquare && isSquareAttackedBasic(kingSquare, ctx.oppositeColor(color)));
  }

  // Dùng thử một nước rồi phục hồi FEN ngay lập tức. Cách này cho bot nhìn hậu quả
  // của nước đi mà không làm bẩn ván thật, đặc biệt quan trọng khi chấm điểm an toàn.
  function applyTemporaryMove(move, callback) {
    const ctx = getContext();
    const game = ctx.game;
    const movingPiece = game.get(move.from);
    const capturedPiece = game.get(move.to);
    const fenBefore = game.fen();

    if (!movingPiece) {
      return null;
    }

    game.remove(move.from);

    if (capturedPiece) {
      game.remove(move.to);
    }

    game.put({ type: move.promotion || movingPiece.type, color: movingPiece.color }, move.to);

    try {
      return callback(movingPiece, capturedPiece);
    } finally {
      game.load(fenBefore);
    }
  }

  function doesMoveExposeKingToCapture(move, color) {
    const ctx = getContext();
    const result = applyTemporaryMove(move, function (movingPiece) {
      // Nếu chính Vua di chuyển thì kiểm tra ô đến; nếu quân khác đi thì kiểm tra Vua hiện tại.
      // Mục tiêu là chặn kiểu "đi quân khác rồi bỏ Vua cho đối thủ ăn".
      const kingSquare = movingPiece.type === "k" ? move.to : ctx.getKingSquare(color);
      return !kingSquare || isSquareAttackedBasic(kingSquare, ctx.oppositeColor(color));
    });

    return result === null ? true : result;
  }

  function findKingDefenseMoves(color) {
    const ctx = getContext();
    // Khi Vua đang nguy, chỉ giữ lại những nước không để Vua tiếp tục bị bắt.
    return ctx.getAllTurtlePseudoMoves(color).filter(function (move) {
      return !doesMoveExposeKingToCapture(move, color);
    });
  }

  function getKingSafetyScore(color) {
    const ctx = getContext();
    const kingSquare = ctx.getKingSquare(color);

    if (!kingSquare) {
      return -KING_DANGER_PENALTY;
    }

    // Điểm an toàn của Vua gồm hai phần: có đang bị đánh không và Vua còn bao nhiêu ô thoát.
    // Turtle 1 không tính sâu, nhưng ít nhất tránh tự nhốt Vua vào góc chết.
    let score = isSquareAttackedBasic(kingSquare, ctx.oppositeColor(color)) ? -KING_DANGER_PENALTY : 0;
    const kingMoves = ctx.getTurtlePseudoMovesFrom(kingSquare).filter(function (move) {
      return !doesMoveExposeKingToCapture(move, color);
    });

    score += Math.min(kingMoves.length, 4) * 12;
    return score;
  }

  function getAttackersOfSquare(square, byColor) {
    const ctx = getContext();
    return ctx.getAllTurtlePseudoMoves(byColor).filter(function (move) {
      return move.to === square;
    });
  }

  function findHighValuePiecesUnderAttack(color) {
    const ctx = getContext();
    const rows = ctx.game.board();
    const piecesUnderAttack = [];

    // Chỉ theo dõi Vua, Hậu, Xe để Turtle 1 biết xử lý các mối nguy lớn trước.
    // Mã/Tượng được để nhẹ hơn trong bot cấp này để hành vi vẫn "dễ thở".
    rows.forEach(function (row, rowIndex) {
      row.forEach(function (piece, colIndex) {
        if (!piece || piece.color !== color || piece.type !== "q" && piece.type !== "r" && piece.type !== "k") {
          return;
        }

        const square = boardArraySquare(rowIndex, colIndex);
        const attackers = getAttackersOfSquare(square, ctx.oppositeColor(color));

        if (attackers.length) {
          piecesUnderAttack.push({
            square: square,
            piece: piece,
            attackers: attackers
          });
        }
      });
    });

    return piecesUnderAttack;
  }

  function debugTurtleCandidates(label, scoredMoves) {
    if (!DEBUG_TURTLE_BOT) {
      return;
    }

    console.log(label, scoredMoves.slice(0, 5).map(function (item) {
      return item.move.from + "-" + item.move.to + ": " + item.score;
    }));
  }

  function getKingSafetyScoreAfterMove(move, color) {
    const result = applyTemporaryMove(move, function () {
      return getKingSafetyScore(color);
    });

    return result === null ? -KING_DANGER_PENALTY : result;
  }

  function moveLooksSafe(move) {
    const ctx = getContext();
    const result = applyTemporaryMove(move, function (movingPiece) {
      // "An toàn" ở đây chỉ là ô đến không bị đối thủ đánh ngay sau nước đi.
      // Đây là guard chống treo quân cơ bản, không phải phân tích chiến thuật nhiều lớp.
      return !isSquareAttackedBasic(move.to, ctx.oppositeColor(movingPiece.color));
    });

    return result === null ? false : result;
  }

  function countDevelopedMinorPieces(color) {
    const ctx = getContext();
    const homeRank = color === "w" ? "1" : "8";

    // Đếm Mã/Tượng đã rời ô xuất phát để bot biết đã đủ phát triển chưa.
    // Chỉ số này dùng để phạt Hậu ra sớm khi quân nhẹ còn nằm nhà.
    return ["b", "c", "f", "g"].reduce(function (count, file) {
      const piece = ctx.game.get(file + homeRank);
      return count + (!piece || piece.color !== color || piece.type !== "n" && piece.type !== "b" ? 1 : 0);
    }, 0);
  }

  function isBackRankRookMove(move, piece) {
    const homeRank = piece.color === "w" ? "1" : "8";
    return piece.type === "r" && move.from[1] === homeRank && move.to[1] === homeRank;
  }

  function centerBonus(square) {
    // Trung tâm d/e được thưởng cao hơn vì thường giúp quân linh hoạt hơn.
    // Vành cận trung tâm vẫn có điểm nhỏ để bot không chỉ lao thẳng vào một ô.
    if (["d4", "e4", "d5", "e5"].includes(square)) {
      return 8;
    }

    if (["c3", "d3", "e3", "f3", "c4", "f4", "c5", "f5", "c6", "d6", "e6", "f6"].includes(square)) {
      return 4;
    }

    return 0;
  }

  function scoreTurtle1PromotionTestMove(move) {
    const ctx = getContext();
    const game = ctx.game;
    const pieceValues = ctx.pieceValues;
    const attacker = game.get(move.from);

    if (!attacker) {
      return -KING_DANGER_PENALTY;
    }

    const targetValue = pieceValues[move.captured] || 0;
    const attackerValue = pieceValues[attacker.type] || 0;
    const opponentColor = ctx.oppositeColor(attacker.color);
    const targetDefended = move.captured ? isSquareAttackedBasic(move.to, opponentColor) : false;
    const safeAfterMove = moveLooksSafe(move);
    const minorPiecesDeveloped = countDevelopedMinorPieces(attacker.color);
    const exposesKing = doesMoveExposeKingToCapture(move, attacker.color);
    const kingInDanger = isKingUnderBasicThreat(attacker.color);
    const kingSafetyAfter = getKingSafetyScoreAfterMove(move, attacker.color);
    const highValueThreats = findHighValuePiecesUnderAttack(attacker.color);
    const lastBotMove = ctx.getLastBotMove();
    let score = centerBonus(move.to);

    // Trong biến thể Turtle cũ, bắt Vua được xem là mục tiêu tối thượng.
    // Gặp nước này thì khỏi cần so sánh các điểm nhỏ phía sau.
    if (move.captured === "k") {
      return KING_CAPTURE_SCORE;
    }

    // Luật an toàn Vua luôn đè lên các lợi ích vật chất.
    if (exposesKing) {
      score -= KING_DANGER_PENALTY;
    }

    // Nếu đang bị đe dọa mà nước này không làm lộ Vua, thưởng mạnh để bot ưu tiên thoát nạn.
    if (kingInDanger && !exposesKing) {
      score += 600;
    }

    score += kingSafetyAfter;

    // Nếu Hậu/Xe/Vua đang bị đánh, bot thưởng cho hai cách xử lý dễ hiểu:
    // tự chạy quân bị đánh, hoặc bắt lại quân đang tấn công.
    highValueThreats.forEach(function (threat) {
      const threatenedValue = pieceValues[threat.piece.type] || 0;
      const isMovingThreatenedPiece = move.from === threat.square;
      const capturesAttacker = threat.attackers.some(function (attackerMove) {
        return move.to === attackerMove.from;
      });

      if (isMovingThreatenedPiece && safeAfterMove) {
        score += 70 + threatenedValue * 20;
      }

      if (capturesAttacker && safeAfterMove) {
        score += 90 + threatenedValue * 16;
      }

      if (!isMovingThreatenedPiece && !capturesAttacker && threat.piece.type === "q") {
        // Bỏ mặc Hậu đang bị đánh là lỗi nặng, nên trừ thêm dù nước khác nhìn có vẻ hay.
        score -= 80;
      }
    });

    // Bắt quân miễn phí hoặc bắt xong vẫn an toàn thì cộng nhiều hơn bắt quân bị canh.
    if (move.captured && (!targetDefended || safeAfterMove)) {
      score += FREE_CAPTURE_BONUS + targetValue * 22;
    }

    // Bắt Xe/Hậu là tình huống lớn, nên có thưởng riêng để bot không bỏ lỡ vật chất rõ ràng.
    if (move.captured && targetValue >= pieceValues.r && (!targetDefended || safeAfterMove)) {
      score += 260 + targetValue * 25;
    }

    // Trao đổi có lời: quân nhỏ ăn quân lớn thì bot nên thích hơn ăn ngang giá.
    if (move.captured && targetValue > attackerValue) {
      score += PROFITABLE_TRADE_BONUS + (targetValue - attackerValue) * 18;
    }

    // Nếu bắt quân nhưng bị ăn lại bởi quân rẻ hơn/đang canh ô đến, giảm điểm để tránh ham ăn.
    if (move.captured && targetDefended && !safeAfterMove) {
      score -= 70 + attackerValue * 18;
    }

    if (attacker.type === "n" || attacker.type === "b") {
      const homeRank = attacker.color === "w" ? "1" : "8";

      if (move.from[1] === homeRank) {
        // Khuyến khích Mã/Tượng rời hàng đầu để học nguyên tắc khai cuộc cơ bản.
        score += DEVELOPMENT_BONUS;
      }
    }

    if (attacker.type === "q" && !move.captured && minorPiecesDeveloped < 2) {
      score -= EARLY_QUEEN_MOVE_PENALTY;
    }

    if (isBackRankRookMove(move, attacker) && !move.captured) {
      score -= EARLY_ROOK_MOVE_PENALTY;
    }

    if (!safeAfterMove) {
      // Phạt chung cho mọi quân nếu đi tới ô bị đánh; phạt riêng cho Hậu/Xe ở dưới sẽ nặng hơn.
      score -= 25 + attackerValue * 8;
    }

    if (attacker.type === "q" && !safeAfterMove) {
      score -= QUEEN_BLUNDER_PENALTY;
    }

    if (attacker.type === "r" && !safeAfterMove) {
      score -= ROOK_BLUNDER_PENALTY;
    }

    if (attacker.type === "k" && !safeAfterMove) {
      score -= KING_DANGER_PENALTY;
    }

    if (lastBotMove && lastBotMove.piece === attacker.type && lastBotMove.to === move.from && !move.captured) {
      // Tránh kéo cùng một quân đi tới đi lui khi chưa có chiến thuật rõ ràng.
      score -= REPEATED_PIECE_PENALTY;
    }

    if (lastBotMove && lastBotMove.from === move.to && lastBotMove.to === move.from) {
      // Trường hợp quay đúng về ô cũ bị phạt gấp đôi để giảm lặp ván nhàm chán.
      score -= REPEATED_PIECE_PENALTY * 2;
    }

    return score;
  }

  function chooseTurtle1NewbornBotMove() {
    const ctx = getContext();
    const game = ctx.game;
    const moves = ctx.getAllTurtlePseudoMoves(game.turn());

    if (!moves.length) {
      return null;
    }

    const kingCapture = moves.find(function (move) {
      return move.captured === "k";
    });

    if (kingCapture) {
      // Bot sơ sinh vẫn phải biết chốt mục tiêu rõ ràng nhất: thấy Vua thì bắt.
      return kingCapture;
    }

    if (isKingUnderBasicThreat(game.turn())) {
      const defenseMoves = findKingDefenseMoves(game.turn());

      if (defenseMoves.length) {
        // Khi Vua bị đe dọa, chỉ chọn trong nhóm nước phòng thủ rồi mới chấm điểm.
        return defenseMoves.map(function (move) {
          return {
            move: move,
            score: scoreTurtle1PromotionTestMove(move)
          };
        }).sort(function (a, b) {
          return b.score - a.score;
        })[0].move;
      }
    }

    const scoredMoves = moves.map(function (move) {
      const piece = game.get(move.from);
      const targetValue = ctx.pieceValues[move.captured] || 0;
      const safe = moveLooksSafe(move);
      const exposesKing = doesMoveExposeKingToCapture(move, piece.color);
      let score = centerBonus(move.to);

      // Turtle 1 sơ sinh dùng bảng điểm rút gọn: thích bắt quân an toàn,
      // né treo Hậu/Xe, và ưu tiên phát triển quân nhẹ.
      if (move.captured && safe) {
        score += FREE_CAPTURE_BONUS + targetValue * 15;
      } else if (move.captured) {
        score += targetValue * 8;
      }

      if (exposesKing) {
        score -= KING_DANGER_PENALTY / 2;
      }

      if (piece.type === "q" && !safe) {
        score -= QUEEN_BLUNDER_PENALTY / 2;
      }

      if (piece.type === "r" && !safe) {
        score -= ROOK_BLUNDER_PENALTY / 2;
      }

      if ((piece.type === "n" || piece.type === "b") && move.from[1] === (piece.color === "w" ? "1" : "8")) {
        score += DEVELOPMENT_BONUS;
      }

      return {
        move: move,
        score: score
      };
    });

    scoredMoves.sort(function (a, b) {
      return b.score - a.score;
    });

    debugTurtleCandidates("Turtle newborn candidates", scoredMoves);
    return scoredMoves[0].move;
  }

  function chooseTurtle1PromotionTestBotMove() {
    const ctx = getContext();
    const game = ctx.game;
    const moves = ctx.getAllTurtlePseudoMoves(game.turn());

    if (!moves.length) {
      return null;
    }

    const kingCapture = moves.find(function (move) {
      return move.captured === "k";
    });

    if (kingCapture) {
      return kingCapture;
    }

    if (isKingUnderBasicThreat(game.turn())) {
      const defenseMoves = findKingDefenseMoves(game.turn());

      if (defenseMoves.length) {
        const scoredDefenseMoves = defenseMoves.map(function (move) {
          return {
            move: move,
            score: scoreTurtle1PromotionTestMove(move)
          };
        }).sort(function (a, b) {
          return b.score - a.score;
        });

        debugTurtleCandidates("Turtle promotion defense candidates", scoredDefenseMoves);
        return scoredDefenseMoves[0].move;
      }
    }

    const scoredMoves = moves.map(function (move) {
      return {
        move: move,
        score: scoreTurtle1PromotionTestMove(move)
      };
    });

    scoredMoves.sort(function (a, b) {
      return b.score - a.score;
    });

    debugTurtleCandidates("Turtle promotion candidates", scoredMoves);
    const bestScore = scoredMoves[0].score;

    const mustTake = scoredMoves.find(function (item) {
      return item.move.captured && (ctx.pieceValues[item.move.captured] || 0) >= ctx.pieceValues.r && item.score >= 300;
    });

    if (mustTake) {
      // Nếu có nước ăn Xe/Hậu đủ an toàn, chọn luôn để bot không bỏ lỡ bài học chiến thuật lớn.
      return mustTake.move;
    }

    if (bestScore >= 220) {
      // Điểm quá vượt trội thì không cần random, tránh làm bot né nước tốt rõ ràng.
      return scoredMoves[0].move;
    }

    // Khi các nước tốt gần ngang nhau, chọn ngẫu nhiên trong nhóm rất hẹp để ván bớt lặp.
    const candidates = scoredMoves.slice(0, 2).filter(function (item) {
      return item.score >= bestScore - 12;
    });

    return candidates[Math.floor(Math.random() * candidates.length)].move;
  }

  function chooseTurtle1StandardBotMove() {
    return chooseTurtle1PromotionTestBotMove();
  }

  function chooseTurtle1BotMove(kind) {
    return kind === "newborn" ? chooseTurtle1NewbornBotMove() : chooseTurtle1PromotionTestBotMove();
  }

  window.isSquareAttackedBasic = isSquareAttackedBasic;
  window.isKingUnderBasicThreat = isKingUnderBasicThreat;
  window.getKingSafetyScore = getKingSafetyScore;
  window.doesMoveExposeKingToCapture = doesMoveExposeKingToCapture;
  window.findKingDefenseMoves = findKingDefenseMoves;
  window.scoreTurtle1PromotionTestMove = scoreTurtle1PromotionTestMove;
  window.chooseTurtle1BotMove = chooseTurtle1BotMove;
  window.chooseTurtle1NewbornBotMove = chooseTurtle1NewbornBotMove;
  window.chooseTurtle1PromotionTestBotMove = chooseTurtle1PromotionTestBotMove;
  window.chooseTurtle1StandardBotMove = chooseTurtle1StandardBotMove;
})();
