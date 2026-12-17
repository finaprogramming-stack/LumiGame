const { randomBytes } = require("node:crypto");
const { roundCoins } = require("./money");
const { BANK_GAMES, normalizeGameId } = require("./bank");

/* =========================================================
   Банк пополнений и выплат казино за скользящие 24 часа.

   Это ликвидность казино: пополнения (ставки игроков) живут в банке
   ровно 24 часа, после чего окно сдвигается и старые поступления
   перестают учитываться — «сутки закончились».
     total_deposits — ставки игроков за последние 24 часа;
     total_payouts  — выплаченные выигрыши за последние 24 часа;
     dealer_bank    = total_deposits − total_payouts.
   Для каждой игры ведётся такой же независимый счёт за 24 часа:
     game_deposits, game_payouts, game_bank = game_deposits − game_payouts.
   Поэтому выигрыш в игре не может превысить сумму пополнений именно
   этой игры за последние 24 часа (и общий банк дилера за те же сутки).
   Счета за всё время (totals, games) остаются в состоянии только как
   история для отчётов — в лимитах выплат они не участвуют.

   Правило выплаты: payout <= game_bank И payout <= dealer_bank.
   Если выплата больше доступного остатка, режим решает судьбу:
     trim   — ограничить выплату остатком банка;
     reject — отклонить выплату целиком.
   Банк дилера меньше или равен нулю — выплаты заблокированы (доступно 0).
   Каждая операция и каждый отказ пишутся в журналы: transactions и
   payoutLogs. Ручные корректировки администратора (adjustBank) идут
   в transactions типом adjust с обязательной причиной.

   Модуль ничего не знает о файлах и HTTP: состояние приходит снаружи,
   время передаётся параметром now. Модуль также умеет резервировать
   потенциальный выигрыш раунда (reservePotentialWin): зарезервированная
   сумма вычитается из доступного остатка, пока резерв не снят или не
   истёк его срок.
   ========================================================= */

const DEALER_BANK_MODES = Object.freeze(["trim", "reject"]);
const DEFAULT_DEALER_MODE = "trim";
const DEALER_TRANSACTION_TYPES = Object.freeze(["deposit", "payout", "refund", "adjust"]);
const DEALER_TRANSACTION_STATUSES = Object.freeze(["applied", "trimmed", "rejected"]);
const DEALER_DIRECTIONS = Object.freeze(["credit", "debit"]);
const DEALER_REASONS = Object.freeze([
  "exceeds_game_bank",
  "exceeds_total_bank",
  "combined_bank_limit",
]);
/* Журналы растут вместе с историей казино, поэтому файл ограничен
   последними записями: 10 000 транзакций и 2 000 отказов выплат. */
const TRANSACTION_LIMIT = 10_000;
const PAYOUT_LOG_LIMIT = 2_000;
const RESERVATION_TTL_MS = 15 * 60 * 1000;
const RESERVATION_TTL_MAX_MS = 60 * 60 * 1000;
const RESERVATION_LIMIT = 500;
const ADJUST_REASON_MIN = 3;
const ADJUST_REASON_MAX = 200;
/* Окно банка дилера: пополнения и выплаты учитываются ровно 24 часа. */
const HOUR_MS = 60 * 60 * 1000;
const WINDOW_HOURS = 24;
const WINDOW_MS = WINDOW_HOURS * HOUR_MS;

const GAME_NAMES = Object.freeze(Object.fromEntries(BANK_GAMES.map((game) => [game.id, game.name])));

function normalizeNow(now) {
  const value = Number(now);
  return Number.isFinite(value) && value > 0 ? Math.trunc(value) : Date.now();
}

/* Суммы в монетах с точностью до сотой; банк может быть отрицательным
   (например, после ручного изъятия), поэтому знак сохраняется. */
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

function normalizeUserId(userId) {
  return typeof userId === "string" && userId.length > 0 && userId.length <= 80 ? userId : null;
}

function normalizeNote(note) {
  return typeof note === "string" && note.trim() ? note.trim().slice(0, ADJUST_REASON_MAX) : null;
}

function newId() {
  return randomBytes(8).toString("hex");
}

function createDealerBankState() {
  return {
    version: 1,
    settings: { mode: DEFAULT_DEALER_MODE },
    /* Счета за всё время: только история, в лимитах не участвуют. */
    totals: { deposits: 0, payouts: 0 },
    games: {},
    /* Окно 24 часа: часовые корзины по играм и общие. */
    hourly: {},
    totalHourly: {},
    transactions: [],
    payoutLogs: [],
    reservations: [],
    updatedAt: 0,
  };
}

/* Номер часа UTC: целое число часов от начала эпохи. */
function hourIndexFor(now = Date.now()) {
  return Math.floor(normalizeNow(now) / HOUR_MS);
}

function hourStartFor(hourIndex) {
  return Number(hourIndex) * HOUR_MS;
}

function dealerBankOf(totals) {
  return signedCoins(totals.deposits - totals.payouts);
}

