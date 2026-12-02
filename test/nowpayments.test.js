const assert = require("node:assert/strict");
const { createHmac } = require("node:crypto");
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { createNowPaymentsClient, sortedJson, verifyIpnSignature } = require("../lib/nowpayments");

function jsonResponse(data, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => data };
}

test("NOWPayments creates a coin-selecting invoice with a validated checkout URL", async () => {
  let request;
  const client = createNowPaymentsClient({
    apiKey: "test-api-key",
    fetchImpl: async (url, options) => {
      request = { url: String(url), options };
      return jsonResponse({ id: "invoice-1", invoice_url: "https://nowpayments.io/payment/?iid=invoice-1" });
    },
  });

  const invoice = await client.createInvoice({
    amountUsd: 12.5,
    orderId: "order-1",
    description: "Test deposit",
    callbackUrl: "https://example.com/api/payments/nowpayments/ipn",
    successUrl: "https://example.com/#/wallet",
    cancelUrl: "https://example.com/#/wallet",
  });

  assert.equal(invoice.id, "invoice-1");
  assert.equal(invoice.url, "https://nowpayments.io/payment/?iid=invoice-1");
  assert.equal(request.url, "https://api.nowpayments.io/v1/invoice");
  assert.equal(request.options.headers["x-api-key"], "test-api-key");
  assert.deepEqual(JSON.parse(request.options.body), {
    price_amount: 12.5,
    price_currency: "usd",
    order_id: "order-1",
    order_description: "Test deposit",
    ipn_callback_url: "https://example.com/api/payments/nowpayments/ipn",
    success_url: "https://example.com/#/wallet",
    cancel_url: "https://example.com/#/wallet",
  });
});

test("NOWPayments payout requests use the account token, external ID, and configured currency", async () => {
  const requests = [];
  const responses = [
    { token: "short-lived-token" },
    { id: 21, withdrawals: [{ id: 73, status: "WAITING" }] },
    { status: "OK" },
    { id: 73, status: "FINISHED", hash: "tx-hash" },
  ];
  const client = createNowPaymentsClient({
    apiKey: "test-api-key",
    email: "merchant@example.test",
    password: "test-password",
    fetchImpl: async (url, options) => {
      requests.push({ url: String(url), options });
      return jsonResponse(responses.shift());
    },
  });

  const token = await client.authenticate();
  const payout = await client.createPayout({
    token,
    address: "TRecipientAddress",
    amount: "2.5",
    currency: "usdttrc20",
    callbackUrl: "https://example.com/api/payments/nowpayments/ipn",
    externalId: "withdrawal-1",
  });
  await client.verifyPayout({ token, batchId: payout.batchId, verificationCode: "123456" });
  const status = await client.getPayout({ token, payoutId: payout.id });

  assert.deepEqual(payout, { batchId: "21", id: "73", status: "waiting" });
  assert.deepEqual(status, { status: "finished", transactionHash: "tx-hash", error: "" });
  assert.equal(requests[0].url, "https://api.nowpayments.io/v1/auth");
  assert.equal(requests[1].options.headers.Authorization, "Bearer short-lived-token");
  assert.equal(JSON.parse(requests[1].options.body).withdrawals[0].currency, "usdttrc20");
  assert.equal(JSON.parse(requests[1].options.body).withdrawals[0].unique_external_id, "withdrawal-1");
  assert.match(requests[2].url, /\/v1\/payout\/21\/verify$/);
  assert.match(requests[3].url, /\/v1\/payout\/73$/);
});

test("IPN signatures are checked against canonical JSON and reject tampering", () => {
  const secret = "local-test-ipn-secret";
  const payload = { order_id: "abc", payment_status: "finished", nested: { z: 2, a: 1 } };
  const signature = createHmac("sha512", secret).update(sortedJson(payload)).digest("hex");

  assert.equal(verifyIpnSignature(payload, signature, secret), true);
  assert.equal(verifyIpnSignature({ ...payload, payment_status: "failed" }, signature, secret), false);
  assert.equal(verifyIpnSignature(payload, "invalid", secret), false);
});

