// Tests for the profession planner. Run with `node --test tests/*.test.js`.

import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import test from "node:test";

import { parseCopper, planProfession, skillRange } from "../site/tools/lib/profession.js";

const KNOWN = { kind: "known", fee: null, skill: null };

function recipe(id, name, thresholds, reagentId, learn = KNOWN) {
  return {
    id,
    name,
    thresholds,
    reagents: [[reagentId, 1]],
    output: null,
    skillUps: 1,
    learn,
  };
}

function sources(overrides = {}) {
  return { trainer: true, vendor: true, drop: false, known: true, unknown: false, ...overrides };
}

test("a missing or invalid skill range defaults to 1 and 300", () => {
  assert.deepEqual(skillRange(undefined, undefined), { from: 1, to: 300 });
  assert.deepEqual(skillRange(null, null), { from: 1, to: 300 });
  assert.deepEqual(skillRange("", ""), { from: 1, to: 300 });
  assert.deepEqual(skillRange("abc", "oops"), { from: 1, to: 300 });
  assert.deepEqual(skillRange("0", "1000"), { from: 1, to: 300 });
  assert.deepEqual(skillRange("250", null), { from: 250, to: 300 });
  assert.deepEqual(skillRange("50", "10"), { from: 50, to: 51 });
  assert.deepEqual(skillRange(299, 299), { from: 299, to: 300 });
  assert.deepEqual(skillRange(300, 300), { from: 299, to: 300 });
});

test("a learn fee is only worth paying over enough points", () => {
  const data = {
    recipes: [
      recipe(1, "Cheap bolt", [1, 200, 250, 300], 10, { kind: "trainer", fee: 5000, skill: 0 }),
      recipe(2, "Dear bolt", [1, 200, 250, 300], 11, { kind: "trainer", fee: 0, skill: 0 }),
    ],
    items: { 10: { name: "Cloth", vendor: 100 }, 11: { name: "Silk", vendor: 1000 } },
  };

  const few = planProfession(data, [], { from: 1, to: 3, sources: sources() });
  assert.deepEqual(
    few.steps.map((step) => [step.recipe.id, step.from, step.to, step.crafts, step.cost]),
    [[2, 1, 3, 2, 2000]],
  );
  assert.deepEqual(few.training, [{ kind: "trainer", name: "Dear bolt", fee: 0 }]);
  assert.equal(few.total, 2000);
  assert.deepEqual(few.gaps, []);

  const many = planProfession(data, [], { from: 1, to: 21, sources: sources() });
  assert.deepEqual(
    many.steps.map((step) => [step.recipe.id, step.from, step.to, step.crafts, step.cost]),
    [[1, 1, 21, 20, 2000]],
  );
  assert.deepEqual(many.training, [{ kind: "trainer", name: "Cheap bolt", fee: 5000 }]);
  assert.equal(many.total, 7000);
});

test("chance falls between yellow and grey and stops at grey", () => {
  const data = {
    recipes: [recipe(1, "Bolt", [1, 5, 7, 9], 10)],
    items: { 10: { name: "Cloth", vendor: 100 } },
  };

  const yellow = planProfession(data, [], { from: 5, to: 6, sources: sources() });
  assert.equal(yellow.steps[0].crafts, 1);

  const half = planProfession(data, [], { from: 7, to: 9, sources: sources() });
  assert.equal(half.steps.length, 1);
  assert.equal(half.steps[0].crafts, 6);
  assert.equal(half.steps[0].cost, 600);
  assert.equal(half.total, 600);

  const quarter = planProfession(data, [], { from: 8, to: 9, sources: sources() });
  assert.equal(quarter.steps[0].crafts, 4);
  assert.equal(quarter.steps[0].cost, 400);

  const pastGrey = planProfession(data, [], { from: 1, to: 10, sources: sources() });
  assert.deepEqual(pastGrey.gaps, [[9, 10]]);
  assert.equal(pastGrey.steps.at(-1).to, 9);
});

test("a point no recipe covers becomes a gap", () => {
  const data = {
    recipes: [recipe(1, "Bolt", [1, 5, 6, 6], 10)],
    items: { 10: { name: "Cloth", vendor: 100 } },
  };
  const plan = planProfession(data, [], { from: 1, to: 8, sources: sources() });
  assert.deepEqual(plan.steps.map((step) => [step.from, step.to]), [[1, 5], [5, 6]]);
  assert.deepEqual(plan.gaps, [[6, 8]]);
  assert.equal(plan.total, 500);
});

