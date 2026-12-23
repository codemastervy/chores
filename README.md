# Chores

A fair chore rota for a household or a flat, with optional pocket money.

**[Open the app](https://codemastervy.github.io/chores/)**. It's the full app, not a demo: nothing to sign up for, and everything you enter is saved in your browser on your device.

<p>
  <img src="docs/screenshots/laptop.png" alt="chores on a laptop" width="49%">
  <img src="docs/screenshots/laptop-2.png" alt="Another chores screen on a laptop" width="49%">
</p>
<p align="center"><img src="docs/screenshots/phone.png" alt="chores on a phone" width="280"></p>

- **Chores come round on their own schedule:** every day, twice a week, weekly, fortnightly, monthly… counted from when it was last done, so a late chore doesn't pile up. Or on set days, like bins every Tuesday.
- **Fair rotation:** each chore goes to whoever has done it least (then whoever did it longest ago), only among the people it's shared with. A day's chores are spread out too, so one person who's behind doesn't get everything at once.
- **New or away?** Someone who moves in isn't handed a backlog, and anyone marked away is skipped until they're back.
- **Today:** by person or by chore, one tap for "Aroha did it" (or pick who actually did it), "not needed" to skip one, undo, streaks, and what's coming up.
- **Week:** the next seven days with who's expected to do what, and who's done how much over the last 30 days (by chores and rough time). Prints on one page for the fridge.
- **Pocket money (optional):** set an amount per chore, see what each person has earned, pay all or part of it, and add bonuses.
- Works on phones and laptops, light and dark mode, and without a connection. Everything is stored in your browser; back up and restore as a file.

## Sync across devices (optional, not switched on)

A Cloudflare Worker with passkey sign-in and a D1 database is ready in `worker/`, and the app side is in `src/cloud/`. It stays off until you deploy the Worker and set one repo variable. See [docs/CLOUD.md](docs/CLOUD.md).

## Run it

```sh
npm install
npm run dev      # http://localhost:5173
npm test
npm run build    # static files in dist/
```
