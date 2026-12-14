// One request's page: the static template with the request's own title and description, for search
// results and link previews. The page's module fills in the rest. An AI agent gets it as markdown, at
// the same address with .md or when it asks for that type.

import { requestMarkdown, wantsMarkdown } from "../../../lib/board-markdown.js";
import { Refusal, visibleRequest } from "../../../lib/board.js";

export async function onRequestGet(context) {
  const { params, env, request } = context;
  const id = params.id.replace(/\.md$/, "");
  const page = (path) => env.ASSETS.fetch(new URL(path, request.url));
  let found;
  try {
    if (!/^[1-9]\d{0,14}$/.test(id)) throw new Refusal(404, "");
    if (id !== params.id || wantsMarkdown(request)) return await requestMarkdown(context, id);
    found = await visibleRequest(env.DB, Number(id));
  } catch (error) {
    if (!(error instanceof Refusal)) throw error;
    // Built from the asset's response, which carries the headers set in _headers.
    const missing = await page("/404");
    return new Response(missing.body, { status: 404, headers: missing.headers });
  }
  const { title, body } = found;
  const url = new URL(`/requests/${id}`, request.url).href;
  const set = (value) => ({ element: (element) => void element.setAttribute("content", value) });
  const html = new HTMLRewriter()
    .on("title", { element: (element) => void element.setInnerContent(`${title}, an addon request on peon.gg`) })
    .on('meta[name="description"], meta[property="og:description"]', set(body.slice(0, 155) || "An addon request for WoW: Forever."))
    .on('meta[property="og:title"]', set(title))
    .on('meta[property="og:url"]', set(url))
    .on('link[rel="canonical"], link[rel="alternate"]', { element: (element) => void element.setAttribute("href", url + (element.getAttribute("rel") === "alternate" ? ".md" : "")) })
    .on("h1", { element: (element) => void element.setInnerContent(title) })
    .on("#prompt", { element: (element) => void element.setInnerContent(`Read ${url}.md and build the addon it asks for.`) })
    .on("#request-body", { element: (element) => void element.setInnerContent(body) })
    .transform(await page("/requests/"));
  const response = new Response(html.body, html);
  response.headers.set("Vary", "Accept");
  return response;
}
