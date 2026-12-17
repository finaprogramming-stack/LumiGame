const { randomBytes } = require("node:crypto");
const { roundCoins } = require("./money");

/* =========================================================
   Банк выигрышей казино за скользящие 24 часа.

   Для каждой игры и для казино в целом считаются поступления
   (ставки) и выплаты за последние 24 часа:
     funds_24h   — сумма ставок;
     payouts_24h — сумма выплат;
     bank_24h    = funds_24h − payouts_24h.
   Выплата не может превышать bank_24h своей игры и общий
   bank_24h казино. Что делать с превышением, решает режим:
     trim   — урезать выплату до остатка банка;
     reject — отклонить выплату целиком;
     pause  — отклонить выплату и приостановить игру до начала
              следующего часа UTC (пока окно не прокрутится).

   Поступления и выплаты лежат в часовых корзинах UTC, а точные
   границы скользящего окна добираются из журнала транзакций за
   два неполных часа на краях окна. Этот модуль ничего не знает о
   файлах и HTTP: состояние приходит снаружи, время передаётся
   параметром now — так логику удобно проверять тестами.
   ========================================================= */

const HOUR_MS = 60 * 60 * 1000;
const WINDOW_HOURS = 24;
const WINDOW_MS = WINDOW_HOURS * HOUR_MS;
/* Журнал транзакций живёт на два часа дольше окна: это запас для
   точного подсчёта неполных часов на краях скользящего окна. */
const TRANSACTION_RETENTION_MS = WINDOW_MS + 2 * HOUR_MS;
const LIMIT_LOG_RETENTION_MS = 7 * 24 * HOUR_MS;
const LIMIT_LOG_LIMIT = 500;
const BANK_MODES = Object.freeze(["trim", "reject", "pause"]);
const DEFAULT_BANK_MODE = "trim";
const TRANSACTION_TYPES = Object.freeze(["wager", "refund", "payout"]);
const TRANSACTION_STATUSES = Object.freeze(["applied", "trimmed", "rejected"]);
const BANK_GAMES = Object.freeze([
  Object.freeze({ id: "slots", name: "Слоты" }),
  Object.freeze({ id: "roulette", name: "Рулетка" }),
  Object.freeze({ id: "blackjack", name: "Блэкджек" }),
  Object.freeze({ id: "crash", name: "Crash" }),
  Object.freeze({ id: "plinko", name: "Плинко" }),
  Object.freeze({ id: "limbo", name: "Лимбо" }),
  Object.freeze({ id: "hilo", name: "Хай-лоу" }),
  Object.freeze({ id: "keno", name: "Кено" }),
  Object.freeze({ id: "dice", name: "Кости" }),
  Object.freeze({ id: "coinflip", name: "Монетка" }),
  Object.freeze({ id: "mines", name: "Мины" }),
  Object.freeze({ id: "tower", name: "Башня" }),
]);
const GAME_NAMES = Object.freeze(Object.fromEntries(BANK_GAMES.map((game) => [game.id, game.name])));

function normalizeNow(now) {
  const value = Number(now);
  return Number.isFinite(value) && value > 0 ? Math.trunc(value) : Date.now();
}

/* Суммы в монетах с точностью до сотой; отрицательные значения
   (например, возврат ставки) тоже допустимы. */
function signedCoins(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  try {
    return (value < 0 ? -1 : 1) * roundCoins(Math.abs(value));
  } catch {
    return 0;
  }
}

function coinValue(value) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return 0;
  try {
    return roundCoins(value);
  } catch {
    return 0;
  }
}

function normalizeGameId(game) {
  if (typeof game !== "string") return null;
  const value = game.trim().toLowerCase();
  if (!value || value.length > 40 || !/^[a-z0-9_-]+$/.test(value)) return null;
  return value;
}

function normalizeUserId(userId) {
  return typeof userId === "string" && userId.length > 0 && userId.length <= 80 ? userId : null;
}

function newId() {
  return randomBytes(8).toString("hex");
}

