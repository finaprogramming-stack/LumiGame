const MIN_ROWS = 6;
const MAX_ROWS = 16;
const HOUSE_RETURN = 0.9645;

function validateRows(rows) {
  if (!Number.isInteger(rows) || rows < MIN_ROWS || rows > MAX_ROWS) {
    throw new RangeError(`Количество рядов Plinko должно быть от ${MIN_ROWS} до ${MAX_ROWS}.`);
  }
}

function combinations(n, k) {
  if (k < 0 || k > n) return 0;
  let result = 1;
  for (let index = 1; index <= Math.min(k, n - k); index += 1) {
    result = result * (n - index + 1) / index;
  }
  return result;
}

function multipliersFor(rows) {
  validateRows(rows);
  const raw = Array.from({ length: rows + 1 }, (_, bucket) => 2 ** Math.abs(bucket - rows / 2));
  const expectedRaw = raw.reduce((total, value, bucket) => total + combinations(rows, bucket) * value, 0) / 2 ** rows;
  const scale = HOUSE_RETURN / expectedRaw;
  return raw.map((value) => Math.floor(value * scale * 100) / 100);
}

module.exports = { MIN_ROWS, MAX_ROWS, HOUSE_RETURN, multipliersFor };
