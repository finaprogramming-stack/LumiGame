const MINES_BOARD_ROWS = 5;
const MINES_BOARD_COLUMNS = 5;
const MINES_BOARD_SIZE = MINES_BOARD_ROWS * MINES_BOARD_COLUMNS;
const MINES_MAX_SUPPORTED_BOARD_SIZE = 45;
const MINES_ACTIVITY_POLL_MS = 5000;

/* Локализация: короткий хелпер, чтобы строки читались рядом с местом вывода. */
const t = (ru, en) => (window.LumiI18n ? window.LumiI18n.t(ru, en) : ru);
const locale = () => (window.LumiI18n ? window.LumiI18n.locale : "ru-RU");
const isEnglish = () => Boolean(window.LumiI18n && window.LumiI18n.isEnglish);

/* Иконки берутся из спрайта в index.html: <use href="#i-имя">.
   iconNode — когда узел нужен в DOM, iconMarkup — когда строка идёт в innerHTML. */
const SVG_NS = "http://www.w3.org/2000/svg";
const ICON_NAMES = ["hall", "history", "wallet", "index", "coin", "go", "prev", "next", "shuffle", "close", "exit", "chat", "key",
  ...["crash", "slots", "roulette", "blackjack", "plinko", "limbo", "hilo", "keno", "dice", "coinflip", "mines", "tower"]];
const iconName = (name) => (ICON_NAMES.includes(name) ? name : "coinflip");

function iconNode(name, className = "ico") {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("class", className);
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  const use = document.createElementNS(SVG_NS, "use");
  use.setAttribute("href", `#i-${iconName(name)}`);
  svg.append(use);
  return svg;
}

const iconMarkup = (name, className = "ico") =>
  `<svg class="${className}" aria-hidden="true" focusable="false"><use href="#i-${iconName(name)}"/></svg>`;


/* Тексты игр лежат в game-text.js (RU/EN), а здесь — только механика.
   Поля title/category/description/rules/action/optionLabel/options берутся
   геттерами, поэтому переключение языка не требует перезагрузки. */
const GAME_IDS = ["crash", "slots", "roulette", "blackjack", "plinko", "limbo", "hilo", "keno", "dice", "coinflip", "mines", "tower"];

function gameText(id, field) {
  const pack = window.GameText && window.GameText[id];
  if (!pack) return "";
  const table = (isEnglish() ? pack.en : pack.ru) || pack.ru || {};
  return table[field] ?? "";
}

const games = {
  crash: { optionType: "crash", max: 49.9 },
  slots: {},
  roulette: { optionType: "buttons" },
  blackjack: {},
  plinko: { optionType: "plinko" },
  limbo: { optionType: "multiplier", initial: 2, max: 50 },
  hilo: { optionType: "buttons" },
  keno: { optionType: "keno" },
  dice: { optionType: "buttons" },
  coinflip: { optionType: "buttons" },
  mines: { optionType: "mines" },
  tower: {},
};

for (const id of GAME_IDS) {
  for (const field of ["title", "category", "description", "rules", "action", "optionLabel", "options"]) {
    Object.defineProperty(games[id], field, {
      get: () => gameText(id, field),
      enumerable: true,
      configurable: true,
    });
  }
}


const authModal = document.querySelector("#auth-modal");
const authForm = document.querySelector("#auth-form");
const authError = document.querySelector("#auth-error");
const authSwitch = document.querySelector("#auth-switch");
const authSubmit = document.querySelector("#auth-submit");
const phoneCountryPicker = document.querySelector("#phone-country-picker");
const phoneCountryButton = document.querySelector("#phone-country-button");
const phoneCountryName = document.querySelector("#phone-country-name");
const phoneCountryFlag = document.querySelector("#phone-country-flag");
const phoneCountryMenu = document.querySelector("#phone-country-menu");
const phoneInput = document.querySelector("#phone");
const phoneDialCode = document.querySelector("#phone-dial-code");
const phoneHint = document.querySelector("#phone-hint");
const playButton = document.querySelector("#play-button");
const playMessage = document.querySelector("#play-message");
const recentList = document.querySelector("#recent-list");
const historyError = document.querySelector("#history-error");
const historyMoreButton = document.querySelector("#history-more");
const historySummary = document.querySelector("#history-summary");
const optionControl = document.querySelector("#option-control");
const optionsContainer = document.querySelector("#options");
const sidebar = document.querySelector("#sidebar");
const mobileScrim = document.querySelector("#mobile-scrim");
const wagerInput = document.querySelector("#bet");
const MIN_WAGER = Number(wagerInput.min);
const MAX_WAGER = Number(wagerInput.max);