/* Номер часа UTC: целое число часов от начала эпохи. */
function hourIndexFor(now = Date.now()) {
  return Math.floor(normalizeNow(now) / HOUR_MS);
}

function hourStartFor(hourIndex) {
  return Number(hourIndex) * HOUR_MS;
}

function createBankState() {
  return {
    version: 1,
    settings: { mode: DEFAULT_BANK_MODE, pausedGames: {} },
    hourly: {},
    totalHourly: {},
    transactions: [],
    limits: [],
  };
}

function normalizeBuckets(raw) {
  const buckets = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return buckets;
  for (const [hourKey, value] of Object.entries(raw)) {
    if (!/^-?\d+$/.test(hourKey) || !value || typeof value !== "object" || Array.isArray(value)) continue;
    const funds = signedCoins(Number(value.funds));
    const payouts = coinValue(Number(value.payouts));
    if (funds === 0 && payouts === 0) continue;
    buckets[hourKey] = { funds, payouts };
  }
  return buckets;
}

function normalizeHourlyGames(raw) {
  const result = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return result;
  for (const [game, buckets] of Object.entries(raw)) {
    const gameId = normalizeGameId(game);
    if (!gameId) continue;
    const normalized = normalizeBuckets(buckets);
    if (Object.keys(normalized).length > 0) result[gameId] = normalized;
  }
  return result;
}

function normalizePausedGames(raw) {
  const paused = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return paused;
  for (const [game, until] of Object.entries(raw)) {
    const gameId = normalizeGameId(game);
    const value = Number(until);
    if (gameId && Number.isFinite(value) && value > 0) paused[gameId] = Math.trunc(value);
  }
  return paused;
}

function normalizeTransactions(raw) {
  if (!Array.isArray(raw)) return [];
  const items = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    const at = Number(entry.at);
    const game = normalizeGameId(entry.game);
    const amount = coinValue(Number(entry.amount));
    if (!Number.isFinite(at) || at <= 0 || !game || !(amount > 0)) continue;
    if (!TRANSACTION_TYPES.includes(entry.type)) continue;
    const transaction = {
      id: typeof entry.id === "string" && entry.id ? entry.id.slice(0, 64) : newId(),
      at: Math.trunc(at),
      game,
      type: entry.type,
      amount,
      userId: normalizeUserId(entry.userId),
      status: TRANSACTION_STATUSES.includes(entry.status) ? entry.status : "applied",
    };
    if (entry.requested !== undefined) {
      const requested = coinValue(Number(entry.requested));
      if (requested > 0) transaction.requested = requested;
    }
    items.push(transaction);
  }
  return items;
}

function normalizeLimits(raw) {
  if (!Array.isArray(raw)) return [];
  const items = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    const at = Number(entry.at);
    const game = normalizeGameId(entry.game);
    const requested = coinValue(Number(entry.requested));
    if (!Number.isFinite(at) || at <= 0 || !game || !(requested > 0)) continue;
    items.push({
      id: typeof entry.id === "string" && entry.id ? entry.id.slice(0, 64) : newId(),
      at: Math.trunc(at),
      game,
      mode: BANK_MODES.includes(entry.mode) ? entry.mode : DEFAULT_BANK_MODE,
      requested,
      paid: coinValue(Number(entry.paid)),
      availableGame: coinValue(Number(entry.availableGame)),
      availableTotal: coinValue(Number(entry.availableTotal)),
      reason: typeof entry.reason === "string" && entry.reason ? entry.reason.slice(0, 64) : "exceeds_game_bank",
    });
  }
  return items;
}

function normalizeBankState(raw) {
  const state = createBankState();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return state;
  const settings = raw.settings && typeof raw.settings === "object" && !Array.isArray(raw.settings)
    ? raw.settings
    : {};
  state.settings = {
    mode: BANK_MODES.includes(settings.mode) ? settings.mode : DEFAULT_BANK_MODE,
    pausedGames: normalizePausedGames(settings.pausedGames),
  };
  state.hourly = normalizeHourlyGames(raw.hourly);
  state.totalHourly = normalizeBuckets(raw.totalHourly);
  state.transactions = normalizeTransactions(raw.transactions);
  state.limits = normalizeLimits(raw.limits);
  return state;
}

