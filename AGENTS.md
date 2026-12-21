# Agents guide

`site/` is the page of the owner's WoW: Forever addons at wow.cjber.dev. Cloudflare Pages (project `wow-cjber-dev`) deploys it from `main` with no build step and previews every branch. Pages Functions in `functions/` (shared code in `lib/stats.js`) fill in live CurseForge download counts and serve `/stats.json` and the shields badges under `/badges/`. `site/_redirects` sends the addresses of the tools that used to be here to peon.gg's home page. `pages.yml` also publishes `site/` to GitHub Pages at cjber.github.io/wow.cjber.dev, a static mirror without the functions.

## Commands

- `npm ci`, then `scripts/gate`: Biome's format and lint over every module, the syntax of the other scripts, and `node --test tests/*.test.js`. `npm run format` fixes the format.
- `npm run browser`: `e2e/peon.spec.js` in Chromium over peon.gg's real functions, the migrations and a seeded local database (`npx playwright install --only-shell chromium` once). It fails on any console error, accessibility failure or sideways scroll. The server's output is in `e2e/results/server.log`.
- `node scripts/smoke.js`: what wow.cjber.dev must always answer (peon.gg's own repository checks peon.gg). `uptime.yml` runs it every 15 minutes and keeps an issue open while it fails.
- `wrangler pages dev site` (with `CURSEFORGE_API_KEY=...` from `pass show dev/CURSEFORGE_CORE_API_KEY` in the gitignored `.dev.vars`): serve the site and its functions locally. The local workerd may support only an older compatibility date than Cloudflare's: pass `--compatibility-date` with the date its error names. A new addon section needs `data-curseforge` on its `<article>` and a `data-downloads` element; nothing else lists the addons. Every published addon has a section, ForeverCore included. The production key is an encrypted variable on the Pages project, set only by the user.
- `node e2e/serve.js 8799`: the peon copy at https://localhost:8799 with the browser tests' players and requests. To act as a player, send their token from `e2e/seed.js` as the `__Host-session` cookie.
- [docs/operations.md](docs/operations.md): alerts, rollback and secrets for wow.cjber.dev.
- `scripts/sync-screenshots.sh`: copy each addon's `docs/screenshots/<name>.png` into `site/img/` and update the `<img>` sizes (needs `gh` and ImageMagick); `--check` exits 1 while a copy is stale. The weekly Screenshots workflow runs `--check`.
- `node scripts/og.js`: redraw `site/og.png`, the share card, with every addon's icon. Run it after adding an addon or changing an icon.
- `python3 scripts/sync-credits.py`: rebuild the Made with players section in `site/index.html` from each addon's `THIRD_PARTY.md` on main; `--check` exits 1 while it is stale. The weekly Screenshots workflow runs `--check`.

CI (`ci.yml`) runs `workflows` (actionlint, zizmor), `secrets` (gitleaks), `tests` (`scripts/gate`) and `browser` (`npm run browser`) on every pull request that is not a draft; the ruleset requires all four by name.

## peon.gg

peon.gg is developed and released from [cjber/peon.gg](https://github.com/cjber/peon.gg). The copy here (`peon/`, the board code in `lib/`, `db/` and their tests) does not deploy to it, so make peon.gg changes in that repository; CI still runs the copy's tests. `db/wrangler.jsonc` here names peon.gg's production database, so do not apply these migrations or run the database steps in `docs/operations.md` from this repository.

## Standards

- `repo-standards`: the RS-* requirements every cjber and agent-labs-dev repo meets; its `audit.py` checks this repo.
