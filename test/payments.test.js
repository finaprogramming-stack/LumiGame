const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

test("registration grants 500 coins, and disabled crypto cannot credit or withdraw", async (t) => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "lumi-crypto-test-"));
  fs.writeFileSync(path.join(dataDir, "accounts.json"), JSON.stringify([{
    phone: "+79990001122",
    nickname: "LegacyPlayer",
    coins: 125,
    winChancePercent: 50,
  }]));
  const portProbe = net.createServer();
  await new Promise((resolve, reject) => {
    portProbe.once("error", reject);
    portProbe.listen(0, "127.0.0.1", resolve);
  });
  const { port } = portProbe.address();
  await new Promise((resolve, reject) => portProbe.close((error) => error ? reject(error) : resolve()));

  const serverProcess = spawn(process.execPath, [path.join(__dirname, "..", "server.js")], {
    env: {
      ...process.env,
      PORT: String(port),
      LUMI_DATA_DIR: dataDir,
      ADMIN_PASSWORD: "test-only-admin-password",
      CRYPTO_MODE: "disabled",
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

  const duplicateServer = spawn(process.execPath, [path.join(__dirname, "..", "server.js")], {
    env: {
      ...process.env,
      PORT: String(port + 1),
      LUMI_DATA_DIR: dataDir,
      ADMIN_PASSWORD: "test-only-admin-password",
      CRYPTO_MODE: "disabled",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let duplicateOutput = "";
  duplicateServer.stdout.setEncoding("utf8").on("data", (chunk) => { duplicateOutput += chunk; });
  duplicateServer.stderr.setEncoding("utf8").on("data", (chunk) => { duplicateOutput += chunk; });
  const [duplicateExitCode] = await once(duplicateServer, "exit");
  assert.equal(duplicateExitCode, 1);
  assert.match(duplicateOutput, /Another Lumi server is already using this data directory/);

  let generatedRequestSequence = 0;
  const post = (route, payload, headers = {}) => {
    const requestPayload = ["/api/play", "/api/deposits", "/api/withdrawals"].includes(route)
      && payload.requestId === undefined
      ? { ...payload, requestId: (++generatedRequestSequence).toString(16).padStart(32, "0") }
      : payload;
    return fetch(`${baseUrl}${route}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(requestPayload),
    });
  };
  const player = {
    phone: "+79991234567",
    nickname: "CryptoPlayer",
    password: "a-strong-test-password",
  };
  const registration = await post("/api/register", player);
  assert.equal(registration.status, 201);
  const { account } = await registration.json();
  assert.equal(account.coins, 500);
  assert.equal("passwordHash" in account, false);
  const cookie = registration.headers.get("set-cookie").split(";")[0];

  const session = await fetch(`${baseUrl}/api/account/session`, { headers: { Cookie: cookie } });
  assert.equal((await session.json()).account.nickname, player.nickname);
  const wallet = await fetch(`${baseUrl}/api/wallet`, { headers: { Cookie: cookie } });
  assert.equal(wallet.status, 200);
  assert.equal((await wallet.json()).crypto.enabled, false);

  const concurrentRegistration = await post("/api/register", {
    phone: "+79991234568",
    nickname: "ConcurrentPlayer",
    password: "another-strong-test-password",
  });
  assert.equal(concurrentRegistration.status, 201);
  const concurrentCookie = concurrentRegistration.headers.get("set-cookie").split(";")[0];
  const parallelBets = await Promise.all(Array.from({ length: 12 }, () => post(
    "/api/play",
    { game: "coinflip", wager: 500, option: "heads" },
    { Cookie: concurrentCookie },
  )));
  const parallelResults = await Promise.all(parallelBets.map(async (response) => ({
    status: response.status,
    body: await response.json(),
  })));
  assert.ok(parallelResults.every(({ status }) => status === 200 || status === 400));
  const successfulBets = parallelResults.filter(({ status }) => status === 200);
  assert.ok(successfulBets.length >= 1, "A wager equal to the full balance should be accepted.");
  const expectedConcurrentBalance = successfulBets.reduce(
    (balance, { body }) => balance - 500 + body.payout,
    500,
  );
  const concurrentSession = await fetch(`${baseUrl}/api/account/session`, {
    headers: { Cookie: concurrentCookie },
  });
  const concurrentAccount = (await concurrentSession.json()).account;
  assert.equal(concurrentAccount.coins, expectedConcurrentBalance);
  assert.ok(concurrentAccount.coins >= 0);
  for (const invalidWager of [-1, 10.5, "NaN", "Infinity"]) {
    const invalidBet = await post("/api/play", {
      game: "coinflip",
      wager: invalidWager,
      option: "heads",
    }, { Cookie: concurrentCookie });
    assert.equal(invalidBet.status, 400, `Invalid wager ${invalidWager} should be rejected.`);
  }

  const idempotencyRegistration = await post("/api/register", {
    phone: "+79991234569",
    nickname: "IdempotentPlayer",
    password: "another-idempotent-password",
  });
  assert.equal(idempotencyRegistration.status, 201);
  const idempotentCookie = idempotencyRegistration.headers.get("set-cookie").split(";")[0];
  const missingRoundId = await fetch(`${baseUrl}/api/play`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: idempotentCookie },
    body: JSON.stringify({ game: "coinflip", wager: 10, option: "heads" }),
  });
  assert.equal(missingRoundId.status, 400);
  const requestId = "ab".repeat(16);
  const firstIdempotentBet = await post(
    "/api/play",
    { game: "coinflip", wager: 10, option: "heads", requestId },
    { Cookie: idempotentCookie },
  );
  assert.equal(firstIdempotentBet.status, 200);
  const firstIdempotentResult = await firstIdempotentBet.json();
  const replayedBet = await post(
    "/api/play",
    { game: "coinflip", wager: 10, option: "heads", requestId },
    { Cookie: idempotentCookie },
  );
  assert.equal(replayedBet.status, 200);
  const replayedResult = await replayedBet.json();
  assert.equal(replayedResult.replayed, true);
  assert.deepEqual(replayedResult.outcome, firstIdempotentResult.outcome);
  assert.equal(replayedResult.payout, firstIdempotentResult.payout);
  assert.equal(replayedResult.account.coins, firstIdempotentResult.account.coins);
  const conflictingReplay = await post(
    "/api/play",
    { game: "coinflip", wager: 20, option: "heads", requestId },
    { Cookie: idempotentCookie },
  );
  assert.equal(conflictingReplay.status, 409);

  const starterBet = await post(
    "/api/play",
    { game: "coinflip", wager: 10, option: "heads" },
    { Cookie: cookie },
  );
  assert.equal(starterBet.status, 200);
  const betResult = await starterBet.json();
  assert.ok([490, 509].includes(betResult.account.coins));
  const firstHistoryPage = await fetch(`${baseUrl}/api/history?limit=1`, { headers: { Cookie: cookie } });
  assert.equal(firstHistoryPage.status, 200);
  const firstHistory = await firstHistoryPage.json();
  assert.equal(firstHistory.items.length, 1);
  assert.equal(firstHistory.items[0].game, "coinflip");
  assert.equal(firstHistory.items[0].wager, 10);
  assert.equal(firstHistory.items[0].payout, betResult.payout);
  assert.equal(firstHistory.summary.rounds, 1);
  assert.equal(firstHistory.summary.won + firstHistory.summary.lost, Math.abs(betResult.payout - firstHistory.items[0].wager));
  assert.ok(firstHistory.items[0].id);
  assert.equal(firstHistory.nextCursor, null);
  const balanceBeforeMines = betResult.account.coins;

  const minesStart = await post("/api/mines/start", { wager: 50, mineCount: 3 }, { Cookie: cookie });
  assert.equal(minesStart.status, 201);
  const minesStarted = await minesStart.json();
  assert.equal(minesStarted.account.coins, balanceBeforeMines - 50);
  const activeRound = JSON.parse(fs.readFileSync(path.join(dataDir, "accounts.json"), "utf8"))
    .find((entry) => entry.phone === player.phone).activeMinesRound;
  assert.equal(activeRound.mineIndexes.length, 3);

  const minesState = await fetch(`${baseUrl}/api/mines/state`, { headers: { Cookie: cookie } });
  const publicRound = (await minesState.json()).round;
  assert.equal(publicRound.mineIndexes, undefined);
  const safeIndex = Array.from({ length: 25 }, (_, index) => index)
    .find((index) => !activeRound.mineIndexes.includes(index));
  const safeReveal = await post("/api/mines/reveal", { index: safeIndex }, { Cookie: cookie });
  assert.equal(safeReveal.status, 200);
  const safeResult = await safeReveal.json();
  assert.equal(safeResult.result, "safe");
  assert.equal(safeResult.round.opened.length, 1);
  assert.equal(safeResult.round.mineIndexes, undefined);

  const duplicateReveal = await post("/api/mines/reveal", { index: safeIndex }, { Cookie: cookie });
  assert.equal(duplicateReveal.status, 400);
  const cashout = await post("/api/mines/cashout", {}, { Cookie: cookie });
  assert.equal(cashout.status, 200);
  const cashedOut = await cashout.json();
  assert.equal(cashedOut.result, "cashed_out");
  assert.equal(cashedOut.account.coins, balanceBeforeMines - 50 + cashedOut.payout);
  const minesHistoryPage = await fetch(`${baseUrl}/api/history?limit=1`, { headers: { Cookie: cookie } });
  const minesHistory = await minesHistoryPage.json();
  assert.equal(minesHistory.items[0].game, "mines");
  assert.equal(minesHistory.items[0].payout, cashedOut.payout);
  assert.equal(minesHistory.items[0].outcome.round.opened.length, 1);
  assert.ok(minesHistory.nextCursor);
  const olderHistoryPage = await fetch(
    `${baseUrl}/api/history?limit=1&before=${minesHistory.nextCursor}`,
    { headers: { Cookie: cookie } },
  );
  const olderHistory = await olderHistoryPage.json();
  assert.equal(olderHistory.items[0].game, "coinflip");
  assert.equal(olderHistory.nextCursor, null);
  assert.equal((await fetch(`${baseUrl}/api/history?limit=0`, { headers: { Cookie: cookie } })).status, 400);
  assert.equal((await fetch(`${baseUrl}/api/history?before=Infinity`, { headers: { Cookie: cookie } })).status, 400);

  const losingStart = await post("/api/mines/start", { wager: 30, mineCount: 3 }, { Cookie: cookie });
  assert.equal(losingStart.status, 201);
  const losingRound = JSON.parse(fs.readFileSync(path.join(dataDir, "accounts.json"), "utf8"))
    .find((entry) => entry.phone === player.phone).activeMinesRound;
  const mineReveal = await post("/api/mines/reveal", { index: losingRound.mineIndexes[0] }, { Cookie: cookie });
  assert.equal(mineReveal.status, 200);
  const mineResult = await mineReveal.json();
  assert.equal(mineResult.result, "mine");
  assert.equal(mineResult.payout, 0);
  assert.deepEqual(new Set(mineResult.round.mineIndexes), new Set(losingRound.mineIndexes));
  assert.equal(mineResult.account.coins, cashedOut.account.coins - 30);
  assert.equal("activeMinesRound" in JSON.parse(fs.readFileSync(path.join(dataDir, "accounts.json"), "utf8"))
    .find((entry) => entry.phone === player.phone), false);

  const towerStart = await post("/api/tower/start", { wager: 20 }, { Cookie: cookie });
  assert.equal(towerStart.status, 201);
  let towerResult = await towerStart.json();
  const towerBalanceAfterBet = towerResult.account.coins;
  for (let floor = 0; floor < 4; floor += 1) {
    const savedAccount = JSON.parse(fs.readFileSync(path.join(dataDir, "accounts.json"), "utf8"))
      .find((entry) => entry.phone === player.phone);
    const tile = savedAccount.activeTowerRound.safeTiles[floor];
    const reveal = await post("/api/tower/reveal", { tile }, { Cookie: cookie });
    assert.equal(reveal.status, 200);
    towerResult = await reveal.json();
    assert.equal(towerResult.result, "safe");
    assert.equal(towerResult.account.coins, towerBalanceAfterBet);
  }
  assert.equal(towerResult.round.currentFloor, 4);
  const towerCashout = await post("/api/tower/cashout", {}, { Cookie: cookie });
  assert.equal(towerCashout.status, 200);
  const towerPaid = await towerCashout.json();
  assert.equal(towerPaid.result, "cashed_out");
  assert.equal(towerPaid.account.coins, towerBalanceAfterBet + towerPaid.payout);

  const crashStart = await post("/api/crash/start", { wager: 10, autoCashoutTarget: null }, { Cookie: cookie });
  assert.equal(crashStart.status, 201);
  const crashStarted = await crashStart.json();
  assert.equal(crashStarted.round.autoCashoutTarget, null);
  const savedAccounts = JSON.parse(fs.readFileSync(path.join(dataDir, "accounts.json"), "utf8"));
  const crashAccount = savedAccounts.find((entry) => entry.phone === player.phone);
  crashAccount.activeCrashRound.crashMultiplier = 50;
  fs.writeFileSync(path.join(dataDir, "accounts.json"), JSON.stringify(savedAccounts));
  const crashCashout = await post("/api/crash/cashout", {}, { Cookie: cookie });
  assert.equal(crashCashout.status, 200);
  const crashPaid = await crashCashout.json();
  assert.equal(crashPaid.result, "cashed_out");
  assert.ok(crashPaid.round.resultMultiplier >= 1);

  const blackjackStart = await post("/api/blackjack/start", { wager: 10 }, { Cookie: cookie });
  assert.equal(blackjackStart.status, 201);
  const blackjackStarted = await blackjackStart.json();
  if (blackjackStarted.round.status === "active") {
    assert.equal(blackjackStarted.round.dealerCards.length, 1);
    const blackjackState = await fetch(`${baseUrl}/api/blackjack/state`, { headers: { Cookie: cookie } });
    assert.equal((await blackjackState.json()).round.dealer.hidden, true);
    const blackjackStand = await post("/api/blackjack/stand", {}, { Cookie: cookie });
    assert.equal(blackjackStand.status, 200);
    assert.equal((await blackjackStand.json()).round.status, "settled");
  } else {
    assert.equal(blackjackStarted.round.status, "settled");
  }

  const blockedDeposit = await post("/api/deposits", { amountUsdt: "10" }, { Cookie: cookie });
  assert.equal(blockedDeposit.status, 503);
  const blockedWithdrawal = await post(
    "/api/withdrawals",
    { amountUsdt: "1", destination: "TXLAQ63Xg1NAzckPwKHvzw7CSEmLMEqcdj" },
    { Cookie: cookie },
  );
  assert.equal(blockedWithdrawal.status, 503);

  const rejectedOrigin = await post("/api/logout", {}, {
    Cookie: cookie,
    Origin: "https://example.invalid",
  });
  assert.equal(rejectedOrigin.status, 403);
  const logout = await post("/api/logout", {}, { Cookie: cookie });
  assert.equal(logout.status, 200);
  const expiredSession = await fetch(`${baseUrl}/api/account/session`, { headers: { Cookie: cookie } });
  assert.equal((await expiredSession.json()).authenticated, false);
  const returningLogin = await post("/api/login", player);
  assert.equal(returningLogin.status, 200);
  const returningCookie = returningLogin.headers.get("set-cookie").split(";")[0];
  const restoredHistory = await fetch(`${baseUrl}/api/history?limit=20`, {
    headers: { Cookie: returningCookie },
  });
  assert.equal((await restoredHistory.json()).items.length, 6);

  const adminLogin = await post("/api/admin/login", { password: "test-only-admin-password" });
  assert.equal(adminLogin.status, 200);
  const adminCookie = adminLogin.headers.get("set-cookie").split(";")[0];
  const malformedAdminPath = await fetch(`${baseUrl}/api/admin/accounts/%E0%A4%A/password`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: adminCookie },
    body: JSON.stringify({ password: "a-different-legacy-password" }),
  });
  assert.equal(malformedAdminPath.status, 400);
  const malformedCookie = await fetch(`${baseUrl}/api/admin/session`, {
    headers: { Cookie: "lumi_admin=%ZZ" },
  });
  assert.equal(malformedCookie.status, 200);
  assert.equal((await malformedCookie.json()).authenticated, false);
  const setLegacyPassword = await post(
    "/api/admin/accounts/%2B79990001122/password",
    { password: "a-different-legacy-password" },
    { Cookie: adminCookie },
  );
  assert.equal(setLegacyPassword.status, 200);
  const legacyLogin = await post("/api/login", {
    phone: "+79990001122",
    nickname: "LegacyPlayer",
    password: "a-different-legacy-password",
  });
  assert.equal(legacyLogin.status, 200);
  const legacyLoginBody = await legacyLogin.json();
  assert.equal(legacyLoginBody.account.coins, 125);
  const legacyCookie = legacyLogin.headers.get("set-cookie").split(";")[0];

  const malformedJson = await fetch(`${baseUrl}/api/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{",
  });
  assert.equal(malformedJson.status, 400);
  assert.match((await malformedJson.json()).error, /корректный JSON/);

  const nonObjectJson = await fetch(`${baseUrl}/api/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "null",
  });
  assert.equal(nonObjectJson.status, 400);
  assert.match((await nonObjectJson.json()).error, /JSON-объектом/);

  const oversizedBody = await fetch(`${baseUrl}/api/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: `{"padding":"${"x".repeat(10_100)}"}`,
  });
  assert.equal(oversizedBody.status, 413);

  const malformedPath = await fetch(`${baseUrl}/%E0%A4%A`);
  assert.equal(malformedPath.status, 400);
  assert.equal((await fetch(`${baseUrl}/api/admin/session`)).status, 200, "Bad paths must not stop the server.");

  const accountsPath = path.join(dataDir, "accounts.json");
  const accountsBeforeInternalError = JSON.parse(fs.readFileSync(accountsPath, "utf8"));
  const legacyAccount = accountsBeforeInternalError.find((entry) => entry.phone === "+79990001122");
  const legacyBalanceBeforeInternalError = legacyAccount.coins;
  legacyAccount.gameHistorySequence = Number.MAX_SAFE_INTEGER;
  fs.writeFileSync(accountsPath, JSON.stringify(accountsBeforeInternalError));
  const internalFailure = await post(
    "/api/play",
    { game: "coinflip", wager: 10, option: "heads" },
    { Cookie: legacyCookie },
  );
  assert.equal(internalFailure.status, 500);
  assert.match((await internalFailure.json()).error, /Внутренняя ошибка сервера/);
  const accountsAfterInternalError = JSON.parse(fs.readFileSync(accountsPath, "utf8"));
  const legacyAfterInternalError = accountsAfterInternalError.find((entry) => entry.phone === "+79990001122");
  assert.equal(legacyAfterInternalError.coins, legacyBalanceBeforeInternalError, "Failed settlement must not persist a partial balance change.");
  await new Promise((resolve) => setTimeout(resolve, 25));
  assert.match(serverOutput, /Unhandled API request failed/);
  assert.match(serverOutput, /route: '\/api\/play'/);
  assert.equal(serverOutput.includes("+79990001122"), false, "Server logs must not contain player phone numbers.");
  assert.equal(serverOutput.includes(dataDir), false, "Server logs must not expose the local data path.");

  const malformedAccounts = JSON.parse(fs.readFileSync(accountsPath, "utf8"));
  malformedAccounts.find((entry) => entry.phone === "+79990001122").coins = "NaN";
  fs.writeFileSync(accountsPath, JSON.stringify(malformedAccounts));
  const invalidAccountStorage = await fetch(`${baseUrl}/api/account/session`, { headers: { Cookie: legacyCookie } });
  assert.equal(invalidAccountStorage.status, 500);
  assert.match((await invalidAccountStorage.json()).error, /Не удалось прочитать или сохранить данные/);

  fs.writeFileSync(accountsPath, "{ invalid JSON");
  const corruptStorageFailure = await fetch(`${baseUrl}/api/account/session`, { headers: { Cookie: legacyCookie } });
  assert.equal(corruptStorageFailure.status, 500);
  assert.match((await corruptStorageFailure.json()).error, /содержит некорректные данные/);
  await new Promise((resolve) => setTimeout(resolve, 25));
  assert.match(serverOutput, /Local JSON storage contains invalid JSON/);
  assert.equal(serverOutput.includes(dataDir), false, "Storage errors must not expose the local data path.");
});
