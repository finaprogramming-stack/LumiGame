const { roundCoins } = require("./money");

/* =========================================================
   Слоты «Семёрка»: символы, выплаты и банк дилера.

   Банк дилера — это монеты, собранные ставками слотов за вычетом
   уже выплаченных выигрышей. Он только растёт от проигранных ставок
   и уменьшается на выплатах, поэтому крупный джекпот не может выдать
   больше, чем сейчас лежит в банке (банк + ставка текущего спина).

   Сутки считаются по Москве: с 00:00 до 24:00 МСК (UTC+3, без перевода
   часов). Когда сутки закрываются, результат дня (ставки − выплаты)
   записывается в previousDay: если банк дилера за прошедшие сутки ушёл
   в минус, на следующие сутки шанс крупных джекпотов обнуляется.
   ========================================================= */

/* Символы автомата набраны типографскими знаками, а не эмодзи:
   так барабаны выглядят частью корпуса, а не вставкой из мессенджера. */
const SLOT_SYMBOLS = Object.freeze(["★", "♣", "♦", "♠", "◆", "7"]);
const SLOT_PAYOUTS = Object.freeze({ regular: 15, "◆": 22, "7": 37 });
/* Крупные джекпоты автомата: тройка ромбов (22×) и тройка семёрок (37×). */
const SLOT_BIG_JACKPOT_SYMBOLS = Object.freeze(["◆", "7"]);
/* Жёсткий потолок шанса выигрыша в слотах: не больше 4% на спин,
   каким бы ни был процент, настроенный для аккаунта. */
const SLOT_MAX_WIN_CHANCE_PERCENT = 4;
const MSK_OFFSET_MS = 3 * 60 * 60 * 1000;
const DAY_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/* Календарный день по Москве в формате YYYY-MM-DD. */
function mskDayKey(now = Date.now()) {
  const value = Number(now);
  if (!Number.isFinite(value)) return null;
  return new Date(value + MSK_OFFSET_MS).toISOString().slice(0, 10);
}

/* Момент 00:00 МСК для дня YYYY-MM-DD (в миллисекундах эпохи). */
function mskDayStart(dayKey) {
  if (typeof dayKey !== "string" || !DAY_KEY_PATTERN.test(dayKey)) return null;
  const utcMidnight = Date.parse(`${dayKey}T00:00:00.000Z`);
  return Number.isFinite(utcMidnight) ? utcMidnight - MSK_OFFSET_MS : null;
}

function createBankState() {
  return {
    bank: 0,
    day: null,
    dayStartBank: 0,
    dayWagers: 0,
    dayPayouts: 0,
    previousDay: null,
    jackpotBlocked: false,
  };
}

function coinValue(value) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return 0;
  try {
    return roundCoins(value);
  } catch {
    return 0;
  }
}

/* roundCoins работает только с неотрицательными суммами, а результат
   дня (ставки − выплаты) может быть отрицательным. */
function signedCoins(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  try {
    return (value < 0 ? -1 : 1) * roundCoins(Math.abs(value));
  } catch {
    return 0;
  }
}

function normalizePreviousDay(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  if (typeof raw.day !== "string" || !DAY_KEY_PATTERN.test(raw.day)) return null;
  if (typeof raw.net !== "number" || !Number.isFinite(raw.net)) return null;
  return {
    day: raw.day,
    wagers: coinValue(raw.wagers),
    payouts: coinValue(raw.payouts),
    net: signedCoins(raw.net),
    startBank: coinValue(raw.startBank),
    endBank: coinValue(raw.endBank),
  };
}

function normalizeBankState(raw) {
  const state = createBankState();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return state;
  state.bank = coinValue(raw.bank);
  state.day = typeof raw.day === "string" && DAY_KEY_PATTERN.test(raw.day) ? raw.day : null;
  state.dayStartBank = coinValue(raw.dayStartBank);
  state.dayWagers = coinValue(raw.dayWagers);
  state.dayPayouts = coinValue(raw.dayPayouts);
  state.previousDay = normalizePreviousDay(raw.previousDay);
  state.jackpotBlocked = raw.jackpotBlocked === true;
  return state;
}

/* Переход на новые сутки по МСК. Возвращает state (мутирует его же). */
function refreshBankDay(state, now = Date.now()) {
  const dayKey = mskDayKey(now);
  if (!dayKey || state.day === dayKey) return state;
  if (state.day !== null) {
    const net = signedCoins(state.dayWagers - state.dayPayouts);
    state.previousDay = {
      day: state.day,
      wagers: roundCoins(state.dayWagers),
      payouts: roundCoins(state.dayPayouts),
      net,
      startBank: roundCoins(state.dayStartBank),
      endBank: roundCoins(state.bank),
    };
    /* Банк дилера за прошедшие сутки (00:00–24:00 МСК) ушёл в минус —
       на следующие сутки шанс крупных джекпотов обнуляется. */
    state.jackpotBlocked = net < 0;
  } else {
    state.jackpotBlocked = false;
  }
  state.day = dayKey;
  state.dayStartBank = roundCoins(state.bank);
  state.dayWagers = 0;
  state.dayPayouts = 0;
  return state;
}

