const { randomInt } = require("node:crypto");
const { roundCoins } = require("./money");
const { HttpError } = require("./http-error");
const { WAGER_ERROR_MESSAGE, isValidWager } = require("./game-rules");

const SUITS = ["♠", "♥", "♦", "♣"];
const DECK_COUNT = 6;

function shuffle(cards) {
  for (let index = cards.length - 1; index > 0; index -= 1) {
    const swap = randomInt(0, index + 1);
    [cards[index], cards[swap]] = [cards[swap], cards[index]];
  }
  return cards;
}

function createShoe() {
  const cards = [];
  for (let deck = 0; deck < DECK_COUNT; deck += 1) {
    for (const suit of SUITS) {
      for (let rank = 1; rank <= 13; rank += 1) cards.push({ rank, suit });
    }
  }
  return shuffle(cards);
}

function scoreHand(cards) {
  let score = cards.reduce((total, card) => total + (card.rank === 1 ? 11 : Math.min(card.rank, 10)), 0);
  let aces = cards.filter((card) => card.rank === 1).length;
  while (score > 21 && aces > 0) {
    score -= 10;
    aces -= 1;
  }
  return { score, soft: aces > 0 };
}

function isNatural(cards) {
  return cards.length === 2 && scoreHand(cards).score === 21;
}

function draw(round) {
  const card = round.shoe.pop();
  if (!card) throw new Error("В колоде закончились карты.");
  return card;
}

function payoutForResult(round, result) {
  if (result === "blackjack") return roundCoins(round.wager * 2.5);
  if (result === "win") return round.wager * 2;
  if (result === "push") return round.wager;
  return 0;
}

function finish(round, result) {
  round.status = "settled";
  round.result = result;
  round.payout = payoutForResult(round, result);
  return { result, payout: round.payout };
}

function startRound(wager) {
  if (!isValidWager(wager)) throw new HttpError(400, WAGER_ERROR_MESSAGE);
  const round = {
    wager,
    shoe: createShoe(),
    playerCards: [],
    dealerCards: [],
    status: "active",
  };
  round.playerCards.push(draw(round), draw(round));
  round.dealerCards.push(draw(round), draw(round));

  const playerNatural = isNatural(round.playerCards);
  const dealerNatural = isNatural(round.dealerCards);
  if (playerNatural && dealerNatural) finish(round, "push");
  else if (playerNatural) finish(round, "blackjack");
  else if (dealerNatural) finish(round, "dealer_blackjack");
  return round;
}

function hit(round) {
  if (!round || round.status !== "active") throw new HttpError(409, "Нет активной раздачи в блэкджеке.");
  round.playerCards.push(draw(round));
  if (scoreHand(round.playerCards).score > 21) return finish(round, "bust");
  return { result: "hit", payout: 0 };
}

function stand(round) {
  if (!round || round.status !== "active") throw new HttpError(409, "Нет активной раздачи в блэкджеке.");
  let dealerScore = scoreHand(round.dealerCards);
  while (dealerScore.score < 17) {
    round.dealerCards.push(draw(round));
    dealerScore = scoreHand(round.dealerCards);
  }
  const player = scoreHand(round.playerCards).score;
  if (dealerScore.score > 21 || player > dealerScore.score) return finish(round, "win");
  if (player === dealerScore.score) return finish(round, "push");
  return finish(round, "dealer_win");
}

function publicRound(round) {
  if (!round) return null;
  const settled = round.status === "settled";
  const dealerCards = settled ? round.dealerCards : [round.dealerCards[0]];
  return {
    wager: round.wager,
    playerCards: round.playerCards.map((card) => ({ ...card })),
    player: scoreHand(round.playerCards),
    dealerCards: dealerCards.map((card) => ({ ...card })),
    dealer: settled ? scoreHand(round.dealerCards) : { ...scoreHand(dealerCards), hidden: true },
    status: round.status,
    ...(settled ? { result: round.result, payout: round.payout } : {}),
  };
}

function messageFor(result) {
  return ({
    hit: "Карта получена. Твой ход: взять ещё или остановиться.",
    blackjack: "Блэкджек! Выплата 3:2.",
    dealer_blackjack: "У дилера блэкджек.",
    bust: "Перебор — больше 21. Раунд проигран.",
    win: "Ты выиграл против дилера.",
    dealer_win: "В этот раз выиграл дилер.",
    push: "Ничья — ставка возвращена.",
  })[result] || "Раздача завершена.";
}

module.exports = { DECK_COUNT, scoreHand, isNatural, startRound, hit, stand, publicRound, messageFor };
