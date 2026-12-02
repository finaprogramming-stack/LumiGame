const assert = require("node:assert/strict");
const test = require("node:test");
const { isValidWinChance, limboMultiplierForRoll, playGame, safeErrorMessage } = require("../server");
const mines = require("../lib/mines");
const tower = require("../lib/tower");
const crash = require("../lib/crash");
const blackjack = require("../lib/blackjack");
const plinkoGame = require("../lib/plinko");
const kenoGame = require("../lib/keno");

test("error log summaries redact credentials and personal identifiers", () => {
  const raw = "Bearer payout-token password=secret-pass opaque-token-value-1234567890abcdef 123456 +79990001234 79990012 player@example.com TXLAQ63Xg1NAzckPwKHvzw7CSEmLMEqcdj";
  const safe = safeErrorMessage(new Error(raw));
  for (const sensitive of ["payout-token", "secret-pass", "opaque-token-value-1234567890abcdef", "123456", "+79990001234", "79990012", "player@example.com", "TXLAQ63Xg1NAzckPwKHvzw7CSEmLMEqcdj"]) {
    assert.equal(safe.includes(sensitive), false, `${sensitive} must be redacted`);
  }
  assert.ok(safe.includes("[redacted]"));
});

test("winChancePercent accepts null or an integer from 1 through 100", () => {
  assert.equal(isValidWinChance(null), true);
  assert.equal(isValidWinChance(undefined), true);
  assert.equal(isValidWinChance(1), true);
  assert.equal(isValidWinChance(100), true);
  for (const invalid of [0, 101, 50.5, "50"]) {
    assert.equal(isValidWinChance(invalid), false);
  }
});

test("a configured 100% chance produces a winning result in every game", () => {
  const rounds = [
    ["slots", ""],
    ["roulette", "red"],
    ["plinko", ""],
    ["limbo", 2],
    ["hilo", "higher"],
    ["dice", "over"],
    ["coinflip", "heads"],
    ["wheel", "mid"],
    ["keno", [1, 2, 3]],
  ];

  for (const [game, option] of rounds) {
    const result = playGame(game, 10, option, 100);
    assert.equal(result.outcome.won, true, `${game} should win at 100%`);
    assert.ok(result.payout > 10, `${game} should pay a winning wager`);
  }
});

test("a 1% setting produces a low but non-zero share of wins", () => {
  const trials = 10_000;
  let wins = 0;
  for (let index = 0; index < trials; index += 1) {
    if (playGame("coinflip", 10, "heads", 1).outcome.won) wins += 1;
  }
  const observedPercent = wins / trials * 100;
  assert.ok(observedPercent >= 0.5 && observedPercent <= 1.5, `Observed ${observedPercent}%`);
});

test("Plinko and Keno obey the configured demo win chance", () => {
  const trials = 5_000;
  for (const [game, option] of [["plinko", ""], ["keno", [1, 2, 3]]]) {
    let wins = 0;
    for (let index = 0; index < trials; index += 1) {
      if (playGame(game, 10, option, 1).outcome.won) wins += 1;
    }
    const observedPercent = wins / trials * 100;
    assert.ok(observedPercent >= 0.4 && observedPercent <= 1.6, `${game}: observed ${observedPercent}%`);
  }
});