/* Бюджет спина: сколько банка доступно джекпоту на этом спине.
   Ставка спина уже входит в банк — она списывается с игрока до расчёта. */
function slotsSpinBudget(state, wager, now = Date.now()) {
  refreshBankDay(state, now);
  const stake = Number(wager);
  const availableBank = roundCoins(state.bank + (Number.isFinite(stake) && stake > 0 ? stake : 0));
  return { availableBank, jackpotBlocked: state.jackpotBlocked === true };
}

/* Учёт спина в банке: ставка приходит в банк, выплата из него уходит. */
function recordSlotsSpin(state, { wager, payout, now = Date.now() } = {}) {
  refreshBankDay(state, now);
  const stake = Number(wager);
  const win = Number(payout);
  if (Number.isFinite(stake) && stake > 0) {
    state.dayWagers = roundCoins(state.dayWagers + stake);
    state.bank = roundCoins(state.bank + stake);
  }
  if (Number.isFinite(win) && win > 0) {
    state.dayPayouts = roundCoins(state.dayPayouts + win);
    state.bank = roundCoins(Math.max(0, state.bank - win));
  }
  return state;
}

function bankReport(state, now = Date.now()) {
  refreshBankDay(state, now);
  return {
    bank: roundCoins(state.bank),
    day: state.day,
    dayWagers: roundCoins(state.dayWagers),
    dayPayouts: roundCoins(state.dayPayouts),
    dayNet: signedCoins(state.dayWagers - state.dayPayouts),
    jackpotBlocked: state.jackpotBlocked === true,
    previousDay: state.previousDay,
  };
}

/* Реальный шанс выигрыша в слотах: настройка аккаунта, но не выше 4%.
   null/undefined — естественный RNG автомата (тройка выпадает с шансом
   1/36 ≈ 2,78%, что тоже укладывается в потолок). */
function slotsWinChance(winChancePercent) {
  if (winChancePercent === null || winChancePercent === undefined) return null;
  const value = Number(winChancePercent);
  if (!Number.isFinite(value)) return null;
  return Math.min(Math.max(1, Math.trunc(value)), SLOT_MAX_WIN_CHANCE_PERCENT);
}

function isBigJackpotSymbol(symbol) {
  return SLOT_BIG_JACKPOT_SYMBOLS.includes(symbol);
}

function isBigJackpot(reels) {
  return Array.isArray(reels)
    && reels.length === 3
    && reels[0] === reels[1]
    && reels[1] === reels[2]
    && isBigJackpotSymbol(reels[0]);
}

/* Выплата по барабанам. bankLimit — банк дилера вместе со ставкой спина:
   джекпот не может выдать больше, чем в нём есть. Без bankLimit
   (Infinity) работает обычная таблица выплат. */
function evaluateReels(reels, wager, options = {}) {
  const stake = Number(wager);
  const bankLimit = options.bankLimit === undefined || options.bankLimit === null
    ? Infinity
    : Number(options.bankLimit);
  const list = Array.isArray(reels) ? reels : [];
  const matching = list.length === 3 && list[0] === list[1] && list[1] === list[2];
  const pair = !matching && new Set(list).size === 2;
  const multiplier = matching ? (SLOT_PAYOUTS[list[0]] || SLOT_PAYOUTS.regular) : pair ? 1 : 0;
  const fullPayout = Number.isFinite(stake) && stake > 0 ? roundCoins(stake * multiplier) : 0;
  const limit = Number.isFinite(bankLimit) ? Math.max(0, bankLimit) : Infinity;
  const payout = roundCoins(Math.min(fullPayout, limit));
  return {
    matching,
    pair,
    multiplier,
    fullPayout,
    payout,
    bankLimited: payout < fullPayout,
    won: payout > stake,
  };
}

module.exports = {
  SLOT_SYMBOLS,
  SLOT_PAYOUTS,
  SLOT_BIG_JACKPOT_SYMBOLS,
  SLOT_MAX_WIN_CHANCE_PERCENT,
  MSK_OFFSET_MS,
  mskDayKey,
  mskDayStart,
  createBankState,
  normalizeBankState,
  refreshBankDay,
  slotsSpinBudget,
  recordSlotsSpin,
  bankReport,
  slotsWinChance,
  isBigJackpotSymbol,
  isBigJackpot,
  evaluateReels,
};