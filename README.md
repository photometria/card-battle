# Card Battle

A two-player card game playable against the computer or a friend. Built as the final project for CS316 with the constraint of only being able to use HTML, CSS, and JavaScript.

This game is based on the card game E-Card from the anime Kaiji: Ultimate Survivor.


## Features

- **Computer Battle** and invite-code **Live Battle**
- Accounts with a choice of card back
- Leaderboard ranked by wins
- Store and inventory with an unlockable foil card back
- Progress that follows your account across devices
- Disconnect handling, so a dropped match counts for neither player

## Getting started

You need [Node.js](https://nodejs.org) 20 or newer. There are no packages to install.

```bash
git clone https://github.com/photometria/card-battle.git
cd card-battle
npm start
```

Then open <http://localhost:3000>.

To try a Live Battle on one computer, sign in to a second account in a private window. Create a room in one window and join it with the code in the other.

## Tests

```bash
npm test
```

## Deployment

| Setting       | Value                 |
| ------------- | --------------------- |
| Start command | `npm start`           |
| `NODE_ENV`    | `production` (HTTPS)  |
| `PORT`        | Optional, default 3000 |

Accounts are saved in `server/data/progression.json`. On hosts with temporary storage, such as Render's free tier, this file is lost when the service restarts or redeploys.

## Project layout

```text
game.js       Card rules and scoring
public/       Web page, styles and browser code
server/       API, matches, accounts and tests
```

See [`server/README.md`](server/README.md) for server details.