/* =========================================================
   Скользящее окно 24 часа.

   Окно [end − 24ч, end] разбивается на три части:
     • голова — неполный первый час: суммы берутся из транзакций;
     • середина — целые часовые корзины: суммы берутся из hourly;
     • хвост — неполный текущий час: суммы берутся из транзакций.
   Так результат точный до миллисекунды, а пересчитывать всю
   историю не нужно: в корзинах максимум 24 записи на игру.
   ========================================================= */

function windowBounds(now) {
  const end = normalizeNow(now);
  const start = end - WINDOW_MS;
  const firstFullHour = Math.ceil(start / HOUR_MS);
  const currentHour = Math.floor(end / HOUR_MS);
  return {
    start,
    end,
    firstFullHour,
    lastFullHourExclusive: currentHour,
    headEnd: hourStartFor(firstFullHour),
    tailStart: hourStartFor(currentHour),
  };
}

function sumBuckets(buckets, firstHour, lastHourExclusive) {
  let funds = 0;
  let payouts = 0;
  if (!buckets) return { funds, payouts };
  for (const [hourKey, value] of Object.entries(buckets)) {
    const hour = Number(hourKey);
    if (!Number.isInteger(hour) || hour < firstHour || hour >= lastHourExclusive) continue;
    funds += value.funds;
    payouts += value.payouts;
  }
  return { funds, payouts };
}

/* Суммы транзакций в полуинтервале [from, to) по одной игре или по всем. */
function sumTransactions(transactions, { from, to, game = null }) {
  let funds = 0;
  let payouts = 0;
  if (!Array.isArray(transactions) || !(to > from)) return { funds, payouts };
  for (const entry of transactions) {
    if (entry.at < from || entry.at >= to) continue;
    if (game !== null && entry.game !== game) continue;
    if (entry.type === "wager") funds += entry.amount;
    else if (entry.type === "refund") funds -= entry.amount;
    else if (entry.type === "payout") payouts += entry.amount;
  }
  return { funds, payouts };
}

/* Итоги окна: game === null — общий банк казино, иначе банк игры. */
function windowTotals(state, now = Date.now(), game = null) {
  const bounds = windowBounds(now);
  const buckets = game === null ? state.totalHourly : (state.hourly[game] || {});
  const full = sumBuckets(buckets, bounds.firstFullHour, bounds.lastFullHourExclusive);
  const head = sumTransactions(state.transactions, {
    from: bounds.start,
    to: Math.min(bounds.headEnd, bounds.end + 1),
    game,
  });
  const tail = sumTransactions(state.transactions, {
    from: Math.max(bounds.tailStart, bounds.start),
    to: bounds.end + 1,
    game,
  });
  const funds = signedCoins(full.funds + head.funds + tail.funds);
  const payouts = coinValue(Math.max(0, full.payouts + head.payouts + tail.payouts));
  return { funds, payouts, bank: signedCoins(funds - payouts) };
}

function bumpBucket(buckets, hour, field, delta) {
  const key = String(hour);
  const bucket = buckets[key] || { funds: 0, payouts: 0 };
  bucket[field] = field === "funds"
    ? signedCoins(bucket[field] + delta)
    : coinValue(Math.max(0, bucket[field] + delta));
  if (bucket.funds === 0 && bucket.payouts === 0) delete buckets[key];
  else buckets[key] = bucket;
}

function ensureGameHourly(state, gameId) {
  if (!state.hourly[gameId]) state.hourly[gameId] = {};
  return state.hourly[gameId];
}

