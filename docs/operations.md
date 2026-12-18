# Running the site

wow.cjber.dev stores nothing: it is static files and three functions that read download counts from CurseForge.

## Releasing

Cloudflare Pages (project `wow-cjber-dev`) deploys `main` within a minute or two of a merge. Nothing else deploys it. After a merge, run `node scripts/smoke.js`.

## When something is wrong

A GitHub issue, "A live site is down", opens when `uptime.yml` cannot get wow.cjber.dev or its download counts after three tries, and closes itself. The workflow is scheduled every 15 minutes and GitHub can start it late. GitHub also turns schedules off after 60 days without a commit: enable it again under Actions.

Then:

- See what the functions log: `npx wrangler pages deployment tail --project-name wow-cjber-dev`.
- Undo a release: in the Cloudflare dashboard open the Pages project, Deployments, and choose Rollback on the last good one. Then revert the commit on `main`, or the next merge brings the fault back.
- Only downloads are failing: CurseForge is down or refuses the key. The page keeps the counts committed in `index.html`.

## Secrets

`CURSEFORGE_API_KEY` is an encrypted variable on the `wow-cjber-dev` Pages project, set only by the owner. To replace it, make the new value at console.curseforge.com, set it under the project's Settings, Variables and Secrets, and deploy again.
