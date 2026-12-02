const MAX_SAFE_CENTS = BigInt(Number.MAX_SAFE_INTEGER);

function coinCents(value) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    throw new RangeError("Coin amounts must be finite, nonnegative numbers.");
  }

  const [mantissa, exponentText = "0"] = value.toString().toLowerCase().split("e");
  const exponent = Number(exponentText);
  const [whole, fraction = ""] = mantissa.split(".");
  const digits = `${whole}${fraction}`.replace(/^0+/, "") || "0";
  const shift = exponent - fraction.length + 2;
  let cents = BigInt(digits);

  if (shift >= 0) {
    cents *= 10n ** BigInt(shift);
  } else {
    const divisor = 10n ** BigInt(-shift);
    const quotient = cents / divisor;
    const remainder = cents % divisor;
    cents = quotient + (remainder * 2n >= divisor ? 1n : 0n);
  }

  if (cents > MAX_SAFE_CENTS) {
    throw new RangeError("Coin amount exceeds the safe cent precision limit.");
  }
  return cents;
}

function roundCoins(value) {
  return Number(coinCents(value)) / 100;
}

function isValidCoinBalance(value) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return false;
  try {
    return Number(coinCents(value)) / 100 === value;
  } catch {
    return false;
  }
}

module.exports = { isValidCoinBalance, roundCoins };
