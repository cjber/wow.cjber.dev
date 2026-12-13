import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { planRoute, visiblePlaces } from "../site/tools/lib/route.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const travelFile = path.join(here, "..", "site", "tools", "data", "travel.json");
const pageHtml = path.join(here, "..", "site", "tools", "route", "index.html");
const pageScript = path.join(here, "..", "site", "tools", "route", "route.js");

function place(id, extra = {}) {
  return {
    id,
    map: 0,
    x: 0,
    y: 0,
    name: id,
    kind: "dock",
    faction: null,
    class: null,
    ...extra,
  };
}

function options(from, to, extra = {}) {
  return {
    from,
    to,
    faction: "Alliance",
    speed: 7,
    druid: false,
    flights: true,
    ...extra,
  };
}

function graph(places, rides = [], walks = []) {
  return { places, rides, walks };
}

test("the same start and end is a zero route", () => {
  const travel = graph([place("a"), place("b")], [], [[0, 1, 700, 700]]);
  const result = planRoute(travel, options("a", "a"));
  assert.deepEqual(result, { seconds: 0, wait: 0, estimated: false, legs: [] });
});

test("a walk costs its yards at the chosen speed", () => {
  const travel = graph(
    [place("a", { x: 0, y: 0 }), place("b", { x: 700, y: 0 })],
    [],
    [[0, 1, 700, 700]],
  );

  const walking = planRoute(travel, options("a", "b", { speed: 7 }));
  assert.equal(walking.seconds, 100);
  assert.equal(walking.legs.length, 1);
  assert.equal(walking.legs[0].mode, "walk");
  assert.equal(walking.legs[0].yards, 700);
  assert.deepEqual(walking.legs[0].points, [0, 0, 700, 0]);

  const mounted = planRoute(travel, options("a", "b", { speed: 14 }));
  assert.equal(mounted.seconds, 50);
});

test("a walk only runs the way its yards are given", () => {
  const travel = graph([place("a"), place("b")], [], [[0, 1, 700, null]]);
  assert.equal(planRoute(travel, options("a", "b")).seconds, 100);
  assert.equal(planRoute(travel, options("b", "a")), null);
});

test("a ride only runs the way it is listed", () => {
  const travel = graph(
    [place("a"), place("b")],
    [{ from: "a", to: "b", mode: "boat", seconds: 60, period: 120 }],
  );
  assert.equal(planRoute(travel, options("a", "b")).seconds, 123);
  assert.equal(planRoute(travel, options("b", "a")), null);
});

test("a boat's average wait beats a longer walk", () => {
  const travel = graph(
    [place("a", { x: 0, y: 0 }), place("b", { x: 1000, y: 0 })],
    [{ from: "a", to: "b", mode: "boat", seconds: 60, period: 120 }],
    [[0, 1, 1000, 1000]],
  );

  const result = planRoute(travel, options("a", "b"));
  assert.equal(result.seconds, 123);
  assert.equal(result.wait, 63);
  assert.equal(result.legs.length, 1);
  assert.equal(result.legs[0].mode, "boat");
  assert.equal(result.estimated, false);

  const withoutBoats = graph(travel.places, [], travel.walks);
  assert.equal(planRoute(withoutBoats, options("a", "b")).seconds, 1000 / 7);
});

test("rides of the other faction are never used", () => {
  const travel = graph(
    [place("a", { kind: "flight" }), place("b", { kind: "flight" })],
    [{ from: "a", to: "b", mode: "flight", seconds: 50, faction: "Horde" }],
  );

  assert.equal(planRoute(travel, options("a", "b", { faction: "Alliance" })), null);
  assert.equal(planRoute(travel, options("a", "b", { faction: "Horde" })).seconds, 53);
});

test("class flights need a druid", () => {
  const travel = graph(
    [place("a", { kind: "flight" }), place("b", { kind: "flight" })],
    [{ from: "a", to: "b", mode: "flight", seconds: 42, class: "DRUID" }],
  );

  assert.equal(planRoute(travel, options("a", "b")), null);
  assert.equal(planRoute(travel, options("a", "b", { druid: true })).seconds, 45);
});

