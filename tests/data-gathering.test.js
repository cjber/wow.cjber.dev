import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (name) => JSON.parse(readFileSync(new URL("../site/tools/data/" + name, import.meta.url), "utf8"));
const gathering = read("gathering.json");
const maps = read("maps.json");

const HERBALISM = 182;
const MINING = 186;
const COPPER_VEIN = 201;
const BLACK_LOTUS = 431;
// The client answers with the zone of the spawn's 64-yard square, while a zone box is the map art's world
// region, so a spawn on a zone's edge can sit one square outside its box.
const EDGE = 64;

const nodes = new Map(gathering.nodes.map((node) => [node.id, node]));

function zonesOf(nodeId) {
  return Object.keys(gathering.zones)
    .filter((zone) => gathering.zones[zone][String(nodeId)] !== undefined)
    .map(Number);
}

function pointsOf(zone, nodeId) {
  const coordinates = gathering.zones[String(zone)][String(nodeId)];
  const points = [];
  for (let index = 0; index < coordinates.length; index += 2) {
    points.push([coordinates[index], coordinates[index + 1]]);
  }
  return points;
}

function boxOf(zoneId) {
  for (const map of Object.values(maps)) {
    const zone = (map.zones ?? []).find((candidate) => candidate.id === zoneId);
    if (zone) return zone;
  }
  return null;
}

test("every node and point resolves", () => {
  assert.ok(gathering.nodes.length > 0, "no nodes");
  assert.ok(Object.keys(gathering.zones).length > 0, "no zones");
  assert.ok(gathering.missing.length > 0, "no missing nodes");

  const ids = new Set();
  const names = new Set();
  for (const node of gathering.nodes) {
    assert.equal(Number.isInteger(node.id), true, `id ${node.id}`);
    assert.ok(node.id > 0, `id ${node.id}`);
    assert.equal(ids.has(node.id), false, `duplicate id ${node.id}`);
    ids.add(node.id);
    assert.equal(typeof node.name, "string", `name of ${node.id}`);
    assert.ok(node.name.length > 0, `empty name of ${node.id}`);
    assert.equal(names.has(node.name), false, `duplicate name ${node.name}`);
    names.add(node.name);
    assert.ok([HERBALISM, MINING].includes(node.skillLine), `${node.name}: skill line ${node.skillLine}`);
    assert.equal(Number.isInteger(node.skill), true, `${node.name}: skill ${node.skill}`);
    assert.ok(node.skill >= 1, `${node.name}: skill ${node.skill}`);
  }

  for (const [zone, spawns] of Object.entries(gathering.zones)) {
    assert.match(zone, /^\d+$/, `zone ${zone}`);
    assert.ok(Object.keys(spawns).length > 0, `zone ${zone} is empty`);
    for (const [nodeId, coordinates] of Object.entries(spawns)) {
      assert.ok(nodes.has(Number(nodeId)), `zone ${zone} has unknown node ${nodeId}`);
      assert.equal(Array.isArray(coordinates), true, `zone ${zone} node ${nodeId}`);
      assert.ok(coordinates.length > 0, `zone ${zone} node ${nodeId} has no points`);
      assert.equal(coordinates.length % 2, 0, `zone ${zone} node ${nodeId} has half a point`);
      for (const value of coordinates) assert.equal(Number.isInteger(value), true, `${zone} ${nodeId}: ${value}`);
    }
  }
});

test("no node has the same point twice in a zone", () => {
  for (const [zone, spawns] of Object.entries(gathering.zones)) {
    for (const nodeId of Object.keys(spawns)) {
      const points = pointsOf(zone, nodeId);
      const seen = new Set(points.map((point) => point.join(",")));
      assert.equal(seen.size, points.length, `zone ${zone} node ${nodeId}`);
    }
  }
});

test("Copper Vein is in Durotar, Elwynn Forest and Dun Morogh", () => {
  const zones = zonesOf(COPPER_VEIN);
  for (const [zoneId, name] of [
    [1411, "Durotar"],
    [1429, "Elwynn Forest"],
    [1426, "Dun Morogh"],
  ]) {
    assert.ok(zones.includes(zoneId), `Copper Vein is not in ${name}`);
  }
  assert.equal(nodes.get(COPPER_VEIN)?.skillLine, MINING);
});

