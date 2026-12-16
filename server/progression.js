const fs = require("node:fs");
const path = require("node:path");

const WIN_REWARD = 10;
const CATALOG = Object.freeze([
  Object.freeze({ id: "foil-back", name: "Foil card back", price: 20 })
]);

function createProgressionStore(filePath) {
  const filename = path.resolve(filePath);

  function read() {
    let contents;
    try {
      contents = fs.readFileSync(filename, "utf8");
    } catch (error) {
      if (error.code === "ENOENT") return { players: [], rewardedMatches: [] };
      throw error;
    }
    return JSON.parse(contents);
  }

  function save(data) {
    fs.mkdirSync(path.dirname(filename), { recursive: true });
    const temporaryFile = filename + ".tmp";
    fs.writeFileSync(temporaryFile, JSON.stringify(data, null, 2) + "\n");
    fs.renameSync(temporaryFile, filename);
  }

  function findPlayer(data, playerId) {
    const player = data.players.find(entry => entry.id === playerId);
    if (!player) throw new Error("Player profile not found.");
    return player;
  }

  function rankPlayers(data) {
    return [...data.players]
      .sort((a, b) => b.wins - a.wins || a.username.localeCompare(b.username) ||
        a.id.localeCompare(b.id))
      .map((player, index) => ({
        id: player.id, rank: index + 1, username: player.username, wins: player.wins
      }));
  }

  function profile(data, player) {
    const rank = rankPlayers(data).find(entry => entry.id === player.id).rank;
    const { credentials, ...publicPlayer } = player;
    return { ...publicPlayer, rank };
  }

  function createPlayer(playerId, username, cardBack, credentials) {
    if (![playerId, username, cardBack].every(value =>
      typeof value === "string" && value.trim() !== "")) {
      throw new Error("A player ID, username, and starter card back are required.");
    }

    const data = read();
    if (data.players.some(player => player.id === playerId ||
        player.username.toLowerCase() === username.trim().toLowerCase())) {
      throw new Error("Player already exists.");
    }

    const player = {
      id: playerId,
      username: username.trim(),
      cardBack: cardBack.trim(),
      wins: 0,
      balance: 0,
      inventory: []
    };

    if (credentials) player.credentials = credentials;
    data.players.push(player);
    save(data);
    return profile(data, player);
  }

  function findLogin(username) {
    const player = read().players.find(entry =>
      entry.username.toLowerCase() === username.trim().toLowerCase());
    if (!player?.credentials) return null;
    return { id: player.id, ...player.credentials };
  }

  function savePlayer(playerId) {
    const data = read();
    findPlayer(data, playerId);
    save(data);
  }

  function getPlayer(playerId) {
    const data = read();
    return profile(data, findPlayer(data, playerId));
  }

  // Call only after the server confirms a completed win or a PvP forfeit.
  function recordWin(playerId, matchId) {
    if (typeof matchId !== "string" || matchId.trim() === "") {
      throw new Error("A match ID is required.");
    }

    const data = read();
    const player = findPlayer(data, playerId);
    const previousReward = data.rewardedMatches.find(entry => entry.matchId === matchId);

    if (previousReward) {
      if (previousReward.playerId !== playerId) {
        throw new Error("This match already has a different winner.");
      }
      return profile(data, player);
    }

    player.wins++;
    player.balance += WIN_REWARD;
    data.rewardedMatches.push({ matchId, playerId });
    save(data);
    return profile(data, player);
  }

  function buyItem(playerId, itemId) {
    const item = CATALOG.find(entry => entry.id === itemId);
    if (!item) throw new Error("Store item not found.");

    const data = read();
    const player = findPlayer(data, playerId);

    if (player.inventory.some(entry => entry.id === itemId)) {
      throw new Error("You already own this item.");
    }
    if (player.balance < item.price) throw new Error("Insufficient credits.");

    player.balance -= item.price;
    player.inventory.push({ id: itemId, enabled: false });
    save(data);
    return profile(data, player);
  }

  function setCosmetic(playerId, itemId, enabled) {
    if (typeof enabled !== "boolean") throw new Error("Use an on or off setting.");
    if (!CATALOG.some(item => item.id === itemId)) throw new Error("Store item not found.");

    const data = read();
    const player = findPlayer(data, playerId);
    const item = player.inventory.find(entry => entry.id === itemId);
    if (!item) throw new Error("You do not own this item.");

    item.enabled = enabled;
    save(data);
    return profile(data, player);
  }

  function getLeaderboard() {
    return rankPlayers(read()).map(({ rank, username, wins }) => ({
      rank, username, wins
    }));
  }

  return { createPlayer, findLogin, savePlayer, getPlayer, recordWin, buyItem, setCosmetic, getLeaderboard };
}

module.exports = { createProgressionStore, WIN_REWARD, CATALOG };
