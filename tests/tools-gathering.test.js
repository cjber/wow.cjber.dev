import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  HERBALISM,
  MINING,
  filterBySkill,
  findZone,
  nodeColours,
  nodeIndex,
  nodeShape,
  nodesInZone,
  revealNode,
  zoneChoices,
  zonesForNode,
} from "../site/tools/lib/gathering.js";

const maps = {
  "0": {
    name: "Eastern Kingdoms",
    zones: [
      { id: 37, name: "Elwynn Forest", low: 1, high: 10, minX: -9000, minY: -500, maxX: -8000, maxY: 500 },
      { id: 38, name: "Dun Morogh", low: null, high: null, minX: -6000, minY: -1000, maxX: -5000, maxY: 0 },
      { id: 99, name: "Empty Vale", low: 5, high: 5, minX: 0, minY: 0, maxX: 100, maxY: 100 },
    ],
  },
  "1": {
    name: "Kalimdor",
    zones: [
      { id: 215, name: "Mulgore", low: 1, high: 10, minX: -3000, minY: -3000, maxX: -2000, maxY: -2000 },
    ],
  },
};

const gathering = {
  nodes: [
    { id: 201, name: "Copper Vein", skillLine: MINING, skill: 1 },
    { id: 401, name: "Peacebloom", skillLine: HERBALISM, skill: 1 },
    { id: 402, name: "Silverleaf", skillLine: HERBALISM, skill: 15 },
    { id: 431, name: "Black Lotus", skillLine: HERBALISM, skill: 300 },
    { id: 220, name: "Indurium Mineral Vein", skillLine: MINING, skill: 150 },
  ],
  zones: {
    "37": { "201": [10, 20, 30, 40], "401": [1, 2], "431": [5, 6] },
    "38": { "401": [1, 2] },
    "215": { "201": [7, 8] },
    "99": {},
  },
  missing: ["Marefoil"],
};

test("zoneChoices groups zones with spawns by continent", () => {
  const groups = zoneChoices(maps, gathering);
  assert.equal(groups.length, 2);
  assert.equal(groups[0].name, "Eastern Kingdoms");
  assert.deepEqual(groups[0].zones.map((zone) => zone.name), ["Dun Morogh", "Elwynn Forest"]);
  assert.deepEqual(groups[1].zones.map((zone) => zone.name), ["Mulgore"]);
  assert.equal(groups[0].zones[1].count, 4);
  assert.equal(groups[0].zones[0].low, null);
  assert.equal(groups[0].zones[0].high, null);
});

test("findZone returns the zone with its continent and fails cleanly", () => {
  const zone = findZone(maps, "215");
  assert.equal(zone.name, "Mulgore");
  assert.equal(zone.mapId, "1");
  assert.equal(zone.continent, "Kalimdor");
  assert.equal(findZone(maps, 12345), null);
});

test("nodesInZone pairs coordinates, resolves nodes and sorts by name", () => {
  const entries = nodesInZone(gathering, 37);
  assert.deepEqual(entries.map((entry) => entry.node.name), ["Black Lotus", "Copper Vein", "Peacebloom"]);
  assert.deepEqual(entries[1].points, [{ x: 10, y: 20 }, { x: 30, y: 40 }]);
  assert.equal(entries[1].count, 2);
  assert.deepEqual(nodesInZone(gathering, 99), []);
  assert.deepEqual(nodesInZone(gathering, "999"), []);
  assert.equal(nodeIndex(gathering), nodeIndex(gathering));
});

test("filterBySkill respects kind and skill", () => {
  const entries = nodesInZone(gathering, 38);
  assert.deepEqual(filterBySkill(entries, { kind: "herb", herbSkill: 1 }).map((entry) => entry.node.name), ["Peacebloom"]);
  assert.deepEqual(filterBySkill(entries, { kind: "ore", herbSkill: 300 }).map((entry) => entry.node.name), []);
  assert.deepEqual(filterBySkill(entries, { kind: "herb", herbSkill: 1, showLocked: true }).map((entry) => entry.node.name), ["Peacebloom"]);
  const all = nodesInZone(gathering, 37);
  assert.equal(filterBySkill(all, { kind: "herb", herbSkill: 15 }).length, 1);
  assert.equal(filterBySkill(all, { kind: "herb", herbSkill: 300 }).length, 2);
  assert.equal(filterBySkill(all, { kind: "herb", herbSkill: 0, showLocked: true }).length, 2);
  assert.equal(filterBySkill(all, { kind: "ore", miningSkill: 1 }).length, 1);
});

test("revealNode makes the opened node visible", () => {
  const ore = gathering.nodes[0];
  const herb = gathering.nodes[1];
  const lotus = gathering.nodes[3];
  assert.deepEqual(revealNode({ kind: "herb", herbSkill: 1, miningSkill: 1, showLocked: false }, ore), {
    kind: "both",
    showLocked: false,
    selected: new Set(["201"]),
  });
  assert.deepEqual(revealNode({ kind: "ore", herbSkill: 1, miningSkill: 1, showLocked: false }, ore), {
    kind: "ore",
    showLocked: false,
    selected: new Set(["201"]),
  });
  assert.deepEqual(revealNode({ kind: "herb", herbSkill: 1, miningSkill: 1, showLocked: false }, lotus), {
    kind: "herb",
    showLocked: true,
    selected: new Set(["431"]),
  });
  assert.deepEqual(revealNode({ kind: "both", herbSkill: 300, miningSkill: 300, showLocked: true }, herb), {
    kind: "both",
    showLocked: true,
    selected: new Set(["401"]),
  });
});

