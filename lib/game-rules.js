const MIN_WAGER = 1;
const MAX_PAYOUT_MULTIPLIER = 250;
const MAX_WAGER = Math.floor(Number.MAX_SAFE_INTEGER / (100 * MAX_PAYOUT_MULTIPLIER));
const STARTING_COINS = 500;
const WAGER_ERROR_MESSAGE = `Ставка должна быть целым числом от ${MIN_WAGER} до ${MAX_WAGER.toLocaleString("ru-RU")} монет.`;

function isValidWager(value) {
  return Number.isSafeInteger(value) && value >= MIN_WAGER && value <= MAX_WAGER;
}

module.exports = {
  MIN_WAGER,
  MAX_PAYOUT_MULTIPLIER,
  MAX_WAGER,
  STARTING_COINS,
  WAGER_ERROR_MESSAGE,
  isValidWager,
};