/* Ставка пополняет банк игры и общий банк казино. */
function recordWager(state, { game, wager, userId = null, now = Date.now() } = {}) {
  const gameId = normalizeGameId(game);
  const amount = coinValue(Number(wager));
  const at = normalizeNow(now);
  if (!gameId || !(amount > 0)) return null;
  const hour = hourIndexFor(at);
  bumpBucket(ensureGameHourly(state, gameId), hour, "funds", amount);
  bumpBucket(state.totalHourly, hour, "funds", amount);
  const transaction = {
    id: newId(),
    at,
    game: gameId,
    type: "wager",
    amount,
    userId: normalizeUserId(userId),
    status: "applied",
  };
  state.transactions.push(transaction);
  pruneBankState(state, at);
  return transaction;
}

/* Отмена ставки (например, отложенная ставка Crash): деньги вернулись
   игроку, значит поступление в банк уменьшается на ту же сумму. */
function recordRefund(state, { game, wager, userId = null, now = Date.now() } = {}) {
  const gameId = normalizeGameId(game);
  const amount = coinValue(Number(wager));
  const at = normalizeNow(now);
  if (!gameId || !(amount > 0)) return null;
  const hour = hourIndexFor(at);
  bumpBucket(ensureGameHourly(state, gameId), hour, "funds", -amount);
  bumpBucket(state.totalHourly, hour, "funds", -amount);
  const transaction = {
    id: newId(),
    at,
    game: gameId,
    type: "refund",
    amount,
    userId: normalizeUserId(userId),
    status: "applied",
  };
  state.transactions.push(transaction);
  pruneBankState(state, at);
  return transaction;
}

/* =========================================================
   Выплата через банк 24 часа.

   Перед выплатой проверяются оба лимита: остаток банка игры и
   остаток общего банка казино. Если запрошенная сумма больше
   доступной, режим решает судьбу выплаты:
     trim   — платим доступный остаток (0, если он пуст);
     reject — платим 0, фиксируем отказ в журнале лимитов;
     pause  — платим 0, фиксируем отказ и ставим игру на паузу
              до начала следующего часа UTC.
   Возвращается результат с фактически выплаченной суммой paid:
   именно её сервер начисляет игроку и пишет в историю.
   ========================================================= */

function isGamePaused(state, game, now = Date.now()) {
  const gameId = normalizeGameId(game);
  if (!gameId) return false;
  const until = state.settings.pausedGames[gameId];
  return Number.isFinite(until) && until > normalizeNow(now);
}

function payoutAllowance(state, game, now = Date.now()) {
  const gameId = normalizeGameId(game);
  const gameTotals = gameId ? windowTotals(state, now, gameId) : { bank: 0 };
  const totalTotals = windowTotals(state, now, null);
  const availableGame = Math.max(0, coinValue(Math.max(0, signedCoins(gameTotals.bank))));
  const availableTotal = Math.max(0, coinValue(Math.max(0, signedCoins(totalTotals.bank))));
  return { availableGame, availableTotal, available: Math.min(availableGame, availableTotal) };
}

/* Решение банка 24 часа по выплате без изменения состояния. Возвращает
   план: сколько банк готов заплатить (paid), режим, причину и доступные
   остатки. Нужен, чтобы согласовать выплату с банком дилера (всё время):
   сервер считает планы обоих банков и фиксирует минимальную выплату. */