test("a recipe is not craftable below its orange", () => {
  const data = {
    recipes: [recipe(1, "Bolt", [10, 200, 250, 300], 10)],
    items: { 10: { name: "Cloth", vendor: 100 } },
  };
  const plan = planProfession(data, [], { from: 1, to: 25, sources: sources() });
  assert.deepEqual(plan.steps.map((step) => [step.from, step.to]), [[10, 25]]);
  assert.deepEqual(plan.gaps, [[1, 10]]);
  assert.equal(plan.total, 1500);
});

test("contradictory thresholds drop the recipe", () => {
  const data = {
    recipes: [recipe(1, "Broken bolt", [1, 9, 5, 7], 10)],
    items: { 10: { name: "Cloth", vendor: 100 } },
  };
  const plan = planProfession(data, [], { from: 1, to: 10, sources: sources() });
  assert.deepEqual(plan.steps, []);
  assert.deepEqual(plan.gaps, [[1, 10]]);
  assert.equal(plan.total, 0);
});

test("a rank fee is charged only when the plan passes the cap below it", () => {
  const ranks = [
    { cap: 75, fee: 100, skill: 0, level: 5 },
    { cap: 150, fee: 200, skill: 50, level: 10 },
  ];
  const data = {
    recipes: [recipe(1, "Bolt", [1, 200, 250, 300], 10)],
    items: { 10: { name: "Cloth", vendor: 1 } },
  };

  const long = planProfession(data, ranks, { from: 1, to: 100, sources: sources() });
  assert.deepEqual(long.training, [{ kind: "rank", name: "Rank to 150", fee: 200, level: 10 }]);
  assert.equal(long.total, 99 + 200);

  const inside = planProfession(data, ranks, { from: 100, to: 150, sources: sources() });
  assert.deepEqual(inside.training, []);
  assert.equal(inside.total, 50);

  const pastTop = planProfession(data, ranks, { from: 1, to: 160, sources: sources() });
  assert.deepEqual(pastTop.gaps, [[150, 160]]);
  assert.equal(pastTop.total, 149 + 200);
});

test("ranks listed above Apprentice still charge the first one past 75", () => {
  const ranks = [
    { cap: 150, fee: 200, skill: 50, level: 10 },
    { cap: 225, fee: 300, skill: 125, level: 20 },
  ];
  const data = {
    recipes: [recipe(1, "Bolt", [1, 200, 250, 300], 10)],
    items: { 10: { name: "Cloth", vendor: 1 } },
  };

  const toApprentice = planProfession(data, ranks, { from: 1, to: 75, sources: sources() });
  assert.deepEqual(toApprentice.training, []);
  assert.equal(toApprentice.total, 74);

  const past = planProfession(data, ranks, { from: 1, to: 100, sources: sources() });
  assert.deepEqual(past.training, [{ kind: "rank", name: "Rank to 150", fee: 200, level: 10 }]);
  assert.equal(past.total, 99 + 200);

  const held = planProfession(data, ranks, { from: 80, to: 90, sources: sources() });
  assert.deepEqual(held.training, []);
  assert.equal(held.total, 10);
});

test("a recipe is not craftable below its learn requirement", () => {
  const data = {
    recipes: [recipe(1, "Bolt", [1, 200, 250, 300], 10, { kind: "trainer", fee: 0, skill: 50 })],
    items: { 10: { name: "Cloth", vendor: 1 } },
  };
  const plan = planProfession(data, [], { from: 1, to: 60, sources: sources() });
  assert.deepEqual(plan.gaps, [[1, 50]]);
  assert.deepEqual(plan.steps.map((step) => [step.from, step.to]), [[50, 60]]);
  assert.equal(plan.total, 10);
});

