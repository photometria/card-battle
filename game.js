const beats = {
  emperor: "citizen",
  citizen: "slave",
  slave: "emperor"
};

const MATCH_ROUNDS = 12;
const ROUNDS_PER_SIDE = 3;
const ROUND_POINTS = { emperor: 1, slave: 5 };

function cannotCatchUp(match, player) {
  if (match.finished) return false;
  const opponent = player === "player1" ? "player2" : "player1";
  let bestScore = match.scores[player];
  let isEmperor = match.emperorPlayer === player;
  for (let round = match.roundNumber; round <= MATCH_ROUNDS; round++) {
    bestScore += isEmperor ? ROUND_POINTS.emperor : ROUND_POINTS.slave;
    if (round % ROUNDS_PER_SIDE === 0) isEmperor = !isEmperor;
  }
  return bestScore < match.scores[opponent];
}

function resolveCards(firstCard, secondCard) {
  if (firstCard === secondCard) {
    return "draw";
  }

  if (beats[firstCard] === secondCard) {
    return firstCard;
  }

  return secondCard;
}

function createRound(firstSide = "emperor") {
  return {
    emperorHand: ["citizen", "citizen", "citizen", "citizen", "emperor"],
    slaveHand: ["citizen", "citizen", "citizen", "citizen", "slave"],
    firstSide,
    finished: false
  };
}

function playCards(round, emperorCard, slaveCard) {
  if (round.finished) {
    throw new Error("This round is already over.");
  }

  const emperorIndex = round.emperorHand.indexOf(emperorCard);
  const slaveIndex = round.slaveHand.indexOf(slaveCard);

  if (emperorIndex === -1 || slaveIndex === -1) {
    throw new Error("Both cards must be in the players' hands.");
  }

  round.emperorHand.splice(emperorIndex, 1);
  round.slaveHand.splice(slaveIndex, 1);

  const winningCard = resolveCards(emperorCard, slaveCard);
  if (winningCard === "draw") {
    round.firstSide = round.firstSide === "emperor" ? "slave" : "emperor";
    return "draw";
  }

  round.finished = true;
  return winningCard === emperorCard ? "emperor" : "slave";
}

function createMatch() {
  return {
    roundNumber: 1,
    emperorPlayer: "player1",
    scores: { player1: 0, player2: 0 },
    round: createRound("emperor"),
    finished: false,
    winner: null
  };
}

function playMatchCards(match, player1Card, player2Card) {
  if (match.finished) {
    throw new Error("This match is already over.");
  }

  const player1IsEmperor = match.emperorPlayer === "player1";
  const slavePlayer = player1IsEmperor ? "player2" : "player1";
  const emperorCard = player1IsEmperor ? player1Card : player2Card;
  const slaveCard = player1IsEmperor ? player2Card : player1Card;

  const winningSide = playCards(match.round, emperorCard, slaveCard);

  if (!match.round.finished) {
    return winningSide;
  }

  if (winningSide === "emperor") {
    match.scores[match.emperorPlayer] += ROUND_POINTS.emperor;
  } else if (winningSide === "slave") {
    match.scores[slavePlayer] += ROUND_POINTS.slave;
  }

  if (match.roundNumber === MATCH_ROUNDS) {
    match.finished = true;

    const { player1, player2 } = match.scores;
    if (player1 === player2) {
      match.winner = "draw";
    } else {
      match.winner = player1 > player2 ? "player1" : "player2";
    }

    return winningSide;
  }

  // Swap roles after rounds 3, 6, and 9.
  if (match.roundNumber % ROUNDS_PER_SIDE === 0) {
    match.emperorPlayer = slavePlayer;
  }

  match.roundNumber++;

  // Each group of three starts Emperor, Slave, Emperor.
  const firstSide = match.roundNumber % 3 === 2 ? "slave" : "emperor";
  match.round = createRound(firstSide);

  return winningSide;
}

module.exports = { createMatch, playMatchCards, cannotCatchUp };
