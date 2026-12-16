## Running the server

From the repository root:

```bash
npm start   # http://localhost:3000
npm test
```

Set `PORT` to change the port. Set `NODE_ENV=production` behind HTTPS to enable secure cookies.

## Files

| File                 | Purpose                                      |
| -------------------- | -------------------------------------------- |
| `api.js`             | HTTP routes, sessions and static files       |
| `progression.js`     | Accounts, wins, credits, store and rankings  |
| `computer-battle.js` | Matches against the computer                 |
| `lobby.js`           | Invite rooms, forfeits and disconnects       |
| `live-match.js`      | Turns and hidden cards in Live Battles       |

## API

Apart from signup and login, routes need a signed-in session. Request bodies are JSON.

### Accounts and store

| Method | Path               | Body                                            |
| ------ | ------------------ | ----------------------------------------------- |
| POST   | `/api/signup`      | `username`, `password`, `cardBack` (`navy` or `copper`) |
| POST   | `/api/login`       | `username`, `password`                          |
| POST   | `/api/logout`      | None                                            |
| GET    | `/api/account`     | None                                            |
| GET    | `/api/leaderboard` | None                                            |
| GET    | `/api/store`       | None                                            |
| POST   | `/api/purchase`    | `itemId`                                        |
| POST   | `/api/cosmetic`    | `itemId`, `enabled`                             |

### Computer Battle

| Method | Path                  | Body                 |
| ------ | --------------------- | -------------------- |
| POST   | `/api/computer/start` | None                 |
| POST   | `/api/computer/play`  | `id`, `turn`, `card` |
| POST   | `/api/computer/leave` | None                 |

### Live Battle

| Method | Path               | Body                 |
| ------ | ------------------ | -------------------- |
| GET    | `/api/lobby`       | None                 |
| POST   | `/api/lobby/create` | None                |
| POST   | `/api/lobby/join`  | `code`               |
| POST   | `/api/lobby/ready` | `code`, `ready`      |
| POST   | `/api/lobby/play`  | `id`, `turn`, `card` |
| POST   | `/api/lobby/leave` | None                 |

## Behavior

- **Sessions** use an HTTP-only cookie, are held in memory and expire after eight hours.
- **Storage** is `data/progression.json`. Run only one server process per data file.
- **Rewards** are decided by the server. A match win is worth 20 credits, and each match ID pays out once. Draws pay nothing.
- **Forfeits:** leaving a Live Battle gives the opponent the win once they next check in.
- **Disconnects:** a player silent for 20 seconds disrupts the match, and nobody is credited.
