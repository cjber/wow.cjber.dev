// Profession skill-up planner.
//
// A profession file holds every recipe and every item's vendor prices; professions.json holds
// each rank's cap, fee and required skill. The planner walks the skill range one point at a
// time and uses dynamic programming over (skill, recipe in hand) to choose the cheapest recipe
// for each point, paying a recipe's learn fee when it is switched to.
//
// A reagent the profession can make is priced at the cheaper of buying it and crafting it, so a
// recipe's real cost includes the materials behind its intermediates. Recipes on an hour or
// longer cooldown cannot carry a level and are left out.

const MIN_SKILL = 1;
const MAX_SKILL = 300;
const LONG_COOLDOWN = 3600;

const DEFAULT_SOURCES = {
  trainer: true,
  vendor: true,
  drop: false,
  quest: false,
  known: true,
  unknown: false,
};

export function planProfession(data, ranks, options = {}) {
  const prices = options.prices || {};
  const sources = { ...DEFAULT_SOURCES, ...(options.sources || {}) };
  const sell = options.sell === true;
  const from = options.from ?? MIN_SKILL;
  const to = options.to ?? MAX_SKILL;

  const empty = { steps: [], gaps: [], training: [], shopping: [], total: 0, unpriced: [], intermediate: [] };
  if (to <= from) return empty;

  const { prepared, producers } = prepareRecipes(data.recipes, data.items, sources, sell);
  const { limit, rankTraining } = prepareRanks(ranks, from, to);

  const gaps = [];
  if (limit < to) gaps.push([limit, to]);

  const pricing = createPricing(data.items, prices, prepared, producers);
  const levels = Array.from({ length: limit - from + 1 }, () => new Map());
  levels[0].set(-1, { cost: 0, prevSkill: null, prevRecipe: null, crafts: 0 });

  let blockedFrom = null;
  for (let skill = from; skill < limit; skill++) {
    const states = levels[skill - from];
    const candidates = [];
    for (let index = 0; index < prepared.length; index++) {
      const entry = prepared[index];
      if (skill >= entry.minSkill && skill < entry.grey) candidates.push(index);
    }

    if (candidates.length === 0) {
      if (blockedFrom === null) blockedFrom = skill;
      const next = levels[skill + 1 - from];
      for (const [key, state] of states) {
        const held = next.get(key);
        if (!held || state.cost < held.cost) {
          next.set(key, { cost: state.cost, prevSkill: skill, prevRecipe: key, crafts: 0 });
        }
      }
      continue;
    }

    if (blockedFrom !== null) {
      gaps.push([blockedFrom, skill]);
      blockedFrom = null;
    }

    const context = pricing.contextFor(skill);
    const costs = [];
    const priced = [];
    for (const index of candidates) {
      const cost = pricing.candidateCost(index, context);
      const entry = { index, cost, crafts: 1 / chanceAt(prepared[index], skill) };
      costs.push(entry);
      if (cost.missing.length === 0) priced.push(entry);
    }
    // An unpriced reagent is unknown rather than free, so a recipe that needs one is only used
    // where no fully priced recipe can give the point. With only unpriced recipes to choose from,
    // the fewest expected crafts decides; equal counts fall back to the fee.
    let usable = priced;
    if (priced.length === 0) {
      const fewest = Math.min(...costs.map((entry) => entry.crafts));
      usable = costs.filter((entry) => entry.crafts <= fewest + 1e-9);
    }

    let best = null;
    let second = null;
    for (const [key, state] of states) {
      if (best === null || state.cost < best.cost) {
        if (best !== null) second = best;
        best = { key, cost: state.cost };
      } else if (key !== best.key && (second === null || state.cost < second.cost)) {
        second = { key, cost: state.cost };
      }
    }

    for (const { index, cost, crafts } of usable) {
      const entry = prepared[index];
      // A step never costs less than one copper per point: selling can pay a craft back, and an
      // unpriced reagent is unknown rather than free, so neither may make the plan cost nothing.
      const stepCost = priced.length === 0 ? 1 : Math.max(1, crafts * cost.copper);
      // A hair per expected craft breaks ties towards fewer crafts when all costs are unknown.
      const comparison = stepCost + crafts * 1e-9;

      let baseCost = Infinity;
      let baseKey = -1;
      const same = states.get(index);
      if (same && same.cost < baseCost) {
        baseCost = same.cost;
        baseKey = index;
      }
      const other = best !== null && best.key !== index ? best : second;
      if (other) {
        const switched = other.cost + (entry.fee === null ? 0 : entry.fee);
        if (switched < baseCost) {
          baseCost = switched;
          baseKey = other.key;
        }
      }

      const target = skill + 1;
      const next = levels[target - from];
      const totalCost = baseCost + comparison;
      const held = next.get(index);
      if (!held || totalCost < held.cost) {
        next.set(index, { cost: totalCost, prevSkill: skill, prevRecipe: baseKey, crafts });
      }
    }
  }
  if (blockedFrom !== null) gaps.push([blockedFrom, limit]);

  let endKey = -1;
  let endCost = Infinity;
  for (const [key, state] of levels[limit - from]) {
    if (state.cost < endCost) {
      endCost = state.cost;
      endKey = key;
    }
  }

  const transitions = [];
  let skill = limit;
  let key = endKey;
  while (skill > from) {
    const state = levels[skill - from].get(key);
    if (state.prevSkill === null) break;
    const previousSkill = state.prevSkill;
    if (!gaps.some(([start, end]) => previousSkill >= start && previousSkill < end)) {
      transitions.unshift({ index: key, from: previousSkill, to: skill, crafts: state.crafts });
    }
    skill = previousSkill;
    key = state.prevRecipe;
  }

  const { finalTransitions, purchases, intermediates } = planMaterials(transitions, prepared, pricing);

  const merged = [];
  for (const transition of finalTransitions) {
    const colour = colourAt(prepared[transition.index], transition.from);
    const last = merged[merged.length - 1];
    if (last && last.index === transition.index && last.to === transition.from && last.colour === colour) {
      last.to = transition.to;
      last.crafts += transition.crafts;
      last.cost += transition.cost;
    } else {
      merged.push({ ...transition, colour });
    }
  }

  const steps = merged.map((step) => ({
    recipe: prepared[step.index].recipe,
    from: step.from,
    to: step.to,
    crafts: step.crafts,
    cost: step.cost,
  }));

  const usedIndices = [];
  for (const transition of finalTransitions) {
    if (!usedIndices.includes(transition.index)) usedIndices.push(transition.index);
  }
  for (const index of intermediates.keys()) {
    if (!usedIndices.includes(index)) usedIndices.push(index);
  }

  const training = [];
  let total = 0;
  if (finalTransitions.length > 0) {
    for (const rank of rankTraining) {
      training.push(rank);
      total += rank.fee;
    }
    for (const index of usedIndices) {
      const entry = prepared[index];
      if (entry.kind === "known") continue;
      training.push({ kind: entry.kind, name: entry.recipe.name, fee: entry.fee });
      if (entry.fee !== null) total += entry.fee;
    }
    for (const transition of finalTransitions) total += transition.cost;
  }

  const shopping = shoppingRows(purchases, data.items, pricing.resolvePrice);
  const unpriced = shopping
    .filter((row) => row.unit === null)
    .map((row) => row.item)
    .sort((a, b) => String(a).localeCompare(String(b), "en", { numeric: true }));
  const intermediate = [...intermediates].map(([index, crafts]) => ({
    recipe: prepared[index].recipe,
    crafts,
  }));

  return { steps, gaps, training, shopping, total, unpriced, intermediate };
}

