// Profession calculator page: loads professions.json and one profession file, then renders the plan.

import { el, formatMoney, loadData } from "../lib/data.js";
import { parseCopper, planProfession, skillRange } from "../lib/profession.js";

const PRICE_PREFIX = "wow-tools-price-";
const SOURCE_KINDS = ["trainer", "vendor", "drop", "known", "unknown"];
const DEFAULT_SOURCES = ["trainer", "vendor", "known"];
const KIND_LABELS = {
  trainer: "Trainer",
  vendor: "Vendor",
  drop: "Drop",
  unknown: "Source unknown",
  rank: "Rank",
};
const COLOUR_LABELS = { orange: "Orange", yellow: "Yellow", green: "Green" };
const PRICE_SOURCES = {
  yours: "your price",
  vendor: "vendor price",
  "vendor-value": "Priced at what a vendor pays, not a market price",
};

const elements = {
  form: document.getElementById("controls"),
  profession: document.getElementById("profession"),
  from: document.getElementById("from"),
  to: document.getElementById("to"),
  sell: document.getElementById("sell"),
  sources: [...document.querySelectorAll('input[name="source"]')],
  result: document.getElementById("result"),
};

const state = {
  slug: "",
  from: 1,
  to: 300,
  sell: false,
  sources: new Set(DEFAULT_SOURCES),
  prices: loadPrices(),
};

let professions = [];
const professionCache = new Map();
let loadToken = 0;
let rendered = Promise.resolve();
let copyText = "";

init();

async function init() {
  readQuery();
  let index;
  try {
    index = await loadData("professions.json");
  } catch {
    renderError("The profession data could not be loaded. Reload the page to try again.");
    return;
  }
  professions = index.professions;
  for (const entry of professions) {
    const option = el("option", { text: `${entry.name} (${entry.recipes} recipes)` });
    option.value = entry.slug;
    elements.profession.append(option);
  }
  if (!professions.some((entry) => entry.slug === state.slug)) state.slug = professions[0].slug;
  elements.profession.value = state.slug;
  syncControls();
  for (const control of [elements.profession, elements.from, elements.to, elements.sell, ...elements.sources]) {
    control.disabled = false;
  }
  bindControls();
  update();
}

function bindControls() {
  elements.form.addEventListener("submit", (event) => {
    event.preventDefault();
    update();
  });
  for (const input of [elements.profession, elements.from, elements.to, elements.sell, ...elements.sources]) {
    input.addEventListener("change", update);
  }
}

function readQuery() {
  const params = new URLSearchParams(location.search);
  state.slug = params.get("p") || "";
  Object.assign(state, skillRange(params.get("from"), params.get("to")));
  if (params.has("sources")) {
    const kinds = params.get("sources").split(",");
    state.sources = new Set(SOURCE_KINDS.filter((kind) => kinds.includes(kind)));
  }
  state.sell = params.get("sell") === "1";
}

function writeQuery() {
  const url = new URL(location.href);
  const params = url.searchParams;
  params.set("p", state.slug);
  params.set("from", String(state.from));
  params.set("to", String(state.to));
  params.set("sources", SOURCE_KINDS.filter((kind) => state.sources.has(kind)).join(","));
  params.set("sell", state.sell ? "1" : "0");
  history.replaceState(null, "", url);
}

function syncControls() {
  elements.from.value = String(state.from);
  elements.to.value = String(state.to);
  elements.sell.checked = state.sell;
  for (const input of elements.sources) input.checked = state.sources.has(input.value);
}

function readControls() {
  state.slug = elements.profession.value;
  Object.assign(state, skillRange(elements.from.value, elements.to.value));
  state.sell = elements.sell.checked;
  state.sources = new Set(elements.sources.filter((input) => input.checked).map((input) => input.value));
  syncControls();
}

function update() {
  rendered = refresh();
}

async function refresh() {
  readControls();
  writeQuery();
  const entry = professions.find((profession) => profession.slug === state.slug);
  state.slug = entry.slug;

  const token = ++loadToken;
  elements.result.setAttribute("aria-busy", "true");
  let data;
  try {
    data = await loadProfession(entry.slug);
  } catch {
    if (token === loadToken) renderError("The data for " + entry.name + " could not be loaded. Reload the page to try again.");
    return;
  }
  if (token !== loadToken) return;

  const sources = Object.fromEntries(SOURCE_KINDS.map((kind) => [kind, state.sources.has(kind)]));
  const plan = planProfession(data, entry.ranks, {
    from: state.from,
    to: state.to,
    prices: state.prices,
    sell: state.sell,
    sources,
  });
  elements.result.removeAttribute("aria-busy");
  render(plan, entry, data);
}

