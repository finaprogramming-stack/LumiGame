const { randomInt } = require("node:crypto");
const { roundCoins } = require("./money");
const { HttpError } = require("./http-error");
const { WAGER_ERROR_MESSAGE, isValidWager } = require("./game-rules");

const FLOOR_COUNT = 8;
const HOUSE_RETURN = 0.99;

function multiplierFor(safePicks) {
  if (!Number.isInteger(safePicks) || safePicks < 0 || safePicks > FLOOR_COUNT) {
    throw new Error("Некорректное количество пройденных этажей.");
  }
  /* до первого хода выплаты нет, поэтому стартовый множитель ровно 1.00,
     а не 0.97 — иначе игрок видит в интерфейсе «×0,97» без возможности кэшаута */
  if (safePicks === 0) return 1;
  return Math.floor(HOUSE_RETURN * (2 ** safePicks) * 100) / 100;
}

function startRound(wager) {
  if (!isValidWager(wager)) throw new HttpError(400, WAGER_ERROR_MESSAGE);
  return {
    wager,
    safeTiles: Array.from({ length: FLOOR_COUNT }, () => randomInt(0, 2)),
    opened: [],
    currentFloor: 0,
    multiplier: multiplierFor(0),
    status: "active",
  };
}

function revealTile(round, tile) {
  if (!round || round.status !== "active") throw new HttpError(409, "Нет активного раунда в Башне.");
  if (round.currentFloor >= FLOOR_COUNT) throw new HttpError(409, "Башня уже пройдена. Забери выплату.");
  if (!Number.isInteger(tile) || tile < 0 || tile > 1) throw new HttpError(400, "Выбери одну из двух плиток.");

  const floor = round.currentFloor;
  if (tile !== round.safeTiles[floor]) {
    round.status = "lost";
    round.failedTile = { floor, tile };
    return { result: "trap", payout: 0 };
  }

  round.opened.push({ floor, tile });
  round.currentFloor += 1;
  round.multiplier = multiplierFor(round.currentFloor);
  return { result: "safe", payout: 0 };
}

function cashOut(round) {
  if (!round || round.status !== "active") throw new HttpError(409, "Нет активного раунда в Башне.");
  if (round.currentFloor === 0) throw new HttpError(400, "Сначала выбери безопасную плитку.");
  round.status = "cashed_out";
  return {
    result: "cashed_out",
    payout: roundCoins(round.wager * round.multiplier),
  };
}

function publicRound(round, revealFailedTile = false) {
  if (!round) return null;
  const result = {
    wager: round.wager,
    currentFloor: round.currentFloor,
    opened: round.opened.map((entry) => ({ ...entry })),
    multiplier: round.multiplier,
    status: round.status,
  };
  if (revealFailedTile && round.failedTile) result.failedTile = { ...round.failedTile };
  return result;
}

module.exports = { FLOOR_COUNT, multiplierFor, startRound, revealTile, cashOut, publicRound };