/* Числа, множители и монеты: запятая в русской версии, точка в английской. */
function formatNumber(value, digits = 2) {
  const number = Number(value);
  if (!Number.isFinite(number)) return "—";
  return number.toLocaleString(locale(), { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

function formatMultiplierText(value, digits = 2) {
  return `${formatNumber(value, digits)}×`;
}

function coinWord(value) {
  const number = Math.abs(Number(value) || 0);
  if (isEnglish()) return number === 1 ? "coin" : "coins";
  if (!Number.isInteger(number)) return "монеты";
  const mod100 = number % 100;
  const mod10 = number % 10;
  if (mod100 > 10 && mod100 < 20) return "монет";
  if (mod10 === 1) return "монета";
  if (mod10 >= 2 && mod10 <= 4) return "монеты";
  return "монет";
}


function coinsText(value) {
  const number = Number(value) || 0;
  return `${formatNumber(number, Number.isInteger(number) ? 0 : 2)} ${coinWord(number)}`;
}

function pluralize(count, [one, few, many]) {
  const value = Math.abs(Math.trunc(Number(count) || 0)) % 100;
  const last = value % 10;
  if (value > 10 && value < 20) return many;
  if (last === 1) return one;
  if (last >= 2 && last <= 4) return few;
  return many;
}

function mineWord(count) {
  if (isEnglish()) return Math.abs(Number(count) || 0) === 1 ? "mine" : "mines";
  return pluralize(count, ["мина", "мины", "мин"]);
}
let authMode = "register";
let selectedPhoneCountryCode = "RU";
let authOpener = null;
let authSubmitting = false;
let activeGame = null;
let selectedOption = "";
let account = null;
/* Баланс в шапке живёт отдельно от account.coins: сервер списывает ставку
   сразу на старте раунда, а показывать это до исхода нельзя — иначе видно,
   что игра уже знает результат. Пока идёт раунд, счётчик «заморожен»,
   а после исхода плавно догоняет настоящее значение. */
let displayedCoins = null;
let coinsAnimationFrame = null;
let balancePulseTimer = null;
let balanceHold = false;
let historyCursor = null;
let historyRequestPending = false;
let historyReloadRequested = false;
let roundNumber = 0;
let activeRoundController = null;
let playRequestSequence = 0;
let pendingPlayRequest = null;
let activePlinkoBalls = 0;
const activePlinkoControllers = new Set();
let plinkoBucketTimer = null;
let activeMinesRound = null;
let minesActionPending = false;
let minesActivityTimer = null;
let minesActivityPending = false;
let activeTowerRound = null;
let towerActionPending = false;
let activeCrashRound = null;
let crashTable = null;
let crashHistory = [];
let crashQueued = null;
let crashPollTimer = null;
let crashPollPending = false;
let crashClockSync = null;
let crashAnimationFrame = null;
let crashPeak = 1;
const crashScene = {
  phase: "idle",
  multiplier: 1,
  liveMultiplier: 1,
  roundId: null,
  lastTs: 0,
  scroll: 0,
  stars: null,
  particles: [],
  explosionAt: 0,
  cashAt: 0,
  width: 0,
  height: 0,
};
let blackjackActionPending = false;
let activeBlackjackRound = null;
let withdrawalSubmitting = false;
let sbpQrConfigured = false;
const walletRequestIds = new Map();
const accountSyncChannel = typeof BroadcastChannel === "function"
  ? new BroadcastChannel("lumi-account-sync-v1")
  : null;
let accountRefreshSequence = 0;

function updatePhoneInputState() {
  const country = PhoneCountries.getCountry(selectedPhoneCountryCode);
  if (!country) return;
  const maxInputDigits = country.maxDigits + (country.trunkPrefix ? country.trunkPrefix.length : 0);
  const digitsOnly = phoneInput.value.replace(/\D/g, "").slice(0, maxInputDigits);
  if (phoneInput.value !== digitsOnly) phoneInput.value = digitsOnly;
  const input = phoneInput.value;
  const withoutTrunk = country.trunkPrefix && input.startsWith(country.trunkPrefix)
    ? input.slice(country.trunkPrefix.length)
    : "";
  const validLength = (length) => length >= country.minDigits && length <= country.maxDigits;
  const valid = validLength(input.length) || (withoutTrunk && validLength(withoutTrunk.length));
  const expected = country.minDigits === country.maxDigits
    ? `${country.maxDigits}`
    : `${country.minDigits}–${country.maxDigits}`;
  const validationMessage = isEnglish()
    ? `Enter ${expected} digits for ${country.name} without the country code.`
    : `Для страны «${country.name}» введи ${expected} цифр без кода страны.`;
  phoneInput.setCustomValidity(input && !valid ? validationMessage : "");
  phoneHint.textContent = input && !valid
    ? validationMessage
    : isEnglish()
      ? `Code ${country.dialCode} is already set, number: ${expected} digits.`
      : `Код ${country.dialCode} уже указан, номер: ${expected} цифр.`;
}

function setPhoneCountry(iso) {
  const country = PhoneCountries.getCountry(iso);
  if (!country) return;
  selectedPhoneCountryCode = country.iso;
  phoneCountryName.textContent = `${country.name} (${country.dialCode})`;
  phoneCountryFlag.src = `/flags/${country.iso.toLowerCase()}.svg`;
  phoneCountryButton.setAttribute("aria-label", isEnglish()
    ? `Country: ${country.name}, dialling code ${country.dialCode}`
    : `Страна: ${country.name}, телефонный код ${country.dialCode}`);
  phoneDialCode.textContent = country.dialCode;
  phoneInput.value = "";
  phoneInput.maxLength = country.maxDigits + (country.trunkPrefix ? country.trunkPrefix.length : 0);
  phoneInput.placeholder = country.iso === "RU" ? "999 123 45 67" : t("Введите номер цифрами", "Digits only");
  phoneCountryMenu.querySelectorAll(".phone-country-option").forEach((option) => {
    const selected = option.dataset.countryCode === country.iso;
    option.setAttribute("aria-selected", String(selected));
  });
  updatePhoneInputState();
}

for (const country of PhoneCountries.countries) {
  const option = document.createElement("button");
  option.type = "button";
  option.className = "phone-country-option";
  option.setAttribute("role", "option");
  option.setAttribute("aria-selected", String(country.iso === selectedPhoneCountryCode));
  option.tabIndex = -1;
  option.dataset.countryCode = country.iso;
  const flag = document.createElement("img");
  flag.src = `/flags/${country.iso.toLowerCase()}.svg`;
  flag.alt = "";
  flag.width = 19;
  flag.height = 14;
  const name = document.createElement("span");
  name.textContent = country.name;
  const dialCode = document.createElement("b");
  dialCode.textContent = country.dialCode;
  option.append(flag, name, dialCode);
  option.addEventListener("click", () => {
    setPhoneCountry(country.iso);
    phoneCountryMenu.classList.add("hidden");
    phoneCountryButton.setAttribute("aria-expanded", "false");
    phoneCountryButton.focus();
  });
  phoneCountryMenu.append(option);
}
setPhoneCountry("RU");
phoneCountryButton.addEventListener("click", () => {
  const isExpanded = phoneCountryButton.getAttribute("aria-expanded") === "true";
  phoneCountryButton.setAttribute("aria-expanded", String(!isExpanded));
  phoneCountryMenu.classList.toggle("hidden", isExpanded);
  if (!isExpanded) {
    phoneCountryMenu.querySelector(`[data-country-code="${selectedPhoneCountryCode}"]`)?.focus();
  }
});
phoneCountryMenu.addEventListener("keydown", (event) => {
  const options = [...phoneCountryMenu.querySelectorAll(".phone-country-option")];
  const currentIndex = options.indexOf(document.activeElement);
  let nextIndex = null;
  if (event.key === "ArrowDown") nextIndex = (currentIndex + 1 + options.length) % options.length;
  if (event.key === "ArrowUp") nextIndex = (currentIndex - 1 + options.length) % options.length;
  if (event.key === "Home") nextIndex = 0;
  if (event.key === "End") nextIndex = options.length - 1;
  if (nextIndex !== null) {
    event.preventDefault();
    options[nextIndex].focus();
  }
});
document.addEventListener("pointerdown", (event) => {
  if (!phoneCountryPicker.contains(event.target) && phoneCountryButton.getAttribute("aria-expanded") === "true") {
    phoneCountryMenu.classList.add("hidden");
    phoneCountryButton.setAttribute("aria-expanded", "false");
  }
});
phoneInput.addEventListener("input", updatePhoneInputState);
updatePhoneInputState();

accountSyncChannel?.addEventListener("message", (event) => {
  if (event.data?.type === "refresh-account") void refreshAccount({ broadcast: false });
});

function announceAccountChange() {
  accountSyncChannel?.postMessage({ type: "refresh-account" });
}

/* Id запроса для идемпотентности ставок.
   crypto.randomUUID существует только в защищённом контексте (https или
   localhost). Клуб открывают по http с телефона (192.168.x.x) — там метода
   нет, ставка падала ещё до запроса, а кнопка навсегда оставалась в «Раунд
   идёт». Поэтому собираем 16 байт через getRandomValues с запасным путём. */
function createRequestId() {
  const bytes = new Uint8Array(16);
  const webCrypto = window.crypto || window.msCrypto;
  if (webCrypto && typeof webCrypto.getRandomValues === "function") {
    webCrypto.getRandomValues(bytes);
  } else {
    for (let index = 0; index < bytes.length; index += 1) bytes[index] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function playRequestId(game, wager, option) {
  const fingerprint = JSON.stringify({ game, wager, option });
  if (!pendingPlayRequest || pendingPlayRequest.fingerprint !== fingerprint) {
    pendingPlayRequest = { fingerprint, id: createRequestId() };
  }
  return pendingPlayRequest.id;
}

function resolvePlayRequest(requestId) {
  if (pendingPlayRequest?.id === requestId) pendingPlayRequest = null;
}

function walletRequestId(operation, payload) {
  const fingerprint = JSON.stringify(payload);
  const previous = walletRequestIds.get(operation);
  if (!previous || previous.fingerprint !== fingerprint) {
    walletRequestIds.set(operation, { fingerprint, id: createRequestId() });
  }
  return walletRequestIds.get(operation).id;
}

function isValidWager(value) {
  return Number.isSafeInteger(value) && value >= MIN_WAGER && value <= MAX_WAGER;
}

function setBetControlsDisabled(disabled) {
  const activeRound = (activeGame === "crash" && activeCrashRound?.status === "active")
    || (activeGame === "blackjack" && activeBlackjackRound?.status === "active")
    || (activeGame === "mines" && activeMinesRound?.status === "active")
    || (activeGame === "tower" && activeTowerRound?.status === "active");
  document.querySelectorAll("[data-bet-boundary]").forEach((button) => {
    button.disabled = disabled || activeRound || (button.dataset.betBoundary === "max" && Boolean(account) && account.coins < MIN_WAGER);
  });
  document.querySelectorAll("[data-bet]").forEach((button) => { button.disabled = disabled || activeRound; });
}

function wagerProblem(value) {
  if (!isValidWager(value)) {
    return isEnglish()
      ? `Enter a whole stake from ${MIN_WAGER} to ${MAX_WAGER.toLocaleString(locale())} coins.`
      : `Укажи целую ставку от ${MIN_WAGER} до ${MAX_WAGER.toLocaleString(locale())} монет.`;
  }
  if (account && value > account.coins) return t("Ставка превышает текущий баланс.", "The stake exceeds your current balance.");
  return "";
}
const rouletteWheelOrder = [
  0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10,
  5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26,
];
const rouletteHistory = [];
let rouletteWheelRotation = 0;
let rouletteLastOutcomeNumber = null;
let rouletteLastLandingOffset = 0;

function updateAccount(nextAccount, { broadcast = true, holdBalance = false } = {}) {
  /* Монеты приходят с копейками (548.2), поэтому центы округляем:
     без округления 548.2 * 100 = 54820.00000000001 и проверка на целое
     отбрасывала бы валидный профиль. */
  const coinCents = Number.isFinite(nextAccount?.coins) ? Math.round(nextAccount.coins * 100) : Number.NaN;
  const validChance = nextAccount?.winChancePercent == null
    || (Number.isInteger(nextAccount.winChancePercent) && nextAccount.winChancePercent >= 1 && nextAccount.winChancePercent <= 100);
  const bonusCoins = Number(nextAccount?.bonusCoins ?? 0);
  const validBonus = Number.isSafeInteger(Math.round(bonusCoins * 100))
    && bonusCoins >= 0
    && bonusCoins <= (Number.isFinite(nextAccount?.coins) ? nextAccount.coins : 0);
  if (!nextAccount
    || typeof nextAccount.phone !== "string"
    || !/^\+\d{8,15}$/.test(nextAccount.phone)
    || typeof nextAccount.nickname !== "string"
    || !/^[\p{L}\p{N}_-]{2,18}$/u.test(nextAccount.nickname)
    || typeof nextAccount.coins !== "number"
    || !Number.isSafeInteger(coinCents)
    || coinCents < 0
    || !validBonus
    || !validChance) {
    throw new Error("Сервер вернул некорректный профиль. Перезагрузи страницу.");
  }
  account = nextAccount;
  if (holdBalance) {
    /* Ставка уже списана на сервере, но раунд ещё не решился:
       цифру в шапке не трогаем, иначе исход известен заранее. */
    balanceHold = true;
  } else {
    balanceHold = false;
    renderCoins(account.coins);
    updateBonusPill(bonusCoins);
  }
  document.querySelector("#profile-name").textContent = account.nickname;
  document.querySelector("#profile-name").title = account.fullName || account.nickname;
  document.querySelector("#avatar").textContent = account.nickname.slice(0, 1).toUpperCase();
  updateOddsIndicator();
  document.querySelector("#account-actions").classList.add("hidden");
  document.querySelector("#profile").classList.remove("hidden");
  playButton.disabled = account.coins < MIN_WAGER;
  updateMaxBetLabel();
  setBetControlsDisabled(false);
  updateWalletAccess();
  /* Профиль мог приехать позже доски: тогда личная история ставок
     подгружается именно здесь, один раз на аккаунт. */
  if (activeGame && personalBets[activeGame]) void loadPersonalBets(activeGame);
  if (broadcast) announceAccountChange();
}

/* Счётчик монет: не подмена числа, а прокрутка от прошлого значения к новому
   (как в банкомате). Направление подсвечиваем рамкой пилюли. */
function renderCoins(value, { animate = true } = {}) {
  const counter = document.querySelector("#coin-count");
  if (!counter) return;
  const target = value === null || value === undefined ? Number.NaN : Number(value);
  if (coinsAnimationFrame !== null) {
    cancelAnimationFrame(coinsAnimationFrame);
    coinsAnimationFrame = null;
  }
  /* Плашка баланса есть только у вошедшего игрока: гостю она нечего показать. */
  const pill = document.querySelector("#balance-pill");
  if (!Number.isFinite(target)) {
    displayedCoins = null;
    counter.textContent = "—";
    if (pill) pill.classList.add("hidden");
    return;
  }
  if (pill) pill.classList.remove("hidden");
  const from = displayedCoins;
  if (!animate || from === null || Math.abs(target - from) < 0.01) {
    displayedCoins = target;
    counter.textContent = target.toLocaleString();
    pulseBalancePill(from, target, 0);
    return;
  }
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const duration = reduced ? 0 : 820;
  const started = performance.now();
  const step = (now) => {
    const progress = duration === 0 ? 1 : Math.min(1, (now - started) / duration);
    const eased = 1 - (1 - progress) ** 3;
    const current = from + (target - from) * eased;
    displayedCoins = progress === 1 ? target : current;
    counter.textContent = (progress === 1 ? target : Math.round(current)).toLocaleString();
    if (progress < 1) {
      coinsAnimationFrame = requestAnimationFrame(step);
    } else {
      coinsAnimationFrame = null;
    }
  };
  coinsAnimationFrame = requestAnimationFrame(step);
  pulseBalancePill(from, target, duration);
}

function pulseBalancePill(from, target, duration) {
  const pill = document.querySelector("#balance-pill");
  if (!pill) return;
  pill.classList.remove("balance-up", "balance-down");
  if (balancePulseTimer) {
    clearTimeout(balancePulseTimer);
    balancePulseTimer = null;
  }
  if (from === null || Math.abs(target - from) < 0.01) return;
  void pill.offsetWidth;
  pill.classList.add(target > from ? "balance-up" : "balance-down");
  balancePulseTimer = setTimeout(() => {
    pill.classList.remove("balance-up", "balance-down");
    balancePulseTimer = null;
  }, Math.max(700, duration));
}

/* Раунд закончился: показываем настоящий баланс и отпускаем заморозку. */
function releaseBalanceHold() {
  if (!balanceHold) return;
  balanceHold = false;
  renderCoins(account ? account.coins : null);
  if (account) updateBonusPill(account.bonusCoins ?? 0);
}

function updateMaxBetLabel() {
  const label = document.querySelector('[data-bet-boundary="max"]');
  if (!label) return;
  label.textContent = account
    ? `MAX: ${Math.min(MAX_WAGER, Math.floor(account.coins)).toLocaleString(locale())}`
    : t("MAX: БАЛАНС", "MAX: BALANCE");
}

/* Кошелёк для гостя: без сессии показываем приглашение, а не пустую страницу
   после закрытия окна регистрации. */
function updateWalletAccess() {
  const guest = document.querySelector("#wallet-guest");
  const body = document.querySelector("#wallet-body");
  if (!guest || !body) return;
  const signedIn = Boolean(account);
  guest.classList.toggle("hidden", signedIn);
  body.classList.toggle("hidden", !signedIn);
  const pill = document.querySelector("#balance-pill");
  if (pill) pill.classList.toggle("hidden", !signedIn);
}

function updateBonusPill(bonusCoins) {
  /* Бонус больше не выводится отдельной пилюлей в шапке: он входит в общий
     баланс, поэтому функции достаточно молча обновить скрытый счётчик. */
  const pill = document.querySelector("#bonus-pill");
  const count = document.querySelector("#bonus-count");
  if (count) count.textContent = (Number(bonusCoins) || 0).toLocaleString(locale(), { maximumFractionDigits: 2 });
  if (!pill) return;
  const value = Number(bonusCoins) || 0;
  pill.classList.toggle("hidden", value <= 0);
}

/* ── Шапка стола: правила стола вместо «вероятностей» ────────────
   Настройки шанса убраны из интерфейса целиком. Вместо них игрок
   видит две честные вещи: допустимую ставку и формат конкретного стола. */
const TABLE_FORMATS = {
  crash: ["МНОЖИТЕЛЬ, ЖИВОЙ РАУНД", "MULTIPLIER, LIVE ROUND"],
  slots: ["3 БАРАБАНА, 1 ЛИНИЯ", "3 REELS, 1 LINE"],
  roulette: ["ЕВРОПЕЙСКОЕ КОЛЕСО, 0–36", "EUROPEAN WHEEL, 0–36"],
  blackjack: ["6 КОЛОД, ДИЛЕР СТОИТ НА 17", "6 DECKS, DEALER STANDS ON 17"],
  plinko: ["8 РЯДОВ, ГАЛЬТОНОВА ДОСКА", "8 ROWS, GALTON BOARD"],
  limbo: ["ЦЕЛЕВОЙ ПОРОГ, ДО 50×", "TARGET THRESHOLD, UP TO 50×"],
  hilo: ["A → K, РАВНАЯ КАРТА ВОЗВРАЩАЕТ СТАВКУ", "A → K, AN EQUAL CARD PUSHES"],
  keno: ["5 ЧИСЕЛ В РОЗЫГРЫШЕ", "5 NUMBERS PER DRAW"],
  dice: ["3 КУБИКА, СУММА БОЛЬШЕ 10", "3 DICE, TOTAL OVER 10"],
  coinflip: ["ОДИН БРОСОК, ОРЁЛ ИЛИ РЕШКА", "ONE TOSS, HEADS OR TAILS"],
  mines: ["ПОЛЕ 5 × 5, МИНЫ 1–24", "5 × 5 FIELD, MINES 1–24"],
  tower: ["8 ЭТАЖЕЙ, 2 ПЛИТКИ", "8 FLOORS, 2 TILES"],
};

function updateOddsIndicator(game = activeGame) {
  /* Чипы шапки — «спецификация стола»: подпись (кикер) + значение.
     Значение живёт в отдельном узле, чтобы не сбивать вёрстку подписи. */
  const limitChip = document.querySelector("#table-limit-chip .table-spec-value");
  if (limitChip) {
    limitChip.textContent = isEnglish()
      ? `FROM ${MIN_WAGER} COIN UP TO THE BALANCE`
      : `ОТ ${MIN_WAGER} МОНЕТЫ ДО БАЛАНСА`;
  }
  const formatChip = document.querySelector("#table-format-chip .table-spec-value");
  if (formatChip) {
    const [ru, en] = TABLE_FORMATS[game] || TABLE_FORMATS.crash;
    formatChip.textContent = isEnglish() ? en : ru;
  }
  const view = document.querySelector("#game-view");
  if (view) view.dataset.game = game || "";
}

function clearAccount({ broadcast = true } = {}) {
  account = null;
  balanceHold = false;
  renderCoins(null);
  updateBonusPill(0);
  updateOddsIndicator(activeGame);
  updateMaxBetLabel();
  document.querySelector("#account-actions").classList.remove("hidden");
  document.querySelector("#profile").classList.add("hidden");
  playButton.disabled = false;
  updateWalletAccess();
  resetPersonalBets();
  if (appRoutePath(location.pathname) === "/history") void loadHistory();
  if (broadcast) announceAccountChange();
}

async function fetchApiJson(endpoint, options) {
  let response;
  try {
    response = await fetch(endpoint, {
      ...options,
      signal: options?.signal || AbortSignal.timeout(15_000),
    });
  } catch (error) {
    if (error?.name === "AbortError") throw error;
    if (error?.name === "TimeoutError") {
      throw new Error(t(
        "Сервер не ответил за 15 секунд. Запрос мог выполниться: обнови баланс или историю перед повтором.",
        "The server did not answer within 15 seconds. The request may still have run: refresh your balance or history before retrying.",
      ));
    }
    throw new Error(t("Не удалось связаться с сервером. Проверь соединение и повтори.", "Could not reach the server. Check the connection and try again."));
  }

  let result;
  try {
    result = await response.json();
  } catch {
    const error = new Error(`HTTP ${response.status}, ${t("сервер вернул некорректный ответ", "invalid server response")}`);
    error.status = response.status;
    throw error;
  }
  if (!result || typeof result !== "object" || Array.isArray(result)) {
    const error = new Error(`HTTP ${response.status}, ${t("сервер вернул данные неверного формата", "malformed server payload")}`);
    error.status = response.status;
    throw error;
  }
  if (!response.ok) {
    const error = new Error(result.error || `HTTP ${response.status}`);
    error.status = response.status;
    throw error;
  }
  return result;
}

async function apiRequest(endpoint, payload) {
  return fetchApiJson(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

async function apiGet(endpoint) {
  return fetchApiJson(endpoint, { headers: { Accept: "application/json" }, cache: "no-store" });
}

async function refreshAccount({ broadcast = true } = {}) {
  const requestSequence = ++accountRefreshSequence;
  try {
    const result = await apiGet("/api/account/session");
    if (requestSequence !== accountRefreshSequence) return;
    if (typeof result.authenticated !== "boolean") {
      throw new Error("Сервер вернул некорректное состояние сессии.");
    }
    if (result.authenticated) {
      updateAccount(result.account, { broadcast });
      const route = appRoutePath(location.pathname);
      if (route === "/wallet") setActiveRoute("wallet");
      else if (route === "/history") setActiveRoute("history");
      else if (route === "/game/mines") void loadMinesState();
      else if (route === "/game/tower") void loadTowerState();
      else if (route === "/game/crash") void loadCrashState();
      else if (route === "/game/blackjack") void loadBlackjackState();
    } else {
      clearAccount({ broadcast });
    }
  } catch (error) {
    if (requestSequence === accountRefreshSequence) {
      showMessage(`${t("Не удалось обновить аккаунт", "Failed to refresh the account")}: ${error.message}`);
    }
  }
}

function showMessage(message, state = "") {
  playMessage.textContent = message;
  playMessage.className = `board-message${state ? ` ${state}` : ""}`;
}

function setAuthMode(mode) {
  authMode = mode;
  const registering = mode === "register";
  document.querySelector("#modal-title").textContent = registering
    ? t("Создай аккаунт — и садись за стол.", "Create an account and take a seat.")
    : t("С возвращением.", "Welcome back.");
  document.querySelector("#modal-subtitle").textContent = registering
    ? t("Создай аккаунт и попробуй любую игру — стартовый баланс начислим сразу.", "Create an account and try any game: the starting balance is credited right away.")
    : t("Введи номер телефона, никнейм и пароль — как при регистрации.", "Enter your phone number and password, the same as when you signed up.");
  authSubmit.innerHTML = `${registering ? t("Создать аккаунт", "Create account") : t("Войти", "Sign in")} ${iconMarkup("go")}`;
  const fullNameField = document.querySelector("#full-name-field");
  const fullNameInput = document.querySelector("#full-name");
  fullNameField.classList.toggle("hidden", !registering);
  fullNameInput.required = registering;
  const passwordInput = document.querySelector("#account-password");
  passwordInput.autocomplete = registering ? "new-password" : "current-password";
  passwordInput.minLength = registering ? 12 : 1;
  passwordInput.placeholder = registering
    ? t("Не короче 12 символов", "At least 12 characters")
    : t("Твой пароль", "Your password");
  document.querySelector("#password-hint").textContent = registering
    ? t("Не короче 12 символов — буквы и цифры.", "At least 12 characters: letters and digits.")
    : t("Пароль от твоего аккаунта.", "The password of your account.");
  authSwitch.innerHTML = registering
    ? t("Уже играешь? <b>Войти</b>", "Already playing? <b>Sign in</b>")
    : t("Впервые в Kosti-Hudo? <b>Создать аккаунт</b>", "New to Kosti-Hudo? <b>Create account</b>");
  authError.textContent = "";
}

function openAuth(mode) {
  authOpener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  setAuthMode(mode);
  authModal.classList.remove("hidden");
  document.querySelector("#phone").focus();
}

function closeAuth(restoreFocus = true) {
  authModal.classList.add("hidden");
  const opener = authOpener;
  authOpener = null;
  if (restoreFocus && opener?.isConnected && !opener.closest(".hidden")) opener.focus();
}

document.querySelector("#register-open").addEventListener("click", () => openAuth("register"));
document.querySelector("#login-open").addEventListener("click", () => openAuth("login"));
document.querySelector("#modal-close").addEventListener("click", () => closeAuth());
document.querySelector("#wallet-guest-register").addEventListener("click", () => openAuth("register"));
document.querySelector("#wallet-guest-login").addEventListener("click", () => openAuth("login"));
authModal.addEventListener("click", (event) => {
  if (event.target === authModal) closeAuth();
});
document.addEventListener("keydown", (event) => {
  if (authModal.classList.contains("hidden")) return;
  if (event.key === "Escape") {
    event.preventDefault();
    if (authSubmitting) return;
    if (phoneCountryButton.getAttribute("aria-expanded") === "true") {
      phoneCountryMenu.classList.add("hidden");
      phoneCountryButton.setAttribute("aria-expanded", "false");
      phoneCountryButton.focus();
      return;
    }
    closeAuth();
    return;
  }
  if (event.key !== "Tab") return;
  const focusable = [...authModal.querySelectorAll('button:not(:disabled):not([tabindex="-1"]), input:not(:disabled), [href], [tabindex]:not([tabindex="-1"])')]
    .filter((element) => !element.closest(".hidden"));
  const first = focusable[0];
  const last = focusable.at(-1);
  if (!first || !last) return;
  if (!authModal.contains(document.activeElement)) {
    event.preventDefault();
    first.focus();
  } else if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
});
authSwitch.addEventListener("click", () => setAuthMode(authMode === "register" ? "login" : "register"));
document.querySelector("#logout").addEventListener("click", async () => {
  try {
    await apiRequest("/api/logout", {});
    clearAccount();
  } catch (error) {
    showMessage(`${t("Не удалось завершить сессию", "Failed to end the session")}: ${error.message}`, "message-warning");
  }
});

authForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (authSubmitting) return;
  authSubmitting = true;
  authSubmit.disabled = true;
  authForm.setAttribute("aria-busy", "true");
  authError.textContent = "";
  try {
    const response = await apiRequest(`/api/${authMode}`, {
    countryCode: selectedPhoneCountryCode,
      nationalNumber: phoneInput.value,
      nickname: document.querySelector("#nickname").value,
      fullName: document.querySelector("#full-name").value,
      password: document.querySelector("#account-password").value,
    });
    updateAccount(response.account);
    closeAuth(false);
    authForm.reset();
    setPhoneCountry("RU");
    document.querySelector("#profile").focus();
    const routeAfterAuth = appRoutePath(location.pathname);
    if (routeAfterAuth === "/wallet") setActiveRoute("wallet");
    else if (routeAfterAuth === "/history") setActiveRoute("history");
  } catch (error) {
    authError.textContent = error.message;
  } finally {
    authSubmitting = false;
    authSubmit.disabled = false;
    authForm.removeAttribute("aria-busy");
    if (!authModal.classList.contains("hidden")) authSubmit.focus();
  }
});

/* ── Лимбо: вертикальная шкала вместо колец ─────────────
   Кольца читались как лотерейное колесо и спорили с рулеткой.
   Здесь результат поднимается по стволу, как стрелка манометра:
   шкала логарифмическая (1,1× у пола, максимум у потолка), цель
   отмечена золотой риской, а заливка ствола показывает, где
   остановился раунд. */
const LIMBO_SCALE_STEPS = [1.1, 1.5, 2, 3, 5, 10, 25, 50];

function limboScaleMax() {
  return Number(games.limbo?.max) || 50;
}

function limboScalePercent(value) {
  const max = limboScaleMax();
  const safe = Math.min(max, Math.max(1.1, Number(value) || 1.1));
  return (Math.log(safe) / Math.log(max)) * 100;
}

function limboScaleTicks() {
  return LIMBO_SCALE_STEPS
    .filter((step) => step <= limboScaleMax())
    .map((step) => {
      const digits = Number.isInteger(step) ? 0 : 1;
      return `<span class="lb-tick" style="bottom: ${limboScalePercent(step).toFixed(2)}%"><i></i><b>${formatMultiplierText(step, digits)}</b></span>`;
    })
    .join("");
}

/* Золотая риска цели на стволе + подпись в ней. */
function syncLimboGate(value) {
  const gate = document.querySelector("#limbo-meter-marker");
  if (!gate) return;
  const slider = document.querySelector("#multiplier-target");
  const target = Number(value ?? slider?.value ?? games.limbo.initial) || games.limbo.initial;
  gate.style.bottom = `${limboScalePercent(target).toFixed(2)}%`;
  const label = gate.querySelector("b");
  if (label) label.textContent = formatMultiplierText(target);
}

/* ── Слоты: приборы автомата ────────────────────────────
   Ставка, выплата и счётчик спинов — то, из-за чего настоящий
   автомат читают как механизм, а не как картинку с эмодзи. */
let slotSpinCount = 0;

function syncSlotMeters({ payout = null, won = null } = {}) {
  const stake = document.querySelector("#slot-stake");
  if (stake) {
    const wager = Number(document.querySelector("#bet")?.value || 0);
    stake.textContent = formatNumber(wager, Number.isInteger(wager) ? 0 : 2);
  }
  const spin = document.querySelector("#slot-spin");
  if (spin) spin.textContent = String(slotSpinCount).padStart(2, "0");
  if (payout !== null) {
    const winBox = document.querySelector("#slot-win");
    if (winBox) {
      winBox.textContent = payout > 0
        ? `+${formatNumber(payout, Number.isInteger(payout) ? 0 : 2)}`
        : "—";
      winBox.closest(".sl-meter")?.classList.toggle("sl-meter-win", payout > 0);
    }
  }
  if (won !== null) {
    const shell = document.querySelector(".sl-shell");
    if (shell) shell.classList.toggle("win", Boolean(won));
  }
}

function renderBoard(game) {
  const board = document.querySelector("#game-board");
  const initialDice = DICE_INITIAL_VALUES;
  const diceCube = (index) => `<div class="dice-cube" data-die="${index}" data-value="${initialDice[index - 1]}"></div>`;
  const templates = {
    crash: '<div class="cf-stage" id="crash-stage"><div class="cf-hud"><div class="cf-hud-main"><span class="cf-hud-label"><i></i> ТЕКУЩИЙ ПОЛЁТ</span><strong id="flight-multiplier">1,00×</strong><span class="cf-hud-sub">ЖИВОЙ КОЭФФИЦИЕНТ, АВТО-КЭШАУТ ДО КРАША</span></div><div class="cf-hud-side"><div class="cf-stat"><span>ПИК</span><b id="crash-peak">1,00×</b></div><div class="cf-stat cf-stat-target"><span>ЦЕЛЬ</span><b>50,00×</b></div><div class="cf-stat"><span>В РАУНДЕ</span><b id="crash-players">0</b></div></div></div><div class="cf-window"><span class="cf-screw cf-screw-a" aria-hidden="true"></span><span class="cf-screw cf-screw-b" aria-hidden="true"></span><span class="cf-screw cf-screw-c" aria-hidden="true"></span><span class="cf-screw cf-screw-d" aria-hidden="true"></span><div class="cf-view" id="flight-sky"><canvas class="cf-canvas" id="crash-canvas" aria-hidden="true"></canvas><div class="cf-route"><span>FLIGHT ROUTE</span><b id="crash-phase-badge">01, ГОТОВ</b></div><div class="cf-scan"></div><div class="cf-vignette" aria-hidden="true"></div><div class="cf-timer" aria-hidden="true"><i id="crash-timer-fill"></i></div></div><div class="cf-tape" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div></div><div class="cf-status" id="flight-status">ПРИЁМ СТАВОК, ЖДЁМ СТАРТ</div><div class="cf-history" id="crash-history" aria-label="История последних раундов"><span class="cf-history-empty">История заполнится после первого краша</span></div></div>',
    slots: '<div class="sl-shell"><div class="sl-topline"><span class="sl-plaque">LUCKY <b>SEVEN</b></span><span class="sl-rule">МЕХАНИЧЕСКИЙ АВТОМАТ, 3 БАРАБАНА</span></div><div class="sl-marquee" aria-hidden="true"><span class="sl-bulb"></span><span class="sl-bulb"></span><b>KOSTI-HUDO JACKPOT, 777</b><span class="sl-bulb"></span><span class="sl-bulb"></span></div><div class="sl-cabinet"><span class="sl-rivet sl-rivet-1" aria-hidden="true"></span><span class="sl-rivet sl-rivet-2" aria-hidden="true"></span><span class="sl-rivet sl-rivet-3" aria-hidden="true"></span><span class="sl-rivet sl-rivet-4" aria-hidden="true"></span><div class="sl-rail" aria-hidden="true"><span>ЛИНИЯ</span><b>01</b><i></i><em>ОДНА ЛИНИЯ</em></div><div class="slot-window"><div class="sl-glass" aria-hidden="true"></div><div class="slot-reels" id="slot-reels"><div class="slot-cylinder" data-reel="0"><div class="slot-track"><span>★</span><span>7</span><span>◆</span><span>♠</span><span>♣</span></div></div><div class="slot-cylinder" data-reel="1"><div class="slot-track"><span>7</span><span>♦</span><span>◆</span><span>★</span><span>♠</span></div></div><div class="slot-cylinder" data-reel="2"><div class="slot-track"><span>◆</span><span>♣</span><span>★</span><span>7</span><span>♠</span></div></div></div><span class="sl-payline" aria-hidden="true"><i></i></span></div><div class="sl-rail sl-rail-right" aria-hidden="true"><span>МАКС</span><b>×37</b><i></i><em>7, 7, 7</em></div></div><div class="sl-meters"><div class="sl-meter" title="Размер ставки в этом спине"><span>СТАВКА</span><b id="slot-stake">50</b></div><div class="sl-meter" title="Выплата за последний спин"><span>ВЫПЛАТА</span><b id="slot-win">—</b></div><div class="sl-meter" title="Номер спина на этом автомате"><span>СПИН</span><b id="slot-spin">00</b></div></div><div class="slot-bottomline"><div class="slot-result" id="slot-payline" aria-live="polite">Готово к запуску</div><div class="slot-payouts"><span><i>★★★</i><b>15×</b></span><span><i>◆◆◆</i><b>22×</b></span><span><i>777</i><b>37×</b></span><span><i>Любая пара</i><b>Возврат</b></span></div><div class="sl-personal pb-panel" data-personal-bets="slots" aria-label="Мои ставки" data-en-aria="My bets"><div class="pb-head"><span data-en="My bets">Мои ставки</span><b id="personal-bets-slots-count">00</b></div><ol class="pb-list" id="personal-bets-slots"><li class="pb-empty" data-en="Start the reels: your spin lands here">Запусти барабаны — спин появится здесь</li></ol></div></div><div class="sl-tray" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><b>KOSTI-HUDO</b></div></div>',
    roulette: '<div class="rl-stage" id="roulette-stage"><div class="rl-wheel-col"><div class="rl-wheel-wrap"><div class="rl-pointer" aria-hidden="true"><span></span></div><div class="rl-wheel" id="roulette-wheel"><div class="rl-ring" id="roulette-ring"></div><div class="rl-frets" aria-hidden="true"></div><div class="rl-bowl" aria-hidden="true"></div><div class="rl-pockets" id="roulette-pockets"></div><div class="rl-turret" aria-hidden="true"><b>K</b></div><div class="rl-gloss" aria-hidden="true"></div></div><div class="rl-ball" id="roulette-ball" aria-hidden="true"></div></div><div class="rl-wheel-meta"><span class="rl-meta-chip rl-meta-live"><i></i><span>LIVE WHEEL</span></span><span class="rl-meta-chip rl-meta-wheel"><b>EUROPEAN</b><span>0–36</span></span></div></div><div class="rl-side"><div class="rl-result-card" id="roulette-result-card"><div class="rl-result-caption">ПОСЛЕДНИЙ РЕЗУЛЬТАТ</div><div class="rl-result-body"><div class="roulette-outcome" id="roulette-outcome">?</div><div class="rl-result-info"><b id="roulette-outcome-label">ОЖИДАНИЕ</b><span id="roulette-outcome-color">Брось ставку и крути</span></div></div></div><div class="rl-history-block"><div class="rl-result-caption">ИСТОРИЯ</div><div class="rl-history" id="roulette-history"><span class="rl-history-empty">ПОКА ПУСТО</span></div></div><ul class="rl-spec" aria-label="Параметры стола"><li><span>ЛУНОК</span><b>37</b></li><li><span>ВНЕШНИЕ СТАВКИ</span><b>1:1</b></li><li><span>ЧИСЛО</span><b>35:1</b></li></ul><div class="rl-legend"><span class="rl-legend-item rl-red"><i></i>КРАСНОЕ, 18 ЧИСЕЛ</span><span class="rl-legend-item rl-black"><i></i>ЧЁРНОЕ, 18 ЧИСЕЛ</span><span class="rl-legend-item rl-zero"><i></i>ЗЕРО, 1 ЧИСЛО</span></div><div class="rl-payout-note">Выплата 1:1 на цвет и чётность. Точное число платит 35:1. Зеро забирает внешние ставки.</div></div><aside class="rl-personal pb-panel" data-personal-bets="roulette" aria-label="Мои ставки" data-en-aria="My bets"><div class="pb-head"><span data-en="My bets">Мои ставки</span><b id="personal-bets-roulette-count">00</b></div><ol class="pb-list" id="personal-bets-roulette"><li class="pb-empty" data-en="Spin the wheel: your bet lands here">Крути колесо — ставка появится здесь</li></ol><p class="pb-foot" data-en="Personal log, your bets only">Личный журнал, только твои ставки</p></aside></div>',
    blackjack: `<div class="bj-shell"><div class="bj-table"><div class="bj-topline"><span class="bj-plaque">BLACKJACK ПЛАТИТ 3 : 2</span><span class="bj-rule">6 КОЛОД, ДИЛЕР СТОИТ НА 17</span></div><div class="bj-zone bj-dealer-zone"><div class="blackjack-hand bj-dealer"><div class="hand-title"><span>ДИЛЕР</span><b id="dealer-score">?</b></div><div class="cards-row" id="dealer-cards"><span class="result-card card-back bj-placeholder"><span class="bj-back"></span></span><span class="result-card card-back bj-placeholder"><span class="bj-back"></span></span></div></div></div><div class="bj-mark" aria-hidden="true"><span>KOSTI-HUDO</span><b>21</b><i>BLACKJACK</i></div><div class="bj-zone bj-player-zone"><div class="blackjack-hand bj-player"><div class="hand-title"><span>ТВОИ КАРТЫ</span><b id="player-score">?</b></div><div class="cards-row" id="player-cards"><span class="result-card card-back bj-placeholder"><span class="bj-back"></span></span><span class="result-card card-back bj-placeholder"><span class="bj-back"></span></span></div></div></div><div class="blackjack-actions"><button class="button button-primary bj-hit" id="blackjack-hit" type="button" disabled>Взять карту</button><button class="button button-quiet" id="blackjack-stand" type="button" disabled>Остановиться</button></div><div class="bj-betline" aria-hidden="true"><span>СТАВКА</span><span>STRATEGY 21</span><span>ВЫПЛАТА 3:2</span></div></div><aside class="blackjack-card-guide"><header><b>ПРАВИЛА СТОЛА</b><span>6 КОЛОД</span></header><dl class="bj-paytable"><div><dt>БЛЭКДЖЕК</dt><dd>3 : 2</dd></div><div><dt>ПОБЕДА</dt><dd>1 : 1</dd></div><div><dt>НИЧЬЯ</dt><dd>возврат</dd></div></dl><ul class="bj-hints"><li>2–10 <i>по номиналу</i></li><li>J, Q, K <i>10 очков</i></li><li>A <i>1 или 11</i></li></ul><small>Дилер добирает до 17 и останавливается. Перебор забирает ставку.</small></aside></div>`,
    plinko: '<div class="pk-shell"><div class="pk-topline"><span class="pk-plaque"><i></i> PLINKO, ДОСКА ГАЛЬТОНА</span><span class="pk-rule">КЛИК ПО ДОСКЕ ЗАДАЁТ СТАРТ</span></div><div class="pk-cabinet"><div class="pk-bezel" aria-hidden="true"><i></i><i></i><i></i></div><div class="plinko-board" id="plinko-board"></div><div class="plinko-buckets" id="plinko-buckets" aria-label="Выплаты корзин"></div><div class="pk-glass" aria-hidden="true"></div></div><div class="pk-foot"><p class="plinko-help">Нажми на доску, чтобы выбрать стартовую точку. Каждый отскок определяется отдельно.</p></div></div>',
    limbo: `<div class="lb-shell" id="limbo-stage"><div class="lb-topline"><span class="lb-plaque">LIMBO, ЦЕЛЕВОЙ ПОРОГ</span><b id="limbo-target-display">${formatMultiplierText(games.limbo.initial)}</b></div><div class="lb-shaft"><div class="lb-ladder" aria-hidden="true">${limboScaleTicks()}</div><div class="lb-chamber"><i class="lb-column" aria-hidden="true"></i><i class="lb-column-fill" id="limbo-meter-fill" aria-hidden="true"></i><i class="lb-lift" id="limbo-lift" aria-hidden="true"><span></span></i><div class="lb-scrim" aria-hidden="true"></div><div class="lb-gate" id="limbo-meter-marker" aria-hidden="true" style="bottom: ${limboScalePercent(games.limbo.initial).toFixed(2)}%"><span>ЦЕЛЬ</span><b>${formatMultiplierText(games.limbo.initial)}</b></div><div class="limbo-core"><span>СЛУЧАЙНЫЙ РЕЗУЛЬТАТ</span><strong id="limbo-result">${formatMultiplierText(1)}</strong><i id="limbo-result-status">ОЖИДАЕТ СТАРТА</i></div></div></div><p class="limbo-footnote">Достигни или превзойди цель, чтобы получить выплату</p></div>`,
    hilo: '<div class="hl-shell"><div class="hl-topline"><span class="hl-plaque">HI-LO</span><span class="hl-rule">A → K, ОДИНАКОВАЯ КАРТА ВОЗВРАЩАЕТ СТАВКУ</span></div><div class="hilo-stage"><div class="hilo-card-group"><div class="hilo-label">ОТКРЫТАЯ КАРТА</div><div class="hilo-card" id="hilo-card"><span id="hilo-rank">?</span><i id="hilo-suit" aria-hidden="true"></i><small>ТЕКУЩАЯ</small></div></div><div class="hilo-direction" aria-hidden="true">↗<span>?</span></div><div class="hilo-card-group"><div class="hilo-next-label">СЛЕДУЮЩАЯ</div><div class="hilo-card hilo-next" id="hilo-next"><span id="hilo-next-rank">?</span><i id="hilo-next-suit">?</i><small>СКРЫТА</small></div></div></div><div class="hl-shoe" aria-hidden="true"><span></span><span></span><span></span></div><ul class="hl-foot"><li><span>КОЛОДА</span><b>52</b></li><li><span>РАВНАЯ КАРТА</span><b>ВОЗВРАТ</b></li><li><span>КАРТА ВЫХОДИТ</span><b>ИЗ КОЛОДЫ</b></li></ul></div>',
    keno: '<div class="kn-shell"><div class="kn-topline"><span class="kn-plaque"><i></i> KENO, РОЗЫГРЫШ</span><b id="keno-hit-count" aria-live="polite" aria-atomic="true">0 / 3</b></div><div class="keno-number-grid" id="keno-number-grid" role="group" aria-label="Игровые числа Кено"></div><div class="kn-payhead"><span>ТАБЛИЦА ВЫПЛАТ</span><small>МНОЖИТЕЛЬ К СТАВКЕ</small></div><div class="keno-payouts" id="keno-payouts"></div><div class="kn-draw"><div class="keno-draw-caption">5 РАЗНЫХ ЧИСЕЛ В РОЗЫГРЫШЕ</div><div class="keno-draw-row" id="keno-draw-row"><span>ОТМЕТЬ ЧИСЛА И ЗАПУСТИ РОЗЫГРЫШ</span></div></div></div>',
    dice: `<div class="dc-shell" id="dice-stage"><div class="dc-topline"><span class="dc-plaque"><i></i> CRAPS, 3 КУБИКА</span><b id="dice-throw">THROW 01</b></div><div class="dice-table"><div class="dice-glow" aria-hidden="true"></div><div class="dc-rail" aria-hidden="true"></div><div class="dice-cage" id="dice-cage">${[1, 2, 3].map(diceCube).join("")}</div><div class="dice-total-card"><span>СУММА БРОСКА</span><b class="dice-score" id="dice-score">—</b></div></div><div class="dc-baseline" aria-hidden="true"><span>3</span><span>10</span><span>18</span></div><div class="dice-caption">ТРИ ОБЪЁМНЫХ КУБИКА, ПОРОГ 10</div></div><ul class="dc-foot"><li><span>КУБИКОВ</span><b>3</b></li><li><span>ГРАНИ</span><b>1–6</b></li><li><span>СУММА</span><b>3–18</b></li></ul>`,
    coinflip: '<div class="cn-shell"><div class="cn-topline"><span class="cn-plaque"><i></i> HEADS OR TAILS</span><span class="cn-rule">СОВПАДЕНИЕ ПЛАТИТ 1,98×</span></div><div class="cn-stage coin-stage"><div class="cn-halo" aria-hidden="true"></div><div class="cn-tray" aria-hidden="true"></div><div class="cn-coin-shadow" aria-hidden="true"></div><div class="coin-spinner" id="coin-spinner" data-face="heads"><div class="coin-face coin-face-front"><span class="coin-rim" aria-hidden="true"></span><strong id="coin-label">ОРЁЛ</strong><em>KOSTI</em></div><div class="coin-face coin-face-back"><span class="coin-rim" aria-hidden="true"></span><strong>РЕШКА</strong><em>KOSTI</em></div><span class="coin-edge" aria-hidden="true"></span></div></div><div class="cn-plate"><span class="coin-caption" id="coin-caption">ОРЁЛ ИЛИ РЕШКА</span><small>МОНЕТА, ОДИН БРОСОК</small></div><ul class="cn-foot"><li><span>ГРАНЕЙ</span><b>2</b></li><li><span>ВЫПЛАТА</span><b>1,98×</b></li><li><span>БРОСКОВ</span><b>1</b></li></ul></div>',
    mines: `<div class="mn-layout"><div class="mines-stage"><div class="mn-topline"><span class="mn-plaque"><i></i> ЗОЛОТОЙ ПРИИСК</span><div class="mines-status"><span id="mines-opened">0/${MINES_BOARD_SIZE} КЛЕТОК</span><b id="mines-multiplier">1,00×</b></div></div><div class="mines-grid" id="mines-grid" role="group" aria-label="Поле мин ${MINES_BOARD_ROWS} на ${MINES_BOARD_COLUMNS}"></div><div class="mn-actions"><button class="button button-quiet mines-random" id="mines-random" type="button" disabled>Открыть случайную клетку</button><button class="button button-primary mines-cashout" id="mines-cashout" type="button" disabled>Сначала открой клетку</button></div></div><aside class="mines-ladder" aria-label="Лестница выплат"><header class="mines-ladder-heading"><div><span class="mines-ladder-kicker">ЛЕСТНИЦА ВЫПЛАТ</span><strong id="mines-ladder-setup"></strong></div><b id="mines-ladder-multiplier">1,00×</b></header><div class="mines-ladder-columns"><span>ХОД</span><span>МНОЖИТЕЛЬ</span><span>ВЫПЛАТА</span></div><ol class="mines-ladder-steps" id="mines-ladder-steps" aria-label="Расчёт выплаты по ходам" aria-live="polite"></ol><p class="mines-ladder-note" id="mines-ladder-note" aria-live="polite"></p></aside><aside class="mines-activity" aria-label="Ставки и результаты других игроков"><header class="mines-activity-heading"><div><span class="mines-activity-kicker"><i></i> ТРАНСЛЯЦИЯ</span><strong>Ставки игроков</strong></div><b id="mines-activity-count" aria-live="polite">0</b></header><p class="mines-activity-caption">АКТИВНЫЕ РАУНДЫ И НЕДАВНИЕ РЕЗУЛЬТАТЫ</p><ol class="mines-activity-list" id="mines-activity-list" aria-label="Недавние ставки и результаты игроков"></ol></aside></div>`,
    tower: '<div class="tw-shell"><div class="tw-topline"><span class="tw-plaque"><i></i> TOWER, 8 ЭТАЖЕЙ</span><span class="tw-rule">2 ПЛИТКИ, ЛОВУШКА НА КАЖДОМ ЭТАЖЕ</span></div><div class="tw-body"><div class="tw-tower-col"><div class="tower-stage"><div class="tower-info"><span id="tower-level">ВЫБЕРИ ОДНУ ИЗ ДВУХ ПЛИТОК</span><b id="tower-multiplier">1,00×</b></div><div class="tower-grid" id="tower-grid" role="group" aria-label="Восемь этажей башни, по две плитки"></div></div></div><aside class="tower-panel" aria-label="Башня: лестница выплат и управление"><div class="tower-ladder-head"><span>ЛЕСТНИЦА ВЫПЛАТ</span><small>МНОЖИТЕЛЬ ЗА ЭТАЖ</small></div><ol class="tower-ladder" id="tower-ladder" aria-live="polite"></ol><div class="tower-controls"><button class="button button-quiet tower-random" id="tower-random" type="button" disabled>Случайная плитка</button><button class="button button-primary tower-cashout" id="tower-cashout" type="button" disabled>Сначала открой безопасную плитку</button></div><div class="tower-status" id="tower-status">Начни раунд и сам выбирай плитку на каждом этаже.</div></aside></div></div>',
  };
  board.innerHTML = templates[game];
  if (window.LumiI18n) window.LumiI18n.localizeTree(board);
  if (game === "dice") settleDice(DICE_INITIAL_VALUES);
  if (game === "crash") renderCrashStage();
  if (game === "plinko") buildPlinkoBoard();
  if (game === "keno") buildKenoBoard();
  if (game === "mines") buildMinesBoard();
  if (game === "roulette") buildRouletteWheel();
  if (game === "tower") buildTowerBoard();
  if (game === "blackjack") {
    document.querySelector("#blackjack-stand")?.addEventListener("click", () => void submitBlackjackAction("stand"));
    document.querySelector("#blackjack-hit")?.addEventListener("click", () => void submitBlackjackAction("hit"));
  }
  if (game === "tower") document.querySelector("#tower-cashout").addEventListener("click", () => void submitTowerAction("cashout"));
  if (game === "tower") document.querySelector("#tower-random").addEventListener("click", () => void revealTowerTile(Math.floor(Math.random() * 2)));
  if (game === "slots") syncSlotMeters();
  if (game === "limbo") syncLimboGate();
  if (game === "roulette" || game === "slots") void loadPersonalBets(game);
  document.querySelector("#game-rules").textContent = games[game].rules;
}

/* Закрытая клетка мин: состояние читается по рамке и aria-label, без декоративных символов. */
function renderCoveredMineCell(cell) {
  cell.replaceChildren();
}

function minesMultiplierForLadder(mineCount, safePicks, boardSize) {
  let probability = 1;
  for (let pick = 0; pick < safePicks; pick += 1) {
    probability *= (boardSize - mineCount - pick) / (boardSize - pick);
  }
  return Math.floor((0.97 / probability) * 100) / 100;
}

function formatMinesCoins(value) {
  return value.toLocaleString("ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function renderMinesActivity(items, error = null) {
  const list = document.querySelector("#mines-activity-list");
  if (!list) return;
  const count = document.querySelector("#mines-activity-count");
  list.replaceChildren();

  if (error) {
    count.textContent = "!";
    const message = document.createElement("li");
    message.className = "mines-activity-empty is-error";
    message.textContent = `Не удалось обновить трансляцию: ${error.message}`;
    list.append(message);
    return;
  }
  if (items === null) {
    count.textContent = "…";
    const message = document.createElement("li");
    message.className = "mines-activity-empty";
    message.textContent = t("Загружаем ставки и результаты…", "Loading stakes and results…");
    list.append(message);
    return;
  }
  count.textContent = String(items.length);
  if (!items.length) {
    const message = document.createElement("li");
    message.className = "mines-activity-empty";
    message.textContent = t("Пока нет ставок других игроков. Новые раунды появятся здесь автоматически.", "No stakes from other players yet. New rounds will appear here automatically.");
    list.append(message);
    return;
  }

  const statusLabels = { active: "В ИГРЕ", mine: "МИНА", won: "ВЫИГРЫШ", cashed_out: "ЗАБРАЛ" };
  for (const item of items) {
    const row = document.createElement("li");
    row.className = `mines-activity-item ${item.status === "active" ? "is-active" : item.status === "mine" ? "is-loss" : "is-result"}`;

    const heading = document.createElement("div");
    heading.className = "mines-activity-player";
    const nickname = document.createElement("strong");
    nickname.textContent = item.nickname || "Игрок";
    const status = document.createElement("span");
    status.textContent = statusLabels[item.status] || "РАУНД";
    heading.append(nickname, status);

    const wagerLine = document.createElement("div");
    wagerLine.className = "mines-activity-wager";
    const mineLabel = item.mineCount === 1 ? "мина" : item.mineCount < 5 ? "мины" : "мин";
    wagerLine.textContent = `Ставка ${formatMinesCoins(item.wager)}, ${item.mineCount} ${mineLabel}`;

    const resultLine = document.createElement("div");
    resultLine.className = "mines-activity-result";
    const progress = document.createElement("span");
    if (item.status === "active") {
      progress.textContent = item.safePicks
        ? `Ход ${item.safePicks}, ${formatMultiplierText(item.multiplier)}`
        : "Ожидает первый выбор";
    } else if (item.status === "mine") {
      progress.textContent = `Мина на ходе ${item.safePicks + 1}`;
    } else if (item.status === "won") {
      progress.textContent = `Поле пройдено, ${formatMultiplierText(item.multiplier)}`;
    } else {
      progress.textContent = `Забрал на ${formatMultiplierText(item.multiplier)}`;
    }

    const amount = document.createElement("strong");
    const amountCaption = document.createElement("small");
    if (item.status === "active" && item.safePicks > 0) {
      amount.textContent = formatMinesCoins(item.payout);
      amountCaption.textContent = t("ПОТЕНЦИАЛ", "POTENTIAL");
    } else if (item.status === "active") {
      amount.textContent = "—";
      amountCaption.textContent = t("В ИГРЕ", "IN PLAY");
    } else if (item.status === "mine") {
      amount.textContent = `−${formatMinesCoins(item.wager)}`;
      amountCaption.textContent = t("ПРОИГРАНО", "LOST");
    } else {
      amount.textContent = formatMinesCoins(item.payout);
      amountCaption.textContent = t("ВЫПЛАТА", "PAYOUT");
    }
    const payout = document.createElement("div");
    payout.className = "mines-activity-payout";
    payout.append(amount, amountCaption);
    resultLine.append(progress, payout);

    const time = document.createElement("time");
    if (typeof item.timestamp === "string" && Number.isFinite(Date.parse(item.timestamp))) {
      time.dateTime = item.timestamp;
      time.textContent = new Date(item.timestamp).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
    }

    row.append(heading, wagerLine, resultLine, time);
    list.append(row);
  }
}

function renderMinesLadder(round) {
  const stepsList = document.querySelector("#mines-ladder-steps");
  if (!stepsList) return;

  const boardSize = round?.boardSize ?? MINES_BOARD_SIZE;
  const mineCount = round?.mineCount ?? Number(selectedOption);
  const wager = round?.wager ?? Number(wagerInput.value);
  const maxSteps = boardSize - mineCount;
  const safeSteps = round
    ? Math.max(0, round.opened.length - (round.status === "lost" ? 1 : 0))
    : 0;
  const failedStep = round?.status === "lost" ? round.opened.length : 0;
  const validWager = Number.isFinite(wager)
    && wager >= MIN_WAGER
    && wager <= MAX_WAGER
    && Math.abs(wager * 100 - Math.round(wager * 100)) < 1e-8;
  const amountFor = (multiplier) => validWager
    ? formatMinesCoins(Math.round(wager * multiplier * 100) / 100)
    : "—";
  const mineLabel = mineCount === 1 ? "мина" : mineCount < 5 ? "мины" : "мин";
  const currentMultiplier = round?.multiplier ?? 1;

  document.querySelector("#mines-ladder-setup").textContent = validWager
    ? `Ставка ${formatMinesCoins(wager)}, ${mineCount} ${mineLabel}`
    : `${mineCount} ${mineLabel}, укажи ставку`;
  document.querySelector("#mines-ladder-multiplier").textContent = formatMultiplierText(currentMultiplier);
  stepsList.replaceChildren();

  for (let step = 1; step <= maxSteps; step += 1) {
    const multiplier = minesMultiplierForLadder(mineCount, step, boardSize);
    const row = document.createElement("li");
    row.className = "mines-ladder-step";
    if (step <= safeSteps) row.classList.add("is-safe");
    else if (step === failedStep) row.classList.add("is-lost");
    else if ((!round && step === 1) || (round?.status === "active" && step === safeSteps + 1)) {
      row.classList.add("is-current");
    }

    const stepNumber = document.createElement("span");
    stepNumber.className = "mines-ladder-step-number";
    stepNumber.textContent = String(step).padStart(2, "0");

    const multiplierLabel = document.createElement("span");
    multiplierLabel.className = "mines-ladder-step-multiplier";
    multiplierLabel.textContent = formatMultiplierText(multiplier);

    const payoutLabel = document.createElement("strong");
    payoutLabel.className = "mines-ladder-step-payout";
    payoutLabel.textContent = step === failedStep ? "0,00" : amountFor(multiplier);

    row.append(stepNumber, multiplierLabel, payoutLabel);
    stepsList.append(row);
  }

  if (round?.status === "active" || round?.status === "lost") {
    const highlightedStep = stepsList.querySelector(round.status === "lost" ? ".is-lost" : ".is-current");
    highlightedStep?.scrollIntoView({ block: "nearest" });
  }

  const note = document.querySelector("#mines-ladder-note");
  if (!validWager) {
    note.textContent = t("Введи корректную ставку, чтобы увидеть возможные выплаты.", "Enter a valid stake to see possible payouts.");
  } else if (round?.status === "lost") {
    note.textContent = `Мина на ходе ${failedStep} — ставка проиграна.`;
  } else if (round?.status === "cashed_out") {
    note.textContent = `Выплата зафиксирована: ${amountFor(currentMultiplier)} монет.`;
  } else if (round?.status === "won") {
    note.textContent = `Все безопасные клетки открыты, выплата ${amountFor(currentMultiplier)} монет.`;
  } else {
    const nextStep = safeSteps + 1;
    const nextMultiplier = minesMultiplierForLadder(mineCount, nextStep, boardSize);
    note.textContent = `Ход ${nextStep}: ${amountFor(nextMultiplier)} монет при безопасном открытии.`;
  }
}

function minesLadderRoundForPreview() {
  return activeMinesRound?.status === "active" ? activeMinesRound : null;
}

/* Позиция шарика на орбите. Финальный rotate(-angle) гасит поворот самого
   элемента: блик и тень шарика остаются ориентированы по экрану, а не
   крутятся вместе с орбитой. */
function rouletteBallTransform(angleDeg, radiusPx, lift = 0) {
  const scale = 1 + 0.12 * lift;
  return `rotate(${angleDeg.toFixed(2)}deg) translateY(${(-radiusPx).toFixed(2)}px) `
    + `rotate(${(-angleDeg).toFixed(2)}deg) scale(${scale.toFixed(3)})`;
}

/* Ширина колеса без учёта поворота: getBoundingClientRect() у повёрнутого
   квадрата возвращает габарит повёрнутой фигуры (до +41% к стороне),
   поэтому меряем невращающийся контейнер .rl-wheel-wrap. */
function rouletteWheelWidth(wheel) {
  if (!wheel) return 0;
  const wrap = wheel.closest(".rl-wheel-wrap");
  const rect = wrap ? wrap.getBoundingClientRect() : null;
  if (rect) return Math.min(rect.width, rect.height) || rect.width || 0;
  return wheel.offsetWidth || 0;
}

/* Геометрия шарика: радиусы дорожки и ячеек считаются от реального
   внутреннего радиуса колеса (с учётом борта и размера шарика), поэтому
   шарик физически не может выйти за границы круглого стола. */
function rouletteBallMetrics() {
  const wheel = document.querySelector("#roulette-wheel");
  const ball = document.querySelector("#roulette-ball");
  if (!wheel || !ball) return null;
  const width = rouletteWheelWidth(wheel) || 300;
  const border = parseFloat(getComputedStyle(wheel).borderTopWidth) || 0;
  const ballSize = ball.offsetWidth || Math.max(10, Math.min(15, width * 0.048));
  const ballHalf = ballSize / 2;
  const innerRadius = Math.max(0, width / 2 - border);
  /* запас под лёгкое увеличение шарика на подскоке (scale до 1.12) */
  const trackRadius = Math.max(0, innerRadius - ballHalf * 1.16 - 1);
  const pocketSize = Math.max(12, Math.min(18, width * 0.058));
  const pocketCenter = width * 0.385;
  const preferRest = pocketCenter + pocketSize * 0.3;
  const restRadius = Math.max(0, Math.min(preferRest, trackRadius - Math.max(width * 0.03, 4)));
  return {
    width,
    ballHalf,
    trackRadius: Math.max(restRadius, trackRadius),
    restRadius,
  };
}

function layoutRouletteWheel() {
  const wheel = document.querySelector("#roulette-wheel");
  const pockets = document.querySelector("#roulette-pockets");
  if (!wheel || !pockets) return;
  const width = rouletteWheelWidth(wheel) || 300;
  const step = 360 / rouletteWheelOrder.length;
  const radius = width * 0.385;
  const pocketSize = Math.max(12, Math.min(18, width * 0.058));
  pockets.querySelectorAll(".roulette-pocket").forEach((pocket) => {
    const labelAngle = (Number(pocket.dataset.index) + 0.5) * step;
    pocket.style.setProperty("--roulette-pocket-size", `${pocketSize}px`);
    pocket.style.transform = `rotate(${labelAngle}deg) translateY(-${radius}px) rotate(${-labelAngle}deg)`;
  });
  const ball = document.querySelector("#roulette-ball");
  if (!ball) return;
  const ballSize = Math.max(10, Math.min(15, width * 0.048));
  ball.style.setProperty("--rl-ball-size", `${ballSize}px`);
  const metrics = rouletteBallMetrics();
  if (!metrics) return;
  ball.style.setProperty("--rl-ball-radius", `${metrics.restRadius}px`);
  const stage = document.querySelector("#roulette-stage");
  if (stage && !stage.classList.contains("rl-spinning")) {
    const pocketIndex = rouletteLastOutcomeNumber === null
      ? -1
      : rouletteWheelOrder.indexOf(rouletteLastOutcomeNumber);
    /* до первого спина шарик лежит в зеро, после — в выпавшей ячейке */
    const restAngle = pocketIndex < 0
      ? 0.5 * step
      : (pocketIndex + 0.5) * step + rouletteWheelRotation + rouletteLastLandingOffset;
    ball.style.transition = "none";
    ball.style.setProperty("--rl-ball-lift", "0");
    ball.style.transform = rouletteBallTransform(restAngle, metrics.restRadius, 0);
    ball.style.removeProperty("transition");
  }
}

function renderRouletteHistory() {
  const wrap = document.querySelector("#roulette-history");
  if (!wrap) return;
  wrap.replaceChildren();
  if (!rouletteHistory.length) {
    const empty = document.createElement("span");
    empty.className = "rl-history-empty";
    empty.textContent = t("ПОКА ПУСТО", "EMPTY FOR NOW");
    wrap.append(empty);
    return;
  }
  rouletteHistory.forEach((item) => {
    const chip = document.createElement("span");
    chip.className = `rl-history-chip ${item.color}`;
    chip.textContent = String(item.number);
    wrap.append(chip);
  });
}

function pushRouletteHistory(number, color) {
  rouletteHistory.unshift({ number, color });
  if (rouletteHistory.length > 12) rouletteHistory.length = 12;
  renderRouletteHistory();
}

/* ── «Мои ставки»: личная история игрока ────────────────────
   Рулетка и слоты держат один и тот же виджет. Данные берутся из
   /api/history (только свои раунды, никакой онлайн-ленты), поэтому
   история переживает перезагрузку; свежий результат добавляется
   сразу после анимации, не дожидаясь ответа сервера. */
const PERSONAL_BETS_LIMIT = 24;
const personalBets = {
  roulette: { items: [], loaded: false, loading: false },
  slots: { items: [], loaded: false, loading: false },
};

function rouletteColorLabel(color) {
  if (color === "green") return t("ЗЕРО", "ZERO");
  if (color === "red") return t("КРАСНОЕ", "RED");
  return t("ЧЁРНОЕ", "BLACK");
}

function personalBetFromHistory(entry) {
  if (!entry || typeof entry.game !== "string") return null;
  const outcome = entry.outcome || {};
  const wager = Number(entry.wager) || 0;
  const payout = Number(entry.payout) || 0;
  const settledAt = typeof entry.settledAt === "string" ? entry.settledAt : null;
  if (entry.game === "roulette") {
    const number = Number(outcome.number);
    if (!Number.isInteger(number) || number < 0 || number > 36) return null;
    const color = outcome.color === "red" || outcome.color === "green" ? outcome.color : "black";
    return { number, color, wager, payout, settledAt };
  }
  if (entry.game === "slots") {
    const reels = Array.isArray(outcome.reels) ? outcome.reels.map(String).slice(0, 3) : [];
    if (reels.length !== 3) return null;
    return { reels, wager, payout, settledAt };
  }
  return null;
}

function personalBetVerdict(net) {
  if (net > 0) return t("ЗАШЛА", "WON");
  if (net < 0) return t("НЕ ЗАШЛА", "LOST");
  return t("ВОЗВРАТ", "PUSH");
}

function personalBetRow(game, item) {
  const net = Number(item.payout) - Number(item.wager);
  const row = document.createElement("li");
  row.className = `pb-row ${net > 0 ? "is-win" : net < 0 ? "is-loss" : "is-even"}`;
  const badge = document.createElement("span");
  badge.className = "pb-badge";
  if (game === "roulette") {
    badge.classList.add(item.color);
    badge.textContent = String(item.number);
    badge.title = rouletteColorLabel(item.color);
  } else {
    badge.classList.add("pb-badge-reels");
    badge.textContent = item.reels.join("");
    badge.title = item.reels.join(" ");
  }
  const meta = document.createElement("span");
  meta.className = "pb-meta";
  const stake = document.createElement("b");
  stake.textContent = `${personalBetAmount(item.wager)} → ${personalBetAmount(item.payout)}`;
  const note = document.createElement("small");
  const when = item.settledAt ? `, ${relativeTime(item.settledAt)}` : "";
  note.textContent = game === "roulette"
    ? `${rouletteColorLabel(item.color)}, ${personalBetVerdict(net)}${when}`
    : `${personalBetVerdict(net)}${when}`;
  meta.append(stake, note);
  const delta = document.createElement("span");
  delta.className = "pb-delta";
  delta.textContent = `${net > 0 ? "+" : net < 0 ? "−" : ""}${personalBetAmount(Math.abs(net))}`;
  row.append(badge, meta, delta);
  return row;
}

function renderPersonalBets(game) {
  const state = personalBets[game];
  const list = document.querySelector(`#personal-bets-${game}`);
  if (!state || !list) return;
  const counter = document.querySelector(`#personal-bets-${game}-count`);
  if (counter) counter.textContent = String(state.items.length).padStart(2, "0");
  list.replaceChildren();
  if (state.items.length === 0) {
    const empty = document.createElement("li");
    empty.className = "pb-empty";
    empty.textContent = account
      ? (game === "roulette"
        ? t("Крути колесо — ставка появится здесь", "Spin the wheel: your bet lands here")
        : t("Запусти барабаны — спин появится здесь", "Start the reels: your spin lands here"))
      : t("Войди, чтобы видеть свои ставки", "Sign in to see your bets");
    list.append(empty);
    return;
  }
  for (const item of state.items) list.append(personalBetRow(game, item));
}


function personalBetAmount(value) {
  const number = Number(value) || 0;
  return formatNumber(number, Number.isInteger(number) ? 0 : 2);
}


async function loadPersonalBets(game, { force = false } = {}) {
  const state = personalBets[game];
  if (!state) return;
  if (!account) {
    state.items = [];
    state.loaded = false;
    renderPersonalBets(game);
    return;
  }
  if (state.loading || (state.loaded && !force)) {
    renderPersonalBets(game);
    return;
  }
  state.loading = true;
  try {
    const page = await apiGet("/api/history?limit=50");
    state.items = (Array.isArray(page.items) ? page.items : [])
      .filter((entry) => entry?.game === game)
      .map(personalBetFromHistory)
      .filter(Boolean)
      .slice(0, PERSONAL_BETS_LIMIT);
    state.loaded = true;
  } catch {
    /* Виджет не критичен для игры: показываем то, что уже есть. */
  } finally {
    state.loading = false;
    renderPersonalBets(game);
  }
}

function pushPersonalBet(game, { outcome, wager, payout }) {
  const state = personalBets[game];
  if (!state || !outcome) return;
  const settledAt = new Date().toISOString();
  let item = null;
  if (game === "roulette") {
    const number = Number(outcome.number);
    if (Number.isInteger(number)) {
      item = {
        number,
        color: outcome.color === "red" || outcome.color === "green" ? outcome.color : "black",
        wager: Number(wager) || 0,
        payout: Number(payout) || 0,
        settledAt,
      };
    }
  } else if (game === "slots" && Array.isArray(outcome.reels) && outcome.reels.length === 3) {
    item = {
      reels: outcome.reels.map(String),
      wager: Number(wager) || 0,
      payout: Number(payout) || 0,
      settledAt,
    };
  }
  if (!item) return;
  state.items = [item, ...state.items].slice(0, PERSONAL_BETS_LIMIT);
  state.loaded = true;
  renderPersonalBets(game);
}

function resetPersonalBets() {
  for (const game of Object.keys(personalBets)) {
    personalBets[game].items = [];
    personalBets[game].loaded = false;
    renderPersonalBets(game);
  }
}


function buildRouletteWheel() {
  const pockets = document.querySelector("#roulette-pockets");
  const wheel = document.querySelector("#roulette-wheel");
  if (!pockets || !wheel) return;
  const ring = document.querySelector("#roulette-ring") || wheel;
  const step = 360 / rouletteWheelOrder.length;
  const redNumbers = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
  const colors = rouletteWheelOrder.map((number) => number === 0 ? "#318263" : redNumbers.has(number) ? "#9b3148" : "#20232f");
  ring.style.background = `conic-gradient(${colors.map((color, index) => (
    `${color} ${index * step}deg ${(index + 1) * step}deg`
  )).join(",")})`;
  pockets.replaceChildren();
  for (const [index, number] of rouletteWheelOrder.entries()) {
    const pocket = document.createElement("span");
    pocket.className = `roulette-pocket ${number === 0 ? "zero" : redNumbers.has(number) ? "red" : "black"}`;
    pocket.dataset.index = String(index);
    pocket.textContent = String(number);
    pockets.append(pocket);
  }
  rouletteWheelRotation = 0;
  rouletteLastOutcomeNumber = null;
  rouletteLastLandingOffset = 0;
  layoutRouletteWheel();
  if (!buildRouletteWheel.resizeBound) {
    buildRouletteWheel.resizeBound = true;
    let resizeTimer = 0;
    window.addEventListener("resize", () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(layoutRouletteWheel, 120);
    });
  }
  renderRouletteHistory();
}


function buildMinesBoard() {
  const grid = document.querySelector("#mines-grid");
  if (!grid) return;
  grid.replaceChildren();
  for (let index = 0; index < MINES_MAX_SUPPORTED_BOARD_SIZE; index += 1) {
    const cell = document.createElement("button");
    cell.type = "button";
    cell.className = "mine-cell";
    if (index >= MINES_BOARD_SIZE) cell.style.display = "none";
    cell.dataset.index = String(index);
    cell.setAttribute("aria-label", `Клетка ${index + 1}`);
    cell.disabled = true;
    renderCoveredMineCell(cell);
    cell.addEventListener("click", () => void revealMinesCell(index));
    grid.append(cell);
  }
  document.querySelector("#mines-cashout").addEventListener("click", () => void cashOutMinesRound());
  document.querySelector("#mines-random").addEventListener("click", () => {
    const unopened = [...grid.children].filter((cell) => !cell.disabled).map((cell) => Number(cell.dataset.index));
    if (unopened.length) void revealMinesCell(unopened[Math.floor(Math.random() * unopened.length)]);
  });
}

function renderMinesRound(round) {
  activeMinesRound = round;
  const grid = document.querySelector("#mines-grid");
  if (!grid) return;
  const opened = new Set(round?.opened || []);
  const mines = new Set(round?.mineIndexes || []);
  const boardSize = round?.boardSize ?? MINES_BOARD_SIZE;
  const columns = boardSize === MINES_MAX_SUPPORTED_BOARD_SIZE ? 9 : MINES_BOARD_COLUMNS;
  grid.style.gridTemplateColumns = `repeat(${columns}, minmax(0, 1fr))`;
  grid.style.gridTemplateRows = `repeat(${boardSize / columns}, minmax(0, 1fr))`;
  grid.style.aspectRatio = `${columns} / ${boardSize / columns}`;
  grid.setAttribute("aria-label", `Поле мин ${boardSize / columns} на ${columns}`);
  for (const [index, cell] of [...grid.children].entries()) {
    cell.className = "mine-cell";
    cell.style.display = index < boardSize ? "" : "none";
    cell.setAttribute("aria-label", `Клетка ${index + 1}`);
    if (opened.has(index)) {
      if (mines.has(index)) {
        cell.classList.add("mine-hit");
        cell.textContent = "✕";
        cell.setAttribute("aria-label", `Мина на клетке ${index + 1}`);
      } else {
        cell.classList.add("mine-safe");
        cell.textContent = "✓";
        cell.setAttribute("aria-label", `Безопасная клетка ${index + 1}`);
      }
    } else if (round?.status === "lost" && mines.has(index)) {
      cell.classList.add("mine-shown");
      cell.textContent = "✕";
      cell.setAttribute("aria-label", `Мина на клетке ${index + 1}`);
    } else {
      renderCoveredMineCell(cell);
    }
    cell.disabled = index >= boardSize || !round || round.status !== "active" || minesActionPending || opened.has(index);
  }
  const openedLabel = document.querySelector("#mines-opened");
  const multiplierLabel = document.querySelector("#mines-multiplier");
  const cashout = document.querySelector("#mines-cashout");
  const randomPick = document.querySelector("#mines-random");
  openedLabel.textContent = `${round?.opened.length || 0}/${boardSize} КЛЕТОК`;
  multiplierLabel.textContent = formatMultiplierText(round?.multiplier ?? 1);
  const canCashout = round?.status === "active" && round.opened.length > 0 && !minesActionPending;
  randomPick.disabled = round?.status !== "active" || minesActionPending || round.opened.length >= boardSize - round.mineCount;
  cashout.disabled = !canCashout;
  cashout.textContent = canCashout
    ? `Забрать ${coinsText(round.wager * round.multiplier)}`
    : round?.status === "active"
      ? "Открой безопасную клетку"
      : "Выбери клетки и забери выплату";
  if (activeGame === "mines") {
    playButton.disabled = round?.status === "active" || minesActionPending || Boolean(account && account.coins < MIN_WAGER);
    playButton.innerHTML = round?.status === "active" ? "Раунд уже идёт" : `${games.mines.action} ${iconMarkup("go")}`;
    document.querySelector("#bet").disabled = round?.status === "active" || minesActionPending;
    setBetControlsDisabled(round?.status === "active" || minesActionPending);
    document.querySelector("#mine-count").disabled = round?.status === "active" || minesActionPending;
    optionsContainer.querySelectorAll("button").forEach((button) => {
      button.disabled = round?.status === "active" || minesActionPending;
    });
  }
  renderMinesLadder(round);
}

async function loadMinesState() {
  if (!account || activeGame !== "mines") return;
  try {
    const response = await apiGet("/api/mines/state");
    renderMinesRound(response.round);
  } catch (error) {
    showMessage(`${t("Не удалось загрузить раунд Мин", "Failed to load the Mines round")}: ${error.message}`, "message-warning");
  }
}

async function loadMinesActivity() {
  if (activeGame !== "mines" || minesActivityPending) return;
  minesActivityPending = true;
  try {
    const response = await apiGet("/api/mines/activity");
    if (!Array.isArray(response.items)) throw new Error("Сервер вернул некорректную трансляцию.");
    if (activeGame === "mines") renderMinesActivity(response.items);
  } catch (error) {
    if (activeGame === "mines") renderMinesActivity([], error);
  } finally {
    minesActivityPending = false;
  }
}

function startMinesActivityPolling() {
  if (minesActivityTimer) clearInterval(minesActivityTimer);
  renderMinesActivity(null);
  void loadMinesActivity();
  minesActivityTimer = setInterval(() => void loadMinesActivity(), MINES_ACTIVITY_POLL_MS);
}

async function startMinesRound() {
  if (!account) {
    openAuth("register");
    showMessage(t("Войди, чтобы использовать игровой баланс.", "Sign in to use the game balance."), "message-warning");
    return;
  }
  const wager = Number(document.querySelector("#bet").value);
  if (wagerProblem(wager)) {
    showMessage(wagerProblem(wager), "message-warning");
    return;
  }
  minesActionPending = true;
  renderMinesRound(activeMinesRound);
  try {
    const response = await apiRequest("/api/mines/start", { wager, mineCount: selectedOption });
    updateAccount(response.account, { holdBalance: true });
    if (activeGame === "mines") {
      renderMinesRound(response.round);
      showMessage(t("Раунд начался. Выбирай клетки сам и забирай выплату после безопасного хода.", "The round has started. Open cells yourself and cash out after a safe step."));
    }
  } catch (error) {
    if (activeGame === "mines") showMessage(error.message, "message-warning");
  } finally {
    minesActionPending = false;
    if (activeGame === "mines") renderMinesRound(activeMinesRound);
  }
}

async function submitMinesAction(endpoint, payload) {
  if (minesActionPending || activeMinesRound?.status !== "active") return;
  minesActionPending = true;
  renderMinesRound(activeMinesRound);
  try {
    const response = await apiRequest(endpoint, payload);
    /* Пока раунд жив, баланс в шапке не двигаем: списание ставки и выплата
       проявляются одним плавным шагом на исходе. */
    updateAccount(response.account, { holdBalance: response.round.status === "active" });
    if (response.round.status === "active") {
      renderMinesRound(response.round);
      showMessage(response.message);
    } else {
      renderMinesRound(response.round);
      const state = response.result === "mine" ? "message-loss" : "message-win";
      showMessage(response.message, state);
      addRecent("mines", response.round.wager, response.payout, response.message);
    }
  } catch (error) {
    if (activeGame === "mines") showMessage(error.message, "message-warning");
  } finally {
    minesActionPending = false;
    if (activeGame === "mines") renderMinesRound(activeMinesRound);
  }
}

function revealMinesCell(index) {
  return submitMinesAction("/api/mines/reveal", { index });
}

function cashOutMinesRound() {
  return submitMinesAction("/api/mines/cashout", {});
}

function renderTowerRound(round) {
  activeTowerRound = round;
  const grid = document.querySelector("#tower-grid");
  if (!grid) return;
  const opened = new Map((round?.opened || []).map((entry) => [entry.floor, entry.tile]));
  for (const row of grid.children) {
    const floor = Number(row.dataset.floor);
    const tiles = row.querySelector(".tower-tiles");
    if (!tiles) continue;
    for (const [tileIndex, tile] of [...tiles.children].entries()) {
      tile.className = "tower-tile";
      tile.textContent = "";
      const selected = opened.get(floor) === tileIndex;
      const failed = round?.failedTile?.floor === floor && round.failedTile.tile === tileIndex;
      tile.setAttribute("aria-label", `Этаж ${floor + 1}, плитка ${tileIndex + 1}`);
      tile.setAttribute("aria-pressed", String(selected || failed));
      if (selected) {
        tile.classList.add("tower-safe");
        tile.textContent = "✓";
        tile.setAttribute("aria-label", `Этаж ${floor + 1}, плитка ${tileIndex + 1}, безопасно`);
      } else if (failed) {
        tile.classList.add("tower-trap");
        tile.textContent = "✕";
        tile.setAttribute("aria-label", `Этаж ${floor + 1}, ловушка на плитке ${tileIndex + 1}`);
      }
      tile.disabled = round?.status !== "active"
        || floor !== round.currentFloor
        || towerActionPending
        || selected
        || failed;
    }
    row.classList.toggle("tower-current-floor", round?.status === "active" && floor === round.currentFloor);
    row.classList.toggle("tower-passed", round != null && floor < round.currentFloor);
    row.classList.toggle("tower-failed-floor", Boolean(round?.failedTile && floor === round.failedTile.floor));
  }
  const ladder = document.querySelector("#tower-ladder");
  if (ladder) {
    for (const step of ladder.children) {
      const floor = Number(step.dataset.floor);
      step.classList.toggle("is-current", round?.status === "active" && floor === round.currentFloor);
      step.classList.toggle("is-passed", round != null && floor < round.currentFloor);
      step.classList.toggle("is-lost", Boolean(round?.failedTile && floor === round.failedTile.floor));
      step.classList.toggle("is-top", round != null && round.currentFloor >= 8 && floor === 7);
    }
  }
  document.querySelector("#tower-level").textContent = round
    ? `ЭТАЖ ${Math.min(round.currentFloor + 1, 8)} ИЗ 8, ПРОЙДЕНО ${round.currentFloor}`
    : "ВЫБЕРИ ОДНУ ИЗ ДВУХ ПЛИТОК";
  document.querySelector("#tower-multiplier").textContent = formatMultiplierText(round?.multiplier ?? 1);
  const randomPick = document.querySelector("#tower-random");
  randomPick.disabled = round?.status !== "active" || towerActionPending || round.currentFloor >= 8;
  document.querySelector("#tower-status").textContent = round?.status === "active"
    ? round.currentFloor === 8
      ? "Ты на вершине — забери выплату."
      : round.currentFloor > 0
        ? "Этаж пройден. Выбирай следующую плитку или забери выигрыш."
        : "Раунд начат. Выбери плитку на первом этаже."
    : round?.status === "lost"
      ? "Ловушка! Раунд завершён."
      : round?.status === "cashed_out"
        ? "Выплата забрана."
        : "Начни раунд и сам выбирай плитку на каждом этаже.";
  const cashout = document.querySelector("#tower-cashout");
  const canCashout = round?.status === "active" && round.currentFloor > 0 && !towerActionPending;
  cashout.disabled = !canCashout;
  cashout.textContent = canCashout
    ? `Забрать ${coinsText(round.wager * round.multiplier)}`
    : "Сначала открой безопасную плитку";
  if (activeGame === "tower") {
    playButton.disabled = round?.status === "active" || towerActionPending || Boolean(account && account.coins < MIN_WAGER);
    playButton.innerHTML = round?.status === "active" ? "Раунд идёт" : `${games.tower.action} ${iconMarkup("go")}`;
    document.querySelector("#bet").disabled = round?.status === "active" || towerActionPending;
    setBetControlsDisabled(round?.status === "active" || towerActionPending);
  }
}

async function loadTowerState() {
  if (!account || activeGame !== "tower") return;
  try {
    const response = await apiGet("/api/tower/state");
    renderTowerRound(response.round);
  } catch (error) {
    showMessage(`${t("Не удалось загрузить раунд Башни", "Failed to load the Tower round")}: ${error.message}`, "message-warning");
  }
}

async function startTowerRound() {
  if (!account) {
    openAuth("register");
    showMessage(t("Войди, чтобы использовать игровой баланс.", "Sign in to use the game balance."), "message-warning");
    return;
  }
  const wager = Number(document.querySelector("#bet").value);
  if (wagerProblem(wager)) {
    showMessage(wagerProblem(wager), "message-warning");
    return;
  }
  towerActionPending = true;
  renderTowerRound(activeTowerRound);
  try {
    const response = await apiRequest("/api/tower/start", { wager });
    updateAccount(response.account, { holdBalance: true });
    renderTowerRound(response.round);
    showMessage(t("Раунд начался. Выбирай плитку сам — остановиться и забрать выплату можно после безопасного хода.", "The round has started. Pick a tile yourself. You can stop and take the payout after a safe step."));
  } catch (error) {
    showMessage(error.message, "message-warning");
  } finally {
    towerActionPending = false;
    renderTowerRound(activeTowerRound);
  }
}

async function submitTowerAction(action, tile) {
  if (towerActionPending || activeTowerRound?.status !== "active") return;
  towerActionPending = true;
  renderTowerRound(activeTowerRound);
  try {
    const response = await apiRequest(`/api/tower/${action}`, action === "reveal" ? { tile } : {});
    updateAccount(response.account, { holdBalance: response.round.status === "active" });
    renderTowerRound(response.round);
    showMessage(response.message, response.result === "trap" ? "message-loss" : response.payout > 0 ? "message-win" : "");
    if (response.round.status !== "active") {
      addRecent("tower", response.round.wager, response.payout, response.message);
    }
  } catch (error) {
    showMessage(error.message, "message-warning");
  } finally {
    towerActionPending = false;
    renderTowerRound(activeTowerRound);
  }
}

function revealTowerTile(tile) {
  return submitTowerAction("reveal", tile);
}

/* ---------- Crash: общий онлайн-стол ----------
   Раунд ведёт сервер: окно ставок → полёт → краш → пауза.
   Клиент опрашивает /api/crash/state и показывает один и тот же
   полёт всем игрокам, даже если никто не поставил. */

async function loadCrashState() {
  /* Стол общий: полёт показываем и гостю, поэтому опрос не зависит
     от аккаунта — иначе без входа сцена замирала на «ЖДЁМ СТАРТ». */
  if (activeGame !== "crash") return;
  try {
    applyCrashState(await apiGet("/api/crash/state"));
  } catch (error) {
    if (account) {
      showMessage(`${t("Не удалось загрузить состояние Crash", "Failed to load the Crash state")}: ${error.message}`, "message-warning");
    }
  } finally {
    scheduleCrashPoll();
  }
}

function applyCrashState(response) {
  if (response.account) {
    /* Личная ставка в полёте или в очереди — держим цифру до исхода. */
    const betPending = Boolean(crashQueued || response.queued || crashPersonalBet());
    updateAccount(response.account, { holdBalance: !response.result && betPending });
  }
  if (response.table) crashTable = response.table;
  mergeCrashHistory(response.history);
  if (response.round !== undefined) activeCrashRound = response.round;
  if (response.queued !== undefined) crashQueued = response.queued || null;
  if (response.result) {
    activeCrashRound = null;
    showMessage(response.message, response.payout > 0 ? "message-win" : "message-loss");
    addRecent("crash", response.round?.wager ?? 0, response.payout ?? 0, response.message);
  }
  renderCrashStage();
}

function crashPollDelay() {
  /* Во время полёта множитель дорисовывается по локальному клоку,
     поэтому гостю (без ставки и без баланса) хватает редкого опроса. */
  if (!account) return 700;
  if (crashTable?.phase === "flying") return 350;
  if (crashTable?.phase === "waiting") return 900;
  return 600;
}

function scheduleCrashPoll(delay = crashPollDelay()) {
  if (crashPollTimer) clearTimeout(crashPollTimer);
  crashPollTimer = null;
  /* Полёт общий — опрос идёт и без входа в аккаунт. */
  if (activeGame !== "crash") return;
  crashPollTimer = setTimeout(() => void pollCrashTable(), delay);
}

async function pollCrashTable() {
  if (crashPollPending || activeGame !== "crash") return;
  crashPollPending = true;
  try {
    applyCrashState(await apiGet("/api/crash/state"));
  } catch {
    /* сеть моргнула — догоним следующим опросом */
  } finally {
    crashPollPending = false;
    if (activeGame === "crash") scheduleCrashPoll();
  }
}

function setCrashStatus(text) {
  const status = document.querySelector("#flight-status");
  if (status && status.textContent !== text) status.textContent = text;
}

function setCrashMultiplierText(text) {
  const multiplier = document.querySelector("#flight-multiplier");
  if (multiplier && multiplier.textContent !== text) multiplier.textContent = text;
}

function crashPersonalBet() {
  return activeCrashRound?.status === "active" ? activeCrashRound : null;
}

/* Лента коэффициентов копится без обрезки: сервер отдаёт окно
   последних раундов, а клиент запоминает всё, что видел за сессию,
   поэтому старые чипы не исчезают на глазах. */
function mergeCrashHistory(incoming) {
  if (!Array.isArray(incoming)) return;
  const known = new Map(crashHistory.map((entry) => [entry.index, entry]));
  for (const entry of incoming) {
    const index = Number(entry?.index);
    const value = Number(entry?.crashMultiplier);
    if (!Number.isInteger(index) || index < 1 || !Number.isFinite(value)) continue;
    known.set(index, { index, crashMultiplier: value, crashedAt: entry.crashedAt || null });
  }
  crashHistory = [...known.values()].sort((left, right) => left.index - right.index);
}

function bindCrashHistoryScroll(container) {
  if (container.dataset.scrollReady === "true") return;
  container.dataset.scrollReady = "true";
  container.dataset.fresh = "true";
  /* Колесо мыши по ленте листает её вбок — как в таймлайне. */
  container.addEventListener("wheel", (event) => {
    if (container.scrollWidth <= container.clientWidth) return;
    if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
    event.preventDefault();
    container.scrollLeft += event.deltaY;
  }, { passive: false });
}

function renderCrashHistory() {
  const container = document.querySelector("#crash-history");
  if (!container) return;
  bindCrashHistoryScroll(container);
  /* Поллинг идёт каждую секунду, а раунд закрывается раз в ~12 с:
     без этой проверки лента пересобиралась бы вхолостую. */
  const signature = crashHistory.length
    ? `${crashHistory.length}:${crashHistory[crashHistory.length - 1].index}`
    : "0";
  if (container.dataset.signature === signature) return;
  container.dataset.signature = signature;
  if (crashHistory.length === 0) {
    const empty = document.createElement("span");
    empty.className = "cf-history-empty";
    empty.textContent = t("История заполнится после первого краша", "History fills after the first crash");
    container.replaceChildren(empty);
    return;
  }
  /* Новые раунды дописываются справа: если игрок уже прокрутил
     ленту к свежим чипам, держим этот край на месте. */
  const pinnedToNewest = container.dataset.fresh === "true"
    || container.scrollWidth - container.scrollLeft - container.clientWidth < 32;
  container.replaceChildren(...crashHistory.map((entry) => {
    const value = Number(entry.crashMultiplier) || 1;
    const chip = document.createElement("span");
    chip.className = `cf-history-chip${value >= 10 ? " is-hot" : value < 2 ? " is-low" : ""}`;
    chip.textContent = formatMultiplierText(value);
    chip.title = `Раунд #${entry.index}${entry.crashedAt ? `, ${relativeTime(entry.crashedAt)}` : ""}`;
    return chip;
  }));
  container.dataset.fresh = "false";
  if (pinnedToNewest) container.scrollLeft = container.scrollWidth;
}
function renderCrashStage() {
  const stage = document.querySelector("#crash-stage");
  if (!stage) return;
  const table = crashTable;
  const phase = table?.phase || "waiting";
  const betting = phase === "waiting";
  const flying = phase === "flying";
  const crashed = phase === "crashed";
  const personalBet = crashPersonalBet();
  const betInFlight = Boolean(personalBet)
    && Number.isFinite(personalBet.startedAt)
    && Date.now() >= personalBet.startedAt;

  stage.classList.toggle("is-flying", flying);
  stage.classList.toggle("is-crashed", crashed);
  stage.classList.toggle("is-betting", betting);

  const badge = document.querySelector("#crash-phase-badge");
  if (badge) {
    badge.textContent = betting
    ? t("● ПРИЁМ СТАВОК", "● BETS OPEN")
    : flying ? t("▲ В ПОЛЁТЕ", "▲ IN FLIGHT") : t("✕ КРАШ", "✕ CRASHED");
  }
  if (activeGame === "crash" && Number.isInteger(table?.index)) {
    document.querySelector("#round-number").textContent = `РАУНД #${String(table.index).padStart(3, "0")}, ОНЛАЙН`;
  }

  if (crashScene.roundId !== (table?.id || null)) {
    crashScene.roundId = table?.id || null;
    crashScene.explosionAt = 0;
    crashScene.cashAt = 0;
    crashScene.particles = [];
    crashPeak = 1;
  }

  if (!table || betting) {
    crashScene.phase = "idle";
    crashScene.multiplier = 1;
    crashScene.liveMultiplier = 1;
    crashScene.cashAt = 0;
    crashClockSync = null;
    setCrashMultiplierText("1.00x");
    setCrashStatus(crashQueued || personalBet
      ? t("СТАВКА ПРИНЯТА, ЖДЁМ СТАРТ", "BET ACCEPTED, WAITING FOR START")
      : t("ПРИЁМ СТАВОК, ЖДЁМ СТАРТ", "BETS OPEN, WAITING FOR START"));
  } else if (flying) {
    crashScene.phase = "flying";
    crashScene.multiplier = table.currentMultiplier ?? 1;
    syncCrashFlightClock({ startedAt: table.flightStartAt, currentMultiplier: table.currentMultiplier ?? 1 });
    setCrashStatus(personalBet
      ? t("ПОЛЁТ ИДЁТ, ЗАБИРАЙ КОГДА ЗАХОЧЕШЬ", "IN FLIGHT, CASH OUT WHENEVER YOU WANT")
      : crashQueued
        ? t("СТАВКА НА СЛЕД. РАУНД ПРИНЯТА, ЖДЁМ КРАША", "NEXT-ROUND BET ACCEPTED, WAITING FOR CRASH")
        : t("ПОЛЁТ ИДЁТ, СТАВКА НА СЛЕД. РАУНД ОТКРЫТА", "IN FLIGHT, NEXT-ROUND BETTING IS OPEN"));
  } else {
    const result = table.crashMultiplier ?? table.currentMultiplier ?? 1;
    /* Взрыв считается строго один раз за раунд. Раньше explosionAt сбрасывался
       на каждом опросе состояния, из-за чего самолёт взрывался циклично всю паузу. */
    if (crashScene.phase !== "crashed") {
      crashScene.explosionAt = 0;
      crashScene.cashAt = 0;
      crashScene.particles = [];
    }
    crashScene.phase = "crashed";
    crashScene.multiplier = result;
    crashScene.liveMultiplier = result;
    crashClockSync = null;
    crashPeak = Math.max(crashPeak || 1, result);
    setCrashMultiplierText(formatMultiplierText(result));
    setCrashStatus(`КРАШ НА ${formatMultiplierText(result)}`);
  }

  const peak = document.querySelector("#crash-peak");
  if (peak) peak.textContent = formatMultiplierText(Math.max(1, crashPeak));
  renderCrashHistory();

  const players = document.querySelector("#crash-players");
  if (players) players.textContent = String(table?.players ?? 0);

  if (activeGame === "crash") {
    const lowBalance = Boolean(account && account.coins < MIN_WAGER);
    if (personalBet) {
      playButton.disabled = !betInFlight;
      playButton.textContent = betInFlight
        ? `Забрать ${formatMultiplierText(table?.currentMultiplier ?? 1)}`
        : "Ставка принята ✓";
    } else if (crashQueued) {
      playButton.disabled = false;
      playButton.textContent = `Отменить ставку ${formatNumber(crashQueued.wager || 0, Number.isInteger(crashQueued.wager) ? 0 : 2)} ✕`;
    } else if (betting) {
      playButton.disabled = lowBalance;
      playButton.innerHTML = `${games.crash.action} ${iconMarkup("go")}`;
    } else {
      playButton.disabled = lowBalance;
      playButton.innerHTML = `Ставка на след. раунд ${iconMarkup("go")}`;
    }
    const controlsLocked = Boolean(personalBet || crashQueued);
    document.querySelector("#bet").disabled = controlsLocked;
    setBetControlsDisabled(controlsLocked);
    document.querySelector("#auto-cashout-enabled").disabled = controlsLocked;
    document.querySelector("#multiplier-target").disabled = controlsLocked
      || !document.querySelector("#auto-cashout-enabled").checked;
  }

  animateCrashFlight();
}



function crashAccent(phase) {
  if (phase === "crashed") return { main: "#7f9096", soft: "rgba(127,144,150,0.5)" };
  if (phase === "cashed") return { main: "#6ee9d7", soft: "rgba(110,233,215,0.5)" };
  return { main: "#2ed3bd", soft: "rgba(46,180,170,0.5)" };
}

function crashFlightPoint(progress, w, h) {
  const padL = w * 0.02;
  const padR = w * 0.05;
  const padT = h * 0.1;
  const padB = h * 0.035;
  const plotW = Math.max(1, w - padL - padR);
  const plotH = Math.max(1, h - padT - padB);
  const p = Math.min(1, Math.max(0, progress));
  const lift = 0.45 * p + 0.55 * Math.pow(p, 1.55);
  const wave = Math.sin(p * Math.PI * 1.7) * plotH * 0.045 * p;
  return {
    x: padL + plotW * p,
    y: h - padB - plotH * lift + wave,
    ease: p,
  };
}

function crashEnsureCanvas(canvas) {
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth || 640;
  const h = canvas.clientHeight || 320;
  const tw = Math.round(w * dpr);
  const th = Math.round(h * dpr);
  if (canvas.width !== tw || canvas.height !== th) {
    canvas.width = tw;
    canvas.height = th;
  }
  return { dpr, w, h };
}

function crashStars(w, h) {
  if (crashScene.stars && crashScene.width === w && crashScene.height === h) return crashScene.stars;
  const count = Math.max(45, Math.round((w * h) / 9000));
  const stars = [];
  for (let i = 0; i < count; i += 1) {
    stars.push({
      x: Math.random(),
      y: Math.random() * 0.7,
      r: Math.random() * 1.6 + 0.4,
      phase: Math.random() * Math.PI * 2,
      color: Math.random() < 0.22 ? "#9adfd6" : "#dcf0ee",
    });
  }
  crashScene.stars = stars;
  crashScene.width = w;
  crashScene.height = h;
  return stars;
}

function drawCrashSky(ctx, w, h) {
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, "#171b1f");
  sky.addColorStop(0.42, "#1d2328");
  sky.addColorStop(0.7, "#1f3038");
  sky.addColorStop(0.86, "#20404a");
  sky.addColorStop(1, "#1a2228");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);
  const glow = ctx.createRadialGradient(w * 0.62, h * 0.72, 0, w * 0.62, h * 0.72, w * 0.6);
  glow.addColorStop(0, "rgba(46,180,170,0.22)");
  glow.addColorStop(1, "rgba(46,180,170,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);
}

function drawCrashStars(ctx, w, h, ts) {
  const stars = crashStars(w, h);
  for (const s of stars) {
    const tw = 0.55 + 0.45 * Math.sin(ts * 0.002 + s.phase);
    ctx.globalAlpha = Math.max(0.06, tw) * 0.95;
    ctx.fillStyle = s.color;
    ctx.beginPath();
    ctx.arc(s.x * w, s.y * h, s.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawCrashSun(ctx, w, h) {
  const cx = w * 0.74;
  const cy = h * 0.32;
  const r = Math.min(w, h) * 0.14;
  const glow = ctx.createRadialGradient(cx, cy, r * 0.2, cx, cy, r * 3.2);
  glow.addColorStop(0, "rgba(140,225,214,0.42)");
  glow.addColorStop(0.5, "rgba(46,180,170,0.16)");
  glow.addColorStop(1, "rgba(46,180,170,0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 3.2, 0, Math.PI * 2);
  ctx.fill();
  const disc = ctx.createLinearGradient(cx, cy - r, cx, cy + r);
  disc.addColorStop(0, "#d6f5ef");
  disc.addColorStop(0.55, "#79cfc4");
  disc.addColorStop(1, "#7f9096");
  ctx.fillStyle = disc;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  const cutStart = cy + r * 0.05;
  for (let i = 0; i < 6; i += 1) {
    const y = cutStart + i * (r * 0.16);
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = "#1d2328";
    ctx.fillRect(cx - r, y, r * 2, r * 0.06 + i * 0.6);
  }
  ctx.restore();
  ctx.globalAlpha = 1;
}

function drawCrashMountains(ctx, w, h, scroll, layer) {
  const base = h * (0.7 + layer * 0.06);
  const amp = h * (0.16 - layer * 0.05);
  const spd = layer === 0 ? 26 : 54;
  const off = scroll * spd;
  ctx.beginPath();
  ctx.moveTo(0, h);
  const step = Math.max(6, w / 60);
  for (let x = 0; x <= w + step; x += step) {
    const t = (x + off) / w;
    const n = Math.sin(t * 5.5 + layer * 2.1) * 0.5
      + Math.sin(t * 11 + layer) * 0.25
      + Math.sin(t * 2.3) * 0.25;
    const y = base - (0.5 + n * 0.5) * amp;
    ctx.lineTo(x, y);
  }
  ctx.lineTo(w + step, h);
  ctx.closePath();
  ctx.fillStyle = layer === 0 ? "rgba(26,32,38,0.85)" : "rgba(18,22,26,0.95)";
  ctx.fill();
  ctx.strokeStyle = layer === 0 ? "rgba(110,160,170,0.22)" : "rgba(70,110,120,0.16)";
  ctx.lineWidth = 1;
  ctx.stroke();
}

function drawCrashGrid(ctx, w, h, scroll) {
  const horizon = h * 0.7;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, horizon - 1, w, h - horizon + 1);
  ctx.clip();
  const floor = ctx.createLinearGradient(0, horizon, 0, h);
  floor.addColorStop(0, "rgba(30,52,58,0.55)");
  floor.addColorStop(1, "rgba(14,18,22,0.95)");
  ctx.fillStyle = floor;
  ctx.fillRect(0, horizon, w, h - horizon);
  const rows = 16;
  for (let i = 0; i < rows; i += 1) {
    const f = (i + (scroll % 1)) / rows;
    const y = horizon + Math.pow(f, 2.4) * (h - horizon);
    ctx.globalAlpha = 0.04 + f * 0.5;
    ctx.lineWidth = 1;
    ctx.strokeStyle = "rgba(70,200,185,0.45)";
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }
  const vx = w * 0.5;
  const spread = w * 0.9;
  ctx.globalAlpha = 0.28;
  ctx.strokeStyle = "rgba(111,233,255,0.35)";
  for (let i = -9; i <= 9; i += 1) {
    const bx = vx + i * (spread / 9);
    const tx = vx + i * 6;
    ctx.beginPath();
    ctx.moveTo(tx, horizon);
    ctx.lineTo(bx, h);
    ctx.stroke();
  }
  ctx.restore();
  ctx.globalAlpha = 1;
}

function drawCrashTrail(ctx, progress, w, h, accent, endPoint) {
  if (progress <= 0.001) return;
  const steps = Math.max(12, Math.round(progress * 150));
  const points = [];
  for (let i = 0; i <= steps; i += 1) {
    points.push(crashFlightPoint(progress * (i / steps), w, h));
  }
  const last = points[points.length - 1];
  if (endPoint && Math.hypot(endPoint.x - last.x, endPoint.y - last.y) > 0.75) {
    points.push({ x: endPoint.x, y: endPoint.y });
  }
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i += 1) ctx.lineTo(points[i].x, points[i].y);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.strokeStyle = accent.soft;
  ctx.globalAlpha = 0.14;
  ctx.lineWidth = 14;
  ctx.stroke();
  ctx.globalAlpha = 0.32;
  ctx.lineWidth = 7;
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.strokeStyle = accent.main;
  ctx.shadowColor = accent.main;
  ctx.shadowBlur = 16;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = "#ffffff";
  ctx.globalAlpha = 0.5;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.globalAlpha = 1;
}

function drawCrashPlane(ctx, x, y, angle, w, ts, accent, flying) {
  const s = Math.max(0.8, Math.min(1.5, w / 640));
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(s, s);
  const flick = flying ? 0.65 + 0.35 * Math.sin(ts * 0.04) : 0.4 + 0.2 * Math.sin(ts * 0.008);
  const flameLen = 20 + 12 * flick;
  const flame = ctx.createLinearGradient(-10, 0, -10 - flameLen, 0);
  flame.addColorStop(0, "rgba(215,252,247,0.95)");
  flame.addColorStop(0.4, accent.main);
  flame.addColorStop(1, "rgba(90,220,255,0)");
  ctx.fillStyle = flame;
  ctx.beginPath();
  ctx.moveTo(-9, -3.4);
  ctx.quadraticCurveTo(-10 - flameLen * 0.5, -2, -10 - flameLen, 0);
  ctx.quadraticCurveTo(-10 - flameLen * 0.5, 2, -9, 3.4);
  ctx.closePath();
  ctx.fill();
  ctx.shadowColor = accent.main;
  ctx.shadowBlur = 16;
  const body = ctx.createLinearGradient(0, -6, 0, 6);
  body.addColorStop(0, "#ffffff");
  body.addColorStop(0.5, "#dce8ea");
  body.addColorStop(1, "#9fb1b8");
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(22, 0);
  ctx.lineTo(8, -4.2);
  ctx.lineTo(-8, -4.6);
  ctx.lineTo(-11, -1.4);
  ctx.lineTo(-11, 1.4);
  ctx.lineTo(-8, 4.6);
  ctx.lineTo(8, 4.2);
  ctx.closePath();
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = "#c0d0d4";
  ctx.beginPath();
  ctx.moveTo(2, -3);
  ctx.lineTo(-9, -15);
  ctx.lineTo(-13, -15);
  ctx.lineTo(-5, -3);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(2, 3);
  ctx.lineTo(-9, 15);
  ctx.lineTo(-13, 15);
  ctx.lineTo(-5, 3);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#b3c4c9";
  ctx.beginPath();
  ctx.moveTo(-9, -2);
  ctx.lineTo(-15, -8);
  ctx.lineTo(-15, -2);
  ctx.closePath();
  ctx.fill();
  const cockpit = ctx.createLinearGradient(9, -3, 15, 3);
  cockpit.addColorStop(0, "#eaffff");
  cockpit.addColorStop(1, accent.main);
  ctx.fillStyle = cockpit;
  ctx.beginPath();
  ctx.ellipse(12.5, -0.4, 3.6, 1.9, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = accent.main;
  ctx.globalAlpha = 0.8;
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(20, 0);
  ctx.lineTo(8, -3.4);
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.restore();
}

function crashSpawnExplosion(x, y, accent) {
  crashScene.particles = [];
  for (let i = 0; i < 46; i += 1) {
    const a = Math.random() * Math.PI * 2;
    const sp = 40 + Math.random() * 210;
    crashScene.particles.push({
      x,
      y,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp,
      life: 0.5 + Math.random() * 0.7,
      age: 0,
      r: 1.5 + Math.random() * 3.5,
      color: Math.random() < 0.5 ? accent.main : (Math.random() < 0.5 ? "#7fe8d8" : "#ffffff"),
    });
  }
}

function drawCrashParticles(ctx, dt) {
  if (!crashScene.particles.length) return;
  for (const p of crashScene.particles) {
    p.age += dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 130 * dt;
    p.vx *= 0.98;
    const k = Math.max(0, 1 - p.age / p.life);
    if (k <= 0) continue;
    ctx.globalAlpha = k;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r * k, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  crashScene.particles = crashScene.particles.filter((p) => p.age < p.life);
}

function drawCrashVignette(ctx, w, h) {
  const v = ctx.createRadialGradient(w * 0.5, h * 0.45, Math.min(w, h) * 0.2, w * 0.5, h * 0.5, Math.max(w, h) * 0.75);
  v.addColorStop(0, "rgba(0,0,0,0)");
  v.addColorStop(1, "rgba(3,3,10,0.5)");
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, w, h);
}

/* ---------- живой таймер стола ----------
   Окно ставок → полёт → пауза до нового раунда. Отсчёт идёт по часам
   сервера и не даёт картинке «замирать» между раундами. */

function setCrashTimer(fraction) {
  const fill = document.querySelector("#crash-timer-fill");
  if (!fill) return;
  const width = `${(Math.min(1, Math.max(0, fraction)) * 100).toFixed(1)}%`;
  if (fill.style.width !== width) fill.style.width = width;
}

function updateCrashLiveUi(ts, flying, multiplier) {
  const stage = document.querySelector("#crash-stage");
  const table = crashTable;
  const now = Date.now();
  if (!table) {
    setCrashTimer(0);
    if (stage) stage.classList.remove("is-cashed");
    return;
  }
  if (crashScene.phase === "idle" && table.phase === "waiting") {
    const bettingEndsAt = Number.isFinite(table.bettingEndsAt) ? table.bettingEndsAt : now;
    const bettingStartsAt = Number.isFinite(table.bettingStartsAt) ? table.bettingStartsAt : bettingEndsAt;
    const left = Math.max(0, bettingEndsAt - now);
    const seconds = Math.ceil(left / 1000);
    const crashWaitLabel = crashQueued || crashPersonalBet()
      ? t("СТАВКА ПРИНЯТА", "BET ACCEPTED")
      : t("ПРИЁМ СТАВОК", "BETS OPEN");
    setCrashStatus(isEnglish() ? `${crashWaitLabel}, START IN ${seconds} S` : `${crashWaitLabel}, СТАРТ ЧЕРЕЗ ${seconds} С`);
    setCrashTimer(left / Math.max(1, bettingEndsAt - bettingStartsAt));
  } else if (flying) {
    setCrashTimer(1);
    if (crashPersonalBet()) {
      const label = `Забрать ${formatMultiplierText(multiplier || crashScene.liveMultiplier || 1)}`;
      if (playButton.disabled) playButton.disabled = false;
      if (playButton.textContent !== label) playButton.textContent = label;
    }
  } else if (crashScene.phase === "crashed") {
    const nextRoundAt = table.nextRoundAt;
    const crashedAt = table.crashedAt ? Date.parse(table.crashedAt) : Number.NaN;
    const left = Number.isFinite(nextRoundAt) ? Math.max(0, nextRoundAt - now) : 0;
    const span = Number.isFinite(nextRoundAt) && Number.isFinite(crashedAt)
      ? Math.max(1, nextRoundAt - crashedAt)
      : 1;
    const result = formatMultiplierText(crashScene.multiplier || 1);
    setCrashTimer(left / span);
    setCrashStatus(left > 0
      ? `КРАШ НА ${result}, НОВЫЙ РАУНД ЧЕРЕЗ ${Math.ceil(left / 1000)} С`
      : `КРАШ НА ${result}, НОВЫЙ РАУНД`);
  } else {
    setCrashTimer(1);
  }
  if (stage) {
    stage.classList.toggle("is-cashed", Boolean(crashScene.cashAt) && ts - crashScene.cashAt < 900);
  }
}

function renderCrashScene(canvas, ts) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const { dpr, w, h } = crashEnsureCanvas(canvas);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  const dt = crashScene.lastTs ? Math.min(0.05, Math.max(0, (ts - crashScene.lastTs) / 1000)) : 0.016;
  crashScene.lastTs = ts;

  const flying = crashScene.phase === "flying";
  let mult = crashScene.multiplier || 1;
  if (flying && crashClockSync) {
    const elapsed = crashClockSync.elapsed + (ts - crashClockSync.syncedAt);
    const computed = Math.max(1, Math.min(50, Math.floor(Math.exp(elapsed / 10000) * 100) / 100));
    mult = Math.max(computed, crashScene.liveMultiplier || 1);
    crashScene.liveMultiplier = mult;
    const ml = document.querySelector("#flight-multiplier");
    if (ml) ml.textContent = formatMultiplierText(mult);
    if (mult > crashPeak) {
      crashPeak = mult;
      const pk = document.querySelector("#crash-peak");
      if (pk) pk.textContent = formatMultiplierText(mult);
    }
  }

  const accent = crashAccent(crashScene.phase);
  updateCrashLiveUi(ts, flying, mult);
  const rawProgress = Math.min(1, Math.max(0, Math.log(Math.max(1, mult)) / Math.log(50)));
  const progress = Math.pow(rawProgress, 0.6);
  const speed = flying ? 1.4 + progress * 4 : 0.3;
  crashScene.scroll += dt * speed;

  drawCrashSky(ctx, w, h);
  drawCrashStars(ctx, w, h, ts);
  drawCrashSun(ctx, w, h);
  drawCrashMountains(ctx, w, h, crashScene.scroll, 0);
  drawCrashMountains(ctx, w, h, crashScene.scroll, 1);
  drawCrashGrid(ctx, w, h, crashScene.scroll);

  const head = crashFlightPoint(progress, w, h);
  const behind = crashFlightPoint(Math.max(0, progress - 0.02), w, h);
  const ahead = crashFlightPoint(Math.min(1, progress + 0.02), w, h);
  const angle = Math.atan2(ahead.y - behind.y, ahead.x - behind.x);
  let px = head.x;
  let py = head.y;
  if (crashScene.phase === "idle") py += Math.sin(ts * 0.003) * 3;

  drawCrashTrail(ctx, progress, w, h, accent, { x: px, y: py });

  if (crashScene.phase === "crashed" && !crashScene.explosionAt) {
    crashScene.explosionAt = ts;
    crashSpawnExplosion(head.x, head.y, accent);
  }

  let showPlane = true;
  if (crashScene.phase === "crashed") {
    showPlane = (ts - crashScene.explosionAt) / 700 < 0.16;
  }
  if (showPlane) {
    drawCrashPlane(ctx, px, py, angle, w, ts, accent, flying);
  }

  if (crashScene.cashAt) {
    const t = (ts - crashScene.cashAt) / 700;
    if (t >= 0 && t < 1) {
      ctx.globalAlpha = (1 - t) * 0.7;
      ctx.strokeStyle = accent.main;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(head.x, head.y, 10 + t * 44, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  drawCrashParticles(ctx, dt);

  if (crashScene.phase === "crashed" && crashScene.explosionAt) {
    const k = Math.max(0, 1 - (ts - crashScene.explosionAt) / 420);
    if (k > 0) {
      ctx.fillStyle = `rgba(255,80,100,${0.4 * k})`;
      ctx.fillRect(0, 0, w, h);
    }
  }
  if (crashScene.cashAt) {
    const k = Math.max(0, 1 - (ts - crashScene.cashAt) / 520);
    if (k > 0) {
      ctx.fillStyle = `rgba(90,240,180,${0.28 * k})`;
      ctx.fillRect(0, 0, w, h);
    }
  }

  drawCrashVignette(ctx, w, h);
}

function animateCrashFlight() {
  if (crashAnimationFrame !== null) return;
  const frame = (ts) => {
    const canvas = document.querySelector("#crash-canvas");
    if (!canvas || activeGame !== "crash") {
      crashAnimationFrame = null;
      crashScene.lastTs = 0;
      return;
    }
    renderCrashScene(canvas, ts);
    crashAnimationFrame = requestAnimationFrame(frame);
  };
  crashAnimationFrame = requestAnimationFrame(frame);
}

function stopCrashFlightAnimation() {
  if (crashAnimationFrame !== null) cancelAnimationFrame(crashAnimationFrame);
  crashAnimationFrame = null;
  crashScene.lastTs = 0;
}

function syncCrashFlightClock(round) {
  const now = performance.now();
  const elapsed = Math.log(Math.max(1, round.currentMultiplier ?? 1)) * 10_000;
  const sameRound = crashClockSync?.startedAt === round.startedAt;
  const predictedElapsed = sameRound
    ? crashClockSync.elapsed + now - crashClockSync.syncedAt
    : elapsed;
  crashClockSync = {
    startedAt: round.startedAt,
    elapsed: Math.max(elapsed, predictedElapsed),
    syncedAt: now,
  };
}

async function startCrashRound() {
  if (!account) {
    openAuth("register");
    showMessage(t("Войди, чтобы использовать игровой баланс.", "Sign in to use the game balance."), "message-warning");
    return;
  }
  if (crashQueued) {
    await cancelCrashQueuedBet();
    return;
  }
  const wager = Number(document.querySelector("#bet").value);
  if (wagerProblem(wager)) {
    showMessage(wagerProblem(wager), "message-warning");
    return;
  }
  const autoEnabled = document.querySelector("#auto-cashout-enabled").checked;
  const autoCashoutTarget = autoEnabled ? Number(document.querySelector("#multiplier-target").value) : null;
  playButton.disabled = true;
  try {
    resetOutcomeState();
    const response = await apiRequest("/api/crash/start", { wager, autoCashoutTarget });
    updateAccount(response.account, { holdBalance: true });
    activeCrashRound = response.round ?? null;
    crashQueued = response.queued ?? null;
    if (response.table) crashTable = response.table;
    mergeCrashHistory(response.history);
    renderCrashStage();
    if (crashQueued) {
      showMessage(autoEnabled
        ? `Ставка на следующий раунд принята. Авто-кэшаут сработает на ${formatMultiplierText(autoCashoutTarget)}.`
        : "Ставка на следующий раунд принята: самолёт вылетит автоматически, как только закончится текущий полёт.");
    } else {
      showMessage(autoEnabled
        ? `Ставка принята. Авто-кэшаут сработает на ${formatMultiplierText(autoCashoutTarget)}.`
        : "Ставка принята. Полёт начнётся со стартом общего раунда.");
    }
    scheduleCrashPoll();
  } catch (error) {
    showMessage(error.message, "message-warning");
    renderCrashStage();
    scheduleCrashPoll(1200);
  }
}

async function cancelCrashQueuedBet() {
  playButton.disabled = true;
  try {
    const response = await apiRequest("/api/crash/cancel", {});
    updateAccount(response.account);
    crashQueued = null;
    if (response.table) crashTable = response.table;
    mergeCrashHistory(response.history);
    showMessage(response.message, "message-warning");
    addRecent("crash", 0, 0, response.message);
    renderCrashStage();
  } catch (error) {
    if (error.status === 409) {
      await loadCrashState();
      return;
    }
    showMessage(error.message, "message-warning");
    renderCrashStage();
  } finally {
    if (activeGame === "crash") scheduleCrashPoll();
  }
}

async function cashOutCrashRound() {
  if (!crashPersonalBet()) {
    showMessage(t("Ставка принята: забрать можно будет после старта полёта.", "Bet accepted: you can cash out after the flight starts."), "message-warning");
    return;
  }
  playButton.disabled = true;
  try {
    const response = await apiRequest("/api/crash/cashout", {});
    updateAccount(response.account);
    if (response.table) crashTable = response.table;
    mergeCrashHistory(response.history);
    activeCrashRound = null;
    if (response.payout > 0) crashScene.cashAt = performance.now();
    showMessage(response.message, response.payout > 0 ? "message-win" : "message-loss");
    addRecent("crash", response.round?.wager ?? 0, response.payout ?? 0, response.message);
    renderCrashStage();
  } catch (error) {
    if (error.status === 409) {
      await loadCrashState();
      return;
    }
    showMessage(error.message, "message-warning");
    renderCrashStage();
  } finally {
    if (activeGame === "crash") scheduleCrashPoll();
  }
}

function renderBlackjackRound(round) {
  activeBlackjackRound = round;
  const playerCards = document.querySelector("#player-cards");
  if (!playerCards) return;
  const renderCards = (container, cards, hidden) => {
    container.replaceChildren(...cards.map((card, index) => {
      const element = document.createElement("span");
      const red = card.suit === "♥" || card.suit === "♦";
      const rank = rankLabel(card.rank);
      element.className = `result-card${red ? " red-card" : ""} deal-in`;
      element.style.animationDelay = `${index * 80}ms`;
      element.setAttribute("role", "img");
      element.setAttribute("aria-label", `${rank} ${card.suit}`);
      element.innerHTML = `<span class="bj-corner"><b>${rank}</b><i>${card.suit}</i></span><strong class="bj-suit">${card.suit}</strong><span class="bj-corner bj-corner-br"><b>${rank}</b><i>${card.suit}</i></span>`;
      return element;
    }));
    if (hidden) {
      const card = document.createElement("span");
      card.className = "result-card card-back deal-in";
      card.setAttribute("role", "img");
      card.setAttribute("aria-label", "Закрытая карта дилера");
      card.style.animationDelay = `${cards.length * 80}ms`;
      card.innerHTML = '<span class="bj-back"></span>';
      container.append(card);
    }
  };
  if (round) {
    renderCards(playerCards, round.playerCards, false);
    renderCards(document.querySelector("#dealer-cards"), round.dealerCards, round.dealer.hidden);
    document.querySelector("#player-score").textContent = round.player.score;
    document.querySelector("#dealer-score").textContent = round.dealer.hidden ? "?" : round.dealer.score;
  } else {
    playerCards.replaceChildren();
    document.querySelector("#dealer-cards").replaceChildren();
    document.querySelector("#player-score").textContent = "—";
    document.querySelector("#dealer-score").textContent = "—";
  }
  const active = round?.status === "active";
  const hit = document.querySelector("#blackjack-hit");
  if (hit) {
    hit.disabled = !active || blackjackActionPending;
    hit.textContent = blackjackActionPending ? "Обработка…" : "Взять карту";
    hit.setAttribute("aria-label", hit.textContent);
  }
  const stand = document.querySelector("#blackjack-stand");
  stand.disabled = !active || blackjackActionPending;
  stand.textContent = blackjackActionPending
    ? "Обработка…"
    : round?.result === "bust"
      ? "Перебор, раздача завершена"
      : round?.status === "settled"
        ? "Раздача завершена"
        : "Остановиться";
  stand.setAttribute("aria-label", stand.textContent);
  if (activeGame === "blackjack") {
    /* Дублирующей кнопки «Взять карту» нет: ход делается кнопкой на столе
       рядом с «Остановиться», а нижняя кнопка только начинает новую раздачу. */
    playButton.disabled = active || blackjackActionPending || (!active && Boolean(account && account.coins < MIN_WAGER));
    playButton.innerHTML = active ? "Раунд идёт" : `${games.blackjack.action} ${iconMarkup("go")}`;
    document.querySelector("#bet").disabled = active || blackjackActionPending;
    setBetControlsDisabled(active || blackjackActionPending);
  }
}

async function loadBlackjackState() {
  if (!account || activeGame !== "blackjack") return;
  try {
    const response = await apiGet("/api/blackjack/state");
    renderBlackjackRound(response.round);
    if (!response.round) showMessage(t("Сделай ставку, чтобы начать новую раздачу.", "Place a bet to start a new deal."));
    else showMessage(isEnglish() ? `Your move: ${response.round.player.score} points. Hit or stand.` : `Твой ход: ${response.round.player.score} очков. Возьми карту или остановись.`);
  } catch (error) {
    showMessage(`${t("Не удалось загрузить раздачу", "Failed to load the deal")}: ${error.message}`, "message-warning");
  }
}

async function startBlackjackRound() {
  if (!account) {
    openAuth("register");
    showMessage(t("Войди, чтобы использовать игровой баланс.", "Sign in to use the game balance."), "message-warning");
    return;
  }
  const wager = Number(document.querySelector("#bet").value);
  if (wagerProblem(wager)) {
    showMessage(wagerProblem(wager), "message-warning");
    return;
  }
  blackjackActionPending = true;
  renderBlackjackRound(activeBlackjackRound);
  try {
    const response = await apiRequest("/api/blackjack/start", { wager });
    updateAccount(response.account, { holdBalance: response.round.status === "active" });
    renderBlackjackRound(response.round);
    showMessage(response.message, response.payout > wager ? "message-win" : response.round.status === "settled" ? "message-loss" : "");
    if (response.round.status === "settled") addRecent("blackjack", wager, response.payout, response.message);
  } catch (error) {
    showMessage(error.message, "message-warning");
  } finally {
    blackjackActionPending = false;
    renderBlackjackRound(activeBlackjackRound);
  }
}

async function submitBlackjackAction(action) {
  if (blackjackActionPending || activeBlackjackRound?.status !== "active") return;
  blackjackActionPending = true;
  renderBlackjackRound(activeBlackjackRound);
  try {
    const response = await apiRequest(`/api/blackjack/${action}`, {});
    updateAccount(response.account, { holdBalance: response.round.status === "active" });
    renderBlackjackRound(response.round);
    showMessage(response.message, response.payout > response.round.wager ? "message-win" : response.round.status === "settled" ? "message-loss" : "");
    if (response.round.status === "settled") {
      addRecent("blackjack", response.round.wager, response.payout, response.message);
    }
  } catch (error) {
    showMessage(error.message, "message-warning");
  } finally {
    blackjackActionPending = false;
    renderBlackjackRound(activeBlackjackRound);
  }
}

function clearPlinkoBucketHighlight() {
  if (plinkoBucketTimer) clearTimeout(plinkoBucketTimer);
  plinkoBucketTimer = null;
  document.querySelectorAll("#plinko-buckets .bucket-hit").forEach((bucket) => bucket.classList.remove("bucket-hit"));
}

function highlightPlinkoBucket(index) {
  clearPlinkoBucketHighlight();
  const bucket = document.querySelectorAll("#plinko-buckets span")[index];
  if (!bucket) return;
  bucket.classList.add("bucket-hit");
  plinkoBucketTimer = setTimeout(() => {
    bucket.classList.remove("bucket-hit");
    plinkoBucketTimer = null;
  }, 900);
}

function renderOptions(game) {
  const config = games[game];
  optionsContainer.replaceChildren();
  optionControl.classList.toggle("hidden", !config.optionType);
  selectedOption = config.optionType === "keno" ? { selected: [2, 5, 9], boardSize: 12, pickCount: 3 }
    : config.optionType === "plinko" ? { rows: 8 }
      : config.optionType === "buttons" ? config.options[0][0]
      : config.optionType === "mines" ? 3
        : config.initial ?? "";
  if (!config.optionType) return;
  document.querySelector("#option-label").textContent = config.optionLabel;

  if (config.optionType === "buttons") {
    const selectOption = (value) => {
      selectedOption = value;
      optionsContainer.querySelectorAll(".option-button").forEach((item) => {
        const selected = item.dataset.optionValue === value;
        item.classList.toggle("active", selected);
        item.setAttribute("aria-pressed", String(selected));
      });
    };
    for (const [value, label] of config.options) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = `option-button${value === selectedOption ? " active" : ""}`;
      button.dataset.optionValue = value;
      button.setAttribute("aria-pressed", String(value === selectedOption));
      button.textContent = label;
      button.addEventListener("click", () => selectOption(value));
      optionsContainer.append(button);
    }
    return;
  }

  if (config.optionType === "plinko") {
    const plinkoLabel = (rows) => (isEnglish() ? `${rows} rows, ${rows + 1} buckets` : `${rows} рядов, ${rows + 1} корзин`);
    optionsContainer.innerHTML = `<div class="multiplier-row"><input id="plinko-rows" type="range" min="6" max="16" value="8" step="1" aria-label="${t("Количество рядов Plinko", "Number of Plinko rows")}"><output id="plinko-rows-output">${plinkoLabel(8)}</output></div><div class="slider-ends"><span>6 ${t("рядов", "rows")}</span><span>16 ${t("рядов", "rows")}</span></div>`;
    document.querySelector("#plinko-rows").addEventListener("input", (event) => {
      if (activePlinkoBalls > 0) {
        event.currentTarget.value = String(selectedOption.rows);
        return;
      }
      selectedOption = { rows: Number(event.currentTarget.value) };
      document.querySelector("#plinko-rows-output").value = plinkoLabel(selectedOption.rows);
      if (activeGame === "plinko") buildPlinkoBoard();
    });
    return;
  }

  if (config.optionType === "crash") {
    optionsContainer.innerHTML = `<label class="auto-cashout-toggle"><input id="auto-cashout-enabled" type="checkbox"><span>${t("Включить авто-кэшаут", "Enable auto cash-out")}</span></label><div class="multiplier-row"><input id="multiplier-target" type="range" min="1.1" max="${config.max}" value="2" step="0.1" aria-label="${t("Целевой множитель авто-кэшаута", "Auto cash-out target multiplier")}" disabled><output id="multiplier-output">${formatMultiplierText(2)}</output></div><div class="slider-ends"><span>${formatMultiplierText(1.1)}</span><span>${formatMultiplierText(config.max)}</span></div>`;
    const enabled = document.querySelector("#auto-cashout-enabled");
    const slider = document.querySelector("#multiplier-target");
    enabled.addEventListener("change", () => { slider.disabled = !enabled.checked; });
    slider.addEventListener("input", () => {
      document.querySelector("#multiplier-output").value = formatMultiplierText(slider.value);
    });
    return;
  }

  if (config.optionType === "mines") {
    optionsContainer.innerHTML = `<div class="multiplier-row"><input id="mine-count" type="range" min="1" max="${MINES_BOARD_SIZE - 1}" value="3" step="1" aria-label="${t("Количество мин", "Number of mines")}"><output id="mine-count-output">3 ${mineWord(3)}</output></div><div class="slider-ends"><span>1 ${mineWord(1)}</span><span>${MINES_BOARD_SIZE - 1} ${mineWord(MINES_BOARD_SIZE - 1)}</span></div><small class="option-hint">${t(`На поле из ${MINES_BOARD_SIZE} клеток всегда останется хотя бы одна безопасная.`, `The ${MINES_BOARD_SIZE}-cell field always keeps at least one safe cell.`)}</small>`;
    document.querySelector("#mine-count").addEventListener("input", (event) => {
      selectedOption = Number(event.currentTarget.value);
      document.querySelector("#mine-count-output").value = `${selectedOption} ${mineWord(selectedOption)}`;
      renderMinesLadder(minesLadderRoundForPreview());
    });
    return;
  }

  if (config.optionType === "multiplier") {
    const min = 1.1;
    const step = 0.1;
    const format = (value) => formatMultiplierText(value);
    optionsContainer.innerHTML = `<div class="multiplier-row"><input id="multiplier-target" type="range" min="${min}" max="${config.max}" value="${config.initial}" step="${step}" aria-label="Целевой множитель Limbo"><output id="multiplier-output">${format(config.initial)}</output></div><div class="slider-ends"><span>${format(min)}</span><span>${format(config.max)}</span></div>`;
    const slider = document.querySelector("#multiplier-target");
    slider.addEventListener("input", () => {
      selectedOption = Number(slider.value);
      document.querySelector("#multiplier-output").value = format(selectedOption);
      const target = document.querySelector("#limbo-target-display");
      if (target) target.textContent = formatMultiplierText(selectedOption);
      syncLimboGate(selectedOption);
    });
    return;
  }

  if (config.optionType === "keno") {
    optionsContainer.innerHTML = '<label class="keno-setting"><span>ЧИСЕЛ НА ПОЛЕ</span><div class="multiplier-row"><input id="keno-board-size" type="range" min="12" max="24" value="12" step="1" aria-label="Размер поля Кено"><output id="keno-board-size-output">12</output></div></label><label class="keno-setting"><span>ВЫБРАТЬ ЧИСЕЛ</span><div class="multiplier-row"><input id="keno-pick-count" type="range" min="1" max="5" value="3" step="1" aria-label="Сколько чисел выбрать"><output id="keno-pick-count-output">3</output></div></label><button class="option-randomize" id="keno-randomize" type="button">Случайный набор</button>';
    document.querySelector("#keno-board-size").addEventListener("input", (event) => {
      const boardSize = Number(event.currentTarget.value);
      const pickCount = Math.min(selectedOption.pickCount, boardSize, 5);
      selectedOption = { ...selectedOption, boardSize, pickCount, selected: selectedOption.selected.filter((number) => number <= boardSize).slice(0, pickCount) };
      document.querySelector("#keno-board-size-output").value = String(boardSize);
      document.querySelector("#keno-pick-count").value = String(pickCount);
      document.querySelector("#keno-pick-count-output").value = String(pickCount);
      if (activeGame === "keno") buildKenoBoard();
    });
    document.querySelector("#keno-pick-count").addEventListener("input", (event) => {
      const pickCount = Number(event.currentTarget.value);
      selectedOption = { ...selectedOption, pickCount, selected: selectedOption.selected.slice(0, pickCount) };
      document.querySelector("#keno-pick-count-output").value = String(pickCount);
      if (activeGame === "keno") buildKenoBoard();
    });
    document.querySelector("#keno-randomize").addEventListener("click", () => {
      selectedOption = { ...selectedOption, selected: randomNumbers(selectedOption.boardSize, selectedOption.pickCount) };
      if (activeGame === "keno") buildKenoBoard();
    });
  }
}

/* Множители Башни считаются по тому же закону, что и на сервере:
   0,99 × 2^этаж, округление вниз до сотых. */
function towerMultiplierForFloor(floor) {
  return Math.floor(0.99 * (2 ** floor) * 100) / 100;
}

function buildTowerBoard() {
  const grid = document.querySelector("#tower-grid");
  if (!grid) return;
  grid.replaceChildren();
  const ladder = document.querySelector("#tower-ladder");
  if (ladder) {
    ladder.replaceChildren();
    for (let floor = 0; floor < 8; floor += 1) {
      const step = document.createElement("li");
      step.className = "tower-ladder-step";
      step.dataset.floor = String(floor);
      const number = document.createElement("b");
      number.className = "tower-ladder-floor";
      number.textContent = String(floor + 1).padStart(2, "0");
      const multiplier = document.createElement("span");
      multiplier.className = "tower-ladder-mult";
      multiplier.textContent = formatMultiplierText(towerMultiplierForFloor(floor + 1));
      step.append(number, multiplier);
      ladder.append(step);
    }
  }
  for (let floor = 7; floor >= 0; floor -= 1) {
    const row = document.createElement("div");
    row.className = "tower-floor";
    row.dataset.floor = String(floor);
    const label = document.createElement("span");
    label.className = "tower-floor-label";
    label.textContent = String(floor + 1).padStart(2, "0");
    const mult = document.createElement("span");
    mult.className = "tower-floor-mult";
    mult.textContent = formatMultiplierText(towerMultiplierForFloor(floor + 1));
    const tiles = document.createElement("div");
    tiles.className = "tower-tiles";
    for (let tileIndex = 0; tileIndex < 2; tileIndex += 1) {
      const tile = document.createElement("button");
      tile.type = "button";
      tile.className = "tower-tile";
      tile.textContent = "";
      tile.dataset.tile = String(tileIndex);
      tile.setAttribute("aria-label", `Этаж ${floor + 1}, плитка ${tileIndex + 1}`);
      tile.setAttribute("aria-pressed", "false");
      tile.disabled = true;
      tile.addEventListener("click", () => void revealTowerTile(tileIndex));
      tiles.append(tile);
    }
    row.append(label, mult, tiles);
    grid.append(row);
  }
}

/* Подписи корзин под ширину ячейки: пока множитель влезает целиком
   (два знака после запятой), показываем его точно; в узких корзинах
   (много рядов, телефон) оставляем один знак или целое число, чтобы
   текст не вылезал за границы. Полное значение всегда есть в aria-label. */
function plinkoBucketLayout(multipliers, spacing) {
  const presets = [
    (value) => formatMultiplierText(value),
    (value) => `${formatNumber(value, value >= 10 ? 1 : 2)}×`,
    (value) => `${formatNumber(value, value >= 10 ? 0 : 1)}×`,
    /* самые узкие корзины (14+ рядов на низком окне): без знака «×»,
       чтобы даже трёхзначный множитель не обрезался */
    (value) => formatNumber(value, value >= 10 ? 0 : 1),
  ];
  const textEm = (text) => Array.from(text).reduce((sum, char) => (
    sum + (char === "," ? 0.26 : char === "×" ? 0.66 : 0.6)
  ), 0);
  const room = Math.max(8, spacing - 4);            // ячейка без рамок и отступов
  for (let index = 0; index < presets.length; index += 1) {
    const preset = presets[index];
    const widest = Math.max(...multipliers.map((value) => textEm(preset(value))));
    const font = Math.min(11, room / widest);
    if (font >= 8.5 || index === presets.length - 1) {
      return { labels: multipliers.map(preset), font: Math.max(8.5, font) };
    }
  }
  return { labels: multipliers.map(presets[presets.length - 1]), font: 8.5 };
}

function buildPlinkoBoard() {
  const board = document.querySelector("#plinko-board");
  if (!board) return;
  board.replaceChildren();
  const rows = selectedOption?.rows || 8;
  const rowsSlider = document.querySelector("#plinko-rows");
  if (rowsSlider) rowsSlider.disabled = activePlinkoBalls > 0;
  board.dataset.rows = String(rows);
  const compact = window.matchMedia("(max-width: 900px)").matches;
  const shell = board.closest(".pk-shell");
  const cabinet = board.closest(".pk-cabinet");
  const buckets = document.querySelector("#plinko-buckets");
  if (!shell || !cabinet || !buckets) return;

  /* Корзины создаём сразу: их высота нужна для расчёта высоты доски. */
  const multipliers = plinkoMultipliers(rows);
  buckets.style.gridTemplateColumns = `repeat(${multipliers.length}, minmax(0, 1fr))`;
  const bucketEls = multipliers.map((multiplier, index) => {
    const bucket = document.createElement("span");
    bucket.textContent = formatMultiplierText(multiplier);
    bucket.setAttribute("aria-label", `Корзина ${index + 1}: ${formatNumber(multiplier)} множителя`);
    return bucket;
  });
  buckets.replaceChildren(...bucketEls);

  /* Треугольник Гальтона: в ряду r — r+1 колышек. */
  for (let row = 0; row < rows; row += 1) {
    const line = document.createElement("div");
    line.className = "plinko-row";
    line.style.setProperty("--row", row);
    line.style.setProperty("--row-peg-count", row + 1);
    for (let peg = 0; peg <= row; peg += 1) {
      const dot = document.createElement("span");
      dot.className = "plinko-peg";
      line.append(dot);
    }
    board.append(line);
  }

  /* 1. Кабинет тянется на 1fr в .pk-shell, а подписи над/под ним
     переносятся по строке и зависят от ширины кабинета. Поэтому ширину
     и высоту подбираем в несколько проходов: каждый следующий проход
     перечитывает реальную высоту кабинета уже с новой шириной, пока
     раскладка не устоится. Так доска с корзинами всегда влезает целиком. */
  const cabinetStyle = getComputedStyle(cabinet);
  const shellStyle = getComputedStyle(shell);
  const padTop = parseFloat(cabinetStyle.paddingTop) || 0;
  const padBottom = parseFloat(cabinetStyle.paddingBottom) || 0;
  const padLeft = parseFloat(cabinetStyle.paddingLeft) || 0;
  const padRight = parseFloat(cabinetStyle.paddingRight) || 0;
  const borderX = (parseFloat(cabinetStyle.borderLeftWidth) || 0) + (parseFloat(cabinetStyle.borderRightWidth) || 0);
  const borderY = (parseFloat(cabinetStyle.borderTopWidth) || 0) + (parseFloat(cabinetStyle.borderBottomWidth) || 0);
  const cabinetGap = parseFloat(cabinetStyle.rowGap) || 0;
  /* зазор между корзинами сдвигает их центры: шаг колышков считаем
     с его учётом, чтобы каждая корзина стояла ровно под своей колонкой */
  const bucketGap = parseFloat(getComputedStyle(buckets).columnGap) || 0;
  const shellInnerWidth = shell.clientWidth - (parseFloat(shellStyle.paddingLeft) || 0) - (parseFloat(shellStyle.paddingRight) || 0);
  const maxBoardWidth = Math.max(140, Math.min(shellInnerWidth - padLeft - padRight - borderX - 2, 620));
  const minBoardH = compact ? 120 : 140;
  const minBucket = rows <= 8 ? 26 : rows <= 10 ? 22 : rows >= 14 ? 15 : 17;
  const pegEl = board.querySelector(".plinko-peg");
  const pegSize = pegEl ? pegEl.getBoundingClientRect().width : (compact ? 5 : 7);
  let ballSize = compact ? (rows >= 13 ? 9 : 11) : (rows >= 13 ? 11 : 15);

  let boardHeight = minBoardH;
  let boardWidth = maxBoardWidth - padLeft - padRight;
  let spacing = (boardWidth + bucketGap) / (rows + 1);
  let stepY = 12;
  let topY = pegSize;

  for (let pass = 0; pass < 4; pass += 1) {
    const bucketsHeight = buckets.offsetHeight;
    const availableH = cabinet.clientHeight - padTop - padBottom - borderY - bucketsHeight - cabinetGap;
    const nextHeight = Math.round(Math.max(minBoardH, Math.min(600, Number.isFinite(availableH) ? availableH : 220)));
    const settled = pass > 0 && Math.abs(nextHeight - boardHeight) < 1;
    boardHeight = nextHeight;

    /* 2. Сетка: шаг рядов от высоты доски, шаг колышков — от шага рядов
       (треугольник близок к равностороннему), но не шире доступного поля. */
    const topZone = Math.max(compact ? 20 : 28, ballSize / 2 + pegSize / 2 + 10);
    const exitZone = Math.max(compact ? 10 : 15, ballSize / 2 + pegSize / 2 + 3);
    const stepGuess = (boardHeight - topZone - exitZone) / Math.max(1, rows - 1);
    let spacingGuess = Math.min(stepGuess / 0.62, maxBoardWidth / (rows + 1));
    spacingGuess = Math.max(spacingGuess, Math.min(minBucket, maxBoardWidth / (rows + 1)));
    const needBoardWidth = Math.min(maxBoardWidth, Math.round(spacingGuess * (rows + 1)));
    const needCabinetWidth = Math.ceil(needBoardWidth + padLeft + padRight + borderX);

    /* 3. Ширина кабинета → фактическая ширина доски → шаги и позиции. */
    shell.style.setProperty("--pk-width", `${Math.min(shellInnerWidth, needCabinetWidth)}px`);
    boardWidth = board.clientWidth || needBoardWidth;
    spacing = (boardWidth + bucketGap) / (rows + 1);
    stepY = Math.max(8, Math.min(stepGuess, spacing * 0.92));
    const fieldHeight = (rows - 1) * stepY;
    topY = boardHeight - exitZone - fieldHeight;
    const maxTopY = Math.max(topZone + 8, boardHeight * 0.34);
    if (topY > maxTopY) topY = maxTopY;
    topY = Math.max(pegSize, Math.min(topY, boardHeight - pegSize));
    board.style.height = `${boardHeight}px`;
    if (settled) break;
  }
  ballSize = Math.max(8, Math.min(compact ? 11 : 15, spacing * 0.62, rows >= 13 ? 11 : 15));

  board.style.setProperty("--pk-ball", `${ballSize.toFixed(2)}px`);
  board.style.setProperty("--pk-top", `${(topY - pegSize / 2).toFixed(2)}px`);
  board.style.setProperty("--pk-rowgap", `${stepY.toFixed(2)}px`);
  board.style.setProperty("--pk-peg-gap", `${Math.max(2, spacing - pegSize).toFixed(2)}px`);
  board.style.setProperty("--row-gap", `${stepY.toFixed(2)}px`);
  board.style.setProperty("--peg-gap", `${spacing.toFixed(2)}px`);

  /* 4. Подписи корзин и шрифт — под фактический шаг корзин. */
  const layout = plinkoBucketLayout(multipliers, spacing - bucketGap);
  bucketEls.forEach((bucket, index) => {
    bucket.textContent = layout.labels[index];
  });
  let bucketFont = layout.font;
  buckets.style.setProperty("--pk-bucket-font", `${bucketFont.toFixed(2)}px`);
  /* подгонка по факту: метрики шрифта чуть шире оценки, поэтому если
     подпись всё же не влезает в ячейку, уменьшаем шрифт до самого
     мелкого, при котором ни одна подпись не обрезается */
  for (let guard = 0; guard < 10; guard += 1) {
    const clipped = bucketEls.some((bucket) => bucket.scrollWidth > bucket.clientWidth + 0.5);
    if (!clipped || bucketFont <= 8.5) break;
    bucketFont = Math.max(8.5, bucketFont - 0.5);
    buckets.style.setProperty("--pk-bucket-font", `${bucketFont.toFixed(2)}px`);
  }

  /* При изменении окна (поворот телефона, ресайз) сетка пересчитывается. */
  if (!buildPlinkoBoard.resizeBound) {
    buildPlinkoBoard.resizeBound = true;
    let resizeTimer = 0;
    window.addEventListener("resize", () => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        if (activeGame === "plinko" && activePlinkoBalls === 0) buildPlinkoBoard();
      }, 140);
    });
  }

  if (board.dataset.listenerReady !== "true") {

    board.addEventListener("pointerdown", (event) => {
      if (!account) {
        openAuth("register");
        return;
      }
      void firePlinkoBall(event);
    });
    board.dataset.listenerReady = "true";
  }
}

async function firePlinkoBall(event) {
  if (!account) return;
  const wager = Number(document.querySelector("#bet").value);
  if (wagerProblem(wager)) {
    showMessage(wagerProblem(wager), "message-warning");
    return;
  }
  const board = document.querySelector("#plinko-board");
  const bounds = board.getBoundingClientRect();
  const clickX = (Number.isFinite(event.clientX) ? event.clientX : bounds.left + bounds.width / 2)
    - bounds.left - board.clientLeft;
  const startX = Math.min(bounds.width - 4, Math.max(4, clickX));
  clearPlinkoBucketHighlight();
  const ball = document.createElement("span");
  const controller = new AbortController();
  activePlinkoControllers.add(controller);
  activePlinkoBalls += 1;
  const rowSlider = document.querySelector("#plinko-rows");
  if (rowSlider) rowSlider.disabled = true;
  ball.className = "plinko-live-ball";
  ball.setAttribute("aria-hidden", "true");
  board.append(ball);
  /* Шарик сразу виден в точке клика (центр — через translate3d, как и в полёте). */
  const ballRadius = (ball.offsetWidth || 15) / 2;
  ball.style.left = "0px";
  ball.style.top = "0px";
  ball.style.transform = `translate3d(${startX.toFixed(2)}px, ${(ballRadius + 1.5).toFixed(2)}px, 0) translate(-50%, -50%)`;
  try {
    const response = await apiRequest("/api/play", {
      game: "plinko",
      wager,
      option: selectedOption,
      requestId: createRequestId(),
    });
    updateAccount(response.account, { holdBalance: true });
    if (controller.signal.aborted) {
      void refreshAccount();
      return;
    }
    await animatePlinkoPath(ball, board, response.outcome.path, startX, controller.signal);
    if (controller.signal.aborted) return;
    highlightPlinkoBucket(response.outcome.bucket);
    releaseBalanceHold();
    ball.remove();
    if (activeGame === "plinko") showMessage(response.message, response.payout > wager ? "message-win" : "message-loss");
    addRecent("plinko", wager, response.payout, response.message);
  } catch (error) {
    ball.remove();
    if (error.name !== "AbortError" && activeGame === "plinko") showMessage(error.message, "message-warning");
  } finally {
    activePlinkoControllers.delete(controller);
    activePlinkoBalls = Math.max(0, activePlinkoBalls - 1);
    if (activePlinkoBalls === 0 && activeGame === "plinko") {
      const rowSlider = document.querySelector("#plinko-rows");
      if (rowSlider) rowSlider.disabled = false;
    }
    ball.remove();
  }
}

function buildKenoBoard() {
  const grid = document.querySelector("#keno-number-grid");
  if (!grid) return;
  grid.replaceChildren();
  const { boardSize, pickCount, selected } = selectedOption;
  /* Ширина сетки: держим не больше двух рядов, поэтому колонок
     от 4 до 6 — поле чисел перестало вылезать на подписи. */
  grid.style.setProperty("--keno-columns", String(Math.min(6, Math.max(4, Math.ceil(boardSize / 2)))));
  for (let number = 1; number <= boardSize; number += 1) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `keno-number${selected.includes(number) ? " selected" : ""}`;
    button.textContent = String(number).padStart(2, "0");
    button.setAttribute("aria-pressed", String(selected.includes(number)));
    button.addEventListener("click", () => {
      const picks = selectedOption.selected;
      if (picks.includes(number)) {
        selectedOption = { ...selectedOption, selected: picks.filter((value) => value !== number) };
      } else if (picks.length < selectedOption.pickCount) {
        selectedOption = { ...selectedOption, selected: [...picks, number] };
      } else {
        selectedOption = { ...selectedOption, selected: [...picks.slice(picks.length - selectedOption.pickCount + 1), number] };
      }
      buildKenoBoard();
    });
    grid.append(button);
  }
  document.querySelector("#keno-hit-count").textContent = `${selected.length} / ${pickCount}`;
  renderKenoPayouts(boardSize, pickCount);
}

function setKenoBusy(busy) {
  document.querySelectorAll("#keno-board-size, #keno-pick-count, #keno-randomize").forEach((control) => {
    control.disabled = busy;
  });
  document.querySelectorAll(".keno-number").forEach((button) => {
    button.disabled = busy;
  });
}

function randomNumbers(boardSize, count, exclude = []) {
  const available = Array.from({ length: boardSize }, (_, index) => index + 1).filter((value) => !exclude.includes(value));
  for (let index = available.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(Math.random() * (index + 1));
    [available[index], available[swap]] = [available[swap], available[index]];
  }
  return [...exclude, ...available.slice(0, count - exclude.length)];
}

function combinations(n, k) {
  if (k < 0 || k > n) return 0;
  let result = 1;
  for (let index = 1; index <= Math.min(k, n - k); index += 1) result = result * (n - index + 1) / index;
  return result;
}

function kenoMultipliers(boardSize, pickCount) {
  const maxHits = Math.min(pickCount, 5);
  const denominator = combinations(boardSize, 5);
  const probabilities = Array.from({ length: maxHits + 1 }, (_, hits) => (
    combinations(pickCount, hits) * combinations(boardSize - pickCount, 5 - hits) / denominator
  ));
  const rawReturn = probabilities.reduce((total, probability, hits) => total + probability * (hits === 0 ? 0 : 2 ** (hits - 1)), 0);
  const scale = 0.97 / rawReturn;
  return probabilities.map((_, hits) => Math.floor((hits === 0 ? 0 : 2 ** (hits - 1)) * scale * 100) / 100);
}

/* Доля шариков в крайних «джекпотных» корзинах (5–10%) — должна совпадать
   с lib/plinko.js на сервере, иначе подписи разойдутся с выплатой. */
const PLINKO_JACKPOT_CHANCE = 0.075;

function plinkoBucketProbabilities(rows) {
  const total = 2 ** rows;
  const edgeBinomialShare = 2 / total;
  const innerScale = (1 - PLINKO_JACKPOT_CHANCE) / (1 - edgeBinomialShare);
  return Array.from({ length: rows + 1 }, (_, bucket) => (
    bucket === 0 || bucket === rows
      ? PLINKO_JACKPOT_CHANCE / 2
      : combinations(rows, bucket) / total * innerScale
  ));
}

function plinkoMultipliers(rows) {
  const probabilities = plinkoBucketProbabilities(rows);
  const raw = Array.from({ length: rows + 1 }, (_, bucket) => 2 ** Math.abs(bucket - rows / 2));
  const expected = raw.reduce((total, value, bucket) => total + probabilities[bucket] * value, 0);
  const scale = (0.99 - 1e-9) / expected;
  return raw.map((value) => Math.floor(value * scale * 1000) / 1000);
}

function renderKenoPayouts(boardSize, pickCount) {
  const container = document.querySelector("#keno-payouts");
  if (!container) return;
  const multipliers = kenoMultipliers(boardSize, pickCount);
  container.replaceChildren(...multipliers.map((multiplier, hits) => {
    const item = document.createElement("span");
    item.innerHTML = `<b>${hits}</b><small>${formatMultiplierText(multiplier)}</small>`;
    return item;
  }));
}

function markActiveNav(selector) {
  document.querySelectorAll(selector).forEach((link) => link.classList.add("active"));
}

function setActiveRoute(route, game = "") {
  playRequestSequence += 1;
  /* Окно «Краткие правила» не должно оставаться открытым на другом экране. */
  const rulesBox = document.querySelector(".game-rules");
  if (rulesBox) rulesBox.open = false;
  /* Уходя со стола, показываем настоящий баланс: заморозка нужна только
     пока раунд на экране. */
  releaseBalanceHold();
  setBetControlsDisabled(false);
  document.querySelector("#bet").disabled = false;
  if (minesActivityTimer) clearInterval(minesActivityTimer);
  minesActivityTimer = null;
  if (crashPollTimer) clearTimeout(crashPollTimer);
  crashPollTimer = null;
  if (activeRoundController) {
    activeRoundController.abort();
    activeRoundController = null;
  }
  for (const controller of activePlinkoControllers) controller.abort();
  activePlinkoControllers.clear();
  playButton.disabled = Boolean(account && account.coins < MIN_WAGER);
  document.querySelectorAll(".view").forEach((view) => view.classList.add("hidden"));
  closeAuth(false);
  document.querySelectorAll(".nav-link, .game-nav-link, .dock-link").forEach((link) => link.classList.remove("active"));
  if (route === "lobby") {
    document.querySelector("#lobby-view").classList.remove("hidden");
    markActiveNav('[data-route="lobby"]');
    document.querySelector("#page-label").textContent = t("Лобби", "Lobby");
    activeGame = null;
  } else if (route === "history") {
    document.querySelector("#history-view").classList.remove("hidden");
    markActiveNav('[data-route="history"]');
    document.querySelector("#page-label").textContent = t("История", "History");
    activeGame = null;
    void loadHistory();
  } else if (route === "wallet") {
    document.querySelector("#wallet-view").classList.remove("hidden");
    markActiveNav('[data-route="wallet"]');
    document.querySelector("#page-label").textContent = t("Кошелёк", "Wallet");
    activeGame = null;
    /* Без сессии страница остаётся на экране: сверху окно регистрации,
       а под ним — гостевая заглушка. Закрыл окно — видно, что делать. */
    updateWalletAccess();
    if (!account) {
      openAuth("register");
    } else {
      void loadWallet();
    }
  } else {
    activeGame = game;
    updateOddsIndicator(game);
    document.querySelector("#game-view").classList.remove("hidden");
    markActiveNav(`[data-game-link="${game}"]`);
    document.querySelector("#page-label").textContent = games[game].title;
    document.querySelector("#game-category").textContent = games[game].category;
    document.querySelector("#game-title").textContent = games[game].title;
    document.querySelector("#game-description").textContent = games[game].description;
    document.querySelector("#bet-panel-title").textContent = game === "crash"
      ? t("Управляй полётом", "Steer the flight")
      : game === "blackjack" ? t("Ставка на раздачу", "Bet on the deal") : t("Сделай ставку", "Place your stake");
    document.querySelector("#play-button").innerHTML = `${games[game].action} ${iconMarkup("go")}`;
    document.querySelector("#play-button").disabled = Boolean(account && account.coins < MIN_WAGER);
    roundNumber += 1;
    document.querySelector("#round-number").textContent = t(
      `РАУНД #${String(roundNumber).padStart(3, "0")}`,
      `ROUND #${String(roundNumber).padStart(3, "0")}`,
    );
    renderOptions(game);
    renderBoard(game);
    if (game === "mines") renderMinesRound(null);
    showMessage(game === "crash"
      ? t("Стол идёт онлайн: ставку можно сделать в любой момент, а в полёте — на следующий раунд.", "The table runs online non-stop: bet any time. In flight, your bet joins the next round.")
      : t("Поставь ставку — раунд начнётся сразу.", "Place a bet and the round starts right away."));
    if (game === "mines" && account) void loadMinesState();
    if (game === "mines") startMinesActivityPolling();
    if (game === "tower" && account) void loadTowerState();
    if (game === "crash") void loadCrashState();
    if (game === "blackjack" && account) void loadBlackjackState();
  }
  syncTabTitle(route, game);
  document.body.dataset.view = activeGame ? "game" : route;
  closeMobileNav();
  const shell = document.querySelector(".main-shell");
  if (shell) shell.scrollTop = 0;
  window.scrollTo({ top: 0, behavior: "auto" });
}

/* ── Маршруты приложения ──────────────────────────────────────────────────
   Адреса без решётки: /, /history, /wallet, /game/<стол>. Сервер отдаёт на них
   тот же index.html, а старые ссылки с #/… переводятся в обычный путь при
   загрузке — закладки и внешние переходы продолжают работать. */

const siteTitle = document.title;

/* Путь, который умеет показать приложение, или пустая строка для чужих
   адресов: /games, /blog и остальные серверные страницы грузятся как обычно. */
function appRoutePath(pathname) {
  const path = String(pathname || "").replace(/\/+$/, "") || "/";
  if (path === "/" || path === "/index.html" || path === "/lobby") return "/";
  if (path === "/history" || path === "/wallet") return path;
  const match = path.match(/^\/game\/([a-z0-9-]+)$/);
  if (match && games[match[1]]) return `/game/${match[1]}`;
  return "";
}

function routeFromLocation() {
  /* /#/game/mines → /game/mines: старый формат чинится без перезагрузки */
  if (location.hash.startsWith("#/")) {
    history.replaceState(null, "", appRoutePath(location.hash.slice(1)) || "/");
  }
  const path = appRoutePath(location.pathname);
  if (path === "/history") return setActiveRoute("history");
  if (path === "/wallet") return setActiveRoute("wallet");
  const match = path.match(/^\/game\/([a-z0-9-]+)$/);
  if (match) return setActiveRoute("game", match[1]);
  return setActiveRoute("lobby");
}

function navigate(path) {
  /* повторный клик по тому же столу тоже перезапускает экран */
  if (location.pathname === path && !location.hash) {
    routeFromLocation();
    return;
  }
  history.pushState(null, "", path);
  routeFromLocation();
}

/* Все внутренние ссылки идут через history.pushState: страница не мигает,
   адрес остаётся читаемым, «назад» работает как в обычном сайте. */
document.addEventListener("click", (event) => {
  if (event.defaultPrevented || event.button !== 0) return;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
  if (!link || link.target === "_blank" || link.hasAttribute("download")) return;
  const url = new URL(link.getAttribute("href"), location.href);
  if (url.origin !== location.origin || url.search) return;
  const path = appRoutePath(url.pathname);
  if (!path) return;
  /* якорь на текущей странице (#how-to-start) отдаём браузеру */
  if (url.hash && !url.hash.startsWith("#/")) return;
  event.preventDefault();
  navigate(path);
});

window.addEventListener("popstate", routeFromLocation);

/* Заголовок вкладки меняется вместе с экраном — как у обычного сайта, а не
   один и тот же «Kosti-Hudo» на всех адресах. */
function syncTabTitle(route, game) {
  if (route === "game" && games[game]) {
    document.title = `${games[game].title} — ${t("клуб Kosti-Hudo", "Kosti-Hudo club")}`;
    return;
  }
  if (route === "history") {
    document.title = t("История ставок — Kosti-Hudo", "Bet history — Kosti-Hudo");
    return;
  }
  if (route === "wallet") {
    document.title = t("Кошелёк — Kosti-Hudo", "Wallet — Kosti-Hudo");
    return;
  }
  document.title = siteTitle;
}

function abortError() {
  return new DOMException("The game animation was cancelled.", "AbortError");
}

function wait(milliseconds, signal) {
  if (signal?.aborted) return Promise.reject(abortError());
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(finish, milliseconds);
    function finish() {
      clearTimeout(timer);
      signal?.removeEventListener("abort", cancel);
      resolve();
    }
    function cancel() {
      clearTimeout(timer);
      signal?.removeEventListener("abort", cancel);
      reject(abortError());
    }
    signal?.addEventListener("abort", cancel, { once: true });
  });
}

function animateOverTime(duration, update, signal) {
  if (signal?.aborted) return Promise.reject(abortError());
  return new Promise((resolve, reject) => {
    const started = performance.now();
    let frameId = 0;
    const stop = () => {
      cancelAnimationFrame(frameId);
      signal?.removeEventListener("abort", cancel);
    };
    const cancel = () => {
      stop();
      reject(abortError());
    };
    const tick = (now) => {
      try {
        if (signal?.aborted) return cancel();
        const progress = duration === 0 ? 1 : Math.min(1, (now - started) / duration);
        update(progress);
        if (progress === 1) {
          stop();
          resolve();
          return;
        }
        frameId = requestAnimationFrame(tick);
      } catch (error) {
        stop();
        reject(error);
      }
    };
    signal?.addEventListener("abort", cancel, { once: true });
    frameId = requestAnimationFrame(tick);
  });
}

/* ── Плинко: шарик летит по настоящим параболам ────────────────────────
   Маршрут от сервера задаёт, с какой стороны обойти каждый колышек.
   Шарик не «прилипает» к точкам маршрута: в момент касания он получает
   скорость настоящего отскока (вверх и вбок), дальше летит по параболе
   под действием гравитации и приходит точно к следующему колышку с
   нужной стороны. Поэтому траектория каждый раз живая — с подскоками
   и наклонами, — а попадание в корзину всегда совпадает с выплатой. */
function animatePlinkoPath(ball, board, path, startX, signal) {
  return runPlinkoSimulation(ball, board, path, startX, signal);
}

function plinkoGeometry(board, path) {
  const bounds = board.getBoundingClientRect();
  const width = board.clientWidth;
  const height = board.clientHeight;
  if (width <= 0 || height <= 0) return null;
  const rows = path.length;
  const originX = bounds.left + board.clientLeft;
  const originY = bounds.top + board.clientTop;
  const pegs = [];
  board.querySelectorAll(".plinko-peg").forEach((peg) => {
    const rect = peg.getBoundingClientRect();
    pegs.push({
      element: peg,
      x: rect.left - originX + rect.width / 2,
      y: rect.top - originY + rect.height / 2,
      r: Math.max(2, rect.width / 2),
    });
  });
  if (pegs.length < rows) return null;
  const rowPegs = [];
  let cursor = 0;
  for (let row = 0; row < rows; row += 1) {
    rowPegs.push(pegs.slice(cursor, cursor + row + 1));
    cursor += row + 1;
  }
  const lastRow = rowPegs[rows - 1];
  const spacing = lastRow.length > 1
    ? Math.abs(lastRow[lastRow.length - 1].x - lastRow[0].x) / (lastRow.length - 1)
    : width / 2;
  const bucketIndex = Math.max(0, Math.min(rows, path.reduce((total, step) => total + step, 0)));
  const bucketRect = document.querySelectorAll("#plinko-buckets span")[bucketIndex]?.getBoundingClientRect();
  const bucketX = bucketRect
    ? bucketRect.left - originX + bucketRect.width / 2
    : width / 2 + (bucketIndex - rows / 2) * spacing;
  return { width, height, rows, rowPegs, spacing, bucketIndex, bucketX };
}


function runPlinkoSimulation(ball, board, path, startX, signal) {
  if (signal?.aborted) return Promise.reject(abortError());
  const geometry = plinkoGeometry(board, path);
  if (!geometry) return Promise.resolve();
  const { width, height, rows, rowPegs, spacing, bucketX } = geometry;

  const ballSize = ball.offsetWidth || parseFloat(getComputedStyle(ball).width) || 15;
  const radius = Math.max(4, ballSize / 2);
  const pegRadius = rowPegs[0][0].r;
  const reach = radius + pegRadius;                  // касание: центры на этом расстоянии
  const gravity = 3200;
  const floorY = Math.max(radius + 4, height - radius - 0.5);
  const stepY = rows > 1 ? Math.abs(rowPegs[1][0].y - rowPegs[0][0].y) : spacing;
  const timeScale = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 3.2 : 1;

  let x = Math.min(width - radius, Math.max(radius, startX));
  let y = radius + 1.5;
  let vx = 0;
  let vy = 0;
  let rotate = 0;
  let elapsed = 0;
  let finished = false;
  let rowIndex = 0;
  let pegIndex = 0;
  let targetPeg = rowPegs[0][0];
  let target = null;
  let remaining = 0;
  /* Первый отрезок — не парабола, а плавный «довод» из точки клика к
     верхнему колышку: шарик стартует ровно там, где нажали, и за 0.24с
     сам скатывается в вершину треугольника, без рывка в первом кадре. */
  const launch = { x0: x, y0: y, time: 0, duration: 0.24 };

  const setLaunchStart = () => {
    x = Math.min(width - radius, Math.max(radius, startX));
    y = radius + 1.5;
    launch.x0 = x;
    launch.y0 = y;
    launch.time = 0;
  };

  const flashPeg = (peg) => {
    if (!peg?.element?.isConnected) return;
    peg.element.classList.add("plinko-peg-hit");
    window.setTimeout(() => peg.element.classList.remove("plinko-peg-hit"), 170);
  };
  /* Точка касания колышка: на его поверхности, сверху-сбоку с той стороны,
     куда шарик уходит по маршруту (26°–42° от вертикали — как у настоящего
     отскока, поэтому шарик не «съезжает» строго вниз, а идёт зигзагом). */
  const contactOn = (row, column, direction) => {
    const peg = rowPegs[row][column];
    const angle = (26 + Math.random() * 16) * (Math.PI / 180);
    return {
      peg,
      x: peg.x + direction * reach * Math.sin(angle),
      y: peg.y - reach * Math.cos(angle),
    };
  };
  /* Подброс после удара: тем выше, чем больше шаг рядов, плюс немного случайности. */
  const bounceLift = (scale = 1) => Math.max(2.2, stepY * (0.14 + Math.random() * 0.1) * scale);
  /* Парабола к точке: начальная скорость подобрана так, чтобы шарик
     подпрыгнул на lift и пришёл ровно в цель через время t. */
  const aimAt = (point, lift) => {
    const dx = point.x - x;
    const dy = point.y - y;
    const up = Math.sqrt(2 * gravity * lift);
    const disc = up * up + 2 * gravity * dy;
    if (disc <= 1) {
      const time = Math.max(0.04, Math.sqrt(2 * Math.max(1, dy) / gravity));
      vx = dx / time;
      vy = 0;
      remaining = time;
      return;
    }
    const time = (up + Math.sqrt(disc)) / gravity;
    vx = dx / time;
    vy = -up;
    remaining = time;
  };
  setLaunchStart();
  target = contactOn(0, 0, path[0] ? 1 : -1);
  remaining = launch.duration;

  /* Касание колышка: ставим шарик точно на поверхность и запускаем
     следующий отскок — к соседнему колышку (или в корзину с последнего ряда). */
  const onContact = (peg) => {
    flashPeg(peg);
    const dx = x - peg.x;
    const dy = y - peg.y;
    const dist = Math.hypot(dx, dy) || 1;
    x = peg.x + (dx / dist) * reach;
    y = peg.y + (dy / dist) * reach;
    if (rowIndex < rows - 1) {
      const nextPeg = pegIndex + (path[rowIndex] ? 1 : 0);
      rowIndex += 1;
      pegIndex = Math.max(0, Math.min(nextPeg, rowIndex));
      targetPeg = rowPegs[rowIndex][pegIndex];
      target = contactOn(rowIndex, pegIndex, path[rowIndex] ? 1 : -1);
      aimAt(target, bounceLift());
    } else {
      /* последний ряд: шарик соскакивает с колышка и падает в свою корзину */
      targetPeg = null;
      target = { x: bucketX, y: floorY };
      aimAt(target, bounceLift(0.9));
    }
  };

  const stepPhysics = (dt) => {
    elapsed += dt;

    /* первый отрезок: плавный довод из точки клика к верхнему колышку */
    if (launch.time < launch.duration) {
      const previousX = x;
      launch.time = Math.min(launch.duration, launch.time + dt);
      const progress = launch.time / launch.duration;
      x = launch.x0 + (target.x - launch.x0) * progress;
      y = launch.y0 + (target.y - launch.y0) * progress * progress;
      rotate = (rotate + ((x - previousX) / radius) * 22) % 360;
      if (launch.time >= launch.duration) onContact(targetPeg);
      return;
    }

    vy += gravity * dt;
    x += vx * dt;
    y += vy * dt;
    remaining -= dt;
    rotate = (rotate + (vx / radius) * dt * 22) % 360;

    if (targetPeg) {
      const dx = x - targetPeg.x;
      const dy = y - targetPeg.y;
      const hit = Math.hypot(dx, dy) <= reach;
      if (hit || remaining <= 0) {
        /* на всякий случай доводим до расчётной точки касания */
        if (remaining <= 0 && !hit) {
          x = target.x;
          y = target.y;
        }
        onContact(targetPeg);
      }
    } else if (target) {
      if (y >= floorY || remaining <= 0) {
        x = target.x;
        y = floorY;
        finished = true;
      }
    }

    if (elapsed > 8) {
      /* страховка от зависания: шарик всё равно финиширует в своей корзине */
      x = bucketX;
      y = floorY;
      finished = true;
    }
  };

  return new Promise((resolve, reject) => {
    const fixed = 1 / 240;
    let frameId = 0;
    let last = performance.now();
    let accumulator = 0;
    const paint = () => {
      ball.style.left = "0px";
      ball.style.top = "0px";
      ball.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) translate(-50%, -50%) rotate(${rotate.toFixed(1)}deg)`;
    };
    const stop = () => {
      cancelAnimationFrame(frameId);
      signal?.removeEventListener("abort", cancel);
    };
    const cancel = () => {
      stop();
      reject(abortError());
    };
    const tick = (now) => {
      try {
        if (signal?.aborted) return cancel();
        const delta = Math.min(64, now - last);
        last = now;
        accumulator += (delta / 1000) * timeScale;
        let guard = 0;
        while (accumulator >= fixed && guard < 60 && !finished) {
          stepPhysics(fixed);
          accumulator -= fixed;
          guard += 1;
        }
        paint();
        if (finished) {
          stop();
          resolve();
          return;
        }
        frameId = requestAnimationFrame(tick);
      } catch (error) {
        stop();
        reject(error);
      }
    };
    paint();
    signal?.addEventListener("abort", cancel, { once: true });
    frameId = requestAnimationFrame(tick);
  });
}

function rankLabel(card) {
  return ({ 1: "A", 11: "J", 12: "Q", 13: "K" })[card] || String(card);
}

/* ── Кубики: честная 3D-геометрия, спроецированная в SVG ─────────────────
   Кость поворачивается в 3D, вершины проецируются на плоскость, видимые
   грани рисуются как один монолит: без щелей и «картонных» граней. */
/* [pitch, yaw] — поворот кости, который выводит грань со значением ВВЕРХ
   (в реальном броске выпавшим считается то, что смотрит в небо, а не в камеру) */
const DICE_FACE_ANGLES = {
  1: [-90, 0],
  2: [0, 0],
  3: [90, 90],
  4: [-90, 90],
  5: [180, 0],
  6: [90, 0],
};
const DICE_CAMERA = { pitch: 34, yaw: -20 };
const DICE_STANCE = [{ yaw: -7 }, { yaw: 1 }, { yaw: 8 }];
const DICE_INITIAL_VALUES = [3, 1, 4];
/* оси кувыркания в системе камеры: кость переворачивается в 3D, а не вращается
   вокруг оси экрана; вектор нормируется один раз */
const DIE_SPIN_AXES = [[0.76, 0.58, -0.3], [-0.62, 0.7, 0.34], [0.66, -0.66, 0.36]]
  .map(([x, y, z]) => {
    const length = Math.hypot(x, y, z);
    return [x / length, y / length, z / length];
  });
const DIE_HALF = 24;
const DIE_VIEW = { w: 72, h: 80, cx: 36, cy: 37 };
/* нормаль и касательные каждой грани в системе координат кости */
const DIE_SIDES = [
  { value: 1, n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0] },
  { value: 6, n: [0, 0, -1], u: [-1, 0, 0], v: [0, 1, 0] },
  { value: 3, n: [1, 0, 0], u: [0, 0, -1], v: [0, 1, 0] },
  { value: 4, n: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0] },
  { value: 2, n: [0, 1, 0], u: [1, 0, 0], v: [0, 0, -1] },
  { value: 5, n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1] },
];
const DIE_PIPS = {
  1: [[0, 0]],
  2: [[-1, -1], [1, 1]],
  3: [[-1, -1], [0, 0], [1, 1]],
  4: [[-1, -1], [-1, 1], [1, -1], [1, 1]],
  5: [[-1, -1], [-1, 1], [0, 0], [1, -1], [1, 1]],
  6: [[-1, -1], [-1, 0], [-1, 1], [1, -1], [1, 0], [1, 1]],
};
const DIE_LIGHT = (() => {
  const raw = [-0.36, 0.82, 0.46];
  const length = Math.hypot(raw[0], raw[1], raw[2]);
  return raw.map((axis) => axis / length);
})();

function dieDefs(key) {
  return [
    `<radialGradient id="die-shadow-${key}"><stop offset="0" stop-color="#04140f" stop-opacity=".72"/><stop offset=".46" stop-color="#04140f" stop-opacity=".4"/><stop offset="1" stop-color="#04140f" stop-opacity="0"/></radialGradient>`,
    `<radialGradient id="die-shadow-soft-${key}"><stop offset="0" stop-color="#04120f" stop-opacity=".34"/><stop offset=".62" stop-color="#04120f" stop-opacity=".16"/><stop offset="1" stop-color="#04120f" stop-opacity="0"/></radialGradient>`,
    `<linearGradient id="die-face-${key}" x1=".12" y1="0" x2=".88" y2="1"><stop offset="0" stop-color="#ffffff" stop-opacity=".36"/><stop offset=".46" stop-color="#ffffff" stop-opacity="0"/><stop offset="1" stop-color="#1b2230" stop-opacity=".2"/></linearGradient>`,
    `<radialGradient id="die-pip-${key}" cx=".36" cy=".3" r=".86"><stop offset="0" stop-color="#5f5669"/><stop offset=".42" stop-color="#2b2434"/><stop offset="1" stop-color="#0c0911"/></radialGradient>`,
    `<linearGradient id="die-pip-bevel-${key}" x1=".18" y1="0" x2=".82" y2="1"><stop offset="0" stop-color="#000000" stop-opacity=".45"/><stop offset=".52" stop-color="#000000" stop-opacity="0"/><stop offset="1" stop-color="#eafffb" stop-opacity=".32"/></linearGradient>`,
  ].join("");
}

const dieRad = Math.PI / 180;
const dieRotX = (angle) => [[1, 0, 0], [0, Math.cos(angle), -Math.sin(angle)], [0, Math.sin(angle), Math.cos(angle)]];
const dieRotY = (angle) => [[Math.cos(angle), 0, Math.sin(angle)], [0, 1, 0], [-Math.sin(angle), 0, Math.cos(angle)]];
const dieMul = (left, right) => left.map((row) => right[0].map((_, column) => row
  .reduce((sum, value, index) => sum + value * right[index][column], 0)));
const dieApply = (matrix, [x, y, z]) => matrix.map((row) => row[0] * x + row[1] * y + row[2] * z);
const dieScreen = (vector) => [vector[0], -vector[1]];

/* кватернионы: нужны, чтобы кость кувыркалась в 3D (а не крутилась в плоскости
   экрана) и при этом приземлялась ровно на выпавшее значение */
function dieQuatFromMatrix(matrix) {
  const [[m00, m01, m02], [m10, m11, m12], [m20, m21, m22]] = matrix;
  const trace = m00 + m11 + m22;
  if (trace > 0) {
    const scale = Math.sqrt(trace + 1) * 2;
    return [0.25 * scale, (m21 - m12) / scale, (m02 - m20) / scale, (m10 - m01) / scale];
  }
  if (m00 > m11 && m00 > m22) {
    const scale = Math.sqrt(1 + m00 - m11 - m22) * 2;
    return [(m21 - m12) / scale, 0.25 * scale, (m01 + m10) / scale, (m02 + m20) / scale];
  }
  if (m11 > m22) {
    const scale = Math.sqrt(1 + m11 - m00 - m22) * 2;
    return [(m02 - m20) / scale, (m01 + m10) / scale, 0.25 * scale, (m12 + m21) / scale];
  }
  const scale = Math.sqrt(1 + m22 - m00 - m11) * 2;
  return [(m10 - m01) / scale, (m02 + m20) / scale, (m12 + m21) / scale, 0.25 * scale];
}

function dieQuatToMatrix([w, x, y, z]) {
  const length = Math.hypot(w, x, y, z) || 1;
  const [W, X, Y, Z] = [w / length, x / length, y / length, z / length];
  return [
    [1 - 2 * (Y * Y + Z * Z), 2 * (X * Y - W * Z), 2 * (X * Z + W * Y)],
    [2 * (X * Y + W * Z), 1 - 2 * (X * X + Z * Z), 2 * (Y * Z - W * X)],
    [2 * (X * Z - W * Y), 2 * (Y * Z + W * X), 1 - 2 * (X * X + Y * Y)],
  ];
}

const dieQuatMul = (left, right) => [
  left[0] * right[0] - left[1] * right[1] - left[2] * right[2] - left[3] * right[3],
  left[0] * right[1] + left[1] * right[0] + left[2] * right[3] - left[3] * right[2],
  left[0] * right[2] - left[1] * right[3] + left[2] * right[0] + left[3] * right[1],
  left[0] * right[3] + left[1] * right[2] - left[2] * right[1] + left[3] * right[0],
];

function dieAxisAngle([x, y, z], angle) {
  const half = Math.sin(angle / 2);
  return [Math.cos(angle / 2), x * half, y * half, z * half];
}

function dieQuatSlerp(from, to, amount) {
  const dot = from[0] * to[0] + from[1] * to[1] + from[2] * to[2] + from[3] * to[3];
  const target = dot < 0 ? to.map((value) => -value) : to;
  const cosine = Math.abs(dot);
  if (cosine > 0.9995) {
    const blend = from.map((value, index) => value + (target[index] - value) * amount);
    const length = Math.hypot(...blend) || 1;
    return blend.map((value) => value / length);
  }
  const theta = Math.acos(cosine);
  const sine = Math.sin(theta);
  const first = Math.sin((1 - amount) * theta) / sine;
  const second = Math.sin(amount * theta) / sine;
  return from.map((value, index) => value * first + target[index] * second);
}

function dieMatrix(value, stance) {
  const [pitch, yaw] = DICE_FACE_ANGLES[value] || DICE_FACE_ANGLES[2];
  const camera = dieMul(dieRotX(DICE_CAMERA.pitch * dieRad), dieRotY((DICE_CAMERA.yaw + (stance?.yaw || 0)) * dieRad));
  const facing = dieMul(dieRotX(pitch * dieRad), dieRotY(yaw * dieRad));
  return dieMul(camera, facing);
}

function dieTone(intensity) {
  const base = [249, 243, 230];
  const scale = Math.max(0, Math.min(1.04, 0.8 + 0.24 * intensity));
  return `rgb(${base.map((channel) => Math.round(Math.min(255, channel * scale))).join(",")})`;
}

function dieHull(points) {
  const sorted = [...points].sort((a, b) => (a[0] - b[0]) || (a[1] - b[1]));
  const cross = (origin, first, second) => (first[0] - origin[0]) * (second[1] - origin[1])
    - (first[1] - origin[1]) * (second[0] - origin[0]);
  const build = (list) => {
    const stack = [];
    for (const point of list) {
      while (stack.length >= 2 && cross(stack[stack.length - 2], stack[stack.length - 1], point) <= 0) stack.pop();
      stack.push(point);
    }
    stack.pop();
    return stack;
  };
  return [...build(sorted), ...build([...sorted].reverse())];
}

/* тень считается от «приземлённого» положения, чтобы во время кувыркания она
   не дёргалась вслед за силуэтом */
function dieShadow(value, stance) {
  const matrix = dieMatrix(value, stance);
  const points = [];
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const point = dieScreen(dieApply(matrix, [sx, sy, sz]));
        points.push([point[0] * DIE_HALF, point[1] * DIE_HALF]);
      }
    }
  }
  const hull = dieHull(points);
  const width = Math.max(...hull.map(([x]) => x)) - Math.min(...hull.map(([x]) => x));
  const floor = Math.max(...hull.map(([, y]) => y));
  return { x: DIE_VIEW.cx, y: DIE_VIEW.cy + floor + DIE_HALF * 0.14, width };
}

/* сцена кости для произвольной матрицы поворота: любые значения 1..6 в любом
   ракурсе, точки нарисованы в системе координат своей грани и едут вместе с ней */
function dieMarkup(matrix, key, { shadow, lift = 0 } = {}) {
  const rotate = (vector) => dieApply(matrix, vector);
  const project = (vector, length = DIE_HALF) => {
    const point = dieScreen(rotate(vector));
    return [point[0] * length, point[1] * length];
  };
  const view = ([x, y]) => [DIE_VIEW.cx + x, DIE_VIEW.cy + y];
  const pair = ([x, y]) => `${Math.round(x * 100) / 100},${Math.round(y * 100) / 100}`;
  const num = (number) => (Math.round(number * 100) / 100).toString();

  const corners = [];
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      for (const sz of [-1, 1]) corners.push({ vertex: [sx, sy, sz], point: project([sx, sy, sz]) });
    }
  }
  const hull = dieHull(corners.map((corner) => corner.point));
  const rest = shadow || { x: DIE_VIEW.cx, y: DIE_VIEW.cy + DIE_HALF * 1.2, width: DIE_HALF * 1.7 };
  const height = Math.max(0, Math.min(1, lift));
  const shade = 1 - height * 0.66;
  const spread = 1 - height * 0.34;

  const faces = DIE_SIDES
    .map((side) => ({ side, normal: rotate(side.n) }))
    .filter(({ normal }) => normal[2] > 0.02)
    .sort((first, second) => first.normal[2] - second.normal[2])
    .map(({ side, normal }) => {
      const intensity = Math.max(0, normal[0] * DIE_LIGHT[0] + normal[1] * DIE_LIGHT[1] + normal[2] * DIE_LIGHT[2]);
      const center = view(project(side.n));
      const axisU = project(side.u, DIE_HALF * 2);
      const axisV = project(side.v, DIE_HALF * 2);
      const quad = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]
        .map(([u, v]) => pair([center[0] + axisU[0] * u + axisV[0] * v, center[1] + axisU[1] * u + axisV[1] * v]))
        .join(" ");
      const faceMatrix = `matrix(${num(axisU[0])} ${num(axisU[1])} ${num(axisV[0])} ${num(axisV[1])} `
        + `${num(center[0])} ${num(center[1])})`;
      const pips = (DIE_PIPS[side.value] || DIE_PIPS[1]).map(([column, row]) => {
        const pipX = num(column * 0.285);
        const pipY = num(row * 0.285);
        return `<circle cx="${pipX}" cy="${pipY}" r=".094" fill="url(#die-pip-bevel-${key})"/>`
          + `<circle cx="${pipX}" cy="${pipY}" r=".084" fill="url(#die-pip-${key})"/>`;
      }).join("");
      return `<polygon points="${quad}" fill="${dieTone(intensity)}"/>`
        + `<g transform="${faceMatrix}">`
        + `<rect x="-.5" y="-.5" width="1" height="1" fill="url(#die-face-${key})"/>`
        + pips
        + "</g>";
    })
    .join("");

  const nearest = corners.reduce((best, corner) => (rotate(corner.vertex)[2] > rotate(best.vertex)[2] ? corner : best), corners[0]);
  const edgePath = [0, 1, 2].map((axis) => {
    const neighbor = [...nearest.vertex];
    neighbor[axis] *= -1;
    return `M${pair(view(nearest.point))}L${pair(view(project(neighbor)))}`;
  }).join("");

  const outline = hull.map((point) => pair(view(point))).join(" ");
  const halo = hull.map(([x, y]) => pair(view([x * 1.06, y * 1.06]))).join(" ");

  return `<g opacity="${num(shade)}">`
    + `<ellipse cx="${num(rest.x)}" cy="${num(rest.y + 2)}" rx="${num(rest.width * 0.72 * spread)}" `
    + `ry="${num(rest.width * 0.23 * spread)}" fill="url(#die-shadow-soft-${key})"/>`
    + `<ellipse cx="${num(rest.x)}" cy="${num(rest.y)}" rx="${num(rest.width * 0.44 * spread)}" `
    + `ry="${num(rest.width * 0.12 * spread)}" fill="url(#die-shadow-${key})"/>`
    + "</g>"
    + `<polygon points="${halo}" fill="#05130f" opacity=".42"/>`
    + `<polygon points="${outline}" fill="${dieTone(0.46)}" `
    + `stroke="${dieTone(0.7)}" stroke-width="1.4" stroke-linejoin="round" paint-order="stroke"/>`
    + faces
    + `<path d="${edgePath}" fill="none" stroke="#ffffff" stroke-opacity=".22" stroke-width="1.1" stroke-linecap="round"/>`;
}

function dieSvg(key) {
  return `<svg viewBox="0 0 ${DIE_VIEW.w} ${DIE_VIEW.h}" role="img">`
    + `<defs>${dieDefs(key)}</defs><g class="die-body"></g></svg>`;
}

function renderDieArt(value, stance, key = "0") {
  return `<svg viewBox="0 0 ${DIE_VIEW.w} ${DIE_VIEW.h}" role="img" aria-label="Кубик: ${value}">`
    + `<defs>${dieDefs(key)}</defs>`
    + `<g class="die-body">${dieMarkup(dieMatrix(value, stance), key, { shadow: dieShadow(value, stance) })}</g>`
    + "</svg>";
}

/* перерисовка кадра: defs и сам <svg> переиспользуются, чтобы градиенты не
   пропадали между кадрами и кость не мигала */
function paintDie(cube, matrix, key, options = {}) {
  let body = cube.querySelector(".die-body");
  if (!body) {
    cube.innerHTML = dieSvg(key);
    body = cube.querySelector(".die-body");
  }
  cube.querySelector("svg").setAttribute("aria-label", options.label ? `Кубик: ${options.label}` : "Бросок кубика");
  body.innerHTML = dieMarkup(matrix, key, options);
}

function diceCubes() {
  return [...document.querySelectorAll("#dice-cage .dice-cube")];
}

function settleDice(values, keepPlacement = false) {
  diceCubes().forEach((cube, index) => {
    const stance = DICE_STANCE[index] || DICE_STANCE[0];
    const face = values[index] || 1;
    cube.dataset.value = String(face);
    if (!keepPlacement) {
      cube.style.transform = "";
      cube.style.zIndex = "";
    }
    cube.innerHTML = renderDieArt(face, stance, index);
  });
}

async function rollDice(values, signal) {
  const cubes = diceCubes();
  if (!cubes.length) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    settleDice(values);
    return;
  }
  /* Физика броска по-настоящему: у каждой кости своя начальная скорость,
     гравитация общая, два затухающих отскока с трением, и только после
     второго касания кость замирает ровно на выпавшей грани. Пока кость
     летит, она кувыркается вокруг собственной оси с воздушным торможением;
     при отскоках — короткий «кувырок через ребро». */
  const GRAVITY = 1180;
  /* Воздушный коридор: кубики не должны вылетать за верх стола.
     Высота броска ограничивается свободным местом над костями. */
  let apexCap = 92;
  const cage = cubes[0]?.closest(".dice-cage");
  if (cage) {
    const dieRect = cubes[0].getBoundingClientRect();
    const cageRect = cage.getBoundingClientRect();
    if (dieRect.height > 0 && cageRect.height > 0) {
      const headroom = Math.max(0, dieRect.top - cageRect.top) + (cageRect.height - dieRect.height);
      apexCap = Math.min(92, Math.max(30, headroom * 0.86));
    }
  }
  const dice = cubes.map((cube, index) => {
    const stance = DICE_STANCE[index] || DICE_STANCE[0];
    const landed = values[index] || 1;
    const previous = Number(cube.dataset.value) || landed;
    const random = (min, max) => min + Math.random() * (max - min);
    /* скорость подобрана под гравитацию так, чтобы апогей не пробивал потолок */
    const v0 = Math.min(random(400, 470), Math.sqrt(2 * GRAVITY * apexCap * random(0.86, 1)));
    const flight = (2 * v0) / GRAVITY;
    const bounce1 = (2 * v0 * random(0.4, 0.46)) / GRAVITY;
    const bounce2 = (2 * v0 * random(0.22, 0.28)) / GRAVITY;
    const settleTime = random(0.16, 0.22);
    const totalSpin = random(3.4, 4.6) * Math.PI * 2;
    return {
      cube,
      index,
      landed,
      stance,
      from: dieQuatFromMatrix(dieMatrix(previous, stance)),
      to: dieQuatFromMatrix(dieMatrix(landed, stance)),
      axis: DIE_SPIN_AXES[index % DIE_SPIN_AXES.length],
      shadow: dieShadow(landed, stance),
      v0,
      flight,
      bounce1,
      bounce2,
      settleTime,
      totalSpin,
      vx: random(-58, 58) * (index === 1 ? -1 : 1),
      delay: index * 0.075,
    };
  });
  /* Пересчитываем доли фаз от общей длительности (старт у всех свой). */
  try {
    await animateOverTime(1500, (progress) => {
      dice.forEach((item) => {
        const local = Math.min(1, Math.max(0, (progress * 1.45 - item.delay) / (1.45 - item.delay)));
        const flightEnd = item.flight;
        const bounce1End = flightEnd + item.bounce1;
        const bounce2End = bounce1End + item.bounce2;
        const total = bounce2End + item.settleTime;
        const t = local * total;

        let height;
        let vxNow;
        let blend; // 0 → 1: слёрп от старой грани к выпавшей, фиксируется к первому касанию
        let spinExtra = 0; // дополнительный кувырок на отскоках
        if (t < flightEnd) {
          const u = t / flightEnd;
          height = item.v0 * t - 0.5 * GRAVITY * t * t;
          vxNow = item.vx * (1 - 0.12 * u);
          blend = u * u * (3 - 2 * u);
        } else if (t < bounce1End) {
          const u = (t - flightEnd) / item.bounce1;
          const vb = item.v0 * 0.43;
          const ts = u * item.bounce1;
          height = vb * ts - 0.5 * GRAVITY * ts * ts;
          vxNow = item.vx * 0.55 * (1 - 0.3 * u);
          blend = 1;
          spinExtra = Math.sin(Math.PI * 2.2 * u) * Math.exp(-2.6 * u) * 0.7;
        } else if (t < bounce2End) {
          const u = (t - bounce1End) / item.bounce2;
          const vb = item.v0 * 0.25;
          const ts = u * item.bounce2;
          height = vb * ts - 0.5 * GRAVITY * ts * ts;
          vxNow = item.vx * 0.3 * (1 - 0.3 * u);
          blend = 1;
          spinExtra = Math.sin(Math.PI * 2.8 * u) * Math.exp(-3.2 * u) * 0.42;
        } else {
          const u = Math.min(1, (t - bounce2End) / item.settleTime);
          height = 0;
          /* трение о сукно: кость докатывается и останавливается там, где упала */
          vxNow = item.vx * 0.3 * (1 - 0.35 * u);
          blend = 1;
          spinExtra = Math.sin(Math.PI * 2.4 * u) * Math.exp(-4.5 * u) * 0.22;
        }
        /* вращение: быстрое на взлёте, воздушное торможение, на отскоках
           докрутка, в конце — точная остановка */
        const spinEase = 1 - Math.pow(1 - Math.min(1, t / total), 1.9);
        const spin = item.totalSpin * spinEase + spinExtra;
        const quat = dieQuatMul(dieAxisAngle(item.axis, spin), dieQuatSlerp(item.from, item.to, blend));
        const settleTilt = t > bounce2End
          ? Math.sin(Math.PI * 2.2 * Math.min(1, (t - bounce2End) / item.settleTime)) * Math.exp(-5 * Math.min(1, (t - bounce2End) / item.settleTime)) * 4
          : 0;
        const lift = Math.min(1, height / 64);
        paintDie(item.cube, dieQuatToMatrix(quat), item.index, { shadow: item.shadow, lift });
        item.cube.style.zIndex = String(10 + Math.round(Math.max(0, height)));
        item.cube.style.transform =
          `translate3d(${vxNow.toFixed(2)}px, ${(-height).toFixed(2)}px, 0) rotate(${(vxNow * 0.22 + settleTilt).toFixed(2)}deg)`;
      });
    }, signal);
  } finally {
    /* Кости остаются там, куда упали: позиция последнего кадра сохраняется,
       а не сбрасывается в исходную расстановку. */
    settleDice(values, true);
  }
}

/* ── Монетка: физика подбрасывания ─────────────────────────────
   Монета кувыркается через ребро вокруг горизонтальной оси (rotateX —
   как настоящая монета, брошенная вверх). Таймлайн единый и целиком
   ведётся из JS: взлёт, торможение гравитацией, падение, два
   затухающих отскока от лотка и мягкая доводка на выпавшую грань.
   Скорость вращения плавно затухает по ходу полёта, поэтому в конце
   монета останавливается точно на 1800° (орёл) или 1980° (решка)
   без рывка и подмены грани. */
function coinTossFaceLabel(tails) {
  return tails ? t("РЕШКА", "TAILS") : t("ОРЁЛ", "HEADS");
}

function setCoinEdgeOpacity(edge, opacity) {
  if (edge) edge.style.opacity = opacity.toFixed(3);
}

async function animateCoinToss(tails, signal) {
  const coin = document.querySelector("#coin-spinner");
  if (!coin) return;
  const stage = coin.closest(".coin-stage");
  const shadow = document.querySelector(".cn-coin-shadow");
  const label = document.querySelector("#coin-label");
  const caption = document.querySelector("#coin-caption");
  const edge = coin.querySelector(":scope > .coin-edge");
  const faces = [...coin.querySelectorAll(".coin-face")];
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const resultLabel = coinTossFaceLabel(tails);
  /* 5 полных оборотов для орла и 5,5 — для решки: оба угла кратны 180°
     и дают ровно нужную грань к камере. */
  const totalRotation = tails ? 1980 : 1800;

  coin.classList.remove("show-tails", "show-heads", "coin-flipping", "coin-edge-on");
  coin.dataset.face = "heads";
  coin.style.transform = "translateY(0px) rotateX(0deg)";
  setCoinEdgeOpacity(edge, 0);
  if (edge) edge.style.transform = "none";
  faces.forEach((face) => { face.style.opacity = ""; });
  if (stage) stage.classList.remove("coin-landed");
  if (shadow) { shadow.style.transform = ""; shadow.style.opacity = ""; }
  if (label) label.textContent = coinTossFaceLabel(false);
  if (caption) caption.textContent = t("ОРЁЛ ИЛИ РЕШКА", "HEADS OR TAILS");

  if (reduced) {
    coin.style.transform = `rotateX(${totalRotation}deg)`;
    coin.dataset.face = tails ? "tails" : "heads";
    coin.classList.add(tails ? "show-tails" : "show-heads");
    if (stage) stage.classList.add("coin-landed");
    if (label) label.textContent = resultLabel;
    if (caption) caption.textContent = resultLabel;
    return;
  }

  /* Апогей ограничен свободным местом над монетой внутри сцены,
     чтобы подброс не резался верхней границей стола. */
  const coinRect = coin.getBoundingClientRect();
  const coinSize = coinRect.height || 150;
  let apex = 56;
  if (stage) {
    const stageRect = stage.getBoundingClientRect();
    const headroom = Math.max(0, coinRect.top - stageRect.top);
    const scalePad = coinSize * 0.045; // запас под scale(1.06) в верхней точке
    /* Если сцена совсем низкая, лучше подбросить без подъёма, чем обрезать
       монету верхней границей стола. */
    apex = Math.min(92, Math.max(0, (headroom - scalePad) * 0.86));
  }

  /* Время взлёта фиксировано (~0.78 с), гравитация подбирается под
     доступный апогей: на низком экране подброс ниже, но такой же
     по темпу. Отскоки — те же параболы с долей высоты 14% и 4,5%. */
  const FLIGHT = 0.78;
  const gravity = (8 * apex) / (FLIGHT * FLIGHT);
  const V0 = (gravity * FLIGHT) / 2;
  const BOUNCE_1 = 0.14;
  const BOUNCE_2 = 0.045;
  const B1 = FLIGHT * Math.sqrt(BOUNCE_1);
  const B2 = FLIGHT * Math.sqrt(BOUNCE_2);
  const SETTLE = 0.26;
  const TOTAL = FLIGHT + B1 + B2 + SETTLE;
  const vb1 = V0 * Math.sqrt(BOUNCE_1);
  const vb2 = V0 * Math.sqrt(BOUNCE_2);

  /* Угол вращения: s(u) = 1 - (1 - u)^1.9. Скорость максимальна на
     старте и плавно гаснет к посадке, последние ~70° монета
     докручивает уже у лотка и замирает точно на нужной грани. */
  const spinAt = (time) => {
    const u = Math.min(1, Math.max(0, time / TOTAL));
    return 1 - Math.pow(1 - u, 1.9);
  };

  coin.classList.add("coin-flipping");

  await animateOverTime(TOTAL * 1000, (progress) => {
    const time = progress * TOTAL;
    let y = 0;
    let rock = 0;
    if (time < FLIGHT) {
      y = V0 * time - 0.5 * gravity * time * time;
    } else if (time < FLIGHT + B1) {
      const ts = time - FLIGHT;
      y = vb1 * ts - 0.5 * gravity * ts * ts;
    } else if (time < FLIGHT + B1 + B2) {
      const ts = time - FLIGHT - B1;
      y = vb2 * ts - 0.5 * gravity * ts * ts;
    } else {
      const u = Math.min(1, (time - FLIGHT - B1 - B2) / SETTLE);
      rock = Math.sin(u * Math.PI * 4) * Math.exp(-5 * u) * 2.4;
    }
    const angle = totalRotation * spinAt(time);
    const air = apex > 0 ? Math.max(0, Math.min(1, y / apex)) : 0;
    const scale = 1 + 0.06 * air;
    coin.style.transform =
      `translateY(${(-y).toFixed(2)}px) rotateX(${angle.toFixed(2)}deg) rotateZ(${rock.toFixed(2)}deg) scale(${scale.toFixed(3)})`;
    /* Ребро проявляется плавно, когда монета встаёт к камере боком:
       полоска разворачивается навстречу камере (контр-вращение),
       а грани на этот момент мягко гаснут, чтобы не спорить с ребром. */
    const edgeT = Math.min(1, Math.abs(Math.cos((angle * Math.PI) / 180)) / 0.3);
    const edgeFade = 1 - edgeT;
    const edgeAlpha = edgeFade * edgeFade * (3 - 2 * edgeFade);
    setCoinEdgeOpacity(edge, edgeAlpha);
    if (edge) edge.style.transform = `rotateX(${(-angle).toFixed(2)}deg)`;
    for (const face of faces) face.style.opacity = (1 - edgeAlpha).toFixed(3);
    if (shadow) {
      const grow = 1 - 0.42 * air;
      shadow.style.transform = `scaleX(${grow.toFixed(3)})`;
      shadow.style.opacity = (0.88 - 0.46 * air).toFixed(3);
    }
  }, signal);

  /* Результат: монета ровно на выпавшей стороне, лоток «принял» бросок. */
  coin.style.transform = `translateY(0px) rotateX(${totalRotation}deg)`;
  coin.classList.remove("coin-flipping", "coin-edge-on");
  coin.classList.add(tails ? "show-tails" : "show-heads");
  coin.dataset.face = tails ? "tails" : "heads";
  setCoinEdgeOpacity(edge, 0);
  if (edge) edge.style.transform = "none";
  faces.forEach((face) => { face.style.opacity = ""; });
  if (stage) stage.classList.add("coin-landed");
  if (shadow) { shadow.style.transform = ""; shadow.style.opacity = ""; }
  if (label) label.textContent = resultLabel;
  if (caption) caption.textContent = resultLabel;
}

/* ── Рулетка: шарик живёт по единому таймлайну ─────────────────────────
   Фазы: выброс на внешнюю дорожку и разгон против часовой (колесо — по
   часовой), сход на ротор с тремя затухающими подскоками, захват
   выигрышной ячейкой и короткий дребезг между перегородками. Всё
   считается в одном rAF-цикле, поэтому в момент посадки шарик уже
   движется вместе с колесом — без рывка и «прилипания» поверх номеров. */
const ROULETTE_SPIN_TOTAL = 3.6; // секунды

async function animateRouletteSpin(outcome, signal) {
  const stage = document.querySelector("#roulette-stage");
  const wheel = document.querySelector("#roulette-wheel");
  const ball = document.querySelector("#roulette-ball");
  const pockets = document.querySelector("#roulette-pockets");
  const resultCard = document.querySelector("#roulette-result-card");
  if (resultCard) resultCard.classList.remove("rl-win", "rl-loss");
  const metrics = rouletteBallMetrics();
  if (!wheel || !ball || !metrics) return;

  const TOTAL = ROULETTE_SPIN_TOTAL;
  const step = 360 / rouletteWheelOrder.length;
  const pocketIndex = Math.max(0, rouletteWheelOrder.indexOf(outcome.number));
  const pocketBase = (pocketIndex + 0.5) * step;
  const offset = Number(outcome.landingOffsetDegrees) || 0;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* Колесо стартует с текущего угла (без скачка) и докручивает 4 оборота
     так, чтобы выигрышная ячейка встала под указатель. */
  const startWheel = rouletteWheelRotation;
  const startWheelMod = ((startWheel % 360) + 360) % 360;
  const targetWheelMod = (((-pocketBase - offset) % 360) + 360) % 360;
  const wheelDelta = ((targetWheelMod - startWheelMod + 360) % 360) + 360 * 4;

  /* Шарик стартует из ячейки прошлого результата (или из зеро). */
  const prevIndex = rouletteLastOutcomeNumber === null
    ? -1
    : rouletteWheelOrder.indexOf(rouletteLastOutcomeNumber);
  const startBall = prevIndex < 0
    ? 0.5 * step
    : (prevIndex + 0.5) * step + startWheel + rouletteLastLandingOffset;

  const wheelEase = (u) => 1 - Math.pow(1 - Math.min(1, Math.max(0, u)), 2.35);
  const ballEase = (u) => 1 - Math.pow(1 - Math.min(1, Math.max(0, u)), 2.2);
  const wheelAt = (time) => startWheel + wheelDelta * wheelEase(time / TOTAL);

  const launchEnd = TOTAL * 0.12;   // выброс с ячейки на внешнюю дорожку
  const dropStart = TOTAL * 0.46;   // конец орбиты по дорожке
  const dropEnd = TOTAL * 0.58;     // падение на ротор
  const settleTime = TOTAL * 0.8;   // захват выигрышной ячейкой
  const hopWindow = settleTime - dropEnd;

  const { trackRadius, restRadius } = metrics;
  const hopHeights = [0.5, 0.2, 0.07];
  const hopShares = [0.42, 0.32, 0.26];

  const radialAt = (time) => {
    if (time <= 0) return { radius: restRadius, lift: 0 };
    if (time < launchEnd) {
      const u = time / launchEnd;
      const rise = 1 - Math.pow(1 - u, 2);
      return { radius: restRadius + (trackRadius - restRadius) * rise, lift: 0 };
    }
    if (time <= dropStart) return { radius: trackRadius, lift: 0 };
    if (time < dropEnd) {
      const u = (time - dropStart) / (dropEnd - dropStart);
      const fall = u * u;
      return { radius: trackRadius + (restRadius - trackRadius) * fall, lift: 0 };
    }
    const gap = trackRadius - restRadius;
    let cursor = dropEnd;
    for (let i = 0; i < hopHeights.length; i += 1) {
      const span = hopWindow * hopShares[i];
      if (time < cursor + span || i === hopHeights.length - 1) {
        const u = Math.min(1, Math.max(0, (time - cursor) / span));
        const arc = 4 * u * (1 - u);
        const height = hopHeights[i] * arc;
        return { radius: restRadius + gap * height, lift: height };
      }
      cursor += span;
    }
    return { radius: restRadius, lift: 0 };
  };

  /* Дребезг в ячейке: шарик приходит с нулевой угловой скоростью, а ротор
     ещё катится — шарик отскакивает от перегородки и затухает ровно в
     выигрышной ячейке (со случайным смещением offset). */
  const rattleOmega = 30;
  const rattleDecay = 7.5;
  const wheelSpeedAtSettle = (wheelDelta * 2.35 * Math.pow(1 - settleTime / TOTAL, 1.35)) / TOTAL;
  const rattleAmp = Math.min(step * 0.36, wheelSpeedAtSettle / rattleOmega);
  const pocketHalf = step * 0.48;

  const baseAtSettle = pocketBase + wheelAt(settleTime) + offset;
  const targetMod = ((baseAtSettle % 360) + 360) % 360;
  const startBallMod = ((startBall % 360) + 360) % 360;
  /* 5–6 оборотов против часовой; к моменту захвата угол шарика совпадает
     с выигрышной ячейкой. */
  const ballTravel = ((startBallMod - targetMod + 360) % 360) + 360 * 5;

  const ballAt = (time) => {
    if (time < settleTime) {
      return startBall - ballTravel * ballEase(time / settleTime);
    }
    const s = time - settleTime;
    const rattle = -rattleAmp * Math.exp(-rattleDecay * s) * Math.sin(rattleOmega * s);
    const inside = Math.max(-pocketHalf, Math.min(pocketHalf, offset + rattle));
    return pocketBase + wheelAt(time) + inside;
  };

  const apply = (wheelAngle, ballAngle, radius, lift) => {
    wheel.style.transform = `rotate(${wheelAngle.toFixed(2)}deg)`;
    ball.style.transform = rouletteBallTransform(ballAngle, radius, lift);
    ball.style.setProperty("--rl-ball-lift", lift.toFixed(3));
  };

  const finish = () => {
    const restWheel = ((startWheel + wheelDelta) % 360 + 360) % 360;
    const restAngle = pocketBase + restWheel + offset;
    rouletteWheelRotation = restWheel;
    rouletteLastOutcomeNumber = outcome.number;
    rouletteLastLandingOffset = offset;
    wheel.style.transition = "none";
    ball.style.transition = "none";
    wheel.style.transform = `rotate(${restWheel.toFixed(2)}deg)`;
    ball.style.setProperty("--rl-ball-lift", "0");
    ball.style.transform = rouletteBallTransform(restAngle, restRadius, 0);
    pockets?.classList.remove("pockets-glow");
    stage?.classList.remove("rl-spinning");
  };

  wheel.style.transition = "none";
  ball.style.transition = "none";
  ball.style.setProperty("--rl-ball-radius", `${restRadius}px`);

  if (reduced) {
    finish();
    return;
  }

  stage?.classList.add("rl-spinning");
  pockets?.classList.add("pockets-glow");
  apply(startWheel, startBall, restRadius, 0);

  await animateOverTime(TOTAL * 1000, (progress) => {
    const time = progress * TOTAL;
    const wheelAngle = wheelAt(time);
    if (time < settleTime) {
      const radial = radialAt(time);
      apply(wheelAngle, ballAt(time), radial.radius, radial.lift);
    } else {
      apply(wheelAngle, ballAt(time), restRadius, 0);
    }
  }, signal);

  finish();
}

async function animateOutcome(game, outcome, signal) {
  if (game === "slots") {
    const cylinders = [...document.querySelectorAll(".slot-cylinder")];
    for (let index = 0; index < cylinders.length; index += 1) {
      const cylinder = cylinders[index];
      const track = cylinder.querySelector(".slot-track");
      track.style.animation = "none";
      track.style.transform = "translateY(0)";
      cylinder.classList.add("reel-running");
      await wait(420 + index * 260, signal);
      cylinder.classList.remove("reel-running");
      track.replaceChildren();
      const symbols = ["★", "♣", "♦", "♠", "◆", "7"];
      for (let itemIndex = 0; itemIndex < 7; itemIndex += 1) {
        const item = document.createElement("span");
        item.textContent = itemIndex === 6 ? outcome.reels[index] : symbols[(itemIndex + index * 2) % symbols.length];
        track.append(item);
      }
      track.style.animation = "none";
      const reelItem = track.firstElementChild;
      const reelItemHeight = reelItem ? reelItem.getBoundingClientRect().height : 118;
      const reelOffset = -Math.round(6 * (reelItemHeight || 118));
      track.style.setProperty("--reel-offset", `${reelOffset}px`);
      track.style.transform = `translateY(${reelOffset}px)`;
      track.style.animation = "slot-stop-reel 420ms cubic-bezier(.16,.8,.24,1) both";
    }
    await wait(450, signal);
    document.querySelectorAll(".slot-cylinder").forEach((cylinder, index) => {
      cylinder.queryState = outcome.reels[index];
      cylinder.classList.add(outcome.won ? "reel-win" : "reel-stop");
    });
    document.querySelector("#slot-payline").textContent = outcome.bankLimited
      ? `${outcome.reels.join(", ")} — БАНК АВТОМАТА ОГРАНИЧИЛ ВЫПЛАТУ`
      : `${outcome.reels.join(", ")} — ${outcome.won ? "ВЫИГРЫШНАЯ КОМБИНАЦИЯ" : "КОМБИНАЦИЯ НЕ СОВПАЛА"}`;
  } else if (game === "roulette") {
    const resultCard = document.querySelector("#roulette-result-card");
    await animateRouletteSpin(outcome, signal);
    if (resultCard) resultCard.classList.add(outcome.won ? "rl-win" : "rl-loss");
    const outcomeEl = document.querySelector("#roulette-outcome");
    outcomeEl.textContent = outcome.number;
    outcomeEl.className = "roulette-outcome";
    outcomeEl.classList.add(outcome.color);
    const outcomeLabel = document.querySelector("#roulette-outcome-label");
    if (outcomeLabel) outcomeLabel.textContent = outcome.color === "green" ? "ЗЕРО" : outcome.color === "red" ? "КРАСНОЕ" : "ЧЁРНОЕ";
    const outcomeNote = document.querySelector("#roulette-outcome-color");
    if (outcomeNote) outcomeNote.textContent = outcome.won ? "СТАВКА СЫГРАЛА" : "СТАВКА НЕ СЫГРАЛА";
    pushRouletteHistory(outcome.number, outcome.color);
  } else if (game === "limbo") {
    const result = document.querySelector("#limbo-result");
    const target = document.querySelector("#limbo-target-display");
    target.textContent = formatMultiplierText(outcome.targetMultiplier);
    const fill = document.querySelector("#limbo-meter-fill");
    const lift = document.querySelector("#limbo-lift");
    const duration = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 1150;
    await animateOverTime(duration, (progress) => {
      const value = 1 + (outcome.resultMultiplier - 1) * (1 - (1 - progress) ** 3);
      result.textContent = formatMultiplierText(value);
      /* ствол заливается снизу: игла поднимается вместе с множителем */
      const percent = Math.min(100, limboScalePercent(value));
      if (fill) fill.style.height = `${percent}%`;
      if (lift) lift.style.bottom = `${percent}%`;
    }, signal);
    document.querySelector("#limbo-stage").classList.add(outcome.won ? "limbo-win" : "limbo-loss");
    syncLimboGate(outcome.targetMultiplier);
    const resultStatus = document.querySelector("#limbo-result-status");
    resultStatus.textContent = outcome.won
      ? t("ЦЕЛЬ ПРОЙДЕНА", "TARGET CLEARED")
      : t("ЦЕЛЬ НЕ ДОСТИГНУТА", "TARGET MISSED");
  } else if (game === "hilo") {
    const nextCard = document.querySelector("#hilo-next");
    nextCard.classList.add("card-turning");
    await wait(500, signal);
    document.querySelector("#hilo-next-rank").textContent = rankLabel(outcome.next);
    document.querySelector("#hilo-next-suit").textContent = outcome.nextSuit;
    nextCard.classList.remove("card-turning");
    nextCard.classList.add(outcome.won ? "card-win" : "card-loss");
    nextCard.classList.add("is-open");
    const currentCard = document.querySelector("#hilo-card");
    const nextRed = outcome.nextSuit === "♥" || outcome.nextSuit === "♦";
    const currentRed = outcome.currentSuit === "♥" || outcome.currentSuit === "♦";
    nextCard.classList.toggle("is-red", nextRed);
    if (currentCard) currentCard.classList.toggle("is-red", currentRed);
    nextCard.setAttribute("aria-label", `Следующая карта: ${rankLabel(outcome.next)} ${outcome.nextSuit}`);
    document.querySelector("#hilo-rank").textContent = rankLabel(outcome.current);
    document.querySelector("#hilo-suit").textContent = outcome.currentSuit;
    document.querySelector(".hilo-direction").innerHTML = `${outcome.tied ? "=" : outcome.won ? "✓" : "×"}<span>${outcome.tied ? "РАВНО" : outcome.won ? "УГАДАЛ" : "МИМО"}</span>`;
  } else if (game === "keno") {
    const row = document.querySelector("#keno-draw-row");
    row.replaceChildren();
    for (const number of outcome.drawn) {
      const ball = document.createElement("span");
      ball.className = "keno-drawn";
      ball.textContent = String(number).padStart(2, "0");
      if (outcome.selected.includes(number)) ball.classList.add("keno-match");
      row.append(ball);
      const tile = [...document.querySelectorAll(".keno-number")]
        .find((cell) => Number(cell.textContent) === number);
      tile?.classList.add("drawn");
      if (outcome.selected.includes(number)) tile?.classList.add("match");
      await wait(150, signal);
    }
    document.querySelector("#keno-hit-count").textContent = `${outcome.hits} / ${outcome.pickCount}`;
    document.querySelector("#keno-draw-row").classList.toggle("keno-draw-win", outcome.won);
  } else if (game === "dice") {
    const values = outcome.dice;
    await rollDice(values, signal);
    const throwBadge = document.querySelector("#dice-throw");
    const diceStage = document.querySelector("#dice-stage");
    if (throwBadge && diceStage) {
      const throws = Number(diceStage.dataset.throws || 0) + 1;
      diceStage.dataset.throws = String(throws);
      throwBadge.textContent = `THROW ${String(throws).padStart(2, "0")}`;
    }
    document.querySelector("#dice-score").textContent = outcome.roll;
    diceStage.classList.add(outcome.won ? "result-win" : "result-loss");
  } else if (game === "coinflip") {
    await animateCoinToss(outcome.result === "tails", signal);
  }
}

function addRecent() {
  if (appRoutePath(location.pathname) === "/history") void loadHistory();
}

/* История не считает «чистый выигрыш/проигрыш» — калькулятор убран.
   Осталась одна сводка: сколько раундов сохранено на сервере и сколько
   строк показано на экране. */
function renderHistorySummary(summary = {}) {
  const rounds = Number(summary.rounds || 0);
  const roundsNode = document.querySelector("#history-rounds");
  if (roundsNode) roundsNode.textContent = (Number.isFinite(rounds) ? rounds : 0).toLocaleString(locale());
  if (historySummary) historySummary.classList.toggle("history-summary-empty", !rounds);
}

function updateHistoryShown(count) {
  const shown = document.querySelector("#history-shown");
  if (!shown) return;
  shown.textContent = Number(count || 0).toLocaleString(locale());
}

function renderHistory(items, append = false) {
  if (!append) recentList.replaceChildren();
  if (!append && !items.length) {
    const empty = document.createElement("div");
    empty.className = "history-empty";
    empty.textContent = t("Сыграй первый раунд — он появится здесь.", "Play your first round and it will appear here.");
    recentList.append(empty);
    return;
  }
  for (const play of items) {
    const row = document.createElement("article");
    row.className = "history-row";
    const label = document.createElement("div");
    label.className = "history-game";
    const gameTitle = games[play.game]?.title || t("Игра", "Game");
    const gameIcon = document.createElement("span");
    gameIcon.className = "history-game-icon";
    gameIcon.textContent = gameTitle.slice(0, 1);
    const description = document.createElement("span");
    const title = document.createElement("b");
    title.textContent = gameTitle;
    const details = document.createElement("small");
    details.textContent = isEnglish()
      ? `${new Date(play.settledAt).toLocaleString(locale())}, stake ${coinsText(play.wager)}, payout ${coinsText(play.payout)}`
      : `${new Date(play.settledAt).toLocaleString(locale())}, ставка ${coinsText(play.wager)}, выплата ${coinsText(play.payout)}`;
    description.append(title, details);
    label.append(gameIcon, description);
    const outcome = document.createElement("span");
    const net = Number.isFinite(play.net) ? play.net : Number(play.payout) - Number(play.wager);
    outcome.className = `history-payout ${net > 0 ? "recent-win" : net < 0 ? "recent-loss" : ""}`;
    outcome.textContent = `${net > 0 ? "+" : net < 0 ? "−" : ""}${coinsText(Math.abs(net))}`;
    row.append(label, outcome);
    recentList.append(row);
  }
  updateHistoryShown(recentList.querySelectorAll(".history-row").length);
}

async function loadHistory(append = false) {
  if (historyRequestPending) {
    historyReloadRequested = true;
    return;
  }
  if (!account) {
    historyCursor = null;
    historyMoreButton.classList.add("hidden");
    recentList.replaceChildren();
    renderHistorySummary();
    const empty = document.createElement("div");
    empty.className = "history-empty";
    empty.textContent = t("Войди в аккаунт, чтобы посмотреть историю игр.", "Sign in to see your game history.");
    recentList.append(empty);
    return;
  }

  historyRequestPending = true;
  historyMoreButton.disabled = true;
  historyError.textContent = "";
  if (!append) {
    historyCursor = null;
    historyMoreButton.classList.add("hidden");
    renderHistory([]);
  }
  try {
    const query = new URLSearchParams({ limit: "20" });
    if (append && historyCursor !== null) query.set("before", String(historyCursor));
    const page = await apiGet(`/api/history?${query}`);
    renderHistorySummary(page.summary);
    renderHistory(page.items, append);
    historyCursor = page.nextCursor;
    historyMoreButton.classList.toggle("hidden", historyCursor === null);
  } catch (error) {
    historyError.textContent = error.message;
  } finally {
    historyRequestPending = false;
    historyMoreButton.disabled = false;
    if (historyReloadRequested) {
      historyReloadRequested = false;
      void loadHistory();
    }
  }
}

historyMoreButton.addEventListener("click", () => void loadHistory(true));

function statusLabel(status) {
  return ({
    pending: t("Ожидает решения администратора", "Awaiting administrator decision"),
    credited: t("Зачислено", "Credited"),
    approved: t("Одобрено, монеты списаны", "Approved, coins debited"),
    rejected: t("Отклонено, монеты возвращены", "Rejected, coins returned"),
  })[status] || status;
}

function renderWalletTransactions(wallet) {
  /* Блок «операции аккаунта» убран из кошелька: единственный экран денег —
     это сводка баланса и две карточки пополнения/вывода. */
  const container = document.querySelector("#wallet-transactions");
  if (!container) return;
  container.replaceChildren();
  const entries = [
    ...wallet.deposits.map((entry) => ({ ...entry, kind: t("Пополнение", "Top-up") })),
    ...wallet.withdrawals.map((entry) => ({ ...entry, kind: t("Вывод", "Withdrawal") })),
  ].sort((left, right) => new Date(right.createdAt) - new Date(left.createdAt));
  if (!entries.length) {
    const empty = document.createElement("div");
    empty.className = "history-empty";
    empty.textContent = t("Здесь появятся пополнения и заявки на вывод.", "Top-ups and withdrawal requests will appear here.");
    container.append(empty);
    return;
  }
  const depositLabel = t("Пополнение", "Top-up");
  for (const entry of entries) {
    const row = document.createElement("article");
    row.className = "wallet-transaction";
    const summary = document.createElement("div");
    const heading = document.createElement("b");
    heading.textContent = `${entry.kind}, ${coinsText(entry.coins)}`;
    const detail = document.createElement("small");
    detail.textContent = `${new Date(entry.createdAt).toLocaleString(locale())}, ${statusLabel(entry.status)}`;
    summary.append(heading, detail);
    const amount = document.createElement("span");
    amount.className = "wallet-transaction-amount";
    if (entry.kind === depositLabel) {
      amount.textContent = `+${coinsText(entry.coins)}`;
    } else if (entry.status === "rejected") {
      amount.textContent = isEnglish()
        ? `+${coinsText(entry.coins)} returned`
        : `+${coinsText(entry.coins)} возвращено`;
    } else {
      amount.textContent = `−${coinsText(entry.coins)}`;
    }
    row.append(summary, amount);
    container.append(row);
  }
}

async function loadWallet() {
  if (!account) return;
  try {
    const wallet = await apiGet("/api/wallet");
    updateAccount(wallet.account);
    sbpQrConfigured = Boolean(wallet.payments?.sbpQrConfigured);
    const totalCoins = Number(wallet.account.coins || 0);
    const mainNode = document.querySelector("#wallet-main");
    if (mainNode) mainNode.textContent = totalCoins.toLocaleString(locale(), { maximumFractionDigits: 2 });
    const frozenNode = document.querySelector("#wallet-frozen");
    if (frozenNode) frozenNode.textContent = Number(wallet.account.frozenCoins || 0).toLocaleString(locale(), { maximumFractionDigits: 2 });
    const qr = document.querySelector("#sbp-qr");
    qr.classList.toggle("hidden", !sbpQrConfigured);
    document.querySelector("#sbp-not-configured").classList.toggle("hidden", sbpQrConfigured);
    if (sbpQrConfigured) qr.src = "/api/sbp/qr.png";
    else qr.removeAttribute("src");
    document.querySelector("#withdraw-form button[type=submit]").disabled = withdrawalSubmitting || wallet.account.coins <= 0;
    renderWalletTransactions(wallet);
  } catch (error) {
    document.querySelector("#deposit-feedback").textContent = error.message;
  }
}

const sbpModal = document.querySelector("#sbp-modal");
function closeSbpModal() {
  sbpModal.classList.add("hidden");
  document.querySelector("#open-sbp-topup").focus();
}
document.querySelector("#open-sbp-topup").addEventListener("click", () => {
  sbpModal.classList.remove("hidden");
  document.querySelector("#sbp-modal-close").focus();
});
document.querySelector("#sbp-modal-close").addEventListener("click", closeSbpModal);
sbpModal.addEventListener("click", (event) => {
  if (event.target === sbpModal) closeSbpModal();
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !sbpModal.classList.contains("hidden")) closeSbpModal();
});

document.querySelector("#withdraw-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (withdrawalSubmitting) return;
  withdrawalSubmitting = true;
  const submitButton = document.querySelector("#withdraw-form button[type=submit]");
  submitButton.disabled = true;
  const feedback = document.querySelector("#withdraw-feedback");
  feedback.textContent = "";
  const payload = { coins: document.querySelector("#withdraw-amount").value };
  try {
    const result = await apiRequest("/api/withdrawals", {
      ...payload,
      requestId: walletRequestId("withdrawal", payload),
    });
    walletRequestIds.delete("withdrawal");
    updateAccount(result.account);
    feedback.textContent = t("Заявка отправлена. Монеты заморожены до решения администратора.", "Request submitted. The coins are frozen until an administrator decides.");
    document.querySelector("#withdraw-form").reset();
    await loadWallet();
  } catch (error) {
    feedback.textContent = error.message;
    if (error.status && error.status < 500) walletRequestIds.delete("withdrawal");
    if (!error.status || error.status >= 500) void loadWallet();
  } finally {
    withdrawalSubmitting = false;
    submitButton.disabled = !account || account.coins <= 0;
  }
});

document.querySelector("#wallet-refresh")?.addEventListener("click", loadWallet);
setInterval(() => {
  if (account && appRoutePath(location.pathname) === "/wallet") void loadWallet();
}, 15_000);
function resetOutcomeState() {
  const board = document.querySelector("#game-board");
  clearPlinkoBucketHighlight();
  const staleClasses = [
    "bucket-hit", "reel-win", "reel-stop", "limbo-win", "limbo-loss",
    "sl-meter-win",
    "card-win", "card-loss", "mine-safe", "mine-hit", "mine-shown",
    "win", "loss", "push", "result-win", "result-loss", "flight-cashed",
    "flight-crashed", "plane-crashed", "explosion-burst", "pockets-glow",
    "tower-safe", "tower-trap", "drawn", "match",
    "is-red", "is-open",
  ];
  board.querySelectorAll("*").forEach((element) => element.classList.remove(...staleClasses));
  const coin = board.querySelector("#coin-spinner");
  if (coin) {
    coin.classList.remove("show-tails", "show-heads", "coin-flipping", "coin-edge-on");
    coin.dataset.face = "heads";
    coin.style.transition = "none";
    coin.style.transform = "translateY(0px) rotateX(0deg)";
    const coinEdge = coin.querySelector(":scope > .coin-edge");
    if (coinEdge) { coinEdge.style.opacity = "0"; coinEdge.style.transform = "none"; }
    board.querySelectorAll(".coin-face").forEach((face) => { face.style.opacity = ""; });
    void coin.offsetWidth;
    coin.style.removeProperty("transition");
    const coinLabel = board.querySelector("#coin-label");
    if (coinLabel) coinLabel.textContent = t("ОРЁЛ", "HEADS");
    const coinCaption = board.querySelector("#coin-caption");
    if (coinCaption) coinCaption.textContent = t("ОРЁЛ ИЛИ РЕШКА", "HEADS OR TAILS");
    const coinShadow = board.querySelector(".cn-coin-shadow");
    if (coinShadow) { coinShadow.style.transform = ""; coinShadow.style.opacity = ""; }
  }
  const coinStage = board.querySelector(".coin-stage");
  if (coinStage) {
    coinStage.classList.remove("coin-landed");
  }
  const outcome = board.querySelector("#roulette-outcome");
  if (outcome) {
    outcome.textContent = "?";
    outcome.className = "roulette-outcome";
  }
  const outcomeLabel = board.querySelector("#roulette-outcome-label");
  if (outcomeLabel) outcomeLabel.textContent = t("ОЖИДАНИЕ", "WAITING");
  const outcomeNote = board.querySelector("#roulette-outcome-color");
  if (outcomeNote) outcomeNote.textContent = t("Брось ставку и крути", "Place a bet and spin");
  const resultCard = board.querySelector("#roulette-result-card");
  if (resultCard) resultCard.classList.remove("rl-win", "rl-loss");
  const rouletteStage = board.querySelector("#roulette-stage");
  if (rouletteStage) rouletteStage.classList.remove("rl-spinning");
}

playButton.addEventListener("click", async () => {
  if (!account) {
    openAuth("register");
    showMessage(t("Войди, чтобы использовать игровой баланс.", "Sign in to use the game balance."), "message-warning");
    return;
  }
  const game = activeGame;
  if (game === "mines") {
    await startMinesRound();
    return;
  }
  if (game === "tower") {
    await startTowerRound();
    return;
  }
  if (game === "crash") {
    if (crashPersonalBet()) await cashOutCrashRound();
    else if (crashQueued) await cancelCrashQueuedBet();
    else await startCrashRound();
    return;
  }
  if (game === "blackjack") {
    /* Во время раздачи ход — только кнопками на столе («Взять карту» рядом
       с «Остановиться»); нижняя кнопка начинает новую раздачу. */
    if (activeBlackjackRound?.status === "active") return;
    await startBlackjackRound();
    return;
  }
  if (game === "plinko") {
    const board = document.querySelector("#plinko-board");
    const bounds = board.getBoundingClientRect();
    void firePlinkoBall({ clientX: bounds.left + bounds.width / 2 });
    return;
  }
  if (activeRoundController) return;
  const controller = new AbortController();
  const requestSequence = ++playRequestSequence;
  activeRoundController = controller;
  const wager = Number(document.querySelector("#bet").value);
  if (wagerProblem(wager)) {
    activeRoundController = null;
    showMessage(wagerProblem(wager), "message-warning");
    return;
  }
  if (activeGame === "keno" && selectedOption.selected.length !== selectedOption.pickCount) {
    activeRoundController = null;
    showMessage(isEnglish()
      ? `Pick exactly ${selectedOption.pickCount} numbers for Keno.`
      : `Для Кено выбери ровно ${selectedOption.pickCount} чисел.`, "message-warning");
    return;
  }
  playButton.disabled = true;
  playButton.innerHTML = 'Раунд идёт <span class="button-loader"></span>';
  if (activeGame === "keno") setKenoBusy(true);
  /* id запроса генерируется внутри try: если он почему-то не создастся,
     finally всё равно вернёт кнопку в рабочее состояние. */
  let requestId = null;
  try {
    resetOutcomeState();
    requestId = playRequestId(game, wager, selectedOption);
    const response = await apiRequest("/api/play", {
      game,
      wager,
      option: selectedOption,
      requestId,
    });
    resolvePlayRequest(requestId);
    if (controller.signal.aborted || requestSequence !== playRequestSequence) {
      if (!activeRoundController) await refreshAccount();
      return;
    }
    updateAccount(response.account, { holdBalance: true });
    await animateOutcome(game, response.outcome, controller.signal);
    if (game === "roulette" || game === "slots") {
      pushPersonalBet(game, { outcome: response.outcome, wager, payout: response.payout });
    }
    if (game === "slots") {
      slotSpinCount += 1;
      syncSlotMeters({ payout: Number(response.payout) || 0, won: Boolean(response.outcome?.won) });
    }
    /* Анимация закончилась — только теперь показываем, чем закончилась ставка. */
    releaseBalanceHold();
    showMessage(response.message, response.payout > wager ? "message-win" : "message-loss");
    addRecent(game, wager, response.payout, response.message);
  } catch (error) {
    if (error.status && error.status < 500) resolvePlayRequest(requestId);
    if (error.name !== "AbortError" && requestSequence === playRequestSequence) {
      showMessage(error.message, "message-warning");
    }
  } finally {
    if (activeRoundController === controller) {
      activeRoundController = null;
      if (activeGame === "keno") setKenoBusy(false);
      playButton.disabled = Boolean(account && account.coins < MIN_WAGER);
      if (activeGame && games[activeGame]) {
        playButton.innerHTML = `${games[activeGame].action} ${iconMarkup("go")}`;
      }
      /* Страховка: раунд прерван (например, переходом на другой стол) —
         заморозка баланса не должна пережить раунд. */
      releaseBalanceHold();
    }
  }
});

document.querySelectorAll("[data-bet]").forEach((button) => {
  button.addEventListener("click", () => {
    applyWager(button.dataset.bet);
    document.querySelectorAll("[data-bet]").forEach((preset) => preset.classList.toggle("selected", preset === button));
  });
});

document.querySelectorAll("[data-bet-boundary]").forEach((button) => {
  button.addEventListener("click", () => {
    if (button.dataset.betBoundary === "max" && !account) {
      openAuth("register");
      return;
    }
    const maximum = account ? Math.min(MAX_WAGER, Math.floor(account.coins)) : MIN_WAGER;
    applyWager(button.dataset.betBoundary === "min" ? MIN_WAGER : maximum, { remember: false });
    document.querySelectorAll("[data-bet]").forEach((preset) => preset.classList.remove("selected"));
  });
});

/* ── Быстрая ставка: ×2 / ÷2 и память последнего размера ──
   В казино ставку меняют множителем, а не набором нового числа:
   после раунда хочется повторить или удвоить, а не вспоминать 150. */
const BET_MEMORY_KEY = "lumi-last-bet-v1";

function readRememberedWager() {
  try {
    const stored = Math.round(Number(localStorage.getItem(BET_MEMORY_KEY)));
    if (Number.isFinite(stored) && stored >= MIN_WAGER && stored <= MAX_WAGER) return stored;
  } catch {}
  return null;
}

function applyWager(value, { remember = true } = {}) {
  const numeric = Number(value);
  const next = Math.min(MAX_WAGER, Math.max(MIN_WAGER, Number.isFinite(numeric) ? Math.round(numeric) : MIN_WAGER));
  wagerInput.value = String(next);
  if (remember) {
    try { localStorage.setItem(BET_MEMORY_KEY, String(next)); } catch {}
  }
  if (activeGame === "mines") renderMinesLadder(minesLadderRoundForPreview());
  return next;
}

document.querySelectorAll("[data-bet-scale]").forEach((button) => {
  button.addEventListener("click", () => {
    const factor = Number(button.dataset.betScale) || 1;
    applyWager((Number(wagerInput.value) || MIN_WAGER) * factor);
    document.querySelectorAll("[data-bet]").forEach((preset) => preset.classList.remove("selected"));
  });
});

const rememberedWager = readRememberedWager();
if (rememberedWager !== null) applyWager(rememberedWager, { remember: false });

wagerInput.addEventListener("input", () => {
  if (activeGame === "mines") renderMinesLadder(minesLadderRoundForPreview());
});
wagerInput.addEventListener("change", () => {
  applyWager(wagerInput.value);
});

/* ── Горячие клавиши стола ──────────────────────────────
   Пробел ставит, цифры 1–4 выбирают пресет. В полях ввода и
   при открытом окне клавиши не перехватываем. */
document.addEventListener("keydown", (event) => {
  if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
  const target = event.target;
  const tag = target && target.tagName ? target.tagName.toLowerCase() : "";
  if (tag === "input" || tag === "textarea" || tag === "select" || (target && target.isContentEditable)) return;
  if (document.querySelector(".modal-backdrop:not(.hidden)")) return;
  if (event.code === "Space") {
    if (playButton.disabled || playButton.offsetParent === null) return;
    event.preventDefault();
    playButton.click();
    return;
  }
  if (/^Digit[1-4]$/.test(event.code)) {
    const preset = [...document.querySelectorAll("[data-bet]")][Number(event.code.slice(-1)) - 1];
    if (!preset || preset.disabled) return;
    event.preventDefault();
    preset.click();
  }
});

function setMobileNav(open) {
  sidebar.classList.toggle("sidebar-open", open);
  mobileScrim.classList.toggle("hidden", !open);
  document.querySelector(".dock")?.classList.toggle("dock-hidden", open);
  document.querySelectorAll("#nav-toggle, #dock-menu").forEach((button) => {
    button.setAttribute("aria-expanded", String(open));
  });
}

function closeMobileNav() {
  setMobileNav(false);
}

document.querySelector("#nav-toggle").addEventListener("click", () => {
  setMobileNav(!sidebar.classList.contains("sidebar-open"));
});
document.querySelector("#dock-menu").addEventListener("click", () => {
  setMobileNav(!sidebar.classList.contains("sidebar-open"));
});
mobileScrim.addEventListener("click", closeMobileNav);
document.querySelectorAll(".side-nav a, .game-nav-link, .dock-link[data-route]").forEach((link) => {
  link.addEventListener("click", closeMobileNav);
});
document.querySelectorAll("[data-scroll-catalog]").forEach((link) => {
  link.addEventListener("click", (event) => {
    const catalog = document.querySelector("#game-catalog");
    if (!catalog) return;
    if (appRoutePath(location.pathname) !== "/") return;
    event.preventDefault();
    catalog.scrollIntoView({ behavior: "smooth", block: "start" });
  });
});

const catalogGrid = document.querySelector(".game-catalog");
if (catalogGrid) {
  catalogGrid.addEventListener("pointermove", (event) => {
    const card = event.target instanceof Element ? event.target.closest(".catalog-card") : null;
    if (!card) return;
    const rect = card.getBoundingClientRect();
    card.style.setProperty("--mx", `${((event.clientX - rect.left) / rect.width) * 100}%`);
    card.style.setProperty("--my", `${((event.clientY - rect.top) / rect.height) * 100}%`);
  });
  catalogGrid.addEventListener("pointerleave", () => {
    catalogGrid.querySelectorAll(".catalog-card").forEach((card) => {
      card.style.removeProperty("--mx");
      card.style.removeProperty("--my");
    });
  });
}

/* =========================================================
   «Пульс клуба» и сетка столов зала (вариант B).
   Данные пульса приходят с сервера: /api/club/pulse (GET).
   ========================================================= */

const PULSE_POLL_MS = 20 * 1000;
const pulseTicker = document.querySelector("#pulse-ticker");
const pulseMetrics = {
  rounds: document.querySelector("#metric-rounds"),
  players: document.querySelector("#metric-players"),
  best: document.querySelector("#metric-best"),
};
/* Сводка за сутки: пока раундов нет, вместо трёх нулей — строка состояния и вход в стол. */
const railLead = document.querySelector("#rail-lead");
const railLeadEmpty = document.querySelector("#rail-lead-empty");
const railStats = document.querySelector("#rail-stats");
/* Точка у сводки за сутки загорается только после успешного ответа /api/club/pulse. */
const clubStatus = document.querySelector("#club-status");
const railStateText = document.querySelector("#rail-state-text");
/* Строки зала: ссылки на столы, разложенные по группам механик. */
const hallRows = [...document.querySelectorAll(".hall-row")];
const pulseState = { byGame: new Map(), hot: "", best: null, feed: [] };

function formatMultiplier(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) return "—";
  if (number === 0) return "0×";
  return `${number.toLocaleString(locale(), { maximumFractionDigits: 2 })}×`;
}

function relativeTime(value) {
  const at = Date.parse(value);
  if (!Number.isFinite(at)) return "";
  const seconds = Math.max(0, Math.round((Date.now() - at) / 1000));
  if (seconds < 60) return t("только что", "just now");
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return isEnglish() ? `${minutes} min` : `${minutes} мин`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return isEnglish() ? `${hours} h` : `${hours} ч`;
  return isEnglish() ? `${Math.round(hours / 24)} d` : `${Math.round(hours / 24)} дн`;
}

function gameTitleOf(id) {
  return games[id]?.title || id;
}

/* Последние раунды в выписке зала: стол и коэффициент в первой строке,
   игрок и время во второй. Список короткий — двенадцать позиций из пульса. */
function renderPulseTicker(items) {
  if (!pulseTicker) return;
  pulseTicker.replaceChildren();
  if (items.length === 0) {
    const idle = document.createElement("li");
    idle.className = "pulse-ticker-empty";
    idle.textContent = t(
      "Пока тихо. Первый раунд появится здесь, как только кто-нибудь сядет за стол.",
      "Quiet so far. The first round will show up here as soon as someone takes a seat.",
    );
    pulseTicker.append(idle);
    return;
  }
  items.slice(0, 8).forEach((item) => {
    const row = document.createElement("li");
    row.className = "pulse-ticker-item";
    const game = document.createElement("b");
    game.className = "pulse-ticker-game";
    game.textContent = gameTitleOf(item.game);
    const multiplier = document.createElement("strong");
    multiplier.className = "pulse-ticker-mult";
    multiplier.textContent = formatMultiplier(item.multiplier);
    const nickname = document.createElement("span");
    nickname.className = "pulse-ticker-who";
    nickname.textContent = item.nickname;
    const when = document.createElement("time");
    when.className = "pulse-ticker-when";
    when.textContent = relativeTime(item.at);
    row.append(game, multiplier, nickname, when);
    pulseTicker.append(row);
  });
}

/* Окно пульса приходит с сервера в часах: 24 превращаем в «24 часа», остальное — «N ч». */
function pulseWindowLabel(hours) {
  const value = Number(hours) > 0 ? Number(hours) : 24;
  if (isEnglish()) return value === 24 ? "24 hours" : `${value} hours`;
  return value === 24 ? "24 часа" : `${value} ч`;
}

function setRailState(text) {
  if (railStateText) railStateText.textContent = text;
}

function applyClubPulse(pulse) {
  if (clubStatus) clubStatus.classList.add("is-live");
  pulseState.byGame = new Map((Array.isArray(pulse.games) ? pulse.games : []).map((game) => [game.id, game]));
  pulseState.hot = typeof pulse.hot === "string" ? pulse.hot : "";
  pulseState.best = pulse.best || null;
  pulseState.feed = Array.isArray(pulse.feed) ? pulse.feed : [];
  /* Стол, набравший больше всех за сутки, получает бирюзовую линию и метку. */
  for (const row of hallRows) {
    const hot = pulseState.hot === row.dataset.game;
    row.classList.toggle("is-hot", hot);
    const badge = row.querySelector(".hall-row-live");
    if (badge) {
      badge.textContent = hot ? t("Хит часа", "Hot this hour") : "";
      badge.hidden = !hot;
    }
  }
  const rounds = Number(pulse.rounds) || 0;
  if (pulseMetrics.rounds) pulseMetrics.rounds.textContent = String(rounds);
  if (pulseMetrics.players) pulseMetrics.players.textContent = String(Number(pulse.players) || 0);
  if (pulseMetrics.best) pulseMetrics.best.textContent = pulse.best ? formatMultiplier(pulse.best.multiplier) : "—";
  /* Пустые сутки: цифры прячем целиком, вместо них — короткая фраза и ссылка в стол. */
  const quiet = rounds === 0;
  if (railLead) railLead.hidden = quiet;
  if (railStats) railStats.hidden = quiet;
  if (railLeadEmpty) railLeadEmpty.hidden = !quiet;
  const windowLabel = pulseWindowLabel(pulse.windowHours);
  setRailState(t(
    `Сводка за ${windowLabel}, обновляем раз в 20 секунд.`,
    `Summary for the last ${windowLabel}, refreshed every 20 seconds.`,
  ));
  renderPulseTicker(pulseState.feed);
}

async function refreshClubPulse() {
  try {
    const response = await fetch("/api/club/pulse", {
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
    if (!response.ok) {
      if (clubStatus) clubStatus.classList.remove("is-live");
      setRailState(t(
        "Сводка не отвечает. Попробуем ещё раз через 20 секунд.",
        "The summary is not answering. We will try again in 20 seconds.",
      ));
      return;
    }
    applyClubPulse(await response.json());
  } catch {
    /* пульс — только сводка зала, игра от него не зависит */
    if (clubStatus) clubStatus.classList.remove("is-live");
    setRailState(t(
      "Сводка не отвечает. Попробуем ещё раз через 20 секунд.",
      "The summary is not answering. We will try again in 20 seconds.",
    ));
  }
}

function initLobby() {
  if (hallRows.length === 0) return;
  void refreshClubPulse();
  setInterval(refreshClubPulse, PULSE_POLL_MS);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) void refreshClubPulse();
  });
}

/* ── Чат поддержки ────────────────────────────────────────────────────────
   Компактное выпадающее окно в шапке. Переписка хранится в localStorage,
   ответы собираются по базе знаний клуба, поэтому окно работает и без
   отдельного сервиса поддержки. */
const SUPPORT_STORAGE_KEY = "lumi-support-thread-v1";
const SUPPORT_SEEN_KEY = "lumi-support-seen-v1";
const SUPPORT_MAX_MESSAGES = 40;
const SUPPORT_TOPICS = [
  {
    match: /пополн|депозит|сбп|qr|перевод|плат[её]ж|top.?up|deposit/i,
    reply: "Пополнение идёт по QR-коду СБП: «Кошелёк» → «Показать QR-код». Переведи сумму и укажи имя и фамилию как в аккаунте — администратор подтвердит зачисление вручную, обычно за 5–10 минут.",
    en: "Top-ups go through the SBP QR code: «Wallet» → «Show QR code». Transfer the amount and put the first and last name from your account; an administrator confirms the credit manually, usually within 5–10 minutes.",
  },
  {
    match: /вывод|вывест|вывед|выплат|снять|снима|заявк|замороз|withdraw|payout/i,
    reply: "Заявка на вывод создаётся в «Кошельке». Сумма сразу уходит в «Заморожено», а после решения администратора либо списывается, либо возвращается на баланс. Списание идёт с бонусного счёта первым, остаток — с рублёвого.",
    en: "A withdrawal request is created in «Wallet». The amount moves to «Frozen» right away, and after the administrator's decision it is either paid out or returned to the balance. Bonus coins are spent first, then the rouble account.",
  },
  {
    match: /бонус|приветств|новичк|подар|bonus/i,
    reply: "Приветственный бонус — 500 монет на бонусный счёт. Он начисляется сразу после регистрации и тратится первым, а рублёвый счёт у нового аккаунта пустой.",
    en: "The welcome bonus is 500 coins on the bonus account. It is credited right after sign-up and is spent first, while the rouble account of a new player stays empty.",
  },
  {
    match: /crash|крэш|коэф|самол[её]т/i,
    reply: "Crash играет один общий раунд на всех: 7 секунд ставок, затем полёт. Коэффициент считает сервер и держит в секрете до взрыва, поэтому у всех игроков одна кривая и одна история раундов.",
    en: "Crash plays one shared round for everyone: 7 seconds of betting, then the flight. The server computes the multiplier and keeps it secret until the crash, so all players share one curve and one round history.",
  },
  {
    match: /мин|mines|башн|tower|plinko|плинко/i,
    reply: "В Минах, Башне и Плинко исход считает сервер, а анимация только показывает результат. Забрать выигрыш в Минах и Башне можно в любой момент до проигрыша.",
    en: "In Mines, Tower and Plinko the server decides the outcome and the animation only shows it. You can take the payout in Mines and Tower at any moment before losing.",
  },
  {
    match: /парол|вход|аккаунт|номер|телефон|регистрац|password|login|account|phone/i,
    reply: "Вход идёт по номеру телефона, никнейму и паролю. Если пароль не подходит — напиши здесь никнейм, администратор проверит аккаунт вручную.",
    en: "Sign-in uses your phone number, nickname and password. If the password does not fit, write your nickname here and an administrator will check the account manually.",
  },
  {
    match: /истор|статистик|выигрыш|проигрыш|history|result/i,
    reply: "История раундов хранится на сервере: раздел «История» показывает чистый выигрыш, проигрыш и последние ставки — они не пропадают после перезагрузки.",
    en: "Round history is stored on the server: the «History» section shows net wins, net losses and recent bets; they survive a page reload.",
  },
];
const SUPPORT_FALLBACK = "Принял вопрос и передал администратору. Ответ придёт в этот чат, обычно в течение нескольких минут.";
const SUPPORT_FALLBACK_EN = "Got your question and passed it to an administrator. The answer will arrive in this chat, usually within a few minutes.";

function readSupportThread() {
  try {
    const parsed = JSON.parse(localStorage.getItem(SUPPORT_STORAGE_KEY) || "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((entry) => entry && (entry.from === "support" || entry.from === "user")
        && typeof entry.text === "string" && entry.text.length > 0 && entry.text.length <= 300)
      .slice(-SUPPORT_MAX_MESSAGES)
      .map((entry) => ({
        from: entry.from,
        text: entry.text,
        at: Number.isFinite(Date.parse(entry.at)) ? entry.at : new Date().toISOString(),
      }));
  } catch {
    return [];
  }
}

function writeSupportThread(messages) {
  try {
    localStorage.setItem(SUPPORT_STORAGE_KEY, JSON.stringify(messages.slice(-SUPPORT_MAX_MESSAGES)));
  } catch {
    /* приватный режим — чат работает без сохранения истории */
  }
}

function initSupportChat() {
  const root = document.querySelector("#support");
  const toggle = document.querySelector("#support-toggle");
  const panel = document.querySelector("#support-panel");
  const log = document.querySelector("#support-log");
  const form = document.querySelector("#support-form");
  const input = document.querySelector("#support-input");
  const alertDot = toggle?.querySelector(".support-alert");
  if (!root || !toggle || !panel || !log || !form || !input) return;

  let messages = readSupportThread();
  /* Переписка из старой версии чата здоровалась «Lumi Atelier» — приводим
     сохранённые сообщения к нынешнему имени клуба. */
  messages = messages.map((message) => (
    typeof message.text === "string" && message.text.includes("Lumi Atelier")
      ? { ...message, text: message.text.split("Lumi Atelier").join("Kosti-Hudo") }
      : message
  ));
  /* Автофокус в поле ввода — только для мыши и клавиатуры. На телефоне окно
     чата открывается сверху, и поднимать клавиатуру без тапа по полю не надо:
     пусть экран сначала покажет переписку. */
  const autoFocusInput = () => {
    if (!input.value && window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
      input.focus({ preventScroll: true });
    }
  };
  let typing = false;
  let replyTimer = null;

  const scrollLog = () => { log.scrollTop = log.scrollHeight; };

  const messageNode = (message) => {
    const article = document.createElement("article");
    article.className = `support-msg support-msg-${message.from}`;
    const bubble = document.createElement("p");
    bubble.className = "support-bubble";
    bubble.textContent = message.text;
    const stamp = document.createElement("time");
    stamp.dateTime = message.at;
    stamp.textContent = new Date(message.at).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" });
    article.append(bubble, stamp);
    return article;
  };

  const renderThread = () => {
    log.replaceChildren(...messages.map(messageNode));
    if (typing) {
      const placeholder = document.createElement("article");
      placeholder.className = "support-msg support-msg-support support-typing";
      placeholder.innerHTML = '<p class="support-bubble"><i></i><i></i><i></i></p>';
      placeholder.setAttribute("aria-label", "Поддержка печатает");
      log.append(placeholder);
    }
    scrollLog();
  };

  const pushMessage = (from, text) => {
    messages = [...messages, { from, text, at: new Date().toISOString() }].slice(-SUPPORT_MAX_MESSAGES);
    writeSupportThread(messages);
    renderThread();
  };

  const replyTo = (question) => {
    const topic = SUPPORT_TOPICS.find((entry) => entry.match.test(question));
    window.clearTimeout(replyTimer);
    typing = true;
    renderThread();
    replyTimer = window.setTimeout(() => {
      typing = false;
      const fallback = isEnglish() ? SUPPORT_FALLBACK_EN : SUPPORT_FALLBACK;
      pushMessage("support", topic ? (isEnglish() ? topic.en : topic.reply) : fallback);
    }, 720);
  };

  const setOpen = (open) => {
    panel.classList.toggle("hidden", !open);
    toggle.setAttribute("aria-expanded", String(open));
    root.classList.toggle("support-open", open);
    if (!open) return;
    alertDot?.classList.add("hidden");
    try { localStorage.setItem(SUPPORT_SEEN_KEY, "1"); } catch { /* без сохранения */ }
    if (!input.value) autoFocusInput();
    scrollLog();
  };

  if (messages.length === 0) {
    messages = [{
      from: "support",
      text: t(
        "Привет! Это поддержка Kosti-Hudo. Спроси про пополнение, вывод или бонусы — отвечу сразу.",
        "Hi! This is Kosti-Hudo support. Ask about top-ups, withdrawals or bonuses. I will answer right away.",
      ),
      at: new Date().toISOString(),
    }];
    writeSupportThread(messages);
  }
  renderThread();
  try {
    if (localStorage.getItem(SUPPORT_SEEN_KEY) === "1") alertDot?.classList.add("hidden");
  } catch { /* приватный режим */ }

  toggle.addEventListener("click", () => setOpen(panel.classList.contains("hidden")));
  document.querySelector("#support-close")?.addEventListener("click", () => {
    setOpen(false);
    toggle.focus({ preventScroll: true });
  });

  document.querySelectorAll("[data-support-ask]").forEach((button) => {
    button.addEventListener("click", () => {
      const question = button.dataset.supportAsk || "";
      pushMessage("user", question);
      replyTo(question);
      autoFocusInput();
    });
  });

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const text = input.value.trim().slice(0, 300);
    if (!text) return;
    input.value = "";
    pushMessage("user", text);
    replyTo(text);
  });

  document.addEventListener("pointerdown", (event) => {
    if (panel.classList.contains("hidden")) return;
    if (root.contains(event.target)) return;
    setOpen(false);
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !panel.classList.contains("hidden")) {
      setOpen(false);
      toggle.focus({ preventScroll: true });
    }
  });
}

document.querySelectorAll("[data-close-nav]").forEach((button) => {
  button.addEventListener("click", closeMobileNav);
});
document.querySelectorAll("[data-open-nav]").forEach((button) => {
  button.addEventListener("click", () => setMobileNav(true));
});

/* Краткие правила: маленькое выпадающее окно закрывается кликом мимо,
   по Escape и при переходе на другой экран (см. setActiveRoute). */
function initGameRules() {
  const rules = document.querySelector(".game-rules");
  if (!rules) return;
  document.addEventListener("pointerdown", (event) => {
    if (!rules.open || rules.contains(event.target)) return;
    rules.open = false;
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !rules.open) return;
    rules.open = false;
    rules.querySelector("summary")?.focus({ preventScroll: true });
  });
}

/* ── Онлайн в шапке ───────────────────────────────────────────────────────
   Каждая видимая вкладка раз в 10 секунд отмечается на сервере
   (POST /api/presence) и получает обратно число игроков на сайте прямо
   сейчас. Сервер считает только тех, кто отмечался за последние 30 секунд;
   при уходе со вкладки (visibility hidden) или закрытии страницы клиент
   сразу снимает свою отметку, поэтому счётчик не держит «мёртвые» сессии.
   Идентификатор живёт в sessionStorage: у каждой вкладки свой, перезагрузка
   его сохраняет, а два окна одного браузера считаются двумя игроками. */
const PRESENCE_PING_MS = 10 * 1000;
const PRESENCE_STORAGE_KEY = "kosti-presence-id-v1";
const onlineChip = document.querySelector("#rail-online");
const onlineCount = document.querySelector("#online-count");
let presenceId = "";
let presenceTimer = 0;
let presenceActive = false;

function readPresenceId() {
  try {
    const stored = sessionStorage.getItem(PRESENCE_STORAGE_KEY);
    if (stored && /^[a-zA-Z0-9_-]{8,64}$/.test(stored)) return stored;
  } catch { /* приватный режим без хранилища */ }
  const bytes = new Uint8Array(12);
  if (window.crypto?.getRandomValues) window.crypto.getRandomValues(bytes);
  else for (let index = 0; index < bytes.length; index += 1) bytes[index] = Math.floor(Math.random() * 256);
  const id = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  try { sessionStorage.setItem(PRESENCE_STORAGE_KEY, id); } catch { /* без памяти — id на одну загрузку */ }
  return id;
}

function showOnline(value) {
  const total = Number(value);
  if (!Number.isFinite(total) || total < 0) return;
  if (onlineCount) onlineCount.textContent = String(Math.round(total));
  if (onlineChip) onlineChip.hidden = false;
}

async function pingPresence() {
  if (!presenceId) return;
  try {
    const response = await fetch("/api/presence", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ id: presenceId }),
      cache: "no-store",
    });
    if (!response.ok) return;
    const data = await response.json();
    showOnline(data.online);
  } catch {
    /* счётчик — украшение шапки, игра и кошелёк от него не зависят */
  }
}

function leavePresence() {
  if (!presenceId) return;
  const payload = JSON.stringify({ id: presenceId });
  if (navigator.sendBeacon) {
    navigator.sendBeacon("/api/presence/leave", new Blob([payload], { type: "application/json" }));
    return;
  }
  void fetch("/api/presence/leave", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: payload,
    cache: "no-store",
    keepalive: true,
  }).catch(() => {});
}

function startPresence() {
  if (presenceActive) return;
  presenceActive = true;
  clearInterval(presenceTimer);
  void pingPresence();
  presenceTimer = setInterval(() => void pingPresence(), PRESENCE_PING_MS);
}

function stopPresence() {
  if (!presenceActive) return;
  presenceActive = false;
  clearInterval(presenceTimer);
  presenceTimer = 0;
  leavePresence();
}

function initPresence() {
  if (!onlineChip) return;
  presenceId = readPresenceId();
  startPresence();
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stopPresence();
    else startPresence();
  });
  window.addEventListener("pagehide", stopPresence);
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) startPresence();
  });
}

initLobby();
initSupportChat();
initGameRules();
initPresence();

/* Переключение языка: перерисовываем динамику без перезагрузки страницы. */
function relocalizeUi() {
  /* смена языка не должна захлопывать открытую панель «Индекс зала» */
  const navWasOpen = sidebar.classList.contains("sidebar-open");
  setPhoneCountry(selectedPhoneCountryCode);
  if (!authModal.classList.contains("hidden")) setAuthMode(authMode);
  if (activeGame) {
    updateOddsIndicator(activeGame);
    renderOptions(activeGame);
    setActiveRoute("game", activeGame);
  } else {
    routeFromLocation();
  }
  renderPulseTicker(pulseState.feed);
  if (navWasOpen) setMobileNav(true);
}

if (window.LumiI18n) window.LumiI18n.onChange(() => relocalizeUi());

routeFromLocation();
refreshAccount();