function prepareRecipes(recipes, items, sources, sell) {
  const prepared = [];
  for (const recipe of recipes) {
    const { kind, fee, skill } = recipe.learn;
    if (!sources[kind]) continue;
    if (recipe.cooldown >= LONG_COOLDOWN) continue;

    const [orange, yellow, green, grey] = recipe.thresholds;
    // A grey at or below the yellow cannot give a chance; drop the recipe rather than divide by zero.
    if (grey <= yellow) continue;
    const minSkill = Math.max(orange, skill ?? orange);
    if (minSkill >= grey) continue;

    const outputId = recipe.output === null ? null : String(recipe.output[0]);
    const outputQty = recipe.output === null ? 0 : recipe.output[1];
    let sellCredit = 0;
    if (sell && outputId !== null) {
      const output = items[outputId];
      if (output.sell !== null) sellCredit = output.sell * outputQty;
    }

    prepared.push({
      recipe,
      kind,
      fee,
      yellow,
      green,
      grey,
      minSkill,
      reagents: recipe.reagents.map(([id, quantity]) => [String(id), quantity]),
      outputId,
      outputQty,
      sellCredit,
    });
  }

  const producers = new Map();
  prepared.forEach((entry, index) => {
    if (entry.outputId === null) return;
    if (!producers.has(entry.outputId)) producers.set(entry.outputId, []);
    producers.get(entry.outputId).push(index);
  });
  return { prepared, producers };
}