function planPayout(state, { game, requested, now = Date.now(), mode } = {}) {
  const gameId = normalizeGameId(game);
  const at = normalizeNow(now);
  const amount = coinValue(Number(requested));
  const configuredMode = mode === undefined || mode === null ? state.settings.mode : mode;
  const effectiveMode = BANK_MODES.includes(configuredMode) ? configuredMode : DEFAULT_BANK_MODE;
  const plan = {
    ok: true,
    game: gameId,
    mode: effectiveMode,
    requested: amount,
    paid: 0,
    status: "applied",
    trimmed: false,
    rejected: false,
    reason: null,
    availableGame: 0,
    availableTotal: 0,
    available: 0,
    pausedUntil: null,
    pauseUntilMs: null,
    at,
  };
  if (!gameId || !(amount > 0)) {
    plan.ok = false;
    return plan;
  }

  const allowance = payoutAllowance(state, gameId, at);
  plan.availableGame = allowance.availableGame;
  plan.availableTotal = allowance.availableTotal;
  plan.available = allowance.available;

  let paid = amount;
  let status = "applied";
  let reason = null;
  if (amount > allowance.available) {
    reason = amount > allowance.availableGame ? "exceeds_game_bank" : "exceeds_total_bank";
    if (effectiveMode === "trim") {
      paid = allowance.available;
      status = paid > 0 ? "trimmed" : "rejected";
    } else {
      paid = 0;
      status = "rejected";
    }
    if (effectiveMode === "pause") {
      const pausedUntil = hourStartFor(hourIndexFor(at) + 1);
      plan.pauseUntilMs = pausedUntil;
      plan.pausedUntil = new Date(pausedUntil).toISOString();
    }
  }

  plan.paid = paid;
  plan.status = status;
  plan.reason = reason;
  plan.trimmed = paid > 0 && paid < amount;
  plan.rejected = paid === 0 && paid < amount;
  return plan;
}

/* Фиксация выплаты по плану. paid позволяет записать меньше, чем готов
   был заплатить этот банк (если второй банк — дилер — урезал выплату
   сильнее): в журнал и корзины попадёт именно фактически выплаченная
   сумма, а в журнал лимитов — исходный запрос и причина ограничения. */
function commitPayout(state, plan, { userId = null, paid } = {}) {
  if (!plan || typeof plan !== "object") {
    return {
      ok: false,
      game: null,
      mode: DEFAULT_BANK_MODE,
      requested: 0,
      paid: 0,
      trimmed: false,
      rejected: false,
      reason: null,
      availableGame: 0,
      availableTotal: 0,
      available: 0,
      pausedUntil: null,
    };
  }
  const amount = plan.requested;
  const at = plan.at;
  const override = Number(paid);
  const finalPaid = plan.ok
    ? coinValue(Number.isFinite(override) ? Math.max(0, Math.min(plan.paid, override)) : plan.paid)
    : 0;
  const result = {
    ok: plan.ok,
    game: plan.game,
    mode: plan.mode,
    requested: amount,
    paid: finalPaid,
    trimmed: false,
    rejected: false,
    reason: null,
    availableGame: plan.availableGame,
    availableTotal: plan.availableTotal,
    available: plan.available,
    pausedUntil: null,
  };
  if (!plan.ok) return result;

  if (plan.pauseUntilMs && finalPaid < amount) {
    state.settings.pausedGames[plan.game] = plan.pauseUntilMs;
    result.pausedUntil = new Date(plan.pauseUntilMs).toISOString();
  }

  const status = finalPaid === amount ? "applied" : finalPaid > 0 ? "trimmed" : "rejected";
  if (finalPaid > 0) {
    const hour = hourIndexFor(at);
    bumpBucket(ensureGameHourly(state, plan.game), hour, "payouts", finalPaid);
    bumpBucket(state.totalHourly, hour, "payouts", finalPaid);
    state.transactions.push({
      id: newId(),
      at,
      game: plan.game,
      type: "payout",
      amount: finalPaid,
      ...(finalPaid !== amount ? { requested: amount } : {}),
      userId: normalizeUserId(userId),
      status,
    });
  }

  if (finalPaid < amount) {
    const reason = plan.reason || "combined_bank_limit";
    state.limits.push({
      id: newId(),
      at,
      game: plan.game,
      mode: plan.mode,
      requested: amount,
      paid: finalPaid,
      availableGame: plan.availableGame,
      availableTotal: plan.availableTotal,
      reason,
    });
    result.trimmed = finalPaid > 0;
    result.rejected = finalPaid === 0;
    result.reason = reason;
  }

  pruneBankState(state, at);
  return result;
}

function applyPayout(state, { game, requested, userId = null, now = Date.now(), mode } = {}) {
  const plan = planPayout(state, { game, requested, now, mode });
  return commitPayout(state, plan, { userId });
}

/* Чистка истории: часовые корзины старше окна, транзакции старше
   26 часов и старые записи журнала лимитов больше не нужны. */