function gameBankOf(game) {
  return signedCoins(game.deposits - game.payouts);
}

function normalizeGameCounters(raw) {
  const deposits = coinValue(Number(raw?.deposits));
  const payouts = coinValue(Number(raw?.payouts));
  return { deposits, payouts };
}

function ensureGame(state, gameId) {
  if (!state.games[gameId]) state.games[gameId] = { deposits: 0, payouts: 0 };
  return state.games[gameId];
}

function normalizeGames(raw) {
  const games = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return games;
  for (const [game, value] of Object.entries(raw)) {
    const gameId = normalizeGameId(game);
    if (!gameId || !value || typeof value !== "object" || Array.isArray(value)) continue;
    const counters = normalizeGameCounters(value);
    if (counters.deposits === 0 && counters.payouts === 0) continue;
    games[gameId] = counters;
  }
  return games;
}

/* Часовые корзины окна: { [hour]: { deposits, payouts } }. Пополнения могут
   быть отрицательными (возврат ставки), выплаты — только неотрицательные. */
function normalizeHourlyBuckets(raw) {
  const buckets = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return buckets;
  for (const [hourKey, value] of Object.entries(raw)) {
    if (!/^-?\d+$/.test(hourKey) || !value || typeof value !== "object" || Array.isArray(value)) continue;
    const deposits = signedCoins(Number(value.deposits));
    const payouts = coinValue(Number(value.payouts));
    if (deposits === 0 && payouts === 0) continue;
    buckets[hourKey] = { deposits, payouts };
  }
  return buckets;
}

function normalizeHourlyGames(raw) {
  const result = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return result;
  for (const [game, buckets] of Object.entries(raw)) {
    const gameId = normalizeGameId(game);
    if (!gameId) continue;
    const normalized = normalizeHourlyBuckets(buckets);
    if (Object.keys(normalized).length > 0) result[gameId] = normalized;
  }
  return result;
}

function normalizeDealerTransactions(raw) {
  if (!Array.isArray(raw)) return [];
  const items = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    const at = Number(entry.at);
    if (!Number.isFinite(at) || at <= 0) continue;
    if (!DEALER_TRANSACTION_TYPES.includes(entry.type)) continue;
    const amount = coinValue(Number(entry.amount));
    if (!(amount > 0) && !(entry.type === "payout" && amount === 0)) continue;
    const hasGame = entry.game !== null && entry.game !== undefined && entry.game !== "";
    const game = hasGame ? normalizeGameId(entry.game) : null;
    if (hasGame && !game) continue;
    if (!game && entry.type !== "adjust") continue;
    const transaction = {
      id: typeof entry.id === "string" && entry.id ? entry.id.slice(0, 64) : newId(),
      at: Math.trunc(at),
      game,
      type: entry.type,
      amount,
      userId: normalizeUserId(entry.userId),
      status: DEALER_TRANSACTION_STATUSES.includes(entry.status) ? entry.status : "applied",
      balanceBefore: signedCoins(Number(entry.balanceBefore)),
      balanceAfter: signedCoins(Number(entry.balanceAfter)),
    };
    if (entry.requested !== undefined && entry.requested !== null) {
      const requested = coinValue(Number(entry.requested));
      if (requested > 0) transaction.requested = requested;
    }
    if (DEALER_DIRECTIONS.includes(entry.direction)) transaction.direction = entry.direction;
    if (entry.gameBalanceBefore !== undefined && entry.gameBalanceBefore !== null) {
      transaction.gameBalanceBefore = signedCoins(Number(entry.gameBalanceBefore));
    }
    if (entry.gameBalanceAfter !== undefined && entry.gameBalanceAfter !== null) {
      transaction.gameBalanceAfter = signedCoins(Number(entry.gameBalanceAfter));
    }
    const note = normalizeNote(entry.note);
    if (note) transaction.note = note;
    items.push(transaction);
  }
  return items;
}

function normalizePayoutLogs(raw) {
  if (!Array.isArray(raw)) return [];
  const items = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    const at = Number(entry.at);
    const game = normalizeGameId(entry.game);
    const requested = coinValue(Number(entry.requested));
    if (!Number.isFinite(at) || at <= 0 || !game || !(requested > 0)) continue;
    const paid = coinValue(Math.min(requested, Math.max(0, Number(entry.paid) || 0)));
    items.push({
      id: typeof entry.id === "string" && entry.id ? entry.id.slice(0, 64) : newId(),
      at: Math.trunc(at),
      game,
      userId: normalizeUserId(entry.userId),
      mode: DEALER_BANK_MODES.includes(entry.mode) ? entry.mode : DEFAULT_DEALER_MODE,
      requested,
      paid,
      availableGame: coinValue(Math.max(0, Number(entry.availableGame) || 0)),
      availableDealer: coinValue(Math.max(0, Number(entry.availableDealer) || 0)),
      reason: DEALER_REASONS.includes(entry.reason) ? entry.reason : "exceeds_game_bank",
    });
  }
  return items;
}

