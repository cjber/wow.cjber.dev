# Agents guide

The site of the owner's WoW: Forever addons at wow.cjber.dev. Cloudflare Pages (project `wow-cjber-dev`) deploys `site/` from `main` with no build step and previews every branch. Pages Functions in `functions/` (shared code in `lib/stats.js`) fill in live CurseForge download counts and serve `/stats.json` and the shields badges under `/badges/`. `site/_redirects` sends the addresses of the tools that used to be here to https://peon.gg/, which is served from `cjber/peon.gg`. `pages.yml` also publishes `site/` to GitHub Pages at cjber.github.io/wow.cjber.dev, a static mirror without the functions.

## Commands

- `npm ci`, then `scripts/gate`: Biome's format and lint over every module and the syntax of the other scripts. `npm run format` fixes the format.
- `npm run test:browser` checks the addon directory and profile links in headless Chromium. Install it once with `npx playwright install --only-shell chromium`.
- `node scripts/smoke.js`: what wow.cjber.dev must always answer. `uptime.yml` runs it every 15 minutes and keeps an issue open while it fails.
- `wrangler pages dev site` (with `CURSEFORGE_API_KEY=...` from `pass show dev/CURSEFORGE_CORE_API_KEY` in the gitignored `.dev.vars`): serve the site and its functions locally. The local workerd may support only an older compatibility date than Cloudflare's: pass `--compatibility-date` with the date its error names. A new addon section needs `data-curseforge` on its `<article>` and a `data-downloads` element; nothing else lists the addons. Every published addon has a section, ForeverCore included. The production key is an encrypted variable on the Pages project, set only by the user.
- [docs/operations.md](docs/operations.md): releases, alerts, rollback and the secret.
- `scripts/sync-screenshots.sh`: copy each addon's `docs/screenshots/<name>.png` into `site/img/` and update the `<img>` sizes (needs `gh` and ImageMagick); `--check` exits 1 while a copy is stale. The weekly Screenshots workflow runs `--check`.
- `node scripts/og.js`: redraw `site/og.png`, the share card, with every addon's icon. Run it after adding an addon or changing an icon.
- `python3 scripts/sync-credits.py`: rebuild the Made with players section in `site/index.html` from each addon's `THIRD_PARTY.md` on main; `--check` exits 1 while it is stale. The weekly Screenshots workflow runs `--check`.

CI (`ci.yml`) runs `workflows` (actionlint, zizmor), `secrets` (gitleaks), `tests` (`scripts/gate`) and `browser` (`npm run test:browser`) on every pull request that is ready for review. The ruleset requires them by name.

## Standards

- `repo-standards`: the RS-* requirements every cjber and agent-labs-dev repo meets; its `audit.py` checks this repo.
