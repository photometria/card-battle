const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { once } = require("node:events");
const { test } = require("node:test");
const { createServer } = require("./api");
const { createProgressionStore } = require("./progression");

test("account sessions protect and restore progression", async t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "card-api-"));
  const file = path.join(directory, "data.json");
  const store = createProgressionStore(file);
  const server = createServer(store).listen(0, "127.0.0.1");
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    fs.unlinkSync(file);
    fs.rmdirSync(directory);
  });
  await once(server, "listening");
  const base = "http://127.0.0.1:" + server.address().port;

  function request(endpoint, { cookie, body, method } = {}) {
    const headers = {};
    if (cookie) headers.Cookie = cookie;
    if (body) headers["Content-Type"] = "application/json";
    return fetch(base + "/api/" + endpoint, {
      method: method || (body ? "POST" : "GET"),
      headers,
      body: body ? JSON.stringify(body) : undefined
    });
  }

  const page = await fetch(base);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /id="login-form"/);
  assert.equal((await fetch(base + "/app.js")).status, 200);
  assert.equal((await fetch(base + "/style.css")).status, 200);
  assert.notEqual((await fetch(base + "/server/data/progression.json")).status, 200);
  assert.equal((await request("account")).status, 401);
  const signup = await request("signup", {
    body: { username: "Ada", password: "test-only-passphrase", cardBack: "navy" }
  });
  assert.equal(signup.status, 201);
  const firstCookie = signup.headers.get("set-cookie").split(";")[0];
  const player = await signup.json();
  assert.equal(player.cardBack, "navy");
  assert.equal(player.credentials, undefined);
  assert.equal(fs.readFileSync(file, "utf8").includes("test-only-passphrase"), false);

  assert.equal((await request("purchase", {
    cookie: firstCookie, body: { itemId: "foil-back" }
  })).status, 400);
  store.recordWin(player.id, "match-one");
  store.recordWin(player.id, "match-two");
  const purchase = await request("purchase", {
    cookie: firstCookie, body: { itemId: "foil-back" }
  });
  assert.equal(purchase.status, 200);
  assert.equal((await purchase.json()).balance, 0);
  assert.equal((await request("cosmetic", {
    cookie: firstCookie, body: { itemId: "foil-back", enabled: true }
  })).status, 200);
  assert.deepEqual(await (await request("leaderboard", { cookie: firstCookie })).json(),
    [{ rank: 1, username: "Ada", wins: 2 }]);

  assert.equal((await request("lobby")).status, 401);
  const created = await request("lobby/create", { method: "POST", cookie: firstCookie });
  assert.equal(created.status, 200);
  const { room } = await created.json();
  const opponent = await request("signup", {
    body: { username: "Robin", password: "test-only-passphrase", cardBack: "copper" }
  });
  assert.equal(opponent.status, 201);
  const opponentCookie = opponent.headers.get("set-cookie").split(";")[0];
  const joined = await request("lobby/join", { cookie: opponentCookie, body: { code: room.code } });
  assert.deepEqual((await joined.json()).room.players, ["Ada", "Robin"]);
  assert.equal((await request("lobby/ready", {
    cookie: firstCookie, body: { code: room.code, ready: "yes" }
  })).status, 400);
  assert.equal((await request("lobby/ready", {
    cookie: firstCookie, body: { code: room.code === "00000000" ? "11111111" : "00000000", ready: true }
  })).status, 409);
  const ready = await request("lobby/ready", {
    cookie: firstCookie, body: { code: room.code, ready: true }
  });
  assert.equal(ready.status, 200);
  assert.deepEqual((await ready.json()).room.readyPlayers, ["Ada"]);
  const unready = await request("lobby/ready", {
    cookie: firstCookie, body: { code: room.code, ready: false }
  });
  assert.equal((await unready.json()).room.bothReady, false);

  const left = await request("lobby/leave", { method: "POST", cookie: opponentCookie });
  assert.equal(left.status, 200);
  const status = await request("lobby", { cookie: firstCookie });
  assert.deepEqual(await status.json(), { room: null, reason: "Robin left the lobby." });

  assert.equal((await request("computer/start", { method: "POST" })).status, 401);
  const computer = await request("computer/start", { method: "POST", cookie: firstCookie });
  assert.equal(computer.status, 200);
  const battle = await computer.json();
  const blockedRoom = await request("lobby/create", { method: "POST", cookie: firstCookie });
  assert.equal(blockedRoom.status, 409);
  const played = await request("computer/play", {
    cookie: firstCookie, body: { id: battle.id, turn: battle.turn, card: battle.hand[0] }
  });
  assert.equal(played.status, 200);
  assert.equal((await played.json()).reveal.you, battle.hand[0]);
  assert.equal((await request("computer/leave", { method: "POST", cookie: firstCookie })).status, 200);


  const listing = await request("store", { cookie: firstCookie });
  assert.deepEqual((await listing.json()).items.map(item => item.id), ["foil-back"]);
  assert.equal((await request("purchase", {
    cookie: firstCookie, body: { itemId: "glow-reveal" }
  })).status, 400);

  const liveRoom = await request("lobby/create", { method: "POST", cookie: firstCookie });
  const { room: { code } } = await liveRoom.json();
  assert.equal((await request("lobby/join", { cookie: opponentCookie, body: { code } })).status, 200);
  const readied = await Promise.all([firstCookie, opponentCookie].map(cookie =>
    request("lobby/ready", { cookie, body: { code, ready: true } })));
  for (const response of readied) assert.equal(response.status, 200);
  const readyRooms = await Promise.all(readied.map(response => response.json()));
  assert.equal(readyRooms.filter(({ room }) => room.battle).length, 1);
  const firstView = await request("lobby", { cookie: firstCookie });
  const { room: { battle: live } } = await firstView.json();
  const secondView = await request("lobby", { cookie: opponentCookie });
  const { room: { battle: opponentView } } = await secondView.json();
  assert.equal(opponentView.id, live.id);
  assert.equal(live.opponentBack, "copper");
  assert.equal(live.opponentFoil, false);
  assert.equal(opponentView.opponentBack, "navy");
  assert.equal(opponentView.opponentFoil, true);
  const lock = await request("lobby/play", {
    cookie: firstCookie, body: { id: live.id, turn: live.turn, card: live.hand[0] }
  });
  assert.equal(lock.status, 200);
  const waiting = await request("lobby", { cookie: opponentCookie });
  const { room: { battle: waitingBattle } } = await waiting.json();
  assert.equal(waitingBattle.opponentLocked, true);
  assert.equal(waitingBattle.reveal, null);
  assert.equal(waitingBattle.opponentBack, "navy");
  assert.equal(waitingBattle.opponentFoil, true);
  assert.equal(waitingBattle.locked, undefined);


  const blockedWrite = file + ".tmp";
  fs.mkdirSync(blockedWrite);
  const logError = t.mock.method(console, "error", () => {});
  try {
    const logout = await request("logout", { method: "POST", cookie: firstCookie });
    assert.equal(logout.status, 500);
    assert.equal(logout.headers.get("set-cookie"), null);
    assert.equal((await request("account", { cookie: firstCookie })).status, 200);
    const stillPlaying = await request("lobby", { cookie: opponentCookie });
    assert.equal((await stillPlaying.json()).room.battle.id, live.id);
    assert.equal((await (await request("account", { cookie: opponentCookie })).json()).wins, 0);
  } finally {
    logError.mock.restore();
    fs.rmdirSync(blockedWrite);
  }

  assert.equal((await request("logout", { method: "POST", cookie: firstCookie })).status, 200);
  assert.equal((await request("account", { cookie: firstCookie })).status, 401);
  await request("lobby", { cookie: opponentCookie });
  const survivor = await request("account", { cookie: opponentCookie });
  assert.equal((await survivor.json()).wins, 1);
  assert.equal((await request("login", { body: { username: "Ada", password: "wrong" } })).status, 401);
  const login = await request("login", {
    body: { username: "ada", password: "test-only-passphrase" }
  });
  assert.equal(login.status, 200);
  const saved = await login.json();
  assert.equal(saved.wins, 2);
  assert.deepEqual(saved.inventory, [{ id: "foil-back", enabled: true }]);
});