async function loadProfession(slug) {
  if (professionCache.has(slug)) return professionCache.get(slug);
  const data = await loadData("profession-" + slug + ".json");
  professionCache.set(slug, data);
  return data;
}

function render(plan, entry, data) {
  const children = [];
  const priceInputs = new Map();
  const focusItem = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.item : null;

  function priceField(id, name, noteText, unit) {
    const key = String(id);
    const noteId = "price-note-" + key;
    const note = el("span", { class: "price-source", id: noteId, text: noteText });
    const input = el("input", {
      type: "text",
      class: "price-input",
      "aria-label": "Price for " + name,
      "aria-describedby": noteId,
      placeholder: unit === null ? "Unknown" : formatMoney(unit),
      autocomplete: "off",
      spellcheck: "false",
      dataset: { item: key },
    });
    if (Object.hasOwn(state.prices, key)) input.value = formatMoney(state.prices[key]);
    input.addEventListener("change", () => changePrice(id, input, note));
    priceInputs.set(key, input);
    return el("span", { class: "price-cell" }, input, note);
  }

  const points = plan.steps.reduce((sum, step) => sum + (step.to - step.from), 0);
  const crafts = plan.steps.reduce((sum, step) => sum + step.crafts, 0);
  const unknownFees = plan.training.some((item) => item.fee === null);
  const unpricedCount = plan.unpriced.length;

  const totalNotes = [];
  if (unpricedCount > 0) {
    totalNotes.push("Excludes " + unpricedCount + " unpriced material" + (unpricedCount === 1 ? "" : "s"));
  }
  const vendorValued = plan.shopping.filter((row) => row.source === "vendor-value").length;
  if (vendorValued > 0) {
    totalNotes.push("Values " + vendorValued + " material" + (vendorValued === 1 ? "" : "s") + " at what a vendor pays; set your own prices below for a real cost");
  }
  if (unknownFees) totalNotes.push("Excludes unknown fees");
  children.push(
    el(
      "div",
      { class: "stat-row" },
      stat("Total cost", formatMoney(plan.total), totalNotes.length > 0 ? totalNotes.join(". ") + "." : ""),
      stat("Expected crafts", formatCrafts(crafts)),
      stat("Points planned", points + " of " + (state.to - state.from)),
    ),
  );

  if (plan.gaps.length > 0) {
    const ranges = plan.gaps
      .map(([start, end]) => (end - start === 1 ? "skill " + start : "skill " + start + " to " + (end - 1)))
      .join(", ");
    const points = plan.gaps.reduce((sum, [start, end]) => sum + (end - start), 0);
    children.push(
      el("p", {
        class: "notice",
        text: "No recipe in these sources covers " + ranges + ", so the plan leaves " + (points === 1 ? "that point" : "those points") + " out.",
      }),
    );
  }
  if (plan.unpriced.length > 0) {
    const names = plan.unpriced.map((id) => itemName(data, id)).join(", ");
    const them = plan.unpriced.length > 1 ? "them" : "it";
    children.push(
      el("p", {
        class: "notice",
        text: "No price for " + names + ", so the total leaves " + them + " out. Set a price in the shopping list to include " + them + ".",
      }),
    );
  }
  if (unknownFees) {
    children.push(
      el("p", {
        class: "notice",
        text: "Some learn fees are unknown, so the total leaves them out. The training list marks them.",
      }),
    );
  }
  if (state.sell) {
    children.push(
      el("p", {
        class: "notice",
        text: "Crafts are valued at what a vendor pays; an output reused later is charged back at that value.",
      }),
    );
  }

  if (plan.steps.length === 0) {
    children.push(
      el("p", {
        class: "notice",
        text: "No planned point has a recipe you can use. Try another profession, a wider skill range, or more recipe sources.",
      }),
    );
  } else {
    const groups = [];
    for (const step of plan.steps) {
      const colour = colourAt(step.recipe.thresholds, step.from);
      const last = groups[groups.length - 1];
      if (last && last.recipe.id === step.recipe.id && last.to === step.from) {
        last.to = step.to;
        last.crafts += step.crafts;
        last.cost += step.cost;
        if (last.colours[last.colours.length - 1] !== colour) last.colours.push(colour);
      } else {
        groups.push({
          recipe: step.recipe,
          from: step.from,
          to: step.to,
          crafts: step.crafts,
          cost: step.cost,
          colours: [colour],
        });
      }
    }
    const list = el("ol", { class: "step-list" });
    for (const group of groups) {
      list.append(
        el(
          "li",
          { class: "step" },
          ...group.colours.map((colour) =>
            el("span", { class: "chip is-" + colour, text: COLOUR_LABELS[colour] }),
          ),
          el("span", { class: "step-title", text: group.recipe.name }),
          el("span", {
            class: "step-meta",
            text: "Skill " + group.from + " to " + group.to + ", " + formatCrafts(group.crafts),
          }),
          el("span", { class: "step-spacer" }),
          el("span", { class: "step-cost", text: formatMoney(group.cost) }),
        ),
      );
    }
    children.push(
      section("steps", "Skill steps",
        el("p", { class: "hint", text: "Orange always gains a point. Yellow and green can fail, so the crafts are an average." }),
        list),
    );
  }

  if (plan.intermediate.length > 0) {
    const list = el("ul", { class: "step-list" });
    for (const item of plan.intermediate) {
      list.append(
        el(
          "li",
          { class: "step" },
          el("span", { class: "chip", text: "Intermediate" }),
          el("span", { class: "step-title", text: item.recipe.name }),
          el("span", { class: "step-meta", text: formatCrafts(item.crafts) }),
          el("span", { class: "step-spacer" }),
        ),
      );
    }
    children.push(
      section("intermediate", "Intermediates to make",
        el("p", {
          class: "hint",
          text: "These supply the skill steps above. Making them adds no skill points to the plan, and anything already made is used before more is bought.",
        }),
        list),
    );
  }

  if (plan.training.length > 0) {
    const list = el("ul", { class: "step-list" });
    for (const item of plan.training) {
      list.append(
        el(
          "li",
          { class: "step" },
          el("span", { class: "chip", text: KIND_LABELS[item.kind] }),
          el("span", { class: "step-title", text: item.name }),
          item.kind === "rank" && item.level > 0
            ? el("span", { class: "step-meta", text: "Level " + item.level })
            : null,
          el("span", { class: "step-spacer" }),
          el("span", { class: "step-cost", text: feeText(item) }),
        ),
      );
    }
    children.push(section("training", "Training", list));
  }

  if (plan.shopping.length > 0) {
    const table = el(
      "table",
      { class: "data-table" },
      el("caption", { text: "Quantities round up to whole items. Type a price as 1g 20s 5c or in copper; your prices stay in this browser." }),
      el(
        "thead",
        {},
        el(
          "tr",
          {},
          el("th", { scope: "col", text: "Item" }),
          el("th", { scope: "col", class: "num", text: "Quantity" }),
          el("th", { scope: "col", text: "Price each" }),
          el("th", { scope: "col", class: "num", text: "Total" }),
        ),
      ),
    );
    const body = el("tbody");
    for (const row of plan.shopping) {
      const name = itemName(data, row.item);
      body.append(
        el(
          "tr",
          {},
          el("th", { scope: "row", text: name }),
          el("td", { class: "num", text: String(row.quantity) }),
          el("td", {}, priceField(row.item, name, PRICE_SOURCES[row.source] ?? "", row.unit)),
          el("td", { class: "num", text: row.total === null ? "Unknown" : formatMoney(row.total) }),
        ),
      );
    }
    table.append(body);

    const copy = el("button", { class: "button", type: "button", text: "Copy shopping list" });
    copy.id = "copy-shopping";
    // Keep focus in a price field until the click: committing a price redraws the plan and this button.
    copy.addEventListener("mousedown", (event) => event.preventDefault());
    copy.addEventListener("click", copyShopping);
    copyText = textFor(plan, entry, data);
    children.push(section("shopping", "Shopping list", table, el("div", { class: "copy-row" }, copy)));
  }

  const shoppingIds = new Set(plan.shopping.map((row) => String(row.item)));
  const professionItems = new Set();
  for (const recipe of data.recipes) {
    for (const [id] of recipe.reagents) professionItems.add(String(id));
    if (recipe.output !== null) professionItems.add(String(recipe.output[0]));
  }
  const saved = Object.keys(state.prices).filter((id) => professionItems.has(id));
  if (saved.length > 0) {
    const unused = saved
      .filter((id) => !shoppingIds.has(id))
      .sort((a, b) => itemName(data, a).localeCompare(itemName(data, b)));
    const list = el("ul", { class: "step-list" });
    for (const id of unused) {
      const name = itemName(data, id);
      list.append(
        el(
          "li",
          { class: "step" },
          el("span", { class: "step-title", text: name }),
          el("span", { class: "step-spacer" }),
          priceField(id, name, "saved, not in this plan", null),
        ),
      );
    }
    const clear = el("button", { class: "button-quiet", type: "button", text: "Clear my prices" });
    clear.addEventListener("click", () => {
      for (const id of saved) {
        delete state.prices[id];
        savePrice(id, null);
      }
      update();
    });
    children.push(
      section(
        "saved-prices",
        "Your prices",
        unused.length > 0
          ? list
          : el("p", { class: "hint", text: "Every price you saved is in the shopping list." }),
        el("div", { class: "copy-row" }, clear),
      ),
    );
  }

  elements.result.replaceChildren(...children);
  if (focusItem && priceInputs.has(focusItem)) priceInputs.get(focusItem).focus();
}

