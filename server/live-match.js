const { randomUUID } = require("node:crypto");
const { createMatch, playMatchCards, cannotCatchUp } = require("../game");

function createLiveMatch() {
  return { id: randomUUID(), match: createMatch(), turn: 0, locked: null, history: [] };
}

function emperorIndex(match) {
  return match.emperorPlayer === "player1" ? 0 : 1;
}

function firstIndex(match) {
  return match.round.firstSide === "emperor" ? emperorIndex(match) : 1 - emperorIndex(match);
}

function handFor(match, index) {
  return index === emperorIndex(match) ? match.round.emperorHand : match.round.slaveHand;
}

function snapshot(battle, index) {
  const { id, turn, match, locked } = battle;
  const points = [match.scores.player1, match.scores.player2];
  const other = 1 - index;
  const history = battle.history.map(reveal => ({
    round: reveal.round,
    you: reveal.cards[index],
    computer: reveal.cards[other],
    winner: reveal.winner === null ? "draw" : reveal.winner === index ? "you" : "opponent"
  }));
  const winner = match.winner === "draw" ? "draw" :
    match.winner === null ? null : match.winner === "player" + (index + 1) ? "player1" : "player2";
  const youLocked = locked?.index === index;
  const hand = match.finished ? [] : [...handFor(match, index)];
  if (youLocked) hand.splice(hand.indexOf(locked.card), 1);
  return {
    id, turn, round: match.roundNumber, finished: match.finished, winner,
    cannotCatchUp: cannotCatchUp(match, index === 0 ? "player1" : "player2"),
    role: index === emperorIndex(match) ? "emperor" : "slave",
    scores: { player1: points[index], player2: points[other] },
    first: firstIndex(match) === index ? "you" : "opponent",
    canPlay: !match.finished && (locked ? locked.index !== index : firstIndex(match) === index),
    youLocked,
    opponentLocked: locked !== null && locked.index !== index,
    hand,
    reveal: history.at(-1) ?? null,
    history
  };
}

function play(battle, index, move, reward) {
  if (move.id !== battle.id) return { error: "This match is no longer active." };
  const { match, locked } = battle;
  if (move.turn !== battle.turn || match.finished) return snapshot(battle, index);
  if ((locked ? 1 - locked.index : firstIndex(match)) !== index) {
    return { error: "Wait for the other player." };
  }
  if (!handFor(match, index).includes(move.card)) return { error: "Choose a card from your hand." };

  if (!locked) {
    battle.locked = { index, card: move.card };
  } else {
    const next = structuredClone(match);
    const cards = [];
    cards[index] = move.card;
    cards[locked.index] = locked.card;
    const winningSide = playMatchCards(next, ...cards);
    if (next.finished && next.winner !== "draw") {
      reward(next.winner === "player1" ? 0 : 1, battle.id);
    }
    const winner = winningSide === "draw" ? null :
      winningSide === "emperor" ? emperorIndex(match) : 1 - emperorIndex(match);
    battle.match = next;
    battle.locked = null;
    battle.history.push({ round: match.roundNumber, cards, winner });
  }
  battle.turn++;
  return snapshot(battle, index);
}

module.exports = { createLiveMatch, snapshot, play };
