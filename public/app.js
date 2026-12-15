const login = document.querySelector("#login-form");
const signup = document.querySelector("#signup-form");
const sessionNav = document.querySelector("#session-nav");
const errorMessage = document.querySelector("#error");
const views = document.querySelectorAll("main > section");
const rememberKey = "card-battle-remember";
const usernameKey = "card-battle-username";
let player = null;
let pending = false;
let currentView = "login";
let lobbyRoom = null;
let lobbyVersion = 0;
let renderedLiveTurn = null;

function renderLobby(result) {
  lobbyVersion++;
  lobbyRoom = result.room;
  document.querySelector("#room-actions").hidden = Boolean(lobbyRoom);
  document.querySelector("#room-controls").hidden = !lobbyRoom;
  let message = result.reason || "Create a room or enter an invite code.";
  if (lobbyRoom) {
    document.querySelector("#room-code").textContent = lobbyRoom.code;
    const readyButton = document.querySelector("#ready-room");
    readyButton.disabled = lobbyRoom.players.length < 2;
    readyButton.hidden = Boolean(lobbyRoom.battle);
    readyButton.setAttribute("aria-pressed", String(lobbyRoom.youReady));
    const players = document.querySelector("#room-players");
    const labels = lobbyRoom.players.map(name =>
      name + (lobbyRoom.readyPlayers.includes(name) ? " — Ready" : " — Not ready"));
    if (Array.from(players.children, item => item.textContent).join("\n") !== labels.join("\n")) {
      players.replaceChildren(...labels.map(label => element("li", label)));
    }
    message = "Mark yourself ready when you’re set.";
    if (lobbyRoom.players.length === 1) message = "Waiting for a second player.";
    if (lobbyRoom.bothReady) message = "Both players are ready. Start the match when you’re set.";
    if (lobbyRoom.battle) message = lobbyRoom.battle.finished ? "Match complete." : "Match in progress.";
  } else {
    document.querySelector("#copy-status").textContent = "";
  }
  const battle = lobbyRoom?.battle;
  document.querySelector("#start-live").hidden = !lobbyRoom?.bothReady || Boolean(battle);
  document.querySelector("#live-table").hidden = !battle;
  const liveTurn = battle ? battle.id + ":" + battle.turn : null;
  if (battle && liveTurn !== renderedLiveTurn) {
    const focusedCard = document.querySelector("#live-hand").contains(document.activeElement);
    renderBattle(battle, "live");
    if (focusedCard) focusLiveMove();
  }
  renderedLiveTurn = liveTurn;
  const status = document.querySelector("#room-status");
  if (status.textContent !== message) status.textContent = message;
}

async function leaveLobby() {
  renderLobby(await request("lobby/leave", undefined, "POST"));
}

function updateRememberedUsername() {
  localStorage.setItem(rememberKey, String(login.elements.remember.checked));
  if (login.elements.remember.checked) {
    localStorage.setItem(usernameKey, login.elements.username.value);
  } else {
    localStorage.removeItem(usernameKey);
  }
}

function restoreLoginForm() {
  login.reset();
  login.elements.remember.checked = localStorage.getItem(rememberKey) === "true";
  login.elements.username.value = login.elements.remember.checked
    ? localStorage.getItem(usernameKey) || ""
    : "";
  login.elements.password.value = "";
}

function showView(name) {
  currentView = name;
  for (const view of views) view.hidden = view.id !== name;
  sessionNav.hidden = player === null;
  document.querySelector("#" + name + "-title").focus();
}

async function request(endpoint, body, method = body ? "POST" : "GET") {
  const options = { method };
  if (body) {
    options.headers = { "Content-Type": "application/json" };
    options.body = JSON.stringify(body);
  }

  let response;
  try {
    response = await fetch("/api/" + endpoint, options);
  } catch {
    throw new Error("Could not reach the server. Check your connection and try again.");
  }

  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data;
}

async function run(action) {
  if (pending) return;
  pending = true;
  errorMessage.hidden = true;
  try {
    await action();
  } catch (error) {
    errorMessage.textContent = error.message;
    errorMessage.hidden = false;
  } finally {
    pending = false;
  }
}