// Every profession starts with Apprentice, which caps at 75 and is already held at skill 1; the
// data lists the ranks above it, so add it to know where the first listed rank begins.
function prepareRanks(ranks, from, to) {
  if (ranks.length === 0) return { limit: to, rankTraining: [] };
  const list = ranks[0].cap > 75 ? [{ cap: 75, fee: 0, skill: 0 }, ...ranks] : ranks;

  // The rank whose cap covers the starting skill is already held. Every rank above it is bought
  // on the way when the target passes the cap below it; a target past the highest cap stops there.
  let limit = to;
  const rankTraining = [];
  const held = list.findIndex((rank) => rank.cap >= from);
  for (let i = held + 1; i < list.length; i++) {
    if (list[i - 1].cap >= limit) break;
    rankTraining.push({ kind: "rank", name: `Rank to ${list[i].cap}`, fee: list[i].fee });
  }
  const highest = list[list.length - 1].cap;
  if (limit > highest) limit = highest;
  return { limit, rankTraining };
}

// What one unit of an item costs: buy it, or craft it when that is cheaper and possible at this
// skill. Only a fully priced craft may undercut a buy price; an unpriced craft is a fallback.
function createPricing(items, prices, prepared, producers) {
  const priceCache = new Map();
  const contexts = new Map();

  function resolvePrice(id) {
    const key = String(id);
    if (priceCache.has(key)) return priceCache.get(key);
    let price = null;
    if (Object.hasOwn(prices, key)) price = { copper: prices[key], source: "yours" };
    else {
      const item = items[key];
      if (item.vendor !== null) price = { copper: item.vendor, source: "vendor" };
      else if (item.sell !== null) price = { copper: item.sell, source: "vendor-value" };
    }
    priceCache.set(key, price);
    return price;
  }

  function contextFor(skill) {
    let context = contexts.get(skill);
    if (!context) {
      context = { skill, items: new Map() };
      contexts.set(skill, context);
    }
    return context;
  }

  function buyResult(key, price) {
    if (price === null) return { unit: null, source: null, via: null, index: null, missing: [key] };
    return { unit: price.copper, source: price.source, via: "buy", index: null, missing: [] };
  }

  function acquireInner(key, context, visiting) {
    if (visiting.has(key)) return buyResult(key, resolvePrice(key));

    const list = producers.get(key);
    let priced = null;
    let unpriced = null;
    if (list) {
      visiting.add(key);
      for (const index of list) {
        const producer = prepared[index];
        if (producer.minSkill > context.skill) continue;
        const cost = reagentCost(index, context, visiting);
        if (cost.missing.length > 0) {
          unpriced ??= { missing: cost.missing, index };
          continue;
        }
        const unit = cost.copper / producer.outputQty;
        if (priced === null || unit < priced.unit) priced = { unit, index };
      }
      visiting.delete(key);
    }

    const price = resolvePrice(key);
    if (priced !== null && (price === null || priced.unit < price.copper)) {
      return { unit: priced.unit, source: "craft", via: "craft", index: priced.index, missing: [] };
    }
    if (price !== null) return buyResult(key, price);
    if (unpriced !== null) {
      return { unit: null, source: null, via: "craft", index: unpriced.index, missing: unpriced.missing };
    }
    return buyResult(key, null);
  }

  function acquire(key, context) {
    if (context.items.has(key)) return context.items.get(key);
    const result = acquireInner(key, context, new Set());
    context.items.set(key, result);
    return result;
  }

  // Reagent cost of one craft, before any sell credit for what the craft itself makes.
  function reagentCost(index, context, visiting) {
    let copper = 0;
    const missing = [];
    for (const [id, quantity] of prepared[index].reagents) {
      const acquired = acquireInner(id, context, visiting);
      if (acquired.unit === null) {
        for (const itemId of acquired.missing) {
          if (!missing.includes(itemId)) missing.push(itemId);
        }
      } else {
        copper += acquired.unit * quantity;
      }
    }
    return { copper, missing };
  }

  function candidateCost(index, context) {
    const cost = reagentCost(index, context, new Set());
    return { copper: cost.copper - prepared[index].sellCredit, missing: cost.missing };
  }

  return { resolvePrice, contextFor, acquire, candidateCost };
}

