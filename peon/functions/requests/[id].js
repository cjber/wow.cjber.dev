// One request's page: the static template with the request's own title and description, for search
// results and link previews. The page's module fills in the rest.

import { readRequest, Refusal } from "../../../lib/board.js";

export async function onRequestGet({ params, env, request }) {
  const page = (path) => env.ASSETS.fetch(new URL(path, request.url));
  let data;
  try {
    if (!/^[1-9]\d{0,14}$/.test(params.id)) throw new Refusal(404, "");
    data = await readRequest(env.DB, Number(params.id), null);
  } catch (error) {
    if (!(error instanceof Refusal)) throw error;
    return new Response((await page("/404")).body, { status: 404, headers: { "Content-Type": "text/html; charset=utf-8" } });
  }
  const { title, body } = data.request;
  const url = new URL(`/requests/${params.id}`, request.url).href;
  const set = (value) => ({ element: (element) => void element.setAttribute("content", value) });
  return new HTMLRewriter()
    .on("title", { element: (element) => void element.setInnerContent(`${title}, an addon request on peon.gg`) })
    .on('meta[name="description"], meta[property="og:description"]', set(body.slice(0, 155) || "An addon request for WoW: Forever."))
    .on('meta[property="og:title"]', set(title))
    .on('meta[property="og:url"]', set(url))
    .on('link[rel="canonical"]', { element: (element) => void element.setAttribute("href", url) })
    .on("h1", { element: (element) => void element.setInnerContent(title) })
    .on("#request-body", { element: (element) => void element.setInnerContent(body) })
    .transform(await page("/requests/"));
}
