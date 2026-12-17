const { randomInt, randomBytes } = require("node:crypto");
const { roundCoins } = require("./money");
const { HttpError } = require("./http-error");
const { WAGER_ERROR_MESSAGE, isValidWager } = require("./game-rules");

const MULTIPLIER_RATE = 10_000;
const MAX_AUTO_CASHOUT_TARGET = 49.9;
const MAX_CRASH_MULTIPLIER = 50;
const SAMPLE_SCALE = 1_000_000_000;
const ROUND_WAIT_MS = 7_000;
const ROUND_PAUSE_MS = 4_000;
/* Лента раундов Crash держится в файле истории и отдаётся клиенту
   целиком: обрезка на 12 чипах убрана, листать можно далеко вбок. */
const ROUND_HISTORY_LIMIT = 200;
/* Потолок выплат раунда по банку всех ставок, собранных до старта полёта:
   - банк выше 1 000 000 — раунд отдаёт не больше 2% банка;
   - банк от 500 000 до 1 000 000 — не больше суммы ставок (100% банка);
   - банк ниже 500 000 — потолка нет, работает обычный RNG (RTP ~99%). */
const POOL_HIGH_THRESHOLD = 1_000_000;
const POOL_MID_THRESHOLD = 500_000;
const POOL_HIGH_PAYOUT_RATIO = 0.02;
const POOL_MID_PAYOUT_RATIO = 1;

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

/* Бюджет выплат раунда: сколько монет раунд имеет право выдать игрокам.
   Infinity — раунд не ограничен (банк ниже среднего порога). */
function crashPoolPayoutBudget(pool) {
  const total = Number(pool);
  if (!Number.isFinite(total) || total <= 0) return Infinity;
  if (total > POOL_HIGH_THRESHOLD) return total * POOL_HIGH_PAYOUT_RATIO;
  if (total >= POOL_MID_THRESHOLD) return total * POOL_MID_PAYOUT_RATIO;
  return Infinity;
}

/* Обязательные выплаты раунда при краше на multiplier: срабатывают только
   авто-кэшауты с целью строго ниже краша (при равенстве времени краш
   приходит раньше — та же логика, что в updateRound). Ручной кэшаут
   зависит от клика игрока, поэтому в гарантированные выплаты не входит. */
function committedCrashPayout(bets, multiplier) {
  if (!Array.isArray(bets) || !Number.isFinite(multiplier)) return 0;
  return bets.reduce((total, bet) => {
    const wager = Number(bet?.wager);
    const target = bet?.autoCashoutTarget == null ? null : Number(bet.autoCashoutTarget);
    if (!Number.isFinite(wager) || wager <= 0) return total;
    if (target === null || !Number.isFinite(target) || target >= multiplier) return total;
    return total + roundCoins(wager * target);
  }, 0);
}

/* Максимальная точка краша, при которой обязательные выплаты раунда
   укладываются в бюджет. Выплаты кусочно-постоянны по множителю: они
   меняются только в точках авто-кэшаута, поэтому безопасный потолок —
   самая высокая цель, на которой выплаты ещё не превышают бюджет
   (на самой цели её авто-кэшаут ещё не срабатывает). */
function maxCrashMultiplierForBets(bets, budget) {
  if (!Number.isFinite(budget)) return Infinity;
  const list = (Array.isArray(bets) ? bets : [])
    .map((bet) => ({
      wager: Number(bet?.wager),
      autoCashoutTarget: bet?.autoCashoutTarget == null ? null : Number(bet.autoCashoutTarget),
    }))
    .filter((bet) => Number.isFinite(bet.wager) && bet.wager > 0);
  if (list.length === 0) return Infinity;
  if (committedCrashPayout(list, MAX_CRASH_MULTIPLIER) <= budget) return Infinity;
  const targets = [...new Set(list
    .map((bet) => bet.autoCashoutTarget)
    .filter((target) => target !== null && Number.isFinite(target) && target > 1 && target < MAX_CRASH_MULTIPLIER))]
    .sort((left, right) => left - right);
  let limit = 1;
  for (const target of targets) {
    if (committedCrashPayout(list, target) > budget) break;
    limit = target;
  }
  return limit;
}

