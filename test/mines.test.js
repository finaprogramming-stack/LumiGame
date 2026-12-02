const assert = require("node:assert/strict");
const test = require("node:test");
const mines = require("../lib/mines");

test("Mines start with a hidden, fixed board and validate the stake", () => {
  const round = mines.startRound(50, 5);
  assert.equal(round.status, "active");
  assert.equal(round.mineIndexes.length, 5);
  assert.equal(new Set(round.mineIndexes).size, 5);
  assert.equal(mines.publicRound(round).mineIndexes, undefined);
  assert.throws(() => mines.startRound(0, 5), /Ставка/);
  assert.equal(mines.startRound(1, 5).wager, 1);
  assert.throws(() => mines.startRound(50, 25), /1 до 24/);
});

test("Mines resolves safe clicks and cashout on the server", () => {
  const round = { ...mines.startRound(100, 3), mineIndexes: [0, 1, 2] };
  const reveal = mines.revealCell(round, 24);
  assert.equal(reveal.result, "safe");
  assert.equal(round.opened[0], 24);
  assert.ok(round.multiplier > 1);
  assert.throws(() => mines.revealCell(round, 24), /уже открыта/);

  const cashout = mines.cashOut(round);
  assert.equal(cashout.result, "cashed_out");
  assert.equal(cashout.payout, Math.round(100 * round.multiplier * 100) / 100);
  assert.throws(() => mines.revealCell(round, 23), /Нет активного раунда/);
});

test("a mine ends the round, exposes the final layout, and cannot pay out", () => {
  const round = { ...mines.startRound(100, 3), mineIndexes: [0, 1, 2] };
  const result = mines.revealCell(round, 1);
  assert.equal(result.result, "mine");
  assert.equal(result.payout, 0);
  assert.equal(round.status, "lost");
  assert.deepEqual(mines.publicRound(round, true).mineIndexes, [0, 1, 2]);
  assert.throws(() => mines.cashOut(round), /Нет активного раунда/);
});

test("Mines requires at least one safe click before cashout", () => {
  const round = mines.startRound(100, 7);
  assert.throws(() => mines.cashOut(round), /хотя бы одну безопасную клетку/);
});
