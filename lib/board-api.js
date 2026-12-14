// The routes under peon.gg/api, over board.js and session.js.

import { addBuild, addComment, addReport, addRequest, hide, now, readBoard, readRequest, refreshBuild, Refusal, setClaim, setMark, setPick, setVote } from "./board.js";
import { findAddon, readAddons } from "./curseforge.js";
import { currentUser, deleteAccount, endSession, finishLogin, requireUser, startLogin } from "./session.js";

const BUILD_FRESH_SECONDS = 3600;

const json = (body, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const publicUser = (user) => user && { name: user.name, admin: user.admin };

// A line in the site's own Discord channel for everything new, which is how it is moderated.
function announce({ env, waitUntil, url }, text, request) {
  const content = `${text}\n<${new URL(`/requests/${request}`, url)}>`.slice(0, 1900);
  const send = fetch(env.DISCORD_WEBHOOK_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content, allowed_mentions: { parse: [] } }),
  }).then((response) => {
    if (!response.ok) throw new Error(`Discord answered ${response.status} for the webhook`);
  });
  waitUntil(send.catch((error) => console.error(error.message)));
}

async function refreshStale({ env, waitUntil }, builds) {
  const stale = builds.filter((build) => build.checked < now() - BUILD_FRESH_SECONDS);
  if (!stale.length) return;
  const work = readAddons(stale.map((build) => build.project), env.CURSEFORGE_API_KEY).then((addons) => Promise.all(addons.map((addon) => refreshBuild(env.DB, addon))));
  waitUntil(work.catch((error) => console.error(error.message)));
}

const toggle = (change) => async (call, id, kind) => {
  await change(call.env.DB, requireUser(call.user), id, kind, call.method === "PUT");
  return json({});
};

// [method, path, handler]. A :id in the path is a positive integer, handed over as a number.
const ROUTES = [
  ["GET", "/api/board", async ({ env, user }) => json({ me: publicUser(user), ...(await readBoard(env.DB, user)) })],
  [
    "GET",
    "/api/requests/:id",
    async (call, id) => {
      const page = await readRequest(call.env.DB, id, call.user);
      await refreshStale(call, page.builds);
      return json({ me: publicUser(call.user), ...page });
    },
  ],
  [
    "POST",
    "/api/requests",
    async (call) => {
      const user = requireUser(call.user);
      const { id, title } = await addRequest(call.env.DB, user, await call.body());
      announce(call, `${user.name} asked for: ${title}`, id);
      return json({ id }, 201);
    },
  ],
  ["PUT|DELETE", "/api/requests/:id/vote", toggle((db, user, id, _, on) => setVote(db, user, id, on))],
  [
    "PUT|DELETE",
    "/api/requests/:id/claim",
    async (call, id) => {
      const user = requireUser(call.user);
      const on = call.method === "PUT";
      const { title } = await setClaim(call.env.DB, user, id, on);
      if (on) announce(call, `${user.name} is building: ${title}`, id);
      return json({});
    },
  ],
  [
    "POST",
    "/api/requests/:id/builds",
    async (call, id) => {
      const user = requireUser(call.user);
      const { request, addon } = await addBuild(call.env.DB, user, id, await call.body(), (link) => findAddon(link, call.env.CURSEFORGE_API_KEY));
      announce(call, `${user.name} added ${addon.name} by ${addon.author} to: ${request.title}`, id);
      return json({}, 201);
    },
  ],
  [
    "POST",
    "/api/requests/:id/comments",
    async (call, id) => {
      const user = requireUser(call.user);
      const { request, build, body } = await addComment(call.env.DB, user, id, await call.body());
      announce(call, `${user.name} on ${build?.name ?? request.title}: ${body}`, id);
      return json({}, 201);
    },
  ],
  ["PUT|DELETE", "/api/builds/:id/pick", toggle((db, user, id, _, on) => setPick(db, user, id, on))],
  ["PUT|DELETE", "/api/builds/:id/marks/:word", toggle(setMark)],
  [
    "POST",
    "/api/reports",
    async (call) => {
      const user = requireUser(call.user);
      const input = await call.body();
      const { request, reason } = await addReport(call.env.DB, user, input);
      announce(call, `Report from ${user.name} about ${input.kind} ${input.id}: ${reason}`, request);
      return json({}, 201);
    },
  ],
  [
    "DELETE",
    "/api/:word/:id",
    async (call, table, id) => {
      await hide(call.env.DB, requireUser(call.user), table, id);
      return json({});
    },
  ],
  ["GET", "/api/me", ({ user }) => json({ me: publicUser(user) })],
  ["DELETE", "/api/me", ({ user, env }) => deleteAccount(user, env)],
  ["GET", "/api/login", ({ url, env }) => startLogin(url, env)],
  ["GET", "/api/login/callback", ({ request, url, env }) => finishLogin(request, url, env)],
  ["POST", "/api/logout", ({ request, env }) => endSession(request, env)],
].map(([methods, path, handler]) => ({
  methods: methods.split("|"),
  pattern: new RegExp(`^${path.replaceAll(":id", "([1-9]\\d{0,14})").replaceAll(":word", "([a-z]+)")}$`),
  handler,
}));

async function readBody(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    body = null;
  }
  if (typeof body !== "object" || body === null) throw new Refusal(400, "That could not be read. Reload the page and try again.");
  return body;
}

export async function handle({ request, env, waitUntil }) {
  const url = new URL(request.url);
  const { method } = request;
  try {
    const route = ROUTES.find((entry) => entry.methods.includes(method) && entry.pattern.test(url.pathname));
    if (!route) throw new Refusal(404, "There is nothing here.");
    // A browser names the page a write comes from; anything but this site is refused.
    if (method !== "GET" && request.headers.get("Origin") !== url.origin) throw new Refusal(403, "That came from another site.");
    const user = await currentUser(request, env);
    const parts = url.pathname.match(route.pattern).slice(1).map((part) => (/^\d/.test(part) ? Number(part) : part));
    return await route.handler({ request, env, waitUntil, url, method, user, body: () => readBody(request) }, ...parts);
  } catch (error) {
    if (error instanceof Refusal) return json({ error: error.message }, error.status);
    console.error(error);
    return json({ error: "Something went wrong here. Try again in a minute." }, 500);
  }
}
