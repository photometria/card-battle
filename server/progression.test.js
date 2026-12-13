const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");
const { createProgressionStore } = require("./progression");

test("wins, purchases, cosmetics, and ranks survive reopening the store", t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "card-progression-"));
  t.after(() => {
    for (const file of fs.readdirSync(directory)) {
      fs.unlinkSync(path.join(directory, file));
    }
    fs.rmdirSync(directory);
  });

  const filename = path.join(directory, "progression.json");
  const store = createProgressionStore(filename);

  store.createPlayer("p1", "Ada", "navy");
  store.createPlayer("p2", "Robin", "copper");
  assert.throws(() => store.createPlayer("p3", "ADA", "navy"), /already exists/);
  assert.throws(() => store.buyItem("p2", "foil-back"), /Insufficient/);
  assert.throws(() => store.setCosmetic("p2", "foil-back", true), /do not own/);

  store.recordWin("p2", "match-1");
  assert.equal(store.recordWin("p2", "match-1").balance, 10);
  assert.throws(() => store.recordWin("p1", "match-1"), /different winner/);
  store.recordWin("p2", "match-2");
  assert.equal(store.buyItem("p2", "foil-back").balance, 0);
  assert.throws(() => store.buyItem("p2", "foil-back"), /already own/);
  store.setCosmetic("p2", "foil-back", true);

  const reopened = createProgressionStore(filename);
  assert.deepEqual(reopened.getPlayer("p2"), {
    id: "p2",
    username: "Robin",
    cardBack: "copper",
    wins: 2,
    balance: 0,
    inventory: [{ id: "foil-back", enabled: true }],
    rank: 1
  });
  assert.deepEqual(reopened.getLeaderboard(), [
    { rank: 1, username: "Robin", wins: 2 },
    { rank: 2, username: "Ada", wins: 0 }
  ]);
  assert.equal(reopened.recordWin("p2", "match-1").wins, 2);
  reopened.setCosmetic("p2", "foil-back", false);
  assert.equal(store.getPlayer("p2").inventory[0].enabled, false);
});