test("zonesForNode lists every zone by spawn count", () => {
  const rows = zonesForNode(gathering, maps, 201);
  assert.deepEqual(rows.map((row) => [row.name, row.count]), [["Elwynn Forest", 2], ["Mulgore", 1]]);
  assert.equal(rows[0].continent, "Eastern Kingdoms");
  assert.equal(rows[0].mapId, "0");
  assert.deepEqual(zonesForNode(gathering, maps, "no such node"), []);
});

test("colours are stable, unique within a list, and dark enough for parchment", () => {
  const nodes = gathering.nodes;
  const first = nodeColours(nodes);
  const second = nodeColours([...nodes].reverse());
  assert.equal(first.size, nodes.length);
  for (const node of nodes) {
    assert.equal(first.get(String(node.id)), second.get(String(node.id)));
    assert.match(first.get(String(node.id)), /^hsl\(\d+(\.\d)?, 62%, (30|36|42)%\)$/);
  }
  assert.equal(new Set(first.values()).size, nodes.length);
  assert.equal(nodeShape(gathering.nodes[0]), "diamond");
  assert.equal(nodeShape(gathering.nodes[1]), "dot");
});

test("colours do not repeat within a zone's node list", () => {
  for (const group of zoneChoices(maps, gathering)) {
    for (const zone of group.zones) {
      const entries = nodesInZone(gathering, zone.id);
      const colours = nodeColours(entries.map((entry) => entry.node));
      assert.equal(new Set(colours.values()).size, entries.length);
    }
  }
});

const dataDir = fileURLToPath(new URL("../site/tools/data/", import.meta.url));
const dataReady = existsSync(dataDir + "maps.json") && existsSync(dataDir + "gathering.json");

test("real data: zones map, nodes resolve and points stay at their zone", { skip: !dataReady }, () => {
  const realMaps = JSON.parse(readFileSync(dataDir + "maps.json", "utf8"));
  const realGathering = JSON.parse(readFileSync(dataDir + "gathering.json", "utf8"));
  assert.ok(Object.keys(realMaps).length > 0);
  assert.ok(realGathering.nodes.length > 0);
  assert.ok(realGathering.nodes.every((node) => Number.isFinite(node.id)));
  assert.ok(realGathering.nodes.every((node) => typeof node.skill === "number"));
  assert.ok(Array.isArray(realGathering.missing));
  assert.ok(realGathering.missing.every((name) => typeof name === "string"));
  const allColours = nodeColours(realGathering.nodes);
  assert.equal(allColours.size, realGathering.nodes.length);
  assert.equal(new Set(allColours.values()).size, realGathering.nodes.length);
  const levels = Object.values(realMaps).flatMap((map) => map.zones);
  assert.ok(levels.every((zone) => (zone.low === null && zone.high === null) || (typeof zone.low === "number" && typeof zone.high === "number")));
  assert.ok(levels.every((zone) => zone.low === null || zone.low !== zone.high));

  const knownIds = new Set(realGathering.nodes.map((node) => String(node.id)));
  let pointTotal = 0;
  for (const [zoneId, spawns] of Object.entries(realGathering.zones)) {
    const zone = findZone(realMaps, zoneId);
    assert.ok(zone, `gathering zone ${zoneId} is missing from maps.json`);
    assert.ok(Object.keys(spawns).length > 0, `gathering zone ${zoneId} is empty`);
    const entries = nodesInZone(realGathering, zoneId);
    assert.ok(entries.length > 0, `gathering zone ${zoneId} has no resolvable nodes`);
    const colours = nodeColours(entries.map((entry) => entry.node));
    assert.equal(new Set(colours.values()).size, entries.length);
    for (const [nodeId, coords] of Object.entries(spawns)) {
      assert.ok(knownIds.has(nodeId), `zone ${zoneId} names unknown node ${nodeId}`);
      assert.equal(coords.length % 2, 0);
      pointTotal += coords.length / 2;
      for (let index = 0; index < coords.length; index += 2) {
        const x = coords[index];
        const y = coords[index + 1];
        assert.ok(Number.isFinite(x) && Number.isFinite(y));
        // Spawns are assigned by 64-yard zone cells, so a point can sit one cell outside the box.
        const slack = 64;
        assert.ok(x >= zone.minX - slack && x <= zone.maxX + slack, `x ${x} outside ${zone.name}`);
        assert.ok(y >= zone.minY - slack && y <= zone.maxY + slack, `y ${y} outside ${zone.name}`);
      }
    }
  }

  for (const node of realGathering.nodes) {
    const rows = zonesForNode(realGathering, realMaps, node.id);
    assert.ok(rows.length > 0, `${node.name} has no zones`);
    const total = rows.reduce((sum, row) => sum + row.count, 0);
    const fromZones = Object.values(realGathering.zones)
      .reduce((sum, spawns) => sum + (Array.isArray(spawns[String(node.id)]) ? spawns[String(node.id)].length / 2 : 0), 0);
    assert.equal(total, fromZones);
  }
  assert.equal(zoneChoices(realMaps, realGathering).length > 0, true);
  assert.ok(pointTotal > 0);
});
