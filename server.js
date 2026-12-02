const http = require("node:http");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createHash, randomBytes, randomInt, scryptSync, timingSafeEqual } = require("node:crypto");
const QRCode = require("qrcode");
const tronChain = require("./lib/tron-chain");
const nowpayments = require("./lib/nowpayments");
const minesGame = require("./lib/mines");
const towerGame = require("./lib/tower");
const crashGame = require("./lib/crash");
const blackjackGame = require("./lib/blackjack");
const plinkoGame = require("./lib/plinko");
const kenoGame = require("./lib/keno");
const { isValidCoinBalance, roundCoins } = require("./lib/money");
const { HttpError } = require("./lib/http-error");
const { STARTING_COINS, WAGER_ERROR_MESSAGE, isValidWager } = require("./lib/game-rules");

const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, "public");
const DATA_DIR = process.env.LUMI_DATA_DIR || path.join(ROOT, "data");
const ACCOUNTS_FILE = path.join(DATA_DIR, "accounts.json");
const CRYPTO_REVIEW_FILE = path.join(DATA_DIR, "crypto-review.json");
const DATA_LOCK_FILE = path.join(os.tmpdir(), `lumi-${createHash("sha256")
  .update(path.resolve(DATA_DIR).toLowerCase())
  .digest("hex")
  .slice(0, 24)}.lock`);
const DATA_LOCK_TOKEN = randomBytes(16).toString("hex");
const PORT = process.env.PORT ? Number(process.env.PORT) : 3000;
const MAX_API_BODY_BYTES = 10_000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "";
const CRYPTO_MODE = process.env.CRYPTO_MODE || "disabled";
const PAYMENT_MODE = process.env.PAYMENT_MODE || "disabled";
const DEMO_ODDS_ENABLED = CRYPTO_MODE === "disabled" && PAYMENT_MODE === "disabled";
const PAYMENT_PUBLIC_BASE_URL = process.env.PAYMENT_PUBLIC_BASE_URL || "";
const NOWPAYMENTS_API_KEY = process.env.NOWPAYMENTS_API_KEY || "";
const NOWPAYMENTS_IPN_SECRET = process.env.NOWPAYMENTS_IPN_SECRET || "";
const NOWPAYMENTS_API_BASE_URL = process.env.NOWPAYMENTS_API_BASE_URL || "https://api.nowpayments.io";
const NOWPAYMENTS_EMAIL = process.env.NOWPAYMENTS_EMAIL || "";
const NOWPAYMENTS_PASSWORD = process.env.NOWPAYMENTS_PASSWORD || "";
const NOWPAYMENTS_OUTCOME_CURRENCY = (process.env.NOWPAYMENTS_OUTCOME_CURRENCY || "usdttrc20").toLowerCase();
const NOWPAYMENTS_PAYOUT_CURRENCY = (process.env.NOWPAYMENTS_PAYOUT_CURRENCY || "usdttrc20").toLowerCase();
const TRON_RECEIVE_ADDRESS = process.env.TRON_RECEIVE_ADDRESS || "";
const TRON_USDT_CONTRACT = process.env.TRON_USDT_CONTRACT || "TXLAQ63Xg1NAzckPwKHvzw7CSEmLMEqcdj";
const TRONGRID_API_KEY = process.env.TRONGRID_API_KEY || "";
const TRONGRID_API_BASE_URL = process.env.TRONGRID_API_BASE_URL || "https://api.trongrid.io";
const TRON_CONFIRMATIONS = process.env.TRON_CONFIRMATIONS?.trim()
  ? Number(process.env.TRON_CONFIRMATIONS)
  : 20;
const COINS_PER_USDT = process.env.COINS_PER_USDT?.trim()
  ? Number(process.env.COINS_PER_USDT)
  : 100;
const ADMIN_SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const ACCOUNT_SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const adminSessions = new Map();
const accountSessions = new Map();
let tronScanRunning = false;
let tronMonitorState = { lastCheckAt: null, error: null };
let tronScanTimer = null;
const MIME_TYPES = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
};
const ROULETTE_RED_NUMBERS = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
const SLOT_SYMBOLS = Object.freeze(["🍒", "🍋", "🍇", "🔔", "💎", "7️⃣"]);
const SLOT_PAYOUTS = Object.freeze({ regular: 15, "💎": 22, "7️⃣": 37 });
const STANDARD_WIN_MULTIPLIER = 1.9;
const DICE_MULTIPLIERS = Object.freeze({ over: 1.93, under: 2.58 });
const WHEEL_RESULTS = Object.freeze(["low", "low", "low", "low", "high", "high", "high", "mid", "mid"]);
const WHEEL_PAYOUTS = Object.freeze({ low: 2, high: 3, mid: 4 });
const WHEEL_START_DEGREES = Object.freeze({ low: 0, high: 160, mid: 280 });
const WHEEL_WIDTH_DEGREES = Object.freeze({ low: 160, high: 120, mid: 80 });

if (!Number.isFinite(COINS_PER_USDT) || COINS_PER_USDT <= 0) {
  throw new Error("COINS_PER_USDT must be a positive number.");
}
if (!Number.isInteger(TRON_CONFIRMATIONS) || TRON_CONFIRMATIONS < 1 || TRON_CONFIRMATIONS > 10_000) {
  throw new Error("TRON_CONFIRMATIONS must be an integer from 1 through 10000.");
}
if (!["disabled", "tron-mainnet"].includes(CRYPTO_MODE)) {
  throw new Error("CRYPTO_MODE must be disabled or tron-mainnet.");
}
if (!["disabled", "nowpayments"].includes(PAYMENT_MODE)) {
  throw new Error("PAYMENT_MODE must be disabled or nowpayments.");
}
if (!/^[a-z0-9]{2,20}$/.test(NOWPAYMENTS_OUTCOME_CURRENCY)
  || !/^[a-z0-9]{2,20}$/.test(NOWPAYMENTS_PAYOUT_CURRENCY)) {
  throw new Error("NOWPayments outcome and payout currencies must be valid currency codes.");
}
if (PAYMENT_MODE === "nowpayments") {
  if (!NOWPAYMENTS_API_KEY || !NOWPAYMENTS_IPN_SECRET) {
    throw new Error("NOWPAYMENTS_API_KEY and NOWPAYMENTS_IPN_SECRET are required when PAYMENT_MODE=nowpayments.");
  }
  if (!PAYMENT_PUBLIC_BASE_URL) {
    throw new Error("PAYMENT_PUBLIC_BASE_URL is required when PAYMENT_MODE=nowpayments.");
  }
  const callbackBaseUrl = new URL(PAYMENT_PUBLIC_BASE_URL);
  const hostname = callbackBaseUrl.hostname.toLowerCase();
  const isPrivateIpv4 = /^(10|127|169\.254|192\.168)\./.test(hostname)
    || /^172\.(1[6-9]|2\d|3[01])\./.test(hostname);
  if (callbackBaseUrl.protocol !== "https:"
    || !hostname.includes(".")
    || hostname === "localhost"
    || hostname.endsWith(".localhost")
    || hostname.endsWith(".local")
    || isPrivateIpv4
    || hostname === "[::1]"
    || callbackBaseUrl.username
    || callbackBaseUrl.password
    || callbackBaseUrl.search
    || callbackBaseUrl.hash) {
    throw new Error("PAYMENT_PUBLIC_BASE_URL must be a public HTTPS URL reachable by NOWPayments.");
  }
  nowpayments.createNowPaymentsClient({ apiKey: NOWPAYMENTS_API_KEY, baseUrl: NOWPAYMENTS_API_BASE_URL });
}
if (CRYPTO_MODE === "tron-mainnet") {
  if (!tronChain.isValidTronAddress(TRON_RECEIVE_ADDRESS)) {
    throw new Error("TRON_RECEIVE_ADDRESS is not a valid mainnet TRON Base58Check address.");
  }
  if (!tronChain.isValidTronAddress(TRON_USDT_CONTRACT)) {
    throw new Error("TRON_USDT_CONTRACT is not a valid TRON Base58Check address.");
  }
  const apiUrl = new URL(TRONGRID_API_BASE_URL);
  if (apiUrl.protocol !== "https:"
    || (apiUrl.hostname !== "trongrid.io" && !apiUrl.hostname.endsWith(".trongrid.io"))) {
    throw new Error("TRONGRID_API_BASE_URL must use HTTPS and a trongrid.io host.");
  }
}

fs.mkdirSync(DATA_DIR, { recursive: true });
let ownsDataLock = false;
if (require.main === module) {
  try {
    const lockFd = fs.openSync(DATA_LOCK_FILE, "wx", 0o600);
    try {
      fs.writeFileSync(lockFd, JSON.stringify({ pid: process.pid, token: DATA_LOCK_TOKEN }));
      ownsDataLock = true;
    } finally {
      fs.closeSync(lockFd);
    }
  } catch (error) {
    if (error?.code === "EEXIST") {
      throw new Error("Another Lumi server is already using this data directory.");
    }
    throw error;
  }
}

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
if (!fs.existsSync(CRYPTO_REVIEW_FILE)) {
  fs.writeFileSync(CRYPTO_REVIEW_FILE, "[]\n", "utf8");
}
const ACCOUNT_ARRAY_FIELDS = ["gameHistory", "cryptoDeposits", "cryptoWithdrawals", "nowPaymentsDeposits", "nowPaymentsWithdrawals"];
const ACTIVE_ROUND_FIELDS = ["activeMinesRound", "activeTowerRound", "activeCrashRound", "activeBlackjackRound"];

function isStoredRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function readAccounts() {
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
      || !isValidCoinBalance(account.coins)
      || !isValidWinChance(account.winChancePercent ?? null)
      || (account.passwordHash !== undefined && !/^[a-fA-F0-9]{128}$/.test(account.passwordHash))
      || (account.passwordSalt !== undefined && !/^[a-fA-F0-9]{32}$/.test(account.passwordSalt))
      || ((account.passwordHash === undefined) !== (account.passwordSalt === undefined))
      || (account.gameHistorySequence !== undefined
        && (!Number.isSafeInteger(account.gameHistorySequence) || account.gameHistorySequence < 0))
      || ACCOUNT_ARRAY_FIELDS.some((field) => account[field] !== undefined
        && (!Array.isArray(account[field]) || account[field].some((entry) => !isStoredRecord(entry))))
      || ACTIVE_ROUND_FIELDS.some((field) => account[field] !== undefined && !isStoredRecord(account[field]))) {
      throw new Error("data/accounts.json contains an invalid account record.");
    }
    phones.add(account.phone);

    const operationIds = new Set();
    for (const field of ["cryptoDeposits", "cryptoWithdrawals", "nowPaymentsDeposits", "nowPaymentsWithdrawals"]) {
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
  return parsed;
}

function saveAccounts(accounts) {
  const temporaryFile = `${ACCOUNTS_FILE}.tmp`;
  fs.writeFileSync(temporaryFile, `${JSON.stringify(accounts, null, 2)}\n`, "utf8");
  fs.renameSync(temporaryFile, ACCOUNTS_FILE);
}

function readCryptoReviews() {
  const parsed = JSON.parse(fs.readFileSync(CRYPTO_REVIEW_FILE, "utf8"));
  if (!Array.isArray(parsed)
    || parsed.some((review) => !isStoredRecord(review)
      || !/^[a-fA-F0-9]{64}$/.test(review.transactionId || "")
      || !Array.isArray(review.candidateDepositIds)
      || review.candidateDepositIds.some((id) => typeof id !== "string")
      || !["needs_review", "assigned"].includes(review.status))) {
    throw new Error("data/crypto-review.json contains an invalid review record.");
  }
  return parsed;
}