test("the place picker hides the other faction and class restricted places", () => {
  const places = [
    place("neutral"),
    place("alliance", { faction: "Alliance" }),
    place("horde", { faction: "Horde" }),
    place("druid", { class: "DRUID" }),
  ];

  assert.deepEqual(
    visiblePlaces(places, { faction: "Alliance", druid: false }).map((entry) => entry.id),
    ["neutral", "alliance"],
  );
  assert.deepEqual(
    visiblePlaces(places, { faction: "Alliance", druid: true }).map((entry) => entry.id),
    ["neutral", "alliance", "druid"],
  );
  assert.deepEqual(
    visiblePlaces(places, { faction: "Horde", druid: false }).map((entry) => entry.id),
    ["neutral", "horde"],
  );
  assert.deepEqual(
    visiblePlaces(places, { faction: "Horde", druid: true }).map((entry) => entry.id),
    ["neutral", "horde", "druid"],
  );
});

test("flight paths can be turned off without turning off boats", () => {
  const travel = graph(
    [place("a", { kind: "flight" }), place("b", { kind: "flight" })],
    [
      { from: "a", to: "b", mode: "flight", seconds: 40 },
      { from: "a", to: "b", mode: "boat", seconds: 90, period: 60 },
    ],
  );

  assert.equal(planRoute(travel, options("a", "b")).seconds, 43);
  const noFlights = planRoute(travel, options("a", "b", { flights: false }));
  assert.equal(noFlights.legs[0].mode, "boat");
  assert.equal(noFlights.seconds, 90 + 3 + 30);
});

test("only the first flight of a run pays boarding", () => {
  const travel = graph(
    [
      place("a", { kind: "flight" }),
      place("b", { kind: "flight" }),
      place("c", { kind: "flight" }),
    ],
    [
      { from: "a", to: "b", mode: "flight", seconds: 60 },
      { from: "b", to: "c", mode: "flight", seconds: 50 },
    ],
  );

  const result = planRoute(travel, options("a", "c"));
  assert.equal(result.seconds, 113);
  assert.equal(result.wait, 3);
  assert.deepEqual(
    result.legs.map((leg) => leg.mode),
    ["flight", "flight"],
  );
  assert.deepEqual(
    result.legs.map((leg) => leg.wait),
    [3, 0],
  );
});

test("a flight after another kind of leg pays boarding again", () => {
  const travel = graph(
    [
      place("a", { x: 0, y: 0 }),
      place("b", { x: 700, y: 0, kind: "flight" }),
      place("c", { kind: "flight" }),
    ],
    [{ from: "b", to: "c", mode: "flight", seconds: 40 }],
    [[0, 1, 700, 700]],
  );

  const result = planRoute(travel, options("a", "c"));
  assert.equal(result.seconds, 143);
  assert.equal(result.wait, 3);
  assert.deepEqual(
    result.legs.map((leg) => leg.mode),
    ["walk", "flight"],
  );
  assert.equal(result.legs[1].wait, 3);
});

test("portals cost only their seconds", () => {
  const travel = graph(
    [place("a", { kind: "portal" }), place("b", { kind: "portal" })],
    [{ from: "a", to: "b", mode: "portal", seconds: 12 }],
  );

  const result = planRoute(travel, options("a", "b"));
  assert.equal(result.seconds, 12);
  assert.equal(result.wait, 0);
  assert.equal(result.estimated, false);
});

test("consecutive walks merge into one leg", () => {
  const travel = graph(
    [
      place("a", { x: 0, y: 0 }),
      place("b", { x: 700, y: 0 }),
      place("c", { x: 1000, y: 0 }),
    ],
    [],
    [
      [0, 1, 700, 700],
      [1, 2, 300, 300],
    ],
  );

  const result = planRoute(travel, options("a", "c"));
  assert.equal(result.legs.length, 1);
  assert.equal(result.legs[0].from, "a");
  assert.equal(result.legs[0].to, "c");
  assert.equal(result.legs[0].yards, 1000);
  assert.equal(result.seconds, 1000 / 7);
  assert.deepEqual(result.legs[0].points, [0, 0, 700, 0, 1000, 0]);
});

