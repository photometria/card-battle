# Server-side progression

Run `node --test server/progression.test.js` from the repository root.

The progression store uses Node built-ins and a JSON file. Use one Node server
process per file. Pass a private data path such as `server/data/progression.json`.
The store saves changes before returning updated player data.

- Call `createPlayer` with the authenticated account ID and chosen starter card
  back when completing account creation.
- Call `recordWin` with a server-generated unique match ID when Computer Battle
  or PvP ends in a win. Use the same match ID on retry. Disruptions and draws
  should skip this call.
- Use `getPlayer` for account details and inventory and `getLeaderboard` for
  current rankings. Rankings combine wins from both modes.
- Use `CATALOG` to display prices and `buyItem` and `setCosmetic` for changes.
  A win awards 10 credits. The two cosmetics cost 20 and 30 credits.

When connecting routes, derive the player ID from the authenticated session.
The API below connects that store to authentication and progression endpoints.

## Account API

Run `node server/api.js` to start the API on port 3000, or set `PORT`.
Run `node --test server/progression.test.js server/api.test.js` to test it.

| Method | Path | JSON body |
| --- | --- | --- |
| POST | /api/signup | username, password, cardBack (navy or copper) |
| POST | /api/login | username, password |
| POST | /api/logout | None |
| GET | /api/account | None. Returns profile and inventory. |
| GET | /api/leaderboard | None |
| GET | /api/store | None. Returns catalog and balance. |
| POST | /api/purchase | itemId |
| POST | /api/cosmetic | itemId, enabled (boolean) |

Signup and login establish a session using an HTTP-only cookie. Put the
browser pages and API on the same origin when connecting the UI. Set
`NODE_ENV=production` when serving behind HTTPS to enable secure cookies.
Sessions are held in memory and expire after eight hours. Account data is
stored in JSON independently of sessions. Match rewards are internal server
operations. The logout route checks a store write before ending the session.
When live matches are added, resolve an active PvP forfeit before clearing it.