/* Общая проверка ставки: нужна и для полёта, и для ставки,
   отложенной до следующего окна приёма. */
function assertBet(wager, autoCashoutTarget = null) {
  if (!isValidWager(wager)) throw new HttpError(400, WAGER_ERROR_MESSAGE);
  if (autoCashoutTarget !== null
    && (!Number.isFinite(autoCashoutTarget) || autoCashoutTarget < 1.1 || autoCashoutTarget > MAX_AUTO_CASHOUT_TARGET)) {
    throw new HttpError(400, `Авто-кэшаут должен быть от 1,10x до ${MAX_AUTO_CASHOUT_TARGET.toFixed(2).replace(".", ",")}x.`);
  }
}

function startRound(wager, autoCashoutTarget = null, now = Date.now(), options = {}) {
  assertBet(wager, autoCashoutTarget);
  const sharedMultiplier = options.crashMultiplier == null ? null : Number(options.crashMultiplier);
  if (sharedMultiplier !== null && (!Number.isFinite(sharedMultiplier) || sharedMultiplier < 1 || sharedMultiplier > MAX_CRASH_MULTIPLIER)) {
    throw new Error("Некорректная точка краша общего раунда Crash.");
  }
  /* Общий стол фиксирует точку краша только в конце окна ставок — по банку
     всех игроков раунда. До этого момента у ставки точки краша нет. */
  const crashMultiplier = options.crashPending === true && sharedMultiplier === null
    ? null
    : sharedMultiplier ?? crashMultiplierForSampleUnits(randomInt(0, SAMPLE_SCALE));
  return {
    wager,
    startedAt: now,
    crashMultiplier,
    autoCashoutTarget,
    status: "active",
    ...(options.tableId ? { tableId: options.tableId } : {}),
  };
}

function updateRound(round, now = Date.now()) {
  if (!round || round.status !== "active") return null;
  /* окно ставок ещё не закрыто — точки краша у ставки пока нет */
  if (!Number.isFinite(round.crashMultiplier)) return null;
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
  if (!Number.isFinite(round.crashMultiplier)) {
    throw new HttpError(409, "Полёт ещё не начался: точка краша фиксируется на старте полёта.");
  }
  const automaticResult = updateRound(round, now);
  if (automaticResult) return automaticResult;
  const currentMultiplier = multiplierAt(Math.max(0, now - round.startedAt));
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
      ? multiplierAt(Math.max(0, now - round.startedAt))
      : round.resultMultiplier,
    status: round.status,
    ...(round.status === "active" ? {} : {
      resultMultiplier: round.resultMultiplier,
      payout: round.payout,
    }),
  };
}

/* =========================================================
   Общий стол Crash: раунды идут по часам сервера и одинаковы
   для всех игроков. Ставки принимаются в окне ожидания,
   полёт стартует сам, история последних раундов переживает
   перезапуск процесса (её сохраняет вызывающая сторона).
   ========================================================= */

function normalizeHistoryEntry(entry) {
  if (!entry || typeof entry !== "object") return null;
  const crashMultiplier = Number(entry.crashMultiplier);
  const index = Number(entry.index);
  if (typeof entry.id !== "string" || !entry.id) return null;
  if (!Number.isInteger(index) || index < 1) return null;
  if (!Number.isFinite(crashMultiplier) || crashMultiplier < 1 || crashMultiplier > 50) return null;
  return {
    id: entry.id,
    index,
    crashMultiplier,
    crashedAt: typeof entry.crashedAt === "string" ? entry.crashedAt : null,
  };
}

