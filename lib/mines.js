const { randomInt } = require("node:crypto");
const { roundCoins } = require("./money");
const { HttpError } = require("./http-error");
const { WAGER_ERROR_MESSAGE, isValidWager } = require("./game-rules");

const BOARD_ROWS = 5;
const BOARD_COLUMNS = 5;
const BOARD_SIZE = BOARD_ROWS * BOARD_COLUMNS;
const LEGACY_BOARD_SIZE = 25;
const HOUSE_RETURN = 0.99;

function boardSizeFor(round) {
  return Number.isInteger(round?.boardSize) ? round.boardSize : LEGACY_BOARD_SIZE;
}

function validateMineCount(mineCount, boardSize = BOARD_SIZE) {
  if (!Number.isInteger(mineCount) || mineCount < 1 || mineCount > boardSize - 1) {
    throw new HttpError(400, `Выбери от 1 до ${boardSize - 1} мин. На поле всегда останется безопасная клетка.`);
  }
}

function multiplierFor(mineCount, safePicks, boardSize = BOARD_SIZE) {
  validateMineCount(mineCount, boardSize);
  if (!Number.isInteger(safePicks) || safePicks < 0 || safePicks > boardSize - mineCount) {
    throw new Error("Некорректное количество открытых клеток.");
  }
  if (safePicks === 0) return 1;
  let probability = 1;
  for (let pick = 0; pick < safePicks; pick += 1) {
    probability *= (boardSize - mineCount - pick) / (boardSize - pick);
  }
  return Math.floor((HOUSE_RETURN / probability) * 100) / 100;
}

function startRound(wager, mineCount) {
  if (!isValidWager(wager)) throw new HttpError(400, WAGER_ERROR_MESSAGE);
  validateMineCount(mineCount);
  const mineIndexes = new Set();
  while (mineIndexes.size < mineCount) mineIndexes.add(randomInt(0, BOARD_SIZE));
  return {
    wager,
    mineCount,
    boardSize: BOARD_SIZE,
    mineIndexes: [...mineIndexes],
    opened: [],
    status: "active",
    multiplier: 1,
  };
}

function revealCell(round, index) {
  if (!round || round.status !== "active") throw new HttpError(409, "Нет активного раунда в Минах.");
  const boardSize = boardSizeFor(round);
  if (!Number.isInteger(index) || index < 0 || index >= boardSize) {
    throw new HttpError(400, "Выбери клетку на поле.");
  }
  if (round.opened.includes(index)) throw new HttpError(400, "Эта клетка уже открыта.");

  round.opened.push(index);
  if (round.mineIndexes.includes(index)) {
    round.status = "lost";
    round.multiplier = 0;
    return { result: "mine", payout: 0 };
  }

  round.multiplier = multiplierFor(round.mineCount, round.opened.length, boardSize);
  if (round.opened.length === boardSize - round.mineCount) {
    round.status = "won";
    return { result: "won", payout: roundCoins(round.wager * round.multiplier) };
  }
  return { result: "safe", payout: 0 };
}

function cashOut(round) {
  if (!round || round.status !== "active") throw new HttpError(409, "Нет активного раунда в Минах.");
  if (round.opened.length === 0) throw new HttpError(400, "Сначала открой хотя бы одну безопасную клетку.");
  round.status = "cashed_out";
  return {
    result: "cashed_out",
    payout: roundCoins(round.wager * round.multiplier),
  };
}

function publicRound(round, revealMines = false) {
  if (!round) return null;
  const result = {
    wager: round.wager,
    mineCount: round.mineCount,
    boardSize: boardSizeFor(round),
    opened: [...round.opened],
    status: round.status,
    multiplier: round.multiplier,
  };
  if (revealMines) result.mineIndexes = [...round.mineIndexes];
  return result;
}

module.exports = { startRound, revealCell, cashOut, publicRound, multiplierFor };
