const login = document.querySelector("#login-form");
const signup = document.querySelector("#signup-form");
const sessionNav = document.querySelector("#session-nav");
const logoutButton = document.querySelector("#logout");
const header = sessionNav.parentElement;
const battleNav = document.querySelector("#battle-nav");
const timeline = document.querySelector(".battle-timeline");
const errorMessage = document.querySelector("#error");
const views = document.querySelectorAll("main > section");
const rememberKey = "card-battle-remember";
const usernameKey = "card-battle-username";
let player = null;
let pending = false;
let currentView = "login";
let lobbyRoom = null;
let lobbyVersion = 0;
let matchMode = null;
let activeBattle = null;
let revealPause = false;
let timelineMatchId = null;
let timelineRevealCount = 0;
const playerHand = document.querySelector("#battle-hand");
const resultButton = document.querySelector("#show-results");
const catchUpNotice = document.querySelector("#battle-catch-up");
const endEarlyButton = document.querySelector("#battle-end-early");
const connectionNotice = document.querySelector("#battle-connection");

function renderLobby(result, restoreCardFocus = false) {
  lobbyVersion++;
  lobbyRoom = result.room;
  connectionNotice.hidden = true;

  if (lobbyRoom?.battle) {
    if (currentView !== "results") updateBattle(lobbyRoom.battle, "live", null, restoreCardFocus);
    return;
  }
  if (currentView === "battle" && matchMode === "live") {
    showResults(activeBattle?.finished ? null : result.reason || "The room closed.");
    return;
  }

  document.querySelector("#room-actions").hidden = Boolean(lobbyRoom);
  document.querySelector("#room-controls").hidden = !lobbyRoom;
  let message = result.reason || "Create a room or enter an invite code.";

  if (lobbyRoom) {
    document.querySelector("#room-code").textContent = lobbyRoom.code;
    const readyButton = document.querySelector("#ready-room");
    readyButton.disabled = lobbyRoom.players.length < 2;
    readyButton.textContent = lobbyRoom.youReady ? "Cancel ready" : "Ready";
    readyButton.setAttribute("aria-pressed", String(lobbyRoom.youReady));
    const players = document.querySelector("#room-players");
    const labels = lobbyRoom.players.map(name =>
      name + (lobbyRoom.readyPlayers.includes(name) ? " - Ready" : " - Not ready"));
    if (Array.from(players.children, item => item.textContent).join("\n") !== labels.join("\n")) {
      players.replaceChildren(...labels.map(label => element("li", label)));
    }
    message = lobbyRoom.youReady ? "Waiting for the other player to get ready." :
      "The match starts as soon as you are both ready.";
    if (lobbyRoom.players.length === 1) message = "Waiting for a second player.";
  } else {
    document.querySelector("#copy-status").textContent = "";
  }

  const status = document.querySelector("#room-status");
  if (status.textContent !== message) status.textContent = message;
}

const forfeitMessage = "You forfeited the match. It counts as a loss.";

async function leaveLobby() {
  const result = await request("lobby/leave", undefined, "POST");
  if (currentView === "lobby") renderLobby(result);
  else {
    lobbyVersion++;
    lobbyRoom = null;
  }
  if (result.forfeited) window.alert(forfeitMessage);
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
  if (name !== "battle") revealPause = false;
  document.body.dataset.view = name;
  timeline.hidden = name !== "battle" || timelineRevealCount === 0;
  const sessionHost = name === "battle" ? battleNav : header;
  if (sessionNav.parentElement !== sessionHost) sessionHost.append(sessionNav);
  battleNav.hidden = player === null || name !== "battle";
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
  if (response.status === 401 && player) {
    resetSession();
    errorMessage.textContent = "Your session ended. Please sign in again.";
    errorMessage.hidden = false;
  }
  if (!response.ok) throw new Error(data.error);
  return data;
}

const rulesDialog = document.querySelector("#rules");
document.querySelector("#how-to-play").addEventListener("click", () => rulesDialog.showModal());

