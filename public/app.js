const games = {
  crash: {
    title: "Crash",
    category: "ИГРА НА КОЭФФИЦИЕНТ",
    description: "Следи за полётом и забирай выигрыш до того, как самолёт исчезнет.",
    rules: "Нажми «Запустить полёт», чтобы поставить монеты. Множитель растёт, пока самолёт летит. Нажми «Забрать» до краша — выплата равна ставке × текущий множитель. Авто-кэшаут необязателен: от 1,10× до 49,90×. Максимум ограничен 50×, чтобы цель не совпадала с моментом краша.",
    action: "Запустить полёт",
    optionType: "crash",
    optionLabel: "АВТО-КЭШАУТ · НЕОБЯЗАТЕЛЬНО",
    max: 49.9,
  },
  slots: { title: "Слоты «Семёрка»", category: "СЛОТ-МАШИНА", description: "Три барабана — одна удачная комбинация.", rules: "Три независимых барабана: три одинаковых обычных символа платят 15×, алмазы — 22×, семёрки — 37×; пара возвращает ставку. При естественном RNG теоретическая выплата — 96,76% ставки.", action: "Крутить барабаны" },
  roulette: { title: "Рулетка", category: "КЛАССИКА КАЗИНО", description: "Выбери цвет или чётность и следи за шариком.", rules: "Европейское колесо: числа 0–36. Выигрывает ставка на цвет или чётность выпавшего числа; 0 — зелёный и не считается чётным или нечётным.", action: "Крутить рулетку", optionType: "buttons", optionLabel: "СТАВКА НА", options: [["red", "Красное"], ["black", "Чёрное"], ["even", "Чёт"], ["odd", "Нечёт"]] },
  blackjack: { title: "Блэкджек", category: "КАРТОЧНЫЙ СТОЛ", description: "Решай сам: взять карту или остановиться.", rules: "Цель — приблизиться к 21, не перебрав. 2–10 стоят по номиналу, валет/дама/король — 10, туз — 1 или 11. Дилер берёт до 17 и останавливается на 17. Натуральный блэкджек платит 3:2; равенство возвращает ставку. Шесть колод перемешиваются перед каждой раздачей.", action: "Раздать карты" },
  plinko: { title: "Плинко", category: "ПАДАЮЩИЙ ШАР", description: "Настрой высоту доски и отправь шар по случайным отскокам.", rules: "Каждый шаг выбирается сервером независимо: шар смещается влево или вправо. Число рядов меняет количество корзин и таблицу выплат; средняя теоретическая выплата около 96,45%.", action: "Запустить шарик", optionType: "plinko", optionLabel: "ВЫСОТА ДОСКИ" },
  limbo: {
    title: "Лимбо",
    category: "ПОЙМАЙ ПОРОГ",
    description: "Задай цель. Случайный результат должен оказаться выше неё.",
    rules: "Выбери целевой множитель и запусти раунд. Если случайный результат не ниже цели — выплата равна ставке × выбранной цели; если ниже — ставка проиграна. При естественном RNG теоретическая выплата около 99% ставки.",
    action: "Проверить удачу",
    initial: 2,
    optionType: "multiplier",
    optionLabel: "ЦЕЛЕВОЙ КОЭФФИЦИЕНТ",
    max: 50,
  },
  hilo: { title: "Выше / ниже", category: "УГАДАЙ КАРТУ", description: "Как думаешь, следующая карта будет выше или ниже?", rules: "Сравни текущую карту со следующей. Ранг идёт от туза (низший) через 2–10, валета и даму до короля (высший). Угадай направление; одинаковая карта возвращает ставку.", action: "Открыть карту", optionType: "buttons", optionLabel: "ТВОЙ ПРОГНОЗ", options: [["higher", "↑ Выше"], ["lower", "↓ Ниже"]] },
  keno: { title: "Кено", category: "БЫСТРЫЙ РОЗЫГРЫШ", description: "Настрой размер поля, отметь числа и сравни их с розыгрышем.", rules: "Выбери от 1 до 5 чисел на поле от 12 до 24. Розыгрыш открывает 5 разных чисел. Выплаты рассчитаны по гипергеометрическому распределению с целевым возвратом до 94,3%; округление коэффициентов вниз.", action: "Разыграть числа", optionType: "keno", optionLabel: "ПАРАМЕТРЫ ПОЛЯ" },
  dice: { title: "Кости", category: "БОЛЬШЕ ИЛИ МЕНЬШЕ", description: "Предскажи, окажется сумма трёх кубиков выше или ниже десяти.", rules: "Сумма 11–18 выигрывает «Больше 10» с выплатой 1,93×; сумма 3–9 выигрывает «Меньше 10» с выплатой 2,58×. Ровно 10 проигрывает обе ставки. Естественная теоретическая выплата: 96,50% и 96,75% соответственно.", action: "Бросить кости", optionType: "buttons", optionLabel: "ТВОЙ ПРОГНОЗ", options: [["over", "Больше 10 · 1,93×"], ["under", "Меньше 10 · 2,58×"]] },
  coinflip: { title: "Монетка", category: "ОРЁЛ ИЛИ РЕШКА", description: "Выбери сторону и смотри, как монета летит к результату.", rules: "Выбери орла или решку. После подбрасывания совпавшая сторона даёт выплату 1,9× ставки; результат выбирается случайно.", action: "Подбросить монету", optionType: "buttons", optionLabel: "ВЫБЕРИ СТОРОНУ", options: [["heads", "Орёл"], ["tails", "Решка"]] },
  mines: { title: "Мины", category: "СТРАТЕГИЯ НА ПОЛЕ", description: "Открывай клетки вручную, увеличивай множитель и забирай выплату до мины.", rules: "Выбери от 1 до 24 мин на поле 5×5. Открывай клетки сам: безопасный выбор повышает множитель, мина завершает раунд без выплаты. После безопасного хода можешь забрать показанную сумму.", action: "Начать раунд", optionType: "mines", optionLabel: "КОЛИЧЕСТВО МИН" },
  wheel: { title: "Колесо удачи", category: "КРУПЬЕ-ШОУ", description: "Выбери сектор и смотри, как остановится колесо.", rules: "Выбери сектор 2×, 3× или 4× и вращай колесо. Шансы пропорциональны площади: 2× занимает 4/9, 3× — 3/9, 4× — 2/9 круга. Теоретическая выплата — 88,89%, 100% и 88,89% соответственно.", action: "Крутить колесо", optionType: "buttons", optionLabel: "СЕКТОР", options: [["low", "2×"], ["high", "3×"], ["mid", "4×"]] },
  tower: { title: "Башня", category: "РИСК И ВЫСОТА", description: "Выбирай плитку на каждом этаже и забирай выплату, когда захочешь.", rules: "На каждом этаже самостоятельно выбери одну из двух плиток. Безопасная плитка открывает следующий этаж и увеличивает множитель; ловушка завершает раунд. После любого безопасного выбора можешь остановиться и забрать выплату. Всего 8 этажей." , action: "Начать подъём" },
};

const authModal = document.querySelector("#auth-modal");
const authForm = document.querySelector("#auth-form");
const authError = document.querySelector("#auth-error");
const authSwitch = document.querySelector("#auth-switch");
const authSubmit = document.querySelector("#auth-submit");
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
let authMode = "register";
let authOpener = null;
let authSubmitting = false;
let activeGame = null;
let selectedOption = "";
let account = null;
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
let activeTowerRound = null;
let towerActionPending = false;
let activeCrashRound = null;
let crashPollTimer = null;
let crashPollPending = false;
let crashClockSync = null;
let crashAnimationFrame = null;
let blackjackActionPending = false;
let activeBlackjackRound = null;
let depositSubmitting = false;
let withdrawalSubmitting = false;
let walletActionsEnabled = false;
const walletRequestIds = new Map();
const accountSyncChannel = typeof BroadcastChannel === "function"
  ? new BroadcastChannel("lumi-account-sync-v1")
  : null;
let accountRefreshSequence = 0;

accountSyncChannel?.addEventListener("message", (event) => {
  if (event.data?.type === "refresh-account") void refreshAccount({ broadcast: false });
});

function announceAccountChange() {
  accountSyncChannel?.postMessage({ type: "refresh-account" });
}

function createRequestId() {
  return crypto.randomUUID().replaceAll("-", "");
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
    button.disabled = disabled || activeRound || (button.dataset.betBoundary === "max" && (!account || account.coins < MIN_WAGER));
  });
  document.querySelectorAll("[data-bet]").forEach((button) => { button.disabled = disabled || activeRound; });
}

function wagerProblem(value) {
  if (!isValidWager(value)) return `Укажи целую ставку от ${MIN_WAGER} до ${MAX_WAGER.toLocaleString("ru-RU")} монет.`;
  if (account && value > account.coins) return "Ставка превышает текущий баланс.";
  return "";
}
const rouletteWheelOrder = [
  0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10,
  5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26,
];

function updateAccount(nextAccount, { broadcast = true } = {}) {
  const coinCents = nextAccount?.coins * 100;
  const validChance = nextAccount?.winChancePercent == null
    || (Number.isInteger(nextAccount.winChancePercent) && nextAccount.winChancePercent >= 1 && nextAccount.winChancePercent <= 100);
  if (!nextAccount
    || typeof nextAccount.phone !== "string"
    || !/^\+\d{8,15}$/.test(nextAccount.phone)
    || typeof nextAccount.nickname !== "string"
    || !/^[\p{L}\p{N}_-]{2,18}$/u.test(nextAccount.nickname)
    || typeof nextAccount.coins !== "number"
    || !Number.isSafeInteger(coinCents)
    || coinCents < 0
    || !validChance) {
    throw new Error("Сервер вернул некорректный профиль. Перезагрузи страницу.");
  }
  account = nextAccount;
  document.querySelector("#coin-count").textContent = account.coins.toLocaleString();
  document.querySelector("#profile-name").textContent = account.nickname;
  document.querySelector("#avatar").textContent = account.nickname.slice(0, 1).toUpperCase();
  updateOddsIndicator();
  document.querySelector("#account-actions").classList.add("hidden");
  document.querySelector("#profile").classList.remove("hidden");
  playButton.disabled = account.coins < MIN_WAGER;
  document.querySelector('[data-bet-boundary="max"]').textContent = `MAX · ${Math.min(MAX_WAGER, Math.floor(account.coins)).toLocaleString("ru-RU")}`;
  setBetControlsDisabled(false);
  if (broadcast) announceAccountChange();
}

