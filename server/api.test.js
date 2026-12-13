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

  assert.equal((await request("logout", { method: "POST", cookie: firstCookie })).status, 200);
  assert.equal((await request("account", { cookie: firstCookie })).status, 401);
  assert.equal((await request("login", { body: { username: "Ada", password: "wrong" } })).status, 401);
  const login = await request("login", {
    body: { username: "ada", password: "test-only-passphrase" }
  });
  assert.equal(login.status, 200);
  const saved = await login.json();
  assert.equal(saved.wins, 2);
  assert.deepEqual(saved.inventory, [{ id: "foil-back", enabled: true }]);
});