function resetSession() {
  rulesDialog.close();
  player = null;
  matchMode = null;
  activeBattle = null;
  showView("login");
  renderLobby({ room: null });
  restoreLoginForm();
}

function requireFields(form) {
  if (Array.from(new FormData(form).values()).includes("")) {
    throw new Error("Fill in every field.");
  }
}

async function run(action) {
  if (pending) return;
  pending = true;
  errorMessage.hidden = true;
  try {
    await action();
  } catch (error) {
    window.alert(error.message);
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

function cardName(card) {
  return card[0].toUpperCase() + card.slice(1);
}

function renderCard(slot, value, { back = "copper", foil = false, won = false, lost = false } = {}) {
  slot.replaceChildren();
  if (!value) return;

  const played = element("div", "");
  played.className = "played-card";
  const face = element("div", value === "back" ? "" : cardName(value));
  face.className = "card-face";
  if (value === "back") {
    face.classList.add("card-back");
    face.dataset.color = back;
  } else {
    face.classList.add("revealed");
    face.dataset.card = value;
    face.classList.toggle("winner", won);
    played.classList.toggle("lost", lost);
  }
  face.classList.toggle("foil", foil);
  played.append(face);
  slot.append(played);
}

function scoreText(battle) {
  const opponent = matchMode === "live" ? "Opponent" : "Computer";
  return "You " + battle.scores.player1 + " · " + opponent + " " + battle.scores.player2;
}

function showResults(message = null) {
  const winner = activeBattle?.winner;
  const outcome = winner === "player1" ? "You won and earned credits." :
    winner === "player2" ? "You lost the match." : "The match is a draw.";
  document.querySelector("#final-result").textContent = message || outcome;
  document.querySelector("#final-score").textContent =
    activeBattle?.finished ? scoreText(activeBattle) : "";
  document.querySelector("#battle-replay").hidden = matchMode !== "computer";
  showView("results");
}

async function slideCardToTable(button, submitMove) {
  const start = button.getBoundingClientRect();
  const slot = document.querySelector("#your-card").getBoundingClientRect();
  button.hidden = true;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return submitMove();

  const card = document.createElement("div");
  card.className = "card-face card-back flying-card";
  card.dataset.color = player.cardBack;
  card.classList.toggle("foil", player.inventory.some(item => item.id === "foil-back" && item.enabled));
  card.setAttribute("aria-hidden", "true");
  Object.assign(card.style, {
    left: start.left + "px",
    top: start.top + "px",
    width: start.width + "px",
    height: start.height + "px"
  });
  document.body.append(card);

  try {
    const movement = card.animate([
      { transform: "none" },
      { transform: "translate(" + (slot.left - start.left) + "px, " +
        (slot.top - start.top) + "px) scale(" + slot.width / start.width + ", " +
        slot.height / start.height + ")" }
    ], { duration: 340, easing: "ease-in-out", fill: "forwards" });
    await movement.finished;
    return await submitMove();
  } finally {
    card.remove();
  }
}

function updateTimeline(battle, opponent, waitingForReveal) {
  const rounds = document.querySelector("#timeline-rounds");
  if (timelineMatchId !== battle.id) {
    timelineMatchId = battle.id;
    timelineRevealCount = 0;
    rounds.replaceChildren();
  }

  const visibleCount = battle.history.length - (waitingForReveal ? 1 : 0);
  for (const reveal of battle.history.slice(timelineRevealCount, visibleCount)) {
    let round = rounds.firstElementChild;
    if (round?.dataset.round !== String(reveal.round)) {
      round = document.createElement("section");
      round.dataset.round = reveal.round;
      round.className = "timeline-round";
      round.append(element("h3", "Round " + reveal.round), document.createElement("ol"));
      rounds.prepend(round);
    }

    const entry = document.createElement("li");
    const draw = reveal.winner === "draw";
    if (!draw) {
      const matchup = document.createElement("div");
      matchup.className = "timeline-matchup";
      for (const [label, card] of [["You", reveal.you], [opponent, reveal.computer]]) {
        const play = document.createElement("span");
        play.className = "timeline-card";
        play.dataset.card = card;
        play.append(element("small", label), element("span", cardName(card)));
        matchup.append(play);
      }
      entry.append(matchup);
    }
    const outcome = element("strong", draw ? "Draw" :
      reveal.winner === "you" ? "You won" : opponent + " won");
    outcome.className = "timeline-outcome";
    outcome.dataset.result = draw ? "draw" : reveal.winner === "you" ? "win" : "loss";
    entry.append(outcome);
    round.querySelector("ol").prepend(entry);
  }

  timelineRevealCount = visibleCount;
  timeline.hidden = currentView !== "battle" || visibleCount === 0;
}

function updateBattle(battle, mode, phase = null, restoreCardFocus = false) {
  if (!phase && currentView === "battle" && activeBattle?.id === battle.id &&
      activeBattle.turn === battle.turn) return;
  const waitingForReveal = !phase && currentView === "battle" &&
    Boolean(battle.reveal) && !battle.youLocked && !battle.opponentLocked;
  const showingReveal = phase === "show";
  const entering = currentView !== "battle";
  const hadCardFocus = playerHand.contains(document.activeElement);
  activeBattle = battle;
  matchMode = mode;

  const live = mode === "live";
  const opponent = live ? "Opponent" : "Computer";
  if (!waitingForReveal && !showingReveal) {
    catchUpNotice.hidden = !battle.cannotCatchUp;
    endEarlyButton.textContent = live ? "Forfeit match" : "End match";
  }
  const open = !waitingForReveal && !showingReveal && !battle.finished && (!live || battle.canPlay);
  const reveal = showingReveal ? battle.reveal : null;
  const cosmetic = id => player.inventory.some(item => item.id === id && item.enabled);
  document.querySelector("#battle-title").textContent = live ? "Live Battle" : "Computer Battle";
  document.querySelector("#opponent-label").textContent = opponent;
  if (!waitingForReveal) {
    document.querySelector("#battle-score").textContent = scoreText(battle);
    const progress = document.querySelector("#battle-progress");
    progress.value = battle.round;
    document.querySelector("#battle-round").textContent = battle.round + " / " + progress.max;
  }
  const turnStatus = document.querySelector("#battle-turn");
  turnStatus.dataset.state = open ? "ready" : "waiting";
  turnStatus.textContent = waitingForReveal ? "Cards are in" :
    showingReveal ? "Cards revealed" : battle.finished ? "Match complete" :
    open ? "Choose a card" : "Waiting for your opponent";
  updateTimeline(battle, opponent, waitingForReveal);

  const youWon = reveal?.winner === "you";
  const opponentWon = Boolean(reveal && !youWon && reveal.winner !== "draw");
  renderCard(document.querySelector("#your-card"), reveal?.you || (waitingForReveal || battle.youLocked ? "back" : null), {
    back: player.cardBack,
    foil: cosmetic("foil-back"),
    won: youWon,
    lost: opponentWon
  });
  const opponentLocked = waitingForReveal || battle.opponentLocked || (!phase && !live && battle.first !== "you");
  renderCard(document.querySelector("#opponent-card"), reveal?.computer || (opponentLocked ? "back" : null), {
    back: battle.opponentBack, foil: battle.opponentFoil,
    won: opponentWon, lost: youWon
  });
  let result = "";
  if (reveal) {
    result = reveal.winner === "draw" ? "Draw." :
      reveal.winner === "you" ? "You won the reveal." : opponent + " won the reveal.";
  } else if (waitingForReveal) {
    result = "Both cards are face down.";
  } else if (battle.youLocked) {
    result = "Your card is face down.";
  } else if (opponentLocked) {
    result = opponent + " locked in a card.";
  }
  document.querySelector("#battle-result").textContent = result;

  if (waitingForReveal || showingReveal) {
    // Leave the previous hand in place until the reveal has cleared.
    if (entering) playerHand.replaceChildren();
    for (const card of playerHand.children) card.disabled = true;
    resultButton.hidden = true;
    if (entering) showView("battle");
    revealPause = true;
    window.setTimeout(() => {
      if (currentView !== "battle" || activeBattle !== battle) return;
      revealPause = false;
      updateBattle(battle, mode, waitingForReveal ? "show" : "clear", restoreCardFocus || hadCardFocus);
    }, waitingForReveal ? 1000 : 2200);
    return;
  }

  playerHand.replaceChildren();
  for (const [index, card] of battle.hand.entries()) {
    const button = element("button", cardName(card));
    button.type = "button";
    button.className = "hand-card";
    button.dataset.card = card;
    button.disabled = !open;
    button.setAttribute("aria-label", "Play " + cardName(card) + ", card " + (index + 1));
    button.addEventListener("click", () => run(async () => {
      const move = { id: battle.id, turn: battle.turn, card };
      const endpoint = live ? "lobby/play" : "computer/play";
      const restoreFocus = document.activeElement === button;
      const result = await slideCardToTable(button, () => request(endpoint, move)).catch(error => {
        button.hidden = false;
        if (restoreFocus && button.isConnected) button.focus();
        throw error;
      });
      if (live) renderLobby(result, restoreFocus);
      else updateBattle(result, "computer", null, restoreFocus);
    }));
    playerHand.append(button);
  }

  resultButton.hidden = !battle.finished;
  if (entering) showView("battle");
  else if (hadCardFocus || (restoreCardFocus && document.activeElement === document.body)) {
    const target = battle.finished ? resultButton :
      playerHand.querySelector("button:not(:disabled)") || document.querySelector("#battle-title");
    target.focus();
  }
}

async function startComputerBattle() {
  connectionNotice.hidden = true;
  updateBattle(await request("computer/start", undefined, "POST"), "computer");
}

resultButton.addEventListener("click", () => showResults());
endEarlyButton.addEventListener("click", () => run(async () => {
  if (!activeBattle?.cannotCatchUp || activeBattle.finished) return;
  const accepted = matchMode === "live"
    ? window.confirm("Forfeit this match? It counts as a loss.")
    : window.confirm("End this computer match early?");
  if (accepted) await openView("menu");
}));
document.querySelector("#battle-replay").addEventListener("click", () => run(startComputerBattle));

async function openView(name) {
  try {
    // Also clear a computer match that could not be left while offline.
    if (matchMode === "computer" || name === "lobby") {
      await request("computer/leave", undefined, "POST");
    }
    if (lobbyRoom && (currentView === "lobby" || matchMode === "live")) await leaveLobby();
  } catch (error) {
    // A lost connection must not block the main menu.
    if (name !== "menu" || !player) throw error;
    lobbyVersion++;
    lobbyRoom = null;
  }
  activeBattle = null;
  matchMode = null;
  if (name === "computer") return startComputerBattle();
  if (name === "lobby") {
    const result = await request("lobby");
    showView("lobby");
    renderLobby(result);
    return;
  }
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
    requireFields(login);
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
    requireFields(signup);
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

document.querySelector("#leave-room").addEventListener("click", () => run(async () => {
  await leaveLobby();
  document.querySelector("#create-room").focus();
}));

async function checkLobby() {
  const version = lobbyVersion;
  const view = currentView;
  if (lobbyRoom && !pending && !revealPause && (view === "lobby" || matchMode === "live")) {
    try {
      const result = await request("lobby");
      if (currentView === view && lobbyVersion === version && !pending) renderLobby(result);
    } catch {
      if (currentView === view && lobbyVersion === version && !pending) {
        if (view === "battle") connectionNotice.hidden = false;
        if (view === "lobby") {
          document.querySelector("#room-status").textContent = "Connection interrupted. Retrying.";
        }
      }
    }
  }
  setTimeout(checkLobby, 750);
}

setTimeout(checkLobby, 750);

logoutButton.addEventListener("click", () => run(async () => {
  const result = await request("logout", undefined, "POST");
  resetSession();
  if (result.forfeited) window.alert(forfeitMessage);
}));


restoreLoginForm();