function saveCryptoReviews(reviews) {
  const temporaryFile = `${CRYPTO_REVIEW_FILE}.tmp`;
  fs.writeFileSync(temporaryFile, `${JSON.stringify(reviews, null, 2)}\n`, "utf8");
  fs.renameSync(temporaryFile, CRYPTO_REVIEW_FILE);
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

function hashPassword(password, salt = randomBytes(16).toString("hex")) {
  const passwordHash = scryptSync(password, salt, 64).toString("hex");
  return { passwordSalt: salt, passwordHash };
}

function verifyPassword(password, account) {
  if (typeof password !== "string" || !account.passwordSalt || !account.passwordHash) return false;
  const actual = Buffer.from(hashPassword(password, account.passwordSalt).passwordHash, "hex");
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
  const transaction = [
    ...depositsFor(account),
    ...nowPaymentsDepositsFor(account),
    ...withdrawalsFor(account),
    ...nowPaymentsWithdrawalsFor(account),
  ].find((entry) => entry.clientRequestId === requestId);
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
  account.coins = nextBalance;
  return true;
}

function coinsForUsdtMicro(amountMicro) {
  const coins = roundCoins(Number(amountMicro) / 1_000_000 * COINS_PER_USDT);
  if (!Number.isFinite(coins) || coins <= 0) {
    throw new Error("Сумма после конвертации должна быть не меньше 0,01 монеты.");
  }
  return coins;
}

function publicTransaction(transaction) {
  const { callbackEventId, passwordHash, passwordSalt, clientRequestId, requestFingerprint, ...safeTransaction } = transaction;
  return safeTransaction;
}

function depositsFor(account) {
  return Array.isArray(account.cryptoDeposits) ? account.cryptoDeposits : [];
}

function withdrawalsFor(account) {
  return Array.isArray(account.cryptoWithdrawals) ? account.cryptoWithdrawals : [];
}

function nowPaymentsDepositsFor(account) {
  return Array.isArray(account.nowPaymentsDeposits) ? account.nowPaymentsDeposits : [];
}

function nowPaymentsWithdrawalsFor(account) {
  return Array.isArray(account.nowPaymentsWithdrawals) ? account.nowPaymentsWithdrawals : [];
}

function allDepositsFor(account) {
  return [...depositsFor(account), ...nowPaymentsDepositsFor(account)];
}

function allWithdrawalsFor(account) {
  return [...withdrawalsFor(account), ...nowPaymentsWithdrawalsFor(account)];
}

function nowPaymentsClient() {
  return nowpayments.createNowPaymentsClient({
    apiKey: NOWPAYMENTS_API_KEY,
    baseUrl: NOWPAYMENTS_API_BASE_URL,
    email: NOWPAYMENTS_EMAIL,
    password: NOWPAYMENTS_PASSWORD,
  });
}

function nowPaymentsCallbackUrl() {
  return new URL("/api/payments/nowpayments/ipn", PAYMENT_PUBLIC_BASE_URL).toString();
}

function applyNowPaymentsPayoutStatus(account, withdrawal, status, transactionHash = "", providerError = "") {
  if (["sent", "rejected"].includes(withdrawal.status)) return;
  const normalizedStatus = String(status).toLowerCase();
  withdrawal.providerStatus = normalizedStatus;
  withdrawal.providerError = providerError ? safeErrorMessage(providerError) : null;
  if (normalizedStatus === "finished") {
    withdrawal.status = "sent";
    if (transactionHash) withdrawal.transactionId = transactionHash;
    withdrawal.resolvedAt = new Date().toISOString();
    return;
  }
  if (["failed", "rejected"].includes(normalizedStatus)) {
    withdrawal.status = "rejected";
    withdrawal.resolvedAt = new Date().toISOString();
    if (!withdrawal.coinsRefunded) {
      if (!applyCoinDelta(account, withdrawal.coins)) {
        throw new Error("Refunding the failed NOWPayments payout produced an invalid balance.");
      }
      withdrawal.coinsRefunded = true;
    }
    return;
  }
  withdrawal.status = normalizedStatus === "waiting" ? "awaiting_verification" : "processing";
}

function adminOverview() {
  const accounts = readAccounts();
  return {
    crypto: {
      mode: CRYPTO_MODE,
      receiveAddressConfigured: tronChain.isValidTronAddress(TRON_RECEIVE_ADDRESS),
      usdtContract: TRON_USDT_CONTRACT,
      coinsPerUsdt: COINS_PER_USDT,
      requiredConfirmations: TRON_CONFIRMATIONS,
      monitor: tronMonitorState,
    },
    payments: {
      mode: PAYMENT_MODE,
      enabled: PAYMENT_MODE === "nowpayments",
      callbackConfigured: Boolean(PAYMENT_PUBLIC_BASE_URL),
      outcomeCurrency: NOWPAYMENTS_OUTCOME_CURRENCY,
      payoutCurrency: NOWPAYMENTS_PAYOUT_CURRENCY,
      payoutCredentialsConfigured: Boolean(NOWPAYMENTS_EMAIL && NOWPAYMENTS_PASSWORD),
    },
    accounts: accounts.map((account) => ({
      phone: account.phone,
      nickname: account.nickname,
      coins: account.coins,
      passwordConfigured: Boolean(account.passwordHash),
    })),
    deposits: accounts.flatMap((account) => allDepositsFor(account).map((deposit) => ({
      ...publicTransaction(deposit),
      nickname: account.nickname,
      phone: account.phone,
    }))).reverse(),
    withdrawals: accounts.flatMap((account) => allWithdrawalsFor(account).map((withdrawal) => ({
      ...publicTransaction(withdrawal),
      nickname: account.nickname,
      phone: account.phone,
    }))).reverse(),
    chainReviews: readCryptoReviews(),
  };
}

async function scanTronDeposits() {
  if (CRYPTO_MODE !== "tron-mainnet" || tronScanRunning) return;
  tronScanRunning = true;
  try {
    const accounts = readAccounts();
    const pending = accounts.flatMap((account) => depositsFor(account)
      .filter((deposit) => ["pending", "confirming"].includes(deposit.status))
      .map((deposit) => deposit.createdAt));
    if (!pending.length) {
      tronMonitorState = { lastCheckAt: new Date().toISOString(), error: null };
      return;
    }

    const client = tronChain.createTronGridClient({
      baseUrl: TRONGRID_API_BASE_URL,
      apiKey: TRONGRID_API_KEY,
    });
    const minTimestamp = Math.max(0, Math.min(...pending.map((value) => Date.parse(value) || Date.now())) - 60_000);
    const records = await client.listIncomingTransfers({
      address: TRON_RECEIVE_ADDRESS,
      contractAddress: TRON_USDT_CONTRACT,
      minTimestamp,
    });
    const transfers = records
      .map((record) => tronChain.normalizeTransfer(record, TRON_RECEIVE_ADDRESS, TRON_USDT_CONTRACT))
      .filter(Boolean);
    const latestBlock = await client.getLatestBlockNumber();

    for (const transfer of transfers) {
      const currentAccounts = readAccounts();
      const existingReview = readCryptoReviews().find((review) => review.transactionId === transfer.transactionId);
      if (existingReview?.status === "needs_review") continue;

      let linked = currentAccounts.find((account) => depositsFor(account)
        .some((deposit) => deposit.transactionId === transfer.transactionId));
      let deposit = linked && depositsFor(linked).find((entry) => entry.transactionId === transfer.transactionId);
      if (deposit?.status === "credited") continue;
      if (!deposit && existingReview?.status === "assigned") {
        linked = currentAccounts.find((account) => depositsFor(account)
          .some((entry) => entry.id === existingReview.assignedDepositId && entry.status === "pending"));
        deposit = linked && depositsFor(linked).find((entry) => entry.id === existingReview.assignedDepositId);
      }
      if (!deposit) {
        const candidates = currentAccounts.flatMap((account) => depositsFor(account)
          .filter((entry) => entry.status === "pending"
            && BigInt(entry.requestedMicro) <= transfer.amountMicro
            && Date.parse(entry.createdAt) <= transfer.timestamp + 60_000)
          .map((entry) => ({ account, deposit: entry })));
        if (candidates.length > 1) {
          const reviews = readCryptoReviews();
          reviews.push({
            transactionId: transfer.transactionId,
            from: transfer.from,
            amountMicro: String(transfer.amountMicro),
            timestamp: transfer.timestamp,
            candidateDepositIds: candidates.map(({ deposit: entry }) => entry.id),
            status: "needs_review",
            createdAt: new Date().toISOString(),
          });
          saveCryptoReviews(reviews);
          continue;
        }
        if (candidates.length !== 1) continue;
        ({ account: linked, deposit } = candidates[0]);
        deposit.transactionId = transfer.transactionId;
        deposit.from = transfer.from;
        deposit.amountReceivedMicro = String(transfer.amountMicro);
        deposit.confirmations = 0;
        deposit.status = "confirming";
      }

      const transactionInfo = await client.getConfirmedTransactionInfo(transfer.transactionId);
      if (!transactionInfo) continue;
      const confirmations = Math.max(0, latestBlock - transactionInfo.blockNumber + 1);
      const freshAccounts = readAccounts();
      const freshAccount = freshAccounts.find((entry) => entry.phone === linked.phone);
      const freshDeposit = freshAccount && depositsFor(freshAccount)
        .find((entry) => entry.id === deposit.id);
      if (!freshAccount || !freshDeposit || freshDeposit.transactionId !== transfer.transactionId) continue;
      freshDeposit.confirmations = confirmations;
      if (confirmations >= TRON_CONFIRMATIONS && freshDeposit.status !== "credited") {
        const coins = coinsForUsdtMicro(transfer.amountMicro);
        if (!applyCoinDelta(freshAccount, coins)) {
          throw new Error("Crediting the confirmed TRON transfer produced an invalid balance.");
        }
        freshDeposit.coins = coins;
        freshDeposit.coinsCredited = coins;
        freshDeposit.receivedUsdt = tronChain.formatUsdtMicro(transfer.amountMicro);
        freshDeposit.creditedAt = new Date().toISOString();
        freshDeposit.status = "credited";
      } else {
        freshDeposit.status = "confirming";
      }
      saveAccounts(freshAccounts);
    }
    tronMonitorState = { lastCheckAt: new Date().toISOString(), error: null };
  } catch (error) {
    tronMonitorState = { lastCheckAt: new Date().toISOString(), error: safeErrorMessage(error) };
    console.error("TRON deposit scan failed.", {
      error: error instanceof Error ? error.name : "UnknownError",
      message: safeErrorMessage(error),
    });
  } finally {
    tronScanRunning = false;
  }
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
  const secrets = [
    ADMIN_PASSWORD,
    NOWPAYMENTS_API_KEY,
    NOWPAYMENTS_IPN_SECRET,
    NOWPAYMENTS_EMAIL,
    NOWPAYMENTS_PASSWORD,
    TRONGRID_API_KEY,
    TRON_RECEIVE_ADDRESS,
  ].filter((value) => typeof value === "string" && value.length >= 4);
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

function normalizePhone(value) {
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

function publicAccount(account) {
  return {
    phone: account.phone,
    nickname: account.nickname,
    coins: account.coins,
    winChancePercent: DEMO_ODDS_ENABLED ? account.winChancePercent ?? null : null,
  };
}

function addGameHistory(account, { id, game, wager, payout, result, outcome, message, startedAt, requestFingerprint }) {
  const history = Array.isArray(account.gameHistory) ? account.gameHistory : [];
  const existing = history.find((entry) => entry.id === id);
  if (existing) return existing;

  const maxSequence = history.reduce(
    (maximum, entry) => Number.isSafeInteger(entry.sequence) ? Math.max(maximum, entry.sequence) : maximum,
    0,
  );
  const sequence = Math.max(maxSequence, Number.isSafeInteger(account.gameHistorySequence)
    ? account.gameHistorySequence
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
  history.push(record);
  account.gameHistory = history;
  account.gameHistorySequence = sequence;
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
  const history = Array.isArray(account.gameHistory) ? account.gameHistory : [];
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

function crashMessage(round, resolution) {
  return resolution.result === "crashed"
    ? `Самолёт разбился на ${round.resultMultiplier.toFixed(2)}x — кэшаут не успел.`
    : `${resolution.result === "auto_cashed_out" ? "Авто-кэшаут" : "Ты забрал"} на ${round.resultMultiplier.toFixed(2)}x · выплата ${resolution.payout.toFixed(2)} монет.`;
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

function playGame(game, wager, option, winChancePercent) {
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

  if (game === "roulette") {
    if (!["red", "black", "even", "odd", ...Array.from({ length: 37 }, (_, i) => String(i))].includes(option)) {
      throw new ApiError(400, "Выбери вариант ставки для рулетки.");
    }
    const winsBet = (number) => option === String(number)
      || (option === "red" && redNumber(number))
      || (option === "black" && number !== 0 && !redNumber(number))
      || (option === "even" && number !== 0 && number % 2 === 0)
      || (option === "odd" && number % 2 === 1);
    const number = forcedWin === null
      ? randomInt(0, 37)
      : choose(Array.from({ length: 37 }, (_, index) => index).filter((value) => winsBet(value) === forcedWin));
    const color = number === 0 ? "green" : redNumber(number) ? "red" : "black";
    const won = winsBet(number);
    const payout = won ? wager * (option === String(number) ? 36 : 2) : 0;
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
    const roll = dice.reduce((sum, value) => sum + value, 0);
    const won = option === "over" ? roll > 10 : roll < 10;
    const payoutMultiplier = DICE_MULTIPLIERS[option];
    return {
      payout: won ? roundCoins(wager * payoutMultiplier) : 0,
      outcome: { roll, dice, won, payoutMultiplier },
      message: `Выпало ${roll} (${dice.join(" · ")}). ${won ? `Выплата ×${payoutMultiplier.toFixed(2)}!` : "В этот раз не повезло."}`,
    };
  }

  if (game === "coinflip") {
    if (!["heads", "tails"].includes(option)) throw new ApiError(400, "Выбери орла или решку.");
    const result = forcedWin === null
      ? randomInt(0, 2) === 0 ? "heads" : "tails"
      : forcedWin ? option : option === "heads" ? "tails" : "heads";
    const won = result === option;
    return {
      payout: won ? wager * STANDARD_WIN_MULTIPLIER : 0,
      outcome: { result, won },
      message: `Выпал ${result === "heads" ? "орёл" : "решка"}! ${won ? "Ты выиграл!" : "В этот раз не повезло."}`,
    };
  }

  if (game === "slots") {
    let reels;
    if (forcedWin === null) {
      reels = Array.from({ length: 3 }, () => choose(SLOT_SYMBOLS));
    } else if (forcedWin) {
      reels = Array(3).fill(choose(SLOT_SYMBOLS));
    } else {
      const shuffledSymbols = [...SLOT_SYMBOLS];
      for (let index = shuffledSymbols.length - 1; index > 0; index -= 1) {
        const swapIndex = randomInt(0, index + 1);
        [shuffledSymbols[index], shuffledSymbols[swapIndex]] = [shuffledSymbols[swapIndex], shuffledSymbols[index]];
      }
      reels = shuffledSymbols.slice(0, 3);
    }
    const matching = reels[0] === reels[1] && reels[1] === reels[2];
    const pair = new Set(reels).size === 2;
    const payout = matching ? wager * (SLOT_PAYOUTS[reels[0]] || SLOT_PAYOUTS.regular) : pair ? wager : 0;
    return {
      payout,
      outcome: { reels, won: payout > wager },
      message: `${reels.join("  ")} — ${matching ? "Джекпот!" : pair ? "Пара — ставка возвращена." : "Попробуй ещё раз!"}`,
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
    let path = Array.from({ length: rows }, () => randomInt(0, 2));
    if (forcedWin !== null) {
      const buckets = multipliers
        .map((multiplier, bucket) => ({ multiplier, bucket }))
        .filter(({ multiplier }) => (multiplier > 1) === forcedWin)
        .map(({ bucket }) => bucket);
      const winningBucket = choose(buckets);
      path = Array(rows).fill(0);
      for (const index of sample(Array.from({ length: rows }, (_, value) => value), winningBucket)) path[index] = 1;
    }
    const bucket = path.reduce((total, direction) => total + direction, 0);
    const multiplier = multipliers[bucket];
    const payout = roundCoins(wager * multiplier);
    const won = payout > wager;
    return {
      payout,
      outcome: { path, bucket, multiplier, multipliers, rows, won },
      message: `Шарик попал в ${multiplier.toFixed(2)}x. ${won ? "Отличный улов!" : "Попробуй ещё раз."}`,
    };
  }

  if (game === "limbo") {
    const target = Number(option);
    if (!Number.isFinite(target) || target < 1.1 || target > 50) {
      throw new ApiError(400, "Выбери коэффициент от 1,1x до 50x.");
    }
    const naturalMultiplier = limboMultiplierForRoll(randomInt(1, 10_001));
    const maximumLosingPoint = Math.floor((target - 0.01) * 100);
    const resultMultiplier = forcedWin === null
      ? naturalMultiplier
      : forcedWin
        ? roundCoins(target + randomInt(10, 301) / 100)
        : randomInt(100, maximumLosingPoint + 1) / 100;
    const won = resultMultiplier >= target;
    const payout = won ? roundCoins(wager * target) : 0;
    return {
      payout,
      outcome: { targetMultiplier: target, resultMultiplier, won },
      message: won
        ? `Лимбо ${resultMultiplier.toFixed(2)}x — цель пройдена!`
        : `Выпало ${resultMultiplier.toFixed(2)}x — цель была ${target.toFixed(2)}x.`,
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
    const tied = current === next;
    const won = option === "higher" ? next > current : next < current;
    const payout = won ? wager * STANDARD_WIN_MULTIPLIER : tied ? wager : 0;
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
      message: tied ? `Выпало одинаковое значение ${current}. Ставка возвращена.` : `Карта ${next}: ${won ? "угадал!" : "не угадал."}`,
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
    const hits = selected.filter((number) => drawn.includes(number)).length;
    const multipliers = kenoGame.multipliersFor(boardSize, pickCount);
    const multiplier = multipliers[hits];
    const payout = roundCoins(wager * multiplier);
    const won = payout > wager;
    return {
      payout,
      outcome: { selected, drawn, hits, pickCount, boardSize, multiplier, multipliers, won },
      message: `Совпадений: ${hits} из ${pickCount}. Выплата ${multiplier.toFixed(2)}x.`,
    };
  }

  if (game === "wheel") {
    if (!["low", "mid", "high"].includes(option)) throw new ApiError(400, "Выбери сектор колеса.");
    const availableSectors = forcedWin === false ? WHEEL_RESULTS.filter((value) => value !== option) : WHEEL_RESULTS;
    const sector = forcedWin === true ? option : choose(availableSectors);
    const isMatch = sector === option;
    const payout = isMatch ? roundCoins(wager * WHEEL_PAYOUTS[sector]) : 0;
    const angle = WHEEL_START_DEGREES[sector] + randomInt(5, WHEEL_WIDTH_DEGREES[sector] - 4);
    return {
      payout,
      outcome: { sector, isMatch, won: isMatch, angle },
      message: isMatch ? "Колесо остановилось на твоём секторе!" : "Колесо остановилось на другом секторе.",
    };
  }

  throw new ApiError(400, "Unknown game.");
}

async function handleApi(request, response, pathname) {
  try {
    const body = await readBody(request);

    if (pathname === "/api/payments/nowpayments/ipn" && request.method === "POST") {
      if (PAYMENT_MODE !== "nowpayments") {
        return sendJson(response, 503, { error: "NOWPayments IPN is disabled." });
      }
      if (!nowpayments.verifyIpnSignature(body, request.headers["x-nowpayments-sig"], NOWPAYMENTS_IPN_SECRET)) {
        return sendJson(response, 401, { error: "Invalid NOWPayments IPN signature." });
      }
      const orderId = String(body.order_id || "");
      const accounts = readAccounts();
      const account = accounts.find((entry) => nowPaymentsDepositsFor(entry)
        .some((deposit) => deposit.id === orderId));
      const deposit = account && nowPaymentsDepositsFor(account).find((entry) => entry.id === orderId);
      if (!account || !deposit) {
        const externalId = String(body.unique_external_id || body.order_id || "");
        const payoutAccount = accounts.find((entry) => nowPaymentsWithdrawalsFor(entry)
          .some((withdrawal) => withdrawal.id === externalId));
        const withdrawal = payoutAccount && nowPaymentsWithdrawalsFor(payoutAccount)
          .find((entry) => entry.id === externalId);
        const payoutId = String(body.payout_id || body.withdrawal_id || "");
        if (!payoutAccount || !withdrawal || !withdrawal.providerPayoutId
          || (payoutId && payoutId !== withdrawal.providerPayoutId)) {
          return sendJson(response, 404, { error: "NOWPayments order or payout was not found." });
        }
        applyNowPaymentsPayoutStatus(
          payoutAccount,
          withdrawal,
          body.status || body.payout_status || "",
          body.hash || body.transaction_hash || "",
          body.error || "",
        );
        saveAccounts(accounts);
        return sendJson(response, 200, { received: true });
      }
      if (String(body.payment_id || "") !== deposit.providerPaymentId) {
        if (!deposit.providerPaymentId) {
          deposit.providerPaymentId = String(body.payment_id || "");
        }
        if (!deposit.providerPaymentId || String(body.payment_id || "") !== deposit.providerPaymentId) {
          return sendJson(response, 409, { error: "NOWPayments payment ID does not match the invoice." });
        }
      }
      if (body.invoice_id !== undefined && String(body.invoice_id) !== deposit.providerInvoiceId) {
        return sendJson(response, 409, { error: "NOWPayments invoice ID does not match the saved order." });
      }

      const providerStatus = String(body.payment_status || "").toLowerCase();
      if (deposit.status !== "credited") {
        deposit.providerStatus = providerStatus;
        if (providerStatus === "finished") {
          if (String(body.price_currency || "").toLowerCase() !== "usd") {
            return sendJson(response, 409, { error: "The invoice price currency does not match the saved USD quote." });
          }
          if (String(body.outcome_currency || "").toLowerCase() !== NOWPAYMENTS_OUTCOME_CURRENCY) {
            return sendJson(response, 409, { error: "The settled currency does not match the configured USDT outcome currency." });
          }
          if (Number(body.price_amount) !== Number(deposit.priceAmount)) {
            return sendJson(response, 409, { error: "NOWPayments invoice amount does not match the saved order." });
          }
          const settledMicro = tronChain.parseUsdtMicro(String(body.outcome_amount));
          const creditedCoins = coinsForUsdtMicro(settledMicro);
          if (!applyCoinDelta(account, creditedCoins)) {
            throw new Error("Crediting the NOWPayments invoice produced an invalid balance.");
          }
          deposit.status = "credited";
          deposit.receivedUsdt = tronChain.formatUsdtMicro(settledMicro);
          deposit.coins = creditedCoins;
          deposit.creditedAt = new Date().toISOString();
        } else if (["failed", "expired", "refunded"].includes(providerStatus)) {
          deposit.status = providerStatus;
        } else {
          deposit.status = providerStatus || "waiting";
        }
        saveAccounts(accounts);
      }
      return sendJson(response, 200, { received: true });
    }

    if (pathname === "/api/admin/login" && request.method === "POST") {
      if (!ADMIN_PASSWORD) {
        return sendJson(response, 503, { error: "Задай ADMIN_PASSWORD в переменных окружения." });
      }
      if (!matchesAdminPassword(body.password)) {
        return sendJson(response, 401, { error: "Неверный пароль администратора." });
      }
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

    const adminPasswordMatch = pathname.match(/^\/api\/admin\/accounts\/([^/]+)\/password$/);
    if (adminPasswordMatch && request.method === "POST") {
      if (!adminSession(request)) return sendJson(response, 401, { error: "Требуется вход администратора." });
      const phone = normalizePhone(decodePathSegment(adminPasswordMatch[1]));
      const accounts = readAccounts();
      const account = accounts.find((entry) => entry.phone === phone);
      if (!account) return sendJson(response, 404, { error: "Аккаунт не найден." });
      const password = validatePassword(body.password);
      Object.assign(account, hashPassword(password));
      for (const [sessionId, session] of accountSessions) {
        if (session.phone === account.phone) accountSessions.delete(sessionId);
      }
      saveAccounts(accounts);
      return sendJson(response, 200, { passwordConfigured: true });
    }

    if (pathname === "/api/admin/crypto/scan" && request.method === "POST") {
      if (!adminSession(request)) return sendJson(response, 401, { error: "Требуется вход администратора." });
      await scanTronDeposits();
      return sendJson(response, 200, { monitor: tronMonitorState });
    }

    const nowPaymentsPayoutMatch = pathname.match(/^\/api\/admin\/nowpayments\/withdrawals\/([^/]+)\/(submit|verify|refresh|reject|resolve)$/);
    if (nowPaymentsPayoutMatch && request.method === "POST") {
      if (!adminSession(request)) return sendJson(response, 401, { error: "Требуется вход администратора." });
      const [, withdrawalId, action] = nowPaymentsPayoutMatch;
      const accounts = readAccounts();
      const account = accounts.find((entry) => nowPaymentsWithdrawalsFor(entry)
        .some((withdrawal) => withdrawal.id === withdrawalId));
      const withdrawal = account && nowPaymentsWithdrawalsFor(account)
        .find((entry) => entry.id === withdrawalId);
      if (!account || !withdrawal) return sendJson(response, 404, { error: "Заявка на вывод не найдена." });

      if (action === "reject") {
        if (withdrawal.status !== "pending") {
          return sendJson(response, 409, { error: "Можно отклонить только ещё не отправленную заявку." });
        }
        if (!applyCoinDelta(account, withdrawal.coins)) {
          return sendJson(response, 500, { error: "Не удалось безопасно вернуть зарезервированные монеты." });
        }
        withdrawal.status = "rejected";
        withdrawal.coinsRefunded = true;
        withdrawal.resolvedAt = new Date().toISOString();
        saveAccounts(accounts);
        return sendJson(response, 200, { withdrawal: publicTransaction(withdrawal) });
      }
      if (action === "resolve") {
        if (withdrawal.status !== "submission_unknown") {
          return sendJson(response, 409, { error: "Вручную разрешить можно только выплату с неопределённым результатом." });
        }
        if (body.resolution === "attach") {
          const providerPayoutId = String(body.providerPayoutId || "").trim();
          const providerBatchId = String(body.providerBatchId || "").trim();
          if ([providerPayoutId, providerBatchId].some((value) =>
            value.length < 1 || value.length > 128 || /[\u0000-\u001f\u007f]/.test(value))) {
            return sendJson(response, 400, { error: "Укажи идентификаторы существующей выплаты из кабинета NOWPayments." });
          }
          withdrawal.providerPayoutId = providerPayoutId;
          withdrawal.providerBatchId = providerBatchId;
          withdrawal.status = "processing";
          withdrawal.providerStatus = "processing";
          withdrawal.providerError = null;
          saveAccounts(accounts);
          return sendJson(response, 200, { withdrawal: publicTransaction(withdrawal) });
        }
        if (body.resolution === "refund") {
          if (body.confirmNoPayout !== true) {
            return sendJson(response, 400, { error: "Подтверди, что в кабинете NOWPayments этой выплаты нет." });
          }
          if (withdrawal.coinsRefunded) {
            return sendJson(response, 409, { error: "Монеты по этой заявке уже возвращены." });
          }
          if (!applyCoinDelta(account, withdrawal.coins)) {
            return sendJson(response, 500, { error: "Не удалось безопасно вернуть зарезервированные монеты." });
          }
          withdrawal.status = "rejected";
          withdrawal.providerStatus = "not_created_confirmed_by_admin";
          withdrawal.coinsRefunded = true;
          withdrawal.resolvedAt = new Date().toISOString();
          saveAccounts(accounts);
          return sendJson(response, 200, { withdrawal: publicTransaction(withdrawal) });
        }
        return sendJson(response, 400, { error: "Выбери привязку существующей выплаты или возврат после проверки." });
      }
      if (PAYMENT_MODE !== "nowpayments") {
        return sendJson(response, 503, { error: "NOWPayments payout API is disabled." });
      }
      if (!NOWPAYMENTS_EMAIL || !NOWPAYMENTS_PASSWORD) {
        return sendJson(response, 503, { error: "Задай NOWPAYMENTS_EMAIL и NOWPAYMENTS_PASSWORD в локальном .env." });
      }
      const client = nowPaymentsClient();
      let payoutRequestStarted = false;
      try {
        if (action === "submit") {
          if (withdrawal.status !== "pending") {
            return sendJson(response, 409, { error: "Заявка уже передана в NOWPayments или обработана." });
          }
          withdrawal.status = "submitting";
          withdrawal.uniqueExternalId = withdrawal.id;
          saveAccounts(accounts);
          const token = await client.authenticate();
          payoutRequestStarted = true;
          const payout = await client.createPayout({
            token,
            address: withdrawal.destination,
            amount: Number(withdrawal.amountUsdt),
            currency: NOWPAYMENTS_PAYOUT_CURRENCY,
            callbackUrl: nowPaymentsCallbackUrl(),
            externalId: withdrawal.uniqueExternalId,
          });
          const latestAccounts = readAccounts();
          const latestAccount = latestAccounts.find((entry) => nowPaymentsWithdrawalsFor(entry)
            .some((entryWithdrawal) => entryWithdrawal.id === withdrawalId));
          const latestWithdrawal = latestAccount && nowPaymentsWithdrawalsFor(latestAccount)
            .find((entryWithdrawal) => entryWithdrawal.id === withdrawalId);
          if (!latestAccount || !latestWithdrawal) throw new Error("The payout response has no matching local withdrawal.");
          latestWithdrawal.providerBatchId = payout.batchId;
          latestWithdrawal.providerPayoutId = payout.id;
          applyNowPaymentsPayoutStatus(latestAccount, latestWithdrawal, payout.status);
          saveAccounts(latestAccounts);
          return sendJson(response, 200, { withdrawal: publicTransaction(latestWithdrawal) });
        }

        if (!withdrawal.providerPayoutId || !withdrawal.providerBatchId) {
          return sendJson(response, 409, { error: "У заявки пока нет идентификатора NOWPayments." });
        }
        if (action === "verify") {
          if (withdrawal.status !== "awaiting_verification") {
            return sendJson(response, 409, { error: "NOWPayments не ожидает кода подтверждения для этой выплаты." });
          }
          const verificationCode = String(body.verificationCode || "").trim();
          if (!/^\d{6,8}$/.test(verificationCode)) {
            return sendJson(response, 400, { error: "Введи актуальный код подтверждения NOWPayments." });
          }
          const token = await client.authenticate();
          await client.verifyPayout({
            token,
            batchId: withdrawal.providerBatchId,
            verificationCode,
          });
          const latestAccounts = readAccounts();
          const latestAccount = latestAccounts.find((entry) => nowPaymentsWithdrawalsFor(entry)
            .some((entryWithdrawal) => entryWithdrawal.id === withdrawalId));
          const latestWithdrawal = latestAccount && nowPaymentsWithdrawalsFor(latestAccount)
            .find((entryWithdrawal) => entryWithdrawal.id === withdrawalId);
          if (!latestAccount || !latestWithdrawal) throw new Error("The verified payout has no matching local withdrawal.");
          if (!["sent", "rejected"].includes(latestWithdrawal.status)) {
            latestWithdrawal.status = "processing";
            latestWithdrawal.providerStatus = "processing";
          }
          saveAccounts(latestAccounts);
          return sendJson(response, 200, { withdrawal: publicTransaction(latestWithdrawal) });
        }

        const token = await client.authenticate();
        const payoutStatus = await client.getPayout({ token, payoutId: withdrawal.providerPayoutId });
        const latestAccounts = readAccounts();
        const latestAccount = latestAccounts.find((entry) => nowPaymentsWithdrawalsFor(entry)
          .some((entryWithdrawal) => entryWithdrawal.id === withdrawalId));
        const latestWithdrawal = latestAccount && nowPaymentsWithdrawalsFor(latestAccount)
          .find((entryWithdrawal) => entryWithdrawal.id === withdrawalId);
        if (!latestAccount || !latestWithdrawal) throw new Error("The payout status has no matching local withdrawal.");
        applyNowPaymentsPayoutStatus(
          latestAccount,
          latestWithdrawal,
          payoutStatus.status,
          payoutStatus.transactionHash,
          payoutStatus.error,
        );
        saveAccounts(latestAccounts);
        return sendJson(response, 200, { withdrawal: publicTransaction(latestWithdrawal) });
      } catch (error) {
        const safeMessage = safeErrorMessage(error);
        if (action === "submit") {
          const latestAccounts = readAccounts();
          const latestAccount = latestAccounts.find((entry) => nowPaymentsWithdrawalsFor(entry)
            .some((entryWithdrawal) => entryWithdrawal.id === withdrawalId));
          const latestWithdrawal = latestAccount && nowPaymentsWithdrawalsFor(latestAccount)
            .find((entryWithdrawal) => entryWithdrawal.id === withdrawalId);
          if (latestAccount && latestWithdrawal && latestWithdrawal.status === "submitting") {
            latestWithdrawal.status = payoutRequestStarted ? "submission_unknown" : "pending";
            latestWithdrawal.providerError = safeMessage;
            saveAccounts(latestAccounts);
          }
        }
        console.error("NOWPayments payout operation failed.", {
          action,
          error: error instanceof Error ? error.name : "UnknownError",
          message: safeMessage,
        });
        return sendJson(response, 502, { error: safeMessage || "NOWPayments payout request failed." });
      }
    }

    const reviewMatch = pathname.match(/^\/api\/admin\/crypto\/reviews\/([a-fA-F0-9]{64})\/assign\/([a-fA-F0-9]+)$/);
    if (reviewMatch && request.method === "POST") {
      if (!adminSession(request)) return sendJson(response, 401, { error: "Требуется вход администратора." });
      const [, transactionId, depositId] = reviewMatch;
      const reviews = readCryptoReviews();
      const review = reviews.find((entry) => entry.transactionId === transactionId.toLowerCase()
        && entry.status === "needs_review");
      if (!review) return sendJson(response, 404, { error: "Перевод для ручной проверки не найден." });
      if (!review.candidateDepositIds.includes(depositId)) {
        return sendJson(response, 400, { error: "Эта заявка не подходит по сумме для указанного перевода." });
      }
      const accounts = readAccounts();
      const account = accounts.find((entry) => depositsFor(entry).some((deposit) => deposit.id === depositId));
      const deposit = account && depositsFor(account).find((entry) => entry.id === depositId);
      if (!deposit || deposit.status !== "pending") {
        return sendJson(response, 409, { error: "Заявка на пополнение уже изменилась." });
      }
      deposit.transactionId = review.transactionId;
      deposit.from = review.from;
      deposit.amountReceivedMicro = review.amountMicro;
      deposit.status = "confirming";
      deposit.confirmations = 0;
      review.status = "assigned";
      review.assignedDepositId = depositId;
      review.resolvedAt = new Date().toISOString();
      saveCryptoReviews(reviews);
      saveAccounts(accounts);
      return sendJson(response, 200, { deposit: publicTransaction(deposit) });
    }

    const adminPayoutMatch = pathname.match(/^\/api\/admin\/withdrawals\/([^/]+)\/(sent|fail)$/);
    if (adminPayoutMatch && request.method === "POST") {
      if (!adminSession(request)) return sendJson(response, 401, { error: "Требуется вход администратора." });
      const [, withdrawalId, action] = adminPayoutMatch;
      const accounts = readAccounts();
      const account = accounts.find((entry) => withdrawalsFor(entry).some((withdrawal) => withdrawal.id === withdrawalId));
      const withdrawal = account && withdrawalsFor(account).find((entry) => entry.id === withdrawalId);
      if (!withdrawal) return sendJson(response, 404, { error: "Заявка на вывод не найдена." });
      if (withdrawal.status !== "pending") return sendJson(response, 409, { error: "Заявка уже завершена." });
      if (!account || !validBalance(account)) {
        return sendJson(response, 500, { error: "Не удалось проверить баланс аккаунта для вывода." });
      }
      if (action === "sent") {
        const transactionId = String(body.transactionId || "").trim();
        if (!/^[a-fA-F0-9]{64}$/.test(transactionId)) {
          return sendJson(response, 400, { error: "Укажи корректный хэш транзакции TRON (64 hex-символа)." });
        }
        withdrawal.status = "sent";
        withdrawal.transactionId = transactionId.toLowerCase();
        withdrawal.resolvedAt = new Date().toISOString();
      } else {
        withdrawal.status = "rejected";
        withdrawal.resolvedAt = new Date().toISOString();
        if (!applyCoinDelta(account, withdrawal.coins)) {
          return sendJson(response, 500, { error: "Не удалось безопасно вернуть зарезервированные монеты." });
        }
      }
      saveAccounts(accounts);
      return sendJson(response, 200, { withdrawal: publicTransaction(withdrawal) });
    }

    if (pathname.startsWith("/api/admin/")) {
      return sendJson(response, 404, { error: "Страница не найдена." });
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
      if (account.activeMinesRound?.status === "active") {
        return sendJson(response, 409, { error: "Сначала заверши текущий раунд в Минах." });
      }
      const wager = Number(body.wager);
      const mineCount = Number(body.mineCount);
      const round = minesGame.startRound(wager, mineCount);
      round.id = randomBytes(16).toString("hex");
      round.startedAt = new Date().toISOString();
      if (wager > account.coins) return sendJson(response, 400, { error: "Недостаточно монет для этой ставки." });
      if (!applyCoinDelta(account, -wager)) {
        return sendJson(response, 500, { error: "Не удалось безопасно списать ставку." });
      }
      account.activeMinesRound = round;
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
      if (resolution.payout > 0) {
        if (!applyCoinDelta(account, resolution.payout)) {
          return sendJson(response, 500, { error: "Игра вернула некорректный баланс." });
        }
      }
      const finished = round.status !== "active";
      const resultRound = minesGame.publicRound(round, resolution.result === "mine");
      const message = resolution.result === "safe"
        ? `Безопасно! Открыто ${round.opened.length} клеток · ${round.multiplier.toFixed(2)}x.`
        : resolution.result === "mine"
          ? "Мина! Ставка проиграна."
          : resolution.result === "won"
            ? `Поле пройдено: выплата ${resolution.payout.toFixed(2)} монет.`
            : `Вы забрали ${resolution.payout.toFixed(2)} монет на ${round.multiplier.toFixed(2)}x.`;
      if (finished) {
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
      account.activeTowerRound = round;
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
      if (resolution.payout > 0) {
        if (!applyCoinDelta(account, resolution.payout)) {
          return sendJson(response, 500, { error: "Игра вернула некорректный баланс." });
        }
      }
      const finished = round.status !== "active";
      const resultRound = towerGame.publicRound(round, resolution.result === "trap");
      const message = resolution.result === "safe"
        ? `Безопасная плитка! Этаж ${round.currentFloor} · ${round.multiplier.toFixed(2)}x. Решай сам: продолжить или забрать выплату.`
        : resolution.result === "trap"
          ? "Ловушка! Раунд завершён, ставка проиграна."
          : `Ты забрал ${resolution.payout.toFixed(2)} монет на ${round.multiplier.toFixed(2)}x.`;
      if (finished) {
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
      if (!account) return sendJson(response, 401, { error: "Войди в аккаунт снова." });
      if (!validBalance(account)) return sendJson(response, 500, { error: "Баланс аккаунта некорректен." });
      const round = account.activeCrashRound;
      const resolution = round?.status === "active" ? crashGame.updateRound(round) : null;
      if (resolution) {
        if (!applyCoinDelta(account, resolution.payout)) {
          return sendJson(response, 500, { error: "Игра вернула некорректный баланс." });
        }
        addGameHistory(account, {
          id: round.id || randomBytes(16).toString("hex"),
          game: "crash",
          wager: round.wager,
          payout: resolution.payout,
          result: resolution.result,
          outcome: { round: crashGame.publicRound(round) },
          message: crashMessage(round, resolution),
          startedAt: round.startedAt,
        });
        delete account.activeCrashRound;
        saveAccounts(accounts);
      }
      return sendJson(response, 200, {
        account: publicAccount(account),
        round: crashGame.publicRound(round),
        ...(resolution ? { result: resolution.result, payout: resolution.payout } : {}),
      });
    }

    if (pathname === "/api/crash/start" && request.method === "POST") {
      const accounts = readAccounts();
      const account = accountForSession(request, accounts);
      if (!account) return sendJson(response, 401, { error: "Войди в аккаунт снова." });
      if (!validBalance(account)) return sendJson(response, 500, { error: "Баланс аккаунта некорректен." });
      if (account.activeCrashRound?.status === "active") {
        return sendJson(response, 409, { error: "Сначала заверши текущий полёт Crash." });
      }
      const wager = Number(body.wager);
      const autoCashoutTarget = body.autoCashoutTarget == null ? null : Number(body.autoCashoutTarget);
      const round = crashGame.startRound(wager, autoCashoutTarget);
      round.id = randomBytes(16).toString("hex");
      if (wager > account.coins) return sendJson(response, 400, { error: "Недостаточно монет для этой ставки." });
      if (!applyCoinDelta(account, -wager)) {
        return sendJson(response, 500, { error: "Не удалось безопасно списать ставку." });
      }
      account.activeCrashRound = round;
      saveAccounts(accounts);
      return sendJson(response, 201, {
        account: publicAccount(account),
        round: crashGame.publicRound(round),
      });
    }

    if (pathname === "/api/crash/cashout" && request.method === "POST") {
      const accounts = readAccounts();
      const account = accountForSession(request, accounts);
      if (!account) return sendJson(response, 401, { error: "Войди в аккаунт снова." });
      if (!validBalance(account)) return sendJson(response, 500, { error: "Баланс аккаунта некорректен." });
      const round = account.activeCrashRound;
      if (!round || round.status !== "active") {
        return sendJson(response, 409, { error: "Нет активного полёта Crash." });
      }
      const resolution = crashGame.cashOut(round);
      if (!applyCoinDelta(account, resolution.payout)) {
        return sendJson(response, 500, { error: "Игра вернула некорректный баланс." });
      }
      const finalRound = crashGame.publicRound(round);
      const message = crashMessage(round, resolution);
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
      saveAccounts(accounts);
      return sendJson(response, 200, {
        account: publicAccount(account),
        round: finalRound,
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
      let resolution = null;
      if (round.status === "settled") {
        resolution = { result: round.result, payout: round.payout };
        if (!applyCoinDelta(account, round.payout)) {
          return sendJson(response, 500, { error: "Игра вернула некорректный баланс." });
        }
        addGameHistory(account, {
          id: round.id,
          game: "blackjack",
          wager: round.wager,
          payout: round.payout,
          result: round.result,
          outcome: { round: blackjackGame.publicRound(round) },
          message: blackjackGame.messageFor(round.result),
          startedAt: round.startedAt,
        });
      } else {
        account.activeBlackjackRound = round;
      }
      saveAccounts(accounts);
      return sendJson(response, 201, {
        account: publicAccount(account),
        round: blackjackGame.publicRound(round),
        ...(resolution ? { result: resolution.result, payout: resolution.payout } : {}),
        message: resolution ? blackjackGame.messageFor(resolution.result) : "Твой ход: взять ещё карту или остановиться.",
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
      if (round.status === "settled") {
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
          message: blackjackGame.messageFor(resolution.result),
          startedAt: round.startedAt,
        });
        delete account.activeBlackjackRound;
      }
      saveAccounts(accounts);
      return sendJson(response, 200, {
        account: publicAccount(account),
        round: blackjackGame.publicRound(round),
        result: resolution.result,
        payout: resolution.payout,
        message: blackjackGame.messageFor(resolution.result),
      });
    }

    if (pathname === "/api/logout" && request.method === "POST") {
      accountSessions.delete(cookieValue(request, "lumi_user"));
      clearAccountCookie(response, request);
      return sendJson(response, 200, { authenticated: false });
    }

    if (pathname === "/api/register") {
      if (request.method !== "POST") return sendJson(response, 405, { error: "Метод не поддерживается." });
      const phone = normalizePhone(body.phone);
      const nickname = normalizeNickname(body.nickname);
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
        coins: STARTING_COINS,
        winChancePercent: 50,
        cryptoDeposits: [],
        cryptoWithdrawals: [],
        ...hashPassword(password),
      };
      accounts.push(account);
      saveAccounts(accounts);
      const sessionId = randomBytes(32).toString("base64url");
      accountSessions.set(sessionId, { phone, expiresAt: Date.now() + ACCOUNT_SESSION_TTL_MS });
      setAccountCookie(response, request, sessionId);
      return sendJson(response, 201, { account: publicAccount(account) });
    }

    if (pathname === "/api/login") {
      if (request.method !== "POST") return sendJson(response, 405, { error: "Метод не поддерживается." });
      const phone = normalizePhone(body.phone);
      const nickname = normalizeNickname(body.nickname);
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
      if (!verifyPassword(body.password, account)) return sendJson(response, 401, { error: "Неверный пароль." });
      const sessionId = randomBytes(32).toString("base64url");
      accountSessions.set(sessionId, { phone, expiresAt: Date.now() + ACCOUNT_SESSION_TTL_MS });
      setAccountCookie(response, request, sessionId);
      return sendJson(response, 200, { account: publicAccount(account) });
    }

    const qrMatch = pathname.match(/^\/api\/deposits\/([^/]+)\/qr\.png$/);
    if (qrMatch && request.method === "GET") {
      if (CRYPTO_MODE !== "tron-mainnet") return sendJson(response, 503, { error: "Криптопополнение пока отключено." });
      const accounts = readAccounts();
      const account = accountForSession(request, accounts);
      if (!account) return sendJson(response, 401, { error: "Войди в аккаунт снова." });
      const deposit = depositsFor(account).find((entry) => entry.id === qrMatch[1]);
      if (!deposit) return sendJson(response, 404, { error: "Заявка на пополнение не найдена." });
      const image = await QRCode.toBuffer(TRON_RECEIVE_ADDRESS, { type: "png", width: 256, margin: 2 });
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
        crypto: {
          enabled: CRYPTO_MODE === "tron-mainnet",
          network: "TRON mainnet",
          asset: "USDT TRC-20",
          receiveAddress: CRYPTO_MODE === "tron-mainnet" ? TRON_RECEIVE_ADDRESS : null,
          coinsPerUsdt: COINS_PER_USDT,
          requiredConfirmations: TRON_CONFIRMATIONS,
          monitor: tronMonitorState,
        },
        payment: {
          enabled: PAYMENT_MODE === "nowpayments",
          mode: PAYMENT_MODE,
          priceCurrency: "USD",
          outcomeCurrency: NOWPAYMENTS_OUTCOME_CURRENCY,
          payoutCurrency: NOWPAYMENTS_PAYOUT_CURRENCY,
          coinsPerUsdt: COINS_PER_USDT,
        },
        deposits: allDepositsFor(account)
          .reverse()
          .map(publicTransaction),
        withdrawals: allWithdrawalsFor(account)
          .reverse()
          .map(publicTransaction),
      });
    }

    if (pathname === "/api/deposits") {
      if (request.method !== "POST") return sendJson(response, 405, { error: "Метод не поддерживается." });
      if (PAYMENT_MODE !== "nowpayments" && CRYPTO_MODE !== "tron-mainnet") {
        return sendJson(response, 503, { error: "Криптопополнение отключено. Настрой NOWPayments либо включи резервный TRON-режим." });
      }
      const accounts = readAccounts();
      const account = accountForSession(request, accounts);
      if (!account) return sendJson(response, 401, { error: "Войди в аккаунт снова." });
      if (!validBalance(account)) return sendJson(response, 500, { error: "Баланс аккаунта некорректен." });
      const requestedMicro = tronChain.parseUsdtMicro(body.amountUsdt, { maxDecimals: 2, minimumMicro: 1_000_000n });
      const requestId = clientRequestId(body, true);
      const fingerprint = operationFingerprint({ amountMicro: String(requestedMicro) });
      const previousDeposit = findIdempotentTransaction(account, requestId, fingerprint);
      if (previousDeposit) {
        if (previousDeposit.provider === "nowpayments") {
          if (previousDeposit.status === "invoice_error") {
            return sendJson(response, 502, { error: previousDeposit.providerError || "Не удалось создать счёт NOWPayments." });
          }
          if (!previousDeposit.invoiceUrl) {
            return sendJson(response, 202, { deposit: publicTransaction(previousDeposit), pending: true });
          }
          return sendJson(response, 200, {
            deposit: publicTransaction(previousDeposit),
            invoiceUrl: previousDeposit.invoiceUrl,
            replayed: true,
          });
        }
        return sendJson(response, 200, {
          deposit: publicTransaction(previousDeposit),
          receiveAddress: TRON_RECEIVE_ADDRESS,
          network: "TRON mainnet",
          asset: "USDT TRC-20",
          replayed: true,
        });
      }
      if (PAYMENT_MODE === "nowpayments") {
        const deposit = {
          id: randomBytes(16).toString("hex"),
          priceAmount: tronChain.formatUsdtMicro(requestedMicro),
          amountUsdt: tronChain.formatUsdtMicro(requestedMicro),
          status: "creating_invoice",
          provider: "nowpayments",
          createdAt: new Date().toISOString(),
          coins: coinsForUsdtMicro(requestedMicro),
          ...(requestId ? { clientRequestId: requestId, requestFingerprint: fingerprint } : {}),
        };
        account.nowPaymentsDeposits ??= [];
        account.nowPaymentsDeposits.push(deposit);
        saveAccounts(accounts);
        let invoice;
        try {
          invoice = await nowPaymentsClient().createInvoice({
            amountUsd: Number(deposit.priceAmount),
            orderId: deposit.id,
            description: `Lumi Club deposit ${deposit.id}`,
            callbackUrl: nowPaymentsCallbackUrl(),
            successUrl: new URL("/#/wallet", PAYMENT_PUBLIC_BASE_URL).toString(),
            cancelUrl: new URL("/#/wallet", PAYMENT_PUBLIC_BASE_URL).toString(),
          });
        } catch (error) {
          const safeMessage = safeErrorMessage(error);
          const latestAccounts = readAccounts();
          const latestAccount = latestAccounts.find((entry) => entry.phone === account.phone);
          const latestDeposit = latestAccount && nowPaymentsDepositsFor(latestAccount)
            .find((entry) => entry.id === deposit.id);
          if (latestDeposit && latestDeposit.status === "creating_invoice") {
            latestDeposit.status = "invoice_error";
            latestDeposit.providerError = safeMessage;
            saveAccounts(latestAccounts);
          }
          console.error("NOWPayments invoice creation failed.", {
            error: error instanceof Error ? error.name : "UnknownError",
            message: safeMessage,
          });
          return sendJson(response, 502, { error: safeMessage || "Не удалось создать счёт NOWPayments." });
        }
        const latestAccounts = readAccounts();
        const latestAccount = latestAccounts.find((entry) => entry.phone === account.phone);
        const latestDeposit = latestAccount && nowPaymentsDepositsFor(latestAccount)
          .find((entry) => entry.id === deposit.id);
        if (!latestDeposit) throw new Error("The newly created NOWPayments invoice no longer has a matching local order.");
        latestDeposit.providerInvoiceId = invoice.id;
        latestDeposit.invoiceUrl = invoice.url;
        if (latestDeposit.status === "creating_invoice") latestDeposit.status = "pending";
        saveAccounts(latestAccounts);
        return sendJson(response, 201, { deposit: publicTransaction(latestDeposit), invoiceUrl: invoice.url });
      }
      const activeAmounts = accounts.flatMap((entry) => depositsFor(entry)
        .filter((deposit) => ["pending", "confirming"].includes(deposit.status))
        .map((deposit) => deposit.requestedMicro));
      const quotedMicro = tronChain.createDepositQuote(requestedMicro, activeAmounts);
      const deposit = {
        id: randomBytes(16).toString("hex"),
        requestedMicro: String(quotedMicro),
        amountUsdt: tronChain.formatUsdtMicro(quotedMicro),
        status: "pending",
        confirmations: 0,
        createdAt: new Date().toISOString(),
        ...(requestId ? { clientRequestId: requestId, requestFingerprint: fingerprint } : {}),
      };
      deposit.coins = coinsForUsdtMicro(quotedMicro);
      account.cryptoDeposits ??= [];
      account.cryptoDeposits.push(deposit);
      saveAccounts(accounts);
      return sendJson(response, 201, {
        deposit: publicTransaction(deposit),
        receiveAddress: TRON_RECEIVE_ADDRESS,
        network: "TRON mainnet",
        asset: "USDT TRC-20",
      });
    }

    if (pathname === "/api/withdrawals") {
      if (request.method !== "POST") return sendJson(response, 405, { error: "Метод не поддерживается." });
      if (PAYMENT_MODE !== "nowpayments" && CRYPTO_MODE !== "tron-mainnet") {
        return sendJson(response, 503, { error: "Криптовывод отключён. Настрой NOWPayments либо включи резервный TRON-режим." });
      }
      const accounts = readAccounts();
      const account = accountForSession(request, accounts);
      if (!account) return sendJson(response, 401, { error: "Войди в аккаунт снова." });
      if (!validBalance(account)) return sendJson(response, 500, { error: "Баланс аккаунта некорректен." });
      const amountMicro = tronChain.parseUsdtMicro(body.amountUsdt);
      const destination = String(body.destination || "").trim();
      const requestId = clientRequestId(body, true);
      const fingerprint = operationFingerprint({ amountMicro: String(amountMicro), destination });
      const previousWithdrawal = findIdempotentTransaction(account, requestId, fingerprint);
      if (previousWithdrawal) {
        return sendJson(response, 200, {
          account: publicAccount(account),
          withdrawal: publicTransaction(previousWithdrawal),
          replayed: true,
        });
      }
      const coins = coinsForUsdtMicro(amountMicro);
      if (account.coins < coins) return sendJson(response, 400, { error: "Недостаточно монет для этой заявки." });
      if (PAYMENT_MODE === "nowpayments") {
        if (destination.length < 10 || destination.length > 256 || /[\u0000-\u001f\u007f]/.test(destination)) {
          return sendJson(response, 400, { error: "Укажи корректный адрес кошелька для настроенной сети выплат." });
        }
        const withdrawal = {
          id: randomBytes(16).toString("hex"),
          amountMicro: String(amountMicro),
          amountUsdt: tronChain.formatUsdtMicro(amountMicro),
          coins,
          destination,
          status: "pending",
          provider: "nowpayments",
          createdAt: new Date().toISOString(),
          ...(requestId ? { clientRequestId: requestId, requestFingerprint: fingerprint } : {}),
        };
        if (!applyCoinDelta(account, -coins)) {
          return sendJson(response, 500, { error: "Не удалось безопасно зарезервировать монеты." });
        }
        account.nowPaymentsWithdrawals ??= [];
        account.nowPaymentsWithdrawals.push(withdrawal);
        saveAccounts(accounts);
        return sendJson(response, 201, {
          account: publicAccount(account),
          withdrawal: publicTransaction(withdrawal),
        });
      }
      if (!tronChain.isValidTronAddress(destination)) {
        return sendJson(response, 400, { error: "Укажи корректный TRON-адрес Base58Check, начинающийся с T." });
      }
      const withdrawal = {
        id: randomBytes(16).toString("hex"),
        amountMicro: String(amountMicro),
        amountUsdt: tronChain.formatUsdtMicro(amountMicro),
        coins,
        destination,
        status: "pending",
        createdAt: new Date().toISOString(),
        ...(requestId ? { clientRequestId: requestId, requestFingerprint: fingerprint } : {}),
      };
      if (!applyCoinDelta(account, -coins)) {
        return sendJson(response, 500, { error: "Не удалось безопасно зарезервировать монеты." });
      }
      account.cryptoWithdrawals ??= [];
      account.cryptoWithdrawals.push(withdrawal);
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
        const previousRound = (account.gameHistory || []).find((entry) => entry.id === requestId);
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
      const winChancePercent = DEMO_ODDS_ENABLED ? configuredWinChance : null;
      if (wager > account.coins) return sendJson(response, 400, { error: "Недостаточно монет для этой ставки." });
      const result = playGame(game, wager, option, winChancePercent);
      if (!applyCoinDelta(account, result.payout - wager)) {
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
      return sendJson(response, 500, { error: "Файл аккаунтов или списка проверки TRON содержит некорректные данные." });
    }
    const errorMessage = error instanceof Error ? error.message : String(error);
    if (errorMessage.includes("accounts.json") || errorMessage.includes("crypto-review.json")) {
      console.error("Local JSON storage read/write failed.", {
        method: request.method,
        route,
        error: error instanceof Error ? error.code || error.name : "UnknownError",
      });
      return sendJson(response, 500, { error: "Не удалось прочитать или сохранить данные аккаунта или блокчейн-проверки." });
    }
    console.error("Unhandled API request failed.", {
      method: request.method,
      route,
      error: error instanceof Error ? `${error.name}: ${safeErrorMessage(error)}` : "Unknown error",
    });
    return sendJson(response, 500, { error: "Внутренняя ошибка сервера. Попробуй ещё раз." });
  }
}

const server = http.createServer((request, response) => {
  const pathname = new URL(request.url, "http://localhost").pathname;
  if (pathname.startsWith("/api/")) {
    const getRoutes = [
      "/api/admin/session",
      "/api/admin/overview",
      "/api/account/session",
      "/api/history",
      "/api/mines/state",
      "/api/tower/state",
      "/api/crash/state",
      "/api/blackjack/state",
      "/api/wallet",
    ];
    const isQrRoute = request.method === "GET" && /^\/api\/deposits\/[^/]+\/qr\.png$/.test(pathname);
    if (request.method !== "POST" && !(request.method === "GET" && (getRoutes.includes(pathname) || isQrRoute))) {
      return sendJson(response, 405, { error: "Метод не поддерживается." });
    }
    if (request.method === "POST"
      && pathname !== "/api/payments/nowpayments/ipn"
      && request.headers.origin) {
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
        : decodeURIComponent(pathname.slice(1));
  } catch {
    response.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
    return response.end("Bad request");
  }
  const filePath = path.resolve(PUBLIC_DIR, relativePath);
  if (!filePath.startsWith(`${PUBLIC_DIR}${path.sep}`) && filePath !== path.join(PUBLIC_DIR, "index.html")) {
    response.writeHead(403);
    return response.end("Forbidden");
  }

  fs.readFile(filePath, (error, content) => {
    if (error) {
      const missing = error.code === "ENOENT" || error.code === "ENOTDIR";
      if (!missing) {
        console.error("Static file read failed.", {
          method: request.method,
          resourceType: path.extname(filePath) || "unknown",
          error: error.code || error.name,
        });
      }
      response.writeHead(missing ? 404 : 500, { "Content-Type": "text/plain; charset=utf-8" });
      return response.end(missing ? "Not found" : "Internal server error");
    }
    response.writeHead(200, {
      "Content-Type": MIME_TYPES[path.extname(filePath)] || "application/octet-stream",
      "Cache-Control": "no-store",
    });
    response.end(content);
  });
});

if (require.main === module) {
  const shutdown = (exitCode) => {
    if (tronScanTimer) clearInterval(tronScanTimer);
    server.close();
    server.closeAllConnections();
    releaseDataLock();
    process.exit(exitCode);
  };
  process.once("SIGINT", () => shutdown(130));
  process.once("SIGTERM", () => shutdown(0));
  server.listen(PORT, "127.0.0.1", () => {
    const address = server.address();
    console.log(`Lumi Casino demo is running at http://localhost:${address.port}`);
    console.log("Virtual coin balances are stored in local JSON storage.");
    console.log(`Crypto deposits: ${CRYPTO_MODE}; TRON wallet scanning uses public TronGrid API.`);
    if (CRYPTO_MODE === "tron-mainnet") {
      void scanTronDeposits();
      tronScanTimer = setInterval(() => void scanTronDeposits(), 20_000);
      tronScanTimer.unref();
    }
  });
}

server.on("close", () => {
  if (tronScanTimer) clearInterval(tronScanTimer);
});

module.exports = {
  isValidWinChance,
  limboMultiplierForRoll,
  playGame,
  scanTronDeposits,
  safeErrorMessage,
  coinsForUsdtMicro,
};
