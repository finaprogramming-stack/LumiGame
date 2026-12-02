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

function addRow(container, title, detail, meta) {
  const row = document.createElement("article");
  row.className = "admin-row";
  const main = document.createElement("div");
  main.className = "admin-row-main";
  const heading = document.createElement("b");
  heading.textContent = title;
  const description = document.createElement("small");
  description.textContent = detail;
  main.append(heading, description);
  row.append(main);
  if (meta) {
    const metaNode = document.createElement("span");
    metaNode.className = "admin-row-meta";
    metaNode.textContent = meta;
    row.append(metaNode);
  }
  container.append(row);
  return row;
}

function addButton(container, label, action, primary = false) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = `button ${primary ? "button-primary" : "button-quiet"}`;
  button.textContent = label;
  button.addEventListener("click", action);
  container.append(button);
  return button;
}

function renderOverview(data) {
  const config = document.querySelector("#merchant-config");
  config.replaceChildren();
  const entries = [
    ["Платёжный режим", data.payments.mode],
    ["Публичный HTTPS callback", data.payments.callbackConfigured ? "Настроен" : "Не настроен"],
    ["Валюта зачисления", data.payments.outcomeCurrency.toUpperCase()],
    ["Валюта выплат", data.payments.payoutCurrency.toUpperCase()],
    ["NOWPayments payout-доступ", data.payments.payoutCredentialsConfigured ? "Настроен" : "Не настроен"],
    ["Курс", `1 USDT = ${Number(data.crypto.coinsPerUsdt).toLocaleString("ru-RU")} монет`],
    ["Резервный TRON-режим", data.crypto.mode],
  ];
  for (const [label, value] of entries) {
    const term = document.createElement("dt");
    term.textContent = label;
    const description = document.createElement("dd");
    description.textContent = value;
    config.append(term, description);
  }
  const chainStatus = document.querySelector("#chain-status");
  chainStatus.textContent = data.payments.enabled
    ? "NOWPayments включён. Зачисление выполняется только по подписанному IPN после статуса finished."
    : data.crypto.mode === "tron-mainnet"
      ? "NOWPayments отключён; работает резервный мониторинг USDT TRC-20."
      : "Платежи отключены. Заполни NOWPayments параметры и публичный HTTPS callback в .env.";
  document.querySelector("#admin-scan").classList.toggle("hidden", data.crypto.mode !== "tron-mainnet");

  const accounts = document.querySelector("#admin-accounts");
  accounts.replaceChildren();
  if (!data.accounts.length) addEmpty(accounts, "Аккаунтов пока нет.");
  for (const account of data.accounts) {
    const row = addRow(
      accounts,
      `${account.nickname} · ${Number(account.coins).toLocaleString("ru-RU")} монет`,
      `${account.phone} · пароль ${account.passwordConfigured ? "настроен" : "не задан"}`,
    );
    if (!account.passwordConfigured) {
      const form = document.createElement("form");
      form.className = "admin-password-form";
      const password = document.createElement("input");
      password.type = "password";
      password.minLength = 12;
      password.maxLength = 200;
      password.placeholder = "Новый пароль (12+ символов)";
      password.autocomplete = "new-password";
      password.required = true;
      const button = document.createElement("button");
      button.type = "submit";
      button.className = "button button-primary";
      button.textContent = "Задать";
      form.append(password, button);
      form.addEventListener("submit", async (event) => {
        event.preventDefault();
        try {
          await adminRequest(`/api/admin/accounts/${encodeURIComponent(account.phone)}/password`, {
            method: "POST",
            body: { password: password.value },
          });
          await refreshOverview();
        } catch (error) {
          dashboardError.textContent = error.message;
        }
      });
      row.append(form);
    }
  }

  const withdrawals = document.querySelector("#admin-withdrawals");
  withdrawals.replaceChildren();
  const activeWithdrawals = data.withdrawals.filter((entry) => [
    "pending", "awaiting_verification", "processing", "submission_unknown",
  ].includes(entry.status));
  if (!activeWithdrawals.length) addEmpty(withdrawals, "Активных заявок нет.");
  for (const entry of activeWithdrawals) {
    const row = addRow(
      withdrawals,
      `${entry.nickname} · ${entry.amountUsdt} USDT`,
      `${entry.destination} · ${entry.phone} · ${entry.status}${entry.providerStatus ? ` / ${entry.providerStatus}` : ""}`,
      `${Number(entry.coins).toLocaleString("ru-RU")} монет резервировано`,
    );
    if (entry.provider === "nowpayments") {
      if (entry.status === "pending") {
        if (data.payments.enabled) {
          addButton(row, "Передать в NOWPayments", async () => {
            try {
              await adminRequest(`/api/admin/nowpayments/withdrawals/${encodeURIComponent(entry.id)}/submit`, {
                method: "POST",
                body: {},
              });
              await refreshOverview();
            } catch (error) {
              dashboardError.textContent = error.message;
              await refreshOverview();
            }
          }, true);
        }
        addButton(row, "Отклонить и вернуть монеты", async () => {
          try {
            await adminRequest(`/api/admin/nowpayments/withdrawals/${encodeURIComponent(entry.id)}/reject`, {
              method: "POST",
              body: {},
            });
            await refreshOverview();
          } catch (error) {
            dashboardError.textContent = error.message;
          }
        });
      } else if (entry.status === "awaiting_verification") {
        const form = document.createElement("form");
        form.className = "admin-payout-form";
        const code = document.createElement("input");
        code.type = "text";
        code.inputMode = "numeric";
        code.pattern = "[0-9]{6,8}";
        code.placeholder = "Код 2FA NOWPayments";
        code.required = true;
        const verify = document.createElement("button");
        verify.type = "submit";
        verify.className = "button button-primary";
        verify.textContent = "Подтвердить";
        form.append(code, verify);
        form.addEventListener("submit", async (event) => {
          event.preventDefault();
          try {
            await adminRequest(`/api/admin/nowpayments/withdrawals/${encodeURIComponent(entry.id)}/verify`, {
              method: "POST",
              body: { verificationCode: code.value },
            });
            await refreshOverview();
          } catch (error) {
            dashboardError.textContent = error.message;
          }
        });
        row.append(form);
      }
      if (["awaiting_verification", "processing"].includes(entry.status)) {
        addButton(row, "Обновить статус", async () => {
          try {
            await adminRequest(`/api/admin/nowpayments/withdrawals/${encodeURIComponent(entry.id)}/refresh`, {
              method: "POST",
              body: {},
            });
            await refreshOverview();
          } catch (error) {
            dashboardError.textContent = error.message;
          }
        });
      }
      if (entry.status === "submission_unknown") {
        addRow(withdrawals, "Результат не определён", "Сверь заявку в кабинете NOWPayments. Не запускай её заново.", entry.providerError || "Ответ процессинга не получен.");
        const form = document.createElement("form");
        form.className = "admin-payout-form";
        const batchId = document.createElement("input");
        batchId.type = "text";
        batchId.maxLength = 128;
        batchId.placeholder = "ID batch из NOWPayments";
        batchId.required = true;
        const payoutId = document.createElement("input");
        payoutId.type = "text";
        payoutId.maxLength = 128;
        payoutId.placeholder = "ID выплаты из NOWPayments";
        payoutId.required = true;
        const attach = document.createElement("button");
        attach.type = "submit";
        attach.className = "button button-primary";
        attach.textContent = "Привязать";
        form.append(batchId, payoutId, attach);
        form.addEventListener("submit", async (event) => {
          event.preventDefault();
          try {
            await adminRequest(`/api/admin/nowpayments/withdrawals/${encodeURIComponent(entry.id)}/resolve`, {
              method: "POST",
              body: {
                resolution: "attach",
                providerBatchId: batchId.value,
                providerPayoutId: payoutId.value,
              },
            });
            await refreshOverview();
          } catch (error) {
            dashboardError.textContent = error.message;
          }
        });
        row.append(form);
        addButton(row, "Проверил: выплаты нет — вернуть монеты", async () => {
          if (!window.confirm("Подтверди в кабинете NOWPayments, что эта выплата не создана. Зарезервированные монеты будут возвращены.")) return;
          try {
            await adminRequest(`/api/admin/nowpayments/withdrawals/${encodeURIComponent(entry.id)}/resolve`, {
              method: "POST",
              body: { resolution: "refund", confirmNoPayout: true },
            });
            await refreshOverview();
          } catch (error) {
            dashboardError.textContent = error.message;
          }
        });
      }
      continue;
    }
    if (entry.status !== "pending") continue;
    const form = document.createElement("form");
    form.className = "admin-payout-form";
    const txHash = document.createElement("input");
    txHash.type = "text";
    txHash.maxLength = 64;
    txHash.pattern = "[a-fA-F0-9]{64}";
    txHash.placeholder = "Хэш отправленной TRON-транзакции";
    txHash.required = true;
    const sentButton = document.createElement("button");
    sentButton.type = "submit";
    sentButton.className = "button button-primary";
    sentButton.textContent = "Подтвердить отправку";
    form.append(txHash, sentButton);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      try {
        await adminRequest(`/api/admin/withdrawals/${encodeURIComponent(entry.id)}/sent`, {
          method: "POST",
          body: { transactionId: txHash.value },
        });
        await refreshOverview();
      } catch (error) {
        dashboardError.textContent = error.message;
      }
    });
    row.append(form);
    addButton(row, "Отклонить и вернуть монеты", async () => {
      try {
        await adminRequest(`/api/admin/withdrawals/${encodeURIComponent(entry.id)}/fail`, {
          method: "POST",
          body: {},
        });
        await refreshOverview();
      } catch (error) {
        dashboardError.textContent = error.message;
      }
    });
  }

  const deposits = document.querySelector("#admin-deposits");
  deposits.replaceChildren();
  if (!data.deposits.length) addEmpty(deposits, "Заявок на пополнение пока нет.");
  for (const entry of data.deposits) {
    const tx = entry.transactionId ? ` · TX ${entry.transactionId}` : "";
    const received = entry.receivedUsdt ? ` · получено ${entry.receivedUsdt} USDT` : "";
    const providerStatus = entry.providerStatus ? ` · провайдер: ${entry.providerStatus}` : "";
    addRow(
      deposits,
      `${entry.nickname} · ${entry.amountUsdt} ${entry.provider === "nowpayments" ? "USD" : "USDT"} · ${entry.status}`,
      `${entry.phone} · ${entry.provider === "nowpayments" ? "NOWPayments invoice" : `${entry.confirmations || 0}/${data.crypto.requiredConfirmations} подтверждений`}${providerStatus}${received}${tx}`,
      `${Number(entry.coins || 0).toLocaleString("ru-RU")} монет`,
    );
  }

  const reviews = document.querySelector("#admin-reviews");
  reviews.replaceChildren();
  const unresolvedReviews = data.chainReviews.filter((entry) => entry.status === "needs_review");
  if (!unresolvedReviews.length) addEmpty(reviews, "Неоднозначных переводов нет.");
  for (const review of unresolvedReviews) {
    const row = addRow(
      reviews,
      `${review.amountMicro} микротокенов USDT · ${review.transactionId}`,
      `Отправитель: ${review.from} · возможных заявок: ${review.candidateDepositIds.length}`,
    );
    for (const depositId of review.candidateDepositIds) {
      addButton(row, `Связать с заявкой ${depositId.slice(0, 8)}`, async () => {
        try {
          await adminRequest(`/api/admin/crypto/reviews/${encodeURIComponent(review.transactionId)}/assign/${encodeURIComponent(depositId)}`, {
            method: "POST",
            body: {},
          });
          await refreshOverview();
        } catch (error) {
          dashboardError.textContent = error.message;
        }
      });
    }
  }
}