function updateOddsIndicator(game = activeGame) {
  let text = "✦ Баланс в монетах";
  if (account) {
    const chanceControlledGames = new Set([
      "slots", "roulette", "plinko", "limbo", "hilo", "keno", "dice", "coinflip", "wheel",
    ]);
    if (game && !chanceControlledGames.has(game)) {
      text = "✦ Настройка шанса не влияет на эту игру";
    } else if (account.winChancePercent === null) {
      text = "✦ Естественный RNG";
    } else {
      text = `✦ Настроенная вероятность выигрыша: ${account.winChancePercent}%`;
    }
  }
  document.querySelectorAll(".odds-indicator").forEach((indicator) => {
    indicator.textContent = text;
  });
  document.querySelector("#game-view").dataset.game = game || "";
}

function clearAccount({ broadcast = true } = {}) {
  account = null;
  document.querySelector("#coin-count").textContent = "—";
  document.querySelectorAll(".odds-indicator").forEach((indicator) => {
    indicator.textContent = "✦ Баланс в монетах";
  });
  document.querySelector('[data-bet-boundary="max"]').textContent = "MAX · БАЛАНС";
  document.querySelector("#account-actions").classList.remove("hidden");
  document.querySelector("#profile").classList.add("hidden");
  playButton.disabled = false;
  if (location.hash.startsWith("#/history")) void loadHistory();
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
      throw new Error("Сервер не ответил за 15 секунд. Запрос мог выполниться: обнови баланс или историю перед повтором.");
    }
    throw new Error("Не удалось связаться с сервером. Проверь соединение и повтори.");
  }

  let result;
  try {
    result = await response.json();
  } catch {
    const error = new Error(`Сервер вернул некорректный ответ (HTTP ${response.status}).`);
    error.status = response.status;
    throw error;
  }
  if (!result || typeof result !== "object" || Array.isArray(result)) {
    const error = new Error(`Сервер вернул данные неверного формата (HTTP ${response.status}).`);
    error.status = response.status;
    throw error;
  }
  if (!response.ok) {
    const error = new Error(result.error || `Сервер вернул HTTP ${response.status}.`);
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
      if (location.hash.startsWith("#/wallet")) setActiveRoute("wallet");
      else if (location.hash.startsWith("#/history")) setActiveRoute("history");
      else if (location.hash === "#/game/mines") void loadMinesState();
    } else {
      clearAccount({ broadcast });
    }
  } catch (error) {
    if (requestSequence === accountRefreshSequence) {
      showMessage(`Не удалось обновить аккаунт: ${error.message}`);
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
  document.querySelector("#modal-title").textContent = registering ? "Создай аккаунт и начинай игру." : "С возвращением.";
  document.querySelector("#modal-subtitle").textContent = registering
    ? "Создай аккаунт и попробуй любую игру — стартовый баланс начислим сразу."
    : "Введи номер телефона и никнейм, чтобы продолжить.";
  authSubmit.innerHTML = `${registering ? "Создать аккаунт" : "Войти"} <span>↗</span>`;
  const passwordInput = document.querySelector("#account-password");
  passwordInput.autocomplete = registering ? "new-password" : "current-password";
  passwordInput.minLength = registering ? 12 : 1;
  authSwitch.innerHTML = registering
    ? "Уже играешь? <b>Войти</b>"
    : "Впервые в Lumi? <b>Создать аккаунт</b>";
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
authModal.addEventListener("click", (event) => {
  if (event.target === authModal) closeAuth();
});
document.addEventListener("keydown", (event) => {
  if (authModal.classList.contains("hidden")) return;
  if (event.key === "Escape") {
    event.preventDefault();
    if (authSubmitting) return;
    closeAuth();
    return;
  }
  if (event.key !== "Tab") return;
  const focusable = [...authModal.querySelectorAll('button:not(:disabled), input:not(:disabled), [href], [tabindex]:not([tabindex="-1"])')]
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
    showMessage(`Не удалось завершить сессию: ${error.message}`, "message-warning");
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
      phone: document.querySelector("#phone").value,
      nickname: document.querySelector("#nickname").value,
      password: document.querySelector("#account-password").value,
    });
    updateAccount(response.account);
    closeAuth(false);
    authForm.reset();
    document.querySelector("#profile").focus();
    if (location.hash.startsWith("#/wallet")) setActiveRoute("wallet");
    else if (location.hash.startsWith("#/history")) setActiveRoute("history");
  } catch (error) {
    authError.textContent = error.message;
  } finally {
    authSubmitting = false;
    authSubmit.disabled = false;
    authForm.removeAttribute("aria-busy");
    if (!authModal.classList.contains("hidden")) authSubmit.focus();
  }
});