function element(tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

function renderAccount() {
  const details = document.querySelector("#account-data");
  details.replaceChildren();
  const fields = {
    Username: player.username,
    Wins: player.wins,
    Rank: player.rank,
    Credits: player.balance,
    "Starter card back": player.cardBack
  };
  for (const [label, value] of Object.entries(fields)) {
    details.append(element("dt", label), element("dd", value));
  }
}

function renderRankings(rankings) {
  const table = document.querySelector("#rankings");
  table.replaceChildren();
  for (const { rank, username, wins } of rankings) {
    const row = document.createElement("tr");
    row.append(element("td", rank), element("td", username), element("td", wins));
    table.append(row);
  }
}

function renderItems(target, catalog, shopping) {
  const list = document.querySelector(target);
  list.replaceChildren();
  for (const item of catalog) {
    const owned = player.inventory.find(entry => entry.id === item.id);
    if (!shopping && !owned) continue;
    const row = document.createElement("div");
    row.className = "item";
    const label = shopping ? item.name + " · " + item.price + " credits" : item.name;
    const title = shopping ? (owned ? "Owned" : "Buy") : (owned.enabled ? "Turn off" : "Turn on");
    const button = element("button", title);
    button.type = "button";
    button.disabled = shopping && Boolean(owned);
    button.setAttribute("aria-label", title + " " + item.name);
    button.addEventListener("click", () => run(async () => {
      player = shopping
        ? await request("purchase", { itemId: item.id })
        : await request("cosmetic", { itemId: item.id, enabled: !owned.enabled });
      const position = Array.from(list.children).indexOf(row);
      renderItems(target, catalog, shopping);
      if (shopping) updateBalance();
      const updatedButton = list.querySelectorAll("button")[position];
      if (updatedButton?.disabled) document.querySelector("#shop-title").focus();
      else updatedButton?.focus();
    }));
    row.append(element("span", label), button);
    list.append(row);
  }
  if (!list.children.length) list.append(element("p", "No cosmetics purchased yet."));
}

function updateBalance() {
  document.querySelector("#balance").textContent = player.balance + " credits available";
}

function focusLiveMove() {
  (document.querySelector("#live-hand button:not(:disabled)") ||
    document.querySelector("#leave-room")).focus();
}

function renderBattle(battle, mode = "battle") {
  const live = mode === "live";
  const opponent = live ? "Opponent" : "Computer";
  const field = name => document.querySelector("#" + mode + "-" + name);
  const { scores, round, role, first, reveal, hand, finished, winner } = battle;
  field("score").textContent =
    "You " + scores.player1 + " · " + opponent + " " + scores.player2;
  const turn = field("turn");
  turn.textContent = finished ? "" : "Round " + round + " of 12 · You are " + role +
    " · " + (live ? (battle.canPlay
      ? (battle.opponentLocked ? "Opponent locked in. Choose your card." : "Choose your card first.")
      : "Waiting for your opponent.")
    : (first === "you" ? "Choose your card first." : "Computer locked in. Choose your card."));

  const result = field("result");
  const revealText = reveal
    ? "Round " + reveal.round + " reveal: you played " + reveal.you + ", " + opponent.toLowerCase() + " played " +
      reveal.computer + ". " + (reveal.winner === "draw" ? "Draw." :
        reveal.winner === "you" ? "You won the reveal." : opponent + " won the reveal.")
    : "";
  const outcome = winner === "player1" ? "You won and earned credits." :
    winner === "player2" ? opponent + " wins the match." : "The match is a draw.";
  result.textContent = finished ? outcome + " " + revealText : revealText;

  const cards = field("hand");
  cards.replaceChildren();
  for (const [index, card] of hand.entries()) {
    const button = element("button", card);
    button.type = "button";
    button.disabled = live && !battle.canPlay;
    button.setAttribute("aria-label", "Play " + card + ", card " + (index + 1));
    button.addEventListener("click", () => run(async () => {
      const move = { id: battle.id, turn: battle.turn, card };
      if (live) {
        renderLobby(await request("lobby/play", move));
        focusLiveMove();
        return;
      }
      const next = await request("computer/play", move);
      renderBattle(next);
      (next.finished ? document.querySelector("#battle-replay") : cards.firstElementChild)?.focus();
    }));
    cards.append(button);
  }
  if (!live) document.querySelector("#battle-replay").hidden = !finished;
}

async function startComputerBattle() {
  renderBattle(await request("computer/start", undefined, "POST"));
  showView("computer");
}

document.querySelector("#battle-replay").addEventListener("click", () => run(startComputerBattle));

async function openView(name) {
  if (currentView === "computer" && name !== "computer") {
    await request("computer/leave", undefined, "POST");
  }
  if (name === "computer") return startComputerBattle();
  if (currentView === "lobby" && name !== "lobby") await leaveLobby();
  if (name === "lobby") renderLobby(await request("lobby"));
  if (name === "login") restoreLoginForm();
  if (name === "account") {
    player = await request("account");
    renderAccount();
  }
  if (name === "leaderboard") renderRankings(await request("leaderboard"));
  if (name === "shop" || name === "inventory") {
    const [profile, catalog] = await Promise.all([request("account"), request("store")]);
    player = profile;
    if (name === "shop") {
      updateBalance();
      renderItems("#store-items", catalog.items, true);
    } else {
      document.querySelector("#starter").textContent = "Starter card back: " + player.cardBack;
      renderItems("#owned-items", catalog.items, false);
    }
  }
  showView(name);
}

login.elements.remember.addEventListener("change", updateRememberedUsername);
login.elements.username.addEventListener("input", updateRememberedUsername);

login.addEventListener("submit", event => {
  event.preventDefault();
  run(async () => {
    updateRememberedUsername();
    player = await request("login", {
      username: login.elements.username.value,
      password: login.elements.password.value
    });
    login.elements.password.value = "";
    showView("menu");
  });
});

signup.addEventListener("submit", event => {
  event.preventDefault();
  run(async () => {
    player = await request("signup", Object.fromEntries(new FormData(signup)));
    if (login.elements.remember.checked) {
      login.elements.username.value = player.username;
      updateRememberedUsername();
    }
    signup.reset();
    showView("menu");
  });
});

for (const button of document.querySelectorAll("[data-view]")) {
  button.addEventListener("click", () => run(() => openView(button.dataset.view)));
}

document.querySelector("#create-room").addEventListener("click", () => run(async () => {
  renderLobby(await request("lobby/create", undefined, "POST"));
  document.querySelector("#leave-room").focus();
}));

document.querySelector("#join-room").addEventListener("submit", event => {
  event.preventDefault();
  const form = event.currentTarget;
  run(async () => {
    renderLobby(await request("lobby/join", { code: form.elements.code.value }));
    form.reset();
    document.querySelector("#leave-room").focus();
  });
});

const copyRoom = document.querySelector("#copy-room");
copyRoom.hidden = !navigator.clipboard?.writeText;
copyRoom.addEventListener("click", () => run(async () => {
  await navigator.clipboard.writeText(lobbyRoom.code);
  document.querySelector("#copy-status").textContent = "Invite code copied.";
}));

document.querySelector("#ready-room").addEventListener("click", () => run(async () => {
  const { code, youReady } = lobbyRoom;
  renderLobby(await request("lobby/ready", { code, ready: !youReady }));
}));

document.querySelector("#start-live").addEventListener("click", () => run(async () => {
  renderLobby(await request("lobby/start", { code: lobbyRoom.code }));
  focusLiveMove();
}));

document.querySelector("#leave-room").addEventListener("click", () => run(async () => {
  await leaveLobby();
  document.querySelector("#create-room").focus();
}));

async function checkLobby() {
  const version = lobbyVersion;
  if (currentView === "lobby" && lobbyRoom && !pending) {
    try {
      const result = await request("lobby");
      if (currentView === "lobby" && lobbyVersion === version && !pending) renderLobby(result);
    } catch {
      if (currentView === "lobby" && lobbyVersion === version && !pending) {
        document.querySelector("#room-status").textContent = "Connection interrupted. Retrying…";
      }
    }
  }
  setTimeout(checkLobby, 2000);
}

setTimeout(checkLobby, 2000);

document.querySelector("#logout").addEventListener("click", () => run(async () => {
  await request("logout", undefined, "POST");
  player = null;
  renderLobby({ room: null });
  restoreLoginForm();
  showView("login");
}));

restoreLoginForm();
