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
The store has no HTTP endpoints, credential handling, or session handling.
