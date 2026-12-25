# Chromatic Collapse Next

Next.js 16 rebuild of the Chromatic Collapse puzzle game with MongoDB Atlas-backed leaderboards for Vercel.

## What’s Included

- Next.js 16 App Router app in `C:\ksong\Projects\blocks\blocks-next`
- Win-only name submission flow with a 10-character max
- Per-difficulty leaderboards backed by MongoDB Atlas
- Top 10 leaderboard section in the right sidebar
- Full leaderboard page at `/leaderboard` with difficulty tabs, a player name filter, and infinite scrolling
- Server route at `/api/leaderboard` for loading and saving scores

## Setup

1. Copy `.env.example` to `.env.local`.
2. Fill in:
   - `MONGODB_URI`
   - `MONGODB_DB`
3. Run the app:

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Testing

The repo now has three test layers:

- `npm test` runs the Jest suite.
- `npm run test:unit` runs fast unit tests for pure game and leaderboard helpers.
- `npm run test:integration` runs integration tests for the App Router leaderboard route and the `GameShell` UI with React Testing Library.
- `npm run test:e2e` runs Playwright against a local Next server on `http://127.0.0.1:3000`.
- `npm run test:e2e:install` installs the Playwright Chromium browser used by the default config.
- `npm run test:selenium` runs a Selenium smoke test against the same local app.

Notes:

- Jest is configured with `next/jest`, matching the Next.js 16 guidance bundled in `node_modules/next/dist/docs/`.
- The React Testing Library setup stubs browser APIs used by the canvas board and Radix select components, including `ResizeObserver`, `matchMedia`, and `canvas.getContext`.
- The Playwright test mocks `/api/leaderboard` responses so E2E runs do not require MongoDB.
- The Selenium smoke test defaults to Edge on Windows and Chrome elsewhere. Override that with `SELENIUM_BROWSER=edge` or `SELENIUM_BROWSER=chrome`.

## MongoDB Notes

- The app stores leaderboard rows in a `leaderboard_entries` collection.
- The required leaderboard index is created automatically on first request.
- Scores are derived from the winning completion time and the active board preset, since the game itself is time-based.

## Seasons

The current season starts at `CURRENT_SEASON_START` in `src/lib/seasons.ts`. Older wins stay in the database and appear under Archive on `/leaderboard`.

## Daily Board

Each difficulty has one board per UTC day, stored in `daily_boards`. `src/lib/solvable-board.ts` builds it backwards from a solution, so it can always be cleared. Daily wins have their own leaderboard and do not count toward the season.

## Verified Runs

- `POST /api/runs` creates the board on the server and stores it in `game_runs`. MongoDB deletes runs after a day.
- `POST /api/runs/finish` receives the timed moves when the board is cleared, replays them, and compares the time with the server clock.
- `POST /api/leaderboard` only saves verified runs, once each.
- The clock starts when the board appears and stops when the last move is pressed.

## Bot Checks

`src/lib/bot-checks.ts` flags verified runs that are faster or more evenly timed than people play. Flagged wins are saved with `review.status: "pending"` and stay off the leaderboards until they are approved.

## Replays

Each saved win stores its board and moves in `replays`, and can be watched at `/replay/<id>`. Replays of the current daily board stay hidden until the day ends, because they give away how to clear it.

## Personal Bests

After each verified win the game compares the time with the player's best for the same difficulty and season, or the same daily board. Signed-in players are compared with their saved wins. Guests' bests are kept in their browser.

## Music

Tracks are in `public/music` and listed in `src/lib/music.ts`. All are [CC0](https://creativecommons.org/publicdomain/zero/1.0/):

- [Cozy Puzzle In-Game 1](https://opengameart.org/content/cozy-puzzle-in-game-1) and [Cozy Puzzle In-Game 3](https://opengameart.org/content/cozy-puzzle-in-game-3) by MintoDog
- [Space Ranger](https://opengameart.org/content/music-loop-strong-downtempo-seamless) by Nostromo
- [Synthwave 4k](https://opengameart.org/content/calm-ambient-1-synthwave-4k) by The Cynic Project (cynicmusic.com, pixelsphere.org)
- [Underwater Theme](https://opengameart.org/content/underwater-theme) by Cleyton Kauffman (soundcloud.com/cleytonkauffman)

## Player Accounts

- Players can claim a name with a password. Guests can still save wins under unclaimed names.
- Passwords are hashed with scrypt. There is no email, so players cannot reset a forgotten password.
- Set `ADMIN_PLAYERS` to a comma-separated list of names that may use `/admin/review`. Create those accounts first, because anyone can claim a free name.

## Leaderboard Shape

Each saved record includes:

- `playerName`
- `difficulty`
- `score`
- `completionTimeMs`
- `createdAt`
