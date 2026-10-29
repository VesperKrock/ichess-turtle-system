(function () {
  "use strict";

  const DEBUG_BEE1_BOT = false;

  const PIECE_VALUES = {
    p: 100,
    n: 320,
    b: 330,
    r: 500,
    q: 900,
    k: 0
  };

  const CENTER = ["d4", "e4", "d5", "e5"];
  const EXTENDED_CENTER = ["c3", "d3", "e3", "f3", "c4", "f4", "c5", "d6", "e6", "f6"];
  const OPENING_CENTER_PAWNS = ["e5", "d5", "c5", "e6", "d6"];
  const EARLY_KNIGHT_SQUARES = {
    w: ["e5", "g5", "d5", "a4"],
    b: ["e4", "g4", "d4", "a5"]
  };

  const WEAKNESS_TYPES = {
    KING_WEAKNESS: "KING_WEAKNESS",
    UNDEFENDED_PIECE: "UNDEFENDED_PIECE",
    LOW_VALUE_ATTACKS_HIGH_VALUE: "LOW_VALUE_ATTACKS_HIGH_VALUE",
    ATTACKERS_MORE_THAN_DEFENDERS: "ATTACKERS_MORE_THAN_DEFENDERS",
    ATTACKERS_EQUAL_DEFENDERS: "ATTACKERS_EQUAL_DEFENDERS",
    HANGING_MAJOR_PIECE: "HANGING_MAJOR_PIECE",
    HANGING_MINOR_PIECE: "HANGING_MINOR_PIECE",
    POTENTIAL_WEAKNESS: "POTENTIAL_WEAKNESS"
  };

  const OPENING_BOOK = {
    "": ["e4", "d4", "Nf3"],
    e4: ["e5", "d5", "c5", "e6"],
    d4: ["d5", "Nf6", "e6"],
    "e4 d5 exd5": ["Qxd5", "Nf6", "e6"],
    "e4 e5": ["Nf3", "Nc3"],
    "e4 e5 Nf3": ["Nc6", "Nf6"],
    "e4 e5 Nf3 Nc6": ["Bc4", "Bb5", "d4"],
    "e4 e5 Nf3 Nc6 Bc4": ["Bc5", "Nf6", "Be7"],
    "e4 e5 Nf3 Nc6 Bc4 Bc5": ["c3", "d3", "O-O"],
    "e4 e5 Nf3 Nc6 Bb5": ["a6", "Nf6", "d6"],
    "e4 Nc6 d4 Nf6 e5": ["Nd5", "Ng8", "d6"],
    h3: ["e5", "d5"],
    a3: ["e5", "d5"],
    f3: ["d5", "e5"],
    a4: ["e5", "d5"]
  };

  function getContext() {
    if (!window.Bee1BotContext || !window.Bee1BotContext.game) {
      throw new Error("Bee 1 bot context is not ready.");
    }

    return window.Bee1BotContext;
  }

  function debugLog(label, payload) {
    if (DEBUG_BEE1_BOT) {
      console.log("[Bee1]", label, payload || "");
    }
  }

  function oppositeColor(color) {
    return color === "w" ? "b" : "w";
  }

  function getPieceValue(pieceOrType) {
    if (!pieceOrType) {
      return 0;
    }

    return PIECE_VALUES[typeof pieceOrType === "string" ? pieceOrType : pieceOrType.type] || 0;
  }

  let activeBee1VisionCache = null;

  function getBee1Root() {
    if (typeof window !== "undefined") {
      return window;
    }

    if (typeof self !== "undefined") {
      return self;
    }

    return typeof globalThis !== "undefined" ? globalThis : {};
  }

  function getBee1Vision() {
    const root = getBee1Root();
    return root && root.BeeVision ? root.BeeVision : null;
  }

  function evaluateBee1PinShieldExposure(game, move, color) {
    const vision = getBee1Vision();
    if (vision && typeof vision.evaluateMoveExposesValuableBehindShield === "function") {
      return vision.evaluateMoveExposesValuableBehindShield(game, move, color);
    }

    return { exposes: false, penalty: 0 };
  }

  function isSevereBee1PinShieldExposure(exposure) {
    if (!exposure || !exposure.exposes) {
      return false;
    }

    return exposure.hardReject === true || ["k", "q", "r"].includes(exposure.valuablePiece) || (exposure.penalty || 0) >= 750;
  }

  function createBee1VisionCache(game) {
    return {
      fen: game && typeof game.fen === "function" ? game.fen() : "",
      squareAttackers: new Map(),
      squareDefenders: new Map(),
      lineAttackers: new Map(),
      knightAttackers: new Map(),
      pawnAttackers: new Map(),
      kingAttackers: new Map(),
      directOutcomes: new Map(),
      tacticGeometry: new Map(),
      activeTactics: new Map(),
      tacticRisks: new Map(),
      repetitionState: null,
      history: null,
      stats: {
        hits: 0,
        misses: 0
      }
    };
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

  function squareFromCoords(file, rank) {
    return "abcdefgh"[file] + rank;
  }

  function isInsideBoard(file, rank) {
    return file >= 0 && file < 8 && rank >= 1 && rank <= 8;
  }

  function getPieces(game, color) {
    const pieces = [];

    game.board().forEach(function (row, rowIndex) {
      row.forEach(function (piece, colIndex) {
        if (piece && (!color || piece.color === color)) {
          pieces.push({
            square: boardArraySquare(rowIndex, colIndex),
            piece: piece
          });
        }
      });
    });

    return pieces;
  }

  function getKingSquare(game, color) {
    const king = getPieces(game, color).find(function (item) {
      return item.piece.type === "k";
    });

    return king ? king.square : null;
  }

  function getMaterial(game, color) {
    return getPieces(game, color).reduce(function (total, item) {
      return total + getPieceValue(item.piece);
    }, 0);
  }

  function getMaterialBalance(game, color) {
    return getMaterial(game, color) - getMaterial(game, oppositeColor(color));
  }

  function isPathClear(game, fromCoords, toCoords, fileStep, rankStep) {
    let file = fromCoords.file + fileStep;
    let rank = fromCoords.rank + rankStep;

    while (file !== toCoords.file || rank !== toCoords.rank) {
      if (game.get(squareFromCoords(file, rank))) {
        return false;
      }

      file += fileStep;
      rank += rankStep;
    }

    return true;
  }

  function doesPieceAttackSquare(game, from, targetSquare) {
    const piece = game.get(from);

    if (!piece || from === targetSquare) {
      return false;
    }

    const fromCoords = coordsFromSquare(from);
    const targetCoords = coordsFromSquare(targetSquare);
    const fileDelta = targetCoords.file - fromCoords.file;
    const rankDelta = targetCoords.rank - fromCoords.rank;
    const absFile = Math.abs(fileDelta);
    const absRank = Math.abs(rankDelta);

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
      return absFile === absRank && isPathClear(game, fromCoords, targetCoords, Math.sign(fileDelta), Math.sign(rankDelta));
    }

    if (piece.type === "r") {
      return (fileDelta === 0 || rankDelta === 0) && isPathClear(game, fromCoords, targetCoords, Math.sign(fileDelta), Math.sign(rankDelta));
    }

    if (piece.type === "q") {
      const straight = fileDelta === 0 || rankDelta === 0;
      const diagonal = absFile === absRank;
      return (straight || diagonal) && isPathClear(game, fromCoords, targetCoords, Math.sign(fileDelta), Math.sign(rankDelta));
    }

    return false;
  }

  function getAttackersOfSquare(game, square, byColor) {
    const vision = getBee1Vision();
    if (vision && typeof vision.getSquareAttackers === "function") {
      return vision.getSquareAttackers(game, square, byColor, activeBee1VisionCache).map(function (attacker) {
        return {
          square: attacker.square,
          piece: attacker.piece
        };
      });
    }

    return getPieces(game, byColor).filter(function (item) {
      return doesPieceAttackSquare(game, item.square, square);
    });
  }

  function getDefendersOfSquare(game, square, color) {
    const vision = getBee1Vision();
    if (vision && typeof vision.getSquareDefenders === "function") {
      return vision.getSquareDefenders(game, square, color, activeBee1VisionCache).map(function (defender) {
        return {
          square: defender.square,
          piece: defender.piece
        };
      }).filter(function (item) {
        return item.square !== square;
      });
    }

    return getAttackersOfSquare(game, square, color).filter(function (item) {
      return item.square !== square;
    });
  }

  function isSquareAttackedByColor(game, square, color) {
    return getAttackersOfSquare(game, square, color).length > 0;
  }

  function isMateMove(move) {
    return typeof move.san === "string" && move.san.indexOf("#") !== -1;
  }

  function isCheckMove(move) {
    return typeof move.san === "string" && move.san.indexOf("+") !== -1;
  }

  function isCastlingMove(move) {
    return typeof move.flags === "string" && (move.flags.indexOf("k") !== -1 || move.flags.indexOf("q") !== -1);
  }

  function isDevelopingMove(move, color) {
    const homeRank = color === "w" ? "1" : "8";
    return (move.piece === "n" || move.piece === "b") && move.from[1] === homeRank;
  }

  function hasCastled(game, color) {
    const kingSquare = getKingSquare(game, color);
    return color === "w" ? kingSquare === "g1" || kingSquare === "c1" : kingSquare === "g8" || kingSquare === "c8";
  }

  // Chỉ dùng trong một quyết định và tại đúng thế gốc; vị trí mô phỏng đọc riêng.
  function getBee1History(game) {
    const cache = activeBee1VisionCache;
    if (!cache || cache.fen !== game.fen()) { return game.history(); }
    if (!cache.history) { cache.history = game.history(); }
    return cache.history;
  }

  function detectGamePhase(game) {
    const historyLength = getBee1History(game).length;
    const totalMaterial = getMaterial(game, "w") + getMaterial(game, "b");
    const queens = getPieces(game).filter(function (item) {
      return item.piece.type === "q";
    }).length;

    if (historyLength < 18 && totalMaterial > 6000) {
      return "opening";
    }

    if (totalMaterial <= 3900 || historyLength >= 54 && queens < 2) {
      return "endgame";
    }

    return "middlegame";
  }

  function detectBee1Phase(gameArg) {
    return detectGamePhase(gameArg || getContext().game);
  }

  function isEarlyGameForDiscipline(game) {
    return getBee1History(game).length < 24 && getMaterial(game, "w") + getMaterial(game, "b") > 5600;
  }

  function getHistoryKey(game) {
    return getBee1History(game).join(" ");
  }

  function addWeakness(weaknesses, square, piece, weaknessType, priority, attackers, defenders, severity) {
    const attackerValues = attackers.map(function (attacker) {
      return getPieceValue(attacker.piece);
    });

    weaknesses.push({
      square: square,
      piece: piece,
      weaknessType: weaknessType,
      priority: priority,
      attackers: attackers,
      defenders: defenders,
      attackerCount: attackers.length,
      defenderCount: defenders.length,
      weakestAttackerValue: attackerValues.length ? Math.min.apply(null, attackerValues) : 0,
      pieceValue: getPieceValue(piece),
      severity: severity
    });
  }

  function createWeaknessMap(game, color) {
    const enemy = oppositeColor(color);
    const weaknesses = [];
    const kingSquare = getKingSquare(game, color);

    if (kingSquare) {
      const kingAttackers = getAttackersOfSquare(game, kingSquare, enemy);
      let kingSeverity = kingAttackers.length * 260;
      const kingCoords = coordsFromSquare(kingSquare);

      [-1, 0, 1].forEach(function (fileOffset) {
        [-1, 0, 1].forEach(function (rankOffset) {
          if (fileOffset === 0 && rankOffset === 0) {
            return;
          }

          const file = kingCoords.file + fileOffset;
          const rank = kingCoords.rank + rankOffset;

          if (isInsideBoard(file, rank) && isSquareAttackedByColor(game, squareFromCoords(file, rank), enemy)) {
            kingSeverity += 34;
          }
        });
      });

      if (kingSeverity > 0) {
        addWeakness(weaknesses, kingSquare, { color: color, type: "k" }, WEAKNESS_TYPES.KING_WEAKNESS, 1, kingAttackers, getDefendersOfSquare(game, kingSquare, color), kingSeverity);
      }
    }

    getPieces(game, color).forEach(function (item) {
      if (item.piece.type === "k") {
        return;
      }

      const attackers = getAttackersOfSquare(game, item.square, enemy);
      const defenders = getDefendersOfSquare(game, item.square, color);
      const value = getPieceValue(item.piece);
      const weakestAttackerValue = attackers.length ? Math.min.apply(null, attackers.map(function (attacker) {
        return getPieceValue(attacker.piece);
      })) : 0;

      if (!defenders.length) {
        addWeakness(weaknesses, item.square, item.piece, WEAKNESS_TYPES.UNDEFENDED_PIECE, value >= 500 ? 2 : 4, attackers, defenders, attackers.length ? value * 0.95 + 120 : value * 0.12);
      }

      if (attackers.length && !defenders.length && value >= 500) {
        addWeakness(weaknesses, item.square, item.piece, WEAKNESS_TYPES.HANGING_MAJOR_PIECE, 2, attackers, defenders, value * 1.25 + 240);
      }

      if (attackers.length && !defenders.length && value >= 300 && value < 500) {
        addWeakness(weaknesses, item.square, item.piece, WEAKNESS_TYPES.HANGING_MINOR_PIECE, 3, attackers, defenders, value * 1.05 + 160);
      }

      if (attackers.length && weakestAttackerValue > 0 && weakestAttackerValue < value) {
        addWeakness(weaknesses, item.square, item.piece, WEAKNESS_TYPES.LOW_VALUE_ATTACKS_HIGH_VALUE, value >= 500 ? 2 : 3, attackers, defenders, value - weakestAttackerValue + 120);
      }

      if (attackers.length > defenders.length) {
        addWeakness(weaknesses, item.square, item.piece, WEAKNESS_TYPES.ATTACKERS_MORE_THAN_DEFENDERS, value >= 500 ? 2 : 3, value ? attackers : [], defenders, value * 0.72 + (attackers.length - defenders.length) * 85);
      } else if (attackers.length && attackers.length === defenders.length) {
        addWeakness(weaknesses, item.square, item.piece, WEAKNESS_TYPES.ATTACKERS_EQUAL_DEFENDERS, 6, attackers, defenders, value * 0.18 + 35);
      } else if (!attackers.length && !defenders.length && value >= 300) {
        addWeakness(weaknesses, item.square, item.piece, WEAKNESS_TYPES.POTENTIAL_WEAKNESS, 7, attackers, defenders, value * 0.08);
      }
    });

    return weaknesses.sort(function (a, b) {
      return b.severity - a.severity || a.priority - b.priority;
    });
  }

  function evaluateOwnWeakness(game, color) {
    return createWeaknessMap(game, color).reduce(function (total, weakness) {
      return total + weakness.severity;
    }, 0);
  }

  function evaluateOpponentWeakness(game, color) {
    return createWeaknessMap(game, oppositeColor(color)).reduce(function (total, weakness) {
      return total + weakness.severity * (weakness.pieceValue >= 300 ? 0.55 : 0.18);
    }, 0);
  }

  function findLegalCapturesToSquare(game, square) {
    return game.moves({ verbose: true }).filter(function (candidate) {
      return candidate.to === square && Boolean(candidate.captured);
    }).sort(function (a, b) {
      const valueDiff = getPieceValue(a.piece) - getPieceValue(b.piece);
      if (valueDiff) {
        return valueDiff;
      }

      return getMoveSortKey(a) < getMoveSortKey(b) ? -1 : 1;
    });
  }

  function getMoveSortKey(move) {
    return [move && move.from || "", move && move.to || "", move && move.promotion || "", move && move.san || ""].join("|");
  }

  function evaluateSimpleExchangeAfterMove(game, move, color) {
    if (!move) {
      return {
        safe: false,
        score: -99999,
        reason: "NO_MOVE"
      };
    }

    if (isMateMove(move)) {
      return {
        safe: true,
        score: 99999,
        reason: "CHECKMATE"
      };
    }

    const outcome = evaluateBee1DirectOutcome(game, move, color);
    return {
      safe: outcome.exchangeScore >= -40,
      score: outcome.exchangeScore,
      reason: outcome.exchangeScore >= -40 ? "EXCHANGE_OK" : "OPPONENT_RECAPTURE"
    };
  }

  // Chỉ xét kết thúc ván và bắt/bắt lại hợp lệ, không tìm kiếm tổ hợp.
  // Cache chỉ dùng tại đúng FEN gốc, không dùng nhầm ở các vị trí move()/undo().
  function getBee1RepetitionState(game) {
    const cache = activeBee1VisionCache && activeBee1VisionCache.fen === game.fen()
      ? activeBee1VisionCache : null;
    if (cache && cache.repetitionState) { return cache.repetitionState; }
    const counts = new Map(), replyTargets = new Set(), undone = [];
    const reversible = Number(game.fen().split(" ")[4]) || 0;
    let repeated = false;
    try {
      while (true) {
        // Cùng bốn trường FEN với chess.js hiện tại, gồm quyền nhập thành và EP.
        const key = game.fen().split(" ").slice(0, 4).join(" ");
        const count = (counts.get(key) || 0) + 1;
        counts.set(key, count);
        if (count >= 2) {
          repeated = true;
          getPieces(game, oppositeColor(game.turn())).forEach(function (item) {
            replyTargets.add(game.turn() + "|" + item.piece.type + "|" + item.square);
          });
        }
        if (undone.length >= reversible) { break; }
        const move = game.undo();
        if (!move) { break; }
        undone.push(move);
      }
    } finally {
      while (undone.length) {
        const move = undone.pop();
        game.move({ from: move.from, to: move.to, promotion: move.promotion || "q" });
      }
    }
    const state = { counts: counts, repeated: repeated, replyTargets: replyTargets };
    if (cache) { cache.repetitionState = state; }
    return state;
  }

  // Tiếp tục riêng chuỗi đổi quân trên cùng ô bằng quân ăn hợp lệ rẻ nhất.
  // Mỗi bên có thể dừng đổi; không coi quân vừa bắt lại là lợi ích đã giữ được.
  // Không xét nước yên hay tổ hợp khác ô; mỗi lần ăn giảm số quân trên bàn.
  function getBee1SettledExchangeBalance(game, square, color) {
    const balances = [getMaterialBalance(game, color)];
    const firstColor = game.turn();
    let appliedCount = 0;
    try {
      while (!game.game_over()) {
        if (!getAttackersOfSquare(game, square, game.turn()).length) { break; }
        const capture = findLegalCapturesToSquare(game, square)[0];
        if (!capture) { break; }
        game.move(capture);
        appliedCount++;
        balances.push(getMaterialBalance(game, color));
      }
    } finally {
      while (appliedCount > 0) { game.undo(); appliedCount--; }
    }
    let balance = balances[balances.length - 1];
    for (let index = balances.length - 2; index >= 0; index--) {
      const turn = index % 2 === 0 ? firstColor : oppositeColor(firstColor);
      balance = turn === color ? Math.max(balances[index], balance) : Math.min(balances[index], balance);
    }
    return balance;
  }

  function evaluateBee1DirectOutcome(game, move, color) {
    const cache = activeBee1VisionCache && activeBee1VisionCache.fen === game.fen()
      ? activeBee1VisionCache.directOutcomes : null;
    const key = color + "|" + getMoveSortKey(move);
    if (cache && cache.has(key)) {
      return cache.get(key);
    }
    const before = getMaterialBalance(game, color);
    const repetitions = before > 0 && move.piece !== "p" && !move.captured && Number(game.fen().split(" ")[4]) >= 6
      ? getBee1RepetitionState(game) : null;
    const applied = game.move({ from: move.from, to: move.to, promotion: move.promotion || "q" });
    if (!applied) {
      return { isMate: false, isDraw: false, allowsMate: true, beforeBalance: before,
        afterBalance: before, worstBalance: before - 99999, exchangeScore: -99999 };
    }
    let outcome;
    try {
      const after = getMaterialBalance(game, color);
      const mate = game.in_checkmate();
      const draw = !mate && game.in_draw();
      outcome = { isMate: mate, isDraw: draw, allowsMate: false, allowsRepetitionDraw: false, beforeBalance: before,
        afterBalance: after, worstBalance: after, exchangeScore: after - before };
      if (!mate && !draw) {
        const replies = game.moves({ verbose: true });
        outcome.allowsMate = replies.some(isMateMove);
        if (repetitions && repetitions.repeated) {
          for (const reply of replies) {
            if (reply.piece === "p" || reply.captured) { continue; }
            // Muốn về thế cũ, quân trả lời phải đến đúng ô từng có cùng loại quân đó.
            if (!repetitions.replyTargets.has(color + "|" + reply.piece + "|" + reply.to)) { continue; }
            game.move(reply);
            try {
              const key = game.fen().split(" ").slice(0, 4).join(" ");
              if ((repetitions.counts.get(key) || 0) >= 2) { outcome.allowsRepetitionDraw = true; }
            } finally { game.undo(); }
            if (outcome.allowsRepetitionDraw) { break; }
          }
        }
        replies.filter(function (reply) { return Boolean(reply.captured); }).forEach(function (reply) {
          game.move(reply);
          let net;
          try {
            net = getMaterialBalance(game, color);
            // Bắt lại cùng ô là kiểm tra trao đổi đơn giản; không giả định có bắt lại
            // chỉ vì đếm được quân bảo vệ. Phong cấp được tính bằng quân thực trên bàn.
            if (reply.to === move.to || net < before) {
              findLegalCapturesToSquare(game, reply.to).forEach(function (recapture) {
                game.move(recapture);
                try { net = Math.max(net, getBee1SettledExchangeBalance(game, reply.to, color)); }
                finally { game.undo(); }
              });
            }
          } finally {
            game.undo();
          }
          outcome.worstBalance = Math.min(outcome.worstBalance, net);
          if (reply.to === move.to) {
            outcome.exchangeScore = Math.min(outcome.exchangeScore, net - before);
          }
        });
      }
    } finally {
      game.undo();
    }
    if (cache) {
      cache.set(key, outcome);
    }
    return outcome;
  }

  function getStaticExchangeScore(game, move, color) {
    if (!move.captured) {
      return 0;
    }

    return evaluateSimpleExchangeAfterMove(game, move, color).score;
  }

  function isSafeDestinationAfterMove(game, move, color) {
    return evaluateSimpleExchangeAfterMove(game, move, color).safe;
  }

  function isBadExchange(game, move, color) {
    return move.captured && getStaticExchangeScore(game, move, color) < -40;
  }

  function isSafeCapture(game, move, color) {
    if (!move) {
      return false;
    }

    const exchange = evaluateSimpleExchangeAfterMove(game, move, color);
    return Boolean(move.captured) && exchange.score >= -40 && exchange.safe;
  }

  function getSafeMaterialCapturePriority(game, move, color) {
    if (!move.captured || !isSafeCapture(game, move, color)) {
      return 0;
    }

    const capturedValue = getPieceValue(move.captured);
    const movingValue = getPieceValue(move.piece);
    const targetDefenders = getDefendersOfSquare(game, move.to, oppositeColor(color)).length;
    const staticExchangeScore = getStaticExchangeScore(game, move, color);
    let priority = capturedValue * 10 + staticExchangeScore * 2;

    if (!targetDefenders) {
      priority += capturedValue >= 300 ? capturedValue * 7 : capturedValue * 2;
    }

    if (capturedValue >= 900) {
      priority += 12000;
    } else if (capturedValue >= 500) {
      priority += 6500;
    } else if (capturedValue >= 300) {
      priority += 3600;
    }

    if (capturedValue > movingValue) {
      priority += capturedValue - movingValue;
    }

    return priority;
  }

  function isPieceHanging(game, square) {
    const piece = game.get(square);

    if (!piece || piece.type === "k") {
      return false;
    }

    return getAttackersOfSquare(game, square, oppositeColor(piece.color)).length > 0 && getDefendersOfSquare(game, square, piece.color).length === 0;
  }

  function doesMoveLoseMaterial(game, move, color) {
    if (isMateMove(move)) {
      return false;
    }

    const outcome = evaluateBee1DirectOutcome(game, move, color);
    return !outcome.isDraw && outcome.worstBalance < outcome.beforeBalance - 40;
  }

  function isSafeDestinationAfterAlreadyMoved(game, square, color) {
    const piece = game.get(square);

    if (!piece || piece.color !== color || piece.type === "k") {
      return true;
    }

    const attackers = findLegalCapturesToSquare(game, square);
    const defenders = getDefendersOfSquare(game, square, color);
    const value = getPieceValue(piece);

    return !(attackers.length > defenders.length || attackers.some(function (attacker) {
      return getPieceValue(attacker.piece) + 80 < value && !defenders.length;
    }));
  }

  function isKickableByPawnAfterMove(game, move, color) {
    if (!["n", "b", "r", "q"].includes(move.piece) || isMateMove(move)) {
      return false;
    }

    game.move({
      from: move.from,
      to: move.to,
      promotion: move.promotion || "q"
    });

    const movedPiece = game.get(move.to);
    const kickable = movedPiece && movedPiece.color === color && getAttackersOfSquare(game, move.to, oppositeColor(color)).some(function (attacker) {
      return attacker.piece.type === "p" && getPieceValue(attacker.piece) + 80 < getPieceValue(movedPiece);
    });

    game.undo();
    return Boolean(kickable);
  }

  function isEarlyKnightOccupation(game, move, color) {
    if (detectGamePhase(game) !== "opening" || move.piece !== "n" || move.captured || isMateMove(move)) {
      return false;
    }

    return EARLY_KNIGHT_SQUARES[color].includes(move.to);
  }

  function detectMaterialEmergency(game, color) {
    const items = createWeaknessMap(game, color).filter(function (weakness) {
      if (weakness.pieceValue < 300) {
        return false;
      }

      if (weakness.weaknessType === WEAKNESS_TYPES.HANGING_MAJOR_PIECE || weakness.weaknessType === WEAKNESS_TYPES.HANGING_MINOR_PIECE) {
        return true;
      }

      if (weakness.weakestAttackerValue && weakness.weakestAttackerValue + 80 < weakness.pieceValue) {
        return true;
      }

      return weakness.attackerCount > weakness.defenderCount;
    }).map(function (weakness) {
      const estimatedLoss = Math.max(0, weakness.pieceValue - (weakness.weakestAttackerValue || 0));
      let reason = "MATERIAL_WEAKNESS";

      if (weakness.pieceValue >= 900 && weakness.weakestAttackerValue && weakness.weakestAttackerValue < weakness.pieceValue) {
        reason = "QUEEN_ATTACKED_BY_CHEAPER_PIECE";
      } else if (weakness.pieceValue >= 500 && weakness.weakestAttackerValue && weakness.weakestAttackerValue < weakness.pieceValue) {
        reason = "ROOK_ATTACKED_BY_CHEAPER_PIECE";
      } else if (weakness.pieceValue >= 300 && weakness.weakestAttackerValue === 100) {
        reason = "MINOR_ATTACKED_BY_PAWN";
      } else if (weakness.weaknessType === WEAKNESS_TYPES.HANGING_MAJOR_PIECE || weakness.weaknessType === WEAKNESS_TYPES.HANGING_MINOR_PIECE) {
        reason = "HANGING_PIECE";
      } else if (weakness.attackerCount > weakness.defenderCount) {
        reason = "ATTACKERS_MORE_THAN_DEFENDERS";
      }

      return {
        square: weakness.square,
        piece: weakness.piece,
        attackers: weakness.attackers,
        defenders: weakness.defenders,
        weakestAttackerValue: weakness.weakestAttackerValue,
        pieceValue: weakness.pieceValue,
        estimatedLoss: estimatedLoss,
        severity: weakness.severity + estimatedLoss * 0.8,
        reason: reason
      };
    }).sort(function (a, b) {
      return b.severity - a.severity;
    });

    return {
      hasEmergency: items.length > 0,
      items: items,
      maxSeverity: items.length ? items[0].severity : 0
    };
  }

  function handlesMaterialEmergency(game, move, color, emergencyInfo) {
    if (!emergencyInfo || !emergencyInfo.hasEmergency || !emergencyInfo.items.length) {
      return true;
    }

    const emergency = emergencyInfo.items[0];
    const movedEmergencyPiece = move.from === emergency.square;
    const capturedAttacker = emergency.attackers.some(function (attacker) {
      return attacker.square === move.to;
    });

    if (movedEmergencyPiece && !isSafeDestinationAfterMove(game, move, color)) {
      return false;
    }

    if (move.captured && (isBadExchange(game, move, color) || !isSafeDestinationAfterMove(game, move, color))) {
      return false;
    }

    game.move({
      from: move.from,
      to: move.to,
      promotion: move.promotion || "q"
    });

    const sameSquarePiece = game.get(emergency.square);
    const emergencyStillExists = sameSquarePiece && sameSquarePiece.color === color && sameSquarePiece.type === emergency.piece.type && createWeaknessMap(game, color).some(function (weakness) {
      return weakness.square === emergency.square && (weakness.weakestAttackerValue && weakness.weakestAttackerValue + 80 < weakness.pieceValue || weakness.attackerCount > weakness.defenderCount || weakness.weaknessType === WEAKNESS_TYPES.HANGING_MAJOR_PIECE || weakness.weaknessType === WEAKNESS_TYPES.HANGING_MINOR_PIECE);
    });
    game.undo();

    if (movedEmergencyPiece) {
      return true;
    }

    if (capturedAttacker && !emergencyStillExists) {
      return true;
    }

    return !emergencyStillExists;
  }

  function isInCheck(game) {
    return Boolean(game.in_check && game.in_check());
  }

  function getCheckingPieces(game, color) {
    const kingSquare = getKingSquare(game, color);
    if (!kingSquare) {
      return [];
    }

    return getAttackersOfSquare(game, kingSquare, oppositeColor(color));
  }

  function classifyCheckResponse(game, move, color, checkingPieces) {
    if (!move) {
      return "OTHER";
    }

    if (move.captured && (checkingPieces || getCheckingPieces(game, color)).some(function (checker) {
      return checker.square === move.to;
    })) {
      return "CAPTURE_CHECKER";
    }

    if (move.piece === "k") {
      return "KING_MOVE";
    }

    return "BLOCK_CHECK";
  }

  function detectMateThreat(game, color) {
    if (game.turn() !== color) {
      return false;
    }

    return game.moves({ verbose: true }).some(isMateMove);
  }

  function moveAllowsImmediateMate(game, move, color) {
    return evaluateBee1DirectOutcome(game, move, color).allowsMate;
  }

  function getBee1TacticPieceValue(piece) {
    if (!piece) {
      return 0;
    }

    return piece.type === "k" ? 10000 : getPieceValue(piece);
  }

  function getBasicTacticPenalty(victimValue) {
    if (victimValue >= 900) {
      return 4600;
    }

    if (victimValue >= 500) {
      return 2800;
    }

    if (victimValue >= 320) {
      return 1500;
    }

    return victimValue >= getPieceValue("p") ? victimValue : 0;
  }

  function canAnswerTacticByCapturing(game, color, attackerSquare, rootBalance) {
    return game.moves({ verbose: true }).some(function (reply) {
      if (reply.to !== attackerSquare || !reply.captured) {
        return false;
      }

      const outcome = evaluateBee1DirectOutcome(game, reply, color);
      const reference = typeof rootBalance === "number" ? rootBalance : outcome.beforeBalance;
      return !outcome.allowsMate && outcome.worstBalance >= reference - 40;
    });
  }

  function getTargetsAttackedByPiece(game, attackerSquare, color) {
    const attacker = game.get(attackerSquare);
    if (!attacker) {
      return [];
    }

    return getPieces(game, color).filter(function (item) {
      // Tốt sát phong cấp cũng có thể là mục tiêu thật của đòn chiếu đôi.
      const advancedPawn = item.piece.type === "p" &&
        (color === "w" ? Number(item.square[1]) >= 6 : Number(item.square[1]) <= 3);
      return (getBee1TacticPieceValue(item.piece) >= 320 || advancedPawn) &&
        doesPieceAttackSquare(game, attackerSquare, item.square);
    }).map(function (item) {
      return {
        square: item.square,
        piece: item.piece,
        value: getBee1TacticPieceValue(item.piece)
      };
    }).sort(function (a, b) {
      return b.value - a.value;
    });
  }

  function getSliderAttackDetails(game, attackerColor, victimColor) {
    const details = [];

    getPieces(game, attackerColor).forEach(function (attacker) {
      if (!["b", "r", "q"].includes(attacker.piece.type)) {
        return;
      }

      getPieces(game, victimColor).forEach(function (victim) {
        const victimValue = getBee1TacticPieceValue(victim.piece);
        if (victim.piece.type === "p" || victimValue < 320) {
          return;
        }

        if (doesPieceAttackSquare(game, attacker.square, victim.square)) {
          details.push({
            key: attacker.square + ">" + victim.square,
            attackerSquare: attacker.square,
            attackerPiece: attacker.piece,
            victimSquare: victim.square,
            victimPiece: victim.piece,
            victimValue: victimValue
          });
        }
      });
    });

    return details;
  }

  // Hai mục tiêu thật trên cùng tia; quân phía trước che quân phía sau.
  // Chỉ một Vua bị chiếu không phải là xiên.
  function getBee1LinePairs(game, attackerSquare, victimColor) {
    const piece = game.get(attackerSquare);
    if (!piece || !["b", "r", "q"].includes(piece.type)) {
      return [];
    }
    const origin = coordsFromSquare(attackerSquare);
    const pairs = [];
    [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(function (step) {
      const diagonal = step[0] !== 0 && step[1] !== 0;
      if (piece.type === "b" && !diagonal || piece.type === "r" && diagonal) {
        return;
      }
      let front = null;
      for (let file = origin.file + step[0], rank = origin.rank + step[1];
        isInsideBoard(file, rank); file += step[0], rank += step[1]) {
        const square = squareFromCoords(file, rank);
        const target = game.get(square);
        if (!target) { continue; }
        if (target.color !== victimColor) { break; }
        const item = { square: square, piece: target, value: getBee1TacticPieceValue(target) };
        if (!front) {
          front = item;
        } else {
          pairs.push({ front: front, rear: item });
          break;
        }
      }
    });
    return pairs;
  }

  function getBee1ActiveGeometry(game, move, color) {
    const cache = activeBee1VisionCache && activeBee1VisionCache.fen === game.fen()
      ? activeBee1VisionCache.tacticGeometry : null;
    const key = getMoveSortKey(move);
    if (cache && cache.has(key)) { return cache.get(key); }
    const opponent = oppositeColor(color);
    const previousTargets = new Set(getTargetsAttackedByPiece(game, move.from, opponent).map(function (item) { return item.square; }));
    const previousPairs = new Set(getBee1LinePairs(game, move.from, opponent).map(function (pair) {
      return pair.front.square + "|" + pair.rear.square;
    }));
    const patterns = [];
    if (game.move(move)) {
      try {
        const mover = game.get(move.to);
        const targets = getTargetsAttackedByPiece(game, move.to, opponent);
        const materialTargets = targets.filter(function (target) { return target.piece.type !== "k"; });
        const profitableTargets = materialTargets.filter(function (target) {
          return target.value > getPieceValue(mover) + 40 || !getDefendersOfSquare(game, target.square, opponent).length;
        });
        const checksKing = targets.some(function (target) { return target.piece.type === "k"; });
        if (profitableTargets.length >= (checksKing ? 1 : 2) && targets.some(function (target) { return !previousTargets.has(target.square); })) {
          patterns.push({ kind: "FORK", targets: materialTargets.map(function (target) { return target.square; }) });
        }
        getBee1LinePairs(game, move.to, opponent).forEach(function (pair) {
          if (previousPairs.has(pair.front.square + "|" + pair.rear.square)) { return; }
          if (pair.front.piece.type === "k" && pair.rear.value >= 320) {
            patterns.push({ kind: "SKEWER", targets: [pair.rear.square] });
          } else if (pair.front.value >= 320 && pair.front.value < pair.rear.value) {
            patterns.push({ kind: "PIN", targets: [pair.front.square, pair.rear.square] });
          }
        });
      } finally { game.undo(); }
    }
    if (cache) { cache.set(key, patterns); }
    return patterns;
  }

  // Chỉ định giá một nước bắt mục tiêu chiến thuật và nước bắt lại cùng ô.
  // Không mở cây tìm kiếm hay xét các nước tiếp diễn không liên quan.
  function getBee1TacticCaptureFloor(game, capture, color, before) {
    game.move(capture);
    try {
      if (game.in_draw()) { return 0; }
      let floor = getMaterialBalance(game, color) - before;
      const replies = game.moves({ verbose: true });
      if (replies.some(isMateMove)) { return -99999; }
      replies.filter(function (reply) {
        return reply.captured && reply.to === capture.to;
      }).forEach(function (reply) {
        game.move(reply);
        try { floor = Math.min(floor, getMaterialBalance(game, color) - before); }
        finally { game.undo(); }
      });
      return floor;
    } finally { game.undo(); }
  }

  function evaluateBee1ActiveTactic(game, move, color) {
    const empty = { kind: "", gain: 0, targets: [] };
    const cache = activeBee1VisionCache && activeBee1VisionCache.fen === game.fen()
      ? activeBee1VisionCache.activeTactics : null;
    const key = getMoveSortKey(move);
    if (cache && cache.has(key)) { return cache.get(key); }
    const patterns = getBee1ActiveGeometry(game, move, color);
    const direct = evaluateBee1DirectOutcome(game, move, color);
    if (!patterns.length || direct.isDraw || direct.isMate || direct.allowsMate ||
      direct.worstBalance < direct.beforeBalance - 40) {
      if (cache) { cache.set(key, empty); }
      return empty;
    }
    let best = empty;
    game.move(move);
    try {
      const replies = game.moves({ verbose: true });
      patterns.forEach(function (pattern) {
        let guaranteed = Infinity;
        for (const reply of replies) {
          game.move(reply);
          try {
            if (game.game_over()) {
              guaranteed = 0;
              break;
            }
            const currentTargets = pattern.targets.map(function (square) {
              return square === reply.from ? reply.to : square;
            });
            const captures = game.moves({ verbose: true }).filter(function (capture) {
              if (!capture.captured) { return false; }
              // Hoặc quân tạo đòn ăn mục tiêu, hoặc bắt lại kẻ vừa ăn quân tạo đòn.
              return capture.from === move.to && currentTargets.includes(capture.to) ||
                reply.captured && reply.to === move.to && capture.to === reply.to;
            });
            let gain = getMaterialBalance(game, color) - direct.beforeBalance;
            captures.forEach(function (capture) {
              gain = Math.max(gain, getBee1TacticCaptureFloor(game, capture, color, direct.beforeBalance));
            });
            guaranteed = Math.min(guaranteed, gain);
          } finally { game.undo(); }
          if (guaranteed <= 40) { break; }
        }
        if (Number.isFinite(guaranteed) && guaranteed > Math.max(40, direct.afterBalance - direct.beforeBalance, best.gain)) {
          best = { kind: pattern.kind, gain: guaranteed, targets: pattern.targets.slice() };
        }
      });
    } finally { game.undo(); }
    if (cache) { cache.set(key, best); }
    return best;
  }

  function getBee1TacticRiskReason(kind, victimValue) {
    return {
      exposes: true,
      reason: kind,
      penalty: getBasicTacticPenalty(victimValue),
      victimValue: victimValue,
      reject: victimValue >= getPieceValue("p")
    };
  }

  function evaluateBasicTacticRiskAfterMove(game, move, color) {
    if (!move || isMateMove(move)) {
      return { exposes: false, reason: "", penalty: 0, reject: false };
    }

    const cache = activeBee1VisionCache && activeBee1VisionCache.fen === game.fen()
      ? activeBee1VisionCache.tacticRisks : null;
    const key = color + "|" + getMoveSortKey(move);
    if (cache && cache.has(key)) { return cache.get(key); }
    const direct = evaluateBee1DirectOutcome(game, move, color);
    if (direct.isDraw) {
      return { exposes: false, reason: "", penalty: 0, reject: false };
    }
    let compensation = Math.max(0, direct.afterBalance - direct.beforeBalance);
    const opponent = oppositeColor(color);
    let worst = { exposes: false, reason: "", penalty: 0, reject: false };
    function consider(kind, target) {
      if (target.value <= compensation) { return; }
      const risk = getBee1TacticRiskReason(kind, target.value);
      if (risk.penalty > worst.penalty) { worst = risk; }
    }
    if (!game.move(move)) { return worst; }
    try {
      const replies = game.moves({ verbose: true });
      for (const reply of replies) {
        if (worst.penalty >= 4600) { break; }
        game.move(reply);
        try {
          if (game.game_over()) { continue; }
          compensation = Math.max(0, getMaterialBalance(game, color) - direct.beforeBalance);
          const attacker = game.get(reply.to);
          const targets = getTargetsAttackedByPiece(game, reply.to, color);
          const vulnerable = targets.filter(function (target) {
            return target.piece.type !== "k" && (target.value > getPieceValue(attacker) + 40 ||
              !getDefendersOfSquare(game, target.square, color).length);
          });
          const checksKing = targets.some(function (target) { return target.piece.type === "k"; });
          if (vulnerable.length >= (checksKing ? 1 : 2) && !canAnswerTacticByCapturing(game, color, reply.to, direct.beforeBalance)) {
            consider("ALLOWS_FORK", checksKing ? vulnerable[0] : vulnerable[vulnerable.length - 1]);
          }
          getPieces(game, opponent).filter(function (item) {
            return ["b", "r", "q"].includes(item.piece.type);
          }).forEach(function (item) {
            const skewers = getBee1LinePairs(game, item.square, color).filter(function (pair) {
              return pair.front.piece.type === "k" && pair.rear.value >= 320;
            });
            if (skewers.length && !canAnswerTacticByCapturing(game, color, item.square, direct.beforeBalance)) {
              skewers.forEach(function (pair) { consider("ALLOWS_SKEWER", pair.rear); });
            }
          });
        } finally {
          game.undo();
        }
      }
    } finally {
      game.undo();
    }
    if (cache) { cache.set(key, worst); }
    return worst;
  }

  function evaluateCheckResponse(game, move, color) {
    let score = 0;
    const checkingPieces = getCheckingPieces(game, color);
    const responseType = classifyCheckResponse(game, move, color, checkingPieces);

    if (isMateMove(move)) {
      return 100000;
    }

    if (moveAllowsImmediateMate(game, move, color)) {
      return -100000;
    }

    if (responseType === "CAPTURE_CHECKER") {
      score += 8000 + (move.captured ? getPieceValue(move.captured) * 8 : 0);
      if (move.captured && isSafeCapture(game, move, color)) {
        score += 2500 + getPieceValue(move.captured) * 4;
      }
    } else if (responseType === "BLOCK_CHECK") {
      score += 4200;
    } else if (responseType === "KING_MOVE") {
      score += 1600;
    }

    if (move.captured && isSafeCapture(game, move, color)) {
      score += 1000 + getPieceValue(move.captured);
    }

    if (move.piece === "k" && isSafeDestinationAfterMove(game, move, color)) {
      score += 250;
    }

    if (!doesMoveLoseMaterial(game, move, color)) {
      score += 250;
    }

    return score;
  }

  function getBee1CheckResponsePriority(responseType) {
    if (responseType === "CAPTURE_CHECKER") {
      return 3;
    }

    if (responseType === "BLOCK_CHECK") {
      return 2;
    }

    if (responseType === "KING_MOVE") {
      return 1;
    }

    return 0;
  }

  function chooseBee1CheckResponse(game, enrichedMoves, color) {
    const candidates = enrichedMoves.filter(function (item) {
      return !item.gate.rejected;
    });
    const source = candidates.length ? candidates : enrichedMoves;
    const checkingPieces = getCheckingPieces(game, color);
    const scoredResponses = source.map(function (item) {
      const responseType = classifyCheckResponse(game, item.move, color, checkingPieces);
      return {
        move: item.move,
        responseType: responseType,
        score: evaluateCheckResponse(game, item.move, color)
      };
    }).filter(function (item) {
      return item.score > -100000;
    }).sort(function (left, right) {
      const priorityDiff = getBee1CheckResponsePriority(right.responseType) - getBee1CheckResponsePriority(left.responseType);
      if (priorityDiff) {
        return priorityDiff;
      }

      if (left.score !== right.score) {
        return right.score - left.score;
      }

      return getMoveDeterministicTiebreak(right.move) - getMoveDeterministicTiebreak(left.move);
    });

    return scoredResponses.length ? scoredResponses[0].move : finalizeRootMove(game, enrichedMoves);
  }

  function hasCenterPawnResponse(game, color) {
    return game.history({ verbose: true }).some(function (pastMove) {
      return pastMove.color === color && pastMove.piece === "p" && ["e5", "d5", "c5", "e6", "d6", "c6"].includes(pastMove.to);
    });
  }

  function opponentHasAdvancedCenter(game, color) {
    return getPieces(game, oppositeColor(color)).some(function (item) {
      return item.piece.type === "p" && CENTER.includes(item.square);
    });
  }

  function isOpeningPhase(game) {
    return getBee1History(game).length < 12;
  }

  function hasMovedPieceFromSquare(game, color, fromSquare) {
    return game.history({ verbose: true }).some(function (pastMove) {
      return pastMove.color === color && pastMove.from === fromSquare;
    });
  }

  function affectsCenter(move) {
    return CENTER.includes(move.to) || EXTENDED_CENTER.includes(move.to);
  }

  function controlsCenterAfterMove(game, move) {
    game.move({
      from: move.from,
      to: move.to,
      promotion: move.promotion || "q"
    });
    const controlsCenter = CENTER.some(function (square) {
      return doesPieceAttackSquare(game, move.to, square);
    });
    game.undo();
    return controlsCenter;
  }

  function justPlayedE4(game, color) {
    const history = game.history({ verbose: true });
    const lastMove = history[history.length - 1];

    return Boolean(lastMove && lastMove.color === oppositeColor(color) && lastMove.piece === "p" && lastMove.to === "e4");
  }

  function hasPlayedOpeningCenterPawn(game, color) {
    return game.history({ verbose: true }).some(function (pastMove) {
      return pastMove.color === color && pastMove.piece === "p" && (pastMove.to === "e5" || pastMove.to === "d5");
    });
  }

  function isWithinFirstTwoBotMoves(game, color) {
    return game.history({ verbose: true }).filter(function (pastMove) {
      return pastMove.color === color;
    }).length < 2;
  }

  function isInitialKnightMove(move, color) {
    return move.piece === "n" && (color === "w" ? move.from[1] === "1" : move.from[1] === "8");
  }

  function isMovingAttackedPiece(game, move, color) {
    return getAttackersOfSquare(game, move.from, oppositeColor(color)).length > 0;
  }

  function defendsAttackedPieceAfterMove(game, move, color) {
    game.move({
      from: move.from,
      to: move.to,
      promotion: move.promotion || "q"
    });
    const defendsAttackedPiece = getPieces(game, color).some(function (item) {
      return item.square !== move.to
        && getAttackersOfSquare(game, item.square, oppositeColor(color)).length
        && doesPieceAttackSquare(game, move.to, item.square);
    });
    game.undo();
    return defendsAttackedPiece;
  }

  function hasSimpleOpeningReason(game, move, color) {
    return Boolean(move.captured || isCheckMove(move) || isMovingAttackedPiece(game, move, color) || defendsAttackedPieceAfterMove(game, move, color) || controlsCenterAfterMove(game, move));
  }

  function isOffRepertoireKnightJump(move) {
    return move.piece === "n" && ["b4", "b5", "g4", "g5", "a3", "h3", "a5", "h5", "c5"].includes(move.to);
  }

  function hasPlayedNf6(game) {
    return hasPiece(game, "f6", "n", "b") || hasPlayedMove(game, "b", "g8", "f6");
  }

  function isBlackCastled(game) {
    return hasPiece(game, "g8", "k", "b") || hasPlayedMove(game, "b", "e8", "g8");
  }

  function isEarlyItalianCentralBreak(game, move, color) {
    return color === "b"
      && move.from === "d7"
      && move.to === "d5"
      && whiteOpenedWithE4(game)
      && (hasPiece(game, "e5", "p", "b") || hasPlayedMove(game, "b", "e7", "e5"))
      && (hasPiece(game, "c6", "n", "b") || hasPlayedMove(game, "b", "b8", "c6"))
      && (hasPiece(game, "c5", "b", "b") || hasPlayedMove(game, "b", "f8", "c5"))
      && !hasPlayedNf6(game)
      && !isBlackCastled(game);
  }

  function evaluateOpeningPrinciples(game, move, color) {
    if (!isOpeningPhase(game)) {
      return 0;
    }

    let score = 0;

    if (CENTER.includes(move.to)) {
      score += 60;
    }

    if (move.piece === "n") {
      if (isInitialKnightMove(move, color)) {
        score += 35;
      }

      if (["c3", "f3", "c6", "f6"].includes(move.to)) {
        score += 50;
      }

      if (move.to[0] === "a" || move.to[0] === "h") {
        score -= 320;
      }

      if (!hasSimpleOpeningReason(game, move, color) && !isInitialKnightMove(move, color)) {
        score -= 350;
      }

      if (isOffRepertoireKnightJump(move) && !move.captured && !isCheckMove(move) && !defendsAttackedPieceAfterMove(game, move, color)) {
        score -= 380;
      }

      if (move.to === "f6" && justPlayedE4(game, color) && !hasPlayedOpeningCenterPawn(game, color) && isWithinFirstTwoBotMoves(game, color)) {
        score -= 420;
      }
    }

    if (move.piece === "b" && ["c4", "b5", "f4", "c5"].includes(move.to)) {
      score += 45;
    }

    if (isCastlingMove(move)) {
      score += 80;
    }

    if (move.piece === "p" && (move.from[0] === "e" || move.from[0] === "d") && Math.abs(Number(move.to[1]) - Number(move.from[1])) === 2) {
      score += 50;
    }

    if (hasMovedPieceFromSquare(game, color, move.from)) {
      score -= hasSimpleOpeningReason(game, move, color) ? 0 : 300;
    }

    if (move.piece === "q" && getBee1History(game).length < 8) {
      score -= 380;
    }

    if (isEarlyItalianCentralBreak(game, move, color) && !hasSimpleOpeningReason(game, move, color)) {
      score -= 380;
    }

    if (!affectsCenter(move)) {
      score -= 50;
    }

    return score;
  }

  function findMove(candidateMoves, from, to) {
    return candidateMoves.find(function (move) {
      return move.from === from && move.to === to;
    }) || null;
  }

  function hasPiece(game, square, type, color) {
    const piece = game.get(square);

    return Boolean(piece && piece.type === type && piece.color === color);
  }

  function hasPlayedMove(game, color, from, to) {
    return game.history({ verbose: true }).some(function (move) {
      return move.color === color && move.from === from && move.to === to;
    });
  }

  function whiteOpenedWithE4(game) {
    const firstMove = game.history({ verbose: true })[0];

    return Boolean(firstMove && firstMove.color === "w" && firstMove.piece === "p" && firstMove.from === "e2" && firstMove.to === "e4");
  }

  function chooseFirstAvailable(candidateMoves, preferredMoves) {
    for (let index = 0; index < preferredMoves.length; index++) {
      const move = findMove(candidateMoves, preferredMoves[index].from, preferredMoves[index].to);

      if (move) {
        return move;
      }
    }

    return null;
  }

  function chooseStrictIchessOpeningMove(game, color, candidateMoves) {
    if (!isOpeningPhase(game) || !candidateMoves.length) {
      return null;
    }

    if (color === "w") {
      return chooseFirstAvailable(candidateMoves, [
        { from: "e2", to: "e4" },
        { from: "g1", to: "f3" },
        { from: "f1", to: "c4" },
        { from: "b1", to: "c3" },
        { from: "e1", to: "g1" },
        { from: "d2", to: "d3" }
      ]);
    }

    if (color !== "b" || !whiteOpenedWithE4(game)) {
      return null;
    }

    const blackHasE5 = hasPiece(game, "e5", "p", "b") || hasPlayedMove(game, "b", "e7", "e5");
    const blackHasNc6 = hasPiece(game, "c6", "n", "b") || hasPlayedMove(game, "b", "b8", "c6");
    const blackHasBc5 = hasPiece(game, "c5", "b", "b") || hasPlayedMove(game, "b", "f8", "c5");

    if (!blackHasE5) {
      return findMove(candidateMoves, "e7", "e5");
    }

    if (!blackHasNc6) {
      return findMove(candidateMoves, "b8", "c6");
    }

    if (!blackHasBc5) {
      return findMove(candidateMoves, "f8", "c5");
    }

    return chooseFirstAvailable(candidateMoves, [
      { from: "g8", to: "f6" },
      { from: "d7", to: "d6" },
      { from: "e8", to: "g8" },
      { from: "c8", to: "e6" }
    ]);
  }

  function detectImmediateThreat(game, color) {
    return createWeaknessMap(game, color).filter(function (weakness) {
      return weakness.pieceValue >= 300 && (weakness.weaknessType === WEAKNESS_TYPES.HANGING_MAJOR_PIECE || weakness.weaknessType === WEAKNESS_TYPES.HANGING_MINOR_PIECE || weakness.weakestAttackerValue && weakness.weakestAttackerValue < weakness.pieceValue);
    });
  }

  function detectDelayedThreat(game, move, color) {
    if (doesMoveLoseMaterial(game, move, color)) {
      return 0;
    }

    game.move({
      from: move.from,
      to: move.to,
      promotion: move.promotion || "q"
    });

    const score = Math.min(420, evaluateOpponentWeakness(game, color) * 0.18);
    game.undo();
    return score;
  }

  function classifyMoveIntent(game, move, color) {
    const phase = detectGamePhase(game);
    const secondaryIntents = [];
    let primaryIntent = "NO_PURPOSE";
    let explanation = "No clear purpose.";

    if (isMateMove(move)) {
      return {
        primaryIntent: "CHECKMATE",
        secondaryIntents: [],
        isUseful: true,
        explanation: "Immediate checkmate."
      };
    }

    if (isInCheck(game)) {
      primaryIntent = "ESCAPE_CHECK";
      explanation = "Legal check response.";
    }

    if (move.captured && isSafeCapture(game, move, color)) {
      if (primaryIntent === "NO_PURPOSE") {
        primaryIntent = "WIN_MATERIAL";
        explanation = "Safe capture.";
      } else {
        secondaryIntents.push("WIN_MATERIAL");
      }
    }

    const emergency = detectMaterialEmergency(game, color);
    if (emergency.hasEmergency && handlesMaterialEmergency(game, move, color, emergency)) {
      if (primaryIntent === "NO_PURPOSE") {
        primaryIntent = "FIX_OWN_WEAKNESS";
        explanation = "Handles material emergency.";
      } else {
        secondaryIntents.push("FIX_OWN_WEAKNESS");
      }
      secondaryIntents.push("DEFEND_PIECE");
    }

    if (isCastlingMove(move)) {
      if (primaryIntent === "NO_PURPOSE") {
        primaryIntent = "CASTLE";
        explanation = "King safety.";
      } else {
        secondaryIntents.push("CASTLE");
      }
    } else if (isDevelopingMove(move, color)) {
      if (primaryIntent === "NO_PURPOSE") {
        primaryIntent = "DEVELOP";
        explanation = "Develops a minor piece.";
      } else {
        secondaryIntents.push("DEVELOP");
      }
    }

    if (move.piece === "p" && (CENTER.includes(move.to) || OPENING_CENTER_PAWNS.includes(move.to))) {
      if (primaryIntent === "NO_PURPOSE") {
        primaryIntent = "CONTROL_CENTER";
        explanation = "Controls the center.";
      } else {
        secondaryIntents.push("CONTROL_CENTER");
      }
    }

    game.move({
      from: move.from,
      to: move.to,
      promotion: move.promotion || "q"
    });
    const newWeaknessPressure = evaluateOpponentWeakness(game, color);
    game.undo();

    if (newWeaknessPressure >= 250 && !doesMoveLoseMaterial(game, move, color)) {
      if (primaryIntent === "NO_PURPOSE") {
        primaryIntent = "ATTACK_WEAKNESS";
        explanation = "Targets a weakness safely.";
      } else {
        secondaryIntents.push("ATTACK_WEAKNESS");
      }
    }

    if (detectDelayedThreat(game, move, color) >= 160) {
      secondaryIntents.push("CREATE_DELAYED_THREAT");
    }

    if (primaryIntent === "NO_PURPOSE" && phase !== "opening" && move.piece !== "q" && move.piece !== "r" && isSafeDestinationAfterMove(game, move, color)) {
      primaryIntent = "IMPROVE_WORST_PIECE";
      explanation = "Quiet improvement.";
    }

    return {
      primaryIntent: primaryIntent,
      secondaryIntents: secondaryIntents.filter(function (intent, index, list) {
        return intent !== primaryIntent && list.indexOf(intent) === index;
      }),
      isUseful: primaryIntent !== "NO_PURPOSE",
      explanation: explanation
    };
  }

  function getLevel1RejectReason(game, move, color) {
    if (isMateMove(move)) {
      return "";
    }

    if (isBadExchange(game, move, color)) {
      return "FORCED_LOSING_EXCHANGE";
    }

    if (move.captured && !isSafeCapture(game, move, color)) {
      return "UNSAFE_CAPTURE";
    }

    if (doesMoveLoseMaterial(game, move, color)) {
      return "HIGH_VALUE_PIECE_UNSAFE_DESTINATION";
    }

    if (isSevereBee1PinShieldExposure(evaluateBee1PinShieldExposure(game, move, color))) {
      return "EXPOSES_VALUABLE_BEHIND_SHIELD";
    }

    if (isEarlyGameForDiscipline(game) && isEarlyKnightOccupation(game, move, color)) {
      return "EARLY_KNIGHT_OCCUPATION_UNSTABLE";
    }

    if (isEarlyGameForDiscipline(game) && isKickableByPawnAfterMove(game, move, color)) {
      return "PIECE_MOVES_TO_KICKABLE_SQUARE";
    }

    return "";
  }

  function lowerLevelGate(game, move, color, emergency) {
    const result = {
      rejected: false,
      rejectReason: "",
      severity: 0,
      penalty: 0
    };

    if (isMateMove(move)) {
      return result;
    }

    const outcome = evaluateBee1DirectOutcome(game, move, color);
    if (outcome.isDraw) {
      return result;
    }
    if (outcome.allowsMate) {
      result.rejected = true;
      result.rejectReason = "LEVEL_2_ALLOWS_MATE";
      result.severity = 9000;
      result.penalty = 9000;
      return result;
    }
    if (emergency && emergency.hasEmergency && outcome.worstBalance < outcome.beforeBalance - 40 && !handlesMaterialEmergency(game, move, color, emergency)) {
      result.rejected = true;
      result.rejectReason = "IGNORE_MATERIAL_EMERGENCY";
      result.severity = 9000 + emergency.maxSeverity;
      result.penalty = result.severity;
      return result;
    }

    const level1Reason = getLevel1RejectReason(game, move, color);
    if (level1Reason) {
      result.rejected = true;
      result.rejectReason = level1Reason;
      result.severity = 7600;
      result.penalty = 7600;
      return result;
    }

    const tacticRisk = evaluateBasicTacticRiskAfterMove(game, move, color);
    if (tacticRisk.reject) {
      result.rejected = true;
      result.rejectReason = tacticRisk.reason;
      result.severity = tacticRisk.penalty;
      result.penalty = tacticRisk.penalty;
      return result;
    }

    const intent = classifyMoveIntent(game, move, color);
    if (!intent.isUseful) {
      result.penalty += 700;
    }

    return result;
  }

  function evaluatePositionLight(game, color) {
    const material = getMaterialBalance(game, color);
    const ownWeakness = evaluateOwnWeakness(game, color);
    const opponentWeakness = evaluateOpponentWeakness(game, color);
    const phase = detectGamePhase(game);
    let score = material - ownWeakness * 0.28 + opponentWeakness * 0.18;

    if (phase !== "endgame") {
      score += hasCastled(game, color) ? 90 : -80;
      score -= hasCastled(game, oppositeColor(color)) ? 40 : 0;
    }

    return score;
  }

  function scoreMove(game, move, color) {
    const phase = detectGamePhase(game);
    const before = evaluatePositionLight(game, color);
    let score = 0;

    if (isMateMove(move)) {
      return 100000;
    }

    if (move.captured) {
      score += isSafeCapture(game, move, color) ? getPieceValue(move.captured) * 2 + getSafeMaterialCapturePriority(game, move, color) : -1400;
      score += getStaticExchangeScore(game, move, color);
    }

    score -= evaluateBee1PinShieldExposure(game, move, color).penalty || 0;
    score -= evaluateBasicTacticRiskAfterMove(game, move, color).penalty || 0;

    if (isOpeningPhase(game)) {
      const openingScore = evaluateOpeningPrinciples(game, move, color);
      score += openingScore > 0 ? openingScore * 0.6 : openingScore;
    }

    const intent = classifyMoveIntent(game, move, color);
    if (intent.isUseful) {
      score += 240;
    } else {
      score -= 900;
    }

    game.move({
      from: move.from,
      to: move.to,
      promotion: move.promotion || "q"
    });
    const after = evaluatePositionLight(game, color);
    game.undo();

    score += after - before;

    score += getMoveDeterministicTiebreak(move) * 0.01;

    return score;
  }

  function getMoveDeterministicTiebreak(move) {
    const key = getMoveSortKey(move);
    let total = 0;
    for (let index = 0; index < key.length; index++) {
      total += key.charCodeAt(index) * (index + 1);
    }
    return total % 97;
  }

  function enrichMoveCandidate(game, move, color, forcedEmergency) {
    const emergency = forcedEmergency || detectMaterialEmergency(game, color);
    const gate = lowerLevelGate(game, move, color, emergency);
    const intent = classifyMoveIntent(game, move, color);
    const staticExchangeScore = move.captured ? getStaticExchangeScore(game, move, color) : null;
    const safeDestination = isSafeDestinationAfterMove(game, move, color);
    const level1Reason = getLevel1RejectReason(game, move, color);
    const score = gate.rejected ? -gate.severity : scoreMove(game, move, color) - gate.penalty;

    return {
      move: move,
      outcome: evaluateBee1DirectOutcome(game, move, color),
      tactic: gate.rejected ? { kind: "", gain: 0, targets: [] } : evaluateBee1ActiveTactic(game, move, color),
      score: score,
      gate: gate,
      intent: intent,
      emergency: emergency,
      level1Reason: level1Reason,
      staticExchangeScore: staticExchangeScore,
      safeDestination: safeDestination
    };
  }

  function chooseBestNonRejectedMove(enrichedMoves) {
    const nonRejected = enrichedMoves.filter(function (item) {
      return !item.gate.rejected;
    });

    if (nonRejected.length) {
      const useful = nonRejected.filter(function (item) {
        return item.intent.isUseful;
      });
      const pool = useful.length ? useful : nonRejected;
      return pool.sort(function (a, b) {
        if (a.score !== b.score) {
          return b.score - a.score;
        }

        return getMoveSortKey(a.move) < getMoveSortKey(b.move) ? -1 : 1;
      })[0];
    }

    return enrichedMoves.slice().sort(function (a, b) {
      const materialDiff = b.outcome.worstBalance - a.outcome.worstBalance;
      if (materialDiff) {
        return materialDiff;
      }
      const safetyDiff = (a.gate.severity || a.gate.penalty || 0) - (b.gate.severity || b.gate.penalty || 0);
      if (safetyDiff) {
        return safetyDiff;
      }

      if (a.score !== b.score) {
        return b.score - a.score;
      }

      return getMoveSortKey(a.move) < getMoveSortKey(b.move) ? -1 : 1;
    })[0] || null;
  }

  function debugCandidates(label, game, enrichedMoves, selected) {
    debugLog(label, {
      totalLegalMoves: game.moves({ verbose: true }).length,
      activeMovesCount: enrichedMoves.length,
      rejectedCount: enrichedMoves.filter(function (item) {
        return item.gate.rejected;
      }).length,
      nonRejectedCount: enrichedMoves.filter(function (item) {
        return !item.gate.rejected;
      }).length,
      selectedMove: selected && selected.move.san,
      selectedGate: selected && selected.gate,
      top: enrichedMoves.slice().sort(function (a, b) {
        return b.score - a.score;
      }).slice(0, 5).map(function (item) {
        return {
          san: item.move.san,
          score: Math.round(item.score),
          rejected: item.gate.rejected,
          rejectReason: item.gate.rejectReason,
          severity: item.gate.severity,
          primaryIntent: item.intent.primaryIntent,
          level1Reason: item.level1Reason,
          materialEmergency: item.emergency.hasEmergency ? item.emergency.items[0].reason + "@" + item.emergency.items[0].square : "none",
          safeDestination: item.safeDestination,
          staticExchangeScore: item.staticExchangeScore
        };
      })
    });
  }

  function finalizeRootMove(game, enrichedMoves) {
    const selected = chooseBestNonRejectedMove(enrichedMoves);
    debugCandidates("root", game, enrichedMoves, selected);
    return selected ? selected.move : null;
  }

  function chooseOpeningBookMove(game, moves, color, emergency) {
    const preferred = OPENING_BOOK[getHistoryKey(game)];

    if (!preferred) {
      return null;
    }

    for (let index = 0; index < preferred.length; index++) {
      const move = moves.find(function (candidate) {
        return candidate.san === preferred[index];
      });

      if (!move) {
        continue;
      }

      const enriched = enrichMoveCandidate(game, move, color, emergency);
      if (!enriched.gate.rejected) {
        return enriched;
      }
    }

    return null;
  }

  function chooseMoveByLayerPriority(game, moves, color) {
    activeBee1VisionCache = createBee1VisionCache(game);
    const emergency = detectMaterialEmergency(game, color);
    let activeMoves = moves;

    if (!emergency.hasEmergency && !isInCheck(game) && !moves.some(function (move) {
      return Boolean(move.captured) || isMateMove(move);
    }) && !moves.some(function (move) { return getBee1ActiveGeometry(game, move, color).length > 0; })) {
      const earlyStrictOpeningMove = chooseStrictIchessOpeningMove(game, color, moves);
      if (earlyStrictOpeningMove) {
        const earlyStrictCandidate = enrichMoveCandidate(game, earlyStrictOpeningMove, color, emergency);
        if (!earlyStrictCandidate.gate.rejected && !earlyStrictCandidate.outcome.isDraw && !earlyStrictCandidate.outcome.allowsRepetitionDraw) {
          debugCandidates("strict-opening-fast", game, [earlyStrictCandidate], earlyStrictCandidate);
          return earlyStrictOpeningMove;
        }
      }
    }

    let enrichedMoves = activeMoves.map(function (move) {
      return enrichMoveCandidate(game, move, color, emergency);
    });

    // Mọi nhánh giải chiếu, capture, book và fallback dùng cùng quyền phủ quyết Vua.
    const kingSafe = enrichedMoves.filter(function (item) { return !item.outcome.allowsMate; });
    if (kingSafe.length) {
      enrichedMoves = kingSafe;
    }
    const balance = getMaterialBalance(game, color);
    const canAvoidDraw = enrichedMoves.some(function (item) {
      return !item.gate.rejected && !item.outcome.isDraw && !item.outcome.allowsRepetitionDraw &&
        item.outcome.worstBalance >= item.outcome.beforeBalance - 40;
    });
    if (balance > 0 && canAvoidDraw) {
      enrichedMoves = enrichedMoves.filter(function (item) {
        return !item.outcome.isDraw && !item.outcome.allowsRepetitionDraw;
      });
    }
    const draws = enrichedMoves.filter(function (item) { return item.outcome.isDraw; });
    if (draws.length) {
      const safeContinuations = enrichedMoves.filter(function (item) {
        return !item.outcome.isDraw && !item.gate.rejected && (balance <= 0 || !item.outcome.allowsRepetitionDraw) &&
          item.outcome.worstBalance >= item.outcome.beforeBalance - 40;
      });
      const winningContinuation = safeContinuations.some(function (item) { return item.outcome.worstBalance > 0; });
      if (!safeContinuations.length || balance < 0 && !winningContinuation) {
        return finalizeRootMove(game, draws);
      }
      if (balance > 0) {
        enrichedMoves = enrichedMoves.filter(function (item) { return !item.outcome.isDraw; });
      }
    }

    const mateMoves = enrichedMoves.filter(function (item) {
      return isMateMove(item.move) && !item.gate.rejected;
    });
    if (mateMoves.length) {
      return finalizeRootMove(game, mateMoves);
    }

    if (isInCheck(game)) {
      return chooseBee1CheckResponse(game, enrichedMoves, color);
    }

    // Ưu tiên đòn đã xác minh khi lợi ích chắc chắn hơn nước ăn trực tiếp hiện có.
    // Không cộng thưởng hình học: mate, an toàn Vua và vật chất vẫn đứng trước.
    const accepted = enrichedMoves.filter(function (item) { return !item.gate.rejected; });
    const directGain = accepted.reduce(function (gain, item) {
      return Math.max(gain, item.outcome.worstBalance - item.outcome.beforeBalance);
    }, 0);
    const tactics = accepted.filter(function (item) { return item.tactic.gain > directGain + 40; });
    tactics.sort(function (a, b) { return b.tactic.gain - a.tactic.gain || b.score - a.score; });
    if (tactics.length) {
      return tactics[0].move;
    }

    const safeCaptures = enrichedMoves.filter(function (item) {
      return !item.gate.rejected && item.move.captured && isSafeCapture(game, item.move, color) && getPieceValue(item.move.captured) >= 300;
    });
    if (safeCaptures.length) {
      safeCaptures.forEach(function (item) {
        item.score += getSafeMaterialCapturePriority(game, item.move, color);
      });
      return finalizeRootMove(game, safeCaptures);
    }

    // Khi đã an toàn và không có nước ăn, ưu tiên tiến tốt thông thay vì đứng chờ.
    if (balance > 0 && detectGamePhase(game) === "endgame" && !emergency.hasEmergency &&
      !accepted.some(function (item) { return Boolean(item.move.captured); })) {
      const direction = color === "w" ? 1 : -1;
      const enemyPawns = getPieces(game, oppositeColor(color)).filter(function (item) { return item.piece.type === "p"; });
      const promotionThreat = enemyPawns.some(function (item) { return Number(item.square[1]) === (color === "w" ? 2 : 7); });
      const progress = promotionThreat ? [] : accepted.filter(function (item) {
        const move = item.move, outcome = item.outcome;
        if (move.piece !== "p" || outcome.isDraw || outcome.allowsMate ||
          outcome.worstBalance < outcome.beforeBalance - 40) { return false; }
        const from = coordsFromSquare(move.from);
        return !enemyPawns.some(function (pawn) {
          const square = coordsFromSquare(pawn.square);
          return Math.abs(square.file - from.file) <= 1 && (square.rank - from.rank) * direction > 0;
        });
      });
      progress.sort(function (a, b) {
        return direction * (Number(b.move.to[1]) - Number(a.move.to[1])) || b.score - a.score;
      });
      if (progress.length) { return progress[0].move; }
    }
    const safeOpeningMoves = enrichedMoves.filter(function (item) {
      return !item.gate.rejected;
    }).map(function (item) {
      return item.move;
    });
    const strictOpeningMove = !emergency.hasEmergency ? chooseStrictIchessOpeningMove(game, color, safeOpeningMoves) : null;

    if (strictOpeningMove) {
      debugCandidates("strict-opening", game, enrichedMoves, { move: strictOpeningMove, gate: { rejected: false } });
      return strictOpeningMove;
    }

    const bookMove = chooseOpeningBookMove(game, safeOpeningMoves, color, emergency);
    if (bookMove && !emergency.hasEmergency) {
      debugCandidates("opening-book", game, [bookMove].concat(enrichedMoves), bookMove);
      return bookMove.move;
    }

    const usefulMoves = enrichedMoves.filter(function (item) {
      return !item.gate.rejected && item.intent.isUseful;
    });

    if (usefulMoves.length) {
      return finalizeRootMove(game, usefulMoves);
    }

    return finalizeRootMove(game, enrichedMoves);
  }

  function chooseBee1BotMove() {
    const game = getContext().game;
    if (game.game_over()) {
      return null;
    }
    const moves = game.moves({ verbose: true });

    if (!moves.length) {
      return null;
    }

    const immediateMateMove = moves.find(isMateMove);
    if (immediateMateMove) {
      return immediateMateMove;
    }

    try {
      return chooseMoveByLayerPriority(game, moves, game.turn());
    } finally {
      activeBee1VisionCache = null;
    }
  }

  function evaluateBee1Move(move) {
    const game = getContext().game;

    if (!move) {
      return -100000;
    }

    activeBee1VisionCache = createBee1VisionCache(game);
    try {
      return enrichMoveCandidate(game, move, game.turn()).score;
    } finally {
      activeBee1VisionCache = null;
    }
  }

  window.chooseBee1BotMove = chooseBee1BotMove;
  window.evaluateBee1Move = evaluateBee1Move;
  window.detectBee1Phase = detectBee1Phase;
  window.Bee1Bot = {
    chooseBee1Move: chooseBee1BotMove,
    evaluateBee1Move: evaluateBee1Move,
    detectBee1Phase: detectBee1Phase,
    createBee1VisionCache: createBee1VisionCache,
    evaluateSimpleExchangeAfterMove: evaluateSimpleExchangeAfterMove,
    isSafeCapture: isSafeCapture,
    isSafeDestinationAfterMove: isSafeDestinationAfterMove,
    detectMaterialEmergency: detectMaterialEmergency
  };
})();