test("Black Lotus is only where Classic puts it", () => {
  // Classic also has two Black Lotus spawns in Dire Maul, whose ground the client names as Feralas.
  assert.deepEqual(zonesOf(BLACK_LOTUS).sort((a, b) => a - b), [1423, 1428, 1444, 1451, 1452]);
  assert.equal(pointsOf(1444, BLACK_LOTUS).length, 2, "Dire Maul holds two");
  assert.equal(nodes.get(BLACK_LOTUS)?.skillLine, HERBALISM);
});

test("the starting zones' smaller nodes stay in their starting zones", () => {
  const copper = zonesOf(10201);
  for (const zone of [1411, 1412, 1420, 1426, 1429]) assert.ok(copper.includes(zone), `Poor Copper Vein in ${zone}`);
  for (const nodeId of [10401, 10402]) {
    const zones = zonesOf(nodeId);
    for (const zone of [1411, 1412, 1420, 1426, 1429, 1438]) assert.ok(zones.includes(zone), `${nodeId} in ${zone}`);
  }
});

test("spawn groups place their nodes in their zones", () => {
  // Fixed spawn rows alone miss these: they come from ID 0 rows whose spawn group picks the node.
  const cases = [
    [215, "Rich Thorium Vein", [1422, 1423, 1449, 1451]],
    [214, "Small Thorium Vein", [1422, 1423, 1428, 1449, 1451]],
    [217, "Dark Iron Deposit", [1428]],
    [424, "Gromsblood", [1419]],
  ];
  for (const [nodeId, name, zones] of cases) {
    const found = zonesOf(nodeId);
    for (const zone of zones) assert.ok(found.includes(zone), `${name} is not in zone ${zone}`);
  }
});

test("the Ooze Covered nodes are where their groups are", () => {
  // The dump's ooze groups hold Mithril, Silver and Gold in Thousand Needles, Feralas and Tanaris,
  // Thorium and Truesilver in Feralas and Un'Goro, and Rich Thorium and Truesilver in Silithus.
  for (const nodeId of [207, 209, 210]) {
    for (const zone of [1441, 1444, 1446]) assert.ok(zonesOf(nodeId).includes(zone), `${nodeId} in ${zone}`);
  }
  for (const zone of [1444, 1449, 1451]) {
    assert.ok(zonesOf(211).includes(zone), `Ooze Covered Truesilver in ${zone}`);
  }
  for (const zone of [1444, 1449]) assert.ok(zonesOf(213).includes(zone), `Ooze Covered Thorium in ${zone}`);
  assert.ok(zonesOf(212).includes(1451), "Ooze Covered Rich Thorium in Silithus");
});

test("missing names the nodes without a known position", () => {
  const listed = new Set(gathering.missing);
  const placed = new Set(gathering.nodes.map((node) => node.name));
  assert.equal(listed.size, gathering.missing.length, "a name is listed twice");
  for (const name of listed) {
    assert.equal(typeof name, "string");
    assert.equal(placed.has(name), false, `${name} has points`);
  }
  for (const name of ["Demonsage", "Heavy Thorium Vein", "Marefoil"]) {
    assert.ok(listed.has(name), `${name} is not listed`);
  }
});

test("every point sits in the box of the zone the client gave it", () => {
  for (const [zone, spawns] of Object.entries(gathering.zones)) {
    const box = boxOf(Number(zone));
    assert.ok(box, `zone ${zone} is not a zone of any map`);
    for (const [nodeId, coordinates] of Object.entries(spawns)) {
      const name = nodes.get(Number(nodeId)).name;
      for (let index = 0; index < coordinates.length; index += 2) {
        const x = coordinates[index];
        const y = coordinates[index + 1];
        assert.ok(x >= box.minX - EDGE && x <= box.maxX + EDGE, `${name} in ${box.name}: x ${x}`);
        assert.ok(y >= box.minY - EDGE && y <= box.maxY + EDGE, `${name} in ${box.name}: y ${y}`);
      }
    }
  }
});