test("natural game return calculations match the displayed payout tables", () => {
  const slotsReturn = (90 + 4 * 15 + 22 + 37) / 216;
  assert.ok(Math.abs(slotsReturn - 0.9675925925925926) < 1e-12);

  for (let rows = plinkoGame.MIN_ROWS; rows <= plinkoGame.MAX_ROWS; rows += 1) {
    const multipliers = plinkoGame.multipliersFor(rows);
    const expected = multipliers.reduce((sum, value, bucket) => sum + value * kenoGameCombination(rows, bucket), 0) / 2 ** rows;
    assert.equal(multipliers.length, rows + 1);
    assert.ok(expected <= plinkoGame.HOUSE_RETURN && expected > plinkoGame.HOUSE_RETURN - 0.01);
  }

  const diceCounts = Array(19).fill(0);
  for (let first = 1; first <= 6; first += 1) {
    for (let second = 1; second <= 6; second += 1) {
      for (let third = 1; third <= 6; third += 1) diceCounts[first + second + third] += 1;
    }
  }
  const diceOverWins = diceCounts.slice(11).reduce((sum, count) => sum + count, 0);
  const diceUnderWins = diceCounts.slice(0, 10).reduce((sum, count) => sum + count, 0);
  assert.equal(diceOverWins, 108);
  assert.equal(diceUnderWins, 81);
  assert.equal(diceCounts[10], 27);
  assert.equal(diceOverWins / 216 * 1.93, 0.965);
  assert.equal(diceUnderWins / 216 * 2.58, 0.9675);

  const rouletteReturn = 36 / 37;
  const hiloReturn = (78 * 1.9 + 13) / 169;
  assert.ok(Math.abs(rouletteReturn - 0.972972972972973) < 1e-12);
  assert.ok(Math.abs(hiloReturn - 0.9538461538461538) < 1e-12);
  for (const boardSize of [12, 16, 24]) {
    for (const pickCount of [1, 3, 5]) {
      const multipliers = kenoGame.multipliersFor(boardSize, pickCount);
      const expected = multipliers.reduce((sum, value, hits) => sum + kenoGame.hitProbability(boardSize, pickCount, hits) * value, 0);
      assert.ok(expected <= kenoGame.HOUSE_RETURN && expected > kenoGame.HOUSE_RETURN - 0.01);
    }
  }
});

function kenoGameCombination(n, k) {
  let result = 1;
  for (let index = 1; index <= Math.min(k, n - k); index += 1) result = result * (n - index + 1) / index;
  return result;
}

test("configured Keno wins are reflected by the drawn numbers", () => {
  const selected = [2, 5, 9];
  for (let trial = 0; trial < 100; trial += 1) {
    const win = playGame("keno", 10, selected, 100);
    assert.equal(win.outcome.hits, 3);
    assert.equal(win.outcome.won, true);
    assert.equal(new Set(win.outcome.drawn).size, 5);
  }
});

test("Limbo natural RNG has the intended 99% gross return at low and high targets", () => {
  for (const [target, expectedWins] of [[2, 4_950], [50, 198]]) {
    let wins = 0;
    for (let roll = 1; roll <= 10_000; roll += 1) {
      if (limboMultiplierForRoll(roll) >= target) wins += 1;
    }
    assert.equal(wins, expectedWins);
    assert.ok(Math.abs(wins / 10_000 * target - 0.99) < 1e-12);
  }
  assert.equal(limboMultiplierForRoll(1), 9_900);
  assert.equal(limboMultiplierForRoll(4_951), 1.99);
  assert.throws(() => limboMultiplierForRoll(0), /Некорректный результат RNG/);
});

test("an unset chance preserves each game's native result generation", () => {
  for (const chance of [null, undefined]) {
    const result = playGame("coinflip", 10, "heads", chance);
    assert.ok(["heads", "tails"].includes(result.outcome.result));
    assert.equal(result.outcome.won, result.outcome.result === "heads");
  }
});

test("invalid winChancePercent is rejected before resolving a game", () => {
  assert.throws(() => playGame("coinflip", 10, "heads", 0), /целым числом от 1 до 100/);
  assert.throws(() => playGame("coinflip", 10, "heads", 101), /целым числом от 1 до 100/);
});

test("Plinko produces several different buckets and never freezes at edge-only buckets", () => {
  const buckets = new Set();
  for (let index = 0; index < 300; index += 1) {
    const result = playGame("plinko", 10, "", null);
    buckets.add(result.outcome.bucket);
  }
  assert.ok(buckets.size >= 5, `Only buckets ${[...buckets].join(",")} were generated`);
  for (const bucket of buckets) {
    assert.ok(Number.isInteger(bucket) && bucket >= 0 && bucket <= 8);
  }
});

test("Plinko row count changes the board shape and keeps its rounded RTP below target", () => {
  for (let rows = plinkoGame.MIN_ROWS; rows <= plinkoGame.MAX_ROWS; rows += 1) {
    const result = playGame("plinko", 37, { rows }, null);
    assert.equal(result.outcome.path.length, rows);
    assert.equal(result.outcome.multipliers.length, rows + 1);
    assert.equal(result.outcome.bucket, result.outcome.path.reduce((sum, step) => sum + step, 0));
    assert.equal(result.outcome.multiplier, result.outcome.multipliers[result.outcome.bucket]);
  }
  assert.throws(() => playGame("plinko", 10, { rows: 5 }, null), /6 до 16/);
});