function normalizeReservations(raw) {
  if (!Array.isArray(raw)) return [];
  const items = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    const game = normalizeGameId(entry.game);
    const amount = coinValue(Number(entry.amount));
    const at = Number(entry.at);
    const expiresAt = Number(entry.expiresAt);
    if (!game || !(amount > 0)) continue;
    if (!Number.isFinite(at) || at <= 0 || !Number.isFinite(expiresAt) || expiresAt <= at) continue;
    items.push({
      id: typeof entry.id === "string" && entry.id ? entry.id.slice(0, 64) : newId(),
      game,
      amount,
      userId: normalizeUserId(entry.userId),
      roundId: typeof entry.roundId === "string" && entry.roundId ? entry.roundId.slice(0, 80) : null,
      at: Math.trunc(at),
      expiresAt: Math.trunc(expiresAt),
    });
  }
  return items;
}

function normalizeDealerBankState(raw) {
  const state = createDealerBankState();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return state;
  const settings = raw.settings && typeof raw.settings === "object" && !Array.isArray(raw.settings)
    ? raw.settings
    : {};
  state.settings = {
    mode: DEALER_BANK_MODES.includes(settings.mode) ? settings.mode : DEFAULT_DEALER_MODE,
  };
  state.totals = normalizeGameCounters(raw.totals);
  state.games = normalizeGames(raw.games);
  state.transactions = normalizeDealerTransactions(raw.transactions);
  /* Окно 24 часа. Старый файл без корзин восстанавливается по журналу
     транзакций (последние TRANSACTION_LIMIT операций) — это лучшая оценка
     для уже накопленной истории. */
  state.hourly = normalizeHourlyGames(raw.hourly);
  state.totalHourly = normalizeHourlyBuckets(raw.totalHourly);
  if (raw.hourly === undefined || raw.totalHourly === undefined) {
    rebuildHourlyFromTransactions(state);
  }
  state.payoutLogs = normalizePayoutLogs(raw.payoutLogs);
  state.reservations = normalizeReservations(raw.reservations);
  const updatedAt = Number(raw.updatedAt);
  state.updatedAt = Number.isFinite(updatedAt) && updatedAt > 0 ? Math.trunc(updatedAt) : 0;
  return state;
}

function pushTransaction(state, entry) {
  const transaction = {
    id: newId(),
    at: entry.at,
    game: entry.game || null,
    type: entry.type,
    amount: coinValue(entry.amount),
    userId: normalizeUserId(entry.userId),
    status: DEALER_TRANSACTION_STATUSES.includes(entry.status) ? entry.status : "applied",
    balanceBefore: signedCoins(entry.balanceBefore),
    balanceAfter: signedCoins(entry.balanceAfter),
  };
  if (entry.requested !== undefined) transaction.requested = coinValue(entry.requested);
  if (DEALER_DIRECTIONS.includes(entry.direction)) transaction.direction = entry.direction;
  if (entry.gameBalanceBefore !== undefined) transaction.gameBalanceBefore = signedCoins(entry.gameBalanceBefore);
  if (entry.gameBalanceAfter !== undefined) transaction.gameBalanceAfter = signedCoins(entry.gameBalanceAfter);
  const note = normalizeNote(entry.note);
  if (note) transaction.note = note;
  state.transactions.push(transaction);
  return transaction;
}

/* Чистка журналов: храним последние TRANSACTION_LIMIT транзакций,
   PAYOUT_LOG_LIMIT отказов и только действующие резервы. Часовые корзины
   старше окна 24 часа (с запасом в час) удаляются — они уже не влияют
   на банк. */
function pruneDealerBankState(state, now = Date.now()) {
  const at = normalizeNow(now);
  if (state.transactions.length > TRANSACTION_LIMIT) {
    state.transactions = state.transactions.slice(-TRANSACTION_LIMIT);
  }
  if (state.payoutLogs.length > PAYOUT_LOG_LIMIT) {
    state.payoutLogs = state.payoutLogs.slice(-PAYOUT_LOG_LIMIT);
  }
  state.reservations = (state.reservations || []).filter((entry) => entry.expiresAt > at);
  pruneHourlyBuckets(state, at);
  return state;
}

/* Изменение часовой корзины: всегда в общий банк и, если есть игра,
   в банк этой игры. */
function bumpBucket(buckets, hour, field, delta) {
  const key = String(hour);
  const bucket = buckets[key] || { deposits: 0, payouts: 0 };
  bucket[field] = field === "deposits"
    ? signedCoins(bucket[field] + delta)
    : coinValue(Math.max(0, bucket[field] + delta));
  if (bucket.deposits === 0 && bucket.payouts === 0) delete buckets[key];
  else buckets[key] = bucket;
}

function bumpHourly(state, gameId, hour, field, delta) {
  if (gameId) {
    if (!state.hourly[gameId]) state.hourly[gameId] = {};
    bumpBucket(state.hourly[gameId], hour, field, delta);
    if (Object.keys(state.hourly[gameId]).length === 0) delete state.hourly[gameId];
  }
  bumpBucket(state.totalHourly, hour, field, delta);
}

