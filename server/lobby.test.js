const assert = require("node:assert/strict");
const { test } = require("node:test");
const { createLobby } = require("./lobby");

const ada = { id: "a", username: "Ada" };
const robin = { id: "b", username: "Robin" };
const sam = { id: "c", username: "Sam" };

test("invite rooms accept two distinct players and close on explicit exit", () => {
  const lobby = createLobby();
  const { room: { code } } = lobby.enter(ada);
  assert.match(code, /^[A-F0-9]{8}$/);
  assert.match(lobby.enter(ada).error, /current room/);
  assert.match(lobby.enter(robin, "BAD").error, /not found/);
  assert.deepEqual(lobby.enter(robin, code).room.players, ["Ada", "Robin"]);
  assert.match(lobby.enter(sam, code).error, /full/);
  assert.deepEqual(lobby.leave(robin.id), { room: null });
  assert.deepEqual(lobby.status(ada.id), { room: null, reason: "Robin left the lobby." });
  assert.ok(lobby.enter(ada).room);
});

test("a missed heartbeat closes the room as a disconnect", () => {
  let time = 0;
  const lobby = createLobby({ now: () => time, timeout: 20 });
  const { room: { code } } = lobby.enter(ada);
  lobby.enter(robin, code);
  time = 10;
  assert.ok(lobby.status(ada.id).room);
  time = 20;
  assert.deepEqual(lobby.status(ada.id), {
    room: null, reason: "Connection lost. Create or join another room."
  });
  assert.ok(lobby.enter(robin).room);
});


test("readiness requires two members and resets when a room closes", () => {
  const lobby = createLobby();
  const { room: { code } } = lobby.enter(ada);
  assert.match(lobby.setReady(ada.id, code, true).error, /second player/);
  lobby.enter(robin, code);
  assert.match(lobby.setReady(sam.id, code, true).error, /no longer active/);
  lobby.setReady(ada.id, code, true);
  assert.equal(lobby.status(robin.id).room.youReady, false);
  lobby.leave(robin.id);
  assert.match(lobby.setReady(ada.id, code, true).error, /no longer active/);
  assert.deepEqual(lobby.enter(ada).room.readyPlayers, []);
});


function readyRoom(lobby) {
  const { room: { code } } = lobby.enter(ada);
  lobby.enter(robin, code);
  assert.equal(lobby.setReady(ada.id, code, true).room.battle, null);
  const { room: { battle } } = lobby.setReady(robin.id, code, true);
  assert.equal(lobby.status(ada.id).room.battle.id, battle.id);
  assert.equal(lobby.setReady(robin.id, code, true).room.battle.id, battle.id);
  return battle;
}

test("live players see only their own cards before reveal and complete one rewarded match", () => {
  const rewards = [];
  const lobby = createLobby({ recordWin: (...args) => rewards.push(args) });
  const started = readyRoom(lobby);
  for (let round = 1; round <= 12; round++) {
    const a = lobby.status(ada.id).room.battle;
    const b = lobby.status(robin.id).room.battle;
    assert.equal(a.round, round);
    const adaCard = a.role === "emperor" ? "emperor" : "slave";
    const robinCard = b.role === "emperor" ? "emperor" : "citizen";
    const [first, second] = a.canPlay ? [ada, robin] : [robin, ada];
    const firstCard = first === ada ? adaCard : robinCard;
    const secondCard = second === ada ? adaCard : robinCard;
    assert.match(lobby.move(second.id, { id: a.id, turn: a.turn, card: secondCard }).error, /Wait/);
    const locked = lobby.move(first.id, { id: a.id, turn: a.turn, card: firstCard }).room.battle;
    const waiting = lobby.status(second.id).room.battle;
    const expectedHand = [...(first === ada ? a.hand : b.hand)];
    expectedHand.splice(expectedHand.indexOf(firstCard), 1);
    assert.deepEqual(locked.hand, expectedHand);
    assert.deepEqual(waiting.hand, (second === ada ? a : b).hand);
    assert.equal(waiting.opponentLocked, true);
    assert.equal(waiting.locked, undefined);
    assert.equal(waiting.history.length, round - 1);
    assert.deepEqual(waiting.reveal, second === ada ? a.reveal : b.reveal);
    const move = { id: a.id, turn: locked.turn, card: secondCard };
    const revealed = lobby.move(second.id, move).room.battle;
    assert.equal(revealed.reveal.you, secondCard);
    assert.equal(revealed.history.length, round);
    const firstView = lobby.status(first.id).room.battle;
    assert.equal(firstView.history.at(-1).you, firstCard);
    assert.equal(firstView.history.at(-1).computer, secondCard);
    assert.equal(lobby.move(second.id, move).room.battle.turn, revealed.turn);
  }
  assert.equal(lobby.status(ada.id).room.battle.winner, "player1");
  assert.equal(lobby.status(robin.id).room.battle.winner, "player2");
  lobby.leave(robin.id);
  assert.deepEqual(rewards, [[ada.id, started.id]]);
});

test("live forfeit rewards the opponent and heartbeat expiry rewards nobody", () => {
  let time = 0;
  const rewards = [];
  const lobby = createLobby({ now: () => time, timeout: 20, recordWin: (...args) => rewards.push(args) });
  const first = readyRoom(lobby);
  assert.equal(lobby.leave(ada.id).forfeited, true);
  assert.match(lobby.status(robin.id).reason, /forfeited/);
  assert.deepEqual(rewards, [[robin.id, first.id]]);
  readyRoom(lobby);
  time = 10;
  lobby.status(ada.id);
  time = 20;
  assert.match(lobby.status(ada.id).reason, /disrupted/);
  assert.equal(rewards.length, 1);
});

test("leaving a disconnected opponent does not credit them with a win", () => {
  let time = 0;
  const rewards = [];
  const lobby = createLobby({ now: () => time, timeout: 20, recordWin: (...args) => rewards.push(args) });
  readyRoom(lobby);
  time = 15;
  lobby.status(ada.id);
  lobby.leave(ada.id);
  time = 25;
  assert.match(lobby.status(robin.id).reason, /disrupted/);
  assert.deepEqual(rewards, []);
});