async function refreshOverview() {
  dashboardError.textContent = "";
  try {
    renderOverview(await adminRequest("/api/admin/overview"));
  } catch (error) {
    dashboardError.textContent = error.message;
    if (error.message.includes("администратора")) showDashboard(false);
  }
}

document.querySelector("#admin-login-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  loginError.textContent = "";
  try {
    await adminRequest("/api/admin/login", {
      method: "POST",
      body: { password: document.querySelector("#admin-password").value },
    });
    document.querySelector("#admin-password").value = "";
    showDashboard(true);
    await refreshOverview();
  } catch (error) {
    loginError.textContent = error.message;
  }
});

logoutButton.addEventListener("click", async () => {
  try {
    await adminRequest("/api/admin/logout", { method: "POST", body: {} });
    showDashboard(false);
  } catch (error) {
    dashboardError.textContent = error.message;
  }
});

document.querySelector("#admin-refresh").addEventListener("click", refreshOverview);
document.querySelector("#admin-scan").addEventListener("click", async () => {
  dashboardError.textContent = "";
  try {
    await adminRequest("/api/admin/crypto/scan", { method: "POST", body: {} });
    await refreshOverview();
  } catch (error) {
    dashboardError.textContent = error.message;
  }
});

adminRequest("/api/admin/session")
  .then(({ authenticated }) => {
    showDashboard(authenticated);
    if (authenticated) return refreshOverview();
  })
  .catch((error) => {
    loginError.textContent = error.message;
  });
