# Carryover for Hevy

Your Hevy routines as a month of workouts. Miss a day and the rest of the month makes room by itself.

Try it at [carryover.sxqib.com](https://carryover.sxqib.com). The sample month works without an account.

| The month | After a missed day | A finished workout |
| --- | --- | --- |
| ![The month](pictures/1-month.png) | ![After a missed day](pictures/2-after-a-missed-day.png) | ![A finished workout](pictures/3-a-finished-workout.png) |

Connect Hevy and it works out how you already train: which routines you rotate, in which order, and on which days. It lays that out for the weeks ahead and fills each workout in once it's logged.

## What it does when you miss one

- The workout moves to the next good day, and the ones after it make room.
- The order never changes, so no muscle gets skipped.
- Workouts that share a muscle keep a day between them, unless your own history shows you do them back to back.
- A week never gets more workouts than your plan has.
- Spare days are used only to catch up within the same week.
- Any workout can be dragged to another day, and every change can be undone.

It only reads from Hevy (`read-workout`, `read-routine`, `read-exercise`, `read-profile`). It never writes there.

## How it's built

Plain JavaScript with no framework and no runtime dependencies. It was built with Claude.

| File | What it holds |
| --- | --- |
| `src/plan.js` | The rules: which day each workout is on, and what moves when one is missed |
| `src/log.js` | From a Hevy account to a plan, and folding new workouts into it |
| `src/view.js` | The calendar: one tile per day, the card under it, dragging, keys and screen readers. Only `transform` and `opacity` move, so it stays smooth |
| `src/icons.js` | The nine workout icons |
| `src/site.js` | Sign-in, setup, settings, saving |
| `src/server.js` | Sign-in with Hevy, reading, storing. Cloudflare Pages and a D1 database |
| `test/` | A stand-in for Hevy with made-up accounts, and the tests that use it |
| `clip/film.cjs` | Draws the short film of the calendar, frame by frame |

`npm run sample` makes one HTML file with a made-up plan. `npm run pack` makes the zip for Cloudflare Pages. `npm test` plays made-up Hevy accounts through the real page and the real server.

Settings on the server: a D1 binding called `DB` with the tables in `schema.sql`, and the secrets `HEVY_CLIENT_ID` and `HEVY_CLIENT_SECRET` (and `TOKEN_KEY` if you want a separate one for locking sign-ins). They live only on the server and are not in this repository.

Carryover is an independent companion for Hevy. It isn't made or endorsed by Hevy. The typeface is Geist, under the SIL Open Font License.
