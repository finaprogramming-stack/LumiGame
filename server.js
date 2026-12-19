const http = require("node:http");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const zlib = require("node:zlib");
const { createHash, randomBytes, randomInt, scrypt, timingSafeEqual } = require("node:crypto");
const { promisify } = require("node:util");
const QRCode = require("qrcode");
const minesGame = require("./lib/mines");
const towerGame = require("./lib/tower");
const crashGame = require("./lib/crash");
const blackjackGame = require("./lib/blackjack");
const plinkoGame = require("./lib/plinko");
const kenoGame = require("./lib/keno");
const slotsGame = require("./lib/slots");
const casinoBankGame = require("./lib/bank");
const dealerBankGame = require("./lib/dealerBank");
const { isValidCoinBalance, roundCoins } = require("./lib/money");
const { HttpError } = require("./lib/http-error");
const { STARTING_COINS, WAGER_ERROR_MESSAGE, isValidWager } = require("./lib/game-rules");
const phoneCountries = require("./public/phone-countries");
const seo = require("./lib/seo");

const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, "public");
const DATA_DIR = process.env.LUMI_DATA_DIR || path.join(ROOT, "data");
const ACCOUNTS_FILE = path.join(DATA_DIR, "accounts.json");
/* История игр хранится отдельно от accounts.json: по файлу на игрока
   в data/history/<цифры телефона>.json. В accounts.json остаются только
   пользователи и их настройки (включая winChancePercent). */
const HISTORY_DIR = path.join(DATA_DIR, "history");
const DATA_LOCK_FILE = path.join(os.tmpdir(), `lumi-${createHash("sha256")
  .update(path.resolve(DATA_DIR).toLowerCase())
  .digest("hex")
  .slice(0, 24)}.lock`);
const DATA_LOCK_TOKEN = randomBytes(16).toString("hex");
const PORT = process.env.PORT ? Number(process.env.PORT) : 3000;
/* HOST=0.0.0.0 открывает сайт всем устройствам в домашней сети Wi-Fi,
   HOST=127.0.0.1 возвращает режим «только этот компьютер». */
const HOST = (process.env.HOST || "0.0.0.0").trim() || "0.0.0.0";
const MAX_API_BODY_BYTES = 10_000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "";
const SBP_QR_PAYLOAD = (process.env.SBP_QR_PAYLOAD || "").trim();
const ADMIN_SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const ACCOUNT_SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const adminSessions = new Map();
const accountSessions = new Map();
const MIME_TYPES = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".xml": "application/xml; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
};
/* SEO-слой получает ту же функцию версионирования ассетов, что и статика */
seo.configure({ assetVersion });
const ROULETTE_RED_NUMBERS = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
/* Слоты: символы, таблица выплат и банк дилера живут в lib/slots.js */
const SLOT_SYMBOLS = slotsGame.SLOT_SYMBOLS;
/* 1,98× — стандарт казино для ставки «на равных»: 99% возврата. */
const STANDARD_WIN_MULTIPLIER = 1.98;
/* Кости: «больше 10» выпадает в 108 из 216 комбинаций, «меньше 10» — в 81.
   Коэффициенты подобраны так, чтобы обе ставки возвращали 99%:
   108/216 × 1,98 = 0,99 и 81/216 × 2,64 = 0,99. */
const DICE_MULTIPLIERS = Object.freeze({ over: 1.98, under: 2.64 });

const SERVER_STARTED_AT = Date.now();
const SERVER_VERSION = "2.0.0";
/* Сжатие и кэширование статики: brotli/gzip в памяти, ETag вместо ручных ?v= */
const COMPRESSIBLE_EXTENSIONS = new Set([".css", ".html", ".js", ".json", ".svg", ".txt", ".webmanifest"]);
const COMPRESSION_MIN_BYTES = 512;
const COMPRESSED_CACHE_LIMIT = 96;
const compressedCache = new Map();
const assetVersionCache = new Map();
/* Ротация игровой истории: файл accounts.json не должен расти бесконечно */
const GAME_HISTORY_LIMIT = 400;
/* Антибрутфорс для аутентификации: щедрые лимиты, но перебор становится дорогим */
const AUTH_RATE_WINDOW_MS = 5 * 60 * 1000;
const AUTH_RATE_MAX_ATTEMPTS = 40;
const AUTH_RATE_MAX_FAILURES_PER_IDENTITY = 10;
const authRateBuckets = new Map();
const SESSION_SWEEP_INTERVAL_MS = 5 * 60 * 1000;
const MAX_SESSIONS_PER_ACCOUNT = 6;
const LEDGER_AUDIT_CACHE_MS = 60 * 1000;
const ledgedAuditState = { checkedAt: 0, report: null };
/* Пульс клуба: публичная лента последних раундов всех игроков (анонимно, без ставок) */
const CLUB_PULSE_WINDOW_MS = 24 * 60 * 60 * 1000;
const CLUB_PULSE_CACHE_MS = 15 * 1000;
const CLUB_PULSE_FEED_LIMIT = 12;
const CLUB_PULSE_GAMES = new Set([
  "crash", "slots", "roulette", "blackjack", "plinko", "limbo",
  "hilo", "keno", "dice", "coinflip", "mines", "tower",
]);
const clubPulseState = { at: 0, value: null };

/* Онлайн в шапке: живые вкладки отмечаются пульсом раз в 10 секунд,
   сервер помнит отметку 30 секунд и считает только тех, кто отмечался
   в этом окне. Карта живёт в памяти процесса: после перезапуска сервера
   клиенты досылают пульс сами, а «мёртвые» адреса не переживают TTL. */
const PRESENCE_TTL_MS = 30 * 1000;
const PRESENCE_MAX_CLIENTS = 5000;
const presenceClients = new Map();

/* общий стол Crash: раунды идут по часам сервера при любом числе игроков */
const CRASH_HISTORY_FILE = path.join(DATA_DIR, "crash-rounds.json");
/* Банк дилера слотов: ставки − выплаты и суточный итог по МСК (00:00–24:00) */
const SLOTS_BANK_FILE = path.join(DATA_DIR, "slots-bank.json");
/* Банк выигрышей за скользящие 24 часа по каждой игре и по казино целиком.
   Данные доступны только админ-панели: клиентские API их не отдают. */
const CASINO_BANK_FILE = path.join(DATA_DIR, "bank-24h.json");
/* Банк пополнений и выплат казино за скользящие 24 часа (ликвидность):
   общий банк дилера и независимые банки каждой игры. Пополнения живут в
   банке сутки, потом окно сдвигается. Только для админ-панели. */
const DEALER_BANK_FILE = path.join(DATA_DIR, "dealer-bank.json");
/* Лента коэффициентов: окно истории в ответе /api/crash/state.
   Раньше отдавалось 12 последних раундов — лента обрывалась. Теперь
   сервер отдаёт длинный хвост (60), а клиент накапливает всё, что
   видел за сессию, поэтому лента листается вбок без обрезки. */
const CRASH_FEED_LIMIT = 60;
const CRASH_TICK_MS = 500;

/* Заголовки безопасности выставляются один раз на запрос, до любых writeHead */
const SECURITY_HEADERS = Object.freeze({
  "Content-Security-Policy": [
    "default-src 'self'",
    "base-uri 'none'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    "img-src 'self' data:",
    "font-src 'self' data: https://fonts.gstatic.com",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "script-src 'self'",
    "connect-src 'self'",
    "manifest-src 'self'",
  ].join("; "),
  "Cross-Origin-Opener-Policy": "same-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
});

fs.mkdirSync(DATA_DIR, { recursive: true });
let ownsDataLock = false;

/* Lock-файл защищает data/ от двух одновременно запущенных серверов.
   Если предыдущий процесс упал, файл остаётся — читаем pid и, когда он
   уже не существует, снимаем устаревшую блокировку и пробуем снова. */
function readStaleDataLock() {
  try {
    const lock = JSON.parse(fs.readFileSync(DATA_LOCK_FILE, "utf8"));
    if (!Number.isInteger(lock?.pid) || lock.pid <= 0 || lock.pid === process.pid) return true;
    try {
      process.kill(lock.pid, 0);
      return false;
    } catch (error) {
      return error?.code === "ESRCH";
    }
  } catch (error) {
    return error?.code !== "ENOENT";
  }
}

function acquireDataLock() {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const lockFd = fs.openSync(DATA_LOCK_FILE, "wx", 0o600);
      try {
        fs.writeFileSync(lockFd, JSON.stringify({ pid: process.pid, token: DATA_LOCK_TOKEN }));
        ownsDataLock = true;
      } finally {
        fs.closeSync(lockFd);
      }
      return;
    } catch (error) {
      if (error?.code !== "EEXIST") throw error;
      if (attempt === 0 && readStaleDataLock()) {
        try { fs.unlinkSync(DATA_LOCK_FILE); } catch {}
        continue;
      }
      throw new Error("Another Kosti-Hudo server is already using this data directory.");
    }
  }
}

if (require.main === module) acquireDataLock();

function releaseDataLock() {
  if (!ownsDataLock) return;
  try {
    const lock = JSON.parse(fs.readFileSync(DATA_LOCK_FILE, "utf8"));
    if (lock.token === DATA_LOCK_TOKEN) fs.unlinkSync(DATA_LOCK_FILE);
  } catch (error) {
    if (error?.code !== "ENOENT") {
      console.error("Local storage lock cleanup failed.", { error: error?.name || "UnknownError" });
    }
  }
  ownsDataLock = false;
}

process.once("exit", releaseDataLock);
if (!fs.existsSync(ACCOUNTS_FILE)) {
  fs.writeFileSync(ACCOUNTS_FILE, "[]\n", "utf8");
}
const ACCOUNT_ARRAY_FIELDS = [
  "gameHistory",
  "manualDeposits",
  "manualWithdrawals",
];
const ACTIVE_ROUND_FIELDS = ["activeMinesRound", "activeTowerRound", "activeCrashRound", "activeBlackjackRound"];
/* поля-объекты аккаунта: активные раунды и ставка, отложенная до следующего окна Crash */
const STORED_ROUND_FIELDS = [...ACTIVE_ROUND_FIELDS, "queuedCrashBet"];

function isStoredRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/* Кэш разобранного accounts.json: файл читается один раз на изменение,
   а не на каждый API-запрос (раньше 200 КБ JSON парсились при каждом вызове) */
const accountsCache = { signature: null, accounts: null };

function accountsFileSignature() {
  try {
    const stat = fs.statSync(ACCOUNTS_FILE);
    return `${stat.mtimeMs}:${stat.size}`;
  } catch {
    return null;
  }
}

function readAccounts() {
  const signature = accountsFileSignature();
  if (signature && accountsCache.accounts && accountsCache.signature === signature) {
    return accountsCache.accounts;
  }
  const parsed = JSON.parse(fs.readFileSync(ACCOUNTS_FILE, "utf8"));
  if (!Array.isArray(parsed)) {
    throw new Error("data/accounts.json must contain a JSON array.");
  }

  const phones = new Set();
  for (const account of parsed) {
    if (!isStoredRecord(account)
      || typeof account.phone !== "string"
      || !/^\+\d{8,15}$/.test(account.phone)
      || phones.has(account.phone)
      || typeof account.nickname !== "string"
      || !/^[\p{L}\p{N}_-]{2,18}$/u.test(account.nickname)
      || (account.fullName !== undefined && !isValidFullName(account.fullName))
      || !isValidCoinBalance(account.coins)
      || (account.bonusCoins !== undefined
        && (!isValidCoinBalance(account.bonusCoins) || account.bonusCoins > account.coins))
      || !isValidWinChance(account.winChancePercent ?? null)
      || (account.passwordHash !== undefined && !/^[a-fA-F0-9]{128}$/.test(account.passwordHash))
      || (account.passwordSalt !== undefined && !/^[a-fA-F0-9]{32}$/.test(account.passwordSalt))
      || ((account.passwordHash === undefined) !== (account.passwordSalt === undefined))
      || (account.gameHistorySequence !== undefined
        && (!Number.isSafeInteger(account.gameHistorySequence) || account.gameHistorySequence < 0))
      || ACCOUNT_ARRAY_FIELDS.some((field) => account[field] !== undefined
        && (!Array.isArray(account[field]) || account[field].some((entry) => !isStoredRecord(entry))))
      || (account.manualDeposits || []).some((entry) => !/^[a-f0-9]{32}$/.test(entry.id || "")
        || !isValidCoinBalance(entry.coins)
        || entry.coins <= 0
        || entry.status !== "credited"
        || typeof entry.createdAt !== "string"
        || !Number.isFinite(Date.parse(entry.createdAt)))
      || (account.manualWithdrawals || []).some((entry) => !/^[a-f0-9]{32}$/.test(entry.id || "")
        || !isValidCoinBalance(entry.coins)
        || entry.coins <= 0
        || !["pending", "approved", "rejected"].includes(entry.status)
        || typeof entry.createdAt !== "string"
        || !Number.isFinite(Date.parse(entry.createdAt)))
      || STORED_ROUND_FIELDS.some((field) => account[field] !== undefined && !isStoredRecord(account[field]))) {
      throw new Error("data/accounts.json contains an invalid account record.");
    }
    phones.add(account.phone);

    const operationIds = new Set();
    for (const field of ["manualDeposits", "manualWithdrawals"]) {
      for (const entry of account[field] || []) {
        const hasRequestId = entry.clientRequestId !== undefined;
        const hasFingerprint = entry.requestFingerprint !== undefined;
        if (hasRequestId !== hasFingerprint
          || (hasRequestId && (typeof entry.clientRequestId !== "string"
            || !/^[a-f0-9]{32}$/.test(entry.clientRequestId)
            || !/^[a-f0-9]{64}$/.test(entry.requestFingerprint)
            || operationIds.has(entry.clientRequestId)))) {
          throw new Error("data/accounts.json contains an invalid wallet operation record.");
        }
        if (hasRequestId) operationIds.add(entry.clientRequestId);
      }
    }

    for (const entry of account.gameHistory || []) {
      if (entry.requestFingerprint !== undefined
        && (!/^[a-fA-F0-9]{64}$/.test(entry.requestFingerprint) || !/^[a-f0-9]{32}$/.test(entry.id || ""))) {
        throw new Error("data/accounts.json contains an invalid game history record.");
      }
    }
  }
  /* Старый формат держал историю игр прямо в accounts.json. Переносим её
     в отдельные файлы (data/history/<телефон>.json) и пересохраняем
     accounts.json без истории, иначе файл пользователей растёт без предела. */
  let hasInlineHistory = false;
  for (const account of parsed) {
    if (account.gameHistory === undefined && account.gameHistorySequence === undefined) continue;
    hasInlineHistory = true;
    const inlineItems = Array.isArray(account.gameHistory) ? account.gameHistory : [];
    if (inlineItems.length > 0 && readAccountHistory(account.phone).items.length === 0) {
      const sequence = Number.isSafeInteger(account.gameHistorySequence)
        ? account.gameHistorySequence
        : inlineItems.reduce(
          (maximum, entry) => Number.isSafeInteger(entry.sequence) ? Math.max(maximum, entry.sequence) : maximum,
          0,
        );
      writeAccountHistory(account.phone, { sequence, items: inlineItems });
    }
    delete account.gameHistory;
    delete account.gameHistorySequence;
  }

  accountsCache.accounts = parsed;
  accountsCache.signature = accountsFileSignature();
  if (hasInlineHistory) saveAccounts(parsed);
  return parsed;
}

function saveAccounts(accounts) {
  const temporaryFile = `${ACCOUNTS_FILE}.tmp`;
  try {
    fs.writeFileSync(temporaryFile, `${JSON.stringify(accounts, null, 2)}\n`, "utf8");
    fs.renameSync(temporaryFile, ACCOUNTS_FILE);
  } catch (error) {
    accountsCache.accounts = null;
    accountsCache.signature = null;
    throw error;
  }
  accountsCache.accounts = accounts;
  accountsCache.signature = accountsFileSignature();
}

/* =========================================================
   Общий стол Crash.
   Раунды ведёт сервер по своим часам: окно ставок → полёт →
   пауза. Полёт одинаков у всех, даже если никто не поставил,
   а последние раунды сохраняются в data/crash-rounds.json.
   ========================================================= */

function readCrashHistory() {
  try {
    const parsed = JSON.parse(fs.readFileSync(CRASH_HISTORY_FILE, "utf8"));
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    if (error?.code !== "ENOENT") {
      console.error("Crash round history read failed.", { error: error?.name || "UnknownError" });
    }
    return [];
  }
}

function writeCrashHistory(history) {
  const temporaryFile = `${CRASH_HISTORY_FILE}.tmp`;
  try {
    fs.writeFileSync(temporaryFile, `${JSON.stringify(history, null, 2)}\n`, "utf8");
    fs.renameSync(temporaryFile, CRASH_HISTORY_FILE);
  } catch (error) {
    console.error("Crash round history write failed.", { error: error?.code || error?.name || "UnknownError" });
  }
}

/* =========================================================
   Банк дилера слотов.
   Хранится в data/slots-bank.json. Ставки пополняют банк, выплаты
   его уменьшают; крупный джекпот не может превысить банк, а если
   за прошедшие сутки по МСК банк ушёл в минус — на следующие сутки
   шанс крупных джекпотов обнуляется (см. lib/slots.js).
   ========================================================= */

