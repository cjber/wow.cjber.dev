import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createMap, fitView, project, unproject } from "../peon/lib/map.js";

const MAP = {
  name: "Test map",
  image: "map-0.webp",
  res: 10,
  xMax: 5000,
  yMax: 3000,
  width: 1000,
  height: 800,
  zones: [],
};

test("project puts north higher and west further left", () => {
  const view = { centerX: 0, centerY: 0, scale: 1 };
  const origin = project(view, 0, 0, 200, 200);
  const north = project(view, 50, 0, 200, 200);
  const west = project(view, 0, 50, 200, 200);

  assert.deepEqual(origin, { x: 100, y: 100 });
  assert.ok(north.y < origin.y, "a larger x must be higher on screen");
  assert.equal(north.x, origin.x);
  assert.ok(west.x < origin.x, "a larger y must be further left on screen");
  assert.equal(west.y, origin.y);
});

test("unproject reads the screen back as world coordinates", () => {
  const view = { centerX: -3000, centerY: 4000, scale: 0.37 };
  const width = 1024;
  const height = 768;
  const topCentre = unproject(view, width / 2, 0, width, height);
  const leftCentre = unproject(view, 0, height / 2, width, height);
  assert.ok(topCentre.x > view.centerX, "the top of the screen is further north");
  assert.ok(leftCentre.y > view.centerY, "the left of the screen is further west");

  for (const point of [{ x: -2800, y: 3900 }, { x: -1200, y: 4100 }, { x: -4000, y: 3000 }]) {
    const screen = project(view, point.x, point.y, width, height);
    const back = unproject(view, screen.x, screen.y, width, height);
    assert.ok(Math.abs(back.x - point.x) < 1e-9);
    assert.ok(Math.abs(back.y - point.y) < 1e-9);
  }
});

test("project keeps world distances to scale", () => {
  const view = { centerX: 0, centerY: 0, scale: 0.5 };
  const a = project(view, 0, 0, 500, 400);
  const b = project(view, 100, 0, 500, 400);
  const c = project(view, 0, 100, 500, 400);
  assert.equal(Math.hypot(b.x - a.x, b.y - a.y), 50);
  assert.equal(Math.hypot(c.x - a.x, c.y - a.y), 50);
});

test("fitView frames the whole map inside the padding", () => {
  const view = fitView(MAP, null, 800, 600, 20);
  assert.ok(Math.abs(view.scale - 0.07) < 1e-12);
  assert.equal(view.centerX, 1000);
  assert.equal(view.centerY, -2000);

  const topLeft = project(view, 5000, 3000, 800, 600);
  const bottomRight = project(view, -3000, -7000, 800, 600);
  assert.ok(Math.abs(topLeft.x - 50) < 1e-9);
  assert.ok(Math.abs(topLeft.y - 20) < 1e-9);
  assert.ok(Math.abs(bottomRight.x - 750) < 1e-9);
  assert.ok(Math.abs(bottomRight.y - 580) < 1e-9);
});

test("fitView moves to a zone and normalises reversed bounds", () => {
  const bounds = { minX: 0, minY: 0, maxX: 1000, maxY: 1000 };
  const view = fitView(MAP, bounds, 800, 600, 20);
  assert.equal(view.centerX, 500);
  assert.equal(view.centerY, 500);
  assert.ok(Math.abs(view.scale - 0.56) < 1e-12);

  const reversed = fitView(MAP, { minX: 1000, minY: 1000, maxX: 0, maxY: 0 }, 800, 600, 20);
  assert.deepEqual(reversed, view);
});

test("fitView clamps a corner view to the map edge", () => {
  const view = fitView(MAP, { minX: 5000, minY: 3000, maxX: 5000, maxY: 3000 }, 800, 600);
  assert.ok(Number.isFinite(view.scale) && view.scale > 0);
  const corner = project(view, 5000, 3000, 800, 600);
  assert.ok(Math.abs(corner.x) < 1e-9);
  assert.ok(Math.abs(corner.y) < 1e-9);
});