function renderBoard(game) {
  const board = document.querySelector("#game-board");
  const diceFaces = [1, 6, 3, 4, 5, 2];
  const dicePips = "<i></i>".repeat(9);
  const initialDice = [3, 1, 4];
  const diceCube = (index) => `<div class="dice-cube die-value-${initialDice[index - 1]}" data-die="${index}">${diceFaces.map((value) => `<span class="dice-face" data-value="${value}">${dicePips}</span>`).join("")}</div>`;
  const templates = {
    crash: '<div class="crash-stage" id="crash-stage"><div class="crash-hud"><span>ТЕКУЩИЙ ПОЛЁТ</span><strong id="flight-multiplier">1.00x</strong></div><div class="flight-sky" id="flight-sky"><div class="sky-stars"></div><div class="flight-grid"></div><svg class="flight-svg" viewBox="0 0 760 280" preserveAspectRatio="none"><path id="flight-trail" d="M8 258 C144 255 185 237 283 210 S445 184 533 108 S659 92 750 20"></path></svg><div class="flight-plane" id="flight-plane"><span class="plane-symbol">✈</span><i class="plane-fire"></i></div><div class="flight-explosion hidden" id="flight-explosion">✹</div><div class="sky-cloud cloud-one"></div><div class="sky-cloud cloud-two"></div></div><div class="crash-status" id="flight-status">САМОЛЁТ ГОТОВ К ВЗЛЁТУ</div></div>',
    slots: '<div class="slots-stage"><div class="slot-topline"><span class="slot-brand">LUCKY <b>SEVEN</b></span><span class="slot-credit">3 БАРАБАНА · 1 СТАВКА</span></div><div class="slot-marquee"><span>✦</span> КОМБИНАЦИЯ ОПРЕДЕЛЯЕТ ВЫПЛАТУ <span>✦</span></div><div class="slot-cabinet"><div class="slot-machine-side"><span>БАРАБАН</span><b>01</b><i>✦</i></div><div class="slot-window"><div class="slot-reels" id="slot-reels"><div class="slot-cylinder" data-reel="0"><div class="slot-track"><span>🍒</span><span>7️⃣</span><span>💎</span><span>🔔</span><span>🍋</span></div></div><div class="slot-cylinder" data-reel="1"><div class="slot-track"><span>7️⃣</span><span>🍇</span><span>💎</span><span>🍒</span><span>🔔</span></div></div><div class="slot-cylinder" data-reel="2"><div class="slot-track"><span>💎</span><span>🍋</span><span>🍒</span><span>7️⃣</span><span>🔔</span></div></div></div></div><div class="slot-machine-side slot-machine-side-right"><span>ТОП</span><b>777</b><i>✦</i></div></div><div class="slot-bottomline"><div class="slot-result" id="slot-payline" aria-live="polite">Готово к запуску</div><div class="slot-payouts"><span><i>🍒🍒🍒</i><b>15×</b></span><span><i>💎💎💎</i><b>22×</b></span><span><i>7️⃣7️⃣7️⃣</i><b>37×</b></span><span><i>Любая пара</i><b>Возврат</b></span></div></div></div>',
    roulette: '<div class="roulette-stage"><div class="roulette-wheel-wrap"><div class="roulette-pointer">▼</div><div class="roulette-wheel" id="roulette-wheel"><div class="roulette-pockets" id="roulette-pockets"></div><span class="roulette-hub">L</span></div></div><div class="roulette-result-wrap"><div class="roulette-result-caption">ПОСЛЕДНИЙ РЕЗУЛЬТАТ</div><div class="roulette-outcome" id="roulette-outcome">?</div></div></div>',
    blackjack: '<div class="blackjack-layout"><div class="blackjack-table"><div class="blackjack-table-heading"><span>TABLE 21</span><b>ДИЛЕР СТОИТ НА 17</b></div><div class="blackjack-hand"><div class="hand-title">ДИЛЕР <b id="dealer-score">?</b></div><div class="cards-row" id="dealer-cards"></div></div><div class="blackjack-table-rule">BLACKJACK · 6 КОЛОД</div><div class="blackjack-hand"><div class="hand-title">ТВОИ КАРТЫ <b id="player-score">?</b></div><div class="cards-row" id="player-cards"></div></div><div class="blackjack-actions"><button class="button button-quiet" id="blackjack-stand" type="button" disabled>Остановиться</button></div></div><aside class="blackjack-card-guide"><b>ШПАРГАЛКА</b><span>2–10 <i>по номиналу</i></span><span>J · Q · K <i>10 очков</i></span><span>A <i>1 или 11</i></span><small>Натуральный блэкджек платит 3:2. При равенстве ставка возвращается.</small></aside></div>',
    plinko: '<div class="plinko-stage"><div class="plinko-help">Нажми на доску для выбора стартовой точки или запусти шар из случайной позиции. Каждый отскок определяется отдельно.</div><div class="plinko-board" id="plinko-board"></div><div class="plinko-buckets" id="plinko-buckets" aria-label="Выплаты корзин"></div><button class="button button-quiet plinko-random-launch" id="plinko-random-launch" type="button">Запуск из случайной точки</button></div>',
    limbo: '<div class="limbo-stage" id="limbo-stage"><div class="limbo-header"><span>ЦЕЛЬ</span><b id="limbo-target-display">2.00x</b></div><div class="limbo-orbit orbit-outer"></div><div class="limbo-orbit orbit-inner"></div><div class="limbo-core"><span>СЛУЧАЙНЫЙ РЕЗУЛЬТАТ</span><strong id="limbo-result">1.00x</strong><i id="limbo-result-status">ОЖИДАЕТ СТАРТА</i></div><div class="limbo-meter"><span>1.00x</span><div class="limbo-meter-track"><i id="limbo-meter-fill"></i><b id="limbo-meter-marker"></b></div><span>ЦЕЛЬ</span></div><div class="limbo-footnote">Достигни или превзойди цель, чтобы получить выплату</div></div>',
    hilo: '<div class="hilo-stage"><div class="hilo-card-group"><div class="hilo-label">ОТКРЫТАЯ КАРТА</div><div class="hilo-card" id="hilo-card"><span id="hilo-rank">?</span><i id="hilo-suit">✦</i><small>ТЕКУЩАЯ</small></div></div><div class="hilo-direction" aria-hidden="true">↗<span>?</span></div><div class="hilo-card-group"><div class="hilo-next-label">СЛЕДУЮЩАЯ</div><div class="hilo-card hilo-next" id="hilo-next"><span id="hilo-next-rank">?</span><i id="hilo-next-suit">?</i><small>СКРЫТА</small></div></div></div>',
    keno: '<div class="keno-stage"><div class="keno-draw-label"><span>ТВОИ ЧИСЛА</span><b id="keno-hit-count" aria-live="polite" aria-atomic="true">0 / 3</b></div><div class="keno-number-grid" id="keno-number-grid" role="group" aria-label="Игровые числа Кено"></div><div class="keno-payout-title">ТАБЛИЦА ВЫПЛАТ <span>МНОЖИТЕЛЬ К СТАВКЕ</span></div><div class="keno-payouts" id="keno-payouts"></div><div class="keno-draw-caption">5 РАЗНЫХ ЧИСЕЛ В РОЗЫГРЫШЕ</div><div class="keno-draw-row" id="keno-draw-row"><span>ОТМЕТЬ ЧИСЛА И ЗАПУСТИ РОЗЫГРЫШ</span></div></div>',
    dice: `<div class="dice-stage" id="dice-stage"><div class="dice-table-badge"><span>3D DICE</span><b>THROW 01</b></div><div class="dice-glow"></div><div class="dice-cage" id="dice-cage">${[1, 2, 3].map(diceCube).join("")}</div><div class="dice-total-card"><span>СУММА БРОСКА</span><b class="dice-score" id="dice-score">—</b></div><div class="dice-caption">ТРИ ОБЪЁМНЫХ КУБИКА · ПОРОГ 10</div></div>`,
    coinflip: '<div class="coin-stage"><div class="coin-spinner" id="coin-spinner"><div class="coin-face coin-front"><strong>ОРЁЛ</strong></div><div class="coin-face coin-back"><strong>РЕШКА</strong></div></div><div class="coin-caption" id="coin-caption">ОРЁЛ ИЛИ РЕШКА</div></div>',
    mines: '<div class="mines-stage"><div class="mines-status"><span id="mines-opened">0/25 КЛЕТОК</span><b id="mines-multiplier">×1.00</b></div><div class="mines-grid" id="mines-grid" role="group" aria-label="Поле мин 5 на 5"></div><button class="button button-quiet mines-random" id="mines-random" type="button" disabled>Открыть случайную клетку</button><button class="button button-primary mines-cashout" id="mines-cashout" type="button" disabled>Сначала открой клетку</button></div>',
    wheel: '<div class="wheel-stage" id="wheel-stage"><div class="wheel-pointer">▼</div><div class="luck-wheel" id="luck-wheel"><div class="wheel-segment-label sector-low">LOW<br><b>2×</b></div><div class="wheel-segment-label sector-mid">MID<br><b>4×</b></div><div class="wheel-segment-label sector-high">HIGH<br><b>3×</b></div></div><div class="wheel-center">LUCK</div><div class="wheel-sector-map"><span class="sector-low">2× · 4 сегмента</span><span class="sector-mid">4× · 2 сегмента</span><span class="sector-high">3× · 3 сегмента</span></div></div>',
    tower: '<div class="tower-stage"><div class="tower-info"><span id="tower-level">ВЫБЕРИ ОДНУ ИЗ ДВУХ ПЛИТОК</span><b id="tower-multiplier">×1.00</b></div><div class="tower-grid" id="tower-grid" role="group" aria-label="Восемь этажей башни, по две плитки"></div><button class="button button-quiet tower-random" id="tower-random" type="button" disabled>Случайная плитка на этаже</button><div class="tower-status" id="tower-status">Начни раунд и сам выбирай плитку на каждом этаже.</div><button class="button button-primary tower-cashout" id="tower-cashout" type="button" disabled>Сначала открой безопасную плитку</button></div>',
  };
  board.innerHTML = templates[game];
  if (game === "plinko") buildPlinkoBoard();
  if (game === "keno") buildKenoBoard();
  if (game === "mines") buildMinesBoard();
  if (game === "roulette") buildRouletteWheel();
  if (game === "tower") buildTowerBoard();
  if (game === "blackjack") document.querySelector("#blackjack-stand").addEventListener("click", () => void submitBlackjackAction("stand"));
  if (game === "tower") document.querySelector("#tower-cashout").addEventListener("click", () => void submitTowerAction("cashout"));
  if (game === "tower") document.querySelector("#tower-random").addEventListener("click", () => void revealTowerTile(Math.floor(Math.random() * 2)));
  document.querySelector("#game-rules").textContent = games[game].rules;
}

function buildRouletteWheel() {
  const pockets = document.querySelector("#roulette-pockets");
  if (!pockets) return;
  const wheel = document.querySelector("#roulette-wheel");
  const radius = wheel.getBoundingClientRect().width * 0.39;
  const step = 360 / rouletteWheelOrder.length;
  const redNumbers = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
  const colors = rouletteWheelOrder.map((number) => number === 0 ? "#318263" : redNumbers.has(number) ? "#9b3148" : "#20232f");
  wheel.style.background = `conic-gradient(${colors.map((color, index) => (
    `${color} ${index * step}deg ${(index + 1) * step}deg`
  )).join(",")})`;
  for (const [index, number] of rouletteWheelOrder.entries()) {
    const pocket = document.createElement("span");
    pocket.className = `roulette-pocket ${number === 0 ? "zero" : redNumbers.has(number) ? "red" : "black"}`;
    pocket.style.setProperty("--roulette-pocket-size", `${Math.max(11, Math.min(18, wheel.clientWidth * 0.068))}px`);
    const labelAngle = (index + 0.5) * step;
    pocket.style.transform = `rotate(${labelAngle}deg) translateY(-${radius}px) rotate(${-labelAngle}deg)`;
    pocket.textContent = String(number);
    pockets.append(pocket);
  }
}

