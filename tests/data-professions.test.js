import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const dataDir = fileURLToPath(new URL("../peon/data/", import.meta.url));
const index = JSON.parse(readFileSync(dataDir + "professions.json", "utf8"));
const files = readdirSync(dataDir)
  .filter((name) => /^profession-.+\.json$/.test(name))
  .sort();
const KINDS = new Set(["trainer", "vendor", "drop", "quest", "known", "unknown"]);
const professions = new Map();
for (const entry of index.professions) {
  professions.set(entry.slug, JSON.parse(readFileSync(dataDir + "profession-" + entry.slug + ".json", "utf8")));
}

function isInteger(value) {
  return Number.isInteger(value) && value >= 0;
}

test("the index lists the crafting professions that reach 300", () => {
  assert.deepEqual(
    index.professions.map((entry) => entry.id),
    [129, 164, 165, 171, 185, 186, 197, 202, 333],
    "First Aid, the eight crafting professions and Mining's smelting; no gathering skill and no Poisons",
  );
  assert.deepEqual(
    index.professions.map((entry) => entry.name),
    ["First Aid", "Blacksmithing", "Leatherworking", "Alchemy", "Cooking", "Mining", "Tailoring", "Engineering", "Enchanting"],
  );
  assert.equal(files.length, index.professions.length, "one profession-<slug>.json per index entry");
  assert.deepEqual(
    files,
    index.professions.map((entry) => "profession-" + entry.slug + ".json").sort(),
    "no orphan or missing profession file",
  );
  assert.equal(
    index.professions.reduce((sum, entry) => sum + entry.recipes, 0),
    2474,
    "every crafting recipe in the addon's bundled data, none of the retired ones",
  );
});

test("every profession has a contiguous rank ladder to 300 and a matching recipe count", () => {
  for (const entry of index.professions) {
    assert.match(entry.slug, /^[a-z0-9]+(-[a-z0-9]+)*$/, entry.name);
    assert.ok(Number.isInteger(entry.id) && entry.id > 0);
    assert.equal(entry.recipes, professions.get(entry.slug).recipes.length, entry.slug);
    assert.deepEqual(
      entry.ranks.map((rank) => rank.cap),
      [150, 225, 300],
      entry.name + " trains from Apprentice to Artisan without a gap",
    );
    for (const rank of entry.ranks) {
      assert.ok(isInteger(rank.cap) && isInteger(rank.fee) && isInteger(rank.skill) && isInteger(rank.level));
    }
  }
});

test("recipes carry ordered colours, whole reagents, an output and a learn source", () => {
  for (const [slug, data] of professions) {
    const seen = new Set();
    let previous = 0;
    for (const recipe of data.recipes) {
      assert.ok(Number.isInteger(recipe.id) && recipe.id > 0, slug);
      assert.ok(!seen.has(recipe.id), "duplicate recipe " + recipe.id + " in " + slug);
      assert.ok(recipe.id > previous, "recipes are sorted by id in " + slug);
      seen.add(recipe.id);
      previous = recipe.id;

      assert.equal(typeof recipe.name, "string");
      assert.ok(recipe.name.length > 0 && !recipe.name.startsWith("Unknown recipe"), "recipe " + recipe.id + " is named");

      assert.equal(recipe.thresholds.length, 4, "recipe " + recipe.id);
      for (let band = 0; band < 4; band += 1) {
        assert.ok(isInteger(recipe.thresholds[band]), "recipe " + recipe.id + " band " + band);
        if (band > 0) {
          assert.ok(recipe.thresholds[band] >= recipe.thresholds[band - 1], "recipe " + recipe.id + " bands rise");
        }
      }

      assert.ok(Array.isArray(recipe.reagents) && recipe.reagents.length > 0, "recipe " + recipe.id);
      for (const reagent of recipe.reagents) {
        assert.equal(reagent.length, 2, "recipe " + recipe.id);
        assert.ok(Number.isInteger(reagent[0]) && reagent[0] > 0);
        assert.ok(Number.isInteger(reagent[1]) && reagent[1] > 0);
      }
      if (recipe.output !== null) {
        assert.equal(recipe.output.length, 2, "recipe " + recipe.id);
        assert.ok(Number.isInteger(recipe.output[0]) && recipe.output[0] > 0);
        assert.ok(Number.isInteger(recipe.output[1]) && recipe.output[1] > 0);
      }

      assert.ok(Number.isInteger(recipe.skillUps) && recipe.skillUps >= 1, "recipe " + recipe.id);
      if (recipe.cooldown !== undefined) {
        assert.ok(
          Number.isInteger(recipe.cooldown) && recipe.cooldown >= 3600,
          "recipe " + recipe.id + " only carries an hour or more of cooldown",
        );
      }
      assert.ok(KINDS.has(recipe.learn.kind), "recipe " + recipe.id + " kind " + recipe.learn.kind);
      if (recipe.learn.kind === "trainer" || recipe.learn.kind === "vendor") {
        assert.ok(isInteger(recipe.learn.fee), "recipe " + recipe.id + " has its price");
        assert.ok(isInteger(recipe.learn.skill) && recipe.learn.skill > 0, "recipe " + recipe.id + " has its skill");
      } else if (recipe.learn.kind === "drop") {
        assert.equal(recipe.learn.fee, null, "a drop is not bought");
        assert.ok(isInteger(recipe.learn.skill) && recipe.learn.skill >= 0);
      } else if (recipe.learn.kind === "known") {
        assert.equal(recipe.learn.fee, null, "a starting recipe is free");
        assert.equal(recipe.learn.skill, 0, "a starting recipe works from the first point");
      } else {
        assert.equal(recipe.learn.fee, null, "an unknown source names no price");
      }
    }
  }
});