test("a ride with no known timetable is left out of the graph", () => {
  const noWalk = graph(
    [place("a"), place("b")],
    [{ from: "a", to: "b", mode: "boat", seconds: 60, period: null }],
  );
  assert.equal(planRoute(noWalk, options("a", "b")), null);

  const withWalk = graph(
    [place("a", { x: 0, y: 0 }), place("b", { x: 700, y: 0 })],
    [{ from: "a", to: "b", mode: "boat", seconds: 60, period: null }],
    [[0, 1, 700, 700]],
  );
  const result = planRoute(withWalk, options("a", "b"));
  assert.equal(result.legs[0].mode, "walk");
  assert.equal(result.seconds, 100);
});

test("an estimated flight marks the route estimated", () => {
  const travel = graph(
    [place("a", { kind: "flight" }), place("b", { kind: "flight" })],
    [{ from: "a", to: "b", mode: "flight", seconds: 80, estimated: true }],
  );

  const result = planRoute(travel, options("a", "b"));
  assert.equal(result.seconds, 83);
  assert.equal(result.estimated, true);
  assert.equal(result.legs[0].estimated, true);
});

test("an estimated walk marks its leg and the route estimated", () => {
  const travel = graph(
    [place("a", { x: 0, y: 0 }), place("b", { x: 700, y: 0 })],
    [],
    [[0, 1, 700, 700, true]],
  );

  const result = planRoute(travel, options("a", "b"));
  assert.equal(result.seconds, 100);
  assert.equal(result.estimated, true);
  assert.equal(result.legs[0].estimated, true);
});

test("a ride with no recorded path has no line to draw", () => {
  const travel = graph(
    [place("a"), place("b")],
    [{ from: "a", to: "b", mode: "zeppelin", seconds: 60, period: 120, points: null }],
  );

  const result = planRoute(travel, options("a", "b"));
  assert.equal(result.legs[0].points, null);
  assert.equal(result.legs[0].yards, null);
  assert.equal(result.seconds, 123);
});

test("a ride must start and end at flight masters", () => {
  const badStart = graph(
    [place("a", { kind: "dock" }), place("b", { kind: "flight" })],
    [{ from: "a", to: "b", mode: "flight", seconds: 50 }],
  );
  assert.equal(planRoute(badStart, options("a", "b")), null);

  const badEnd = graph(
    [place("a", { kind: "flight" }), place("b", { kind: "dock" })],
    [{ from: "a", to: "b", mode: "flight", seconds: 50 }],
  );
  assert.equal(planRoute(badEnd, options("a", "b")), null);
});

function readTravel() {
  if (!fs.existsSync(travelFile)) return null;
  return JSON.parse(fs.readFileSync(travelFile, "utf8"));
}

function findPlace(travel, pattern, kind) {
  const found = travel.places.filter(
    (candidate) => pattern.test(candidate.name) && (!kind || candidate.kind === kind),
  );
  assert.ok(found.length > 0, `no place matching ${pattern}`);
  return found[0];
}

test("Stormwind to Sentinel Hill is one 81 second flight", (t) => {
  const travel = readTravel();
  if (!travel) return t.skip("site/tools/data/travel.json is not present yet");

  const from = findPlace(travel, /^Stormwind/, "flight");
  const to = findPlace(travel, /^Sentinel Hill/, "flight");
  const result = planRoute(travel, options(from.id, to.id, { faction: "Alliance" }));

  assert.ok(result, "Stormwind to Sentinel Hill has a route");
  assert.equal(result.legs.length, 1);
  assert.equal(result.legs[0].mode, "flight");
  assert.equal(result.legs[0].from, from.id);
  assert.equal(result.legs[0].to, to.id);
  assert.equal(Math.round(result.seconds), 81);
  assert.equal(result.wait, 3);
  assert.equal(result.legs[0].wait, 3);
});

test("Orgrimmar to Undercity uses the zeppelin as Horde", (t) => {
  const travel = readTravel();
  if (!travel) return t.skip("site/tools/data/travel.json is not present yet");

  const from = findPlace(travel, /^Orgrimmar/);
  const to = findPlace(travel, /^Undercity/);
  const result = planRoute(travel, options(from.id, to.id, { faction: "Horde" }));

  assert.ok(result, "Orgrimmar to Undercity has a route");
  assert.ok(
    result.legs.some((leg) => leg.mode === "zeppelin"),
    `expected a zeppelin leg, got ${result.legs.map((leg) => leg.mode).join(", ")}`,
  );
});