function buildMinesBoard() {
  const grid = document.querySelector("#mines-grid");
  if (!grid) return;
  grid.replaceChildren();
  for (let index = 0; index < 25; index += 1) {
    const cell = document.createElement("button");
    cell.type = "button";
    cell.className = "mine-cell";
    cell.textContent = "◆";
    cell.dataset.index = String(index);
    cell.setAttribute("aria-label", `Клетка ${index + 1}`);
    cell.disabled = true;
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
  for (const [index, cell] of [...grid.children].entries()) {
    cell.className = "mine-cell";
    cell.textContent = "◆";
    cell.setAttribute("aria-label", `Клетка ${index + 1}`);
    if (opened.has(index)) {
      if (mines.has(index)) {
        cell.classList.add("mine-hit");
        cell.textContent = "✹";
        cell.setAttribute("aria-label", `Мина на клетке ${index + 1}`);
      } else {
        cell.classList.add("mine-safe");
        cell.textContent = "✦";
        cell.setAttribute("aria-label", `Безопасная клетка ${index + 1}`);
      }
    } else if (round?.status === "lost" && mines.has(index)) {
      cell.classList.add("mine-shown");
      cell.textContent = "✹";
      cell.setAttribute("aria-label", `Мина на клетке ${index + 1}`);
    }
    cell.disabled = !round || round.status !== "active" || minesActionPending || opened.has(index);
  }
  const openedLabel = document.querySelector("#mines-opened");
  const multiplierLabel = document.querySelector("#mines-multiplier");
  const cashout = document.querySelector("#mines-cashout");
  const randomPick = document.querySelector("#mines-random");
  openedLabel.textContent = `${round?.opened.length || 0}/25 КЛЕТОК`;
  multiplierLabel.textContent = `×${(round?.multiplier ?? 1).toFixed(2)}`;
  const canCashout = round?.status === "active" && round.opened.length > 0 && !minesActionPending;
  randomPick.disabled = round?.status !== "active" || minesActionPending || round.opened.length >= 25 - round.mineCount;
  cashout.disabled = !canCashout;
  cashout.textContent = canCashout
    ? `Забрать ${Math.round(round.wager * round.multiplier * 100) / 100} монет`
    : round?.status === "active"
      ? "Открой безопасную клетку"
      : "Выбери клетки и забери выплату";
  if (activeGame === "mines") {
    playButton.disabled = round?.status === "active" || minesActionPending || Boolean(account && account.coins < MIN_WAGER);
    playButton.innerHTML = round?.status === "active" ? "Раунд уже идёт" : `${games.mines.action} <span>↗</span>`;
    document.querySelector("#bet").disabled = round?.status === "active" || minesActionPending;
    setBetControlsDisabled(round?.status === "active" || minesActionPending);
    document.querySelector("#mine-count").disabled = round?.status === "active" || minesActionPending;
    optionsContainer.querySelectorAll("button").forEach((button) => {
      button.disabled = round?.status === "active" || minesActionPending;
    });
  }
}

async function loadMinesState() {
  if (!account || activeGame !== "mines") return;
  try {
    const response = await apiGet("/api/mines/state");
    renderMinesRound(response.round);
  } catch (error) {
    showMessage(`Не удалось загрузить раунд Мин: ${error.message}`, "message-warning");
  }
}

async function startMinesRound() {
  if (!account) {
    openAuth("register");
    showMessage("Войди, чтобы использовать игровой баланс.", "message-warning");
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
    updateAccount(response.account);
    if (activeGame === "mines") {
      renderMinesRound(response.round);
      showMessage("Раунд начался. Выбирай клетки сам и забирай выплату после безопасного хода.");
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
    updateAccount(response.account);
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
    for (const [tileIndex, tile] of [...row.children].entries()) {
      tile.className = "tower-tile";
      tile.textContent = "◆";
      const selected = opened.get(floor) === tileIndex;
      const failed = round?.failedTile?.floor === floor && round.failedTile.tile === tileIndex;
      tile.setAttribute("aria-label", `Этаж ${floor + 1}, плитка ${tileIndex + 1}`);
      tile.setAttribute("aria-pressed", String(selected || failed));
      if (selected) {
        tile.classList.add("tower-safe");
        tile.textContent = "✦";
        tile.setAttribute("aria-label", `Этаж ${floor + 1}, плитка ${tileIndex + 1}, безопасно`);
      } else if (failed) {
        tile.classList.add("tower-trap");
        tile.textContent = "✹";
        tile.setAttribute("aria-label", `Этаж ${floor + 1}, ловушка на плитке ${tileIndex + 1}`);
      }
      tile.disabled = round?.status !== "active"
        || floor !== round.currentFloor
        || towerActionPending
        || selected
        || failed;
    }
    row.classList.toggle("tower-current-floor", round?.status === "active" && floor === round.currentFloor);
  }
  document.querySelector("#tower-level").textContent = round
    ? `ЭТАЖ ${round.currentFloor} ИЗ 8 · ПРОЙДЕНО ${round.currentFloor}`
    : "ВЫБЕРИ ОДНУ ИЗ ДВУХ ПЛИТОК";
  document.querySelector("#tower-multiplier").textContent = `×${(round?.multiplier ?? 1).toFixed(2)}`;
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
    ? `Забрать ${Math.round(round.wager * round.multiplier * 100) / 100} монет`
    : "Сначала открой безопасную плитку";
  if (activeGame === "tower") {
    playButton.disabled = round?.status === "active" || towerActionPending || Boolean(account && account.coins < MIN_WAGER);
    playButton.innerHTML = round?.status === "active" ? "Раунд идёт" : `${games.tower.action} <span>↗</span>`;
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
    showMessage(`Не удалось загрузить раунд Башни: ${error.message}`, "message-warning");
  }
}

async function startTowerRound() {
  if (!account) {
    openAuth("register");
    showMessage("Войди, чтобы использовать игровой баланс.", "message-warning");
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
    updateAccount(response.account);
    renderTowerRound(response.round);
    showMessage("Раунд начался. Выбирай плитку сам — остановиться и забрать выплату можно после безопасного хода.");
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
    updateAccount(response.account);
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

async function loadCrashState() {
  if (!account || activeGame !== "crash") return;
  try {
    const response = await apiGet("/api/crash/state");
    updateAccount(response.account);
    if (response.round?.status === "active") {
      activeCrashRound = response.round;
      renderCrashRound(response.round);
      scheduleCrashPoll();
    } else if (response.result) {
      finishCrashRound(response);
    } else {
      activeCrashRound = null;
      renderCrashRound(null);
    }
  } catch (error) {
    showMessage(`Не удалось загрузить состояние Crash: ${error.message}`, "message-warning");
  }
}

function renderCrashRound(round) {
  activeCrashRound = round;
  const stage = document.querySelector("#crash-stage");
  if (!stage) return;
  stage.classList.remove("flight-cashed", "flight-crashed");
  document.querySelector("#flight-explosion").classList.add("hidden");
  if (!round) {
    stopCrashFlightAnimation();
    document.querySelector("#flight-multiplier").textContent = "1.00x";
    document.querySelector("#flight-status").textContent = "САМОЛЁТ ГОТОВ К ВЗЛЁТУ";
    drawCrashFlightFrame(1);
  } else {
    const multiplier = round.currentMultiplier ?? round.resultMultiplier ?? 1;
    drawCrashFlightFrame(multiplier);
    if (round.status !== "active") {
      stopCrashFlightAnimation();
      const crashed = round.status === "crashed";
      stage.classList.toggle("flight-cashed", !crashed);
      stage.classList.toggle("flight-crashed", crashed);
      document.querySelector("#flight-status").textContent = crashed
        ? `КРАШ НА ${round.resultMultiplier.toFixed(2)}x`
        : `ЗАБРАНО НА ${round.resultMultiplier.toFixed(2)}x`;
      if (crashed) document.querySelector("#flight-explosion").classList.remove("hidden");
    } else {
      syncCrashFlightClock(round);
      animateCrashFlight();
      document.querySelector("#flight-status").textContent = "ПОЛЁТ ИДЁТ · ЗАБИРАЙ КОГДА ЗАХОЧЕШЬ";
    }
  }
  if (activeGame === "crash") {
    const active = round?.status === "active";
    playButton.disabled = !active && Boolean(account && account.coins < MIN_WAGER);
    playButton.innerHTML = active
      ? `Забрать ${(round.currentMultiplier ?? 1).toFixed(2)}x`
      : `${games.crash.action} <span>↗</span>`;
    document.querySelector("#bet").disabled = active;
    setBetControlsDisabled(active);
    document.querySelector("#auto-cashout-enabled").disabled = active;
    document.querySelector("#multiplier-target").disabled = active || !document.querySelector("#auto-cashout-enabled").checked;
  }
}

function drawCrashFlightFrame(multiplier) {
  const safeMultiplier = Math.min(50, Math.max(1, multiplier));
  document.querySelector("#flight-multiplier").textContent = `${safeMultiplier.toFixed(2)}x`;
  const progress = Math.min(1, Math.max(0, Math.log(safeMultiplier) / Math.log(50)));
  positionPlaneOnFlightPath(progress);
  const trail = document.querySelector("#flight-trail");
  try {
    const length = trail.getTotalLength();
    trail.style.strokeDasharray = `${length}`;
    trail.style.strokeDashoffset = `${length * (1 - progress)}`;
  } catch (error) {
    showMessage(`Не удалось отрисовать траекторию Crash: ${error.message}`, "message-warning");
  }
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

function animateCrashFlight() {
  if (crashAnimationFrame !== null || !crashClockSync) return;
  const frame = (now) => {
    if (activeGame !== "crash" || activeCrashRound?.status !== "active" || !crashClockSync) {
      crashAnimationFrame = null;
      return;
    }
    const elapsed = crashClockSync.elapsed + now - crashClockSync.syncedAt;
    drawCrashFlightFrame(Math.floor(Math.exp(elapsed / 10_000) * 100) / 100);
    crashAnimationFrame = requestAnimationFrame(frame);
  };
  crashAnimationFrame = requestAnimationFrame(frame);
}

function stopCrashFlightAnimation() {
  if (crashAnimationFrame !== null) cancelAnimationFrame(crashAnimationFrame);
  crashAnimationFrame = null;
  crashClockSync = null;
}

function positionPlaneOnFlightPath(progress) {
  const plane = document.querySelector("#flight-plane");
  const trail = document.querySelector("#flight-trail");
  try {
    const length = trail.getTotalLength();
    const distance = Math.min(length, Math.max(0, progress * length));
    const point = trail.getPointAtLength(distance);
    const nextPoint = trail.getPointAtLength(Math.min(length, distance + 1));
    const angle = Math.atan2(nextPoint.y - point.y, nextPoint.x - point.x) * (180 / Math.PI);
    plane.style.left = `${point.x / 760 * 100}%`;
    plane.style.top = `${point.y / 280 * 100}%`;
    plane.style.bottom = "auto";
    plane.style.transform = `translate(-50%, -50%) rotate(${angle}deg)`;
  } catch (error) {
    showMessage(`Не удалось отрисовать траекторию Crash: ${error.message}`, "message-warning");
  }
}

async function startCrashRound() {
  if (!account) {
    openAuth("register");
    showMessage("Войди, чтобы использовать игровой баланс.", "message-warning");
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
    updateAccount(response.account);
    renderCrashRound(response.round);
    showMessage(autoEnabled
      ? `Полёт начался. Авто-кэшаут включён на ${autoCashoutTarget.toFixed(2)}x.`
      : "Полёт начался. Нажми «Забрать» в любой момент до краша.");
    scheduleCrashPoll();
  } catch (error) {
    showMessage(error.message, "message-warning");
    renderCrashRound(null);
  }
}

function scheduleCrashPoll() {
  if (crashPollTimer) clearTimeout(crashPollTimer);
  if (activeGame !== "crash" || !activeCrashRound || crashPollPending) return;
  crashPollTimer = setTimeout(() => void pollCrashRound(), 180);
}

async function pollCrashRound() {
  if (crashPollPending || activeGame !== "crash" || !activeCrashRound) return;
  crashPollPending = true;
  let continuePolling = false;
  try {
    const response = await apiGet("/api/crash/state");
    updateAccount(response.account);
    if (response.result) {
      finishCrashRound(response);
    } else if (response.round?.status === "active") {
      renderCrashRound(response.round);
      continuePolling = true;
    } else {
      activeCrashRound = null;
      renderCrashRound(null);
    }
  } catch (error) {
    showMessage(`Не удалось обновить полёт: ${error.message}`, "message-warning");
    continuePolling = true;
  } finally {
    crashPollPending = false;
    if (continuePolling) scheduleCrashPoll();
  }
}

function finishCrashRound(response) {
  if (crashPollTimer) clearTimeout(crashPollTimer);
  crashPollTimer = null;
  activeCrashRound = null;
  if (response.account) updateAccount(response.account);
  renderCrashRound(response.round);
  showMessage(response.message, response.payout > 0 ? "message-win" : "message-loss");
  addRecent("crash", response.round.wager, response.payout, response.message);
}

async function cashOutCrashRound() {
  if (!activeCrashRound) return;
  playButton.disabled = true;
  try {
    const response = await apiRequest("/api/crash/cashout", {});
    finishCrashRound(response);
  } catch (error) {
    if (error.status === 409) {
      await loadCrashState();
      return;
    }
    showMessage(error.message, "message-warning");
  } finally {
    if (activeGame === "crash" && activeCrashRound?.status === "active") renderCrashRound(activeCrashRound);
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
      element.className = `result-card${red ? " red-card" : ""} deal-in`;
      element.style.animationDelay = `${index * 80}ms`;
      element.textContent = `${rankLabel(card.rank)}${card.suit}`;
      return element;
    }));
    if (hidden) {
      const card = document.createElement("span");
      card.className = "result-card card-back deal-in";
      card.textContent = "?";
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
  const stand = document.querySelector("#blackjack-stand");
  stand.disabled = !active || blackjackActionPending;
  stand.textContent = blackjackActionPending
    ? "Обработка…"
    : round?.result === "bust"
      ? "Перебор · раздача завершена"
      : round?.status === "settled"
        ? "Раздача завершена"
        : "Остановиться";
  stand.setAttribute("aria-label", stand.textContent);
  if (activeGame === "blackjack") {
    playButton.disabled = blackjackActionPending || (!active && Boolean(account && account.coins < MIN_WAGER));
    playButton.innerHTML = active ? "Взять карту" : `${games.blackjack.action} <span>↗</span>`;
    document.querySelector("#bet").disabled = active || blackjackActionPending;
    setBetControlsDisabled(active || blackjackActionPending);
  }
}

async function loadBlackjackState() {
  if (!account || activeGame !== "blackjack") return;
  try {
    const response = await apiGet("/api/blackjack/state");
    renderBlackjackRound(response.round);
    if (!response.round) showMessage("Сделай ставку, чтобы начать новую раздачу.");
    else showMessage(`Твой ход: ${response.round.player.score} очков. Возьми карту или остановись.`);
  } catch (error) {
    showMessage(`Не удалось загрузить раздачу: ${error.message}`, "message-warning");
  }
}

async function startBlackjackRound() {
  if (!account) {
    openAuth("register");
    showMessage("Войди, чтобы использовать игровой баланс.", "message-warning");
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
    updateAccount(response.account);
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
    updateAccount(response.account);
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
    const randomize = document.createElement("button");
    randomize.type = "button";
    randomize.className = "option-randomize";
    randomize.textContent = "Случайный выбор";
    randomize.addEventListener("click", () => selectOption(config.options[Math.floor(Math.random() * config.options.length)][0]));
    optionsContainer.append(randomize);
    return;
  }

  if (config.optionType === "plinko") {
    optionsContainer.innerHTML = '<div class="multiplier-row"><input id="plinko-rows" type="range" min="6" max="16" value="8" step="1" aria-label="Количество рядов Plinko"><output id="plinko-rows-output">8 рядов · 9 корзин</output></div><div class="slider-ends"><span>6 рядов</span><span>16 рядов</span></div>';
    document.querySelector("#plinko-rows").addEventListener("input", (event) => {
      if (activePlinkoBalls > 0) {
        event.currentTarget.value = String(selectedOption.rows);
        return;
      }
      selectedOption = { rows: Number(event.currentTarget.value) };
      document.querySelector("#plinko-rows-output").value = `${selectedOption.rows} рядов · ${selectedOption.rows + 1} корзин`;
      if (activeGame === "plinko") buildPlinkoBoard();
    });
    return;
  }

  if (config.optionType === "crash") {
    optionsContainer.innerHTML = `<label class="auto-cashout-toggle"><input id="auto-cashout-enabled" type="checkbox"><span>Включить авто-кэшаут</span></label><div class="multiplier-row"><input id="multiplier-target" type="range" min="1.1" max="${config.max}" value="2" step="0.1" aria-label="Целевой множитель авто-кэшаута" disabled><output id="multiplier-output">2.00x</output></div><div class="slider-ends"><span>1.10x</span><span>${Number(config.max).toFixed(2)}x</span></div>`;
    const enabled = document.querySelector("#auto-cashout-enabled");
    const slider = document.querySelector("#multiplier-target");
    enabled.addEventListener("change", () => { slider.disabled = !enabled.checked; });
    slider.addEventListener("input", () => {
      document.querySelector("#multiplier-output").value = `${Number(slider.value).toFixed(2)}x`;
    });
    return;
  }

  if (config.optionType === "mines") {
    optionsContainer.innerHTML = '<div class="multiplier-row"><input id="mine-count" type="range" min="1" max="24" value="3" step="1" aria-label="Количество мин"><output id="mine-count-output">3 мины</output></div><div class="slider-ends"><span>1 мина</span><span>24 мины</span></div><small class="option-hint">На поле из 25 клеток всегда останется хотя бы одна безопасная.</small>';
    document.querySelector("#mine-count").addEventListener("input", (event) => {
      selectedOption = Number(event.currentTarget.value);
      document.querySelector("#mine-count-output").value = `${selectedOption} ${selectedOption === 1 ? "мина" : selectedOption < 5 ? "мины" : "мин"}`;
    });
    return;
  }

  if (config.optionType === "multiplier") {
    const min = 1.1;
    const step = 0.1;
    const format = (value) => `${Number(value).toFixed(2)}x`;
    optionsContainer.innerHTML = `<div class="multiplier-row"><input id="multiplier-target" type="range" min="${min}" max="${config.max}" value="${config.initial}" step="${step}" aria-label="Целевой множитель Limbo"><output id="multiplier-output">${format(config.initial)}</output></div><div class="slider-ends"><span>${format(min)}</span><span>${format(config.max)}</span></div>`;
    const slider = document.querySelector("#multiplier-target");
    slider.addEventListener("input", () => {
      selectedOption = Number(slider.value);
      document.querySelector("#multiplier-output").value = format(selectedOption);
      const target = document.querySelector("#limbo-target-display");
      if (target) target.textContent = `${selectedOption.toFixed(2)}x`;
      const marker = document.querySelector("#limbo-meter-marker");
      if (marker) marker.style.left = `${Math.min(96, Math.max(4, (Number(slider.value) - min) / (config.max - min) * 100))}%`;
    });
    return;
  }

  if (config.optionType === "keno") {
    optionsContainer.innerHTML = '<label class="keno-setting"><span>ЧИСЕЛ НА ПОЛЕ</span><div class="multiplier-row"><input id="keno-board-size" type="range" min="12" max="24" value="12" step="1" aria-label="Размер поля Кено"><output id="keno-board-size-output">12</output></div></label><label class="keno-setting"><span>ВЫБРАТЬ ЧИСЕЛ</span><div class="multiplier-row"><input id="keno-pick-count" type="range" min="1" max="5" value="3" step="1" aria-label="Сколько чисел выбрать"><output id="keno-pick-count-output">3</output></div></label><button class="option-randomize" id="keno-randomize" type="button">Случайный набор</button>';
    document.querySelector("#keno-board-size").addEventListener("input", (event) => {
      const boardSize = Number(event.currentTarget.value);
      const pickCount = Math.min(selectedOption.pickCount, boardSize, 5);
      selectedOption = { ...selectedOption, boardSize, pickCount, selected: selectedOption.selected.filter((number) => number <= boardSize).slice(0, pickCount) };
      if (selectedOption.selected.length < pickCount) selectedOption.selected = [...selectedOption.selected, ...randomNumbers(boardSize, pickCount, selectedOption.selected)];
      document.querySelector("#keno-board-size-output").value = String(boardSize);
      document.querySelector("#keno-pick-count").value = String(pickCount);
      document.querySelector("#keno-pick-count-output").value = String(pickCount);
      if (activeGame === "keno") buildKenoBoard();
    });
    document.querySelector("#keno-pick-count").addEventListener("input", (event) => {
      const pickCount = Number(event.currentTarget.value);
      selectedOption = { ...selectedOption, pickCount, selected: selectedOption.selected.slice(0, pickCount) };
      if (selectedOption.selected.length < pickCount) selectedOption.selected = [...selectedOption.selected, ...randomNumbers(selectedOption.boardSize, pickCount, selectedOption.selected)];
      document.querySelector("#keno-pick-count-output").value = String(pickCount);
      if (activeGame === "keno") buildKenoBoard();
    });
    document.querySelector("#keno-randomize").addEventListener("click", () => {
      selectedOption = { ...selectedOption, selected: randomNumbers(selectedOption.boardSize, selectedOption.pickCount) };
      if (activeGame === "keno") buildKenoBoard();
    });
  }
}

function buildTowerBoard() {
  const grid = document.querySelector("#tower-grid");
  if (!grid) return;
  grid.replaceChildren();
  for (let floor = 7; floor >= 0; floor -= 1) {
    const row = document.createElement("div");
    row.className = "tower-floor";
    row.dataset.floor = String(floor);
    for (let tileIndex = 0; tileIndex < 2; tileIndex += 1) {
      const tile = document.createElement("button");
      tile.type = "button";
      tile.className = "tower-tile";
      tile.textContent = "◆";
      tile.dataset.tile = String(tileIndex);
      tile.setAttribute("aria-label", `Этаж ${floor + 1}, плитка ${tileIndex + 1}`);
      tile.setAttribute("aria-pressed", "false");
      tile.disabled = true;
      tile.addEventListener("click", () => void revealTowerTile(tileIndex));
      row.append(tile);
    }
    grid.append(row);
  }
}

function buildPlinkoBoard() {
  const board = document.querySelector("#plinko-board");
  if (!board) return;
  board.replaceChildren();
  const rows = selectedOption?.rows || 8;
  const rowsSlider = document.querySelector("#plinko-rows");
  if (rowsSlider) rowsSlider.disabled = activePlinkoBalls > 0;
  board.dataset.rows = String(rows);
  const rowGap = Math.max(13, Math.min(29, 240 / rows));
  board.style.setProperty("--row-gap", `${rowGap}px`);
  board.style.height = `${Math.ceil(13 + rows * rowGap + 34)}px`;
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
  const multipliers = plinkoMultipliers(rows);
  const buckets = document.querySelector("#plinko-buckets");
  buckets.style.gridTemplateColumns = `repeat(${multipliers.length}, minmax(0, 1fr))`;
  buckets.replaceChildren(...multipliers.map((multiplier, index) => {
    const bucket = document.createElement("span");
    bucket.textContent = `${multiplier.toFixed(2)}×`;
    bucket.setAttribute("aria-label", `Корзина ${index + 1}: ${multiplier.toFixed(2)} множителя`);
    return bucket;
  }));
  const randomLaunch = document.querySelector("#plinko-random-launch");
  if (randomLaunch && randomLaunch.dataset.listenerReady !== "true") {
    randomLaunch.addEventListener("click", launchRandomPlinkoBall);
    randomLaunch.dataset.listenerReady = "true";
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

function launchRandomPlinkoBall() {
  const board = document.querySelector("#plinko-board");
  if (!board) return;
  const bounds = board.getBoundingClientRect();
  const randomX = bounds.left + bounds.width * (0.12 + Math.random() * 0.76);
  void firePlinkoBall({ clientX: randomX });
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
  const startX = Math.max(8, Math.min(92, ((event.clientX - bounds.left) / bounds.width) * 100));
  clearPlinkoBucketHighlight();
  const ball = document.createElement("span");
  const controller = new AbortController();
  activePlinkoControllers.add(controller);
  activePlinkoBalls += 1;
  const rowSlider = document.querySelector("#plinko-rows");
  if (rowSlider) rowSlider.disabled = true;
  ball.className = "plinko-live-ball";
  ball.textContent = "●";
  ball.style.left = `${startX / 100 * bounds.width}px`;
  ball.style.top = "5px";
  board.append(ball);
  try {
    const response = await apiRequest("/api/play", {
      game: "plinko",
      wager,
      option: selectedOption,
      requestId: createRequestId(),
    });
    void refreshAccount();
    if (controller.signal.aborted) {
      void refreshAccount();
      return;
    }
    await animatePlinkoPath(ball, board, response.outcome.path, startX / 100 * bounds.width, controller.signal);
    if (controller.signal.aborted) return;
    highlightPlinkoBucket(response.outcome.bucket);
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
  grid.style.setProperty("--keno-columns", String(Math.min(6, Math.ceil(Math.sqrt(boardSize)))));
  for (let number = 1; number <= boardSize; number += 1) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `keno-number${selected.includes(number) ? " selected" : ""}`;
    button.textContent = String(number).padStart(2, "0");
    button.setAttribute("aria-pressed", String(selected.includes(number)));
    button.addEventListener("click", () => {
      const picks = selectedOption.selected;
      if (picks.includes(number)) selectedOption = { ...selectedOption, selected: picks.filter((value) => value !== number) };
      else if (picks.length < selectedOption.pickCount) selectedOption = { ...selectedOption, selected: [...picks, number] };
      buildKenoBoard();
    });
    grid.append(button);
  }
  grid.querySelectorAll(".keno-number").forEach((button) => {
    button.disabled = selected.length >= pickCount && !selected.includes(Number(button.textContent));
  });
  document.querySelector("#keno-hit-count").textContent = `${selected.length} / ${pickCount}`;
  renderKenoPayouts(boardSize, pickCount);
}

function setKenoBusy(busy) {
  document.querySelectorAll("#keno-board-size, #keno-pick-count, #keno-randomize").forEach((control) => {
    control.disabled = busy;
  });
  document.querySelectorAll(".keno-number").forEach((button) => {
    const selected = selectedOption.selected.includes(Number(button.textContent));
    button.disabled = busy || (selectedOption.selected.length >= selectedOption.pickCount && !selected);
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
  const scale = 0.943 / rawReturn;
  return probabilities.map((_, hits) => Math.floor((hits === 0 ? 0 : 2 ** (hits - 1)) * scale * 100) / 100);
}

function plinkoMultipliers(rows) {
  const raw = Array.from({ length: rows + 1 }, (_, bucket) => 2 ** Math.abs(bucket - rows / 2));
  const expected = raw.reduce((total, value, bucket) => total + combinations(rows, bucket) * value, 0) / 2 ** rows;
  return raw.map((value) => Math.floor(value / expected * 0.9645 * 100) / 100);
}

function renderKenoPayouts(boardSize, pickCount) {
  const container = document.querySelector("#keno-payouts");
  if (!container) return;
  const multipliers = kenoMultipliers(boardSize, pickCount);
  container.replaceChildren(...multipliers.map((multiplier, hits) => {
    const item = document.createElement("span");
    item.innerHTML = `<b>${hits}</b><small>${multiplier.toFixed(2)}×</small>`;
    return item;
  }));
}

function setActiveRoute(route, game = "") {
  playRequestSequence += 1;
  setBetControlsDisabled(false);
  document.querySelector("#bet").disabled = false;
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
  document.querySelectorAll(".nav-link, .game-nav-link").forEach((link) => link.classList.remove("active"));
  if (route === "lobby") {
    document.querySelector("#lobby-view").classList.remove("hidden");
    document.querySelector('[data-route="lobby"]').classList.add("active");
    document.querySelector("#page-label").textContent = "Лобби";
    activeGame = null;
  } else if (route === "history") {
    document.querySelector("#history-view").classList.remove("hidden");
    document.querySelector('[data-route="history"]').classList.add("active");
    document.querySelector("#page-label").textContent = "История";
    activeGame = null;
    void loadHistory();
  } else if (route === "wallet") {
    document.querySelector("#wallet-view").classList.remove("hidden");
    document.querySelector('[data-route="wallet"]').classList.add("active");
    document.querySelector("#page-label").textContent = "Кошелёк";
    activeGame = null;
    if (!account) {
      openAuth("register");
      document.querySelector("#wallet-view").classList.add("hidden");
    } else {
      void loadWallet();
    }
  } else {
    activeGame = game;
    updateOddsIndicator(game);
    document.querySelector("#game-view").classList.remove("hidden");
    document.querySelector(`[data-game-link="${game}"]`).classList.add("active");
    document.querySelector("#page-label").textContent = games[game].title;
    document.querySelector("#game-category").textContent = games[game].category;
    document.querySelector("#game-title").textContent = games[game].title;
    document.querySelector("#game-description").textContent = games[game].description;
    document.querySelector("#bet-panel-title").textContent = game === "crash"
      ? "Управляй полётом"
      : game === "blackjack" ? "Ставка на раздачу" : "Сделай ставку";
    document.querySelector("#play-button").innerHTML = `${games[game].action} <span>↗</span>`;
    document.querySelector("#play-button").disabled = Boolean(account && account.coins < MIN_WAGER);
    roundNumber += 1;
    document.querySelector("#round-number").textContent = `РАУНД #${String(roundNumber).padStart(3, "0")}`;
    renderOptions(game);
    renderBoard(game);
    showMessage("Сделай ставку, чтобы начать игру.");
    if (game === "mines" && account) void loadMinesState();
    if (game === "tower" && account) void loadTowerState();
    if (game === "crash" && account) void loadCrashState();
    if (game === "blackjack" && account) void loadBlackjackState();
  }
  closeMobileNav();
  window.scrollTo({ top: 0, behavior: "auto" });
}

function routeFromHash() {
  const route = location.hash.replace(/^#\/?/, "");
  const parts = route.split("/");
  if (parts[0] === "history") setActiveRoute("history");
  else if (parts[0] === "wallet") setActiveRoute("wallet");
  else if (parts[0] === "game" && games[parts[1]]) setActiveRoute("game", parts[1]);
  else setActiveRoute("lobby");
}

window.addEventListener("hashchange", routeFromHash);
document.querySelectorAll("[data-game]").forEach((card) => {
  card.addEventListener("click", () => {
    const target = `#/game/${card.dataset.game}`;
    if (location.hash === target) routeFromHash();
  });
});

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

async function animatePlinkoPath(ball, board, path, startX, signal) {
  const centerX = board.clientWidth / 2;
  const pegSpacing = board.clientWidth / (path.length + 1);
  const rowGap = Number.parseFloat(getComputedStyle(board).getPropertyValue("--row-gap")) || 20;
  board.style.setProperty("--peg-gap", `${pegSpacing}px`);
  ball.style.transform = "translate(-50%,-50%)";
  let column = 0;
  let currentX = startX;
  let currentY = 2;
  const duration = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 210;

  for (let step = 0; step < path.length; step += 1) {
    column += path[step];
    const nextX = centerX + (column - (step + 1) / 2) * pegSpacing;
    const nextY = 13 + (step + 1) * rowGap;
    const startY = currentY;
    const startPositionX = currentX;
    const pegKick = (Math.random() - 0.5) * pegSpacing * 0.28;
    const bounceHeight = 4 + Math.random() * 5;
    await animateOverTime(duration, (progress) => {
      const fall = 1 - (1 - progress) ** 2;
      const deflection = Math.sin(progress * Math.PI) * pegKick
        + Math.sin(progress * Math.PI * 3) * Math.sin(progress * Math.PI) * 1.8;
      ball.style.left = `${startPositionX + (nextX - startPositionX) * fall + deflection}px`;
      ball.style.top = `${startY + (nextY - startY) * fall - Math.sin(progress * Math.PI) * bounceHeight}px`;
      ball.style.rotate = `${progress * (path[step] === 1 ? 215 : -215)}deg`;
    }, signal);
    currentX = nextX;
    currentY = nextY;
  }

  const bucket = column;
  const bucketX = (bucket + 0.5) * board.clientWidth / (path.length + 1);
  const finalY = board.clientHeight - 8;
  const startY = currentY;
  const startPositionX = currentX;
  await animateOverTime(duration, (progress) => {
    const fall = 1 - (1 - progress) ** 2;
    ball.style.left = `${startPositionX + (bucketX - startPositionX) * fall}px`;
    ball.style.top = `${startY + (finalY - startY) * fall}px`;
  }, signal);
}

function rankLabel(card) {
  return ({ 1: "A", 11: "J", 12: "Q", 13: "K" })[card] || String(card);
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
      const symbols = ["🍒", "🍋", "🍇", "🔔", "💎", "7️⃣"];
      for (let itemIndex = 0; itemIndex < 7; itemIndex += 1) {
        const item = document.createElement("span");
        item.textContent = itemIndex === 6 ? outcome.reels[index] : symbols[(itemIndex + index * 2) % symbols.length];
        track.append(item);
      }
      track.style.animation = "none";
      track.style.transform = "translateY(-708px)";
      track.style.animation = "slot-stop-reel 420ms cubic-bezier(.16,.8,.24,1) both";
    }
    await wait(450, signal);
    document.querySelectorAll(".slot-cylinder").forEach((cylinder, index) => {
      cylinder.queryState = outcome.reels[index];
      cylinder.classList.add(outcome.won ? "reel-win" : "reel-stop");
    });
    document.querySelector("#slot-payline").textContent =
      `${outcome.reels.join("  ·  ")} — ${outcome.won ? "ВЫИГРЫШНАЯ КОМБИНАЦИЯ" : "КОМБИНАЦИЯ НЕ СОВПАЛА"}`;
  } else if (game === "roulette") {
    const wheel = document.querySelector("#roulette-wheel");
    const pockets = document.querySelector("#roulette-pockets");
    const pocketIndex = rouletteWheelOrder.indexOf(outcome.number);
    const step = 360 / rouletteWheelOrder.length;
    const rotation = 1440 - (pocketIndex + 0.5) * step - outcome.landingOffsetDegrees;
    wheel.style.transition = "none";
    wheel.style.transform = "rotate(0deg)";
    await wait(30, signal);
    wheel.style.transition = "transform 3.2s cubic-bezier(.09,.76,.14,1)";
    wheel.style.transform = `rotate(${rotation}deg)`;
    pockets.classList.add("pockets-glow");
    await wait(3200, signal);
    wheel.style.transform = `rotate(${rotation}deg)`;
    pockets.classList.remove("pockets-glow");
    document.querySelector("#roulette-outcome").textContent = outcome.number;
    document.querySelector("#roulette-outcome").className = "roulette-outcome";
    document.querySelector("#roulette-outcome").classList.add(outcome.color);
  } else if (game === "limbo") {
    const result = document.querySelector("#limbo-result");
    const target = document.querySelector("#limbo-target-display");
    target.textContent = `${outcome.targetMultiplier.toFixed(2)}x`;
    const duration = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 1150;
    await animateOverTime(duration, (progress) => {
      const value = 1 + (outcome.resultMultiplier - 1) * (1 - (1 - progress) ** 3);
      result.textContent = `${value.toFixed(2)}x`;
    }, signal);
    document.querySelector("#limbo-stage").classList.add(outcome.won ? "limbo-win" : "limbo-loss");
    const resultStatus = document.querySelector("#limbo-result-status");
    const fill = document.querySelector("#limbo-meter-fill");
    const targetValue = Number(document.querySelector("#multiplier-target")?.value || 2);
    fill.style.width = `${Math.min(100, outcome.resultMultiplier / targetValue * 100)}%`;
    resultStatus.textContent = outcome.won ? "ЦЕЛЬ ПРОЙДЕНА" : "ЦЕЛЬ НЕ ДОСТИГНУТА";
  } else if (game === "hilo") {
    const nextCard = document.querySelector("#hilo-next");
    nextCard.classList.add("card-turning");
    await wait(500, signal);
    document.querySelector("#hilo-next-rank").textContent = rankLabel(outcome.next);
    document.querySelector("#hilo-next-suit").textContent = outcome.nextSuit;
    nextCard.classList.remove("card-turning");
    nextCard.classList.add(outcome.won ? "card-win" : "card-loss");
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
    const cage = document.querySelector("#dice-cage");
    const cubes = [...document.querySelectorAll(".dice-cube")];
    const values = outcome.dice;
    cage.classList.remove("dice-cage-rolling");
    cubes.forEach((cube, index) => {
      cube.className = "dice-cube";
      cube.style.setProperty("--die-land-x", `${(index - 1) * 10 + Math.floor(Math.random() * 9) - 4}px`);
      cube.style.setProperty("--die-land-y", `${Math.floor(Math.random() * 11) - 5}px`);
      const tossX = (index - 1) * 22 + Math.floor(Math.random() * 73) - 36;
      cube.style.setProperty("--die-roll-x", `${tossX}px`);
      cube.style.setProperty("--die-return-x", `${-tossX * 0.5}px`);
      const finalRotation = [
        [-28, 26],
        [62, 26],
        [-28, -64],
        [-28, 116],
        [-118, 26],
        [-28, 206],
      ][values[index] - 1];
      cube.style.setProperty("--die-spin-x", `${finalRotation[0] + (2 + Math.floor(Math.random() * 2)) * 360}deg`);
      cube.style.setProperty("--die-spin-y", `${finalRotation[1] + (2 + Math.floor(Math.random() * 2)) * 360}deg`);
      cube.style.setProperty("--die-spin-z", `${(2 + Math.floor(Math.random() * 2)) * 360}deg`);
      cube.dataset.value = values[index];
    });
    void cage.offsetWidth;
    cage.classList.add("dice-cage-rolling");
    await wait(1380, signal);
    cage.classList.remove("dice-cage-rolling");
    cubes.forEach((cube) => cube.classList.add(`die-value-${cube.dataset.value}`));
    document.querySelector("#dice-score").textContent = outcome.roll;
    document.querySelector("#dice-stage").classList.add(outcome.won ? "result-win" : "result-loss");
  } else if (game === "coinflip") {
    const coin = document.querySelector("#coin-spinner");
    const caption = document.querySelector("#coin-caption");
    coin.classList.remove("show-tails", "show-heads");
    coin.style.transition = "none";
    coin.style.transform = "rotateY(0deg)";
    void coin.offsetWidth;
    coin.style.removeProperty("transition");
    coin.classList.add("coin-flipping");
    coin.style.setProperty("--coin-result", outcome.result === "tails" ? "1980deg" : "1800deg");
    await wait(1150, signal);
    coin.classList.remove("coin-flipping");
    coin.classList.add(outcome.result === "tails" ? "show-tails" : "show-heads");
    const label = outcome.result === "tails" ? "РЕШКА" : "ОРЁЛ";
    caption.textContent = label;
  } else if (game === "wheel") {
    const wheel = document.querySelector("#luck-wheel");
    const finalAngle = 1440 - outcome.angle;
    wheel.style.transition = "none";
    wheel.style.transform = "rotate(0deg)";
    await wait(30, signal);
    wheel.style.transition = "transform 3s cubic-bezier(.09,.76,.14,1)";
    wheel.style.transform = `rotate(${finalAngle}deg)`;
    await wait(3000, signal);
    document.querySelector("#wheel-stage")?.classList.add(`wheel-result-${outcome.sector}`);
  }
}

function addRecent() {
  if (location.hash.startsWith("#/history")) void loadHistory();
}

function renderHistorySummary(summary = {}) {
  const format = (value) => `${(Number.isFinite(Number(value)) ? Number(value) : 0).toLocaleString("ru-RU")} монет`;
  document.querySelector("#history-won").textContent = format(summary.won);
  document.querySelector("#history-lost").textContent = format(summary.lost);
  document.querySelector("#history-rounds").textContent = Number(summary.rounds || 0).toLocaleString("ru-RU");
  historySummary.classList.toggle("history-summary-empty", !summary.rounds);
}

function renderHistory(items, append = false) {
  if (!append) recentList.replaceChildren();
  if (!append && !items.length) {
    const empty = document.createElement("div");
    empty.className = "history-empty";
    empty.textContent = "Сыграй первый раунд — он появится здесь.";
    recentList.append(empty);
    return;
  }
  for (const play of items) {
    const row = document.createElement("article");
    row.className = "history-row";
    const label = document.createElement("div");
    label.className = "history-game";
    const gameTitle = games[play.game]?.title || "Игра";
    const gameIcon = document.createElement("span");
    gameIcon.className = "history-game-icon";
    gameIcon.textContent = gameTitle.slice(0, 1);
    const description = document.createElement("span");
    const title = document.createElement("b");
    title.textContent = gameTitle;
    const details = document.createElement("small");
    details.textContent = `${new Date(play.settledAt).toLocaleString("ru-RU")} · ставка ${Number(play.wager).toLocaleString("ru-RU")} монет · выплата ${Number(play.payout).toLocaleString("ru-RU")} монет`;
    description.append(title, details);
    label.append(gameIcon, description);
    const outcome = document.createElement("span");
    const net = Number.isFinite(play.net) ? play.net : Number(play.payout) - Number(play.wager);
    outcome.className = `history-payout ${net > 0 ? "recent-win" : net < 0 ? "recent-loss" : ""}`;
    outcome.textContent = `${net > 0 ? "+" : net < 0 ? "−" : ""}${Math.abs(net).toLocaleString("ru-RU")} монет`;
    row.append(label, outcome);
    recentList.append(row);
  }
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
    empty.textContent = "Войди в аккаунт, чтобы посмотреть историю игр.";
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
    pending: "Ожидает перевода",
    creating_invoice: "Создаётся счёт",
    invoice_error: "Ошибка создания счёта",
    waiting: "Ожидает оплаты",
    confirming: "Подтверждается в сети",
    confirmed: "Подтверждено процессингом",
    finished: "Завершено",
    credited: "Зачислено",
    sent: "Отправлено администратором",
    awaiting_verification: "Ожидает подтверждения администратора",
    submitting: "Передаётся в NOWPayments",
    submission_unknown: "Результат передачи не определён",
    processing: "Выполняется процессингом",
    expired: "Счёт истёк",
    failed: "Ошибка оплаты",
    refunded: "Возвращено",
    rejected: "Отклонено · монеты возвращены",
  })[status] || status;
}

function renderWalletTransactions(wallet) {
  const container = document.querySelector("#wallet-transactions");
  container.replaceChildren();
  const entries = [
    ...wallet.deposits.map((entry) => ({ ...entry, kind: "Пополнение" })),
    ...wallet.withdrawals.map((entry) => ({ ...entry, kind: "Вывод" })),
  ].sort((left, right) => new Date(right.createdAt) - new Date(left.createdAt));
  if (!entries.length) {
    const empty = document.createElement("div");
    empty.className = "history-empty";
    empty.textContent = "Здесь появятся блокчейн-пополнения и заявки на вывод.";
    container.append(empty);
    return;
  }
  for (const entry of entries) {
    const row = document.createElement("article");
    row.className = "wallet-transaction";
    const summary = document.createElement("div");
    const heading = document.createElement("b");
    const requestedAmount = entry.provider === "nowpayments" && entry.priceAmount
      ? `${entry.priceAmount} USD`
      : `${entry.amountUsdt} USDT`;
    heading.textContent = `${entry.kind} · ${requestedAmount}`;
    const detail = document.createElement("small");
    const tx = entry.transactionId ? ` · TX ${entry.transactionId.slice(0, 12)}…` : "";
    const received = entry.receivedUsdt ? ` · Получено ${entry.receivedUsdt} USDT` : "";
    const destination = entry.kind === "Вывод" && entry.destination ? ` · ${entry.destination}` : "";
    detail.textContent = `${new Date(entry.createdAt).toLocaleString("ru-RU")} · ${statusLabel(entry.status)}${received}${tx}${destination}`;
    summary.append(heading, detail);
    const amount = document.createElement("span");
    amount.className = "wallet-transaction-amount";
    amount.textContent = `${entry.kind === "Пополнение" ? "+" : "−"}${Number(entry.coins).toLocaleString("ru-RU")} монет`;
    row.append(summary, amount);
    container.append(row);
  }
}

async function loadWallet() {
  if (!account) return;
  try {
    const wallet = await apiGet("/api/wallet");
    updateAccount(wallet.account);
    const paymentsEnabled = Boolean(wallet.payment?.enabled);
    walletActionsEnabled = paymentsEnabled || wallet.crypto.enabled;
    document.querySelector("#wallet-rate").textContent = paymentsEnabled
      ? `NOWPayments: выбери монету на странице счёта. Зачисление в USDT (${wallet.payment.outcomeCurrency.toUpperCase()}); курс — 1 USDT = ${Number(wallet.payment.coinsPerUsdt).toLocaleString("ru-RU")} монет.`
      : wallet.crypto.enabled
        ? `Резервный режим: 1 USDT = ${Number(wallet.crypto.coinsPerUsdt).toLocaleString("ru-RU")} монет. Зачисление после ${wallet.crypto.requiredConfirmations} подтверждений.`
        : "Пополнения отключены до настройки NOWPayments и публичного HTTPS callback.";
    document.querySelector("#deposit-form button[type=submit]").disabled = !walletActionsEnabled || depositSubmitting;
    document.querySelector("#withdraw-form button[type=submit]").disabled = !walletActionsEnabled || withdrawalSubmitting;
    document.querySelector("#deposit-amount-label").textContent = paymentsEnabled ? "Сумма пополнения, USD" : "Сумма пополнения, USDT";
    document.querySelector("#deposit-tron-details").classList.toggle("hidden", paymentsEnabled);
    document.querySelector("#withdraw-destination-label").textContent = paymentsEnabled
      ? `Адрес кошелька · ${wallet.payment.payoutCurrency.toUpperCase()}`
      : "Ваш TRON-адрес (начинается с T)";
    document.querySelector("#withdraw-destination").placeholder = paymentsEnabled
      ? "Адрес для выбранной сети выплат"
      : "TRON Base58 адрес";
    document.querySelector("#withdraw-hint").textContent = paymentsEnabled
      ? "Заявка резервирует монеты и ждёт подтверждения администратора. После передачи выплата будет выполнена через NOWPayments."
      : "Монеты резервируются. Администратор вручную отправит USDT из кошелька и добавит хэш транзакции.";
    renderWalletTransactions(wallet);
  } catch (error) {
    document.querySelector("#deposit-feedback").textContent = error.message;
  }
}

document.querySelector("#deposit-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (depositSubmitting) return;
  depositSubmitting = true;
  const submitButton = document.querySelector("#deposit-form button[type=submit]");
  submitButton.disabled = true;
  const feedback = document.querySelector("#deposit-feedback");
  feedback.textContent = "";
  const payload = { amountUsdt: document.querySelector("#deposit-amount").value };
  try {
    const result = await apiRequest("/api/deposits", { ...payload, requestId: walletRequestId("deposit", payload) });
    if (result.pending) {
      feedback.textContent = "Счёт ещё создаётся. Обнови кошелёк через несколько секунд.";
      await loadWallet();
      return;
    }
    walletRequestIds.delete("deposit");
    if (result.invoiceUrl) {
      const invoiceLink = document.querySelector("#deposit-invoice-link");
      invoiceLink.href = result.invoiceUrl;
      invoiceLink.classList.remove("hidden");
      feedback.textContent = "Счёт создан. На странице процессинга выбери удобную монету и сеть.";
    } else {
      document.querySelector("#deposit-address").textContent = result.receiveAddress;
      document.querySelector("#deposit-quoted-amount").textContent = result.deposit.amountUsdt;
      document.querySelector("#deposit-qr").src = `/api/deposits/${encodeURIComponent(result.deposit.id)}/qr.png`;
      document.querySelector("#deposit-invoice-link").classList.add("hidden");
      feedback.textContent = "Заявка создана. Переведи точную сумму в сети TRON (TRC-20).";
    }
    document.querySelector("#deposit-instructions").classList.remove("hidden");
    await loadWallet();
  } catch (error) {
    feedback.textContent = error.message;
    if (error.status && error.status < 500) walletRequestIds.delete("deposit");
    if (!error.status || error.status >= 500) void loadWallet();
  } finally {
    depositSubmitting = false;
    submitButton.disabled = !walletActionsEnabled;
  }
});

document.querySelector("#withdraw-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (withdrawalSubmitting) return;
  withdrawalSubmitting = true;
  const submitButton = document.querySelector("#withdraw-form button[type=submit]");
  submitButton.disabled = true;
  const feedback = document.querySelector("#withdraw-feedback");
  feedback.textContent = "";
  const payload = {
    amountUsdt: document.querySelector("#withdraw-amount").value,
    destination: document.querySelector("#withdraw-destination").value,
  };
  try {
    const result = await apiRequest("/api/withdrawals", {
      ...payload,
      requestId: walletRequestId("withdrawal", payload),
    });
    walletRequestIds.delete("withdrawal");
    updateAccount(result.account);
    feedback.textContent = "Заявка создана. Монеты зарезервированы до ручной отправки администратором.";
    document.querySelector("#withdraw-form").reset();
    await loadWallet();
  } catch (error) {
    feedback.textContent = error.message;
    if (error.status && error.status < 500) walletRequestIds.delete("withdrawal");
    if (!error.status || error.status >= 500) void loadWallet();
  } finally {
    withdrawalSubmitting = false;
    submitButton.disabled = !walletActionsEnabled;
  }
});

document.querySelector("#wallet-refresh").addEventListener("click", loadWallet);
setInterval(() => {
  if (account && location.hash.startsWith("#/wallet")) void loadWallet();
}, 15_000);
document.querySelector("#copy-deposit-address").addEventListener("click", async () => {
  const address = document.querySelector("#deposit-address").textContent;
  try {
    await navigator.clipboard.writeText(address);
    document.querySelector("#deposit-feedback").textContent = "Адрес скопирован.";
  } catch (error) {
    document.querySelector("#deposit-feedback").textContent = `Не удалось скопировать адрес: ${error.message}`;
  }
});

function resetOutcomeState() {
  const board = document.querySelector("#game-board");
  clearPlinkoBucketHighlight();
  const staleClasses = [
    "bucket-hit", "reel-win", "reel-stop", "limbo-win", "limbo-loss",
    "card-win", "card-loss", "mine-safe", "mine-hit", "mine-shown",
    "win", "loss", "push", "result-win", "result-loss", "flight-cashed",
    "flight-crashed", "plane-crashed", "explosion-burst", "pockets-glow",
    "tower-safe", "tower-trap", "drawn", "match",
    "wheel-result-low", "wheel-result-mid", "wheel-result-high",
  ];
  board.querySelectorAll("*").forEach((element) => element.classList.remove(...staleClasses));
  const coin = board.querySelector("#coin-spinner");
  if (coin) {
    coin.classList.remove("show-tails", "show-heads", "coin-flipping");
    coin.style.transition = "none";
    coin.style.transform = "rotateY(0deg)";
    void coin.offsetWidth;
    coin.style.removeProperty("transition");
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
}

playButton.addEventListener("click", async () => {
  if (!account) {
    openAuth("register");
    showMessage("Войди, чтобы использовать игровой баланс.", "message-warning");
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
    if (activeCrashRound?.status === "active") await cashOutCrashRound();
    else await startCrashRound();
    return;
  }
  if (game === "blackjack") {
    if (activeBlackjackRound?.status === "active") await submitBlackjackAction("hit");
    else await startBlackjackRound();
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
    showMessage(`Для Кено выбери ровно ${selectedOption.pickCount} чисел.`, "message-warning");
    return;
  }
  playButton.disabled = true;
  playButton.innerHTML = 'Раунд идёт <span class="button-loader"></span>';
  if (activeGame === "keno") setKenoBusy(true);
  const requestId = playRequestId(game, wager, selectedOption);
  try {
    resetOutcomeState();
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
    updateAccount(response.account);
    await animateOutcome(game, response.outcome, controller.signal);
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
        playButton.innerHTML = `${games[activeGame].action} <span>↗</span>`;
      }
    }
  }
});

document.querySelectorAll("[data-bet]").forEach((button) => {
  button.addEventListener("click", () => {
    document.querySelector("#bet").value = button.dataset.bet;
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
    document.querySelector("#bet").value = button.dataset.betBoundary === "min" ? MIN_WAGER : maximum;
    document.querySelectorAll("[data-bet]").forEach((preset) => preset.classList.remove("selected"));
  });
});

document.querySelectorAll("[data-filter]").forEach((button) => {
  button.addEventListener("click", () => {
    const filter = button.dataset.filter;
    document.querySelectorAll("[data-filter]").forEach((item) => {
      const selected = item === button;
      item.classList.toggle("active", selected);
      item.setAttribute("aria-pressed", String(selected));
    });
    document.querySelectorAll(".catalog-card[data-category]").forEach((card) => {
      card.classList.toggle("hidden", filter !== "all" && card.dataset.category !== filter);
    });
  });
});

function closeMobileNav() {
  sidebar.classList.remove("sidebar-open");
  mobileScrim.classList.add("hidden");
  document.querySelector("#nav-toggle").setAttribute("aria-expanded", "false");
}

document.querySelector("#nav-toggle").addEventListener("click", () => {
  const open = sidebar.classList.toggle("sidebar-open");
  mobileScrim.classList.toggle("hidden", !open);
  document.querySelector("#nav-toggle").setAttribute("aria-expanded", String(open));
});
mobileScrim.addEventListener("click", closeMobileNav);
document.querySelectorAll(".side-nav a, .game-nav-link").forEach((link) => {
  link.addEventListener("click", closeMobileNav);
});

if (!location.hash) location.hash = "#/lobby";
routeFromHash();
refreshAccount();