test("fitView copes with a zero sized canvas", () => {
  const view = fitView(MAP, null, 0, 0);
  assert.ok(Number.isFinite(view.scale));
  assert.ok(view.scale > 0);
  assert.ok(Number.isFinite(view.centerX));
  assert.ok(Number.isFinite(view.centerY));
});

test("maps.json agrees with the projection contract", () => {
  const file = fileURLToPath(new URL("../peon/data/maps.json", import.meta.url));
  const maps = JSON.parse(readFileSync(file, "utf8"));
  const ids = Object.keys(maps);
  assert.ok(ids.length > 0, "maps.json lists at least one map");

  for (const id of ids) {
    const map = maps[id];
    assert.equal(typeof map.name, "string", `map ${id} has a name`);
    assert.ok(map.name.length > 0);
    assert.equal(typeof map.image, "string", `map ${id} has an image`);
    assert.ok(!map.image.startsWith("/") && !map.image.includes(".."), `map ${id} image is relative`);
    for (const key of ["res", "width", "height", "xMax", "yMax"]) {
      assert.ok(Number.isFinite(map[key]), `map ${id} has a numeric ${key}`);
    }
    assert.ok(map.res > 0 && map.width > 0 && map.height > 0);

    const minX = map.xMax - map.height * map.res;
    const minY = map.yMax - map.width * map.res;
    const imageView = {
      centerX: (minX + map.xMax) / 2,
      centerY: (minY + map.yMax) / 2,
      scale: 1 / map.res,
    };
    const topLeft = project(imageView, map.xMax, map.yMax, map.width, map.height);
    const bottomRight = project(imageView, minX, minY, map.width, map.height);
    assert.ok(Math.abs(topLeft.x) < 1e-9 && Math.abs(topLeft.y) < 1e-9, `map ${id} top-left is north-west`);
    assert.ok(Math.abs(bottomRight.x - map.width) < 1e-9, `map ${id} image width covers yMax to minY`);
    assert.ok(Math.abs(bottomRight.y - map.height) < 1e-9, `map ${id} image height covers xMax to minX`);

    assert.ok(Array.isArray(map.zones), `map ${id} has zones`);
    for (const zone of map.zones) {
      for (const key of ["minX", "minY", "maxX", "maxY"]) {
        assert.ok(Number.isFinite(zone[key]), `zone ${zone.id} has a numeric ${key}`);
      }
      assert.ok(zone.minX <= zone.maxX && zone.minY <= zone.maxY, `zone ${zone.id} box is ordered`);
      const centreX = (zone.minX + zone.maxX) / 2;
      const centreY = (zone.minY + zone.maxY) / 2;
      assert.ok(centreX >= minX && centreX <= map.xMax,
        `zone ${zone.id} centre lies within map ${id} north to south`);
      assert.ok(centreY >= minY && centreY <= map.yMax,
        `zone ${zone.id} centre lies within map ${id} west to east`);
      const px = (map.yMax - centreY) / map.res;
      const py = (map.xMax - centreX) / map.res;
      assert.ok(px >= 0 && px <= map.width, `zone ${zone.id} centre projects inside the image width`);
      assert.ok(py >= 0 && py <= map.height, `zone ${zone.id} centre projects inside the image height`);
      assert.ok(zone.low === null || Number.isFinite(zone.low), `zone ${zone.id} low is null or a number`);
      assert.ok(zone.high === null || Number.isFinite(zone.high), `zone ${zone.id} high is null or a number`);
    }

    const view = fitView(map, null, 900, 600);
    assert.ok(Number.isFinite(view.scale) && view.scale > 0, `map ${id} fits`);

    const zone = map.zones.find((entry) => entry.minX <= entry.maxX && entry.minY <= entry.maxY);
    if (zone) {
      const fitted = fitView(map, zone, 900, 600);
      const centre = project(
        fitted,
        (zone.minX + zone.maxX) / 2,
        (zone.minY + zone.maxY) / 2,
        900,
        600,
      );
      assert.ok(centre.x > 0 && centre.x < 900 && centre.y > 0 && centre.y < 600,
        `map ${id} keeps zone ${zone.id} on screen when fitted`);
    }
  }
});