function pruneBankState(state, now = Date.now()) {
  const at = normalizeNow(now);
  const oldestHour = hourIndexFor(at - WINDOW_MS) - 1;
  const pruneBuckets = (buckets) => {
    for (const hourKey of Object.keys(buckets)) {
      const hour = Number(hourKey);
      if (!Number.isInteger(hour) || hour < oldestHour) delete buckets[hourKey];
    }
  };
  for (const [gameId, buckets] of Object.entries(state.hourly)) {
    pruneBuckets(buckets);
    if (Object.keys(buckets).length === 0) delete state.hourly[gameId];
  }
  pruneBuckets(state.totalHourly);
  const transactionFloor = at - TRANSACTION_RETENTION_MS;
  state.transactions = state.transactions.filter((entry) => entry.at >= transactionFloor && entry.at <= at);
  const limitFloor = at - LIMIT_LOG_RETENTION_MS;
  state.limits = state.limits
    .filter((entry) => entry.at >= limitFloor && entry.at <= at)
    .slice(-LIMIT_LOG_LIMIT);
  for (const [gameId, until] of Object.entries(state.settings.pausedGames)) {
    if (!Number.isFinite(until) || until <= at) delete state.settings.pausedGames[gameId];
  }
  return state;
}

/* =========================================================
   Настройки и отчёты для админ-панели.

   Наружу (в админку) отдаются только эти отчёты: клиентские
   API банк не получают вовсе.
   ========================================================= */

function publicSettings(state, now = Date.now()) {
  const at = normalizeNow(now);
  const pausedGames = [];
  for (const [game, until] of Object.entries(state.settings.pausedGames)) {
    if (Number.isFinite(until) && until > at) {
      pausedGames.push({ game, pausedUntil: new Date(until).toISOString() });
    }
  }
  return { mode: state.settings.mode, pausedGames };
}

/* patch: { mode?, resumeGame?, resumeAll? }. Возвращает { ok, settings } или { ok: false, error }. */
function updateSettings(state, patch = {}, now = Date.now()) {
  const at = normalizeNow(now);
  if (!patch || typeof patch !== "object" || Array.isArray(patch)) {
    return { ok: false, error: "Настройки банка должны быть JSON-объектом." };
  }
  if (patch.mode !== undefined) {
    if (!BANK_MODES.includes(patch.mode)) {
      return { ok: false, error: "Режим банка должен быть trim, reject или pause." };
    }
    state.settings.mode = patch.mode;
  }
  if (patch.resumeGame !== undefined) {
    const gameId = normalizeGameId(patch.resumeGame);
    if (!gameId) return { ok: false, error: "Неизвестная игра для снятия паузы." };
    delete state.settings.pausedGames[gameId];
  }
  if (patch.resumeAll === true) state.settings.pausedGames = {};
  pruneBankState(state, at);
  return { ok: true, settings: publicSettings(state, at) };
}

/* Общий банк казино за 24 часа: GET /api/admin/bank/summary. */
function summaryReport(state, now = Date.now()) {
  const at = normalizeNow(now);
  const total = windowTotals(state, at, null);
  const bank = signedCoins(total.funds - total.payouts);
  return {
    generatedAt: new Date(at).toISOString(),
    windowHours: WINDOW_HOURS,
    mode: state.settings.mode,
    total: {
      funds: total.funds,
      payouts: total.payouts,
      bank,
      available: Math.max(0, bank),
    },
    settings: publicSettings(state, at),
  };
}

function knownGameIds(state) {
  const ids = new Set(BANK_GAMES.map((game) => game.id));
  for (const game of Object.keys(state.hourly)) ids.add(game);
  for (const entry of state.transactions) ids.add(entry.game);
  for (const entry of state.limits) ids.add(entry.game);
  for (const game of Object.keys(state.settings.pausedGames)) ids.add(game);
  const ordered = BANK_GAMES.map((game) => game.id).filter((id) => ids.has(id));
  const extra = [...ids].filter((id) => !GAME_NAMES[id]).sort();
  return [...ordered, ...extra];
}

