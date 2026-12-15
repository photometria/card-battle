const http = require("node:http");
const path = require("node:path");
const { readFile } = require("node:fs/promises");
const { randomBytes, randomUUID, scrypt, timingSafeEqual } = require("node:crypto");
const { promisify } = require("node:util");
const { createProgressionStore, CATALOG } = require("./progression");
const { createLobby } = require("./lobby");
const { createComputerBattles } = require("./computer-battle");

const deriveKey = promisify(scrypt);
const sessionLength = 8 * 60 * 60;
const cardBacks = ["navy", "copper"];
const publicFiles = new Map([
  ["GET /", ["index.html", "text/html"]],
  ["GET /app.js", ["app.js", "text/javascript"]],
  ["GET /style.css", ["style.css", "text/css"]]
]);

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function readBody(request) {
  if (request.headers["content-type"]?.split(";")[0] !== "application/json") {
    throw new RequestError(415, "Send application/json.");
  }

  let size = 0;
  const chunks = [];
  for await (const chunk of request) {
    size += chunk.length;
    if (size <= 4096) chunks.push(chunk);
  }
  if (size > 4096) throw new RequestError(413, "Request is too large.");

  try {
    const body = JSON.parse(Buffer.concat(chunks));
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error();
    return body;
  } catch {
    throw new RequestError(400, "Send a JSON object.");
  }
}

function send(response, status, body) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  response.end(JSON.stringify(body));
}