function pruneHourlyBuckets(state, at) {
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
}

/* =========================================================
   Скользящее окно 24 часа.

   Окно [end − 24ч, end] разбивается на три части:
     • голова — неполный первый час: суммы берутся из транзакций;
     • середина — целые часовые корзины: суммы берутся из hourly;
     • хвост — неполный текущий час: суммы берутся из транзакций.
   Так результат точен до миллисекунды, а в корзинах максимум 24 записи
   на игру. Журнал транзакций ограничен последними TRANSACTION_LIMIT
   записями: если за сутки операций больше, дальний край головы может
   потеряться — это осознанный компромисс ради размера файла.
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
  let deposits = 0;
  let payouts = 0;
  if (!buckets) return { deposits, payouts };
  for (const [hourKey, value] of Object.entries(buckets)) {
    const hour = Number(hourKey);
    if (!Number.isInteger(hour) || hour < firstHour || hour >= lastHourExclusive) continue;
    deposits += value.deposits;
    payouts += value.payouts;
  }
  return { deposits, payouts };
}

/* Суммы транзакций в полуинтервале [from, to) по одной игре или по всем.
   Типы: deposit — пополнение, refund — возврат пополнения, payout — выплата,
   adjust — ручная корректировка (credit пополняет, debit изымает). */
function sumTransactions(transactions, { from, to, game = null }) {
  let deposits = 0;
  let payouts = 0;
  if (!Array.isArray(transactions) || !(to > from)) return { deposits, payouts };
  for (const entry of transactions) {
    if (entry.at < from || entry.at >= to) continue;
    if (game !== null && entry.game !== game) continue;
    if (entry.type === "deposit") deposits += entry.amount;
    else if (entry.type === "refund") deposits -= entry.amount;
    else if (entry.type === "payout") payouts += entry.amount;
    else if (entry.type === "adjust") {
      if (entry.direction === "debit") payouts += entry.amount;
      else deposits += entry.amount;
    }
  }
  return { deposits, payouts };
}

/* Итоги окна 24 часа: game === null — общий банк дилера, иначе банк игры. */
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
  const deposits = signedCoins(full.deposits + head.deposits + tail.deposits);
  const payouts = coinValue(Math.max(0, full.payouts + head.payouts + tail.payouts));
  return { deposits, payouts, bank: signedCoins(deposits - payouts) };
}

/* Восстановление часовых корзин по журналу транзакций (миграция старого
   файла без hourly и страховка от рассинхрона). */
function rebuildHourlyFromTransactions(state) {
  const hourly = {};
  const totalHourly = {};
  state.hourly = hourly;
  state.totalHourly = totalHourly;
  const bump = (gameId, at, field, amount) => {
    const hour = hourIndexFor(at);
    if (gameId) {
      if (!hourly[gameId]) hourly[gameId] = {};
      bumpBucket(hourly[gameId], hour, field, amount);
    }
    bumpBucket(totalHourly, hour, field, amount);
  };
  for (const entry of state.transactions) {
    if (entry.type === "deposit") bump(entry.game, entry.at, "deposits", entry.amount);
    else if (entry.type === "refund") bump(entry.game, entry.at, "deposits", -entry.amount);
    else if (entry.type === "payout") bump(entry.game, entry.at, "payouts", entry.amount);
    else if (entry.type === "adjust") {
      const field = entry.direction === "debit" ? "payouts" : "deposits";
      bump(entry.game, entry.at, field, entry.amount);
    }
  }
  for (const gameId of Object.keys(hourly)) {
    if (Object.keys(hourly[gameId]).length === 0) delete hourly[gameId];
  }
}

/* =========================================================
   Пополнение (ставка), возврат ставки и выплата.
   ========================================================= */

/* Ставка игрока пополняет общий банк казино и банк конкретной игры. */
function recordDeposit(state, { game, amount, userId = null, now = Date.now() } = {}) {
  const gameId = normalizeGameId(game);
  const value = coinValue(Number(amount));
  const at = normalizeNow(now);
  if (!gameId || !(value > 0)) return null;
  const balanceBefore = dealerBankOf(state.totals);
  const gameEntry = ensureGame(state, gameId);
  const gameBalanceBefore = gameBankOf(gameEntry);
  state.totals.deposits = coinValue(state.totals.deposits + value);
  gameEntry.deposits = coinValue(gameEntry.deposits + value);
  bumpHourly(state, gameId, hourIndexFor(at), "deposits", value);
  state.updatedAt = at;
  const transaction = pushTransaction(state, {
    at,
    game: gameId,
    type: "deposit",
    amount: value,
    userId,
    status: "applied",
    balanceBefore,
    balanceAfter: dealerBankOf(state.totals),
    gameBalanceBefore,
    gameBalanceAfter: gameBankOf(gameEntry),
  });
  pruneDealerBankState(state, at);
  return transaction;
}

