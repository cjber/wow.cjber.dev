// The parts of .agents/skills/peon-brand/SKILL.md that are plain facts about the files.
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const root = new URL("../peon/", import.meta.url);
const read = (path) => fs.readFileSync(new URL(path, root), "utf8");
const PAGES = ["index.html", "404.html", "route/index.html", "professions/index.html", "gathering/index.html"];
const SCRIPTS = ["home.js", "route/route.js", "professions/professions.js", "gathering/gathering.js", "lib/map.js"];
const css = read("tools.css").replace(/\/\*[\s\S]*?\*\//g, "");

test("the stylesheet keeps to the drawn style", () => {
  for (const property of ["gradient(", "text-shadow", "backdrop-filter", "text-transform", "letter-spacing", "@keyframes", "transition"]) {
    assert.ok(!css.includes(property), `tools.css uses ${property}`);
  }
  for (const [, shadow] of css.matchAll(/box-shadow:\s*([^;]+);/g)) assert.match(shadow, /^inset /, "only the map's edge is shaded");
  for (const [, radius] of css.matchAll(/border-radius:\s*([^;]+);/g)) {
    assert.ok(["0", "50%"].includes(radius), `border-radius ${radius}`);
  }
});

test("colours are named once, in :root", () => {
  const rules = css.replace(/:root\s*\{[^}]*\}/g, "");
  assert.deepEqual(rules.match(/#[0-9a-f]{3,8}\b(?=[^{}]*\})|rgba?\(|hsla?\(/gi) ?? [], []);
});

test("the stylesheet uses the three map faces and files that exist", () => {
  const faces = [...css.matchAll(/@font-face\s*\{[^}]*?font-family:\s*"([^"]+)"/g)].map((match) => match[1]);
  assert.deepEqual([...new Set(faces)].sort(), ["Grenze Gotisch", "IM Fell English", "IM Fell English SC"]);
  const files = new Set([...css.matchAll(/url\("([^"]+)"\)/g)].map((match) => match[1]));
  for (const path of files) assert.ok(fs.existsSync(new URL(path, root)), path);
  for (const folder of ["fonts", "glyphs"]) {
    for (const name of fs.readdirSync(new URL(`${folder}/`, root)).filter((entry) => !entry.endsWith(".txt"))) {
      assert.ok(files.has(`${folder}/${name}`), `${folder}/${name} is unused`);
    }
  }
});

test("no page loads a third-party file or styles itself inline", () => {
  for (const page of PAGES) {
    const html = read(page);
    const loaded = [...html.matchAll(/<(?:script|img|link)\b[^>]*>/g)].map(([tag]) => tag).filter((tag) => !tag.includes('rel="canonical"'));
    for (const tag of loaded) assert.doesNotMatch(tag, /(?:src|href)="(?:https?:)?\/\//, `${page}: ${tag}`);
    assert.doesNotMatch(html, /<style|\sstyle=/, page);
  }
});

test("pages share one header and footer", () => {
  const part = (html, tag) =>
    html
      .match(new RegExp(`<${tag} class="site-[\\s\\S]*?</${tag}>`))[0]
      .replaceAll(' aria-current="page"', "")
      .replace(/href="(?!https?:)[^"]*"/g, "href");
  const first = read(PAGES[0]);
  for (const page of PAGES) {
    for (const tag of ["header", "footer"]) assert.equal(part(read(page), tag), part(first, tag), `${page} ${tag}`);
  }
});

test("titles and descriptions are unique and fit a search result", () => {
  const titles = new Set();
  const descriptions = new Set();
  const indexed = PAGES.filter((page) => page !== "404.html");
  for (const page of indexed) {
    const html = read(page);
    const title = html.match(/<title>(.*?)<\/title>/)[1];
    const description = html.match(/<meta name="description" content="(.*?)">/)[1];
    assert.ok(title.length <= 65, `${page} title is ${title.length}`);
    assert.ok(description.length <= 160, `${page} description is ${description.length}`);
    titles.add(title);
    descriptions.add(description);
  }
  assert.equal(titles.size, indexed.length);
  assert.equal(descriptions.size, indexed.length);
});

test("no page or script contains a dash, arrow, middle dot or emoji", () => {
  for (const path of [...PAGES, ...SCRIPTS]) {
    const found = read(path).match(/[\u2013\u2014\u00b7\u2190-\u21ff\u2600-\u27bf]|&(?:mdash|ndash|middot|rarr);|\p{Extended_Pictographic}/u);
    assert.equal(found, null, `${path}: ${found?.[0]}`);
  }
});

test("the home page lists every zone the gathering maps can open", () => {
  const { zones } = JSON.parse(read("data/gathering.json"));
  const linked = [...read("index.html").matchAll(/href="gathering\/\?z=(\d+)"/g)].map((match) => Number(match[1]));
  assert.deepEqual([...new Set(linked)].sort((a, b) => a - b), Object.keys(zones).map(Number).sort((a, b) => a - b));
});

test("each line in _headers sets one header", () => {
  for (const line of read("_headers").split("\n").filter((text) => text.startsWith("  "))) {
    assert.equal(line.match(/(?:^|\s)[A-Z][A-Za-z-]+: /g)?.length, 1, line);
  }
});