test("an unpriced reagent is listed and left out of the cost", () => {
  const priced = recipe(1, "Priced bolt", [1, 200, 250, 300], 11);
  const unpriced = recipe(2, "Unpriced bolt", [1, 200, 250, 300], 20);
  const items = {
    11: { name: "Silk", vendor: 50 },
    20: { name: "Unknown herb", vendor: null, sell: null },
  };

  const both = planProfession({ recipes: [priced, unpriced], items }, [], {
    from: 1,
    to: 5,
    sources: sources(),
  });
  assert.equal(both.steps[0].recipe.id, 1);
  assert.deepEqual(both.unpriced, []);
  assert.equal(both.total, 200);

  const only = planProfession({ recipes: [unpriced], items }, [], { from: 1, to: 5, sources: sources() });
  assert.equal(only.steps[0].recipe.id, 2);
  assert.deepEqual(only.unpriced, [20]);
  assert.equal(only.total, 0);
  assert.deepEqual(only.shopping, [{ item: 20, quantity: 4, unit: null, total: null, source: null }]);
});

test("vendor selling subtracts output value, even below zero", () => {
  const data = {
    recipes: [
      {
        id: 1,
        name: "Bolt",
        thresholds: [1, 200, 250, 300],
        reagents: [[10, 1]],
        output: [30, 1],
        skillUps: 1,
        learn: KNOWN,
      },
    ],
    items: { 10: { name: "Cloth", vendor: 100 }, 30: { name: "Bolt", sell: 30 } },
  };

  const plain = planProfession(data, [], { from: 1, to: 5, sources: sources(), sell: false });
  assert.equal(plain.total, 400);

  const sold = planProfession(data, [], { from: 1, to: 5, sources: sources(), sell: true });
  assert.equal(sold.total, 280);

  const paidBack = planProfession(
    { ...data, items: { ...data.items, 30: { name: "Bolt", sell: 300 } } },
    [],
    { from: 1, to: 5, sources: sources(), sell: true },
  );
  assert.equal(paidBack.total, -800);
});

test("an unknown fee counts only when its source is ticked", () => {
  const data = {
    recipes: [recipe(1, "Drop bolt", [1, 200, 250, 300], 10, { kind: "drop", fee: null, skill: null })],
    items: { 10: { name: "Cloth", vendor: 10 } },
  };

  const off = planProfession(data, [], { from: 1, to: 10, sources: sources() });
  assert.deepEqual(off.steps, []);
  assert.deepEqual(off.gaps, [[1, 10]]);
  assert.equal(off.total, 0);

  const on = planProfession(data, [], { from: 1, to: 10, sources: sources({ drop: true }) });
  assert.equal(on.steps.length, 1);
  assert.deepEqual(on.training, [{ kind: "drop", name: "Drop bolt", fee: null }]);
  assert.equal(on.total, 90);
});

test("First Aid from 1 to 300 uses bandages and costs more than a shorter plan", (t) => {
  const indexUrl = new URL("../site/tools/data/professions.json", import.meta.url);
  if (!existsSync(indexUrl)) {
    t.skip("profession data has not been generated yet");
    return;
  }
  const index = JSON.parse(readFileSync(indexUrl, "utf8"));
  const firstAid = index.professions.find((entry) => entry.name === "First Aid");
  if (!firstAid) {
    t.skip("First Aid is not in the profession data");
    return;
  }
  const fileUrl = new URL(`../site/tools/data/profession-${firstAid.slug}.json`, import.meta.url);
  const data = JSON.parse(readFileSync(fileUrl, "utf8"));

  const short = planProfession(data, firstAid.ranks, { from: 1, to: 150 });
  const full = planProfession(data, firstAid.ranks, { from: 1, to: 300 });

  const covered = (plan) => plan.steps.reduce((sum, step) => sum + (step.to - step.from), 0);
  assert.ok(short.steps.length > 0, "expected skill steps");
  assert.ok(full.steps.length > 0, "expected skill steps");
  assert.ok(covered(full) > covered(short), "the longer plan covers more points");
  assert.ok(
    full.steps.some((step) => /bandage/i.test(step.recipe.name)),
    "First Aid should plan bandages",
  );
  for (const step of full.steps) {
    assert.ok(step.from < step.to, "a step should gain at least one point");
    assert.ok(step.to <= 300, "a step should not pass 300");
  }
  assert.ok(full.shopping.length > 0, "expected a shopping list");
  assert.ok(
    full.training.some((item) => item.kind === "rank" && item.name === "Rank to 150" && Number.isFinite(item.fee)),
    "the rank past 75 should be bought at its fee",
  );
  assert.equal(full.gaps.length, 0, "First Aid should cover 1 to 300 with the default sources");
});