/* Возврат ставки (отмена отложенной ставки Crash, ошибка старта раунда):
   деньги вернулись игроку, поэтому пополнения уменьшаются на ту же сумму. */
function recordRefund(state, { game, amount, userId = null, now = Date.now() } = {}) {
  const gameId = normalizeGameId(game);
  const value = coinValue(Number(amount));
  const at = normalizeNow(now);
  if (!gameId || !(value > 0)) return null;
  const balanceBefore = dealerBankOf(state.totals);
  const gameEntry = ensureGame(state, gameId);
  const gameBalanceBefore = gameBankOf(gameEntry);
  state.totals.deposits = coinValue(Math.max(0, state.totals.deposits - value));
  gameEntry.deposits = coinValue(Math.max(0, gameEntry.deposits - value));
  bumpHourly(state, gameId, hourIndexFor(at), "deposits", -value);
  state.updatedAt = at;
  const transaction = pushTransaction(state, {
    at,
    game: gameId,
    type: "refund",
    amount: value,
    userId,
    status: "applied",
    balanceBefore,
    balanceAfter: dealerBankOf(state.totals),
    gameBalanceBefore,
    gameBalanceAfter: gameBankOf(gameEntry),
  });
  pruneDealerBankState(state, at);
  return transaction;
}

/* Действующие резервы потенциального выигрыша: { total, byGame }. */
function activeReservations(state, now = Date.now()) {
  const at = normalizeNow(now);
  let total = 0;
  const byGame = {};
  for (const entry of state.reservations || []) {
    if (!(entry.expiresAt > at)) continue;
    total += entry.amount;
    byGame[entry.game] = (byGame[entry.game] || 0) + entry.amount;
  }
  return { total: coinValue(total), byGame };
}

/* Сколько банк реально может выплатить: остаток банка игры и банка дилера
   за последние 24 часа за вычетом действующих резервов. Отрицательный банк
   даёт доступно 0 — при банке дилера <= 0 выплаты заблокированы.
   Банк игры за 24 часа — это сумма пополнений именно этой игры за сутки
   минус выплаты по ней за сутки, поэтому выигрыш в игре не может превысить
   сумму пополнений в этой игре за 24 часа. */
function payoutAllowance(state, game, now = Date.now()) {
  const gameId = normalizeGameId(game);
  const at = normalizeNow(now);
  const reserved = activeReservations(state, at);
  const dealerBank = windowTotals(state, at, null).bank;
  const gameBank = gameId ? windowTotals(state, at, gameId).bank : 0;
  const availableGame = coinValue(Math.max(0, gameBank - (gameId ? reserved.byGame[gameId] || 0 : 0)));
  const availableDealer = coinValue(Math.max(0, dealerBank - reserved.total));
  return {
    dealerBank,
    gameBank,
    availableGame,
    availableDealer,
    availableTotal: availableDealer,
    available: Math.min(availableGame, availableDealer),
  };
}

/* Решение банка дилера по выплате без изменения состояния.
   Выплата ограничена и банком игры, и общим банком казино. */
function planPayout(state, { game, requested, now = Date.now(), mode } = {}) {
  const gameId = normalizeGameId(game);
  const at = normalizeNow(now);
  const amount = coinValue(Number(requested));
  const configuredMode = mode === undefined || mode === null ? state.settings.mode : mode;
  const effectiveMode = DEALER_BANK_MODES.includes(configuredMode) ? configuredMode : DEFAULT_DEALER_MODE;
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
    at,
  };
  if (!gameId || !(amount > 0)) {
    plan.ok = false;
    return plan;
  }

  const allowance = payoutAllowance(state, gameId, at);
  plan.availableGame = allowance.availableGame;
  plan.availableTotal = allowance.availableDealer;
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
  }
  plan.paid = paid;
  plan.status = status;
  plan.reason = reason;
  plan.trimmed = paid > 0 && paid < amount;
  plan.rejected = paid === 0 && paid < amount;
  return plan;
}

/* Фиксация выплаты по плану. paid позволяет записать меньше, чем готов
   был заплатить банк дилера (если банк 24 часа урезал выплату сильнее):
   в счета попадёт фактически выплаченная сумма, а в payoutLogs — исходный
   запрос и причина ограничения. */
