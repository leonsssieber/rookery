# Rookery

Free, open-source online chess, as a website and an iOS app.

- **Online play:** real-time games with matchmaking, friend links, clocks, premoves, draw offers, rematches and preset chat messages. Glicko-2 ratings for bullet, blitz, rapid and classical.
- **Puzzles:** 143,661 rated puzzles (400–2900) from the Lichess database (CC0), plus 200 original puzzles made by our own Stockfish generator (add more with `npm run puzzles:generate`). Modes: rated, daily, by theme (73 themes), five difficulty levels, a 3-minute run and survival.
- **Play the computer:** Stockfish 19 at 11 levels (about 400 up to full strength), running on the device.
- **Analysis:** live Stockfish evaluation, best lines, and a move-by-move review with accuracy and inaccuracy, mistake and blunder marks. PGN/FEN import.
- **chess.com import:** ratings and games via chess.com's public API. Verified accounts can start with their chess.com rating.
- **Accounts:** username + password (no email), profile, rating chart, game history, data export, in-app account deletion, report and block.

Everything is free. There is no premium tier.

## Project layout

```
client/   React + Vite web app (also bundled into the iOS app)
  ios/    Xcode project (Capacitor) – open on a Mac
  public/puzzles/   puzzle files     public/engine/   Stockfish WASM
server/   Node.js API + WebSocket game server (Express, Socket.IO, libSQL)
tools/    puzzle builder, puzzle generator, icon generator
docs/     DEPLOY.md (free hosting), IOS.md (App Store), LEGAL.md (checklist)
```

## Run it locally

Needs Node.js 22.15 or newer.

```bash
npm run install:all
npm run dev:server     # API on http://localhost:3001 (data in server/data/local.db)
npm run dev:client     # website on http://localhost:5173
```

Or build once and let the server serve everything: `npm run build && npm start`, then open http://localhost:3001.

## Puzzles

The puzzle files are already in `client/public/puzzles`. To rebuild them:

```bash
# 1. download https://database.lichess.org/lichess_db_puzzle.csv.zst into data/raw/
npm run puzzles:build                # 6,000 per 100-rating band
node tools/build-puzzles.mjs 10000   # more per band (bigger app)
npm run puzzles:generate -- 500 14   # add 500 original puzzles at depth 14 (slow)
```

## Change the name

The name "Rookery" appears in `client/src/lib/api.ts` (`APP_NAME`), `client/index.html`, `client/capacitor.config.ts`, `server/src/config.ts` (or the `APP_NAME` env var), and the legal pages. Check that a new name is free (App Store search, trademark registers such as EUIPO/USPTO) before you publish.

## Known limitations (version 1)

- **Running games live in server memory.** A server restart or redeploy ends games in progress; finished games are saved.
- **One server instance.** Fine for a few thousand players; beyond that, live games would need a shared store such as Redis.
- **Not yet built:** friends list, tournaments and arenas, daily (correspondence) games, lessons, opening explorer, variants, push notifications, email-based password reset.
- **The iOS project has not been compiled yet.** It was generated on Windows; see `docs/IOS.md`.

## License

GPL-3.0-or-later, see `LICENSE`. Stockfish and Chessground are GPL-3.0, so the whole app must stay open source. You can still charge for it or add in-app purchases. Fill in your details in `client/src/pages/Legal.tsx` before going live.