test("Alliance routes never take a Horde flight", (t) => {
  const travel = readTravel();
  if (!travel) return t.skip("site/tools/data/travel.json is not present yet");

  const rideFactions = new Map(
    travel.rides.map((ride) => [`${ride.from}>${ride.to}|${ride.mode}`, ride.faction]),
  );
  const allianceFlights = travel.places.filter(
    (candidate) => candidate.kind === "flight" && candidate.faction !== "Horde",
  );
  const hordeFlights = travel.places.filter(
    (candidate) => candidate.kind === "flight" && candidate.faction === "Horde",
  );
  assert.ok(hordeFlights.length > 0, "travel data has Horde flight masters");

  for (const from of allianceFlights) {
    for (const to of hordeFlights) {
      const result = planRoute(travel, options(from.id, to.id, { faction: "Alliance" }));
      if (!result) continue;
      for (const leg of result.legs) {
        if (leg.mode !== "flight") continue;
        const faction = rideFactions.get(`${leg.from}>${leg.to}|${leg.mode}`);
        assert.notEqual(
          faction,
          "Horde",
          `Alliance route took a Horde flight ${leg.from} to ${leg.to}`,
        );
      }
    }
  }
});

test("the route page states its flight, walk and estimate assumptions", () => {
  const html = fs.readFileSync(pageHtml, "utf8");
  const script = fs.readFileSync(pageScript, "utf8");

  assert.match(html, /every flight path is already unlocked/i);
  assert.match(script, /Every flight path is assumed to be unlocked/);
  assert.match(script, /measured along real paths/i);
  assert.match(script, /straight line/i);
  assert.match(script, /This is an estimate/);
});

test("the route page matches the tools chrome and the readable place fields", () => {
  const html = fs.readFileSync(pageHtml, "utf8");
  const script = fs.readFileSync(pageScript, "utf8");

  assert.match(html, /<p class="site-brand">WoW: Forever tools<\/p>/);
  assert.match(html, /Tools by Cillian Berragan/);
  assert.match(html, /This site is not affiliated with or endorsed by Blizzard Entertainment/);
  assert.doesNotMatch(html, /fan project/);
  assert.match(html, />Swap<\/button>/);
  assert.match(html, /id="from-chosen"/);
  assert.match(html, /id="to-chosen"/);
  assert.doesNotMatch(script, /to \$\{name\}, about every/);
  assert.match(script, /About every \$\{formatTime\(leg\.period\)\}; /);
});

test("the route page offers three worked examples", (t) => {
  const script = fs.readFileSync(pageScript, "utf8");
  const block = script.match(/const EXAMPLES = \[([\s\S]*?)\n\];/)?.[1];
  assert.ok(block, "the page defines an EXAMPLES list");
  assert.equal((block.match(/label: /g) ?? []).length, 3);
  assert.match(block, /from: "taxi2", to: "taxi4"/);
  assert.match(block, /from: "taxi23", to: "taxi11"/);
  assert.match(block, /from: "taxi6", to: "taxi32"/);

  const travel = readTravel();
  if (!travel) return t.skip("site/tools/data/travel.json is not present yet");
  const byId = new Map(travel.places.map((place) => [place.id, place]));
  const examples = [
    { from: "taxi2", to: "taxi4", faction: "Alliance" },
    { from: "taxi23", to: "taxi11", faction: "Horde" },
    { from: "taxi6", to: "taxi32", faction: "Alliance" },
  ];
  for (const example of examples) {
    const result = planRoute(
      travel,
      options(example.from, example.to, { faction: example.faction }),
    );
    assert.ok(result, `example ${example.from} to ${example.to} has a route`);
  }

  const long = planRoute(travel, options("taxi6", "taxi32", { faction: "Alliance" }));
  const maps = new Set(
    long.legs.flatMap((leg) => [byId.get(leg.from)?.map, byId.get(leg.to)?.map]),
  );
  assert.ok(maps.has(0) && maps.has(1), "the long example crosses continents");
});