test("every reagent and output has a named item, and no item entry goes unused", () => {
  for (const [slug, data] of professions) {
    const used = new Set();
    for (const recipe of data.recipes) {
      for (const reagent of recipe.reagents) {
        used.add(String(reagent[0]));
      }
      if (recipe.output !== null) {
        used.add(String(recipe.output[0]));
      }
    }
    for (const itemID of used) {
      const item = data.items[itemID];
      assert.ok(item, slug + " item " + itemID + " has no entry");
      assert.equal(typeof item.name, "string");
      assert.ok(item.name.length > 0, slug + " item " + itemID + " is named");
      for (const price of ["vendor", "sell"]) {
        assert.ok(item[price] === null || isInteger(item[price]), slug + " item " + itemID + " " + price);
      }
      assert.ok(item.quality === null || isInteger(item.quality), slug + " item " + itemID + " quality");
      assert.ok(
        item.class === null || (item.class.length === 2 && item.class.every(isInteger)),
        slug + " item " + itemID + " class",
      );
    }
    assert.deepEqual(
      Object.keys(data.items).sort((a, b) => Number(a) - Number(b)),
      [...used].sort((a, b) => Number(a) - Number(b)),
      slug + " names every item it uses and nothing else",
    );
  }
});

// Five recipes, checked against the rows in /home/cjber/drive/proj/wow/skillup-forever/Data:
//   Recipes.lua   [2153] = { skillLine = 165, reagents = { { itemID = 2318, quantity = 4 }, { itemID = 2320, quantity = 1 } }, output = { itemID = 2303, quantity = 1 } }
//   Thresholds.lua [2153] = { 1, 45, 60, 75 }, -- Handstitched Leather Pants
//   Trainer.lua   [2153] = { 50, 15 }
//   Recipes.lua   [2543] ... { itemID = 729, 1 }, { itemID = 730, 1 }, { itemID = 731, 1 } ... output 733; RecipeScrolls [2543] = { 728, 75 }; Vendor.lua [728] = 200
//   Thresholds.lua [2543] = { 75, 115, 135, 155 }, -- Westfall Stew
//   Recipes.lua   [13612] reagents 2772 x1 and 11083 x1, output false; RecipeScrolls [13612] = { 11150, 145 }
//   Thresholds.lua [13612] = { 145, 170, 190, 210 }, -- Enchant Gloves - Mining; Sources.lua ScrollDrops [11150] names a drop
//   Recipes.lua   [2881] = { skillLine = 165, reagents = { { itemID = 2934, quantity = 3 } }, output = { itemID = 2318, quantity = 1 } }
//   Thresholds.lua [2881] = { 1, 20, 30, 40 }, -- Light Leather
//   Recipes.lua   [2657] = { skillLine = 186, reagents = { { itemID = 2770, quantity = 1 } }, output = { itemID = 2840, quantity = 1 } }
//   Thresholds.lua [2657] = { 1, 25, 47, 70 }, -- Smelt Copper
const SPOTS = [
  {
    slug: "leatherworking",
    recipe: {
      id: 2153,
      name: "Handstitched Leather Pants",
      thresholds: [1, 45, 60, 75],
      reagents: [[2318, 4], [2320, 1]],
      output: [2303, 1],
      skillUps: 1,
      learn: { kind: "trainer", fee: 50, skill: 15 },
    },
  },
  {
    slug: "cooking",
    recipe: {
      id: 2543,
      name: "Westfall Stew",
      thresholds: [75, 115, 135, 155],
      reagents: [[729, 1], [730, 1], [731, 1]],
      output: [733, 1],
      skillUps: 1,
      learn: { kind: "vendor", fee: 200, skill: 75 },
    },
  },
  {
    slug: "enchanting",
    recipe: {
      id: 13612,
      name: "Enchant Gloves - Mining",
      thresholds: [145, 170, 190, 210],
      reagents: [[2772, 1], [11083, 1]],
      output: null,
      skillUps: 1,
      learn: { kind: "drop", fee: null, skill: 145 },
    },
  },
  {
    slug: "leatherworking",
    recipe: {
      id: 2881,
      name: "Light Leather",
      thresholds: [1, 20, 30, 40],
      reagents: [[2934, 3]],
      output: [2318, 1],
      skillUps: 1,
      learn: { kind: "known", fee: null, skill: 0 },
    },
  },
  {
    slug: "mining",
    recipe: {
      id: 2657,
      name: "Smelt Copper",
      thresholds: [1, 25, 47, 70],
      reagents: [[2770, 1]],
      output: [2840, 1],
      skillUps: 1,
      learn: { kind: "known", fee: null, skill: 0 },
    },
  },
];

