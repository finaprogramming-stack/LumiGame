const { randomInt } = require("node:crypto");
const { roundCoins } = require("./money");
const { HttpError } = require("./http-error");
const { WAGER_ERROR_MESSAGE, isValidWager } = require("./game-rules");

const MULTIPLIER_RATE = 10_000;
const MAX_AUTO_CASHOUT_TARGET = 49.9;
const SAMPLE_SCALE = 1_000_000_000;

function crashMultiplierForSampleUnits(sampleUnits) {
  if (!Number.isSafeInteger(sampleUnits) || sampleUnits < 0 || sampleUnits >= SAMPLE_SCALE) {
    throw new Error("Некорректный результат RNG в Crash.");
  }
  const denominator = SAMPLE_SCALE - sampleUnits;
  const crashCents = Math.floor((99 * SAMPLE_SCALE - 1) / denominator) + 1;
  return Math.min(50, Math.max(1, crashCents / 100));
}

function multiplierAt(elapsedMs) {
  if (!Number.isFinite(elapsedMs) || elapsedMs < 0) throw new Error("Некорректное время раунда Crash.");
  return Math.min(50, Math.floor(Math.exp(elapsedMs / MULTIPLIER_RATE) * 100) / 100);
}

function timeAt(multiplier) {
  return Math.ceil(Math.log(multiplier) * MULTIPLIER_RATE);
}

function startRound(wager, autoCashoutTarget = null, now = Date.now()) {
  if (!isValidWager(wager)) throw new HttpError(400, WAGER_ERROR_MESSAGE);
  if (autoCashoutTarget !== null
    && (!Number.isFinite(autoCashoutTarget) || autoCashoutTarget < 1.1 || autoCashoutTarget > MAX_AUTO_CASHOUT_TARGET)) {
    throw new HttpError(400, `Авто-кэшаут должен быть от 1,10x до ${MAX_AUTO_CASHOUT_TARGET.toFixed(2).replace(".", ",")}x.`);
  }
  const sampleUnits = randomInt(0, SAMPLE_SCALE);
  const crashMultiplier = crashMultiplierForSampleUnits(sampleUnits);
  return {
    wager,
    startedAt: now,
    crashMultiplier,
    autoCashoutTarget,
    status: "active",
  };
}

function updateRound(round, now = Date.now()) {
  if (!round || round.status !== "active") return null;
  const elapsedMs = Math.max(0, now - round.startedAt);
  const crashAtMs = timeAt(round.crashMultiplier);
  if (round.autoCashoutTarget !== null
    && timeAt(round.autoCashoutTarget) < crashAtMs
    && elapsedMs >= timeAt(round.autoCashoutTarget)) {
    round.status = "cashed_out";
    round.payout = roundCoins(round.wager * round.autoCashoutTarget);
    round.resultMultiplier = round.autoCashoutTarget;
    return { result: "auto_cashed_out", payout: round.payout };
  }
  if (elapsedMs >= crashAtMs) {
    round.status = "crashed";
    round.payout = 0;
    round.resultMultiplier = round.crashMultiplier;
    return { result: "crashed", payout: 0 };
  }
  return null;
}

function cashOut(round, now = Date.now()) {
  if (!round || round.status !== "active") throw new HttpError(409, "Нет активного раунда Crash.");
  const automaticResult = updateRound(round, now);
  if (automaticResult) return automaticResult;
  const currentMultiplier = multiplierAt(now - round.startedAt);
  round.status = "cashed_out";
  round.resultMultiplier = currentMultiplier;
  round.payout = roundCoins(round.wager * currentMultiplier);
  return { result: "cashed_out", payout: round.payout };
}

function publicRound(round, now = Date.now()) {
  if (!round) return null;
  return {
    wager: round.wager,
    startedAt: round.startedAt,
    autoCashoutTarget: round.autoCashoutTarget,
    currentMultiplier: round.status === "active"
      ? multiplierAt(now - round.startedAt)
      : round.resultMultiplier,
    status: round.status,
    ...(round.status === "active" ? {} : {
      resultMultiplier: round.resultMultiplier,
      payout: round.payout,
    }),
  };
}

module.exports = {
  MAX_AUTO_CASHOUT_TARGET,
  SAMPLE_SCALE,
  crashMultiplierForSampleUnits,
  multiplierAt,
  timeAt,
  startRound,
  updateRound,
  cashOut,
  publicRound,
};
