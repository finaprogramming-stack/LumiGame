async function adminRequest(url, options = {}) {
  let response;
  try {
    response = await fetch(url, {
      ...options,
      headers: { "Content-Type": "application/json", ...(options.headers || {}) },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: options.signal || AbortSignal.timeout(15_000),
    });
  } catch (error) {
    if (error?.name === "AbortError") throw error;
    if (error?.name === "TimeoutError") {
      throw new Error("Сервер не ответил за 15 секунд. Обнови состояние операции перед повтором.");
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

const loginSection = document.querySelector("#admin-login");
const dashboard = document.querySelector("#admin-dashboard");
const loginError = document.querySelector("#admin-error");
const dashboardError = document.querySelector("#dashboard-error");
const logoutButton = document.querySelector("#admin-logout");
const accountsContainer = document.querySelector("#admin-accounts");
const withdrawalsContainer = document.querySelector("#admin-withdrawals");
const withdrawalHistoryContainer = document.querySelector("#admin-withdrawal-history");
const depositsContainer = document.querySelector("#admin-deposits");
const searchInput = document.querySelector("#account-search");
let latestOverview = null;
let refreshPending = false;

/* Банк выигрышей за 24 часа: только админские эндпоинты /api/admin/bank/*. */
const bankPanel = document.querySelector("#panel-bank");
const bankSummaryContainer = document.querySelector("#bank-summary");
const bankGamesContainer = document.querySelector("#bank-games");
const bankLimitsContainer = document.querySelector("#bank-limits");
const bankTransactionsContainer = document.querySelector("#bank-transactions");
const bankModeSelect = document.querySelector("#bank-mode");
const bankHistoryGameSelect = document.querySelector("#bank-history-game");
const bankSettingsStatus = document.querySelector("#bank-settings-status");
const bankGeneratedAt = document.querySelector("#bank-generated-at");
let latestBankGames = null;
let bankRequestPending = false;

/* Банк пополнений и выплат казино (24 часа): только /api/admin/bank/*. */
const dealerPanel = document.querySelector("#panel-dealer");
const dealerSummaryContainer = document.querySelector("#dealer-summary");
const dealerGamesContainer = document.querySelector("#dealer-games");
const dealerTransactionsContainer = document.querySelector("#dealer-transactions");
const dealerPayoutLogsContainer = document.querySelector("#dealer-payout-logs");
const dealerModeSelect = document.querySelector("#dealer-mode");
const dealerFilterGameSelect = document.querySelector("#dealer-filter-game");
const dealerFilterTypeSelect = document.querySelector("#dealer-filter-type");
const dealerAdjustGameSelect = document.querySelector("#dealer-adjust-game");
const dealerSettingsStatus = document.querySelector("#dealer-settings-status");
const dealerAdjustStatus = document.querySelector("#dealer-adjust-status");
const dealerGeneratedAt = document.querySelector("#dealer-generated-at");
let latestDealerGames = null;
let dealerRequestPending = false;

/* Склонение и формат сумм: «1 монета», «2 монеты», «500 монет». */
function coinWord(value) {
  const number = Math.abs(Number(value) || 0);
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
  const formatted = number.toLocaleString("ru-RU", Number.isInteger(number) ? {} : { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${formatted} ${coinWord(number)}`;
}

function showDashboard(visible) {
  loginSection.classList.toggle("hidden", visible);
  dashboard.classList.toggle("hidden", !visible);
  logoutButton.classList.toggle("hidden", !visible);
}

function addEmpty(container, message) {
  const empty = document.createElement("div");
  empty.className = "admin-empty";
  empty.textContent = message;
  container.append(empty);
}

function addActionButton(container, label, action, primary = false) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = `button ${primary ? "button-primary" : "button-quiet"}`;
  button.textContent = label;
  button.addEventListener("click", action);
  container.append(button);
  return button;
}

function makeRequestId() {
  /* crypto.randomUUID доступен только в защищённом контексте:
     по http в локальной сети админка падала бы так же, как игровые ставки. */
  const bytes = new Uint8Array(16);
  const webCrypto = window.crypto || window.msCrypto;
  if (webCrypto && typeof webCrypto.getRandomValues === "function") {
    webCrypto.getRandomValues(bytes);
  } else {
    for (let index = 0; index < bytes.length; index += 1) bytes[index] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function renderAccounts(accounts) {
  const query = searchInput.value.trim().toLocaleLowerCase("ru-RU");
  const filtered = accounts.filter((account) => [
    account.fullName,
    account.nickname,
    account.phone,
  ].some((value) => String(value || "").toLocaleLowerCase("ru-RU").includes(query)));

  accountsContainer.replaceChildren();
  document.querySelector("#account-count").textContent = `${filtered.length} из ${accounts.length}`;
  if (!filtered.length) {
    addEmpty(accountsContainer, query ? "По запросу ничего не найдено." : "Аккаунтов пока нет.");
    return;
  }

  for (const account of filtered) {
    const card = document.createElement("article");
    card.className = "admin-account";
    const identity = document.createElement("div");
    identity.className = "admin-account-identity";
    const title = document.createElement("b");
    title.textContent = account.fullName || "Имя не указано";
    const detail = document.createElement("small");
    detail.textContent = `@${account.nickname} · ${account.phone}`;
    identity.append(title, detail);

    const balances = document.createElement("div");
    balances.className = "admin-account-balances";
    const available = document.createElement("span");
    const availableAmount = document.createElement("b");
    available.append("Доступно ", availableAmount);
    availableAmount.textContent = Number(account.coins).toLocaleString("ru-RU");
    const frozen = document.createElement("span");
    const frozenAmount = document.createElement("b");
    frozen.append("Заморожено ", frozenAmount);
    frozenAmount.textContent = Number(account.frozenCoins || 0).toLocaleString("ru-RU");
    balances.append(available, frozen);

    const creditForm = document.createElement("form");
    creditForm.className = "admin-credit-form";
    const amount = document.createElement("input");
    amount.type = "number";
    amount.min = "0.01";
    amount.step = "0.01";
    amount.placeholder = "+ монет";
    amount.setAttribute("aria-label", `Сумма пополнения для ${account.fullName || account.nickname}`);
    amount.required = true;
    const creditButton = document.createElement("button");
    creditButton.className = "button button-primary";
    creditButton.type = "submit";
    creditButton.textContent = "Начислить";
    creditForm.append(amount, creditButton);
    creditForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      creditButton.disabled = true;
      dashboardError.textContent = "";
      try {
        await adminRequest(`/api/admin/accounts/${encodeURIComponent(account.phone)}/credits`, {
          method: "POST",
          body: { coins: amount.value, requestId: makeRequestId() },
        });
        amount.value = "";
        await loadOverview();
      } catch (error) {
        dashboardError.textContent = `Не удалось начислить монеты: ${error.message}`;
      } finally {
        creditButton.disabled = false;
      }
    });

    card.append(identity, balances, creditForm);
    if (!account.passwordConfigured) {
      const passwordForm = document.createElement("form");
      passwordForm.className = "admin-password-form";
      const password = document.createElement("input");
      password.type = "password";
      password.minLength = 12;
      password.maxLength = 200;
      password.autocomplete = "new-password";
      password.placeholder = "Задать пароль старому аккаунту";
      password.required = true;
      const savePassword = document.createElement("button");
      savePassword.className = "button button-quiet";
      savePassword.type = "submit";
      savePassword.textContent = "Задать пароль";
      passwordForm.append(password, savePassword);
      passwordForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        savePassword.disabled = true;
        dashboardError.textContent = "";
        try {
          await adminRequest(`/api/admin/accounts/${encodeURIComponent(account.phone)}/password`, {
            method: "POST",
            body: { password: password.value },
          });
          await loadOverview();
        } catch (error) {
          dashboardError.textContent = `Не удалось задать пароль: ${error.message}`;
        } finally {
          savePassword.disabled = false;
        }
      });
      card.append(passwordForm);
    }
    accountsContainer.append(card);
  }
}

function renderWithdrawals(withdrawals) {
  const pending = withdrawals.filter((entry) => entry.status === "pending");
  const resolved = withdrawals.filter((entry) => entry.status !== "pending");
  withdrawalsContainer.replaceChildren();
  withdrawalHistoryContainer.replaceChildren();
  document.querySelector("#pending-count").textContent = String(pending.length);
  if (!pending.length) {
    addEmpty(withdrawalsContainer, "Активных заявок на вывод нет.");
  }
  for (const withdrawal of pending) {
    const card = document.createElement("article");
    card.className = "admin-request";
    const information = document.createElement("div");
    information.className = "admin-request-info";
    const name = document.createElement("b");
    name.textContent = withdrawal.fullName || "Имя не указано";
    const detail = document.createElement("small");
    detail.textContent = `@${withdrawal.nickname} · ${withdrawal.phone} · ${new Date(withdrawal.createdAt).toLocaleString("ru-RU")}`;
    const amount = document.createElement("strong");
    amount.textContent = coinsText(withdrawal.coins);
    information.append(name, detail, amount);

    const actions = document.createElement("div");
    actions.className = "admin-request-actions";
    const approve = addActionButton(actions, "Одобрить", () => resolveWithdrawal(withdrawal.id, "approve"), true);
    const reject = addActionButton(actions, "Отклонить", () => resolveWithdrawal(withdrawal.id, "reject"));
    card.append(information, actions);
    withdrawalsContainer.append(card);
    approve.dataset.action = "approve";
    reject.dataset.action = "reject";
  }
  if (!resolved.length) addEmpty(withdrawalHistoryContainer, "Обработанных заявок пока нет.");
  for (const withdrawal of resolved.slice(0, 30)) {
    const row = document.createElement("article");
    row.className = "admin-deposit";
    const identity = document.createElement("div");
    const name = document.createElement("b");
    name.textContent = withdrawal.fullName || "Имя не указано";
    const detail = document.createElement("small");
    const status = withdrawal.status === "approved" ? "Одобрено · списано" : "Отклонено · возвращено";
    detail.textContent = `@${withdrawal.nickname} · ${new Date(withdrawal.createdAt).toLocaleString("ru-RU")} · ${status}`;
    identity.append(name, detail);
    const amount = document.createElement("strong");
    amount.textContent = withdrawal.status === "rejected"
      ? `+${coinsText(withdrawal.coins)} возвращено`
      : `−${coinsText(withdrawal.coins)} списано`;
    row.append(identity, amount);
    withdrawalHistoryContainer.append(row);
  }
}

function renderDeposits(deposits) {
  depositsContainer.replaceChildren();
  if (!deposits.length) {
    addEmpty(depositsContainer, "Начислений пока нет.");
    return;
  }
  for (const deposit of deposits.slice(0, 30)) {
    const row = document.createElement("article");
    row.className = "admin-deposit";
    const identity = document.createElement("div");
    const name = document.createElement("b");
    name.textContent = deposit.fullName || "Имя не указано";
    const detail = document.createElement("small");
    detail.textContent = `@${deposit.nickname} · ${new Date(deposit.createdAt).toLocaleString("ru-RU")}`;
    identity.append(name, detail);
    const amount = document.createElement("strong");
    amount.textContent = `+${coinsText(deposit.coins)}`;
    row.append(identity, amount);
    depositsContainer.append(row);
  }
}

async function resolveWithdrawal(id, action) {
  dashboardError.textContent = "";
  const buttons = [...withdrawalsContainer.querySelectorAll("button")];
  buttons.forEach((button) => { button.disabled = true; });
  try {
    await adminRequest(`/api/admin/withdrawals/${encodeURIComponent(id)}/${action}`, {
      method: "POST",
      body: {},
    });
    await loadOverview();
  } catch (error) {
    dashboardError.textContent = `Не удалось обработать заявку: ${error.message}`;
  } finally {
    buttons.forEach((button) => { button.disabled = false; });
  }
}

function renderOverview(data) {
  latestOverview = data;
  const sbpStatus = document.querySelector("#sbp-config-status");
  sbpStatus.textContent = data.payments.sbpQrConfigured
    ? "QR СБП настроен. Перед использованием проверь реквизиты и получателя в банковском приложении."
    : "QR СБП не настроен: добавь официальный SBP_QR_PAYLOAD в локальный .env.";
  sbpStatus.classList.toggle("is-warning", !data.payments.sbpQrConfigured);
  renderAccounts(data.accounts);
  renderWithdrawals(data.withdrawals);
  renderDeposits(data.deposits);
}

async function loadOverview() {
  if (refreshPending) return;
  refreshPending = true;
  try {
    const data = await adminRequest("/api/admin/overview");
    renderOverview(data);
    dashboardError.textContent = "";
  } catch (error) {
    dashboardError.textContent = `Не удалось загрузить данные: ${error.message}`;
    if (error.status === 401) showDashboard(false);
  } finally {
    refreshPending = false;
  }
}

/* =========================================================
   Банк 24 часа: сводка, банк по играм, журнал лимитов.
   ========================================================= */

function bankTabActive() {
  return Boolean(bankPanel && !bankPanel.classList.contains("hidden"));
}

function bankModeLabel(mode) {
  if (mode === "trim") return "trim · урезать";
  if (mode === "reject") return "reject · отклонить";
  if (mode === "pause") return "pause · пауза";
  return String(mode || "—");
}

function bankGameName(gameId) {
  const game = latestBankGames?.games?.find((item) => item.id === gameId);
  return game ? game.name : String(gameId || "—");
}

function bankTimeText(value) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleString("ru-RU");
}

function bankClockText(value) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
}

function bankSummaryCard(label, value, hint, tone = "") {
  const card = document.createElement("div");
  card.className = `bank-card${tone ? ` is-${tone}` : ""}`;
  const caption = document.createElement("small");
  caption.textContent = label;
  const amount = document.createElement("b");
  amount.textContent = value;
  card.append(caption, amount);
  if (hint) {
    const note = document.createElement("span");
    note.textContent = hint;
    card.append(note);
  }
  return card;
}

function bankRow({ title, detail, amount = null, tone = "", action = null }) {
  const row = document.createElement("article");
  row.className = `admin-deposit bank-row${tone ? ` is-${tone}` : ""}`;
  const identity = document.createElement("div");
  const name = document.createElement("b");
  name.textContent = title;
  const small = document.createElement("small");
  small.textContent = detail;
  identity.append(name, small);
  row.append(identity);
  if (amount !== null) {
    const value = document.createElement("strong");
    value.textContent = amount;
    row.append(value);
  }
  if (action) {
    const actions = document.createElement("div");
    actions.className = "bank-row-actions";
    addActionButton(actions, action.label, action.onClick);
    row.append(actions);
  }
  return row;
}

function renderBankGameOptions(games) {
  const previous = bankHistoryGameSelect.value;
  const wanted = [""].concat(games.map((game) => game.id));
  const existing = [...bankHistoryGameSelect.options].map((option) => option.value);
  if (existing.length === wanted.length && existing.every((value, index) => value === wanted[index])) {
    bankHistoryGameSelect.value = previous;
    return;
  }
  bankHistoryGameSelect.replaceChildren();
  const all = document.createElement("option");
  all.value = "";
  all.textContent = "Все игры";
  bankHistoryGameSelect.append(all);
  for (const game of games) {
    const option = document.createElement("option");
    option.value = game.id;
    option.textContent = game.name;
    bankHistoryGameSelect.append(option);
  }
  bankHistoryGameSelect.value = wanted.includes(previous) ? previous : "";
}

function renderBankSummary(summary, gamesData) {
  bankSummaryContainer.replaceChildren();
  bankGeneratedAt.textContent = bankTimeText(summary.generatedAt);
  const total = summary.total || {};
  const bank = Number(total.bank) || 0;
  bankSummaryContainer.append(
    bankSummaryCard("Поступления за 24 ч", coinsText(total.funds ?? 0), "ставки минус возвраты"),
    bankSummaryCard("Выплаты за 24 ч", coinsText(total.payouts ?? 0), "начислено игрокам"),
    bankSummaryCard("Банк 24 ч", coinsText(bank), bank < 0 ? "банк в минусе" : "поступления минус выплаты", bank < 0 ? "negative" : ""),
    bankSummaryCard("Доступно к выплате", coinsText(total.available ?? 0), "не меньше нуля"),
    bankSummaryCard("Режим ограничения", bankModeLabel(summary.mode), "действует при превышении банка"),
  );
  const paused = summary.settings?.pausedGames || [];
  const pausedText = paused.length
    ? paused.map((item) => `${bankGameName(item.game)} до ${bankClockText(item.pausedUntil)}`).join(" · ")
    : "нет";
  bankSummaryContainer.append(bankSummaryCard(
    "Игры на паузе",
    pausedText,
    paused.length ? "новые ставки не принимаются до следующего часа UTC" : "все игры принимают ставки",
    paused.length ? "warning" : "",
  ));
  document.querySelector("#bank-paused-count").textContent = paused.length ? String(paused.length) : "";
  if (summary.mode && bankModeSelect.value !== summary.mode) bankModeSelect.value = summary.mode;
}

function renderBankGames(data) {
  bankGamesContainer.replaceChildren();
  const games = data.games || [];
  if (!games.length) {
    addEmpty(bankGamesContainer, "Данных по играм пока нет.");
    return;
  }
  for (const game of games) {
    const bank = Number(game.bank) || 0;
    const pausedNote = game.paused ? ` · пауза до ${bankClockText(game.pausedUntil)} (до начала следующего часа UTC)` : "";
    bankGamesContainer.append(bankRow({
      title: game.name,
      detail: `поступления ${coinsText(game.funds)} · выплаты ${coinsText(game.payouts)}${pausedNote}`,
      amount: coinsText(bank),
      tone: game.paused ? "warning" : bank < 0 ? "negative" : "",
      action: game.paused ? { label: "Снять паузу", onClick: () => void resumeBankGame(game.id) } : null,
    }));
  }
}

function renderBankHistory(history) {
  const limits = history.limits || [];
  const transactions = history.transactions || [];
  bankLimitsContainer.replaceChildren();
  bankTransactionsContainer.replaceChildren();
  if (!limits.length) addEmpty(bankLimitsContainer, "Ограничений выплат за окно не было.");
  for (const entry of limits) {
    const requested = Number(entry.requestedAmount) || 0;
    const paid = Number(entry.paidAmount) || 0;
    const reason = entry.reason === "exceeds_total_bank" ? "общий банк казино" : "банк игры";
    const outcome = entry.mode === "trim"
      ? (paid > 0 ? "выплата урезана" : "выплата не начислена")
      : entry.mode === "pause" ? "выплата отклонена, игра на паузе" : "выплата отклонена";
    bankLimitsContainer.append(bankRow({
      title: `${bankGameName(entry.game)} · ${bankTimeText(entry.createdAt)}`,
      detail: `запрошено ${coinsText(requested)} → выплачено ${coinsText(paid)} · банк игры ${coinsText(entry.availableBank)} · общий банк ${coinsText(entry.availableTotalBank)} · режим ${bankModeLabel(entry.mode)} · превышен ${reason} · ${outcome}`,
      amount: `−${coinsText(Math.max(0, requested - paid))}`,
      tone: paid > 0 ? "warning" : "negative",
    }));
  }
  if (!transactions.length) addEmpty(bankTransactionsContainer, "Транзакций за окно нет.");
  for (const entry of transactions.slice(0, 60)) {
    const typeLabel = entry.type === "wager" ? "ставка" : entry.type === "refund" ? "возврат ставки" : "выплата";
    const sign = entry.type === "wager" ? "+" : "−";
    const verb = entry.type === "wager" ? "поставлено" : entry.type === "refund" ? "возвращено" : "выплачено";
    const statusLabel = entry.status === "trimmed"
      ? ` · урезано с ${coinsText(entry.requestedAmount ?? entry.amount)}`
      : entry.status === "rejected" ? " · отклонено" : "";
    const user = entry.userId ? ` · ${entry.userId}` : "";
    bankTransactionsContainer.append(bankRow({
      title: `${bankGameName(entry.game)} · ${typeLabel} · ${bankTimeText(entry.createdAt)}`,
      detail: `${verb} ${coinsText(entry.amount)}${statusLabel}${user}`,
      amount: `${sign}${coinsText(entry.amount)}`,
    }));
  }
}

async function resumeBankGame(gameId) {
  dashboardError.textContent = "";
  try {
    await adminRequest("/api/admin/bank/settings", {
      method: "POST",
      body: { resumeGame: gameId },
    });
    bankSettingsStatus.textContent = `Пауза для игры «${bankGameName(gameId)}» снята.`;
    await loadBank();
  } catch (error) {
    dashboardError.textContent = `Не удалось снять паузу: ${error.message}`;
  }
}

async function loadBank() {
  if (bankRequestPending) return;
  bankRequestPending = true;
  const game = bankHistoryGameSelect.value;
  const query = game ? `?game=${encodeURIComponent(game)}&limit=100` : "?limit=100";
  try {
    const [summary, games, history] = await Promise.all([
      adminRequest("/api/admin/bank/summary"),
      adminRequest("/api/admin/bank/games"),
      adminRequest(`/api/admin/bank/history${query}`),
    ]);
    latestBankGames = games;
    renderBankGameOptions(games.games || []);
    renderBankSummary(summary, games);
    renderBankGames(games);
    renderBankHistory(history);
  } catch (error) {
    if (error.status === 401) {
      showDashboard(false);
      return;
    }
    dashboardError.textContent = `Не удалось загрузить банк 24 часа: ${error.message}`;
  } finally {
    bankRequestPending = false;
  }
}

document.querySelector("#bank-settings-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const submit = event.currentTarget.querySelector("button[type=submit]");
  submit.disabled = true;
  bankSettingsStatus.textContent = "";
  dashboardError.textContent = "";
  try {
    await adminRequest("/api/admin/bank/settings", {
      method: "POST",
      body: { mode: bankModeSelect.value },
    });
    bankSettingsStatus.textContent = "Режим ограничения выплат сохранён.";
    await loadBank();
  } catch (error) {
    bankSettingsStatus.textContent = `Не удалось сохранить режим: ${error.message}`;
  } finally {
    submit.disabled = false;
  }
});

document.querySelector("#bank-resume-all").addEventListener("click", async () => {
  dashboardError.textContent = "";
  try {
    await adminRequest("/api/admin/bank/settings", {
      method: "POST",
      body: { resumeAll: true },
    });
    bankSettingsStatus.textContent = "Все паузы сняты.";
    await loadBank();
  } catch (error) {
    dashboardError.textContent = `Не удалось снять паузы: ${error.message}`;
  }
});

bankHistoryGameSelect.addEventListener("change", () => void loadBank());
document.querySelector("#bank-history-refresh").addEventListener("click", () => void loadBank());

/* =========================================================
   Банк казино (24 часа): ликвидность, банки игр, корректировки.
   ========================================================= */

function dealerTabActive() {
  return Boolean(dealerPanel && !dealerPanel.classList.contains("hidden"));
}

function dealerGameName(gameId) {
  if (!gameId) return "Весь банк казино";
  const game = latestDealerGames?.games?.find((item) => item.id === gameId);
  return game ? game.name : String(gameId);
}

function renderDealerGameOptions(select, games, allLabel) {
  const previous = select.value;
  const wanted = [""].concat(games.map((game) => game.id));
  const existing = [...select.options].map((option) => option.value);
  if (existing.length === wanted.length && existing.every((value, index) => value === wanted[index])) {
    select.value = wanted.includes(previous) ? previous : "";
    return;
  }
  select.replaceChildren();
  const all = document.createElement("option");
  all.value = "";
  all.textContent = allLabel;
  select.append(all);
  for (const game of games) {
    const option = document.createElement("option");
    option.value = game.id;
    option.textContent = game.name;
    select.append(option);
  }
  select.value = wanted.includes(previous) ? previous : "";
}

function renderDealerSummary(overview) {
  dealerSummaryContainer.replaceChildren();
  dealerGeneratedAt.textContent = bankTimeText(overview.generatedAt);
  const bank = Number(overview.dealerBank) || 0;
  const blocked = Boolean(overview.payoutsBlocked);
  const cards = [
    bankSummaryCard("Пополнения (ставки)", coinsText(overview.totalDeposits ?? 0), "за 24 часа"),
    bankSummaryCard("Выплаты (выигрыши)", coinsText(overview.totalPayouts ?? 0), "за 24 часа"),
    bankSummaryCard(
      "Банк дилера",
      coinsText(bank),
      blocked ? "банк меньше или равен нулю — выплаты заблокированы" : "пополнения минус выплаты за 24 часа",
      bank < 0 ? "negative" : blocked ? "warning" : "",
    ),
    bankSummaryCard("Доступно к выплате", coinsText(overview.available ?? 0), "не меньше нуля"),
    bankSummaryCard("Режим ограничения", bankModeLabel(overview.mode), "действует при превышении банка"),
    bankSummaryCard(
      "Резервы раундов",
      coinsText(overview.reserved?.amount ?? 0),
      overview.reserved?.count ? `${overview.reserved.count} активных` : "нет активных резервов",
    ),
  ];
  const allTime = overview.allTime;
  if (allTime && typeof allTime === "object") {
    cards.push(bankSummaryCard(
      "За всё время",
      coinsText(allTime.dealerBank ?? 0),
      `пополнения ${coinsText(allTime.totalDeposits ?? 0)} · выплаты ${coinsText(allTime.totalPayouts ?? 0)}`,
    ));
  }
  dealerSummaryContainer.append(...cards);
  if (overview.mode && dealerModeSelect.value !== overview.mode) dealerModeSelect.value = overview.mode;
}

function renderDealerGames(data) {
  dealerGamesContainer.replaceChildren();
  const games = data.games || [];
  if (!games.length) {
    addEmpty(dealerGamesContainer, "Данных по играм пока нет.");
    return;
  }
  for (const game of games) {
    const bank = Number(game.gameBank) || 0;
    dealerGamesContainer.append(bankRow({
      title: game.name,
      detail: `за 24 часа · пополнения ${coinsText(game.gameDeposits)} · выплаты ${coinsText(game.gamePayouts)}`,
      amount: coinsText(bank),
      tone: bank < 0 ? "negative" : bank === 0 ? "warning" : "",
    }));
  }
}

function renderDealerTransactions(report) {
  dealerTransactionsContainer.replaceChildren();
  const transactions = report.transactions || [];
  if (!transactions.length) {
    addEmpty(dealerTransactionsContainer, "Транзакций пока нет.");
    return;
  }
  for (const entry of transactions.slice(0, 80)) {
    const typeLabel = entry.type === "deposit" ? "пополнение (ставка)"
      : entry.type === "payout" ? "выплата"
        : entry.type === "refund" ? "возврат ставки" : "корректировка";
    const credit = entry.type === "deposit" || entry.type === "refund"
      || (entry.type === "adjust" && entry.direction === "credit");
    const sign = credit ? "+" : "−";
    const parts = [];
    if (entry.type === "payout") {
      const requested = Number(entry.requestedAmount ?? entry.amount) || 0;
      if (entry.status === "rejected") parts.push(`запрошено ${coinsText(requested)} · отклонено`);
      else if (entry.status === "trimmed") parts.push(`запрошено ${coinsText(requested)} · ограничено банком`);
      else parts.push(`выплачено ${coinsText(entry.amount)}`);
    } else if (entry.type === "adjust") {
      parts.push(`${entry.direction === "credit" ? "пополнение" : "изъятие"} ${coinsText(entry.amount)}`);
    } else if (entry.type === "deposit") {
      parts.push(`поставлено ${coinsText(entry.amount)}`);
    } else {
      parts.push(`возвращено ${coinsText(entry.amount)}`);
    }
    parts.push(`банк: ${coinsText(entry.balanceBefore)} → ${coinsText(entry.balanceAfter)}`);
    if (entry.gameBalanceBefore !== undefined) {
      parts.push(`игра: ${coinsText(entry.gameBalanceBefore)} → ${coinsText(entry.gameBalanceAfter)}`);
    }
    if (entry.note) parts.push(`причина: ${entry.note}`);
    if (entry.userId) parts.push(entry.userId);
    dealerTransactionsContainer.append(bankRow({
      title: `${dealerGameName(entry.game)} · ${typeLabel} · ${bankTimeText(entry.createdAt)}`,
      detail: parts.join(" · "),
      amount: `${sign}${coinsText(entry.amount)}`,
      tone: entry.status === "rejected" ? "negative"
        : entry.status === "trimmed" || entry.type === "adjust" ? "warning" : "",
    }));
  }
}

function renderDealerPayoutLogs(report) {
  dealerPayoutLogsContainer.replaceChildren();
  const logs = report.logs || [];
  if (!logs.length) {
    addEmpty(dealerPayoutLogsContainer, "Ограничений выплат не было.");
    return;
  }
  for (const entry of logs.slice(0, 80)) {
    const requested = Number(entry.requestedAmount) || 0;
    const paid = Number(entry.paidAmount) || 0;
    const reason = entry.reason === "exceeds_total_bank" ? "банк казино"
      : entry.reason === "combined_bank_limit" ? "суммарный лимит банков"
        : "банк игры";
    const outcome = paid > 0 ? "выплата ограничена" : "выплата отклонена";
    dealerPayoutLogsContainer.append(bankRow({
      title: `${dealerGameName(entry.game)} · ${bankTimeText(entry.createdAt)}`,
      detail: `запрошено ${coinsText(requested)} → выплачено ${coinsText(paid)} · банк игры ${coinsText(entry.availableGameBank)} · банк казино ${coinsText(entry.availableDealerBank)} · режим ${bankModeLabel(entry.mode)} · превышен ${reason} · ${outcome}`,
      amount: `−${coinsText(Math.max(0, requested - paid))}`,
      tone: paid > 0 ? "warning" : "negative",
    }));
  }
}

async function loadDealerBank() {
  if (dealerRequestPending) return;
  dealerRequestPending = true;
  const game = dealerFilterGameSelect.value;
  const type = dealerFilterTypeSelect.value;
  const params = new URLSearchParams({ limit: "100" });
  if (game) params.set("game", game);
  if (type) params.set("type", type);
  const logsParams = new URLSearchParams({ limit: "100" });
  if (game) logsParams.set("game", game);
  try {
    const [overview, games, transactions, payoutLogs] = await Promise.all([
      adminRequest("/api/admin/bank/overview"),
      adminRequest("/api/admin/bank/games"),
      adminRequest(`/api/admin/bank/transactions?${params.toString()}`),
      adminRequest(`/api/admin/bank/payout-logs?${logsParams.toString()}`),
    ]);
    latestDealerGames = games;
    renderDealerGameOptions(dealerFilterGameSelect, games.games || [], "Все игры");
    renderDealerGameOptions(dealerAdjustGameSelect, games.games || [], "Весь банк казино");
    renderDealerSummary(overview);
    renderDealerGames(games);
    renderDealerTransactions(transactions);
    renderDealerPayoutLogs(payoutLogs);
  } catch (error) {
    if (error.status === 401) {
      showDashboard(false);
      return;
    }
    dashboardError.textContent = `Не удалось загрузить банк казино: ${error.message}`;
  } finally {
    dealerRequestPending = false;
  }
}

document.querySelector("#dealer-settings-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const submit = event.currentTarget.querySelector("button[type=submit]");
  submit.disabled = true;
  dealerSettingsStatus.textContent = "";
  dashboardError.textContent = "";
  try {
    await adminRequest("/api/admin/bank/settings", {
      method: "POST",
      body: { dealerMode: dealerModeSelect.value },
    });
    dealerSettingsStatus.textContent = "Режим банка казино сохранён.";
    await loadDealerBank();
  } catch (error) {
    dealerSettingsStatus.textContent = `Не удалось сохранить режим: ${error.message}`;
  } finally {
    submit.disabled = false;
  }
});

document.querySelector("#dealer-adjust-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const submit = event.currentTarget.querySelector("button[type=submit]");
  const amountInput = document.querySelector("#dealer-adjust-amount");
  const reasonInput = document.querySelector("#dealer-adjust-reason");
  submit.disabled = true;
  dealerAdjustStatus.textContent = "";
  dashboardError.textContent = "";
  try {
    const result = await adminRequest("/api/admin/bank/adjust", {
      method: "POST",
      body: {
        game: dealerAdjustGameSelect.value,
        amount: Number(amountInput.value),
        reason: reasonInput.value,
      },
    });
    const adjustment = result.adjustment || {};
    const verb = adjustment.direction === "debit" ? "изъято" : "пополнено";
    dealerAdjustStatus.textContent = `Корректировка проведена: ${verb} ${coinsText(adjustment.amount ?? 0)}.`;
    amountInput.value = "";
    reasonInput.value = "";
    await loadDealerBank();
  } catch (error) {
    dealerAdjustStatus.textContent = `Не удалось провести корректировку: ${error.message}`;
  } finally {
    submit.disabled = false;
  }
});

dealerFilterGameSelect.addEventListener("change", () => void loadDealerBank());
dealerFilterTypeSelect.addEventListener("change", () => void loadDealerBank());
document.querySelector("#dealer-filter-refresh").addEventListener("click", () => void loadDealerBank());

document.querySelector("#admin-login-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const submit = event.currentTarget.querySelector("button[type=submit]");
  submit.disabled = true;
  loginError.textContent = "";
  try {
    await adminRequest("/api/admin/login", {
      method: "POST",
      body: { password: document.querySelector("#admin-password").value },
    });
    showDashboard(true);
    await loadOverview();
  } catch (error) {
    loginError.textContent = error.message;
  } finally {
    submit.disabled = false;
  }
});

logoutButton.addEventListener("click", async () => {
  try {
    await adminRequest("/api/admin/logout", { method: "POST", body: {} });
    showDashboard(false);
  } catch (error) {
    dashboardError.textContent = `Не удалось завершить сессию: ${error.message}`;
  }
});

document.querySelector("#admin-refresh").addEventListener("click", () => {
  void loadOverview();
  if (bankTabActive()) void loadBank();
  if (dealerTabActive()) void loadDealerBank();
});
searchInput.addEventListener("input", () => {
  if (latestOverview) renderAccounts(latestOverview.accounts);
});

document.querySelectorAll(".admin-tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".admin-tab").forEach((item) => {
      const selected = item === tab;
      item.classList.toggle("active", selected);
      item.setAttribute("aria-selected", String(selected));
      document.querySelector(`#${item.dataset.panel}`).classList.toggle("hidden", !selected);
    });
    if (bankTabActive()) void loadBank();
    if (dealerTabActive()) void loadDealerBank();
  });
});

adminRequest("/api/admin/session")
  .then((result) => {
    showDashboard(Boolean(result.authenticated));
    if (result.authenticated) void loadOverview();
  })
  .catch((error) => {
    loginError.textContent = error.message;
    showDashboard(false);
  });

setInterval(() => {
  if (!dashboard.classList.contains("hidden")) {
    void loadOverview();
    if (bankTabActive()) void loadBank();
    if (dealerTabActive()) void loadDealerBank();
  }
}, 10_000);