function makeContext() {
  const state = { calls: [] };
  return new Proxy(state, {
    get(target, key) {
      if (key === "measureText") return (text) => ({ width: String(text).length * 6.5 });
      if (key in target) return target[key];
      const method = (...args) => {
        target.calls.push({ name: String(key), args });
      };
      target[key] = method;
      return method;
    },
    set(target, key, value) {
      target[key] = value;
      return true;
    },
  });
}

function makeCanvas({ width = 800, height = 600 } = {}) {
  const listeners = new Map();
  const attributes = new Map();
  const context = makeContext();
  const document = {
    activeElement: null,
    fonts: { load: () => new Promise(() => {}) },
  };
  const canvas = {
    ownerDocument: document,
    width: 0,
    height: 0,
    tabIndex: -1,
    style: {},
    getContext: () => context,
    getBoundingClientRect: () => ({ left: 0, top: 0, width, height }),
    setAttribute(name, value) {
      attributes.set(name, String(value));
    },
    getAttribute(name) {
      return attributes.has(name) ? attributes.get(name) : null;
    },
    addEventListener(type, handler) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(handler);
    },
    dispatch(type, event = {}) {
      const base = { defaultPrevented: false, preventDefault() { base.defaultPrevented = true; }, ...event };
      for (const handler of [...(listeners.get(type) || [])]) handler(base);
      return base;
    },
    focus() {
      document.activeElement = canvas;
    },
    setPointerCapture() {},
    releasePointerCapture() {
      throw new Error("the pointer has already gone");
    },
  };
  canvas.context = context;
  return canvas;
}

globalThis.window = {
  devicePixelRatio: 2,
  addEventListener() {},
};
globalThis.requestAnimationFrame = (callback) => {
  callback();
  return 0;
};
globalThis.ResizeObserver = class {
  observe() {}
};
globalThis.Image = class {
  set src(value) {
    this.onload();
  }
};

const LABELLED = {
  name: "Test map",
  image: "map-0.webp",
  res: 10,
  xMax: 5000,
  yMax: 3000,
  width: 1000,
  height: 800,
  zones: [
    { id: 1, name: "Northshire", low: 1, high: 10, minX: 2500, minY: -1000, maxX: 4500, maxY: 2000 },
    { id: 2, name: "Westfall", low: 10, high: 20, minX: -2000, minY: -6500, maxX: 1000, maxY: 1000 },
  ],
};

