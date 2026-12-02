const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { MIN_WAGER, MAX_WAGER, STARTING_COINS, isValidWager } = require("../lib/game-rules");

test("wager boundaries are shared with the browser input", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "public", "index.html"), "utf8");
  const appJs = fs.readFileSync(path.join(__dirname, "..", "public", "app.js"), "utf8");
  const betInput = html.match(/<input\b[^>]*\bid="bet"[^>]*>/)?.[0];
  assert.ok(betInput, "Main wager input must exist.");
  const attribute = (name) => Number(betInput.match(new RegExp(`\\b${name}="([^"]+)"`))?.[1]);
  assert.equal(attribute("min"), MIN_WAGER);
  assert.equal(attribute("max"), MAX_WAGER);
  assert.equal(MIN_WAGER, 1);
  assert.equal(MAX_WAGER, 360287970189);
  assert.equal(STARTING_COINS, 500);
  assert.ok(!html.includes(`${STARTING_COINS} стартовых монет`));
  assert.ok(!appJs.includes(`${STARTING_COINS} стартовых монет`));
  assert.equal(isValidWager(MIN_WAGER), true);
  assert.equal(isValidWager(MAX_WAGER), true);
  for (const invalid of [MIN_WAGER - 1, MAX_WAGER + 1, 1.5, NaN, Infinity, "1"]) {
    assert.equal(isValidWager(invalid), false);
  }
});