function readSlotsBank() {
  try {
    const parsed = JSON.parse(fs.readFileSync(SLOTS_BANK_FILE, "utf8"));
    return slotsGame.normalizeBankState(parsed);
  } catch (error) {
    if (error?.code !== "ENOENT") {
      console.error("Slots bank read failed.", { error: error?.name || "UnknownError" });
    }
    return slotsGame.createBankState();
  }
}

function writeSlotsBank(state) {
  const temporaryFile = `${SLOTS_BANK_FILE}.tmp`;
  try {
    fs.writeFileSync(temporaryFile, `${JSON.stringify(state, null, 2)}\n`, "utf8");
    fs.renameSync(temporaryFile, SLOTS_BANK_FILE);
  } catch (error) {
    console.error("Slots bank write failed.", { error: error?.code || error?.name || "UnknownError" });
  }
}

/* =========================================================
   Банк выигрышей за 24 часа (файл data/bank-24h.json).

   Читается один раз на запрос, меняется в памяти и пишется один
   раз в конце успешной операции — так ошибка на середине игры не
   оставляет в банке следов несостоявшегося раунда. Все операции с
   деньгами в Node однопоточны и выполняются без await между
   проверкой лимита и записью, поэтому двойная выплата невозможна.
   ========================================================= */

function readCasinoBank() {
  try {
    const parsed = JSON.parse(fs.readFileSync(CASINO_BANK_FILE, "utf8"));
    return casinoBankGame.normalizeBankState(parsed);
  } catch (error) {
    if (error?.code !== "ENOENT") {
      console.error("Casino bank read failed.", { error: error?.name || "UnknownError" });
    }
    return casinoBankGame.createBankState();
  }
}

/* Банк пополнений и выплат казино (файл data/dealer-bank.json): общий
   банк дилера = пополнения − выплаты и независимый банк каждой игры. */
function readDealerBank() {
  try {
    const parsed = JSON.parse(fs.readFileSync(DEALER_BANK_FILE, "utf8"));
    return dealerBankGame.normalizeDealerBankState(parsed);
  } catch (error) {
    if (error?.code !== "ENOENT") {
      console.error("Dealer bank read failed.", { error: error?.name || "UnknownError" });
    }
    return dealerBankGame.createDealerBankState();
  }
}

function writeDealerBank(state) {
  const temporaryFile = `${DEALER_BANK_FILE}.tmp`;
  try {
    fs.writeFileSync(temporaryFile, `${JSON.stringify(state, null, 2)}\n`, "utf8");
    fs.renameSync(temporaryFile, DEALER_BANK_FILE);
  } catch (error) {
    console.error("Dealer bank write failed.", { error: error?.code || error?.name || "UnknownError" });
  }
}

/* Банк дилера на время запроса живёт рядом с банком 24 часа (WeakMap по
   объекту состояния) и пишется на диск только из writeCasinoBank — одной
   точкой записи. Ошибка на середине игры не оставляет следов в банке. */
const stagedDealerBanks = new WeakMap();

function dealerBankFor(bank) {
  let dealer = stagedDealerBanks.get(bank);
  if (!dealer) {
    dealer = readDealerBank();
    stagedDealerBanks.set(bank, dealer);
  }
  return dealer;
}

function writeCasinoBank(state) {
  const temporaryFile = `${CASINO_BANK_FILE}.tmp`;
  try {
    fs.writeFileSync(temporaryFile, `${JSON.stringify(state, null, 2)}\n`, "utf8");
    fs.renameSync(temporaryFile, CASINO_BANK_FILE);
  } catch (error) {
    console.error("Casino bank write failed.", { error: error?.code || error?.name || "UnknownError" });
  }
  const dealer = stagedDealerBanks.get(state);
  if (dealer) {
    stagedDealerBanks.delete(state);
    writeDealerBank(dealer);
  }
}

/* Игра на паузе по решению банка 24 часа: новые ставки не принимаются. */
function casinoBankPausedError(bank, game, now = Date.now()) {
  return casinoBankGame.isGamePaused(bank, game, now)
    ? { error: "Игра временно недоступна. Попробуй позже." }
    : null;
}

/* Ставка пополняет банк игры и общий банк казино (банк 24 часа и банк
   дилера) — пока только в памяти, запись на диск в конце операции. */
function recordCasinoBankWager(bank, game, wager, account, now = Date.now()) {
  const userId = account?.phone ?? null;
  const transaction = casinoBankGame.recordWager(bank, { game, wager, userId, now });
  dealerBankGame.recordDeposit(dealerBankFor(bank), { game, amount: wager, userId, now });
  return transaction;
}

/* Максимальная выплата, которую банки (24 часа и дилер, по игре и общий)
   готовы покрыть по уже зачисленной в них ставке. Игра использует этот
   лимит до розыгрыша: выигрыш, который банк не в состоянии оплатить,
   не выпадает — раунд разрешается проигрышем. */
function casinoBankPayoutAllowance(bank, game, now = Date.now()) {
  const rolling = casinoBankGame.payoutAllowance(bank, game, now);
  const dealer = dealerBankGame.payoutAllowance(dealerBankFor(bank), game, now);
  return Math.max(0, Math.min(rolling.available, dealer.available));
}

/* Возврат ставки (отмена отложенной ставки Crash) уменьшает поступление. */
function recordCasinoBankRefund(bank, game, wager, account, now = Date.now()) {
  const userId = account?.phone ?? null;
  const transaction = casinoBankGame.recordRefund(bank, { game, wager, userId, now });
  dealerBankGame.recordRefund(dealerBankFor(bank), { game, amount: wager, userId, now });
  return transaction;
}

/* Выплата через оба банка: банк 24 часа и банк дилера (за те же 24 часа,
   но со своими лимитами по каждой игре) считают свои лимиты независимо,
   а игроку начисляется меньшая из двух сумм. В журналы обоих банков
   попадает именно фактически выплаченная сумма. */
function settleCasinoBankPayout(bank, game, payout, account, now = Date.now()) {
  const userId = account?.phone ?? null;
  const dealer = dealerBankFor(bank);
  const options = { game, requested: payout, userId, now };
  const rollingPlan = casinoBankGame.planPayout(bank, options);
  const dealerPlan = dealerBankGame.planPayout(dealer, options);
  if (!rollingPlan.ok || !dealerPlan.ok) {
    return casinoBankGame.commitPayout(bank, rollingPlan, { userId });
  }
  const paid = Math.min(rollingPlan.paid, dealerPlan.paid);
  const result = casinoBankGame.commitPayout(bank, rollingPlan, { userId, paid });
  dealerBankGame.commitPayout(dealer, dealerPlan, { userId, paid });
  return result;
}

/* Пометка к сообщению раунда, когда банк урезал или отклонил выплату. */
function casinoBankPayoutNote(paid, requested) {
  if (paid >= requested) return "";
  return paid > 0
    ? ` Выплата ограничена лимитом: ${formatMessageCoins(paid)} ${coinsWord(paid)}.`
    : " Выплата по этому раунду не начислена: лимит выплат исчерпан.";
}

/* Все ставки, которые успели встать в раунд до старта полёта: по их банку
   в момент закрытия окна ставок фиксируется точка краша раунда. */
function crashBetsForRound(tableId) {
  if (!tableId) return [];
  const bets = [];
  for (const account of readAccounts()) {
    const round = account.activeCrashRound;
    if (round && round.status === "active" && round.tableId === tableId) {
      bets.push({
        wager: Number(round.wager),
        autoCashoutTarget: round.autoCashoutTarget ?? null,
      });
    }
  }
  return bets;
}

/* Точка краша раунда зафиксирована на закрытии окна ставок — проставляем её
   ставкам всех игроков этого раунда (до этого в ставке crashMultiplier: null). */
function applyCrashRoundMultiplier(lockedRound) {
  const accounts = readAccounts();
  let changed = false;
  for (const account of accounts) {
    const round = account.activeCrashRound;
    if (!round || round.status !== "active" || round.tableId !== lockedRound.id) continue;
    if (round.crashMultiplier === lockedRound.crashMultiplier) continue;
    round.crashMultiplier = lockedRound.crashMultiplier;
    changed = true;
  }
  if (changed) saveAccounts(accounts);
}

const crashRoundTable = crashGame.createRoundTable({
  history: readCrashHistory(),
  historyLimit: crashGame.ROUND_HISTORY_LIMIT,
  onRoundFinished: (_entry, history) => writeCrashHistory(history),
  collectBets: (round) => crashBetsForRound(round.id),
  onRoundLocked: (round) => applyCrashRoundMultiplier(round),
  /* Точка краша ограничена и банком казино: раунд не может раздать
     выплат больше, чем сейчас лежит в банке (включая ставки раунда). */
  bankBudget: () => casinoBankPayoutAllowance(readCasinoBank(), "crash", Date.now()),
});

/* После перезапуска процесса ставка могла остаться без точки краша (её раунд
   закрылся в старом процессе): выдаём такой ставке обычный RNG, чтобы она
   не зависла в активном статусе навсегда. */
function settleOrphanCrashRounds() {
  const accounts = readAccounts();
  let changed = false;
  for (const account of accounts) {
    const round = account.activeCrashRound;
    if (round && round.status === "active" && !Number.isFinite(round.crashMultiplier)) {
      round.crashMultiplier = crashGame.crashMultiplierForSampleUnits(randomInt(0, crashGame.SAMPLE_SCALE));
      changed = true;
    }
  }
  if (changed) saveAccounts(accounts);
}

try {
  settleOrphanCrashRounds();
} catch (error) {
  console.error("Crash orphan rounds reconciliation failed.", { error: error?.name || "UnknownError" });
}

setInterval(() => {
  try {
    crashRoundTable.advance();
  } catch (error) {
    console.error("Crash round tick failed.", { error: error?.name || "UnknownError" });
  }
}, CRASH_TICK_MS).unref();

function queuedCrashBetPublic(queued) {
  if (!queued) return null;
  return {
    wager: queued.wager,
    autoCashoutTarget: queued.autoCashoutTarget ?? null,
  };
}

/* Ставка, сделанная во время полёта, ждёт следующего окна приёма и сама
   встаёт в раунд — поэтому стол Crash никогда не останавливается:
   пока летит один самолёт, игрок уже стоит в следующем. */
function promoteQueuedCrashBet(account, now = Date.now()) {
  const queued = account?.queuedCrashBet;
  if (!queued) return false;
  const bettingRound = crashRoundTable.bettingRound(now);
  if (!bettingRound) return false;
  let round;
  try {
    round = crashGame.startRound(queued.wager, queued.autoCashoutTarget ?? null, bettingRound.flightStartAt, {
      /* точка краша фиксируется на закрытии окна ставок — по банку всех игроков */
      crashPending: true,
      tableId: bettingRound.id,
    });
  } catch (error) {
    /* испорченная очередь: возвращаем монеты и снимаем её */
    const refund = Number(queued.wager) || 0;
    if (applyCoinDelta(account, refund) && refund > 0) {
      const casinoBank = readCasinoBank();
      recordCasinoBankRefund(casinoBank, "crash", refund, account, now);
      writeCasinoBank(casinoBank);
    }
    delete account.queuedCrashBet;
    console.error("Crash queued bet rejected.", { error: error?.name || "UnknownError" });
    return true;
  }
  round.id = typeof queued.id === "string" && /^[a-f0-9]{32}$/.test(queued.id)
    ? queued.id
    : randomBytes(16).toString("hex");
  account.activeCrashRound = round;
  delete account.queuedCrashBet;
  return true;
}

/* Отложенные ставки поднимаются в раунд даже если игрок закрыл вкладку */
setInterval(() => {
  try {
    const now = Date.now();
    const accounts = readAccounts();
    let promoted = false;
    for (const account of accounts) {
      if (promoteQueuedCrashBet(account, now)) promoted = true;
    }
    if (promoted) saveAccounts(accounts);
  } catch (error) {
    console.error("Crash queued bet tick failed.", { error: error?.name || "UnknownError" });
  }
}, CRASH_TICK_MS).unref();

function crashTableSnapshot(accounts, now = Date.now()) {
  const table = crashRoundTable.publicRound(now);
  const players = accounts.reduce((total, account) => {
    const activeRound = account.activeCrashRound;
    const inRound = activeRound?.status === "active" && activeRound.tableId === table.id;
    const waitingToJoin = table.phase === "waiting" && Boolean(account.queuedCrashBet);
    return total + (inRound || waitingToJoin ? 1 : 0);
  }, 0);
  return {
    table: { ...table, players },
    history: crashRoundTable.history().slice(-CRASH_FEED_LIMIT).reverse(),
  };
}


function cookieValue(request, name) {
  const cookies = String(request.headers.cookie || "").split(";");
  const entry = cookies.map((cookie) => cookie.trim()).find((cookie) => cookie.startsWith(`${name}=`));
  if (!entry) return "";
  try {
    return decodeURIComponent(entry.slice(name.length + 1));
  } catch {
    return "";
  }
}

function adminSession(request) {
  const sessionId = cookieValue(request, "lumi_admin");
  const session = adminSessions.get(sessionId);
  if (!session || session.expiresAt <= Date.now()) {
    adminSessions.delete(sessionId);
    return null;
  }
  return session;
}

function accountSession(request) {
  const sessionId = cookieValue(request, "lumi_user");
  const session = accountSessions.get(sessionId);
  if (!session || session.expiresAt <= Date.now()) {
    accountSessions.delete(sessionId);
    return null;
  }
  return session;
}

/* Истёкшие сессии больше не накапливаются в памяти, а вход в новый
   аккаунт отзывает прежнюю сессию и ограничивает число активных устройств */
function sweepExpiredSessions(now = Date.now()) {
  let removed = 0;
  for (const sessions of [adminSessions, accountSessions]) {
    for (const [sessionId, session] of sessions) {
      if (!session || !(session.expiresAt > now)) {
        sessions.delete(sessionId);
        removed += 1;
      }
    }
  }
  return removed;
}

function startSessionSweeper() {
  const timer = setInterval(() => sweepExpiredSessions(), SESSION_SWEEP_INTERVAL_MS);
  timer.unref?.();
  return timer;
}

function openAccountSession(request, response, phone) {
  const previousCookie = cookieValue(request, "lumi_user");
  if (previousCookie) accountSessions.delete(previousCookie);

  const ownSessions = [...accountSessions.entries()]
    .filter(([, session]) => session?.phone === phone)
    .sort((left, right) => (left[1].createdAt || 0) - (right[1].createdAt || 0));
  const overflow = ownSessions.length - MAX_SESSIONS_PER_ACCOUNT + 1;
  for (const [sessionId] of ownSessions.slice(0, Math.max(0, overflow))) {
    accountSessions.delete(sessionId);
  }

  const now = Date.now();
  const sessionId = randomBytes(32).toString("base64url");
  accountSessions.set(sessionId, { phone, createdAt: now, expiresAt: now + ACCOUNT_SESSION_TTL_MS });
  setAccountCookie(response, request, sessionId);
  return sessionId;
}

/* Простая защита от перебора: попытки считаются по IP и по идентификатору */
function clientAddress(request) {
  return request.socket?.remoteAddress || "local";
}

function consumeRateLimit(key, windowMs = AUTH_RATE_WINDOW_MS, max = AUTH_RATE_MAX_ATTEMPTS) {
  const now = Date.now();
  const bucket = authRateBuckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    authRateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSeconds: 0 };
  }
  bucket.count += 1;
  if (bucket.count > max) {
    return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)) };
  }
  return { allowed: true, retryAfterSeconds: 0 };
}

function resetRateLimit(key) {
  authRateBuckets.delete(key);
}

function pruneRateLimits(now = Date.now()) {
  for (const [key, bucket] of authRateBuckets) {
    if (bucket.resetAt <= now) authRateBuckets.delete(key);
  }
}

function authRateLimitExceeded(response, result, message) {
  response.setHeader("Retry-After", String(result.retryAfterSeconds));
  return sendJson(response, 429, { error: message, retryAfterSeconds: result.retryAfterSeconds });
}

function setAccountCookie(response, request, sessionId) {
  const secure = request.socket.encrypted || request.headers["x-forwarded-proto"] === "https" ? "; Secure" : "";
  response.setHeader(
    "Set-Cookie",
    `lumi_user=${encodeURIComponent(sessionId)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${ACCOUNT_SESSION_TTL_MS / 1000}${secure}`,
  );
}

function clearAccountCookie(response, request) {
  const secure = request.socket.encrypted || request.headers["x-forwarded-proto"] === "https" ? "; Secure" : "";
  response.setHeader("Set-Cookie", `lumi_user=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${secure}`);
}

function accountForSession(request, accounts) {
  const session = accountSession(request);
  return session ? accounts.find((account) => account.phone === session.phone) : null;
}

const scryptAsync = promisify(scrypt);

/* scrypt теперь асинхронный: хеширование идёт в пуле libuv и не блокирует
   event loop на ~100 мс, как это было со scryptSync внутри обработчика запроса */
async function hashPassword(password, salt = randomBytes(16).toString("hex")) {
  const derived = await scryptAsync(password, salt, 64);
  return { passwordSalt: salt, passwordHash: Buffer.from(derived).toString("hex") };
}

