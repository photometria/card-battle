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
