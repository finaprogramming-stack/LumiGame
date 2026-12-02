const assert = require("node:assert/strict");
const test = require("node:test");
const { isValidCoinBalance, roundCoins } = require("../lib/money");

test("coin amounts round to cents with ties rounded upward", () => {
  assert.equal(roundCoins(1.004), 1);
  assert.equal(roundCoins(1.005), 1.01);
  assert.equal(roundCoins(10.125), 10.13);
  assert.equal(roundCoins(0.004), 0);
});

test("balances must be nonnegative, cent-precise, and safe to store", () => {
  for (const balance of [0, 0.01, 0.29, 500, Number.MAX_SAFE_INTEGER / 100]) {
    assert.equal(isValidCoinBalance(balance), true, String(balance));
  }
  for (const balance of [-0.01, 0.001, NaN, Infinity, Number.MAX_SAFE_INTEGER / 100 + 1]) {
    assert.equal(isValidCoinBalance(balance), false, String(balance));
  }
});

test("rounding rejects negative and unsafe amounts", () => {
  assert.throws(() => roundCoins(-1), /finite, nonnegative/);
  assert.throws(() => roundCoins(Infinity), /finite, nonnegative/);
  assert.throws(() => roundCoins(Number.MAX_SAFE_INTEGER / 100 + 1), /safe cent precision/);
});