async function verifyPassword(password, account) {
  if (typeof password !== "string" || !account.passwordSalt || !account.passwordHash) return false;
  const { passwordHash } = await hashPassword(password, account.passwordSalt);
  const actual = Buffer.from(passwordHash, "hex");
  const expected = Buffer.from(account.passwordHash, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function validatePassword(password) {
  if (typeof password !== "string" || password.length < 12 || password.length > 200) {
    throw new ApiError(400, "Пароль должен содержать от 12 до 200 символов.");
  }
  return password;
}

function setAdminCookie(response, request, sessionId) {
  const secure = request.socket.encrypted ? "; Secure" : "";
  response.setHeader(
    "Set-Cookie",
    `lumi_admin=${encodeURIComponent(sessionId)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${ADMIN_SESSION_TTL_MS / 1000}${secure}`,
  );
}

function clearAdminCookie(response, request) {
  const secure = request.socket.encrypted ? "; Secure" : "";
  response.setHeader("Set-Cookie", `lumi_admin=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${secure}`);
}

function matchesAdminPassword(candidate) {
  if (!ADMIN_PASSWORD || typeof candidate !== "string") return false;
  const expected = createHash("sha256").update(ADMIN_PASSWORD).digest();
  const actual = createHash("sha256").update(candidate).digest();
  return timingSafeEqual(expected, actual);
}

function validBalance(account) {
  return isValidCoinBalance(account?.coins);
}

/* Бонусный счёт — часть общего баланса: приветственные монеты, которые
   списываются первыми, но не считаются пополнением. Счёт хранится в центах
   целыми числами, чтобы дробные ставки не накапливали ошибку округления. */
function bonusCoinsFor(account) {
  const value = account?.bonusCoins;
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return 0;
  const cents = Math.round(value * 100);
  const totalCents = Math.round((Number.isFinite(account?.coins) ? account.coins : 0) * 100);
  return Math.min(cents, Math.max(0, totalCents)) / 100;
}

function mainCoinsFor(account) {
  const totalCents = Math.round((Number.isFinite(account?.coins) ? account.coins : 0) * 100);
  const bonusCents = Math.round(bonusCoinsFor(account) * 100);
  return Math.max(0, totalCents - bonusCents) / 100;
}

function spendBonusCoins(account, delta, totalCoinsBefore) {
  /* опираемся на баланс до списания: bonusCoinsFor() уже ограничивает бонус
     текущим итогом, поэтому clamp считаем от прошлого значения, иначе часть
     бонуса списывалась бы дважды */
  const totalCents = Math.round(
    (Number.isFinite(totalCoinsBefore) ? totalCoinsBefore : account?.coins) * 100,
  );
  const storedCents =
    typeof account?.bonusCoins === "number" && Number.isFinite(account.bonusCoins) && account.bonusCoins > 0
      ? Math.round(account.bonusCoins * 100)
      : 0;
  const bonusCents = Math.min(storedCents, Math.max(0, totalCents));
  if (bonusCents <= 0) {
    account.bonusCoins = 0;
    return;
  }
  const spendCents = Math.min(bonusCents, Math.round(Math.abs(delta) * 100));
  account.bonusCoins = (bonusCents - spendCents) / 100;
}

function clientRequestId(body, required = false) {
  if (body.requestId === undefined && !required) return null;
  if (typeof body.requestId !== "string" || !/^[a-f0-9]{32}$/.test(body.requestId)) {
    throw new ApiError(400, "Идентификатор операции имеет неверный формат.");
  }
  return body.requestId;
}

function operationFingerprint(value) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

function findIdempotentTransaction(account, requestId, fingerprint) {
  if (!requestId) return null;
  const transaction = [...manualDepositsFor(account), ...manualWithdrawalsFor(account)]
    .find((entry) => entry.clientRequestId === requestId);
  if (transaction && transaction.requestFingerprint !== fingerprint) {
    throw new HttpError(409, "Этот идентификатор уже использован для другой операции.");
  }
  return transaction || null;
}

function applyCoinDelta(account, delta) {
  if (!validBalance(account) || !Number.isFinite(delta)) return false;
  let nextBalance;
  try {
    nextBalance = roundCoins(account.coins + delta);
  } catch {
    return false;
  }
  if (!isValidCoinBalance(nextBalance)) return false;
  const previousBalance = account.coins;
  account.coins = nextBalance;
  if (delta < 0) spendBonusCoins(account, delta, previousBalance);
  else if (account.bonusCoins !== undefined) account.bonusCoins = bonusCoinsFor(account);
  return true;
}

function publicTransaction(transaction) {
  const { callbackEventId, passwordHash, passwordSalt, clientRequestId, requestFingerprint, ...safeTransaction } = transaction;
  return safeTransaction;
}

function manualDepositsFor(account) {
  return Array.isArray(account.manualDeposits) ? account.manualDeposits : [];
}

function manualWithdrawalsFor(account) {
  return Array.isArray(account.manualWithdrawals) ? account.manualWithdrawals : [];
}

function frozenCoinsFor(account) {
  const cents = manualWithdrawalsFor(account)
    .filter((withdrawal) => withdrawal.status === "pending")
    .reduce((total, withdrawal) => total + BigInt(Math.round(withdrawal.coins * 100)), 0n);
  if (cents > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error("Frozen withdrawal balance exceeds the safe integer limit.");
  }
  return Number(cents) / 100;
}

function isSbpQrConfigured() {
  return SBP_QR_PAYLOAD.length > 0
    && SBP_QR_PAYLOAD.length <= 4096
    && !/[\u0000-\u001f\u007f]/.test(SBP_QR_PAYLOAD);
}

function adminOverview() {
  const accounts = readAccounts();
  return {
    payments: { mode: "manual", sbpQrConfigured: isSbpQrConfigured() },
    slotsBank: slotsGame.bankReport(readSlotsBank()),
    accounts: accounts.map((account) => ({
      phone: account.phone,
      nickname: account.nickname,
      fullName: account.fullName || "",
      coins: account.coins,
      bonusCoins: bonusCoinsFor(account),
      mainCoins: mainCoinsFor(account),
      frozenCoins: frozenCoinsFor(account),
      passwordConfigured: Boolean(account.passwordHash),
    })),
    deposits: accounts.flatMap((account) => manualDepositsFor(account).map((deposit) => ({
      ...publicTransaction(deposit),
      nickname: account.nickname,
      fullName: account.fullName || "",
      phone: account.phone,
    }))).reverse(),
    withdrawals: accounts.flatMap((account) => manualWithdrawalsFor(account).map((withdrawal) => ({
      ...publicTransaction(withdrawal),
      nickname: account.nickname,
      fullName: account.fullName || "",
      phone: account.phone,
    }))).reverse(),
  };
}

const ApiError = HttpError;

function apiRouteGroup(pathname) {
  return `/${pathname.split("/").filter(Boolean).slice(0, 2).join("/")}`;
}

function decodePathSegment(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    throw new HttpError(400, "Некорректный адрес запроса.");
  }
}

function safeErrorMessage(error) {
  let message = error instanceof Error ? error.message : String(error);
  const secrets = [ADMIN_PASSWORD, SBP_QR_PAYLOAD]
    .filter((value) => typeof value === "string" && value.length >= 4);
  for (const secret of secrets) message = message.replaceAll(secret, "[redacted]");
  return message
    .replace(/Bearer\s+\S+/gi, "Bearer [redacted]")
    .replace(/\b(?:api[_ -]?key|token|password|secret|authorization)\b\s*[:=]\s*[^,\s;]+/gi, "[credential redacted]")
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[email redacted]")
    .replace(/\+?\d[\d\s().-]{6,}\d/g, "[number redacted]")
    .replace(/\b\d{6,8}\b/g, "[number redacted]")
    .replace(/\bT[1-9A-HJ-NP-Za-km-z]{33}\b/g, "[address redacted]")
    .replace(/\b[A-Za-z0-9_.~-]{32,}\b/g, "[value redacted]")
    .replace(/[\r\n\t]+/g, " ")
    .slice(0, 240);
}

function sendJson(response, status, value) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  response.end(JSON.stringify(value));
}

function readBody(request) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let tooLarge = false;
    request.on("data", (chunk) => {
      if (tooLarge) return;
      size += chunk.length;
      if (size > MAX_API_BODY_BYTES) {
        tooLarge = true;
        chunks.length = 0;
        reject(new ApiError(413, "Размер запроса превышает допустимый предел."));
        request.resume();
        return;
      }
      chunks.push(chunk);
    });
    request.on("end", () => {
      if (tooLarge) return;
      let body;
      try {
        body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
      } catch {
        reject(new ApiError(400, "Тело запроса должно содержать корректный JSON."));
        return;
      }
      if (!body || typeof body !== "object" || Array.isArray(body)) {
        reject(new ApiError(400, "Тело запроса должно быть JSON-объектом."));
        return;
      }
      resolve(body);
    });
    request.on("error", (error) => {
      if (!tooLarge) reject(error);
    });
  });
}

function normalizePhone(value, countryCode, nationalNumber) {
  if (countryCode !== undefined || nationalNumber !== undefined) {
    try {
      return phoneCountries.normalizeNationalPhone(countryCode, nationalNumber);
    } catch (error) {
      throw new ApiError(400, error.message);
    }
  }
  const digits = String(value || "").replace(/\D/g, "");
  if (digits.length < 8 || digits.length > 15) {
    throw new ApiError(400, "Введи номер телефона из 8–15 цифр.");
  }
  return `+${digits}`;
}

function normalizeNickname(value) {
  const nickname = String(value || "").trim();
  if (nickname.length < 2 || nickname.length > 18 || !/^[\p{L}\p{N}_-]+$/u.test(nickname)) {
    throw new ApiError(400, "Никнейм: 2–18 букв, цифр, подчёркиваний или дефисов.");
  }
  return nickname;
}