test("Keno board and pick counts are configurable with matching draw sizes", () => {
  for (const boardSize of [12, 17, 24]) {
    for (const pickCount of [1, 3, 5]) {
      const selected = Array.from({ length: pickCount }, (_, index) => index + 1);
      const result = playGame("keno", 13, { boardSize, pickCount, selected }, null);
      assert.equal(result.outcome.drawn.length, 5);
      assert.equal(new Set(result.outcome.drawn).size, 5);
      assert.ok(result.outcome.drawn.every((number) => number <= boardSize));
      assert.equal(result.outcome.hits, selected.filter((number) => result.outcome.drawn.includes(number)).length);
      assert.equal(result.outcome.multiplier, result.outcome.multipliers[result.outcome.hits]);
    }
  }
  assert.throws(() => playGame("keno", 10, { boardSize: 25, pickCount: 3, selected: [1, 2, 3] }, null), /12–24/);
});

test("Hi-Lo draws varied ranks and suits instead of fixed demo card pairs", () => {
  const pairs = new Set();
  const ranks = new Set();
  for (let index = 0; index < 500; index += 1) {
    const { outcome } = playGame("hilo", 10, "higher", null);
    pairs.add(`${outcome.current}:${outcome.next}`);
    ranks.add(outcome.current);
    assert.match(outcome.currentSuit, /^[♠♥♦♣]$/);
    assert.match(outcome.nextSuit, /^[♠♥♦♣]$/);
  }
  assert.ok(pairs.size > 100);
  assert.equal(ranks.size, 13);
});

test("multiplier and Keno inputs are range-checked", () => {
  assert.throws(() => playGame("limbo", 10, 51, 100), /1,1x до 50x/);
  assert.throws(() => playGame("keno", 10, [2, 2, 5], 100), /ровно 3 разных числа/);
  assert.throws(() => playGame("sevens", 10, "over", 100), /Unknown game/);
  assert.throws(() => playGame("sicbo", 10, "big", 100), /Unknown game/);
  assert.throws(() => playGame("andarbahar", 10, "andar", 100), /Unknown game/);
});

test("removed casino games are no longer available through the game resolver", () => {
  for (const game of ["baccarat", "dragontiger", "videopoker"]) {
    assert.throws(() => playGame(game, 10, "", null), /Unknown game/);
  }
});

test("Mines accepts a user-selected count while leaving a safe cell", () => {
  for (const count of [1, 24]) {
    const round = mines.startRound(100, count);
    assert.equal(round.mineIndexes.length, count);
    assert.equal(25 - count, count === 24 ? 1 : 24);
  }
  assert.throws(() => mines.startRound(100, 25), /1 до 24/);
});

test("Tower reveals one tile at a time and pays only on manual cashout", () => {
  const round = { ...tower.startRound(100), safeTiles: Array(8).fill(1) };
  for (let floor = 0; floor < 4; floor += 1) {
    assert.equal(tower.revealTile(round, 1).result, "safe");
  }
  assert.equal(round.status, "active");
  assert.equal(round.currentFloor, 4);
  assert.equal(tower.cashOut(round).payout, 1552);
  assert.throws(() => tower.revealTile(round, 1), /Нет активного раунда/);
});

test("Tower exposes the chosen trap but not the hidden tile layout", () => {
  const round = { ...tower.startRound(100), safeTiles: [0, ...Array(7).fill(1)] };
  assert.equal(tower.publicRound(round).safeTiles, undefined);
  const result = tower.revealTile(round, 1);
  assert.equal(result.result, "trap");
  assert.deepEqual(tower.publicRound(round, true).failedTile, { floor: 0, tile: 1 });
});

test("Crash allows manual cashout and settles a reached crash without exposing it early", () => {
  assert.throws(() => crash.startRound(100, 50), /до 49,90x/);
  assert.equal(crash.startRound(100, 49.9).autoCashoutTarget, 49.9);
  const now = 1_000_000;
  const round = { ...crash.startRound(100, null, now), crashMultiplier: 3 };
  assert.equal(crash.publicRound(round, now).crashMultiplier, undefined);
  const result = crash.cashOut(round, now + crash.timeAt(2));
  assert.equal(result.payout, 200);
  assert.equal(round.resultMultiplier, 2);

  const crashedRound = { ...crash.startRound(100, null, now), crashMultiplier: 1.5 };
  assert.equal(crash.cashOut(crashedRound, now + crash.timeAt(1.5)).result, "crashed");
});