test("createMap draws at device pixel ratio and survives interaction", () => {
  const canvas = makeCanvas();
  const selected = [];
  const map = createMap(canvas, { 0: LABELLED }, { onSelect: (id) => selected.push(id) });

  assert.equal(canvas.width, 1600);
  assert.equal(canvas.height, 1200);
  assert.equal(canvas.tabIndex, 0);
  assert.equal(canvas.style.touchAction, "pan-y");

  map.show(0);
  assert.match(canvas.getAttribute("aria-label"), /Test map/);
  assert.ok(canvas.context.calls.some((call) => call.name === "drawImage"), "the map image is drawn");
  assert.ok(canvas.context.calls.some((call) => call.name === "fillText"), "zone labels are drawn");

  const markers = [];
  for (let i = 0; i < 5000; i += 1) {
    markers.push({
      id: `marker-${i}`,
      map: 0,
      x: -3000 + ((i * 131) % 8000),
      y: -7000 + ((i * 197) % 10000),
      color: ["#8a4fbf", "#d9a441", "#1d5c86"][i % 3],
      shape: ["dot", "ring", "diamond"][i % 3],
    });
  }
  map.setMarkers(markers);
  map.setPaths([
    { map: 0, mode: "walk", points: [0, 0, 400, 500, 800, 900] },
    { map: 0, mode: "flight", points: [-1000, -2000, 2000, 500] },
    { map: 0, mode: "boat", points: [-2500, 2500, 3000, -3000] },
    { map: 0, mode: "zeppelin", points: [-2600, 2600, 3100, -3100] },
    { map: 0, mode: "portal", points: [-2700, 2700, 3200, -3200] },
    { map: 1, mode: "walk", points: [0, 0, 100, 100] },
  ]);
  map.fit({ minX: -100, minY: -100, maxX: 100, maxY: 100 });
  assert.ok(canvas.context.calls.some((call) => call.name === "arc"));

  canvas.dispatch("pointerdown", { pointerId: 1, pointerType: "mouse", button: 0, clientX: 200, clientY: 200 });
  canvas.dispatch("pointermove", { pointerId: 1, pointerType: "mouse", clientX: 250, clientY: 230 });
  canvas.dispatch("pointerup", { pointerId: 1, pointerType: "mouse", clientX: 250, clientY: 230 });
  canvas.dispatch("click", { clientX: 250, clientY: 230 });
  assert.deepEqual(selected, []);

  canvas.dispatch("keydown", { key: "ArrowUp" });
  canvas.dispatch("keydown", { key: "+" });
  canvas.dispatch("keydown", { key: "Home" });
  canvas.dispatch("pointerleave", { pointerId: 2, pointerType: "mouse" });
  canvas.dispatch("dblclick", { clientX: 300, clientY: 300 });
  assert.deepEqual(selected, []);
});

test("wheel zooms only when the canvas is focused or Control is held", () => {
  const canvas = makeCanvas();
  const map = createMap(canvas, { 0: LABELLED });
  map.show(0);

  const scrolling = canvas.dispatch("wheel", { deltaY: -120, deltaMode: 0, ctrlKey: false, clientX: 300, clientY: 300 });
  assert.equal(scrolling.defaultPrevented, false, "an unfocused wheel leaves the page to scroll");

  const controlled = canvas.dispatch("wheel", { deltaY: -120, deltaMode: 0, ctrlKey: true, clientX: 300, clientY: 300 });
  assert.equal(controlled.defaultPrevented, true);

  canvas.focus();
  const focused = canvas.dispatch("wheel", { deltaY: 120, deltaMode: 1, ctrlKey: false, clientX: 300, clientY: 300 });
  assert.equal(focused.defaultPrevented, true);
});

test("hover, tap and click report the marker under the pointer", () => {
  const canvas = makeCanvas();
  const selected = [];
  const map = createMap(canvas, { 0: LABELLED }, { onSelect: (id) => selected.push(id) });
  map.show(0);
  map.fit({ minX: -100, minY: -100, maxX: 100, maxY: 100 });
  map.setMarkers([{ id: "hearth", map: 0, x: 0, y: 0, label: "Hearth", color: "#8a4fbf", shape: "ring" }]);

  const before = canvas.context.calls.filter((call) => call.name === "fillText").length;
  canvas.dispatch("pointermove", { pointerId: 5, pointerType: "mouse", clientX: 400, clientY: 300 });
  const after = canvas.context.calls.filter((call) => call.name === "fillText").length;
  assert.ok(after > before, "hovering draws the label");
  assert.ok(
    canvas.context.calls.some((call) => call.name === "fillText" && call.args[0] === "Hearth"),
    "a short label is drawn in full",
  );

  const long = "A".repeat(200);
  const cut = `${"A".repeat(116)}...`;
  map.setMarkers([{ id: "long", map: 0, x: 0, y: 0, label: long, color: "#8a4fbf", shape: "ring" }]);
  canvas.dispatch("pointermove", { pointerId: 7, pointerType: "mouse", clientX: 400, clientY: 300 });
  assert.ok(
    canvas.context.calls.some((call) => call.name === "fillText" && call.args[0] === cut),
    "a label that does not fit is cut with dots",
  );
  assert.ok(
    !canvas.context.calls.some((call) => call.name === "fillText" && call.args[0] === long),
    "the long label is never drawn whole",
  );

  canvas.dispatch("pointerdown", { pointerId: 6, pointerType: "touch", button: 0, clientX: 400, clientY: 300 });
  canvas.dispatch("pointerup", { pointerId: 6, pointerType: "touch", clientX: 400, clientY: 300 });
  canvas.dispatch("click", { clientX: 400, clientY: 300 });
  assert.deepEqual(selected, ["long"]);
});

