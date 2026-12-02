const MIN_BOARD_SIZE = 12;
const MAX_BOARD_SIZE = 24;
const MIN_PICK_COUNT = 1;
const MAX_PICK_COUNT = 5;
const DRAW_COUNT = 5;
const HOUSE_RETURN = 0.943;

function validateConfig(boardSize, pickCount) {
  if (!Number.isInteger(boardSize) || boardSize < MIN_BOARD_SIZE || boardSize > MAX_BOARD_SIZE) {
    throw new RangeError(`Размер поля Кено должен быть от ${MIN_BOARD_SIZE} до ${MAX_BOARD_SIZE}.`);
  }
  if (!Number.isInteger(pickCount) || pickCount < MIN_PICK_COUNT || pickCount > Math.min(MAX_PICK_COUNT, boardSize)) {
    throw new RangeError(`Можно выбрать от ${MIN_PICK_COUNT} до ${MAX_PICK_COUNT} чисел.`);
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

function hitProbability(boardSize, pickCount, hits) {
  const total = combinations(boardSize, DRAW_COUNT);
  return combinations(pickCount, hits) * combinations(boardSize - pickCount, DRAW_COUNT - hits) / total;
}

function multipliersFor(boardSize, pickCount) {
  validateConfig(boardSize, pickCount);
  const maxHits = Math.min(pickCount, DRAW_COUNT);
  const probabilities = Array.from({ length: maxHits + 1 }, (_, hits) => hitProbability(boardSize, pickCount, hits));
  const raw = probabilities.map((_, hits) => hits === 0 ? 0 : 2 ** (hits - 1));
  const rawReturn = probabilities.reduce((total, probability, hits) => total + probability * raw[hits], 0);
  const scale = HOUSE_RETURN / rawReturn;
  return raw.map((value) => Math.floor(value * scale * 100) / 100);
}

function multiplierFor(boardSize, pickCount, hits) {
  const multipliers = multipliersFor(boardSize, pickCount);
  if (!Number.isInteger(hits) || hits < 0 || hits >= multipliers.length) {
    throw new RangeError("Некорректное количество совпадений в Кено.");
  }
  return multipliers[hits];
}

module.exports = {
  MIN_BOARD_SIZE,
  MAX_BOARD_SIZE,
  MIN_PICK_COUNT,
  MAX_PICK_COUNT,
  DRAW_COUNT,
  HOUSE_RETURN,
  validateConfig,
  hitProbability,
  multipliersFor,
  multiplierFor,
};