function createRoundTable(options = {}) {
  const waitMs = Number.isFinite(options.waitMs) ? options.waitMs : ROUND_WAIT_MS;
  const pauseMs = Number.isFinite(options.pauseMs) ? options.pauseMs : ROUND_PAUSE_MS;
  const historyLimit = Number.isInteger(options.historyLimit) ? options.historyLimit : ROUND_HISTORY_LIMIT;
  const sample = typeof options.sample === "function" ? options.sample : () => randomInt(0, SAMPLE_SCALE);
  const onRoundFinished = typeof options.onRoundFinished === "function" ? options.onRoundFinished : null;
  const collectBets = typeof options.collectBets === "function" ? options.collectBets : null;
  const onRoundLocked = typeof options.onRoundLocked === "function" ? options.onRoundLocked : null;
  const bankBudget = typeof options.bankBudget === "function" ? options.bankBudget : null;

  const state = {
    round: null,
    history: Array.isArray(options.history)
      ? options.history.map(normalizeHistoryEntry).filter(Boolean).slice(-historyLimit)
      : [],
    sequence: 0,
  };
  state.sequence = state.history.reduce((max, entry) => Math.max(max, entry.index), 0);

  function scheduleRound(startAt) {
    const bettingEndsAt = startAt + waitMs;
    state.sequence += 1;
    return {
      id: randomBytes(16).toString("hex"),
      index: state.sequence,
      /* случайный кандидат точки краша: клиенту он не раскрывается,
         окончательная точка фиксируется в lockRound() на закрытии окна ставок */
      rngMultiplier: crashMultiplierForSampleUnits(sample()),
      crashMultiplier: null,
      betsLocked: false,
      pool: 0,
      betCount: 0,
      bettingStartsAt: startAt,
      bettingEndsAt,
      flightStartAt: bettingEndsAt,
      crashAt: null,
      pauseEndsAt: null,
      finished: false,
    };
  }

  /* Окно ставок закрылось — фиксируем точку краша раунда по банку всех
     игроков, которые успели поставить до старта полёта. Случайный кандидат
     ограничивается сверху потолком выплат (см. crashPoolPayoutBudget):
     раунд не может выдать больше, чем ему разрешает его банк. */
  function lockRound(round, now) {
    if (!round || round.betsLocked || now < round.bettingEndsAt) return round;
    let bets = [];
    if (collectBets) {
      try {
        const collected = collectBets({
          id: round.id,
          index: round.index,
          bettingStartsAt: round.bettingStartsAt,
          bettingEndsAt: round.bettingEndsAt,
          flightStartAt: round.flightStartAt,
        }, now);
        if (Array.isArray(collected)) bets = collected;
      } catch (error) {
        bets = [];
        console.error("Crash round bets collection failed.", { error: error?.name || "UnknownError" });
      }
    }
    const pool = bets.reduce((total, bet) => {
      const wager = Number(bet?.wager);
      return Number.isFinite(wager) && wager > 0 ? total + wager : total;
    }, 0);
    /* Банк казино тоже ограничивает раунд: даже если все ставки заберут
       на самой точке краша, сумма выплат не может превысить бюджет банка
       (при нулевом банке раунд крашится на 1.00x — выигрыша нет). */
    let roundBankBudget = Infinity;
    if (bankBudget && pool > 0) {
      try {
        const value = Number(bankBudget({ pool, betCount: bets.length }));
        if (Number.isFinite(value)) roundBankBudget = Math.max(0, value);
      } catch (error) {
        console.error("Crash round bank budget failed.", { error: error?.name || "UnknownError" });
      }
    }
    let limit = Math.min(
      MAX_CRASH_MULTIPLIER,
      maxCrashMultiplierForBets(bets, Math.min(crashPoolPayoutBudget(pool), roundBankBudget)),
    );
    if (Number.isFinite(roundBankBudget) && pool > 0) {
      const bankLimitCents = Math.floor((roundBankBudget / pool) * 100 + 1e-6);
      limit = Math.min(limit, Math.max(1, bankLimitCents / 100));
    }
    const limitCents = Math.floor(limit * 100 + 1e-6);
    const crashMultiplier = Math.min(round.rngMultiplier, Math.max(1, limitCents / 100));
    round.betsLocked = true;
    round.pool = pool;
    round.betCount = bets.length;
    round.crashMultiplier = crashMultiplier;
    round.crashAt = round.bettingEndsAt + timeAt(crashMultiplier);
    round.pauseEndsAt = round.crashAt + pauseMs;
    if (onRoundLocked) {
      try {
        onRoundLocked({
          id: round.id,
          index: round.index,
          crashMultiplier,
          pool,
          betCount: bets.length,
        });
      } catch (error) {
        /* не смогли раздать ставкам точку краша — пробуем ещё раз на следующем тике */
        round.betsLocked = false;
        round.crashMultiplier = null;
        round.crashAt = null;
        round.pauseEndsAt = null;
        console.error("Crash round lock callback failed.", { error: error?.name || "UnknownError" });
      }
    }
    return round;
  }

  function settle(round) {
    if (!round || round.finished) return;
    round.finished = true;
    const entry = {
      id: round.id,
      index: round.index,
      crashMultiplier: round.crashMultiplier,
      crashedAt: new Date(round.crashAt).toISOString(),
    };
    state.history = [...state.history, entry].slice(-historyLimit);
    if (onRoundFinished) onRoundFinished(entry, state.history.slice());
  }

  function advance(now = Date.now()) {
    if (!state.round) {
      state.round = scheduleRound(now);
      return state.round;
    }
    lockRound(state.round, now);
    let guard = 0;
    while (state.round.pauseEndsAt !== null && now >= state.round.pauseEndsAt && guard < 32) {
      const finishedRound = state.round;
      settle(finishedRound);
      const nextStart = now - finishedRound.pauseEndsAt > pauseMs * 3 ? now : finishedRound.pauseEndsAt;
      state.round = scheduleRound(nextStart);
      lockRound(state.round, now);
      guard += 1;
    }
    return state.round;
  }

  function phaseOf(round, now) {
    if (now < round.bettingEndsAt) return "waiting";
    if (round.crashAt === null || now < round.crashAt) return "flying";
    return "crashed";
  }

  function currentRound(now = Date.now()) {
    const round = advance(now);
    return { ...round, phase: phaseOf(round, now) };
  }

  function publicRound(now = Date.now()) {
    const round = advance(now);
    const phase = phaseOf(round, now);
    return {
      id: round.id,
      index: round.index,
      phase,
      bettingStartsAt: round.bettingStartsAt,
      bettingEndsAt: round.bettingEndsAt,
      flightStartAt: round.flightStartAt,
      currentMultiplier: phase === "waiting"
        ? 1
        : phase === "flying"
          ? multiplierAt(now - round.flightStartAt)
          : round.crashMultiplier,
      ...(phase === "crashed"
        ? {
          crashMultiplier: round.crashMultiplier,
          crashedAt: new Date(round.crashAt).toISOString(),
          nextRoundAt: round.pauseEndsAt,
        }
        : {}),
    };
  }

  /* ставка принимается только в окне ожидания: полёт один для всех;
     точка краша ещё не известна — она фиксируется на закрытии окна ставок */
  function bettingRound(now = Date.now()) {
    const round = advance(now);
    if (phaseOf(round, now) !== "waiting") return null;
    return {
      id: round.id,
      index: round.index,
      flightStartAt: round.flightStartAt,
    };
  }

  return {
    advance,
    publicRound,
    currentRound,
    bettingRound,
    phase: (now = Date.now()) => phaseOf(advance(now), now),
    history: () => state.history.slice(),
    waitMs,
    pauseMs,
  };
}

module.exports = {
  MAX_AUTO_CASHOUT_TARGET,
  MAX_CRASH_MULTIPLIER,
  SAMPLE_SCALE,
  ROUND_WAIT_MS,
  ROUND_PAUSE_MS,
  ROUND_HISTORY_LIMIT,
  POOL_HIGH_THRESHOLD,
  POOL_MID_THRESHOLD,
  POOL_HIGH_PAYOUT_RATIO,
  POOL_MID_PAYOUT_RATIO,
  crashMultiplierForSampleUnits,
  crashPoolPayoutBudget,
  committedCrashPayout,
  maxCrashMultiplierForBets,
  multiplierAt,
  timeAt,
  assertBet,
  startRound,
  updateRound,
  cashOut,
  publicRound,
  createRoundTable,
};