function stat(label, value, note) {
  const node = el("div", { class: "stat" }, el("span", { text: label }), el("strong", { text: value }));
  if (note) node.append(el("span", { class: "stat-note", text: note }));
  return node;
}

function section(key, title, ...content) {
  return el(
    "section",
    { class: "result-section", "aria-labelledby": key + "-title" },
    el("h2", { id: key + "-title", text: title }),
    ...content,
  );
}

function changePrice(item, input, note) {
  const id = String(item);
  const raw = input.value.trim();
  if (raw === "") {
    delete state.prices[id];
    savePrice(id, null);
    update();
    return;
  }
  const copper = parseCopper(raw);
  if (copper === null) {
    input.setAttribute("aria-invalid", "true");
    note.textContent = "Use copper, or 1g 20s 5c.";
    note.classList.add("is-error");
    return;
  }
  input.removeAttribute("aria-invalid");
  state.prices[id] = copper;
  savePrice(id, copper);
  update();
}

function textFor(plan, entry, data) {
  const lines = [entry.name + ": skill " + state.from + " to " + state.to];
  for (const row of plan.shopping) {
    const name = itemName(data, row.item);
    if (row.unit === null) {
      lines.push(row.quantity + " x " + name + ": price unknown");
    } else {
      const source = row.source === "vendor-value" ? ", vendor value, not a market price" : "";
      lines.push(
        row.quantity + " x " + name + ": " + formatMoney(row.unit) + " each" + source + ", " + formatMoney(row.total),
      );
    }
  }
  const roughTotal = plan.unpriced.length > 0 || plan.training.some((item) => item.fee === null);
  lines.push("Total: " + formatMoney(plan.total) + (roughTotal ? " (known prices only)" : ""));
  if (plan.training.length > 0) {
    lines.push("", "Training:");
    for (const item of plan.training) {
      const level = item.kind === "rank" && item.level > 0 ? " (level " + item.level + ")" : "";
      lines.push(item.name + level + ": " + (item.kind === "rank" && item.fee === 0 ? "free" : item.fee === null ? "fee unknown" : formatMoney(item.fee)));
    }
  }
  return lines.join("\n");
}