test("a recipe on an hour or longer cooldown cannot carry a level", () => {
  const long = recipe(1, "Long transmute", [1, 200, 250, 300], 10);
  long.cooldown = 3600;
  const short = recipe(2, "Quick craft", [1, 200, 250, 300], 11);
  short.cooldown = 3599;
  const data = {
    recipes: [long, short],
    items: { 10: { name: "Cheap herb", vendor: 1 }, 11: { name: "Dear herb", vendor: 100 } },
  };

  const plan = planProfession(data, [], { from: 1, to: 5, sources: sources() });
  assert.equal(plan.steps[0].recipe.id, 2, "the long cooldown is skipped");

  const onlyLong = planProfession({ recipes: [long], items: data.items }, [], { from: 1, to: 5, sources: sources() });
  assert.deepEqual(onlyLong.steps, []);
  assert.deepEqual(onlyLong.gaps, [[1, 5]]);
});

test("a reagent the profession makes costs the cheaper of buying and crafting it", () => {
  const robe = recipe(1, "Robe", [1, 200, 250, 300], 100);
  const bolt = recipe(2, "Bolt", [1, 200, 250, 300], 200);
  bolt.reagents = [[200, 2]];
  bolt.output = [100, 2];
  const data = {
    recipes: [robe, bolt],
    items: {
      100: { name: "Bolt", vendor: 100, sell: null },
      200: { name: "Cloth", vendor: 30, sell: null },
    },
  };

  const plan = planProfession(data, [], { from: 1, to: 5, sources: sources() });
  assert.equal(plan.steps[0].recipe.id, 1);
  assert.equal(plan.total, 120);
  assert.deepEqual(
    plan.intermediate.map((item) => [item.recipe.id, item.crafts]),
    [[2, 2]],
  );
  assert.deepEqual(
    plan.shopping.map((row) => [row.item, row.quantity, row.unit, row.source]),
    [[200, 4, 30, "vendor"]],
    "the shopping list names the base material, not the bolts",
  );
});

test("an intermediate below its minimum skill is bought instead", () => {
  const robe = recipe(1, "Robe", [1, 200, 250, 300], 100);
  const bolt = recipe(2, "Bolt", [50, 200, 250, 300], 200, { kind: "known", fee: null, skill: 50 });
  bolt.reagents = [[200, 2]];
  bolt.output = [100, 2];
  const data = {
    recipes: [robe, bolt],
    items: {
      100: { name: "Bolt", vendor: 100, sell: null },
      200: { name: "Cloth", vendor: 30, sell: null },
    },
  };

  const plan = planProfession(data, [], { from: 1, to: 5, sources: sources() });
  assert.equal(plan.total, 400);
  assert.deepEqual(plan.intermediate, []);
  assert.deepEqual(
    plan.shopping.map((row) => [row.item, row.quantity, row.unit]),
    [[100, 4, 100]],
  );
});

test("a cycle of intermediates does not loop", () => {
  const robe = recipe(1, "Robe", [1, 200, 250, 300], 100);
  const bolt = recipe(2, "Bolt", [1, 200, 250, 300], 300);
  bolt.output = [100, 1];
  const plate = recipe(3, "Plate", [1, 200, 250, 300], 100);
  plate.output = [300, 1];
  const data = {
    recipes: [robe, bolt, plate],
    items: {
      100: { name: "Bolt", vendor: 100, sell: null },
      300: { name: "Plate", vendor: 50, sell: null },
    },
  };

  const plan = planProfession(data, [], { from: 1, to: 5, sources: sources() });
  assert.ok(Number.isFinite(plan.total), "the plan finishes");
  assert.ok(plan.steps.length > 0, "a plan is still made");
  assert.ok(plan.shopping.length > 0, "something is still bought");
});

test("unpriced candidates are chosen by the fewest expected crafts", () => {
  const wasteful = recipe(1, "Wasteful", [1, 1, 9, 9], 900);
  const tidy = recipe(2, "Tidy", [1, 9, 9, 10], 901);
  const data = {
    recipes: [wasteful, tidy],
    items: {
      900: { name: "Dust", vendor: null, sell: null },
      901: { name: "Dust too", vendor: null, sell: null },
    },
  };

  const plan = planProfession(data, [], { from: 8, to: 9, sources: sources() });
  assert.equal(plan.steps[0].recipe.id, 2);
  assert.equal(plan.total, 0);
  assert.deepEqual(plan.unpriced, [901]);
});

