const beats = {
  emperor: "citizen",
  citizen: "slave",
  slave: "emperor"
};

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
    plays: 0,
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
  round.plays++;

  const winningCard = resolveCards(emperorCard, slaveCard);
  if (winningCard === "draw") {
    round.finished = round.plays === 3;

    if (!round.finished) {
      round.firstSide = round.firstSide === "emperor" ? "slave" : "emperor";
    }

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
    match.scores[match.emperorPlayer] += 1;
  } else if (winningSide === "slave") {
    match.scores[slavePlayer] += 5;
  }

  if (match.roundNumber === 12) {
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
  if (match.roundNumber % 3 === 0) {
    match.emperorPlayer = slavePlayer;
  }

  match.roundNumber++;

  // Each group of three starts Emperor, Slave, Emperor.
  const firstSide = match.roundNumber % 3 === 2 ? "slave" : "emperor";
  match.round = createRound(firstSide);

  return winningSide;
}

module.exports = { createMatch, playMatchCards };