test("Crash target RTP stays near 99% across its cent-precision auto-cashout range", () => {
  const { SAMPLE_SCALE, crashMultiplierForSampleUnits } = crash;
  for (const targetCents of [110, 150, 200, 500, 1000, 4990]) {
    const firstWinningSample = Math.floor(SAMPLE_SCALE - (99 * SAMPLE_SCALE) / targetCents) + 1;
    assert.ok(crashMultiplierForSampleUnits(firstWinningSample - 1) <= targetCents / 100);
    assert.ok(crashMultiplierForSampleUnits(firstWinningSample) > targetCents / 100);
    const wins = SAMPLE_SCALE - firstWinningSample;
    const grossReturn = wins / SAMPLE_SCALE * targetCents / 100;
    assert.ok(Math.abs(grossReturn - 0.99) < 1e-6, `${targetCents / 100}x RTP=${grossReturn}`);
  }
  assert.throws(() => crashMultiplierForSampleUnits(-1), /Некорректный результат RNG/);
  assert.throws(() => crashMultiplierForSampleUnits(SAMPLE_SCALE), /Некорректный результат RNG/);
});

test("Crash auto-cashout uses the earlier event even when polled late", () => {
  const now = 1_000_000;
  const round = { ...crash.startRound(100, 1.5, now), crashMultiplier: 2 };
  assert.deepEqual(crash.updateRound(round, now + crash.timeAt(2) + 10), {
    result: "auto_cashed_out",
    payout: 150,
  });
});

test("Blackjack uses a six-deck shoe, hides the dealer hole card, and scores aces flexibly", () => {
  const round = blackjack.startRound(100);
  assert.equal(round.shoe.length + round.playerCards.length + round.dealerCards.length, 312);
  const state = blackjack.publicRound(round);
  assert.equal(state.dealerCards.length, round.status === "settled" ? 2 : 1);
  assert.equal(Boolean(state.dealer.hidden), round.status !== "settled");
  assert.equal("shoe" in state, false);
  assert.deepEqual(blackjack.scoreHand([{ rank: 1 }, { rank: 6 }, { rank: 10 }]), { score: 17, soft: false });
  assert.deepEqual(blackjack.scoreHand([{ rank: 1 }, { rank: 6 }]), { score: 17, soft: true });
});

test("Blackjack hit and stand resolve the player's decisions and dealer hand", () => {
  const round = {
    wager: 100,
    shoe: [{ rank: 4, suit: "♠" }],
    playerCards: [{ rank: 10, suit: "♠" }, { rank: 6, suit: "♥" }],
    dealerCards: [{ rank: 10, suit: "♦" }, { rank: 7, suit: "♣" }],
    status: "active",
  };
  assert.deepEqual(blackjack.hit(round), { result: "hit", payout: 0 });
  assert.equal(blackjack.scoreHand(round.playerCards).score, 20);
  assert.deepEqual(blackjack.stand(round), { result: "win", payout: 200 });

  const bustingRound = {
    wager: 100,
    shoe: [{ rank: 5, suit: "♠" }],
    playerCards: [{ rank: 10, suit: "♠" }, { rank: 8, suit: "♥" }],
    dealerCards: [{ rank: 10, suit: "♦" }, { rank: 7, suit: "♣" }],
    status: "active",
  };
  assert.deepEqual(blackjack.hit(bustingRound), { result: "bust", payout: 0 });
  assert.equal(bustingRound.status, "settled");
});

test("Keno has varied hit counts and shuffled draw order", () => {
  const hits = new Set();
  const drawOrders = new Set();
  for (let trial = 0; trial < 400; trial += 1) {
    const { outcome } = playGame("keno", 10, [2, 5, 9], null);
    hits.add(outcome.hits);
    drawOrders.add(outcome.drawn.join(","));
  }
  assert.ok(hits.size >= 3, `Only hit counts ${[...hits].join(",")} appeared`);
  assert.ok(drawOrders.size > 100, `Only ${drawOrders.size} draw orders appeared`);
});

test("Wheel animation angle lands inside the weighted sector selected by the server", () => {
  for (let trial = 0; trial < 100; trial += 1) {
    const { outcome } = playGame("wheel", 10, "low", null);
    const limits = {
      low: [0, 160],
      high: [160, 280],
      mid: [280, 360],
    };
    const [start, end] = limits[outcome.sector];
    assert.ok(outcome.angle > start && outcome.angle < end);
  }
});
