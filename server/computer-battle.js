const { randomInt, randomUUID } = require("node:crypto");
const { createMatch, playMatchCards, cannotCatchUp } = require("../game");

function createComputerBattles(store, chooseIndex = randomInt) {
  const battles = new Map();

  function hands(match) {
    const { emperorHand, slaveHand } = match.round;
    return match.emperorPlayer === "player1"
      ? [emperorHand, slaveHand] : [slaveHand, emperorHand];
  }

  function computerChoice(match) {
    const hand = hands(match)[1];
    return hand[chooseIndex(hand.length)];
  }

  function computerStarts(match) {
    return (match.round.firstSide === "emperor") !== (match.emperorPlayer === "player1");
  }

  function snapshot(battle) {
    const { match, id, turn, history } = battle;
    return {
      id, turn, reveal: history.at(-1) ?? null, history: [...history],
      hand: match.finished ? [] : hands(match)[0],
      role: match.emperorPlayer === "player1" ? "emperor" : "slave",
      first: computerStarts(match) ? "computer" : "you",
      round: match.roundNumber,
      cannotCatchUp: cannotCatchUp(match, "player1"),
      scores: match.scores,
      finished: match.finished,
      winner: match.winner
    };
  }

  function start(playerId) {
    const existing = battles.get(playerId);
    if (existing && !existing.match.finished) return snapshot(existing);
    const match = createMatch();
    const battle = {
      id: randomUUID(), turn: 0, history: [], match,
      committed: computerStarts(match) ? computerChoice(match) : null
    };
    battles.set(playerId, battle);
    return snapshot(battle);
  }

  function play(playerId, { id, turn, card }) {
    const battle = battles.get(playerId);
    if (!battle || battle.id !== id) return { error: "Start a computer match first." };
    if (turn !== battle.turn || battle.match.finished) return snapshot(battle);
    if (!hands(battle.match)[0].includes(card)) return { error: "Choose a card from your hand." };

    const match = structuredClone(battle.match);
    const computer = battle.committed ?? computerChoice(match);
    const playerRole = match.emperorPlayer === "player1" ? "emperor" : "slave";
    const round = match.roundNumber;
    const side = playMatchCards(match, card, computer);
    const reveal = {
      round, you: card, computer,
      winner: side === "draw" ? "draw" : side === playerRole ? "you" : "computer"
    };

    // Save before publishing the final turn so a failed write can be retried.
    if (match.finished && match.winner === "player1") {
      store.recordWin(playerId, battle.id);
    }
    battle.match = match;
    battle.history.push(reveal);
    battle.turn++;
    battle.committed = !match.finished && computerStarts(match) ? computerChoice(match) : null;
    return snapshot(battle);
  }

  function active(playerId) {
    const battle = battles.get(playerId);
    return Boolean(battle && !battle.match.finished);
  }

  function leave(playerId) {
    battles.delete(playerId);
  }

  return { start, play, active, leave };
}

module.exports = { createComputerBattles };
