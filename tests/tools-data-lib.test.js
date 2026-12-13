import assert from "node:assert/strict";
import { test } from "node:test";
import { el, formatMoney, formatTime, loadData } from "../site/tools/lib/data.js";

class FakeElement {
  constructor(tag) {
    this.tagName = tag;
    this.attributes = {};
    this.dataset = {};
    this.children = [];
    this.listeners = [];
  }

  setAttribute(name, value) {
    this.attributes[name] = value;
  }

  addEventListener(type, listener) {
    this.listeners.push({ type, listener });
  }

  append(...nodes) {
    this.children.push(...nodes);
  }
}

function withFakeDocument(t) {
  const previous = globalThis.document;
  globalThis.document = { createElement: (tag) => new FakeElement(tag) };
  t.after(() => {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  });
}

test("formatTime shows seconds, minutes and hours", () => {
  const cases = [
    [0, "0s"],
    [45, "45s"],
    [59.4, "59s"],
    [89.6, "1m 30s"],
    [599, "9m 59s"],
    [3600, "1h 0m"],
    [7385, "2h 3m"],
    [172800, "48h 0m"],
    [-5, "0s"],
    [Number.NaN, "unknown"],
    [Number.POSITIVE_INFINITY, "unknown"],
    [undefined, "unknown"],
  ];
  for (const [seconds, expected] of cases) {
    assert.equal(formatTime(seconds), expected, String(seconds));
  }
});

test("formatMoney names the gold, silver and copper parts", () => {
  const cases = [
    [0, "0c"],
    [7, "7c"],
    [59.6, "60c"],
    [99.6, "1s"],
    [100, "1s"],
    [120, "1s 20c"],
    [10050, "1g 50c"],
    [10000, "1g"],
    [1234567, "123g 45s 67c"],
    [-12345, "-1g 23s 45c"],
    [-5, "-5c"],
    [-0.4, "0c"],
    [Number.NaN, "unknown"],
  ];
  for (const [copper, expected] of cases) {
    assert.equal(formatMoney(copper), expected, String(copper));
  }
});

test("loadData fetches the data file beside the module", async (t) => {
  const requested = [];
  const previous = globalThis.fetch;
  globalThis.fetch = async (input) => {
    requested.push(String(input));
    return { ok: true, status: 200, json: async () => ({ places: [{ id: "taxi2" }] }) };
  };
  t.after(() => {
    globalThis.fetch = previous;
  });

  assert.deepEqual(await loadData("travel.json"), { places: [{ id: "taxi2" }] });
  assert.equal(requested.length, 1);
  assert.match(requested[0], /\/site\/tools\/data\/travel\.json$/);
});

test("loadData throws on a bad status", async (t) => {
  const previous = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: false, status: 404, json: async () => ({}) });
  t.after(() => {
    globalThis.fetch = previous;
  });

  await assert.rejects(loadData("maps.json"), /maps\.json.*404/);
});

test("el maps props and children onto an element", (t) => {
  withFakeDocument(t);
  const clicks = [];
  const presses = [];

  const node = el(
    "div",
    {
      class: "panel",
      text: "Journey",
      dataset: { step: "1", mode: "flight" },
      "aria-live": "polite",
      onclick: () => clicks.push("click"),
      keydown: (event) => presses.push(event),
    },
    "Auberdine",
    null,
    ["to", el("span", { text: "Menethil" })],
  );

  assert.equal(node.tagName, "div");
  assert.equal(node.className, "panel");
  assert.equal(node.textContent, "Journey");
  assert.deepEqual(node.dataset, { step: "1", mode: "flight" });
  assert.equal(node.attributes["aria-live"], "polite");
  assert.equal(node.children.length, 3);
  assert.equal(node.children[0], "Auberdine");
  assert.equal(node.children[1], "to");
  assert.equal(node.children[2].tagName, "span");
  assert.equal(node.children[2].textContent, "Menethil");

  assert.deepEqual(node.listeners.map((listener) => listener.type), ["click", "keydown"]);
  node.listeners[0].listener();
  assert.deepEqual(clicks, ["click"]);
  node.listeners[1].listener("Enter");
  assert.deepEqual(presses, ["Enter"]);
});

test("el sets plain attributes and keeps zero values", (t) => {
  withFakeDocument(t);

  const link = el("a", { href: "route/", id: "plan", "data-count": 0, hidden: true, title: null });
  assert.equal(link.attributes.href, "route/");
  assert.equal(link.attributes.id, "plan");
  assert.equal(link.attributes["data-count"], "0");
  assert.equal(link.attributes.hidden, "");
  assert.equal("title" in link.attributes, false);
  assert.deepEqual(link.children, []);
});