/* Банк по каждой игре: GET /api/admin/bank/games. */
function gamesReport(state, now = Date.now()) {
  const at = normalizeNow(now);
  const total = windowTotals(state, at, null);
  const totalBank = signedCoins(total.funds - total.payouts);
  const games = knownGameIds(state).map((gameId) => {
    const totals = windowTotals(state, at, gameId);
    const bank = signedCoins(totals.funds - totals.payouts);
    const pausedUntil = state.settings.pausedGames[gameId];
    const paused = Number.isFinite(pausedUntil) && pausedUntil > at;
    return {
      id: gameId,
      name: GAME_NAMES[gameId] || gameId,
      funds: totals.funds,
      payouts: totals.payouts,
      bank,
      available: Math.max(0, bank),
      paused,
      pausedUntil: paused ? new Date(pausedUntil).toISOString() : null,
    };
  });
  return {
    generatedAt: new Date(at).toISOString(),
    windowHours: WINDOW_HOURS,
    mode: state.settings.mode,
    total: {
      funds: total.funds,
      payouts: total.payouts,
      bank: totalBank,
      available: Math.max(0, totalBank),
    },
    games,
    settings: publicSettings(state, at),
  };
}

/* История транзакций и отказов за окно: GET /api/admin/bank/history. */
function historyReport(state, { game = null, limit = 100, now = Date.now() } = {}) {
  const at = normalizeNow(now);
  const hasGame = game !== null && game !== undefined && game !== "";
  const gameId = hasGame ? normalizeGameId(game) : null;
  if (hasGame && !gameId) {
    return { ok: false, error: "Неизвестная игра." };
  }
  const parsedLimit = Number(limit);
  const max = Math.min(Math.max(Number.isInteger(parsedLimit) && parsedLimit > 0 ? parsedLimit : 100, 1), 500);
  const from = at - WINDOW_MS;
  const inWindow = (entry) => entry.at >= from && entry.at <= at
    && (gameId === null || entry.game === gameId);
  const transactions = state.transactions
    .filter(inWindow)
    .sort((left, right) => right.at - left.at)
    .slice(0, max)
    .map((entry) => ({
      id: entry.id,
      createdAt: new Date(entry.at).toISOString(),
      game: entry.game,
      type: entry.type,
      amount: entry.amount,
      ...(entry.requested !== undefined ? { requestedAmount: entry.requested } : {}),
      userId: entry.userId,
      status: entry.status,
    }));
  const limits = state.limits
    .filter(inWindow)
    .sort((left, right) => right.at - left.at)
    .slice(0, max)
    .map((entry) => ({
      id: entry.id,
      createdAt: new Date(entry.at).toISOString(),
      game: entry.game,
      mode: entry.mode,
      requestedAmount: entry.requested,
      paidAmount: entry.paid,
      availableBank: entry.availableGame,
      availableTotalBank: entry.availableTotal,
      reason: entry.reason,
    }));
  const totals = windowTotals(state, at, gameId);
  const bank = signedCoins(totals.funds - totals.payouts);
  return {
    ok: true,
    generatedAt: new Date(at).toISOString(),
    windowHours: WINDOW_HOURS,
    game: gameId,
    totals: { funds: totals.funds, payouts: totals.payouts, bank, available: Math.max(0, bank) },
    transactions,
    limits,
  };
}

module.exports = {
  HOUR_MS,
  WINDOW_HOURS,
  WINDOW_MS,
  BANK_MODES,
  DEFAULT_BANK_MODE,
  BANK_GAMES,
  createBankState,
  normalizeBankState,
  normalizeGameId,
  hourIndexFor,
  hourStartFor,
  windowBounds,
  windowTotals,
  recordWager,
  recordRefund,
  applyPayout,
  planPayout,
  commitPayout,
  payoutAllowance,
  isGamePaused,
  pruneBankState,
  updateSettings,
  publicSettings,
  summaryReport,
  gamesReport,
  historyReport,
};






