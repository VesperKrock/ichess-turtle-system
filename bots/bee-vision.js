(function (root) {
  "use strict";

  const PIECE_VALUES = Object.freeze({
    p: 100,
    n: 320,
    b: 330,
    r: 500,
    q: 900,
    k: 0
  });

  function oppositeColor(color) {
    return color === "w" ? "b" : "w";
  }

  function getPieceValue(pieceOrType) {
    if (!pieceOrType) {
      return 0;
    }

    return PIECE_VALUES[typeof pieceOrType === "string" ? pieceOrType : pieceOrType.type] || 0;
  }

  function coordsFromSquare(square) {
    if (!square || square.length < 2) {
      return null;
    }

    return {
      file: "abcdefgh".indexOf(square[0]),
      rank: Number(square[1]) - 1
    };
  }

  function squareFromCoords(file, rank) {
    if (file < 0 || file > 7 || rank < 0 || rank > 7) {
      return null;
    }

    return "abcdefgh"[file] + String(rank + 1);
  }

  function boardArraySquare(row, col) {
    return "abcdefgh"[col] + String(8 - row);
  }

  function getPieceAt(game, square) {
    if (!game || !square) {
      return null;
    }

    if (typeof game.get === "function") {
      return game.get(square);
    }

    if (typeof game.board !== "function") {
      return null;
    }

    const coords = coordsFromSquare(square);
    if (!coords) {
      return null;
    }

    const board = game.board();
    const row = 8 - Number(square[1]);
    return board[row] ? board[row][coords.file] : null;
  }

  function findKingSquare(game, color) {
    if (!game || typeof game.board !== "function") {
      return null;
    }

    const board = game.board();
    for (let row = 0; row < board.length; row++) {
      for (let col = 0; col < board[row].length; col++) {
        const piece = board[row][col];
        if (piece && piece.color === color && piece.type === "k") {
          return boardArraySquare(row, col);
        }
      }
    }

    return null;
  }

  function isPathClear(game, from, to) {
    const fromCoords = coordsFromSquare(from);
    const toCoords = coordsFromSquare(to);
    if (!fromCoords || !toCoords) {
      return false;
    }

    const fileStep = Math.sign(toCoords.file - fromCoords.file);
    const rankStep = Math.sign(toCoords.rank - fromCoords.rank);
    let file = fromCoords.file + fileStep;
    let rank = fromCoords.rank + rankStep;

    while (file !== toCoords.file || rank !== toCoords.rank) {
      if (getPieceAt(game, squareFromCoords(file, rank))) {
        return false;
      }

      file += fileStep;
      rank += rankStep;
    }

    return true;
  }

  function doesPieceAttackSquare(game, from, piece, targetSquare) {
    const fromCoords = coordsFromSquare(from);
    const targetCoords = coordsFromSquare(targetSquare);
    if (!fromCoords || !targetCoords || !piece) {
      return false;
    }

    const fileDelta = targetCoords.file - fromCoords.file;
    const rankDelta = targetCoords.rank - fromCoords.rank;
    const absFile = Math.abs(fileDelta);
    const absRank = Math.abs(rankDelta);

    if (piece.type === "p") {
      const pawnRankStep = piece.color === "w" ? 1 : -1;
      return rankDelta === pawnRankStep && absFile === 1;
    }

    if (piece.type === "n") {
      return absFile * absRank === 2;
    }

    if (piece.type === "k") {
      return Math.max(absFile, absRank) === 1;
    }

    if (piece.type === "b") {
      return absFile === absRank && isPathClear(game, from, targetSquare);
    }

    if (piece.type === "r") {
      return (fileDelta === 0 || rankDelta === 0) && isPathClear(game, from, targetSquare);
    }

    if (piece.type === "q") {
      const diagonal = absFile === absRank;
      const straight = fileDelta === 0 || rankDelta === 0;
      return (diagonal || straight) && isPathClear(game, from, targetSquare);
    }

    return false;
  }

  function doesColorAttackSquare(game, color, square) {
    if (!game || typeof game.board !== "function" || !square) {
      return false;
    }

    const board = game.board();
    for (let row = 0; row < board.length; row++) {
      for (let col = 0; col < board[row].length; col++) {
        const piece = board[row][col];
        const from = boardArraySquare(row, col);
        if (piece && piece.color === color && doesPieceAttackSquare(game, from, piece, square)) {
          return true;
        }
      }
    }

    return false;
  }

  function canUseCache(game, cache) {
    if (!cache || !cache.fen || !game || typeof game.fen !== "function") {
      return false;
    }

    return game.fen() === cache.fen;
  }

  function getCachedValue(game, cache, mapName, key, compute) {
    if (!canUseCache(game, cache) || !cache[mapName] || typeof cache[mapName].get !== "function") {
      return compute();
    }

    const fullKey = cache.fen + "|" + key;
    if (cache[mapName].has(fullKey)) {
      if (cache.stats) {
        cache.stats.hits++;
      }
      return cache[mapName].get(fullKey);
    }

    if (cache.stats) {
      cache.stats.misses++;
    }
    const value = compute();
    cache[mapName].set(fullKey, value);
    return value;
  }

  function sortVisionUnits(units) {
    return (units || []).slice().sort(function (a, b) {
      const valueA = a.value || getPieceValue(a.piece);
      const valueB = b.value || getPieceValue(b.piece);
      if (valueA !== valueB) {
        return valueA - valueB;
      }
      return a.square < b.square ? -1 : a.square > b.square ? 1 : 0;
    });
  }

  function makeVisionUnit(square, piece, attackType) {
    return {
      square: square,
      piece: piece,
      value: getPieceValue(piece),
      attackType: attackType
    };
  }

  function getKnightAttackersToSquare(game, square, attackerColor, cache) {
    return getCachedValue(game, cache, "knightAttackers", ["knight", square, attackerColor].join("|"), function () {
      const coords = coordsFromSquare(square);
      if (!coords) {
        return [];
      }

      const offsets = [
        [1, 2], [2, 1], [2, -1], [1, -2],
        [-1, -2], [-2, -1], [-2, 1], [-1, 2]
      ];
      return sortVisionUnits(offsets.map(function (offset) {
        const from = squareFromCoords(coords.file + offset[0], coords.rank + offset[1]);
        const piece = getPieceAt(game, from);
        return piece && piece.color === attackerColor && piece.type === "n" ? makeVisionUnit(from, piece, "KNIGHT") : null;
      }).filter(Boolean));
    });
  }

  function getPawnAttackersToSquare(game, square, attackerColor, cache) {
    return getCachedValue(game, cache, "pawnAttackers", ["pawn", square, attackerColor].join("|"), function () {
      const coords = coordsFromSquare(square);
      if (!coords) {
        return [];
      }

      const pawnStep = attackerColor === "w" ? 1 : -1;
      return sortVisionUnits([-1, 1].map(function (fileDelta) {
        const from = squareFromCoords(coords.file + fileDelta, coords.rank - pawnStep);
        const piece = getPieceAt(game, from);
        return piece && piece.color === attackerColor && piece.type === "p" ? makeVisionUnit(from, piece, "PAWN") : null;
      }).filter(Boolean));
    });
  }

  function getLineAttackersToSquare(game, square, attackerColor, cache) {
    return getCachedValue(game, cache, "lineAttackers", ["line", square, attackerColor].join("|"), function () {
      const coords = coordsFromSquare(square);
      if (!coords) {
        return [];
      }

      const directions = [
        [1, 0, "r"], [-1, 0, "r"], [0, 1, "r"], [0, -1, "r"],
        [1, 1, "b"], [1, -1, "b"], [-1, 1, "b"], [-1, -1, "b"]
      ];
      const attackers = [];
      directions.forEach(function (direction) {
        let file = coords.file + direction[0];
        let rank = coords.rank + direction[1];
        while (file >= 0 && file <= 7 && rank >= 0 && rank <= 7) {
          const from = squareFromCoords(file, rank);
          const piece = getPieceAt(game, from);
          if (piece) {
            if (piece.color === attackerColor &&
              (piece.type === "q" || piece.type === direction[2])) {
              attackers.push(makeVisionUnit(from, piece, direction[2] === "b" ? "DIAGONAL" : "STRAIGHT"));
            }
            break;
          }
          file += direction[0];
          rank += direction[1];
        }
      });

      return sortVisionUnits(attackers);
    });
  }

  function getKingAttackersToSquare(game, square, attackerColor, cache) {
    return getCachedValue(game, cache, "kingAttackers", ["king", square, attackerColor].join("|"), function () {
      const coords = coordsFromSquare(square);
      if (!coords) {
        return [];
      }

      const attackers = [];
      for (let fileDelta = -1; fileDelta <= 1; fileDelta++) {
        for (let rankDelta = -1; rankDelta <= 1; rankDelta++) {
          if (fileDelta === 0 && rankDelta === 0) {
            continue;
          }
          const from = squareFromCoords(coords.file + fileDelta, coords.rank + rankDelta);
          const piece = getPieceAt(game, from);
          if (piece && piece.color === attackerColor && piece.type === "k") {
            attackers.push(makeVisionUnit(from, piece, "KING"));
          }
        }
      }
      return sortVisionUnits(attackers);
    });
  }

  function getSquareAttackers(game, square, attackerColor, cache) {
    return getCachedValue(game, cache, "squareAttackers", ["attackers", square, attackerColor].join("|"), function () {
      return sortVisionUnits([].concat(
        getPawnAttackersToSquare(game, square, attackerColor, cache),
        getKnightAttackersToSquare(game, square, attackerColor, cache),
        getLineAttackersToSquare(game, square, attackerColor, cache),
        getKingAttackersToSquare(game, square, attackerColor, cache)
      ));
    });
  }

  function getSquareDefenders(game, square, defenderColor, cache) {
    return getCachedValue(game, cache, "squareDefenders", ["defenders", square, defenderColor].join("|"), function () {
      return getSquareAttackers(game, square, defenderColor, cache);
    });
  }

  function getAttackersToSquare(game, square, color, cache) {
    return getSquareAttackers(game, square, color, cache);
  }

  function getCheapestAttackerToSquare(game, square, color, cache) {
    const attackers = getAttackersToSquare(game, square, color, cache);
    return attackers.length ? attackers[0] : null;
  }

  function buildBoardVisionMap(game, botColor, cache) {
    const opponentColor = oppositeColor(botColor);
    const squares = [];
    for (let file = 0; file < 8; file++) {
      for (let rank = 0; rank < 8; rank++) {
        squares.push(squareFromCoords(file, rank));
      }
    }

    const map = {
      botColor: botColor,
      opponentColor: opponentColor,
      squares: {}
    };
    squares.forEach(function (square) {
      map.squares[square] = {
        botAttackers: getSquareAttackers(game, square, botColor, cache),
        opponentAttackers: getSquareAttackers(game, square, opponentColor, cache),
        botDefenders: getSquareDefenders(game, square, botColor, cache),
        opponentDefenders: getSquareDefenders(game, square, opponentColor, cache)
      };
    });
    return map;
  }

  function isStraightDirection(fileStep, rankStep) {
    return fileStep === 0 || rankStep === 0;
  }

  function isSliderForDirection(piece, fileStep, rankStep) {
    if (!piece) {
      return false;
    }

    if (piece.type === "q") {
      return true;
    }

    return isStraightDirection(fileStep, rankStep) ? piece.type === "r" : piece.type === "b";
  }

  function isLineShieldTarget(piece) {
    return Boolean(piece && ["k", "q", "r", "b", "n", "p"].includes(piece.type));
  }

  function getShieldPenaltyForPiece(pieceOrType, square) {
    const type = typeof pieceOrType === "string" ? pieceOrType : pieceOrType && pieceOrType.type;
    const color = typeof pieceOrType === "string" ? null : pieceOrType && pieceOrType.color;
    if (type === "k") {
      return 5000;
    }
    if (type === "q") {
      return 1500;
    }
    if (type === "r") {
      return 800;
    }
    if (type === "b" || type === "n") {
      return 500;
    }
    if (type === "p") {
      const rank = square ? parseInt(square[1], 10) : 0;
      if ((color === "w" && rank >= 6) || (color === "b" && rank <= 3)) {
        return 420;
      }
      return 160;
    }
    return 0;
  }

  function isHardShieldExposure(pieceOrType) {
    const type = typeof pieceOrType === "string" ? pieceOrType : pieceOrType && pieceOrType.type;
    return type === "k" || type === "q" || type === "r";
  }

  function makeShieldResponsibility(attackerSquare, attackerPiece, shieldSquare, shieldPiece, valuableSquare, valuablePiece, lineType) {
    return {
      exposes: true,
      shieldSquare: shieldSquare,
      shieldPiece: shieldPiece,
      valuableSquare: valuableSquare,
      valuablePiece: valuablePiece.type,
      valuableColor: valuablePiece.color,
      attackerSquare: attackerSquare,
      attackerPiece: attackerPiece.type,
      lineType: lineType,
      penalty: getShieldPenaltyForPiece(valuablePiece, valuableSquare),
      hardReject: isHardShieldExposure(valuablePiece)
    };
  }

  function findLineShieldResponsibilities(game, color) {
    if (!game || typeof game.board !== "function") {
      return [];
    }

    const opponentColor = oppositeColor(color);
    const directions = [
      [1, 0], [-1, 0], [0, 1], [0, -1],
      [1, 1], [1, -1], [-1, 1], [-1, -1]
    ];
    const responsibilities = [];
    const board = game.board();

    board.forEach(function (row, rowIndex) {
      row.forEach(function (piece, colIndex) {
        if (!piece || piece.color !== opponentColor || !["b", "r", "q"].includes(piece.type)) {
          return;
        }

        const attackerSquare = boardArraySquare(rowIndex, colIndex);
        const attackerCoords = coordsFromSquare(attackerSquare);
        directions.forEach(function (direction) {
          const fileStep = direction[0];
          const rankStep = direction[1];
          if (!isSliderForDirection(piece, fileStep, rankStep)) {
            return;
          }

          let possibleShield = null;
          let file = attackerCoords.file + fileStep;
          let rank = attackerCoords.rank + rankStep;
          while (file >= 0 && file <= 7 && rank >= 0 && rank <= 7) {
            const square = squareFromCoords(file, rank);
            const seenPiece = getPieceAt(game, square);

            if (seenPiece) {
              if (!possibleShield) {
                if (seenPiece.color === color) {
                  possibleShield = {
                    square: square,
                    piece: seenPiece
                  };
                  file += fileStep;
                  rank += rankStep;
                  continue;
                }
                break;
              }

              if (seenPiece.color === color && isLineShieldTarget(seenPiece)) {
                responsibilities.push(makeShieldResponsibility(
                  attackerSquare,
                  piece,
                  possibleShield.square,
                  possibleShield.piece,
                  square,
                  seenPiece,
                  isStraightDirection(fileStep, rankStep) ? "straight" : "diagonal"
                ));
              }
              break;
            }

            file += fileStep;
            rank += rankStep;
          }
        });
      });
    });

    return responsibilities;
  }

  function evaluateMoveExposesValuableBehindShield(game, move, color) {
    if (!game || !move || !move.from || !move.to) {
      return { exposes: false, penalty: 0 };
    }

    const responsibilities = findLineShieldResponsibilities(game, color).filter(function (item) {
      return item.shieldSquare === move.from;
    });

    if (!responsibilities.length) {
      return { exposes: false, penalty: 0 };
    }

    const relevant = responsibilities.slice().sort(function (a, b) {
      return b.penalty - a.penalty;
    });
    let applied = null;

    try {
      applied = game.move({
        from: move.from,
        to: move.to,
        promotion: move.promotion || "q"
      });

      if (!applied) {
        return { exposes: false, penalty: 0 };
      }

      for (let index = 0; index < relevant.length; index++) {
        const exposure = relevant[index];
        const valuablePiece = getPieceAt(game, exposure.valuableSquare);
        const attackerPiece = getPieceAt(game, exposure.attackerSquare);

        if (!valuablePiece || valuablePiece.color !== color || valuablePiece.type !== exposure.valuablePiece) {
          continue;
        }

        if (!attackerPiece || attackerPiece.color === color || attackerPiece.type !== exposure.attackerPiece) {
          continue;
        }

        if (doesPieceAttackSquare(game, exposure.attackerSquare, attackerPiece, exposure.valuableSquare)) {
          return {
            exposes: true,
            shieldSquare: exposure.shieldSquare,
            valuableSquare: exposure.valuableSquare,
            valuablePiece: exposure.valuablePiece,
            valuableColor: color,
            attackerSquare: exposure.attackerSquare,
            attackerPiece: exposure.attackerPiece,
            lineType: exposure.lineType,
            penalty: exposure.penalty,
            hardReject: exposure.hardReject
          };
        }
      }
    } finally {
      if (applied && typeof game.undo === "function") {
        game.undo();
      }
    }

    return { exposes: false, penalty: 0 };
  }

  root.BeeVision = {
    PIECE_VALUES: PIECE_VALUES,
    oppositeColor: oppositeColor,
    getPieceValue: getPieceValue,
    coordsFromSquare: coordsFromSquare,
    squareFromCoords: squareFromCoords,
    boardArraySquare: boardArraySquare,
    getPieceAt: getPieceAt,
    findKingSquare: findKingSquare,
    isPathClear: isPathClear,
    doesPieceAttackSquare: doesPieceAttackSquare,
    doesColorAttackSquare: doesColorAttackSquare,
    canUseCache: canUseCache,
    sortVisionUnits: sortVisionUnits,
    makeVisionUnit: makeVisionUnit,
    getKnightAttackersToSquare: getKnightAttackersToSquare,
    getPawnAttackersToSquare: getPawnAttackersToSquare,
    getLineAttackersToSquare: getLineAttackersToSquare,
    getKingAttackersToSquare: getKingAttackersToSquare,
    getSquareAttackers: getSquareAttackers,
    getSquareDefenders: getSquareDefenders,
    getAttackersToSquare: getAttackersToSquare,
    getCheapestAttackerToSquare: getCheapestAttackerToSquare,
    buildBoardVisionMap: buildBoardVisionMap,
    findLineShieldResponsibilities: findLineShieldResponsibilities,
    evaluateMoveExposesValuableBehindShield: evaluateMoveExposesValuableBehindShield,
    getPinShieldPenalty: getShieldPenaltyForPiece,
    isHardPinShieldExposure: isHardShieldExposure
  };
})(typeof self !== "undefined" ? self : window);
