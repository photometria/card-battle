const assert = require("node:assert/strict");
const { test } = require("node:test");
const { createComputerBattles } = require("./computer-battle");
const { createMatch, cannotCatchUp } = require("../game");

test("the catch-up notice accounts for future role swaps and allows a tie", () => {
  const match = createMatch();
  match.roundNumber = 9;
  match.scores.player2 = 16;
  assert.equal(cannotCatchUp(match, "player1"), false);
  match.scores.player2 = 17;
  assert.equal(cannotCatchUp(match, "player1"), true);
  assert.equal(cannotCatchUp(match, "player2"), false);
  match.finished = true;
  assert.equal(cannotCatchUp(match, "player1"), false);
});

test("a full computer match hides commitments and pays a win once", () => {
  const rewards = [];
  const battles = createComputerBattles({
    recordWin: (...args) => rewards.push(args)
  }, size => size - 1);
  let battle = battles.start("ada");
  assert.equal(battle.reveal, null);
  assert.equal(battle.committed, undefined);
  assert.equal(battles.start("ada").id, battle.id);
  assert.match(battles.play("other", { id: battle.id, turn: 0, card: "citizen" }).error, /Start/);
  assert.match(battles.play("ada", { id: battle.id, turn: 0, card: "unknown" }).error, /hand/);

  let move;
  for (let round = 1; round <= 12; round++) {
    assert.equal(battle.round, round);
    move = { id: battle.id, turn: battle.turn, card: battle.role === "emperor" ? "citizen" : "slave" };
    battle = battles.play("ada", move);
    assert.equal(battle.reveal.winner, "you");
    assert.equal(battle.history.length, round);
    const retried = battles.play("ada", move);
    assert.equal(retried.turn, battle.turn);
    assert.deepEqual(retried.history, battle.history);
  }
  assert.equal(battle.finished, true);
  assert.equal(battle.winner, "player1");
  assert.deepEqual(rewards, [["ada", battle.id]]);
  assert.equal(battles.active("ada"), false);
  assert.notEqual(battles.start("ada").id, battle.id);
  battles.leave("ada");
  assert.equal(battles.active("ada"), false);
});

test("a failed reward save leaves the last move retryable", () => {
  let attempts = 0;
  const battles = createComputerBattles({
    recordWin() {
      if (++attempts === 1) throw new Error("Write failed");
    }
  }, size => size - 1);

  let battle = battles.start("ada");
  for (let index = 0; index < 11; index++) {
    battle = battles.play("ada", {
      id: battle.id, turn: battle.turn, card: battle.role === "emperor" ? "citizen" : "slave"
    });
  }
  const move = { id: battle.id, turn: battle.turn, card: "slave" };
  assert.throws(() => battles.play("ada", move), /Write failed/);
  assert.equal(battles.active("ada"), true);
  assert.equal(battles.play("ada", move).winner, "player1");
  assert.equal(attempts, 2);
});

test("four draws keep both special cards for the deciding play", () => {
  const battles = createComputerBattles({}, () => 0);
  let battle = battles.start("ada");

  for (let draws = 1; draws <= 4; draws++) {
    battle = battles.play("ada", { id: battle.id, turn: battle.turn, card: "citizen" });
    assert.equal(battle.reveal.winner, "draw");
    assert.equal(battle.round, 1);
    assert.deepEqual(battle.history.map(reveal => reveal.round), Array(draws).fill(1));
    assert.equal(battle.hand.length, 5 - draws);
    assert.deepEqual(battle.scores, { player1: 0, player2: 0 });
  }

  assert.deepEqual(battle.hand, ["emperor"]);
  battle = battles.play("ada", { id: battle.id, turn: battle.turn, card: "emperor" });
  assert.equal(battle.reveal.computer, "slave");
  assert.equal(battle.reveal.winner, "computer");
  assert.deepEqual(battle.scores, { player1: 0, player2: 5 });
  assert.equal(battle.round, 2);
  assert.equal(battle.hand.length, 5);
});