test("five recipes match the addon's Lua by value", () => {
  for (const spot of SPOTS) {
    const found = professions.get(spot.slug).recipes.find((recipe) => recipe.id === spot.recipe.id);
    assert.ok(found, spot.recipe.id + " is missing from " + spot.slug);
    assert.deepEqual(found, spot.recipe, spot.recipe.name);
  }
});

test("a recipe learned with the profession is known, one the bundled data cannot place is not", () => {
  const known = (slug, id) => professions.get(slug).recipes.find((recipe) => recipe.id === id).learn.kind;
  for (const [slug, id] of [
    ["leatherworking", 2149], // Handstitched Leather Boots, in the leatherworker's book from the start
    ["leatherworking", 2881], // Light Leather
    ["blacksmithing", 2660], // Rough Sharpening Stone
    ["mining", 2657], // Smelt Copper
    ["cooking", 1229737], // Basic Campfire
  ]) {
    assert.equal(known(slug, id), "known", slug + " " + id);
  }
  for (const [slug, id] of [
    ["leatherworking", 19093], // Onyxia Scale Cloak: the client has no trainer and no pattern item in this build
    ["tailoring", 28205], // Glacial Vest: its pattern is missing from the bundle, so it must not read as free
  ]) {
    assert.equal(known(slug, id), "unknown", slug + " " + id);
  }
});

test("client SellPrice prices ordinary reagents, not only crafted outputs", () => {
  // ItemSparse 1.60.1.71346, SellPrice column: 2589 Linen Cloth 13, 14047 Runecloth 400, 2770 Copper Ore 5.
  // The addon's own ItemSellPrices holds crafted outputs only, so these were null before the client table was read.
  const item = (slug, id) => professions.get(slug).items[String(id)];
  assert.equal(item("blacksmithing", 2589).name, "Linen Cloth");
  assert.equal(item("blacksmithing", 2589).sell, 13);
  assert.equal(item("tailoring", 14047).sell, 400);
  assert.equal(item("mining", 2770).sell, 5);
  assert.equal(item("mining", 2770).vendor, null, "vendor buy price stays separate");
});

test("long cooldowns mark Mooncloth and the transmutes, not an ordinary craft", () => {
  const recipe = (slug, id) => professions.get(slug).recipes.find((entry) => entry.id === id);
  // SpellCooldowns 1.60.1.71346: Mooncloth 342000000 ms, Transmute: Iron to Gold 3600000 ms,
  // Transmute: Fire to Earth 82800000 ms. Copper Bracers has no row, so it stays a spammable craft.
  const mooncloth = recipe("tailoring", 18560);
  assert.equal(mooncloth.name, "Mooncloth");
  assert.equal(mooncloth.cooldown, 342000);
  const transmute = recipe("alchemy", 11479);
  assert.equal(transmute.name, "Transmute: Iron to Gold");
  assert.equal(transmute.cooldown, 3600);
  assert.equal(recipe("alchemy", 17560).cooldown, 82800); // Transmute: Fire to Earth
  assert.equal("cooldown" in recipe("blacksmithing", 2663), false, "Copper Bracers craft in a row");
});