function createServer(store, { secureCookies = false } = {}) {
  const sessions = new Map();
  const lobby = createLobby({ recordWin: store.recordWin });
  const computerBattles = createComputerBattles(store);
  const cookieOptions = "; Path=/; HttpOnly; SameSite=Strict" +
    (secureCookies ? "; Secure" : "");
  let pendingHashes = 0;

  async function hashPassword(password, salt) {
    if (pendingHashes >= 4) throw new RequestError(503, "Try again shortly.");
    pendingHashes++;
    try {
      return await deriveKey(password, salt, 64, {
        N: 2 ** 17, r: 8, p: 1, maxmem: 160 * 1024 * 1024
      });
    } finally {
      pendingHashes--;
    }
  }

  return http.createServer(async (request, response) => {
    const route = request.method + " " + request.url.split("?")[0];
    const token = request.headers.cookie?.match(/(?:^|;\s*)card_session=([a-f0-9]{64})(?:;|$)/)?.[1];
    const now = Date.now();
    for (const [key, session] of sessions) {
      if (session.expires <= now) sessions.delete(key);
    }

    try {
      const asset = publicFiles.get(route);
      if (asset) {
        const [filename, contentType] = asset;
        const contents = await readFile(path.join(__dirname, "..", "public", filename));
        response.writeHead(200, { "Content-Type": contentType + "; charset=utf-8" });
        return response.end(contents);
      }

      if (route === "POST /api/signup" || route === "POST /api/login") {
        const signup = route === "POST /api/signup";
        const { username, password, cardBack } = await readBody(request);
        if (typeof username !== "string" || typeof password !== "string" ||
            !/^[A-Za-z0-9_-]{1,32}$/.test(username.trim()) ||
            password.length < 1 || password.length > 128) {
          throw new RequestError(400, "Enter a valid username and password.");
        }

        let player;
        if (signup) {
          if (!cardBacks.includes(cardBack)) throw new RequestError(400, "Choose a starter card back.");
          const salt = randomBytes(16).toString("hex");
          const hash = await hashPassword(password, salt);
          try {
            player = store.createPlayer(randomUUID(), username, cardBack, {
              salt, hash: hash.toString("hex")
            });
          } catch (error) {
            if (error.message === "Player already exists.") {
              throw new RequestError(409, "Username is already taken.");
            }
            throw error;
          }
        } else {
          const login = store.findLogin(username);
          const hash = await hashPassword(password, login?.salt ?? "0".repeat(32));
          if (!login || !timingSafeEqual(hash, Buffer.from(login.hash, "hex"))) {
            throw new RequestError(401, "Incorrect username or password.");
          }
          player = store.getPlayer(login.id);
        }

        sessions.delete(token);
        const newToken = randomBytes(32).toString("hex");
        sessions.set(newToken, { playerId: player.id, expires: Date.now() + sessionLength * 1000 });
        response.setHeader("Set-Cookie", "card_session=" + newToken + cookieOptions +
          "; Max-Age=" + sessionLength);
        return send(response, signup ? 201 : 200, player);
      }

      const session = sessions.get(token);
      if (!session) throw new RequestError(401, "Please sign in.");
      const { playerId } = session;

      if (route === "POST /api/logout") {
        store.savePlayer(playerId);
        lobby.leave(playerId);
        computerBattles.leave(playerId);
        sessions.delete(token);
        response.setHeader("Set-Cookie", "card_session=" + cookieOptions + "; Max-Age=0");
        return send(response, 200, { signedOut: true });
      }
      if (route === "POST /api/computer/start") {
        if (lobby.status(playerId).room) throw new RequestError(409, "Leave your live room first.");
        return send(response, 200, computerBattles.start(playerId));
      }
      if (route === "POST /api/computer/leave") {
        computerBattles.leave(playerId);
        return send(response, 200, { left: true });
      }
      if (route === "POST /api/computer/play") {
        const move = await readBody(request);
        if (sessions.get(token) !== session) throw new RequestError(401, "Please sign in.");
        if (typeof move.id !== "string" || !Number.isInteger(move.turn) ||
            move.turn < 0 || typeof move.card !== "string") {
          throw new RequestError(400, "Select a card to play.");
        }
        const result = computerBattles.play(playerId, move);
        if (result.error) throw new RequestError(409, result.error);
        return send(response, 200, result);
      }
      if (route === "GET /api/lobby") return send(response, 200, lobby.status(playerId));
      if (route === "POST /api/lobby/ready") {
        const { code, ready } = await readBody(request);
        if (typeof code !== "string" || !/^[A-F0-9]{8}$/.test(code) || typeof ready !== "boolean") {
          throw new RequestError(400, "Send the room code and a ready choice.");
        }
        if (sessions.get(token) !== session) throw new RequestError(401, "Please sign in.");
        const result = lobby.setReady(playerId, code, ready);
        if (result.error) throw new RequestError(409, result.error);
        return send(response, 200, result);
      }
      if (route === "POST /api/lobby/start" || route === "POST /api/lobby/play") {
        const body = await readBody(request);
        if (sessions.get(token) !== session) throw new RequestError(401, "Please sign in.");
        let result;
        if (route.endsWith("/start")) {
          if (typeof body.code !== "string") throw new RequestError(400, "A room code is required.");
          result = lobby.start(playerId, body.code);
        } else {
          if (typeof body.id !== "string" || !Number.isInteger(body.turn) ||
              body.turn < 0 || typeof body.card !== "string") {
            throw new RequestError(400, "Select a card to play.");
          }
          result = lobby.move(playerId, body);
        }
        if (result.error) throw new RequestError(409, result.error);
        return send(response, 200, result);
      }
      if (route === "POST /api/lobby/leave") return send(response, 200, lobby.leave(playerId));
      if (route === "POST /api/lobby/create" || route === "POST /api/lobby/join") {
        let code;
        if (route.endsWith("/join")) {
          const body = await readBody(request);
          if (typeof body.code !== "string" || !/^[A-F0-9]{8}$/i.test(body.code.trim())) {
            throw new RequestError(400, "Enter an eight-character room code.");
          }
          code = body.code.trim().toUpperCase();
        }
        if (sessions.get(token) !== session) throw new RequestError(401, "Please sign in.");
        if (computerBattles.active(playerId)) throw new RequestError(409, "Leave your computer match first.");
        const result = lobby.enter(store.getPlayer(playerId), code);
        if (result.error) throw new RequestError(409, result.error);
        return send(response, 200, result);
      }
      if (route === "GET /api/account") return send(response, 200, store.getPlayer(playerId));
      if (route === "GET /api/leaderboard") return send(response, 200, store.getLeaderboard());
      if (route === "GET /api/store") {
        return send(response, 200, { balance: store.getPlayer(playerId).balance, items: CATALOG });
      }
      if (route === "POST /api/purchase" || route === "POST /api/cosmetic") {
        const { itemId, enabled } = await readBody(request);
        let player;
        try {
          player = route === "POST /api/purchase"
            ? store.buyItem(playerId, itemId)
            : store.setCosmetic(playerId, itemId, enabled);
        } catch (error) {
          if (["Store item not found.", "You already own this item.", "Insufficient credits.",
            "Use an on or off setting.", "You do not own this item."].includes(error.message)) {
            throw new RequestError(400, error.message);
          }
          throw error;
        }
        return send(response, 200, player);
      }

      throw new RequestError(404, "Route not found.");
    } catch (error) {
      if (error instanceof RequestError) return send(response, error.status, { error: error.message });
      console.error(error);
      return send(response, 500, { error: "The server could not complete the request." });
    }
  });
}

if (require.main === module) {
  const store = createProgressionStore(path.join(__dirname, "data", "progression.json"));
  const port = Number(process.env.PORT || 3000);
  createServer(store, { secureCookies: process.env.NODE_ENV === "production" }).listen(port, "0.0.0.0", () => {
    console.log("Card Battle API listening on port " + port);
  });
}

module.exports = { createServer };
