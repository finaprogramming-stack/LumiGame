const { randomInt } = require("node:crypto");
const { roundCoins } = require("./money");
const { HttpError } = require("./http-error");
const { WAGER_ERROR_MESSAGE, isValidWager } = require("./game-rules");

const BOARD_SIZE = 25;
const HOUSE_RETURN = 0.97;

function validateMineCount(mineCount) {
  if (!Number.isInteger(mineCount) || mineCount < 1 || mineCount > BOARD_SIZE - 1) {
    throw new HttpError(400, "Выбери от 1 до 24 мин. На поле всегда останется безопасная клетка.");
  }
}

function multiplierFor(mineCount, safePicks) {
  validateMineCount(mineCount);
  if (!Number.isInteger(safePicks) || safePicks < 0 || safePicks > BOARD_SIZE - mineCount) {
    throw new Error("Некорректное количество открытых клеток.");
  }
  if (safePicks === 0) return 1;
  let probability = 1;
  for (let pick = 0; pick < safePicks; pick += 1) {
    probability *= (BOARD_SIZE - mineCount - pick) / (BOARD_SIZE - pick);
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
    mineIndexes: [...mineIndexes],
    opened: [],
    status: "active",
    multiplier: 1,
  };
}

function revealCell(round, index) {
  if (!round || round.status !== "active") throw new HttpError(409, "Нет активного раунда в Минах.");
  if (!Number.isInteger(index) || index < 0 || index >= BOARD_SIZE) {
    throw new HttpError(400, "Выбери клетку на поле.");
  }
  if (round.opened.includes(index)) throw new HttpError(400, "Эта клетка уже открыта.");

  round.opened.push(index);
  if (round.mineIndexes.includes(index)) {
    round.status = "lost";
    round.multiplier = 0;
    return { result: "mine", payout: 0 };
  }

  round.multiplier = multiplierFor(round.mineCount, round.opened.length);
  if (round.opened.length === BOARD_SIZE - round.mineCount) {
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
    opened: [...round.opened],
    status: round.status,
    multiplier: round.multiplier,
  };
  if (revealMines) result.mineIndexes = [...round.mineIndexes];
  return result;
}

module.exports = { startRound, revealCell, cashOut, publicRound, multiplierFor };
