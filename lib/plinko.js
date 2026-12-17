const MIN_ROWS = 6;
const MAX_ROWS = 16;
const HOUSE_RETURN = 0.99;
/* Доля шариков, попадающих в «джекпотные» корзины — крайние, с максимальным
   множителем. Держим её в коридоре 5–10% при любом числе рядов, чтобы крупные
   иксы выпадали заметно чаще чистого биномиального хвоста. */
const JACKPOT_CHANCE = 0.075;
const JACKPOT_CHANCE_MIN = 0.05;
const JACKPOT_CHANCE_MAX = 0.1;
const BUCKET_ROLL_RANGE = 1_000_000;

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

/* Распределение корзин: суммарно JACKPOT_CHANCE уходит на два крайних
   «джекпотных» жёлоба, остаток (1 - JACKPOT_CHANCE) распределяется между
   внутренними корзинами по биномиальным весам. Так воронка сохраняет
   естественную форму, а частота больших иксов не зависит от числа рядов. */
function bucketProbabilities(rows) {
  validateRows(rows);
  const total = 2 ** rows;
  const edgeBinomialShare = 2 / total;
  const innerScale = (1 - JACKPOT_CHANCE) / (1 - edgeBinomialShare);
  return Array.from({ length: rows + 1 }, (_, bucket) => (
    bucket === 0 || bucket === rows
      ? JACKPOT_CHANCE / 2
      : combinations(rows, bucket) / total * innerScale
  ));
}

/* Детерминированный выбор корзины по целому броску из [0, BUCKET_ROLL_RANGE). */
function bucketForRoll(rows, roll) {
  if (!Number.isInteger(roll) || roll < 0 || roll >= BUCKET_ROLL_RANGE) {
    throw new RangeError(`Бросок корзины Plinko должен быть целым числом от 0 до ${BUCKET_ROLL_RANGE - 1}.`);
  }
  const probabilities = bucketProbabilities(rows);
  const point = roll / BUCKET_ROLL_RANGE;
  let cumulative = 0;
  for (let bucket = 0; bucket < probabilities.length; bucket += 1) {
    cumulative += probabilities[bucket];
    if (point < cumulative) return bucket;
  }
  return probabilities.length - 1;
}

/* Округление вниз до тысячных: на центре доски коэффициент около 0,28,
   и шаг в 0,01 съедал бы до 4% возврата на самой частой корзине. */
function multipliersFor(rows) {
  validateRows(rows);
  const probabilities = bucketProbabilities(rows);
  const raw = Array.from({ length: rows + 1 }, (_, bucket) => 2 ** Math.abs(bucket - rows / 2));
  const expectedRaw = raw.reduce((total, value, bucket) => total + probabilities[bucket] * value, 0);
  const scale = (HOUSE_RETURN - 1e-9) / expectedRaw;
  return raw.map((value) => Math.floor(value * scale * 1000) / 1000);
}

module.exports = {
  MIN_ROWS,
  MAX_ROWS,
  HOUSE_RETURN,
  JACKPOT_CHANCE,
  JACKPOT_CHANCE_MIN,
  JACKPOT_CHANCE_MAX,
  BUCKET_ROLL_RANGE,
  bucketProbabilities,
  bucketForRoll,
  multipliersFor,
};