test("the topmost marker wins when two markers overlap", () => {
  const canvas = makeCanvas();
  const selected = [];
  const map = createMap(canvas, { 0: LABELLED }, { onSelect: (id) => selected.push(id) });
  map.show(0);
  map.fit({ minX: -100, minY: -100, maxX: 100, maxY: 100 });
  map.setMarkers([
    { id: "under", map: 0, x: 0, y: 0, label: "Under", color: "#8a4fbf", shape: "dot" },
    { id: "over", map: 0, x: 0, y: 0, label: "Over", color: "#d9a441", shape: "dot" },
  ]);
  canvas.dispatch("click", { clientX: 400, clientY: 300 });
  assert.deepEqual(selected, ["over"]);
});

test("keyboard panning leaves browser shortcuts alone", () => {
  const canvas = makeCanvas();
  const map = createMap(canvas, { 0: LABELLED });
  map.show(0);
  for (const modifier of ["ctrlKey", "metaKey", "altKey"]) {
    const event = canvas.dispatch("keydown", { key: "ArrowUp", [modifier]: true });
    assert.equal(event.defaultPrevented, false, `${modifier} keeps the browser shortcut`);
  }
  const plain = canvas.dispatch("keydown", { key: "ArrowUp" });
  assert.equal(plain.defaultPrevented, true, "a plain arrow key pans the map");
});

test("flight paths follow their recorded points without arc kinks", () => {
  const canvas = makeCanvas();
  const map = createMap(canvas, { 0: LABELLED });
  map.show(0);
  map.fit({ minX: -1000, minY: -1000, maxX: 1000, maxY: 1000 });
  map.setMarkers([]);
  const drawn = (paths) => {
    const before = canvas.context.calls.length;
    map.setPaths(paths);
    return canvas.context.calls.slice(before);
  };
  const lines = (calls) => calls.filter((call) => call.name === "lineTo").length;
  const bare = drawn([]);
  const calls = drawn([{ map: 0, mode: "flight", points: [0, 0, 300, 400, 700, 900] }]);
  assert.equal(calls.filter((call) => call.name === "quadraticCurveTo").length, 0,
    "a flight has no bowed segments");
  assert.equal(lines(calls) - lines(bare), 4,
    "the two segments are stroked as straight, joined lines");
});

test("zone labels are painted above markers", () => {
  const canvas = makeCanvas();
  const map = createMap(canvas, { 0: LABELLED });
  map.show(0);
  map.fit({ minX: 2500, minY: -1000, maxX: 4500, maxY: 2000 });
  const before = canvas.context.calls.length;
  map.setMarkers([{ id: "spawn", map: 0, x: 3500, y: 500, color: "#8a4fbf", shape: "dot" }]);
  const calls = canvas.context.calls.slice(before);
  const marker = calls.findIndex((call) => call.name === "arc");
  const label = calls.findIndex((call) => call.name === "strokeText");
  assert.ok(marker >= 0, "the marker is drawn");
  assert.ok(label >= 0, "the zone label halo is drawn");
  assert.ok(label > marker, "the zone label is drawn after the markers");
});

test("a map image that fails to load says so", () => {
  const loaded = globalThis.Image;
  globalThis.Image = class {
    set src(value) {
      this.onerror();
    }
  };
  try {
    const canvas = makeCanvas();
    const map = createMap(canvas, { 0: LABELLED });
    map.show(0);
    assert.ok(
      canvas.context.calls.some(
        (call) => call.name === "fillText" && call.args[0] === "The map image could not be loaded.",
      ),
      "the canvas reports the failed image",
    );
  } finally {
    globalThis.Image = loaded;
  }
});
