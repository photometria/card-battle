const login = document.querySelector("#login-form");
const signup = document.querySelector("#signup-form");
const sessionNav = document.querySelector("#session-nav");
const errorMessage = document.querySelector("#error");
const views = document.querySelectorAll("main > section");
const rememberKey = "card-battle-remember";
const usernameKey = "card-battle-username";
let player = null;
let pending = false;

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

async function openView(name) {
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

document.querySelector("#logout").addEventListener("click", () => run(async () => {
  await request("logout", undefined, "POST");
  player = null;
  restoreLoginForm();
  showView("login");
}));

restoreLoginForm();