test("signed finished IPNs credit only the saved invoice once and reject mismatched settlement currency", async (t) => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "lumi-nowpayments-test-"));
  fs.writeFileSync(path.join(dataDir, "accounts.json"), JSON.stringify([{
    phone: "+79990001122",
    nickname: "InvoicePlayer",
    coins: 0,
    winChancePercent: 50,
    nowPaymentsDeposits: [{
      id: "deposit-1",
      provider: "nowpayments",
      providerInvoiceId: "invoice-1",
      providerPaymentId: "payment-1",
      priceAmount: "5.00",
      amountUsdt: "5.00",
      coins: 500,
      status: "pending",
      createdAt: new Date().toISOString(),
    }, {
      id: "deposit-2",
      provider: "nowpayments",
      providerInvoiceId: "invoice-2",
      providerPaymentId: "payment-2",
      priceAmount: "3.00",
      amountUsdt: "3.00",
      coins: 300,
      status: "pending",
      createdAt: new Date().toISOString(),
    }],
    nowPaymentsWithdrawals: [{
      id: "unknown-refund",
      amountUsdt: "1.00",
      coins: 75,
      destination: "TRecipientAddress",
      status: "submission_unknown",
      provider: "nowpayments",
      providerError: "response timed out",
      coinsRefunded: false,
    }, {
      id: "unknown-attach",
      amountUsdt: "2.00",
      coins: 150,
      destination: "TAnotherAddress",
      status: "submission_unknown",
      provider: "nowpayments",
      providerError: "response timed out",
      coinsRefunded: false,
    }],
  }]));
  const portProbe = net.createServer();
  await new Promise((resolve, reject) => {
    portProbe.once("error", reject);
    portProbe.listen(0, "127.0.0.1", resolve);
  });
  const { port } = portProbe.address();
  await new Promise((resolve, reject) => portProbe.close((error) => error ? reject(error) : resolve()));

  const ipnSecret = "integration-test-secret";
  const serverProcess = spawn(process.execPath, [path.join(__dirname, "..", "server.js")], {
    env: {
      ...process.env,
      PORT: String(port),
      LUMI_DATA_DIR: dataDir,
      ADMIN_PASSWORD: "test-only-admin-password",
      CRYPTO_MODE: "disabled",
      PAYMENT_MODE: "nowpayments",
      PAYMENT_PUBLIC_BASE_URL: "https://example.com",
      NOWPAYMENTS_API_KEY: "test-api-key",
      NOWPAYMENTS_IPN_SECRET: ipnSecret,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let serverOutput = "";
  serverProcess.stdout.setEncoding("utf8").on("data", (chunk) => { serverOutput += chunk; });
  serverProcess.stderr.setEncoding("utf8").on("data", (chunk) => { serverOutput += chunk; });
  t.after(async () => {
    if (serverProcess.exitCode === null) {
      serverProcess.kill();
      await Promise.race([once(serverProcess, "exit"), new Promise((resolve) => setTimeout(resolve, 2000))]);
    }
    fs.rmSync(dataDir, { recursive: true, force: true });
  });

  const baseUrl = `http://127.0.0.1:${port}`;
  let ready = false;
  for (let attempt = 0; attempt < 80 && !ready; attempt += 1) {
    try {
      ready = (await fetch(`${baseUrl}/api/admin/session`)).ok;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
  }
  assert.equal(ready, true, `Server did not start: ${serverOutput}`);

  async function sendIpn(payload, validSignature = true) {
    const signature = createHmac("sha512", ipnSecret).update(sortedJson(payload)).digest("hex");
    const response = await fetch(`${baseUrl}/api/payments/nowpayments/ipn`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-nowpayments-sig": validSignature ? signature : "0".repeat(128),
      },
      body: JSON.stringify(payload),
    });
    return response;
  }

  const finishedPayment = {
    payment_id: "payment-1",
    invoice_id: "invoice-1",
    order_id: "deposit-1",
    payment_status: "finished",
    price_amount: 5,
    price_currency: "usd",
    outcome_currency: "usdttrc20",
    outcome_amount: "5.1",
  };
  assert.equal((await sendIpn(finishedPayment, false)).status, 401);
  assert.equal((await sendIpn({ ...finishedPayment, outcome_currency: "btc" })).status, 409);
  assert.equal((await sendIpn(finishedPayment)).status, 200);
  assert.equal((await sendIpn(finishedPayment)).status, 200);

  const accounts = JSON.parse(fs.readFileSync(path.join(dataDir, "accounts.json"), "utf8"));
  assert.equal(accounts[0].coins, 510);
  assert.equal(accounts[0].nowPaymentsDeposits[0].status, "credited");
  assert.equal(accounts[0].nowPaymentsDeposits[1].status, "pending");

  const adminLogin = await fetch(`${baseUrl}/api/admin/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password: "test-only-admin-password" }),
  });
  assert.equal(adminLogin.status, 200);
  const adminCookie = adminLogin.headers.get("set-cookie").split(";")[0];
  const resolvePayout = (id, body) => fetch(
    `${baseUrl}/api/admin/nowpayments/withdrawals/${id}/resolve`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify(body),
    },
  );
  assert.equal((await resolvePayout("unknown-refund", {
    resolution: "refund",
    confirmNoPayout: false,
  })).status, 400);
  const refundedUnknown = await resolvePayout("unknown-refund", {
    resolution: "refund",
    confirmNoPayout: true,
  });
  assert.equal(refundedUnknown.status, 200);
  const attachedUnknown = await resolvePayout("unknown-attach", {
    resolution: "attach",
    providerBatchId: "batch-21",
    providerPayoutId: "payout-73",
  });
  assert.equal(attachedUnknown.status, 200);
  const recoveredAccounts = JSON.parse(fs.readFileSync(path.join(dataDir, "accounts.json"), "utf8"));
  assert.equal(recoveredAccounts[0].coins, 585);
  assert.equal(recoveredAccounts[0].nowPaymentsWithdrawals[0].status, "rejected");
  assert.equal(recoveredAccounts[0].nowPaymentsWithdrawals[0].coinsRefunded, true);
  assert.equal(recoveredAccounts[0].nowPaymentsWithdrawals[1].status, "processing");
  assert.equal(recoveredAccounts[0].nowPaymentsWithdrawals[1].providerPayoutId, "payout-73");

  const registeredDuringPayments = await fetch(`${baseUrl}/api/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      phone: "+79990001123",
      nickname: "NaturalOdds",
      password: "a-strong-test-password",
    }),
  });
  assert.equal(registeredDuringPayments.status, 201);
  const registeredAccount = await registeredDuringPayments.json();
  assert.equal(registeredAccount.account.winChancePercent, null);
  const registeredCookie = registeredDuringPayments.headers.get("set-cookie").split(";")[0];
  const withdrawalRequest = {
    amountUsdt: "1.00",
    destination: "TTestExternalWallet",
    requestId: "cd".repeat(16),
  };
  const createdWithdrawal = await fetch(`${baseUrl}/api/withdrawals`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: registeredCookie },
    body: JSON.stringify(withdrawalRequest),
  });
  assert.equal(createdWithdrawal.status, 201);
  const createdWithdrawalBody = await createdWithdrawal.json();
  const repeatedWithdrawal = await fetch(`${baseUrl}/api/withdrawals`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: registeredCookie },
    body: JSON.stringify(withdrawalRequest),
  });
  assert.equal(repeatedWithdrawal.status, 200);
  const repeatedWithdrawalBody = await repeatedWithdrawal.json();
  assert.equal(repeatedWithdrawalBody.replayed, true);
  assert.equal(repeatedWithdrawalBody.withdrawal.id, createdWithdrawalBody.withdrawal.id);
  assert.equal(repeatedWithdrawalBody.account.coins, createdWithdrawalBody.account.coins);
  const conflictingWithdrawal = await fetch(`${baseUrl}/api/withdrawals`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: registeredCookie },
    body: JSON.stringify({ ...withdrawalRequest, amountUsdt: "2.00" }),
  });
  assert.equal(conflictingWithdrawal.status, 409);

  const storedAccounts = JSON.parse(fs.readFileSync(path.join(dataDir, "accounts.json"), "utf8"));
  storedAccounts.find((entry) => entry.phone === "+79990001123").winChancePercent = 100;
  fs.writeFileSync(path.join(dataDir, "accounts.json"), JSON.stringify(storedAccounts));
  const realModeOutcomes = [];
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const playResponse = await fetch(`${baseUrl}/api/play`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: registeredCookie },
      body: JSON.stringify({
        game: "roulette",
        wager: 10,
        option: "0",
        requestId: (attempt + 1).toString(16).padStart(32, "0"),
      }),
    });
    assert.equal(playResponse.status, 200);
    realModeOutcomes.push((await playResponse.json()).outcome.won);
  }
  assert.ok(realModeOutcomes.includes(false), "Real payment mode must ignore a stored 100% demo chance");
});