// Crafting an intermediate does not gain skill; its outputs feed the steps or stay in stock for a
// later step, which is asked for before any more are bought.
function planMaterials(transitions, prepared, pricing) {
  const stock = new Map();
  const purchases = new Map();
  const intermediates = new Map();
  const finalTransitions = [];

  function takeStock(id, need) {
    const have = stock.get(id) || 0;
    const taken = Math.min(have, need);
    stock.set(id, have - taken);
    return need - taken;
  }

  function purchase(id, quantity) {
    purchases.set(id, (purchases.get(id) || 0) + quantity);
  }

  function craft(index, need, context, visiting) {
    const producer = prepared[index];
    const crafts = need / producer.outputQty;
    intermediates.set(index, (intermediates.get(index) || 0) + crafts);

    const outputKey = producer.outputId;
    visiting.add(outputKey);
    let cost = 0;
    for (const [id, quantity] of producer.reagents) {
      let remaining = takeStock(id, quantity * crafts);
      if (remaining <= 1e-9) continue;
      if (visiting.has(id)) {
        purchase(id, remaining);
        const price = pricing.resolvePrice(id);
        if (price) cost += price.copper * remaining;
        continue;
      }
      const acquired = pricing.acquire(id, context);
      if (acquired.via === "craft") {
        cost += craft(acquired.index, remaining, context, visiting);
      } else {
        purchase(id, remaining);
        if (acquired.unit !== null) cost += acquired.unit * remaining;
      }
    }
    visiting.delete(outputKey);

    const leftover = crafts * producer.outputQty - need;
    if (leftover > 0) stock.set(outputKey, (stock.get(outputKey) || 0) + leftover);
    return cost;
  }

  for (const transition of transitions) {
    const entry = prepared[transition.index];
    const context = pricing.contextFor(transition.from);
    let material = 0;
    for (const [id, quantity] of entry.reagents) {
      let remaining = takeStock(id, quantity * transition.crafts);
      if (remaining <= 1e-9) continue;
      const acquired = pricing.acquire(id, context);
      if (acquired.via === "craft") {
        material += craft(acquired.index, remaining, context, new Set());
      } else {
        purchase(id, remaining);
        if (acquired.unit !== null) material += acquired.unit * remaining;
      }
    }
    if (entry.outputId !== null) {
      stock.set(entry.outputId, (stock.get(entry.outputId) || 0) + entry.outputQty * transition.crafts);
    }
    const cost = Math.max(transition.to - transition.from, material - entry.sellCredit * transition.crafts);
    finalTransitions.push({ ...transition, cost });
  }

  return { finalTransitions, purchases, intermediates };
}

function shoppingRows(purchases, items, resolvePrice) {
  const rows = [];
  for (const [id, used] of purchases) {
    // Shopping rounds up: a vendor sells whole items, not 2.5 of them.
    const quantity = Math.ceil(used - 1e-9);
    const price = resolvePrice(id);
    rows.push({
      item: Number(id),
      quantity,
      unit: price === null ? null : price.copper,
      total: price === null ? null : price.copper * quantity,
      source: price === null ? null : price.source,
    });
  }
  rows.sort((a, b) => items[a.item].name.localeCompare(items[b.item].name));
  return rows;
}

function chanceAt(entry, skill) {
  return skill < entry.yellow ? 1 : (entry.grey - skill) / (entry.grey - entry.yellow);
}

function colourAt(entry, skill) {
  if (skill < entry.yellow) return "orange";
  if (skill < entry.green) return "yellow";
  return "green";
}

// A skill range from the address bar or the controls. A missing or unreadable value falls back
// to the whole profession, not to the first point.
export function skillRange(from, to) {
  const start = boundedSkill(from, MIN_SKILL, MIN_SKILL, MAX_SKILL - 1);
  const end = boundedSkill(to, MAX_SKILL, MIN_SKILL + 1, MAX_SKILL);
  if (end > start) return { from: start, to: end };
  if (start < MAX_SKILL) return { from: start, to: Math.min(MAX_SKILL, start + 1) };
  return { from: MAX_SKILL - 1, to: MAX_SKILL };
}

function boundedSkill(value, fallback, low, high) {
  if (value === null || value === undefined) return fallback;
  const text = String(value).trim();
  if (text === "") return fallback;
  const number = Number(text);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(high, Math.max(low, Math.round(number)));
}
