const assert = require("node:assert/strict");
const { test } = require("node:test");
const { createComputerBattles } = require("./computer-battle");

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
    assert.equal(battles.play("ada", move).turn, battle.turn);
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