test("a price from a vendor's sell value is marked as such", () => {
  const data = {
    recipes: [recipe(1, "Thing", [1, 200, 250, 300], 10)],
    items: { 10: { name: "Cloth", vendor: null, sell: 25 } },
  };
  const plan = planProfession(data, [], { from: 1, to: 5, sources: sources() });
  assert.deepEqual(plan.shopping, [
    { item: 10, quantity: 4, unit: 25, total: 100, source: "vendor-value" },
  ]);
});

test("an earlier step's output is used before buying more", () => {
  const first = recipe(1, "Bolt", [1, 5, 6, 6], 200);
  first.output = [100, 1];
  const second = recipe(2, "Robe", [1, 200, 250, 300], 100, { kind: "known", fee: null, skill: 6 });
  const data = {
    recipes: [first, second],
    items: {
      100: { name: "Bolt", vendor: 100, sell: null },
      200: { name: "Cloth", vendor: 10, sell: null },
    },
  };

  const plan = planProfession(data, [], { from: 1, to: 7, sources: sources() });
  assert.deepEqual(
    plan.steps.map((step) => [step.recipe.id, step.from, step.to]),
    [
      [1, 1, 5],
      [1, 5, 6],
      [2, 6, 7],
    ],
  );
  assert.equal(plan.total, 50, "the bolts from the first steps cost nothing later");
  assert.deepEqual(
    plan.shopping.map((row) => [row.item, row.quantity]),
    [[200, 5]],
    "no bolts are bought",
  );
  assert.deepEqual(plan.intermediate, []);
});

test("an unpriced choice weighs known material and fee before crafts", () => {
  const material = recipe(1, "Material", [1, 1, 9, 9], 900);
  material.reagents = [[900, 1], [901, 5]];
  const fee = recipe(2, "Fee", [1, 9, 9, 10], 900, { kind: "trainer", fee: 100, skill: 0 });
  const data = {
    recipes: [material, fee],
    items: {
      900: { name: "Dust", vendor: null, sell: null },
      901: { name: "Sand", vendor: 1, sell: null },
    },
  };

  const plan = planProfession(data, [], { from: 8, to: 9, sources: sources() });
  assert.equal(plan.steps[0].recipe.id, 1, "8 crafts of 5c known material beat a 100c fee");
  assert.equal(plan.total, 40);
  assert.deepEqual(plan.unpriced, [900]);
});

test("an intermediate's learn fee can make buying it cheaper", () => {
  const robe = recipe(1, "Robe", [1, 200, 250, 300], 100);
  const bolt = recipe(2, "Bolt", [1, 200, 250, 300], 200, { kind: "trainer", fee: 50000, skill: 1 });
  bolt.output = [100, 1];
  const data = {
    recipes: [robe, bolt],
    items: {
      100: { name: "Bolt", vendor: 100, sell: null },
      200: { name: "Cloth", vendor: 99, sell: null },
    },
  };

  const plan = planProfession(data, [], { from: 1, to: 3, sources: sources() });
  assert.deepEqual(plan.intermediate, [], "the 50000c recipe is not worth using");
  assert.deepEqual(
    plan.shopping.map((row) => [row.item, row.quantity]),
    [[100, 2]],
    "the bolts are bought",
  );
  assert.equal(plan.total, 200);
});

test("a sold output taken from stock costs its vendor credit again", () => {
  const first = recipe(1, "Bolt", [1, 5, 6, 6], 200);
  first.output = [100, 1];
  const second = recipe(2, "Robe", [1, 200, 250, 300], 100, { kind: "known", fee: null, skill: 6 });
  const data = {
    recipes: [first, second],
    items: {
      100: { name: "Bolt", vendor: null, sell: 10 },
      200: { name: "Cloth", vendor: 20, sell: null },
    },
  };

  const plan = planProfession(data, [], { from: 1, to: 7, sources: sources(), sell: true });
  assert.equal(plan.total, 60, "the reused bolt's 10c credit is taken back");
});

