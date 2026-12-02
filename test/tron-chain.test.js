const assert = require("node:assert/strict");
const test = require("node:test");
const tronChain = require("../lib/tron-chain");

const validTronAddress = "TXLAQ63Xg1NAzckPwKHvzw7CSEmLMEqcdj";

test("validates Base58Check TRON addresses", () => {
  assert.equal(tronChain.isValidTronAddress(validTronAddress), true);
  assert.equal(tronChain.isValidTronAddress(`${validTronAddress.slice(0, -1)}e`), false);
  assert.equal(tronChain.isValidTronAddress("0x1234"), false);
});

test("parses and formats USDT amounts without floating point conversion", () => {
  const amount = tronChain.parseUsdtMicro("12.345678");
  assert.equal(amount, 12_345_678n);
  assert.equal(tronChain.formatUsdtMicro(amount), "12.345678");
  assert.throws(() => tronChain.parseUsdtMicro("1.1234567"), (error) => error.status === 400 && /точностью/.test(error.message));
  assert.throws(() => tronChain.parseUsdtMicro("0.5", { minimumMicro: 1_000_000n }), (error) => error.status === 400 && /не превышать/.test(error.message));
});

test("deposit quote uses a unique micro-USDT suffix", () => {
  let suffix = 1;
  const quote = tronChain.createDepositQuote(10_000_000n, ["10000001"], () => suffix++);
  assert.equal(quote, 10_000_002n);
  assert.equal(tronChain.formatUsdtMicro(quote), "10.000002");
});

test("normalizes only incoming transfers from the configured USDT contract", () => {
  const record = {
    type: "Transfer",
    from: validTronAddress,
    to: validTronAddress,
    transaction_id: "a".repeat(64),
    block_timestamp: 1_700_000_000_000,
    value: "5000000",
    token_info: { address: validTronAddress, symbol: "USDT", decimals: 6 },
  };
  assert.equal(
    tronChain.normalizeTransfer(record, validTronAddress, validTronAddress).amountMicro,
    5_000_000n,
  );
  assert.equal(
    tronChain.normalizeTransfer({ ...record, token_info: { ...record.token_info, symbol: "OTHER" } }, validTronAddress, validTronAddress),
    null,
  );
  assert.equal(
    tronChain.normalizeTransfer({ ...record, to: "wrong" }, validTronAddress, validTronAddress),
    null,
  );
});