async function copyShopping() {
  document.activeElement.blur();
  await rendered;
  const button = document.getElementById("copy-shopping");
  if (!button) return;
  button.focus();
  try {
    await navigator.clipboard.writeText(copyText);
    button.textContent = "Copied";
    setTimeout(() => {
      button.textContent = "Copy shopping list";
    }, 2000);
  } catch {
    const area = el("textarea", {
      class: "notice",
      readonly: true,
      rows: "6",
      "aria-label": "Shopping list to copy by hand",
    });
    area.value = copyText;
    button.after(area);
    area.focus();
    area.select();
  }
}

function renderError(message) {
  elements.result.removeAttribute("aria-busy");
  elements.result.replaceChildren(el("p", { class: "error", text: message }));
}

function loadPrices() {
  const prices = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith(PRICE_PREFIX)) continue;
      const copper = Number(localStorage.getItem(key));
      if (Number.isFinite(copper) && copper >= 0) prices[key.slice(PRICE_PREFIX.length)] = copper;
    }
  } catch {
    // Storage can be blocked; prices then last for this visit only.
  }
  return prices;
}

function savePrice(id, copper) {
  try {
    if (copper === null) localStorage.removeItem(PRICE_PREFIX + id);
    else localStorage.setItem(PRICE_PREFIX + id, String(copper));
  } catch {
    // Storage can be blocked; the plan still uses the price held in memory.
  }
}

function formatCrafts(crafts) {
  const rounded = Math.round(crafts * 10) / 10;
  return (Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1)) + (rounded === 1 ? " craft" : " crafts");
}

function feeText(item) {
  if (item.kind === "rank" && item.fee === 0) return "Free";
  return item.fee === null ? "Fee unknown" : formatMoney(item.fee);
}

function colourAt(thresholds, skill) {
  if (skill < thresholds[1]) return "orange";
  if (skill < thresholds[2]) return "yellow";
  return "green";
}

function itemName(data, id) {
  return data.items[String(id)].name;
}