function isValidFullName(value) {
  if (typeof value !== "string" || value.length < 5 || value.length > 100 || value !== value.trim()) return false;
  const parts = value.split(/\s+/);
  return parts.length >= 2
    && parts.every((part) => /^\p{L}[\p{L}\p{M}]*(?:['’-][\p{L}\p{M}]+)*$/u.test(part));
}

function normalizeFullName(value) {
  const fullName = String(value || "").trim().replace(/\s+/g, " ");
  if (!isValidFullName(fullName)) {
    throw new ApiError(400, "Имя и Фамилия обязательны: укажи не менее двух слов (5–100 символов).");
  }
  return fullName;
}

function parseCoinAmount(value) {
  if ((typeof value !== "number" && typeof value !== "string")
    || (typeof value === "string" && !/^\d+(?:\.\d{1,2})?$/.test(value.trim()))) {
    throw new ApiError(400, "Укажи сумму в монетах с точностью до 0,01.");
  }
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new ApiError(400, "Сумма должна быть больше нуля.");
  }
  try {
    const rounded = roundCoins(amount);
    if (rounded !== amount) throw new RangeError("Amount precision is invalid.");
    return rounded;
  } catch {
    throw new ApiError(400, "Сумма слишком велика или имеет неверную точность.");
  }
}

function publicAccount(account) {
  return {
    phone: account.phone,
    nickname: account.nickname,
    fullName: account.fullName || "",
    coins: account.coins,
    bonusCoins: bonusCoinsFor(account),
    mainCoins: mainCoinsFor(account),
    frozenCoins: frozenCoinsFor(account),
    winChancePercent: account.winChancePercent ?? null,
  };
}

/* История игр: отдельный файл на игрока — data/history/<цифры телефона>.json.
   В accounts.json история не пишется: там только пользователи и их настройки
   (баланс, пароль, winChancePercent). Файл читается один раз на изменение. */
const accountHistoryCache = new Map();

function accountHistoryFile(phone) {
  return path.join(HISTORY_DIR, `${String(phone).replace(/\D/g, "")}.json`);
}

function accountHistorySignature(file) {
  try {
    const stat = fs.statSync(file);
    return `${stat.mtimeMs}:${stat.size}`;
  } catch {
    return null;
  }
}

function isValidStoredHistory(value) {
  return isStoredRecord(value)
    && Array.isArray(value.items)
    && value.items.every((entry) => isStoredRecord(entry))
    && (value.sequence === undefined
      || (Number.isSafeInteger(value.sequence) && value.sequence >= 0))
    && value.items.every((entry) => entry.sequence === undefined
      || (Number.isSafeInteger(entry.sequence) && entry.sequence >= 0));
}

function readAccountHistory(phone) {
  const file = accountHistoryFile(phone);
  const signature = accountHistorySignature(file);
  if (!signature) {
    accountHistoryCache.delete(phone);
    return { sequence: 0, items: [] };
  }
  const cached = accountHistoryCache.get(phone);
  if (cached && cached.signature === signature) return cached.history;
  const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
  if (!isValidStoredHistory(parsed)) {
    throw new Error("data/history contains an invalid game history record.");
  }
  const history = {
    sequence: Number.isSafeInteger(parsed.sequence) ? parsed.sequence : 0,
    items: parsed.items,
  };
  accountHistoryCache.set(phone, { signature, history });
  return history;
}

function writeAccountHistory(phone, history) {
  fs.mkdirSync(HISTORY_DIR, { recursive: true });
  const file = accountHistoryFile(phone);
  const temporaryFile = `${file}.tmp`;
  fs.writeFileSync(temporaryFile, `${JSON.stringify(history, null, 2)}\n`, "utf8");
  fs.renameSync(temporaryFile, file);
  accountHistoryCache.set(phone, {
    signature: accountHistorySignature(file),
    history,
  });
}

function addGameHistory(account, { id, game, wager, payout, result, outcome, message, startedAt, requestFingerprint }) {
  const history = readAccountHistory(account.phone);
  const existing = history.items.find((entry) => entry.id === id);
  if (existing) return existing;

  const maxSequence = history.items.reduce(
    (maximum, entry) => Number.isSafeInteger(entry.sequence) ? Math.max(maximum, entry.sequence) : maximum,
    0,
  );
  const sequence = Math.max(maxSequence, Number.isSafeInteger(history.sequence)
    ? history.sequence
    : 0) + 1;
  if (!Number.isSafeInteger(sequence)) throw new Error("Game history sequence exceeds the safe integer limit.");

  const settledAt = new Date().toISOString();
  const record = {
    id,
    sequence,
    game,
    wager,
    payout: roundCoins(payout),
    net: roundCoins(payout) - wager,
    result,
    outcome,
    message,
    ...(requestFingerprint ? { requestFingerprint } : {}),
    startedAt: startedAt ? new Date(startedAt).toISOString() : settledAt,
    settledAt,
  };
  let items = [...history.items, record];
  if (items.length > GAME_HISTORY_LIMIT) {
    /* Держим только последние раунды, иначе файл истории растёт без предела */
    items = items
      .sort((left, right) => (left.sequence || 0) - (right.sequence || 0))
      .slice(-GAME_HISTORY_LIMIT);
  }
  writeAccountHistory(account.phone, { sequence, items });
  return record;
}

function historyPage(account, requestUrl) {
  const url = new URL(requestUrl, "http://localhost");
  const limitValue = url.searchParams.get("limit");
  const limit = limitValue === null ? 20 : Number(limitValue);
  const cursorValue = url.searchParams.get("before");
  const cursor = cursorValue === null ? null : Number(cursorValue);
  if (!Number.isInteger(limit) || limit < 1 || limit > 50
    || (cursorValue !== null && (!/^[1-9]\d*$/.test(cursorValue) || !Number.isSafeInteger(cursor)))) {
    throw new ApiError(400, "Некорректные параметры пагинации истории.");
  }
  const history = readAccountHistory(account.phone).items;
  const page = history
    .filter((entry) => Number.isSafeInteger(entry.sequence) && (cursor === null || entry.sequence < cursor))
    .sort((left, right) => right.sequence - left.sequence)
    .slice(0, limit + 1);
  const hasMore = page.length > limit;
  const items = page.slice(0, limit).map((entry) => {
    const publicEntry = { ...entry };
    delete publicEntry.requestFingerprint;
    return publicEntry;
  });
  return {
    items,
    nextCursor: hasMore ? items.at(-1).sequence : null,
    summary: history.reduce((totals, entry) => {
      const wager = Number(entry.wager);
      const payout = Number(entry.payout);
      if (!Number.isFinite(wager) || !Number.isFinite(payout)) return totals;
      const delta = roundCoins(Math.abs(payout - wager));
      if (payout > wager) totals.won = roundCoins(totals.won + delta);
      else if (payout < wager) totals.lost = roundCoins(totals.lost + delta);
      totals.rounds += 1;
      return totals;
    }, { won: 0, lost: 0, rounds: 0 }),
  };
}

function publicMinesActivity(accounts, viewerPhone = null) {
  const items = [];
  for (const account of accounts) {
    if (account.phone === viewerPhone) continue;

    const round = account.activeMinesRound;
    if (round?.status === "active"
      && isValidWager(round.wager)
      && Number.isInteger(round.mineCount)
      && Number.isFinite(round.multiplier)
      && Array.isArray(round.opened)) {
      items.push({
        nickname: account.nickname,
        wager: round.wager,
        mineCount: round.mineCount,
        safePicks: round.opened.length,
        multiplier: round.multiplier,
        payout: round.opened.length > 0 ? roundCoins(round.wager * round.multiplier) : 0,
        status: "active",
        timestamp: round.updatedAt || round.startedAt || null,
      });
    }

    for (const entry of readAccountHistory(account.phone).items.slice(-20)) {
      if (entry.game !== "mines"
        || !["mine", "won", "cashed_out"].includes(entry.result)
        || !isValidWager(entry.wager)
        || !isValidCoinBalance(entry.payout)) continue;

      const outcomeRound = entry.outcome?.round;
      const opened = Array.isArray(outcomeRound?.opened) ? outcomeRound.opened : [];
      items.push({
        nickname: account.nickname,
        wager: entry.wager,
        mineCount: Number.isInteger(outcomeRound?.mineCount) ? outcomeRound.mineCount : 0,
        safePicks: Math.max(0, opened.length - (entry.result === "mine" ? 1 : 0)),
        multiplier: Number.isFinite(outcomeRound?.multiplier) ? outcomeRound.multiplier : 0,
        payout: entry.payout,
        status: entry.result,
        timestamp: entry.settledAt || entry.startedAt || null,
      });
    }
  }

  items.sort((left, right) => {
    const leftTime = Date.parse(left.timestamp || "");
    const rightTime = Date.parse(right.timestamp || "");
    return (Number.isFinite(rightTime) ? rightTime : 0) - (Number.isFinite(leftTime) ? leftTime : 0);
  });
  return items.slice(0, 12);
}

/* Тексты сообщений на русском: дробная часть через запятую, множитель с «×»,
   а существительные согласуются с числом. */
function formatMessageCoins(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return "0,00";
  return number.toLocaleString("ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatMessageMultiplier(value) {
  return `${formatMessageCoins(value)}×`;
}

function pluralize(count, [one, few, many]) {
  const value = Math.abs(Math.trunc(Number(count) || 0)) % 100;
  const last = value % 10;
  if (value > 10 && value < 20) return many;
  if (last === 1) return one;
  if (last >= 2 && last <= 4) return few;
  return many;
}

function cellsWord(count) {
  return pluralize(count, ["клетка", "клетки", "клеток"]);
}

function coinsWord(count) {
  return pluralize(count, ["монета", "монеты", "монет"]);
}

function floorsWord(count) {
  return pluralize(count, ["этаж", "этажа", "этажей"]);
}

function cardLabel(rank, suit) {
  const names = { 1: "A", 11: "J", 12: "Q", 13: "K" };
  return `${names[rank] || rank}${suit || ""}`;
}

function crashMessage(round, resolution) {
  return resolution.result === "crashed"
    ? `Самолёт разбился на ${formatMessageMultiplier(round.resultMultiplier)} — кэшаут не успел.`
    : `${resolution.result === "auto_cashed_out" ? "Авто-кэшаут" : "Ты забрал"} на ${formatMessageMultiplier(round.resultMultiplier)}, выплата ${formatMessageCoins(resolution.payout)} ${coinsWord(resolution.payout)}.`;
}

function redNumber(number) {
  return ROULETTE_RED_NUMBERS.has(number);
}

function isValidWinChance(value) {
  return value == null || (Number.isInteger(value) && value >= 1 && value <= 100);
}

function limboMultiplierForRoll(roll) {
  if (!Number.isInteger(roll) || roll < 1 || roll > 10_000) {
    throw new Error("Некорректный результат RNG в Лимбо.");
  }
  return Math.max(1, Math.floor((9900 / roll) * 100) / 100);
}

function playGame(game, wager, option, winChancePercent, context = null) {
  if (!isValidWager(wager)) throw new ApiError(400, WAGER_ERROR_MESSAGE);
  if (!isValidWinChance(winChancePercent)) {
    throw new ApiError(400, "Шанс выигрыша должен быть целым числом от 1 до 100.");
  }
  const forcedWin = winChancePercent === null || winChancePercent === undefined
    ? null
    : randomInt(1, 101) <= winChancePercent;
  const choose = (items) => items[randomInt(0, items.length)];
  const shuffle = (items) => {
    for (let index = items.length - 1; index > 0; index -= 1) {
      const swapIndex = randomInt(0, index + 1);
      [items[index], items[swapIndex]] = [items[swapIndex], items[index]];
    }
    return items;
  };
  const sample = (items, count) => shuffle([...items]).slice(0, count);
  /* Лимит банка на выплату по этой ставке (ставка уже в банке). Если
     выигрыш не укладывается в лимит, раунд разрешается проигрышем: игра
     не выдаёт положительный выигрыш больше банка. Без лимита (юнит-вызовы
     playGame) ограничений нет. */
  const bankLimit = context && Number.isFinite(context.bankLimit)
    ? Math.max(0, Number(context.bankLimit))
    : Infinity;
  const fitsBank = (payout) => payout <= bankLimit;

  if (game === "roulette") {
    if (!["red", "black", "even", "odd", ...Array.from({ length: 37 }, (_, i) => String(i))].includes(option)) {
      throw new ApiError(400, "Выбери вариант ставки для рулетки.");
    }
    const winsBet = (number) => option === String(number)
      || (option === "red" && redNumber(number))
      || (option === "black" && number !== 0 && !redNumber(number))
      || (option === "even" && number !== 0 && number % 2 === 0)
      || (option === "odd" && number % 2 === 1);
    let number = forcedWin === null
      ? randomInt(0, 37)
      : choose(Array.from({ length: 37 }, (_, index) => index).filter((value) => winsBet(value) === forcedWin));
    let won = winsBet(number);
    let payout = won ? wager * (option === String(number) ? 36 : 2) : 0;
    if (!fitsBank(payout)) {
      const losingNumbers = Array.from({ length: 37 }, (_, index) => index).filter((value) => !winsBet(value));
      number = choose(losingNumbers);
      won = false;
      payout = 0;
    }
    const color = number === 0 ? "green" : redNumber(number) ? "red" : "black";
    const landingOffsetDegrees = (randomInt(0, 2001) / 1000 - 1) * (360 / 37) * 0.34;
    const colorName = color === "red" ? "красное" : color === "black" ? "чёрное" : "зелёное";
    return {
      payout,
      outcome: { number, color, won, landingOffsetDegrees },
      message: `Выпало ${number} (${colorName}). ${won ? "Ты выиграл!" : "В этот раз не повезло."}`,
    };
  }

  if (game === "dice") {
    if (!["over", "under"].includes(option)) throw new ApiError(400, "Выбери больше или меньше десяти.");
    let dice = Array.from({ length: 3 }, () => randomInt(1, 7));
    if (forcedWin !== null) {
      const outcomes = option === "over"
        ? forcedWin ? [[6, 5, 4], [4, 4, 4]] : [[1, 2, 3], [2, 2, 3]]
        : forcedWin ? [[1, 2, 3], [2, 2, 3]] : [[6, 5, 4], [4, 4, 4]];
      dice = choose(outcomes);
    }
    let roll = dice.reduce((sum, value) => sum + value, 0);
    let won = option === "over" ? roll > 10 : roll < 10;
    const payoutMultiplier = DICE_MULTIPLIERS[option];
    let payout = won ? roundCoins(wager * payoutMultiplier) : 0;
    if (!fitsBank(payout)) {
      dice = option === "over" ? choose([[1, 2, 3], [2, 2, 3]]) : choose([[6, 5, 4], [4, 4, 4]]);
      roll = dice.reduce((sum, value) => sum + value, 0);
      won = false;
      payout = 0;
    }
    return {
      payout,
      outcome: { roll, dice, won, payoutMultiplier },
      message: `Выпало ${roll} (${dice.join(", ")}). ${won ? `Выплата ×${formatMessageCoins(payoutMultiplier)}!` : "В этот раз не повезло."}`,
    };
  }

  if (game === "coinflip") {
    if (!["heads", "tails"].includes(option)) throw new ApiError(400, "Выбери орла или решку.");
    let result = forcedWin === null
      ? randomInt(0, 2) === 0 ? "heads" : "tails"
      : forcedWin ? option : option === "heads" ? "tails" : "heads";
    let won = result === option;
    let payout = won ? roundCoins(wager * STANDARD_WIN_MULTIPLIER) : 0;
    if (!fitsBank(payout)) {
      result = option === "heads" ? "tails" : "heads";
      won = false;
      payout = 0;
    }
    return {
      payout,
      outcome: { result, won },
      message: `Выпал ${result === "heads" ? "орёл" : "решка"}! ${won ? "Ты выиграл!" : "В этот раз не повезло."}`,
    };
  }

  if (game === "slots") {
    /* context.slotsBank — банк автомата вместе со ставкой спина, общий
       лимит банка казино — bankLimit: джекпот не может выдать больше,
       чем в банке есть. context.jackpotBlocked — на текущие сутки по МСК
       шанс крупных джекпотов обнулён. */
    const slotsBankLimit = context && Number.isFinite(context.slotsBank)
      ? Number(context.slotsBank)
      : Infinity;
    const slotsLimit = Math.max(0, Math.min(slotsBankLimit, bankLimit));
    const jackpotBlocked = context?.jackpotBlocked === true;
    /* Слоты ограничены потолком 4% выигрыша на спин: настройка аккаунта
       (50%, 99% и т.п.) не может поднять шанс выше. */
    const slotsChance = slotsGame.slotsWinChance(winChancePercent);
    const slotsForcedWin = slotsChance === null ? null : randomInt(1, 101) <= slotsChance;
    const rollReels = () => Array.from({ length: 3 }, () => choose(SLOT_SYMBOLS));
    let reels;
    if (slotsForcedWin === null) {
      reels = rollReels();
      /* шанс крупного джекпота обнулён — перекручиваем, пока не выпадет
         комбинация без тройки алмазов и семёрок */
      while (jackpotBlocked && slotsGame.isBigJackpot(reels)) reels = rollReels();
    } else if (slotsForcedWin) {
      const winSymbols = jackpotBlocked
        ? SLOT_SYMBOLS.filter((symbol) => !slotsGame.isBigJackpotSymbol(symbol))
        : SLOT_SYMBOLS;
      reels = Array(3).fill(choose(winSymbols));
    } else {
      const shuffledSymbols = [...SLOT_SYMBOLS];
      for (let index = shuffledSymbols.length - 1; index > 0; index -= 1) {
        const swapIndex = randomInt(0, index + 1);
        [shuffledSymbols[index], shuffledSymbols[swapIndex]] = [shuffledSymbols[swapIndex], shuffledSymbols[index]];
      }
      reels = shuffledSymbols.slice(0, 3);
    }
    let evaluation = slotsGame.evaluateReels(reels, wager, { bankLimit: slotsLimit });
    if (evaluation.fullPayout > slotsLimit) {
      /* комбинация дороже банка — перекручиваем на невыигрышную: пара
         возвращает ставку, если банк её покрывает, иначе три разных */
      if (roundCoins(wager) <= slotsLimit) {
        const pairSymbol = choose(SLOT_SYMBOLS);
        const otherSymbol = choose(SLOT_SYMBOLS.filter((symbol) => symbol !== pairSymbol));
        reels = shuffle([pairSymbol, pairSymbol, otherSymbol]);
      } else {
        reels = shuffle([...SLOT_SYMBOLS]).slice(0, 3);
      }
      evaluation = slotsGame.evaluateReels(reels, wager, { bankLimit: slotsLimit });
    }
    const message = evaluation.bankLimited
      ? `${reels.join("  ")} — Джекпот! Банк автомата ограничил выплату: ${formatMessageCoins(evaluation.payout)} ${coinsWord(evaluation.payout)}.`
      : `${reels.join("  ")} — ${evaluation.matching ? "Джекпот!" : evaluation.pair ? "Пара — ставка возвращена." : "Попробуй ещё раз!"}`;
    return {
      payout: evaluation.payout,
      outcome: {
        reels,
        won: evaluation.won,
        multiplier: evaluation.multiplier,
        bankLimited: evaluation.bankLimited,
      },
      message,
    };
  }

  if (game === "plinko") {
    const rows = option && typeof option === "object" && !Array.isArray(option) ? Number(option.rows) : 8;
    try {
      plinkoGame.multipliersFor(rows);
    } catch (error) {
      throw new ApiError(400, "Выбери от 6 до 16 рядов Plinko.");
    }
    const multipliers = plinkoGame.multipliersFor(rows);
    let bucket;
    if (forcedWin === null) {
      /* Крайние «джекпотные» корзины выпадают с суммарной вероятностью
         plinkoGame.JACKPOT_CHANCE (5–10%), внутренние — по биномиальным весам. */
      bucket = plinkoGame.bucketForRoll(rows, randomInt(0, plinkoGame.BUCKET_ROLL_RANGE));
    } else {
      const buckets = multipliers
        .map((multiplier, index) => ({ multiplier, bucket: index }))
        .filter(({ multiplier }) => (multiplier > 1) === forcedWin)
        .map(({ bucket: index }) => index);
      bucket = choose(buckets);
    }
    let multiplier = multipliers[bucket];
    let payout = roundCoins(wager * multiplier);
    if (!fitsBank(payout)) {
      /* банк не покрывает эту корзину — шарик падает в корзину в пределах банка */
      const allowedBuckets = multipliers
        .map((value, index) => ({ value, index }))
        .filter(({ value }) => roundCoins(wager * value) <= bankLimit)
        .map(({ index }) => index);
      if (allowedBuckets.length > 0) {
        bucket = choose(allowedBuckets);
        multiplier = multipliers[bucket];
        payout = roundCoins(wager * multiplier);
      } else {
        /* банк меньше даже минимальной выплаты — раунд без выплаты */
        const lowest = Math.min(...multipliers);
        bucket = multipliers.indexOf(lowest);
        multiplier = multipliers[bucket];
        payout = 0;
      }
    }
    const path = Array(rows).fill(0);
    for (const index of sample(Array.from({ length: rows }, (_, value) => value), bucket)) path[index] = 1;
    const won = payout > wager;
    return {
      payout,
      outcome: { path, bucket, multiplier, multipliers, rows, won },
      message: `Шарик попал в ${formatMessageMultiplier(multiplier)}. ${won ? "Отличный улов!" : "Попробуй ещё раз."}`,
    };
  }

  if (game === "limbo") {
    const target = Number(option);
    if (!Number.isFinite(target) || target < 1.1 || target > 50) {
      throw new ApiError(400, "Выбери коэффициент от 1,1x до 50x.");
    }
    const naturalMultiplier = limboMultiplierForRoll(randomInt(1, 10_001));
    const maximumLosingPoint = Math.floor((target - 0.01) * 100);
    let resultMultiplier = forcedWin === null
      ? naturalMultiplier
      : forcedWin
        ? roundCoins(target + randomInt(10, 301) / 100)
        : randomInt(100, maximumLosingPoint + 1) / 100;
    let won = resultMultiplier >= target;
    let payout = won ? roundCoins(wager * target) : 0;
    if (!fitsBank(payout)) {
      resultMultiplier = randomInt(100, maximumLosingPoint + 1) / 100;
      won = false;
      payout = 0;
    }
    return {
      payout,
      outcome: { targetMultiplier: target, resultMultiplier, won },
      message: won
        ? `Лимбо ${formatMessageMultiplier(resultMultiplier)} — цель пройдена!`
        : `Выпало ${formatMessageMultiplier(resultMultiplier)} — цель была ${formatMessageMultiplier(target)}.`,
    };
  }

  if (game === "hilo") {
    if (!["higher", "lower"].includes(option)) throw new ApiError(400, "Выбери «выше» или «ниже».");
    let current;
    let next;
    let currentSuit;
    let nextSuit;
    const suits = ["♠", "♥", "♦", "♣"];
    if (forcedWin !== null) {
      const pairs = [];
      for (let first = 1; first <= 13; first += 1) {
        for (let second = 1; second <= 13; second += 1) {
          const isWin = option === "higher" ? second > first : second < first;
          if (first !== second && isWin === forcedWin) pairs.push([first, second]);
        }
      }
      [current, next] = choose(pairs);
      currentSuit = choose(suits);
      nextSuit = choose(suits);
    } else {
      const deck = Array.from({ length: 52 }, (_, index) => ({ rank: index % 13 + 1, suit: suits[Math.floor(index / 13)] }));
      const firstCard = deck.splice(randomInt(0, deck.length), 1)[0];
      const secondCard = deck[randomInt(0, deck.length)];
      current = firstCard.rank;
      next = secondCard.rank;
      currentSuit = firstCard.suit;
      nextSuit = secondCard.suit;
    }
    let tied = current === next;
    let won = option === "higher" ? next > current : next < current;
    let payout = won ? roundCoins(wager * STANDARD_WIN_MULTIPLIER) : tied ? wager : 0;
    if (!fitsBank(payout)) {
      /* банк не покрывает выигрыш (или возврат при равенстве) — выпадает
         карта, которая ставку не закрывает */
      if (option === "higher") {
        current = randomInt(2, 14);
        next = randomInt(1, current);
      } else {
        current = randomInt(1, 13);
        next = randomInt(current + 1, 14);
      }
      currentSuit = choose(suits);
      nextSuit = choose(suits);
      tied = false;
      won = false;
      payout = 0;
    }
    return {
      payout,
      outcome: {
        current,
        next,
        currentSuit,
        nextSuit,
        won,
        tied,
      },
      message: tied
        ? `Выпала такая же карта ${cardLabel(current, currentSuit)}. Ставка возвращена.`
        : `Следующая карта — ${cardLabel(next, nextSuit)}: ${won ? "угадал!" : "не угадал."}`,
    };
  }

  if (game === "keno") {
    const selection = Array.isArray(option)
      ? { selected: option, boardSize: 12, pickCount: 3 }
      : option && typeof option === "object" ? option : {};
    const boardSize = Number(selection.boardSize ?? 12);
    const pickCount = Number(selection.pickCount ?? selection.selected?.length ?? 3);
    const selected = selection.selected;
    try {
      kenoGame.validateConfig(boardSize, pickCount);
    } catch (error) {
      throw new ApiError(400, "Настройки Кено: поле 12–24, выбор от 1 до 5 чисел.");
    }
    if (!Array.isArray(selected) || selected.length !== pickCount
      || selected.some((number) => !Number.isInteger(number) || number < 1 || number > boardSize)
      || new Set(selected).size !== pickCount) {
      const pickWord = pickCount === 1 ? "число" : pickCount >= 2 && pickCount <= 4 ? "числа" : "чисел";
      throw new ApiError(400, `Выбери ровно ${pickCount} разных ${pickWord} от 1 до ${boardSize}.`);
    }
    const pool = Array.from({ length: boardSize }, (_, number) => number + 1);
    const unselected = pool.filter((number) => !selected.includes(number));
    let drawn;
    if (forcedWin === null) drawn = sample(pool, 5);
    else if (forcedWin) drawn = [...selected, ...sample(unselected, 5 - pickCount)];
    else drawn = sample(unselected, 5);
    shuffle(drawn);
    let hits = selected.filter((number) => drawn.includes(number)).length;
    const multipliers = kenoGame.multipliersFor(boardSize, pickCount);
    let multiplier = multipliers[hits];
    let payout = roundCoins(wager * multiplier);
    let won = payout > wager;
    if (!fitsBank(payout)) {
      /* банк не покрывает выигрыш — выпадают числа без совпадений */
      drawn = sample(unselected, 5);
      shuffle(drawn);
      hits = 0;
      multiplier = multipliers[0];
      payout = roundCoins(wager * multiplier);
      won = payout > wager;
    }
    return {
      payout,
      outcome: { selected, drawn, hits, pickCount, boardSize, multiplier, multipliers, won },
      message: `Совпадений: ${hits} из ${pickCount}. Выплата ${formatMessageMultiplier(multiplier)}.`,
    };
  }

  throw new ApiError(400, "Unknown game.");
}

/* =========================================================
   Guard + роутер админ-эндпоинтов банка.

   Единая точка входа для /api/admin/bank/*: до разбора маршрута
   проверяется админ-сессия, поэтому ни один эндпоинт банка не
   доступен клиенту (ни гостю, ни игроку с обычной сессией).
   Здесь же живут эндпоинты банка пополнений и выплат (окно 24 часа):
     GET  /api/admin/bank/overview      — общий банк казино;
     GET  /api/admin/bank/games         — банки игр (блок dealer);
     GET  /api/admin/bank/transactions  — журнал с фильтрами game/type;
     GET  /api/admin/bank/payout-logs   — отказы и лимиты выплат;
     POST /api/admin/bank/adjust        — ручная корректировка банка.
   ========================================================= */
function handleAdminBank(request, response, pathname, body) {
  if (!adminSession(request)) {
    return sendJson(response, 401, { error: "Требуется вход администратора." });
  }
  const query = new URL(request.url, "http://localhost").searchParams;

  if (pathname === "/api/admin/bank/summary" && request.method === "GET") {
    return sendJson(response, 200, casinoBankGame.summaryReport(readCasinoBank()));
  }

  if (pathname === "/api/admin/bank/overview" && request.method === "GET") {
    return sendJson(response, 200, dealerBankGame.overviewReport(readDealerBank()));
  }

  if (pathname === "/api/admin/bank/games" && request.method === "GET") {
    const rolling = casinoBankGame.gamesReport(readCasinoBank());
    const dealer = dealerBankGame.gamesReport(readDealerBank());
    const dealerById = new Map(dealer.games.map((game) => [game.id, game]));
    return sendJson(response, 200, {
      ...rolling,
      dealer: dealer.dealer,
      dealerMode: dealer.mode,
      games: rolling.games.map((game) => {
        const dealerGame = dealerById.get(game.id);
        return {
          ...game,
          gameDeposits: dealerGame ? dealerGame.gameDeposits : 0,
          gamePayouts: dealerGame ? dealerGame.gamePayouts : 0,
          gameBank: dealerGame ? dealerGame.gameBank : 0,
        };
      }),
    });
  }

  if (pathname === "/api/admin/bank/history" && request.method === "GET") {
    const report = casinoBankGame.historyReport(readCasinoBank(), {
      game: query.get("game"),
      limit: query.get("limit"),
    });
    if (!report.ok) return sendJson(response, 400, { error: report.error });
    return sendJson(response, 200, report);
  }

  if (pathname === "/api/admin/bank/transactions" && request.method === "GET") {
    const report = dealerBankGame.transactionsReport(readDealerBank(), {
      game: query.get("game"),
      type: query.get("type"),
      limit: query.get("limit"),
    });
    if (!report.ok) return sendJson(response, 400, { error: report.error });
    return sendJson(response, 200, report);
  }

  if (pathname === "/api/admin/bank/payout-logs" && request.method === "GET") {
    const report = dealerBankGame.payoutLogsReport(readDealerBank(), {
      game: query.get("game"),
      limit: query.get("limit"),
    });
    if (!report.ok) return sendJson(response, 400, { error: report.error });
    return sendJson(response, 200, report);
  }

  if (pathname === "/api/admin/bank/adjust" && request.method === "POST") {
    const dealer = readDealerBank();
    const adjusted = dealerBankGame.adjustBank(dealer, {
      amount: body.amount,
      game: body.game ?? body.gameId ?? null,
      reason: body.reason,
      admin: "admin",
      now: Date.now(),
    });
    if (!adjusted.ok) return sendJson(response, 400, { error: adjusted.error });
    writeDealerBank(dealer);
    return sendJson(response, 200, {
      adjustment: adjusted.transaction,
      overview: dealerBankGame.overviewReport(dealer),
    });
  }

  if (pathname === "/api/admin/bank/settings" && request.method === "POST") {
    const bank = readCasinoBank();
    const updated = casinoBankGame.updateSettings(bank, {
      mode: body.mode,
      resumeGame: body.resumeGame,
      resumeAll: body.resumeAll,
    });
    if (!updated.ok) return sendJson(response, 400, { error: updated.error });
    let dealer = null;
    if (body.dealerMode !== undefined) {
      dealer = readDealerBank();
      const dealerUpdated = dealerBankGame.updateSettings(dealer, { mode: body.dealerMode });
      if (!dealerUpdated.ok) return sendJson(response, 400, { error: dealerUpdated.error });
    }
    writeCasinoBank(bank);
    if (dealer) writeDealerBank(dealer);
    const dealerState = dealer ?? readDealerBank();
    return sendJson(response, 200, {
      settings: updated.settings,
      dealerSettings: dealerBankGame.publicSettings(dealerState),
      summary: casinoBankGame.summaryReport(bank),
      overview: dealerBankGame.overviewReport(dealerState),
    });
  }

  return sendJson(response, 404, { error: "Страница не найдена." });
}

async function handleApi(request, response, pathname) {
  try {
    const body = await readBody(request);

    if (pathname === "/api/health" && request.method === "GET") {
      return sendJson(response, 200, healthSnapshot());
    }

    if (pathname === "/api/club/pulse" && request.method === "GET") {
      return sendJson(response, 200, clubPulseSnapshot());
    }

    /* Онлайн в шапке: вкладка отмечается пульсом и получает число игроков сейчас */
    if (pathname === "/api/presence" && request.method === "POST") {
      const id = normalizePresenceId(body.id);
      if (!id) return sendJson(response, 400, { error: "Некорректный идентификатор присутствия." });
      const now = Date.now();
      presenceClients.delete(id);
      presenceClients.set(id, now);
      prunePresence(now);
      while (presenceClients.size > PRESENCE_MAX_CLIENTS) {
        presenceClients.delete(presenceClients.keys().next().value);
      }
      return sendJson(response, 200, { online: presenceClients.size, ttlSeconds: PRESENCE_TTL_MS / 1000 });
    }

    /* Вкладка ушла со страницы или свернулась — снимаем отметку сразу */
    if (pathname === "/api/presence/leave" && request.method === "POST") {
      const id = normalizePresenceId(body.id);
      if (id) presenceClients.delete(id);
      return sendJson(response, 200, { online: presenceOnline() });
    }

    if (pathname === "/api/seo-health" && request.method === "GET") {
      return sendJson(response, 200, seo.seoHealth());
    }

    if (pathname === "/api/admin/login" && request.method === "POST") {
      if (!ADMIN_PASSWORD) {
        return sendJson(response, 503, { error: "Задай ADMIN_PASSWORD в переменных окружения." });
      }
      const adminLimitKey = `admin-login:${clientAddress(request)}`;
      const adminLimit = consumeRateLimit(adminLimitKey);
      if (!adminLimit.allowed) {
        return authRateLimitExceeded(response, adminLimit, "Слишком много попыток входа. Попробуй позже.");
      }

      if (!matchesAdminPassword(body.password)) {
        return sendJson(response, 401, { error: "Неверный пароль администратора." });
      }
      resetRateLimit(adminLimitKey);
      sweepExpiredSessions();

      const sessionId = randomBytes(32).toString("base64url");
      adminSessions.set(sessionId, { expiresAt: Date.now() + ADMIN_SESSION_TTL_MS });
      setAdminCookie(response, request, sessionId);
      return sendJson(response, 200, { authenticated: true });
    }

    if (pathname === "/api/admin/logout" && request.method === "POST") {
      adminSessions.delete(cookieValue(request, "lumi_admin"));
      clearAdminCookie(response, request);
      return sendJson(response, 200, { authenticated: false });
    }

    if (pathname === "/api/admin/session" && request.method === "GET") {
      return sendJson(response, 200, { authenticated: Boolean(adminSession(request)) });
    }

    if (pathname === "/api/admin/overview" && request.method === "GET") {
      if (!adminSession(request)) return sendJson(response, 401, { error: "Требуется вход администратора." });
      return sendJson(response, 200, adminOverview());
    }

    /* Банк выигрышей за 24 часа: только админ-панель (guard внутри обработчика) */
    if (pathname.startsWith("/api/admin/bank/")) {
      return handleAdminBank(request, response, pathname, body);
    }

    const adminPasswordMatch = pathname.match(/^\/api\/admin\/accounts\/([^/]+)\/password$/);
    if (adminPasswordMatch && request.method === "POST") {
      if (!adminSession(request)) return sendJson(response, 401, { error: "Требуется вход администратора." });
      const phone = normalizePhone(decodePathSegment(adminPasswordMatch[1]));
      const accounts = readAccounts();
      const account = accounts.find((entry) => entry.phone === phone);
      if (!account) return sendJson(response, 404, { error: "Аккаунт не найден." });
      const password = validatePassword(body.password);
      Object.assign(account, await hashPassword(password));
      for (const [sessionId, session] of accountSessions) {
        if (session.phone === account.phone) accountSessions.delete(sessionId);
      }
      saveAccounts(accounts);
      return sendJson(response, 200, { passwordConfigured: true });
    }

    const adminCreditMatch = pathname.match(/^\/api\/admin\/accounts\/([^/]+)\/credits$/);
    if (adminCreditMatch && request.method === "POST") {
      if (!adminSession(request)) return sendJson(response, 401, { error: "Требуется вход администратора." });
      const phone = normalizePhone(decodePathSegment(adminCreditMatch[1]));
      const coins = parseCoinAmount(body.coins);
      const requestId = clientRequestId(body, true);
      const fingerprint = operationFingerprint({ operation: "manual_credit", coins });
      const accounts = readAccounts();
      const account = accounts.find((entry) => entry.phone === phone);
      if (!account) return sendJson(response, 404, { error: "Аккаунт не найден." });
      const previousDeposit = findIdempotentTransaction(account, requestId, fingerprint);
      if (previousDeposit) {
        return sendJson(response, 200, {
          account: publicAccount(account),
          deposit: publicTransaction(previousDeposit),
          replayed: true,
        });
      }
      if (!applyCoinDelta(account, coins)) {
        return sendJson(response, 400, { error: "Начисление превышает допустимый баланс аккаунта." });
      }
      const deposit = {
        id: randomBytes(16).toString("hex"),
        coins,
        status: "credited",
        createdAt: new Date().toISOString(),
        creditedAt: new Date().toISOString(),
        clientRequestId: requestId,
        requestFingerprint: fingerprint,
      };
      account.manualDeposits ??= [];
      account.manualDeposits.push(deposit);
      saveAccounts(accounts);
      return sendJson(response, 201, {
        account: publicAccount(account),
        deposit: publicTransaction(deposit),
      });
    }

    const adminWithdrawalMatch = pathname.match(/^\/api\/admin\/withdrawals\/([^/]+)\/(approve|reject)$/);
    if (adminWithdrawalMatch && request.method === "POST") {
      if (!adminSession(request)) return sendJson(response, 401, { error: "Требуется вход администратора." });
      const [, withdrawalId, action] = adminWithdrawalMatch;
      const accounts = readAccounts();
      const account = accounts.find((entry) => manualWithdrawalsFor(entry)
        .some((withdrawal) => withdrawal.id === withdrawalId));
      const withdrawal = account && manualWithdrawalsFor(account)
        .find((entry) => entry.id === withdrawalId);
      if (!account || !withdrawal) return sendJson(response, 404, { error: "Заявка на вывод не найдена." });
      if (withdrawal.status !== "pending") {
        return sendJson(response, 409, { error: "Заявка уже обработана." });
      }
      if (action === "reject" && !applyCoinDelta(account, withdrawal.coins)) {
        return sendJson(response, 500, { error: "Не удалось безопасно вернуть замороженные монеты." });
      }
      withdrawal.status = action === "approve" ? "approved" : "rejected";
      withdrawal.resolvedAt = new Date().toISOString();
      saveAccounts(accounts);
      return sendJson(response, 200, {
        account: publicAccount(account),
        withdrawal: publicTransaction(withdrawal),
      });
    }
    if (pathname === "/api/account/session" && request.method === "GET") {
      const accounts = readAccounts();
      const account = accountForSession(request, accounts);
      if (!account) return sendJson(response, 200, { authenticated: false });
      return sendJson(response, 200, { authenticated: true, account: publicAccount(account) });
    }

    if (pathname === "/api/history" && request.method === "GET") {
      const accounts = readAccounts();
      const account = accountForSession(request, accounts);
      if (!account) return sendJson(response, 401, { error: "Войди в аккаунт снова." });
      return sendJson(response, 200, historyPage(account, request.url));
    }

    if (pathname === "/api/mines/activity" && request.method === "GET") {
      const accounts = readAccounts();
      const viewer = accountForSession(request, accounts);
      return sendJson(response, 200, { items: publicMinesActivity(accounts, viewer?.phone) });
    }

    if (pathname === "/api/mines/state" && request.method === "GET") {
      const accounts = readAccounts();
      const account = accountForSession(request, accounts);
      if (!account) return sendJson(response, 401, { error: "Войди в аккаунт снова." });
      return sendJson(response, 200, {
        round: account.activeMinesRound?.status === "active"
          ? minesGame.publicRound(account.activeMinesRound)
          : null,
      });
    }

    if (pathname === "/api/mines/start" && request.method === "POST") {
      const accounts = readAccounts();
      const account = accountForSession(request, accounts);
      if (!account) return sendJson(response, 401, { error: "Войди в аккаунт снова." });
      if (!validBalance(account)) return sendJson(response, 500, { error: "Баланс аккаунта некорректен." });
      const casinoBank = readCasinoBank();
      const bankNow = Date.now();
      const bankPaused = casinoBankPausedError(casinoBank, "mines", bankNow);
      if (bankPaused) return sendJson(response, 409, bankPaused);
      if (account.activeMinesRound?.status === "active") {
        return sendJson(response, 409, { error: "Сначала заверши текущий раунд в Минах." });
      }
      const wager = Number(body.wager);
      const mineCount = Number(body.mineCount);
      const round = minesGame.startRound(wager, mineCount);
      round.id = randomBytes(16).toString("hex");
      round.startedAt = new Date().toISOString();
      round.updatedAt = round.startedAt;
      if (wager > account.coins) return sendJson(response, 400, { error: "Недостаточно монет для этой ставки." });
      if (!applyCoinDelta(account, -wager)) {
        return sendJson(response, 500, { error: "Не удалось безопасно списать ставку." });
      }
      recordCasinoBankWager(casinoBank, "mines", wager, account, bankNow);
      account.activeMinesRound = round;
      writeCasinoBank(casinoBank);
      saveAccounts(accounts);
      return sendJson(response, 201, {
        account: publicAccount(account),
        round: minesGame.publicRound(round),
      });
    }

    const minesAction = pathname.match(/^\/api\/mines\/(reveal|cashout)$/);
    if (minesAction && request.method === "POST") {
      const accounts = readAccounts();
      const account = accountForSession(request, accounts);
      if (!account) return sendJson(response, 401, { error: "Войди в аккаунт снова." });
      if (!validBalance(account)) return sendJson(response, 500, { error: "Баланс аккаунта некорректен." });
      const round = account.activeMinesRound;
      if (!round || round.status !== "active") {
        return sendJson(response, 409, { error: "Нет активного раунда в Минах." });
      }
      const action = minesAction[1];
      const resolution = action === "reveal"
        ? minesGame.revealCell(round, Number(body.index))
        : minesGame.cashOut(round);
      round.updatedAt = new Date().toISOString();
      const casinoBank = readCasinoBank();
      const bankNow = Date.now();
      const bankPayout = resolution.payout > 0
        ? settleCasinoBankPayout(casinoBank, "mines", resolution.payout, account, bankNow)
        : null;
      const bankNote = bankPayout ? casinoBankPayoutNote(bankPayout.paid, resolution.payout) : "";
      if (bankPayout) resolution.payout = bankPayout.paid;
      if (resolution.payout > 0) {
        if (!applyCoinDelta(account, resolution.payout)) {
          return sendJson(response, 500, { error: "Игра вернула некорректный баланс." });
        }
      }
      const finished = round.status !== "active";
      const resultRound = minesGame.publicRound(round, resolution.result === "mine");
      let message = resolution.result === "safe"
        ? `Безопасно! Открыто ${round.opened.length} ${cellsWord(round.opened.length)}, ${formatMessageMultiplier(round.multiplier)}.`
        : resolution.result === "mine"
          ? "Мина! Ставка проиграна."
          : resolution.result === "won"
            ? `Поле пройдено: выплата ${formatMessageCoins(resolution.payout)} ${coinsWord(resolution.payout)}.`
            : `Вы забрали ${formatMessageCoins(resolution.payout)} ${coinsWord(resolution.payout)} на ${formatMessageMultiplier(round.multiplier)}.`;
      if (finished) {
        message = `${message}${bankNote}`;
        addGameHistory(account, {
          id: round.id || randomBytes(16).toString("hex"),
          game: "mines",
          wager: round.wager,
          payout: resolution.payout,
          result: resolution.result,
          outcome: { round: resultRound },
          message,
          startedAt: round.startedAt,
        });
        delete account.activeMinesRound;
      }
      if (bankPayout) writeCasinoBank(casinoBank);
      saveAccounts(accounts);
      return sendJson(response, 200, {
        account: publicAccount(account),
        round: resultRound,
        result: resolution.result,
        payout: resolution.payout,
        message,
      });
    }

    if (pathname === "/api/tower/state" && request.method === "GET") {
      const accounts = readAccounts();
      const account = accountForSession(request, accounts);
      if (!account) return sendJson(response, 401, { error: "Войди в аккаунт снова." });
      return sendJson(response, 200, {
        round: account.activeTowerRound?.status === "active"
          ? towerGame.publicRound(account.activeTowerRound)
          : null,
      });
    }

    if (pathname === "/api/tower/start" && request.method === "POST") {
      const accounts = readAccounts();
      const account = accountForSession(request, accounts);
      if (!account) return sendJson(response, 401, { error: "Войди в аккаунт снова." });
      if (!validBalance(account)) return sendJson(response, 500, { error: "Баланс аккаунта некорректен." });
      const casinoBank = readCasinoBank();
      const bankNow = Date.now();
      const bankPaused = casinoBankPausedError(casinoBank, "tower", bankNow);
      if (bankPaused) return sendJson(response, 409, bankPaused);
      if (account.activeTowerRound?.status === "active") {
        return sendJson(response, 409, { error: "Сначала заверши текущий раунд в Башне." });
      }
      const wager = Number(body.wager);
      const round = towerGame.startRound(wager);
      round.id = randomBytes(16).toString("hex");
      round.startedAt = new Date().toISOString();
      if (wager > account.coins) return sendJson(response, 400, { error: "Недостаточно монет для этой ставки." });
      if (!applyCoinDelta(account, -wager)) {
        return sendJson(response, 500, { error: "Не удалось безопасно списать ставку." });
      }
      recordCasinoBankWager(casinoBank, "tower", wager, account, bankNow);
      account.activeTowerRound = round;
      writeCasinoBank(casinoBank);
      saveAccounts(accounts);
      return sendJson(response, 201, {
        account: publicAccount(account),
        round: towerGame.publicRound(round),
      });
    }

    const towerAction = pathname.match(/^\/api\/tower\/(reveal|cashout)$/);
    if (towerAction && request.method === "POST") {
      const accounts = readAccounts();
      const account = accountForSession(request, accounts);
      if (!account) return sendJson(response, 401, { error: "Войди в аккаунт снова." });
      if (!validBalance(account)) return sendJson(response, 500, { error: "Баланс аккаунта некорректен." });
      const round = account.activeTowerRound;
      if (!round || round.status !== "active") {
        return sendJson(response, 409, { error: "Нет активного раунда в Башне." });
      }
      const resolution = towerAction[1] === "reveal"
        ? towerGame.revealTile(round, Number(body.tile))
        : towerGame.cashOut(round);
      const casinoBank = readCasinoBank();
      const bankNow = Date.now();
      const bankPayout = resolution.payout > 0
        ? settleCasinoBankPayout(casinoBank, "tower", resolution.payout, account, bankNow)
        : null;
      const bankNote = bankPayout ? casinoBankPayoutNote(bankPayout.paid, resolution.payout) : "";
      if (bankPayout) resolution.payout = bankPayout.paid;
      if (resolution.payout > 0) {
        if (!applyCoinDelta(account, resolution.payout)) {
          return sendJson(response, 500, { error: "Игра вернула некорректный баланс." });
        }
      }
      const finished = round.status !== "active";
      const resultRound = towerGame.publicRound(round, resolution.result === "trap");
      let message = resolution.result === "safe"
        ? `Безопасная плитка! Пройдено ${round.currentFloor} ${floorsWord(round.currentFloor)}, ${formatMessageMultiplier(round.multiplier)}. Решай сам: продолжить или забрать выплату.`
        : resolution.result === "trap"
          ? "Ловушка! Раунд завершён, ставка проиграна."
          : `Ты забрал ${formatMessageCoins(resolution.payout)} ${coinsWord(resolution.payout)} на ${formatMessageMultiplier(round.multiplier)}.`;
      if (finished) {
        message = `${message}${bankNote}`;
        addGameHistory(account, {
          id: round.id || randomBytes(16).toString("hex"),
          game: "tower",
          wager: round.wager,
          payout: resolution.payout,
          result: resolution.result,
          outcome: { round: resultRound },
          message,
          startedAt: round.startedAt,
        });
        delete account.activeTowerRound;
      }
      if (bankPayout) writeCasinoBank(casinoBank);
      saveAccounts(accounts);
      return sendJson(response, 200, {
        account: publicAccount(account),
        round: resultRound,
        result: resolution.result,
        payout: resolution.payout,
        message,
      });
    }

    if (pathname === "/api/crash/state" && request.method === "GET") {
      const accounts = readAccounts();
      const account = accountForSession(request, accounts);
      /* Стол общий и живёт без остановок, поэтому гостю отдаём тот же
         снимок раунда и ленту: полёт видно и без входа в аккаунт,
         а личных полей (ставка, очередь, баланс) у гостя нет. */
      if (!account) {
        return sendJson(response, 200, {
          account: null,
          round: null,
          queued: null,
          ...crashTableSnapshot(accounts, Date.now()),
        });
      }
      if (!validBalance(account)) return sendJson(response, 500, { error: "Баланс аккаунта некорректен." });
      const round = account.activeCrashRound;
      const now = Date.now();
      /* окно ставок могло закрыться только что: сначала фиксируем точку краша
         раунда по банку всех игроков, потом считаем результат ставки */
      crashRoundTable.advance(now);
      let changed = promoteQueuedCrashBet(account, now);
      const resolution = round?.status === "active" ? crashGame.updateRound(round, now) : null;
      let message = null;
      let casinoBank = null;
      if (resolution) {
        const requestedPayout = resolution.payout;
        let bankNote = "";
        if (requestedPayout > 0) {
          casinoBank = readCasinoBank();
          const bankPayout = settleCasinoBankPayout(casinoBank, "crash", requestedPayout, account, now);
          resolution.payout = bankPayout.paid;
          round.payout = bankPayout.paid;
          bankNote = casinoBankPayoutNote(bankPayout.paid, requestedPayout);
        }
        message = `${crashMessage(round, resolution)}${bankNote}`;
        if (!applyCoinDelta(account, resolution.payout)) {
          return sendJson(response, 500, { error: "Игра вернула некорректный баланс." });
        }
        addGameHistory(account, {
          id: round.id || randomBytes(16).toString("hex"),
          game: "crash",
          wager: round.wager,
          payout: resolution.payout,
          result: resolution.result,
          outcome: { round: crashGame.publicRound(round, now) },
          message,
          startedAt: round.startedAt,
        });
        delete account.activeCrashRound;
        changed = true;
      }
      if (changed) {
        if (casinoBank) writeCasinoBank(casinoBank);
        saveAccounts(accounts);
      }
      return sendJson(response, 200, {
        account: publicAccount(account),
        round: crashGame.publicRound(round, now),
        queued: queuedCrashBetPublic(account.queuedCrashBet),
        ...crashTableSnapshot(accounts, now),
        ...(resolution ? { result: resolution.result, payout: resolution.payout, message } : {}),
      });
    }

    if (pathname === "/api/crash/start" && request.method === "POST") {
      const accounts = readAccounts();
      const account = accountForSession(request, accounts);
      if (!account) return sendJson(response, 401, { error: "Войди в аккаунт снова." });
      if (!validBalance(account)) return sendJson(response, 500, { error: "Баланс аккаунта некорректен." });
      const casinoBank = readCasinoBank();
      const pauseNow = Date.now();
      const bankPaused = casinoBankPausedError(casinoBank, "crash", pauseNow);
      if (bankPaused) return sendJson(response, 409, bankPaused);
      if (account.activeCrashRound?.status === "active") {
        return sendJson(response, 409, { error: "Сначала заверши текущий полёт Crash." });
      }
      if (account.queuedCrashBet) {
        return sendJson(response, 409, { error: "Ставка на следующий раунд уже принята." });
      }
      const wager = Number(body.wager);
      const autoCashoutTarget = body.autoCashoutTarget == null ? null : Number(body.autoCashoutTarget);
      const startNow = Date.now();
      promoteQueuedCrashBet(account, startNow);
      const bettingRound = crashRoundTable.bettingRound(startNow);
      if (!bettingRound) {
        /* окно закрыто: ставка встаёт в очередь и стартует сама */
        crashGame.assertBet(wager, autoCashoutTarget);
        if (wager > account.coins) return sendJson(response, 400, { error: "Недостаточно монет для этой ставки." });
        if (!applyCoinDelta(account, -wager)) {
          return sendJson(response, 500, { error: "Не удалось безопасно списать ставку." });
        }
        account.queuedCrashBet = {
          id: randomBytes(16).toString("hex"),
          wager,
          autoCashoutTarget,
          placedAt: startNow,
        };
        recordCasinoBankWager(casinoBank, "crash", wager, account, startNow);
        writeCasinoBank(casinoBank);
        saveAccounts(accounts);
        return sendJson(response, 202, {
          account: publicAccount(account),
          round: null,
          queued: queuedCrashBetPublic(account.queuedCrashBet),
          ...crashTableSnapshot(accounts, startNow),
        });
      }
      const round = crashGame.startRound(wager, autoCashoutTarget, bettingRound.flightStartAt, {
        /* точка краша фиксируется на закрытии окна ставок — по банку всех игроков */
        crashPending: true,
        tableId: bettingRound.id,
      });
      round.id = randomBytes(16).toString("hex");
      if (wager > account.coins) return sendJson(response, 400, { error: "Недостаточно монет для этой ставки." });
      if (!applyCoinDelta(account, -wager)) {
        return sendJson(response, 500, { error: "Не удалось безопасно списать ставку." });
      }
      account.activeCrashRound = round;
      recordCasinoBankWager(casinoBank, "crash", wager, account, startNow);
      writeCasinoBank(casinoBank);
      saveAccounts(accounts);
      return sendJson(response, 201, {
        account: publicAccount(account),
        round: crashGame.publicRound(round, startNow),
        queued: null,
        ...crashTableSnapshot(accounts, startNow),
      });
    }

    if (pathname === "/api/crash/cancel" && request.method === "POST") {
      const accounts = readAccounts();
      const account = accountForSession(request, accounts);
      if (!account) return sendJson(response, 401, { error: "Войди в аккаунт снова." });
      if (!validBalance(account)) return sendJson(response, 500, { error: "Баланс аккаунта некорректен." });
      const queued = account.queuedCrashBet;
      const cancelNow = Date.now();
      if (!queued) {
        return sendJson(response, 409, {
          error: "Отложенной ставки уже нет: раунд начался.",
          ...crashTableSnapshot(accounts, cancelNow),
        });
      }
      const refund = Number(queued.wager);
      delete account.queuedCrashBet;
      if (!applyCoinDelta(account, refund)) {
        account.queuedCrashBet = queued;
        return sendJson(response, 500, { error: "Не удалось вернуть ставку." });
      }
      const cancelBank = readCasinoBank();
      recordCasinoBankRefund(cancelBank, "crash", refund, account, cancelNow);
      writeCasinoBank(cancelBank);
      saveAccounts(accounts);
      return sendJson(response, 200, {
        account: publicAccount(account),
        round: crashGame.publicRound(account.activeCrashRound, cancelNow),
        queued: null,
        cancelled: true,
        message: `Ставка отменена — ${formatMessageCoins(refund)} ${coinsWord(refund)} вернулись на счёт.`,
        ...crashTableSnapshot(accounts, cancelNow),
      });
    }

    if (pathname === "/api/crash/cashout" && request.method === "POST") {
      const accounts = readAccounts();
      const account = accountForSession(request, accounts);
      if (!account) return sendJson(response, 401, { error: "Войди в аккаунт снова." });
      if (!validBalance(account)) return sendJson(response, 500, { error: "Баланс аккаунта некорректен." });
      const cashNow = Date.now();
      /* окно ставок могло закрыться прямо перед запросом: фиксируем точку краша
         раунда по банку всех игроков до расчёта кэшаута */
      crashRoundTable.advance(cashNow);
      const round = account.activeCrashRound;
      if (!round || round.status !== "active") {
        return sendJson(response, 409, {
          error: account.queuedCrashBet
            ? "Ставка ждёт старта раунда — заберёшь во время полёта."
            : "Нет активного полёта Crash.",
        });
      }
      if (Number.isFinite(round.startedAt) && cashNow < round.startedAt) {
        return sendJson(response, 409, { error: "Полёт ещё не начался — заберёшь сразу после старта." });
      }
      const resolution = crashGame.cashOut(round);
      const requestedPayout = resolution.payout;
      const casinoBank = readCasinoBank();
      const payoutNow = Date.now();
      const bankPayout = requestedPayout > 0
        ? settleCasinoBankPayout(casinoBank, "crash", requestedPayout, account, payoutNow)
        : null;
      if (bankPayout) {
        resolution.payout = bankPayout.paid;
        round.payout = bankPayout.paid;
      }
      if (!applyCoinDelta(account, resolution.payout)) {
        return sendJson(response, 500, { error: "Игра вернула некорректный баланс." });
      }
      const finalRound = crashGame.publicRound(round, cashNow);
      const message = `${crashMessage(round, resolution)}${bankPayout ? casinoBankPayoutNote(bankPayout.paid, requestedPayout) : ""}`;
      addGameHistory(account, {
        id: round.id || randomBytes(16).toString("hex"),
        game: "crash",
        wager: round.wager,
        payout: resolution.payout,
        result: resolution.result,
        outcome: { round: finalRound },
        message,
        startedAt: round.startedAt,
      });
      delete account.activeCrashRound;
      if (bankPayout) writeCasinoBank(casinoBank);
      saveAccounts(accounts);
      return sendJson(response, 200, {
        account: publicAccount(account),
        round: finalRound,
        ...crashTableSnapshot(accounts, cashNow),
        result: resolution.result,
        payout: resolution.payout,
        message,
      });
    }

    if (pathname === "/api/blackjack/state" && request.method === "GET") {
      const accounts = readAccounts();
      const account = accountForSession(request, accounts);
      if (!account) return sendJson(response, 401, { error: "Войди в аккаунт снова." });
      return sendJson(response, 200, {
        round: account.activeBlackjackRound?.status === "active"
          ? blackjackGame.publicRound(account.activeBlackjackRound)
          : null,
      });
    }

    if (pathname === "/api/blackjack/start" && request.method === "POST") {
      const accounts = readAccounts();
      const account = accountForSession(request, accounts);
      if (!account) return sendJson(response, 401, { error: "Войди в аккаунт снова." });
      if (!validBalance(account)) return sendJson(response, 500, { error: "Баланс аккаунта некорректен." });
      const casinoBank = readCasinoBank();
      const bankNow = Date.now();
      const bankPaused = casinoBankPausedError(casinoBank, "blackjack", bankNow);
      if (bankPaused) return sendJson(response, 409, bankPaused);
      if (account.activeBlackjackRound?.status === "active") {
        return sendJson(response, 409, { error: "Сначала заверши текущую раздачу." });
      }
      const wager = Number(body.wager);
      const round = blackjackGame.startRound(wager);
      round.id = randomBytes(16).toString("hex");
      round.startedAt = new Date().toISOString();
      if (wager > account.coins) return sendJson(response, 400, { error: "Недостаточно монет для этой ставки." });
      if (!applyCoinDelta(account, -wager)) {
        return sendJson(response, 500, { error: "Не удалось безопасно списать ставку." });
      }
      recordCasinoBankWager(casinoBank, "blackjack", wager, account, bankNow);
      let resolution = null;
      let message = "Твой ход: взять ещё карту или остановиться.";
      if (round.status === "settled") {
        resolution = { result: round.result, payout: round.payout };
        let bankNote = "";
        if (round.payout > 0) {
          const bankPayout = settleCasinoBankPayout(casinoBank, "blackjack", round.payout, account, bankNow);
          round.payout = bankPayout.paid;
          resolution.payout = bankPayout.paid;
          bankNote = casinoBankPayoutNote(bankPayout.paid, bankPayout.requested);
        }
        if (!applyCoinDelta(account, round.payout)) {
          return sendJson(response, 500, { error: "Игра вернула некорректный баланс." });
        }
        message = `${blackjackGame.messageFor(round.result)}${bankNote}`;
        addGameHistory(account, {
          id: round.id,
          game: "blackjack",
          wager: round.wager,
          payout: round.payout,
          result: round.result,
          outcome: { round: blackjackGame.publicRound(round) },
          message,
          startedAt: round.startedAt,
        });
      } else {
        account.activeBlackjackRound = round;
      }
      writeCasinoBank(casinoBank);
      saveAccounts(accounts);
      return sendJson(response, 201, {
        account: publicAccount(account),
        round: blackjackGame.publicRound(round),
        ...(resolution ? { result: resolution.result, payout: resolution.payout } : {}),
        message,
      });
    }

    const blackjackAction = pathname.match(/^\/api\/blackjack\/(hit|stand)$/);
    if (blackjackAction && request.method === "POST") {
      const accounts = readAccounts();
      const account = accountForSession(request, accounts);
      if (!account) return sendJson(response, 401, { error: "Войди в аккаунт снова." });
      if (!validBalance(account)) return sendJson(response, 500, { error: "Баланс аккаунта некорректен." });
      const round = account.activeBlackjackRound;
      if (!round || round.status !== "active") {
        return sendJson(response, 409, { error: "Нет активной раздачи в блэкджеке." });
      }
      const resolution = blackjackAction[1] === "hit"
        ? blackjackGame.hit(round)
        : blackjackGame.stand(round);
      let message = blackjackGame.messageFor(resolution.result);
      let casinoBank = null;
      if (round.status === "settled") {
        if (resolution.payout > 0) {
          casinoBank = readCasinoBank();
          const bankPayout = settleCasinoBankPayout(casinoBank, "blackjack", resolution.payout, account, Date.now());
          resolution.payout = bankPayout.paid;
          round.payout = bankPayout.paid;
          message = `${message}${casinoBankPayoutNote(bankPayout.paid, bankPayout.requested)}`;
        }
        if (!applyCoinDelta(account, resolution.payout)) {
          return sendJson(response, 500, { error: "Игра вернула некорректный баланс." });
        }
        addGameHistory(account, {
          id: round.id || randomBytes(16).toString("hex"),
          game: "blackjack",
          wager: round.wager,
          payout: resolution.payout,
          result: resolution.result,
          outcome: { round: blackjackGame.publicRound(round) },
          message,
          startedAt: round.startedAt,
        });
        delete account.activeBlackjackRound;
      }
      if (casinoBank) writeCasinoBank(casinoBank);
      saveAccounts(accounts);
      return sendJson(response, 200, {
        account: publicAccount(account),
        round: blackjackGame.publicRound(round),
        result: resolution.result,
        payout: resolution.payout,
        message,
      });
    }

    if (pathname === "/api/logout" && request.method === "POST") {
      accountSessions.delete(cookieValue(request, "lumi_user"));
      clearAccountCookie(response, request);
      return sendJson(response, 200, { authenticated: false });
    }

    if (pathname === "/api/register") {
      if (request.method !== "POST") return sendJson(response, 405, { error: "Метод не поддерживается." });
      const registerLimitKey = `register:${clientAddress(request)}`;
      const registerLimit = consumeRateLimit(registerLimitKey);
      if (!registerLimit.allowed) {
        return authRateLimitExceeded(response, registerLimit, "Слишком много регистраций. Попробуй позже.");
      }
      const phone = normalizePhone(body.phone, body.countryCode, body.nationalNumber);
      const nickname = normalizeNickname(body.nickname);
      const fullName = normalizeFullName(body.fullName);
      const password = validatePassword(body.password);
      const accounts = readAccounts();
      if (accounts.some((account) => account.phone === phone)) {
        return sendJson(response, 409, { error: "Аккаунт с таким номером уже существует. Войди." });
      }
      if (accounts.some((account) => account.nickname.toLowerCase() === nickname.toLowerCase())) {
        return sendJson(response, 409, { error: "Этот никнейм уже занят." });
      }
      const account = {
        phone,
        nickname,
        fullName,
        coins: STARTING_COINS,
        bonusCoins: STARTING_COINS,
        winChancePercent: 50,
        manualDeposits: [],
        manualWithdrawals: [],
        ...(await hashPassword(password)),
      };
      accounts.push(account);
      saveAccounts(accounts);
      resetRateLimit(registerLimitKey);
      sweepExpiredSessions();
      openAccountSession(request, response, phone);
      return sendJson(response, 201, { account: publicAccount(account) });
    }

    if (pathname === "/api/login") {
      if (request.method !== "POST") return sendJson(response, 405, { error: "Метод не поддерживается." });
      const loginLimitKey = `login:${clientAddress(request)}`;
      const loginLimit = consumeRateLimit(loginLimitKey);
      if (!loginLimit.allowed) {
        return authRateLimitExceeded(response, loginLimit, "Слишком много попыток входа. Попробуй позже.");
      }
      const phone = normalizePhone(body.phone, body.countryCode, body.nationalNumber);
      const nickname = normalizeNickname(body.nickname);
      const identityLimitKey = `login-id:${phone}`;
      const identityLimit = consumeRateLimit(identityLimitKey, AUTH_RATE_WINDOW_MS, AUTH_RATE_MAX_FAILURES_PER_IDENTITY);
      if (!identityLimit.allowed) {
        return authRateLimitExceeded(response, identityLimit, "Слишком много попыток для этого номера. Попробуй позже.");
      }
      const accounts = readAccounts();
      const account = accounts.find(
        (candidate) => candidate.phone === phone && candidate.nickname.toLowerCase() === nickname.toLowerCase(),
      );
      if (!account) return sendJson(response, 401, { error: "Аккаунт с таким номером и никнеймом не найден." });
      if (!account.passwordHash) {
        return sendJson(response, 403, {
          code: "PASSWORD_SETUP_REQUIRED",
          error: "Для защиты баланса администратор должен задать пароль этому старому аккаунту в админ-панели.",
        });
      }
      if (!(await verifyPassword(body.password, account))) {
        return sendJson(response, 401, { error: "Неверный пароль." });
      }
      resetRateLimit(loginLimitKey);
      resetRateLimit(identityLimitKey);
      sweepExpiredSessions();
      openAccountSession(request, response, phone);
      return sendJson(response, 200, { account: publicAccount(account) });
    }

    if (pathname === "/api/sbp/qr.png" && request.method === "GET") {
      if (!isSbpQrConfigured()) {
        return sendJson(response, 503, { error: "QR-код СБП ещё не настроен. Добавь официальный payload банка в SBP_QR_PAYLOAD." });
      }
      const image = await QRCode.toBuffer(SBP_QR_PAYLOAD, {
        type: "png",
        width: 280,
        margin: 2,
        errorCorrectionLevel: "M",
      });
      response.writeHead(200, {
        "Content-Type": "image/png",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      });
      return response.end(image);
    }

    if (pathname === "/api/wallet" && request.method === "GET") {
      const accounts = readAccounts();
      const account = accountForSession(request, accounts);
      if (!account) return sendJson(response, 401, { error: "Войди в аккаунт снова." });
      return sendJson(response, 200, {
        account: publicAccount(account),
        payments: { mode: "manual", sbpQrConfigured: isSbpQrConfigured() },
        deposits: manualDepositsFor(account).slice().reverse().map(publicTransaction),
        withdrawals: manualWithdrawalsFor(account).slice().reverse().map(publicTransaction),
      });
    }

    if (pathname === "/api/withdrawals") {
      if (request.method !== "POST") return sendJson(response, 405, { error: "Метод не поддерживается." });
      const accounts = readAccounts();
      const account = accountForSession(request, accounts);
      if (!account) return sendJson(response, 401, { error: "Войди в аккаунт снова." });
      if (!validBalance(account)) return sendJson(response, 500, { error: "Баланс аккаунта некорректен." });
      const coins = parseCoinAmount(body.coins);
      const requestId = clientRequestId(body, true);
      const fingerprint = operationFingerprint({ operation: "withdrawal", coins });
      const previousWithdrawal = findIdempotentTransaction(account, requestId, fingerprint);
      if (previousWithdrawal) {
        return sendJson(response, 200, {
          account: publicAccount(account),
          withdrawal: publicTransaction(previousWithdrawal),
          replayed: true,
        });
      }
      if (account.coins < coins) return sendJson(response, 400, { error: "Недостаточно доступных монет для этой заявки." });
      if (!applyCoinDelta(account, -coins)) {
        return sendJson(response, 500, { error: "Не удалось безопасно заморозить монеты." });
      }
      const withdrawal = {
        id: randomBytes(16).toString("hex"),
        coins,
        status: "pending",
        createdAt: new Date().toISOString(),
        clientRequestId: requestId,
        requestFingerprint: fingerprint,
      };
      account.manualWithdrawals ??= [];
      account.manualWithdrawals.push(withdrawal);
      saveAccounts(accounts);
      return sendJson(response, 201, {
        account: publicAccount(account),
        withdrawal: publicTransaction(withdrawal),
      });
    }
    if (pathname === "/api/play") {
      if (request.method !== "POST") return sendJson(response, 405, { error: "Метод не поддерживается." });
      const accounts = readAccounts();
      const account = accountForSession(request, accounts);
      if (!account) return sendJson(response, 401, { error: "Войди в аккаунт снова." });
      if (!validBalance(account)) return sendJson(response, 500, { error: "Баланс аккаунта некорректен." });
      const wager = Number(body.wager);
      if (!isValidWager(wager)) {
        return sendJson(response, 400, { error: WAGER_ERROR_MESSAGE });
      }
      const game = String(body.game || "");
      const option = body.option ?? "";
      const requestId = clientRequestId(body, true);
      const requestFingerprint = createHash("sha256")
        .update(JSON.stringify({ game, wager, option }))
        .digest("hex");
      if (requestId) {
        const previousRound = readAccountHistory(account.phone).items.find((entry) => entry.id === requestId);
        if (previousRound) {
          if (previousRound.requestFingerprint !== requestFingerprint) {
            return sendJson(response, 409, { error: "Этот идентификатор уже использован для другого раунда." });
          }
          return sendJson(response, 200, {
            account: publicAccount(account),
            payout: previousRound.payout,
            outcome: previousRound.outcome,
            message: previousRound.message,
            replayed: true,
          });
        }
      }
      const configuredWinChance = account.winChancePercent ?? null;
      if (!isValidWinChance(configuredWinChance)) {
        return sendJson(response, 500, {
          error: "В data/accounts.json для winChancePercent укажи целое число от 1 до 100 или null.",
        });
      }
      const winChancePercent = configuredWinChance;
      if (wager > account.coins) return sendJson(response, 400, { error: "Недостаточно монет для этой ставки." });
      /* Слоты играют против банка дилера: ставка спина уже входит в банк,
         джекпот выплачивается только в пределах банка, а после минусовых
         суток по МСК шанс крупных джекпотов на новые сутки равен нулю. */
      const casinoBank = readCasinoBank();
      const bankNow = Date.now();
      const bankPaused = casinoBankPausedError(casinoBank, game, bankNow);
      if (bankPaused) return sendJson(response, 409, bankPaused);
      /* Ставка зачисляется в банк до розыгрыша: игра получает лимит
         выплаты (банк вместе со ставкой) и не выдаёт выигрыш, который
         банк не может покрыть. При ошибке валидации банк не сохраняется. */
      recordCasinoBankWager(casinoBank, game, wager, account, bankNow);
      const bankLimit = casinoBankPayoutAllowance(casinoBank, game, bankNow);
      const gameContext = { bankLimit };
      let slotsBank = null;
      if (game === "slots") {
        slotsBank = readSlotsBank();
        const budget = slotsGame.slotsSpinBudget(slotsBank, wager, bankNow);
        gameContext.slotsBank = budget.availableBank;
        gameContext.jackpotBlocked = budget.jackpotBlocked;
      }
      const result = playGame(game, wager, option, winChancePercent, gameContext);
      /* Контрольная проверка банка: при обычном ходе выплата уже укладывается
         в лимит, но расчёт банка всё равно фиксирует фактическую сумму. */
      const requestedPayout = result.payout;
      const bankPayout = settleCasinoBankPayout(casinoBank, game, requestedPayout, account, bankNow);
      if (bankPayout.paid !== requestedPayout) {
        result.payout = bankPayout.paid;
        result.message = `${result.message}${casinoBankPayoutNote(bankPayout.paid, requestedPayout)}`;
      }
      /* ставка и выплата проводятся отдельно: ставка списывает бонусные
         монеты первыми, а выигрыш приходит на рублёвый счёт */
      if (!applyCoinDelta(account, -wager)) {
        return sendJson(response, 500, { error: "Игра вернула некорректный баланс." });
      }
      if (!applyCoinDelta(account, result.payout)) {
        return sendJson(response, 500, { error: "Игра вернула некорректный баланс." });
      }
      addGameHistory(account, {
        id: requestId || randomBytes(16).toString("hex"),
        game,
        wager,
        payout: result.payout,
        result: result.outcome.result || (result.payout > wager ? "win" : result.payout === wager ? "push" : "loss"),
        outcome: result.outcome,
        message: result.message,
        requestFingerprint: requestId ? requestFingerprint : null,
      });
      if (slotsBank) {
        slotsGame.recordSlotsSpin(slotsBank, { wager, payout: result.payout, now: bankNow });
        writeSlotsBank(slotsBank);
      }
      writeCasinoBank(casinoBank);
      saveAccounts(accounts);
      return sendJson(response, 200, { account: publicAccount(account), ...result });
    }

    return sendJson(response, 404, { error: "Страница не найдена." });
  } catch (error) {
    const route = apiRouteGroup(pathname);
    if (error instanceof HttpError) {
      return sendJson(response, error.status, { error: error.message });
    }
    if (error instanceof SyntaxError) {
      console.error("Local JSON storage contains invalid JSON.", {
        method: request.method,
        route,
        error: error.name,
      });
      return sendJson(response, 500, { error: "Файл аккаунтов содержит некорректные данные." });
    }
    const errorMessage = error instanceof Error ? error.message : String(error);
    if (errorMessage.includes("accounts.json")) {
      console.error("Local JSON storage read/write failed.", {
        method: request.method,
        route,
        error: error instanceof Error ? error.code || error.name : "UnknownError",
      });
      return sendJson(response, 500, { error: "Не удалось прочитать или сохранить данные аккаунта." });
    }
    console.error("Unhandled API request failed.", {
      method: request.method,
      route,
      error: error instanceof Error ? `${error.name}: ${safeErrorMessage(error)}` : "Unknown error",
    });
    return sendJson(response, 500, { error: "Внутренняя ошибка сервера. Попробуй ещё раз." });
  }
}

/* ---------------- статика: brotli/gzip, ETag, авто-версии ---------------- */

function acceptsEncoding(header, encoding) {
  const value = String(header || "").toLowerCase();
  if (!value) return false;
  return new RegExp(`(^|[,\\s])${encoding}(\\s*;|\\s*,|\\s*$)`).test(value);
}

function storeCompressed(key, buffer) {
  while (compressedCache.size >= COMPRESSED_CACHE_LIMIT) {
    const oldestKey = compressedCache.keys().next().value;
    if (oldestKey === undefined) break;
    compressedCache.delete(oldestKey);
  }
  compressedCache.set(key, buffer);
  return buffer;
}

function compressBuffer(buffer, encoding) {
  if (encoding === "br") {
    return zlib.brotliCompressSync(buffer, {
      params: {
        [zlib.constants.BROTLI_PARAM_QUALITY]: 11,
        [zlib.constants.BROTLI_PARAM_SIZE_HINT]: buffer.length,
      },
    });
  }
  return zlib.gzipSync(buffer, { level: 9 });
}

function safeAssetPath(assetUrl) {
  const withoutQuery = String(assetUrl).split("?")[0].split("#")[0];
  if (!withoutQuery.startsWith("/")) return null;
  const resolved = path.resolve(PUBLIC_DIR, withoutQuery.slice(1));
  if (!resolved.startsWith(`${PUBLIC_DIR}${path.sep}`)) return null;
  return resolved;
}

/* Версия ассета = хеш его содержимого: ручные ?v=dice-top-v2 больше не нужны */
function assetVersion(assetUrl) {
  const filePath = safeAssetPath(assetUrl);
  if (!filePath) return null;
  let stat;
  try {
    stat = fs.statSync(filePath);
  } catch {
    return null;
  }
  if (!stat.isFile()) return null;
  const stamp = `${stat.mtimeMs}:${stat.size}`;
  const cached = assetVersionCache.get(filePath);
  if (cached && cached.stamp === stamp) return cached.hash;
  const hash = createHash("sha256").update(fs.readFileSync(filePath)).digest("hex").slice(0, 12);
  assetVersionCache.set(filePath, { stamp, hash });
  return hash;
}

function rewriteAssetVersions(html) {
  return html.replace(/((?:href|src)=")(\/[^"?#]+)\?v=[^"]*(")/g, (match, prefix, url, suffix) => {
    const hash = assetVersion(url);
    return hash ? `${prefix}${url}?v=${hash}${suffix}` : match;
  });
}

function serveStaticFile(request, response, filePath) {
  const extension = path.extname(filePath).toLowerCase();
  const isHtml = extension === ".html";
  let payload;
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile()) throw Object.assign(new Error("Not a regular file"), { code: "ENOENT" });
    payload = fs.readFileSync(filePath);
  } catch (error) {
    const missing = error?.code === "ENOENT" || error?.code === "ENOTDIR" || error?.code === "EISDIR";
    if (!missing) {
      console.error("Static file read failed.", {
        method: request.method,
        resourceType: extension || "unknown",
        error: error?.code || error?.name || "UnknownError",
      });
    }
    response.writeHead(missing ? 404 : 500, {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
    });
    return response.end(missing ? "Not found" : "Internal server error");
  }

  if (isHtml) {
    const html = payload.toString("utf8");
    const decorated = path.basename(filePath) === "index.html" ? seo.decorateIndexHtml(html) : html;
    payload = Buffer.from(rewriteAssetVersions(decorated), "utf8");
  }

  const etag = `W/"${createHash("sha256").update(payload).digest("hex").slice(0, 16)}"`;
  const versioned = /[?&]v=/.test(String(request.url || ""));
  const cacheControl = isHtml
    ? "no-cache, must-revalidate"
    : versioned
      ? "public, max-age=31536000, immutable"
      : "public, max-age=3600";

  const ifNoneMatch = String(request.headers["if-none-match"] || "")
    .split(",")
    .map((value) => value.trim());
  if (ifNoneMatch.includes(etag) || ifNoneMatch.includes("*")) {
    response.writeHead(304, { ETag: etag, "Cache-Control": cacheControl, Vary: "Accept-Encoding" });
    return response.end();
  }

  const headers = {
    "Content-Type": MIME_TYPES[extension] || "application/octet-stream",
    "Cache-Control": cacheControl,
    ETag: etag,
    Vary: "Accept-Encoding",
  };

  let body = payload;
  if (COMPRESSIBLE_EXTENSIONS.has(extension) && payload.length >= COMPRESSION_MIN_BYTES) {
    const acceptEncoding = request.headers["accept-encoding"];
    const encoding = acceptsEncoding(acceptEncoding, "br")
      ? "br"
      : acceptsEncoding(acceptEncoding, "gzip") ? "gzip" : null;
    if (encoding) {
      const cacheKey = `${filePath}|${etag}|${encoding}`;
      let compressed = compressedCache.get(cacheKey);
      if (!compressed) {
        try {
          compressed = storeCompressed(cacheKey, compressBuffer(payload, encoding));
        } catch (error) {
          console.error("Static compression failed.", { encoding, error: error?.name || "UnknownError" });
          compressed = null;
        }
      }
      if (compressed && compressed.length < payload.length) {
        body = compressed;
        headers["Content-Encoding"] = encoding;
      }
    }
  }

  headers["Content-Length"] = String(body.length);
  response.writeHead(200, headers);
  if (request.method === "HEAD") return response.end();
  return response.end(body);
}

/* ---------------- наблюдаемость и целостность ---------------- */

function ledgerAudit(force = false) {
  const now = Date.now();
  if (!force && ledgedAuditState.report && now - ledgedAuditState.checkedAt < LEDGER_AUDIT_CACHE_MS) {
    return ledgedAuditState.report;
  }
  const report = {
    checkedAt: new Date(now).toISOString(),
    accounts: 0,
    mismatches: [],
    totals: { coins: 0, frozen: 0, deposits: 0, withdrawals: 0 },
  };
  let accounts = [];
  try {
    accounts = readAccounts();
  } catch {
    report.mismatches.push({ phone: null, reason: "storage_unreadable" });
  }
  for (const account of accounts) {
    report.accounts += 1;
    if (!isValidCoinBalance(account.coins)) {
      report.mismatches.push({ phone: account.phone, reason: "invalid_balance" });
    } else {
      report.totals.coins = roundCoins(report.totals.coins + account.coins);
    }
    const withdrawals = Array.isArray(account.manualWithdrawals) ? account.manualWithdrawals : [];
    const computedFrozen = roundCoins(withdrawals
      .filter((entry) => entry.status === "pending")
      .reduce((sum, entry) => sum + roundCoins(entry.coins), 0));
    if (computedFrozen !== frozenCoinsFor(account)) {
      report.mismatches.push({ phone: account.phone, reason: "frozen_mismatch" });
    }
    report.totals.frozen = roundCoins(report.totals.frozen + computedFrozen);
    const deposits = Array.isArray(account.manualDeposits) ? account.manualDeposits : [];
    report.totals.deposits = roundCoins(report.totals.deposits
      + deposits.reduce((sum, entry) => sum + roundCoins(entry.coins), 0));
    report.totals.withdrawals = roundCoins(report.totals.withdrawals
      + withdrawals
        .filter((entry) => entry.status === "approved")
        .reduce((sum, entry) => sum + roundCoins(entry.coins), 0));
  }
  ledgedAuditState.report = report;
  ledgedAuditState.checkedAt = now;
  return report;
}

function writeLedgerReport() {
  try {
    fs.writeFileSync(
      path.join(DATA_DIR, "ledger-audit.json"),
      `${JSON.stringify(ledgerAudit(true), null, 2)}\n`,
      "utf8",
    );
  } catch (error) {
    console.error("Ledger audit report could not be written.", { error: error?.code || error?.name || "UnknownError" });
  }
}

function healthSnapshot() {
  const audit = ledgerAudit();
  let storage;
  try {
    const stat = fs.statSync(ACCOUNTS_FILE);
    storage = { bytes: stat.size, updatedAt: new Date(stat.mtimeMs).toISOString() };
  } catch {
    storage = { bytes: 0, updatedAt: null };
  }
  return {
    status: audit.mismatches.length === 0 ? "ok" : "degraded",
    version: SERVER_VERSION,
    startedAt: new Date(SERVER_STARTED_AT).toISOString(),
    uptimeSeconds: Math.round((Date.now() - SERVER_STARTED_AT) / 1000),
    accounts: audit.accounts,
    storage,
    ledger: {
      ok: audit.mismatches.length === 0,
      mismatches: audit.mismatches.length,
      checkedAt: audit.checkedAt,
      totals: audit.totals,
    },
    sessions: { accounts: accountSessions.size, admins: adminSessions.size },
    assets: { versioned: assetVersionCache.size, compressed: compressedCache.size },
    memoryMb: Math.round(process.memoryUsage().rss / (1024 * 1024)),
  };
}

/* ── Онлайн на сайте ──────────────────────────────────────────────────
   Клиент присылает свой идентификатор вкладки и получает число игроков
   прямо сейчас. Просроченные отметки вычищаются при каждом обращении,
   поэтому счётчик не зависит от отдельного таймера и не копит мусор. */
function normalizePresenceId(value) {
  const id = typeof value === "string" ? value.trim() : "";
  return /^[a-zA-Z0-9_-]{8,64}$/.test(id) ? id : "";
}

function prunePresence(now = Date.now()) {
  for (const [id, seenAt] of presenceClients) {
    if (now - seenAt > PRESENCE_TTL_MS) presenceClients.delete(id);
  }
}

function presenceOnline(now = Date.now()) {
  prunePresence(now);
  return presenceClients.size;
}

/* Никнейм в публичной ленте показываем частично: первые две буквы и точки */
function maskNickname(value) {
  const nickname = String(value || "").trim();
  if (!nickname) return "гость";
  const visible = nickname.slice(0, Math.min(2, nickname.length));
  const hiddenCount = Math.max(1, Math.min(3, nickname.length - visible.length));
  return `${visible}${"•".repeat(hiddenCount)}`;
}

/* «Пульс клуба»: агрегат по всем аккаунтам за окно времени.
   Публикуются только множители, число раундов и частичные никнеймы — ставки и балансы не раскрываются. */
function clubPulseSnapshot() {
  const now = Date.now();
  if (clubPulseState.value && now - clubPulseState.at < CLUB_PULSE_CACHE_MS) {
    return clubPulseState.value;
  }
  const since = now - CLUB_PULSE_WINDOW_MS;
  const stats = new Map();
  const feed = [];
  const players = new Set();
  for (const account of readAccounts()) {
    const history = readAccountHistory(account.phone).items;
    for (const entry of history) {
      if (!entry || typeof entry.game !== "string" || !CLUB_PULSE_GAMES.has(entry.game)) continue;
      const settledAt = Date.parse(entry.settledAt || entry.startedAt || "");
      if (!Number.isFinite(settledAt) || settledAt < since) continue;
      const wager = Number(entry.wager);
      const payout = Number(entry.payout);
      if (!Number.isFinite(wager) || !Number.isFinite(payout) || wager <= 0 || payout < 0) continue;
      const multiplier = Math.min(payout / wager, 10_000);
      const stat = stats.get(entry.game) || { rounds: 0, wins: 0, best: 0, sum: 0 };
      stat.rounds += 1;
      if (multiplier > 1) stat.wins += 1;
      stat.best = Math.max(stat.best, multiplier);
      stat.sum += multiplier;
      stats.set(entry.game, stat);
      players.add(account.phone);
      feed.push({
        game: entry.game,
        nickname: maskNickname(account.nickname),
        multiplier: roundCoins(multiplier),
        won: multiplier > 1,
        at: new Date(settledAt).toISOString(),
      });
    }
  }
  feed.sort((left, right) => Date.parse(right.at) - Date.parse(left.at));
  const games = [...stats.entries()]
    .map(([id, stat]) => ({
      id,
      rounds: stat.rounds,
      wins: stat.wins,
      bestMultiplier: roundCoins(stat.best),
      avgMultiplier: roundCoins(stat.sum / stat.rounds),
      heat: roundCoins(Math.min(1, stat.rounds / 40) * 0.7 + Math.min(1, stat.best / 20) * 0.3),
    }))
    .sort((left, right) => right.heat - left.heat);
  const best = feed.reduce(
    (top, item) => (!top || item.multiplier > top.multiplier ? item : top),
    null,
  );
  const value = {
    generatedAt: new Date(now).toISOString(),
    windowHours: CLUB_PULSE_WINDOW_MS / 3_600_000,
    rounds: feed.length,
    players: players.size,
    best,
    hot: games.length > 0 ? games[0].id : null,
    games,
    feed: feed.slice(0, CLUB_PULSE_FEED_LIMIT),
  };
  clubPulseState.at = now;
  clubPulseState.value = value;
  return value;
}

function logRequest(request, response, pathname, startedAtNs) {
  const isApi = pathname.startsWith("/api/");
  const status = response.statusCode;
  if (!isApi && status < 400) return;
  const durationMs = Number(process.hrtime.bigint() - startedAtNs) / 1e6;
  /* Для 404 логируем фактический путь — по нему видно битые ссылки и ловушки краулеров */
  const pathLabel = isApi ? apiRouteGroup(pathname) : status === 404 ? String(pathname).slice(0, 200) : "static";
  console.log(JSON.stringify({
    level: status >= 500 ? "error" : status >= 400 ? "warn" : "info",
    msg: "request",
    method: request.method,
    path: pathLabel,
    status,
    ms: Math.round(durationMs * 10) / 10,
  }));
}


const server = http.createServer((request, response) => {
  const startedAtNs = process.hrtime.bigint();
  for (const [headerName, headerValue] of Object.entries(SECURITY_HEADERS)) {
    response.setHeader(headerName, headerValue);
  }
  /* Если включены счётчики аналитики (YANDEX_METRIKA_ID / GA4_ID), CSP расширяется
     только доменами счётчиков и хэшами инлайн-скриптов инициализации */
  const seoCsp = seo.analyticsCspHeader(SECURITY_HEADERS["Content-Security-Policy"]);
  if (seoCsp) response.setHeader("Content-Security-Policy", seoCsp);

  let pathname;
  let search = "";
  try {
    const parsedUrl = new URL(request.url, "http://localhost");
    pathname = parsedUrl.pathname;
    search = parsedUrl.search;
  } catch {
    response.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
    return response.end("Bad request");
  }
  response.on("finish", () => logRequest(request, response, pathname, startedAtNs));

  const forwardedProto = String(request.headers["x-forwarded-proto"] || "").split(",")[0].trim().toLowerCase();
  if (forwardedProto === "https") {
    response.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
  if (
    pathname.startsWith("/api/") ||
    pathname === "/admin" ||
    pathname === "/admin/" ||
    pathname === "/admin.html" ||
    pathname.startsWith("/admin/")
  ) {
    response.setHeader("X-Robots-Tag", "noindex, nofollow");
  }

  /* SEO-маршруты: robots/sitemap/manifest, серверные страницы, редиректы и 404 */
  if (seo.handlePublic(request, response, pathname, search)) return;

  if (pathname.startsWith("/api/")) {
    const getRoutes = [
      "/api/admin/session",
      "/api/admin/overview",
      "/api/admin/bank/summary",
      "/api/admin/bank/games",
      "/api/admin/bank/history",
      "/api/admin/bank/overview",
      "/api/admin/bank/transactions",
      "/api/admin/bank/payout-logs",
      "/api/account/session",
      "/api/history",
      "/api/mines/activity",
      "/api/mines/state",
      "/api/tower/state",
      "/api/crash/state",
      "/api/blackjack/state",
      "/api/wallet",
      "/api/sbp/qr.png",
      "/api/health",
      "/api/seo-health",
      "/api/club/pulse",
    ];
    if (request.method !== "POST" && !(request.method === "GET" && getRoutes.includes(pathname))) {
      return sendJson(response, 405, { error: "Метод не поддерживается." });
    }
    if (request.method === "POST" && request.headers.origin) {
      try {
        if (new URL(request.headers.origin).host !== request.headers.host) {
          return sendJson(response, 403, { error: "Cross-origin запрос отклонён." });
        }
      } catch {
        return sendJson(response, 403, { error: "Некорректный Origin." });
      }
    }
    void handleApi(request, response, pathname).catch((error) => {
      console.error("API handler escaped its error boundary.", {
        method: request.method,
        route: apiRouteGroup(pathname),
        error: error instanceof Error ? error.name : "UnknownError",
        message: safeErrorMessage(error),
      });
      if (response.destroyed || response.writableEnded) return;
      if (response.headersSent) return response.destroy();
      return sendJson(response, 500, { error: "Внутренняя ошибка сервера. Попробуй ещё раз." });
    });
    return;
  }

  let relativePath;
  try {
    relativePath = pathname === "/"
      ? "index.html"
      : pathname === "/admin" || pathname === "/admin/"
        ? "admin.html"
        /* /history, /wallet, /game/<стол> рисует SPA: отдаём тот же index.html */
        : seo.isSpaRoute(pathname)
          ? "index.html"
          : decodeURIComponent(pathname.slice(1));
  } catch {
    response.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
    return response.end("Bad request");
  }
  const filePath = path.resolve(PUBLIC_DIR, relativePath);
  if (!filePath.startsWith(`${PUBLIC_DIR}${path.sep}`)) {
    response.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
    return response.end("Forbidden");
  }

  return serveStaticFile(request, response, filePath);
});

/* IPv4-адреса машины в локальной сети: телефон должен зайти на один из них,
   поэтому при старте печатаем готовые ссылки, а не только localhost. */
const LAN_INTERFACE_PRIORITY = /(wi-?fi|wlan|wireless|беспровод|ethernet|локальн)/i;
function localNetworkAddresses() {
  const seen = new Set();
  const entries = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    for (const entry of list || []) {
      if (entry.internal) continue;
      if (entry.family !== "IPv4" && entry.family !== 4) continue;
      if (entry.address.startsWith("169.254.")) continue;
      if (seen.has(entry.address)) continue;
      seen.add(entry.address);
      entries.push({ name, address: entry.address });
    }
  }
  return entries.sort((a, b) => Number(LAN_INTERFACE_PRIORITY.test(b.name)) - Number(LAN_INTERFACE_PRIORITY.test(a.name)));
}

function logNetworkAccess(port) {
  if (HOST !== "0.0.0.0" && HOST !== "::" && HOST !== "") {
    console.log(`Listening on ${HOST}:${port} (локальная сеть отключена через HOST).`);
    return;
  }
  const addresses = localNetworkAddresses();
  if (!addresses.length) {
    console.log("Локальная сеть не найдена: подключи ПК и телефон к одному Wi-Fi, чтобы открыть сайт с телефона.");
    return;
  }
  for (const entry of addresses) {
    console.log(`Доступ из домашней сети Wi-Fi: http://${entry.address}:${port}  (${entry.name})`);
  }
  console.log("Если телефон не открывает ссылку — разреши Node.js в брандмауэре Windows для частных сетей.");
}

if (require.main === module) {
  const shutdown = (exitCode) => {
    server.close();
    server.closeAllConnections();
    releaseDataLock();
    process.exit(exitCode);
  };
  process.once("SIGINT", () => shutdown(130));
  process.once("SIGTERM", () => shutdown(0));
  startSessionSweeper();
  setInterval(() => pruneRateLimits(), SESSION_SWEEP_INTERVAL_MS).unref();
  writeLedgerReport();
  server.listen(PORT, HOST, () => {
    const address = server.address();
    const port = address && typeof address === "object" ? address.port : PORT;
    console.log(`Kosti-Hudo is running at http://localhost:${port}`);
    logNetworkAccess(port);
    console.log(`Server v${SERVER_VERSION}: brotli/gzip compression, ETag, content-hash asset versions.`);
    console.log("Virtual coin balances are stored in local JSON storage.");
    console.log(`Manual SBP top-ups: ${isSbpQrConfigured() ? "QR payload configured" : "QR payload not configured"}.`);
    console.log("Health check: /api/health (ledger audit snapshot: data/ledger-audit.json).");
    console.log("SEO layer: /robots.txt, /sitemap.xml, /manifest.webmanifest, /games/:slug, /blog/:slug, /api/seo-health.");
  });
}

module.exports = {
  isValidWinChance,
  limboMultiplierForRoll,
  playGame,
  safeErrorMessage,
};