test("training charges only ranks the plan crosses", () => {
  const ranks = [
    { cap: 75, fee: 100, skill: 0, level: 5 },
    { cap: 150, fee: 200, skill: 50, level: 10 },
    { cap: 225, fee: 300, skill: 125, level: 20 },
    { cap: 300, fee: 400, skill: 200, level: 35 },
  ];
  const data = {
    recipes: [recipe(1, "Bolt", [1, 1, 185, 185], 10)],
    items: { 10: { name: "Cloth", vendor: 1, sell: null } },
  };

  const plan = planProfession(data, ranks, { from: 1, to: 300, sources: sources() });
  assert.deepEqual(plan.gaps, [[185, 300]]);
  assert.deepEqual(
    plan.training.map((item) => [item.name, item.fee]),
    [
      ["Rank to 150", 200],
      ["Rank to 225", 300],
    ],
  );
});

test("a yellow at the grey still levels, and a grey-learned recipe only supplies materials", () => {
  const bandage = recipe(1, "Bandage", [1, 5, 5, 5], 10);
  const atGrey = planProfession(
    { recipes: [bandage], items: { 10: { name: "Cloth", vendor: 1, sell: null } } },
    [],
    { from: 1, to: 5, sources: sources() },
  );
  assert.deepEqual(atGrey.steps.map((step) => [step.from, step.to]), [[1, 5]]);
  assert.equal(atGrey.total, 4);

  const robe = recipe(2, "Robe", [1, 200, 250, 300], 100);
  const grey = recipe(3, "Grey part", [1, 10, 10, 10], 200, { kind: "known", fee: null, skill: 10 });
  grey.output = [100, 1];
  const plan = planProfession(
    {
      recipes: [robe, grey],
      items: {
        100: { name: "Part", vendor: 100, sell: null },
        200: { name: "Bar", vendor: 10, sell: null },
      },
    },
    [],
    { from: 12, to: 13, sources: sources() },
  );
  assert.deepEqual(plan.steps.map((step) => step.recipe.id), [2]);
  assert.deepEqual(plan.intermediate.map((item) => item.recipe.id), [3]);
});

test("reported step costs and the total have no copper floor", () => {
  const data = {
    recipes: [
      {
        id: 1,
        name: "Bolt",
        thresholds: [1, 200, 250, 300],
        reagents: [[10, 1]],
        output: [30, 1],
        skillUps: 1,
        learn: KNOWN,
      },
    ],
    items: { 10: { name: "Cloth", vendor: 100, sell: null }, 30: { name: "Bolt", vendor: null, sell: 300 } },
  };

  const plan = planProfession(data, [], { from: 1, to: 2, sources: sources(), sell: true });
  assert.equal(plan.steps[0].cost, -200);
  assert.equal(plan.total, -200);
});

test("parseCopper accepts one whole price and nothing else", () => {
  assert.equal(parseCopper("1200"), 1200);
  assert.equal(parseCopper("1g"), 10000);
  assert.equal(parseCopper("1g 20s 5c"), 12005);
  assert.equal(parseCopper("1g20s5c"), 12005);
  assert.equal(parseCopper("1g 5c"), 10005);
  assert.equal(parseCopper("20s 5c"), 2005);
  assert.equal(parseCopper("5c"), 5);
  for (const bad of ["1,200g", "-5g", "1g20", "50 cats", "1s 2g", "1.5g", "", "1g 2s 3c 4c"]) {
    assert.equal(parseCopper(bad), null, bad);
  }
});

test("no planned step or intermediate uses an hour or longer cooldown", () => {
  const indexUrl = new URL("../site/tools/data/professions.json", import.meta.url);
  if (!existsSync(indexUrl)) {
    return;
  }
  const index = JSON.parse(readFileSync(indexUrl, "utf8"));
  for (const entry of index.professions) {
    const fileUrl = new URL(`../site/tools/data/profession-${entry.slug}.json`, import.meta.url);
    const data = JSON.parse(readFileSync(fileUrl, "utf8"));
    const plan = planProfession(data, entry.ranks, { from: 1, to: 300 });
    for (const step of plan.steps) {
      const cooldown = step.recipe.cooldown;
      assert.ok(
        cooldown === undefined || cooldown < 3600,
        entry.name + " plans " + step.recipe.name + " on a " + cooldown + " second cooldown",
      );
    }
    for (const item of plan.intermediate) {
      const cooldown = item.recipe.cooldown;
      assert.ok(
        cooldown === undefined || cooldown < 3600,
        entry.name + " makes " + item.recipe.name + " on a " + cooldown + " second cooldown",
      );
    }
  }
});