function commitPayout(state, plan, { userId = null, paid } = {}) {
  if (!plan || typeof plan !== "object") {
    return {
      ok: false,
      game: null,
      mode: DEFAULT_DEALER_MODE,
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

  const gameEntry = ensureGame(state, plan.game);
  const balanceBefore = dealerBankOf(state.totals);
  const gameBalanceBefore = gameBankOf(gameEntry);
  if (finalPaid > 0) {
    state.totals.payouts = coinValue(state.totals.payouts + finalPaid);
    gameEntry.payouts = coinValue(gameEntry.payouts + finalPaid);
    bumpHourly(state, plan.game, hourIndexFor(at), "payouts", finalPaid);
  }
  const status = finalPaid === amount ? "applied" : finalPaid > 0 ? "trimmed" : "rejected";
  const reason = finalPaid < amount ? (plan.reason || "combined_bank_limit") : null;
  state.updatedAt = at;

  const transaction = pushTransaction(state, {
    at,
    game: plan.game,
    type: "payout",
    amount: finalPaid,
    ...(finalPaid !== amount ? { requested: amount } : {}),
    userId,
    status,
    balanceBefore,
    balanceAfter: dealerBankOf(state.totals),
    gameBalanceBefore,
    gameBalanceAfter: gameBankOf(gameEntry),
  });

  let payoutLog = null;
  if (finalPaid < amount) {
    payoutLog = {
      id: newId(),
      at,
      game: plan.game,
      userId: normalizeUserId(userId),
      mode: plan.mode,
      requested: amount,
      paid: finalPaid,
      availableGame: plan.availableGame,
      availableDealer: plan.availableTotal,
      reason,
    };
    state.payoutLogs.push(payoutLog);
    result.trimmed = finalPaid > 0;
    result.rejected = finalPaid === 0;
    result.reason = reason;
  }

  pruneDealerBankState(state, at);
  return { ...result, transaction, payoutLog };
}

function applyPayout(state, { game, requested, userId = null, now = Date.now(), mode } = {}) {
  const plan = planPayout(state, { game, requested, now, mode });
  return commitPayout(state, plan, { userId });
}

/* =========================================================
   Ручная корректировка банка администратором.

   amount > 0 — пополнить банк (растут total_deposits и game_deposits),
   amount < 0 — изъять (растут total_payouts и game_payouts).
   Без game корректировка меняет только общий банк казино. Причина
   обязательна и попадает в журнал транзакций (type adjust).
   ========================================================= */
function adjustBank(state, { amount, game = null, reason, admin = null, now = Date.now() } = {}) {
  const rawAmount = Number(amount);
  if (!Number.isFinite(rawAmount)) {
    return { ok: false, error: "Сумма корректировки должна быть числом." };
  }
  const magnitude = coinValue(Math.abs(rawAmount));
  if (!(magnitude > 0)) {
    return { ok: false, error: "Сумма корректировки должна быть ненулевой." };
  }
  if (typeof reason !== "string" || reason.trim().length < ADJUST_REASON_MIN) {
    return { ok: false, error: `Укажи причину корректировки (минимум ${ADJUST_REASON_MIN} символа).` };
  }
  if (reason.trim().length > ADJUST_REASON_MAX) {
    return { ok: false, error: `Причина корректировки длиннее ${ADJUST_REASON_MAX} символов.` };
  }
  const hasGame = game !== null && game !== undefined && game !== "";
  const gameId = hasGame ? normalizeGameId(game) : null;
  if (hasGame && !gameId) {
    return { ok: false, error: "Неизвестная игра." };
  }
  const at = normalizeNow(now);
  const credit = rawAmount > 0;
  const balanceBefore = dealerBankOf(state.totals);
  let gameEntry = null;
  let gameBalanceBefore;
  if (credit) {
    state.totals.deposits = coinValue(state.totals.deposits + magnitude);
    if (gameId) {
      gameEntry = ensureGame(state, gameId);
      gameBalanceBefore = gameBankOf(gameEntry);
      gameEntry.deposits = coinValue(gameEntry.deposits + magnitude);
    }
    bumpHourly(state, gameId, hourIndexFor(at), "deposits", magnitude);
  } else {
    state.totals.payouts = coinValue(state.totals.payouts + magnitude);
    if (gameId) {
      gameEntry = ensureGame(state, gameId);
      gameBalanceBefore = gameBankOf(gameEntry);
      gameEntry.payouts = coinValue(gameEntry.payouts + magnitude);
    }
    bumpHourly(state, gameId, hourIndexFor(at), "payouts", magnitude);
  }
  state.updatedAt = at;
  const transaction = pushTransaction(state, {
    at,
    game: gameId,
    type: "adjust",
    amount: magnitude,
    direction: credit ? "credit" : "debit",
    userId: admin,
    status: "applied",
    note: reason.trim(),
    balanceBefore,
    balanceAfter: dealerBankOf(state.totals),
    ...(gameEntry
      ? { gameBalanceBefore, gameBalanceAfter: gameBankOf(gameEntry) }
      : {}),
  });
  pruneDealerBankState(state, at);
  return { ok: true, transaction };
}

/* =========================================================
   Резерв потенциального выигрыша раунда (необязательный шаг перед
   приёмом ставки). Резерв вычитается из доступного остатка банка игры
   и банка дилера, пока раунд не завершён (releaseReservation) или не
   истёк срок резерва. Перед выплатой по этому же раунду резерв нужно
   снять — тогда выплата сможет использовать зарезервированную сумму.
   ========================================================= */
function reservePotentialWin(state, {
  game,
  amount,
  userId = null,
  roundId = null,
  now = Date.now(),
  ttlMs = RESERVATION_TTL_MS,
} = {}) {
  const gameId = normalizeGameId(game);
  const value = coinValue(Number(amount));
  const at = normalizeNow(now);
  if (!gameId || !(value > 0)) {
    return { ok: false, error: "Некорректная заявка на резерв выигрыша." };
  }
  pruneDealerBankState(state, at);
  const allowance = payoutAllowance(state, gameId, at);
  if (value > allowance.available) {
    return {
      ok: false,
      error: "Банк не покрывает потенциальный выигрыш.",
      available: allowance.available,
      availableGame: allowance.availableGame,
      availableDealer: allowance.availableDealer,
    };
  }
  const requestedTtl = Number(ttlMs);
  const ttl = Number.isFinite(requestedTtl) && requestedTtl > 0
    ? Math.min(requestedTtl, RESERVATION_TTL_MAX_MS)
    : RESERVATION_TTL_MS;
  const reservation = {
    id: newId(),
    game: gameId,
    amount: value,
    userId: normalizeUserId(userId),
    roundId: typeof roundId === "string" && roundId ? roundId.slice(0, 80) : null,
    at,
    expiresAt: at + Math.trunc(ttl),
  };
  state.reservations.push(reservation);
  if (state.reservations.length > RESERVATION_LIMIT) {
    state.reservations = state.reservations.slice(-RESERVATION_LIMIT);
  }
  return { ok: true, reservation };
}

function releaseReservation(state, reservationId, now = Date.now()) {
  if (typeof reservationId !== "string" || !reservationId) return false;
  const index = (state.reservations || []).findIndex((entry) => entry.id === reservationId);
  if (index === -1) return false;
  state.reservations.splice(index, 1);
  pruneDealerBankState(state, normalizeNow(now));
  return true;
}

/* =========================================================
   Настройки и отчёты для админ-панели.
   Наружу (в админку) отдаются только эти отчёты: клиентские API
   банк дилера не получают вовсе.
   ========================================================= */

function publicSettings(state) {
  return { mode: state.settings.mode };
}

/* patch: { mode }. Возвращает { ok, settings } или { ok: false, error }. */
function updateSettings(state, patch = {}) {
  if (!patch || typeof patch !== "object" || Array.isArray(patch)) {
    return { ok: false, error: "Настройки банка дилера должны быть JSON-объектом." };
  }
  if (patch.mode !== undefined) {
    if (!DEALER_BANK_MODES.includes(patch.mode)) {
      return { ok: false, error: "Режим банка дилера должен быть trim или reject." };
    }
    state.settings.mode = patch.mode;
  }
  return { ok: true, settings: publicSettings(state) };
}

function knownGameIds(state) {
  const ids = new Set(BANK_GAMES.map((game) => game.id));
  for (const game of Object.keys(state.games)) ids.add(game);
  for (const entry of state.transactions) if (entry.game) ids.add(entry.game);
  for (const entry of state.payoutLogs) ids.add(entry.game);
  for (const entry of state.reservations || []) ids.add(entry.game);
  const ordered = BANK_GAMES.map((game) => game.id).filter((id) => ids.has(id));
  const extra = [...ids].filter((id) => !GAME_NAMES[id]).sort();
  return [...ordered, ...extra];
}

/* Общий банк казино за 24 часа: GET /api/admin/bank/overview.
   totalDeposits/totalPayouts/dealerBank — за скользящие 24 часа (это и есть
   лимит выплат); allTime — справочно счета за всё время. */
function overviewReport(state, now = Date.now()) {
  const at = normalizeNow(now);
  const reserved = activeReservations(state, at);
  const reservedCount = (state.reservations || []).filter((entry) => entry.expiresAt > at).length;
  const window = windowTotals(state, at, null);
  const dealerBank = window.bank;
  return {
    generatedAt: new Date(at).toISOString(),
    windowHours: WINDOW_HOURS,
    mode: state.settings.mode,
    settings: publicSettings(state),
    totalDeposits: window.deposits,
    totalPayouts: window.payouts,
    dealerBank,
    available: Math.max(0, dealerBank),
    payoutsBlocked: dealerBank <= 0,
    reserved: { count: reservedCount, amount: reserved.total },
    updatedAt: state.updatedAt > 0 ? new Date(state.updatedAt).toISOString() : null,
    allTime: {
      totalDeposits: state.totals.deposits,
      totalPayouts: state.totals.payouts,
      dealerBank: dealerBankOf(state.totals),
    },
  };
}

/* Банки по каждой игре за 24 часа: GET /api/admin/bank/games (блок dealer). */
function gamesReport(state, now = Date.now()) {
  const at = normalizeNow(now);
  const totalWindow = windowTotals(state, at, null);
  const dealerBank = totalWindow.bank;
  const games = knownGameIds(state).map((gameId) => {
    const entry = windowTotals(state, at, gameId);
    const gameBank = entry.bank;
    return {
      id: gameId,
      name: GAME_NAMES[gameId] || gameId,
      gameDeposits: entry.deposits,
      gamePayouts: entry.payouts,
      gameBank,
      available: Math.max(0, gameBank),
    };
  });
  return {
    generatedAt: new Date(at).toISOString(),
    windowHours: WINDOW_HOURS,
    mode: state.settings.mode,
    settings: publicSettings(state),
    dealer: {
      totalDeposits: totalWindow.deposits,
      totalPayouts: totalWindow.payouts,
      dealerBank,
      available: Math.max(0, dealerBank),
      payoutsBlocked: dealerBank <= 0,
    },
    games,
  };
}

function clampLimit(limit) {
  const parsed = Number(limit);
  return Math.min(Math.max(Number.isInteger(parsed) && parsed > 0 ? parsed : 100, 1), 500);
}

/* История транзакций с фильтрацией по игре и типу:
   GET /api/admin/bank/transactions?game=slots&type=payout&limit=100. */
function transactionsReport(state, { game = null, type = null, limit = 100, now = Date.now() } = {}) {
  const at = normalizeNow(now);
  const hasGame = game !== null && game !== undefined && game !== "";
  const gameId = hasGame ? normalizeGameId(game) : null;
  if (hasGame && !gameId) {
    return { ok: false, error: "Неизвестная игра." };
  }
  const hasType = type !== null && type !== undefined && type !== "";
  if (hasType && !DEALER_TRANSACTION_TYPES.includes(type)) {
    return { ok: false, error: "Неизвестный тип транзакции." };
  }
  const max = clampLimit(limit);
  const filtered = state.transactions
    .map((entry, index) => ({ entry, index }))
    .filter(({ entry }) => (gameId === null || entry.game === gameId)
      && (!hasType || entry.type === type))
    .sort((left, right) => right.entry.at - left.entry.at || right.index - left.index);
  const transactions = filtered.slice(0, max).map(({ entry }) => ({
    id: entry.id,
    createdAt: new Date(entry.at).toISOString(),
    game: entry.game,
    type: entry.type,
    amount: entry.amount,
    ...(entry.requested !== undefined ? { requestedAmount: entry.requested } : {}),
    ...(entry.direction ? { direction: entry.direction } : {}),
    balanceBefore: entry.balanceBefore,
    balanceAfter: entry.balanceAfter,
    ...(entry.gameBalanceBefore !== undefined ? { gameBalanceBefore: entry.gameBalanceBefore } : {}),
    ...(entry.gameBalanceAfter !== undefined ? { gameBalanceAfter: entry.gameBalanceAfter } : {}),
    userId: entry.userId,
    status: entry.status,
    ...(entry.note ? { note: entry.note } : {}),
  }));
  return {
    ok: true,
    generatedAt: new Date(at).toISOString(),
    filters: { game: gameId, type: hasType ? type : null },
    limit: max,
    total: filtered.length,
    transactions,
  };
}

/* Журнал отказов и ограничений выплат: GET /api/admin/bank/payout-logs. */
function payoutLogsReport(state, { game = null, limit = 100, now = Date.now() } = {}) {
  const at = normalizeNow(now);
  const hasGame = game !== null && game !== undefined && game !== "";
  const gameId = hasGame ? normalizeGameId(game) : null;
  if (hasGame && !gameId) {
    return { ok: false, error: "Неизвестная игра." };
  }
  const max = clampLimit(limit);
  const filtered = state.payoutLogs
    .map((entry, index) => ({ entry, index }))
    .filter(({ entry }) => gameId === null || entry.game === gameId)
    .sort((left, right) => right.entry.at - left.entry.at || right.index - left.index);
  const logs = filtered.slice(0, max).map(({ entry }) => ({
    id: entry.id,
    createdAt: new Date(entry.at).toISOString(),
    game: entry.game,
    userId: entry.userId,
    mode: entry.mode,
    requestedAmount: entry.requested,
    paidAmount: entry.paid,
    availableGameBank: entry.availableGame,
    availableDealerBank: entry.availableDealer,
    reason: entry.reason,
  }));
  return {
    ok: true,
    generatedAt: new Date(at).toISOString(),
    filters: { game: gameId },
    limit: max,
    total: filtered.length,
    logs,
  };
}

module.exports = {
  DEALER_BANK_MODES,
  DEFAULT_DEALER_MODE,
  DEALER_TRANSACTION_TYPES,
  TRANSACTION_LIMIT,
  PAYOUT_LOG_LIMIT,
  RESERVATION_TTL_MS,
  WINDOW_HOURS,
  createDealerBankState,
  normalizeDealerBankState,
  dealerBankOf,
  gameBankOf,
  windowTotals,
  recordDeposit,
  recordRefund,
  payoutAllowance,
  planPayout,
  commitPayout,
  applyPayout,
  adjustBank,
  reservePotentialWin,
  releaseReservation,
  activeReservations,
  pruneDealerBankState,
  publicSettings,
  updateSettings,
  overviewReport,
  gamesReport,
  transactionsReport,
  payoutLogsReport,
};
