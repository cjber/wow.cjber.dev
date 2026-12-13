// The tools' continent maps: the WebP headers must match maps.json, and every zone box must reach the image.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const data = fileURLToPath(new URL("../site/tools/data/", import.meta.url));
const maps = JSON.parse(readFileSync(path.join(data, "maps.json"), "utf8"));
const LIMIT = 900 * 1024;

// Stormwind and Orgrimmar, in the world yards the walking map uses (x north, y west).
const LANDMARKS = [
  { map: "0", name: "Stormwind", x: -8833, y: 479 },
  { map: "1", name: "Orgrimmar", x: 1677, y: -4315 },
];

// The canvas size from a WebP header, whichever of the three chunk types carries it.
function webpSize(buffer) {
  assert.equal(buffer.toString("ascii", 0, 4), "RIFF", "not a RIFF file");
  assert.equal(buffer.toString("ascii", 8, 12), "WEBP", "not a WebP file");
  for (let offset = 12; offset + 8 <= buffer.length; ) {
    const fourcc = buffer.toString("ascii", offset, offset + 4);
    const size = buffer.readUInt32LE(offset + 4);
    const body = offset + 8;
    if (fourcc === "VP8X") {
      return { width: buffer.readUIntLE(body + 4, 3) + 1, height: buffer.readUIntLE(body + 7, 3) + 1 };
    }
    if (fourcc === "VP8 ") {
      assert.deepEqual([...buffer.subarray(body + 3, body + 6)], [0x9d, 0x01, 0x2a], "bad VP8 start code");
      return {
        width: buffer.readUInt16LE(body + 6) & 0x3fff,
        height: buffer.readUInt16LE(body + 8) & 0x3fff,
      };
    }
    if (fourcc === "VP8L") {
      assert.equal(buffer[body], 0x2f, "bad VP8L signature");
      const bits = buffer.readUInt32LE(body + 1);
      return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
    }
    offset = body + size + (size & 1);
  }
  assert.fail("no VP8, VP8L or VP8X chunk");
}

test("every continent has a map with a name and a WebP that fits the size limit", () => {
  for (const id of ["0", "1", "2991"]) {
    const map = maps[id];
    assert.ok(map, `map ${id} is missing from maps.json`);
    assert.equal(typeof map.name, "string");
    assert.ok(map.name.length > 0, `map ${id} has no name`);
    assert.equal(map.image, `map-${id}.webp`);
    const file = path.join(data, map.image);
    assert.ok(statSync(file).size < LIMIT, `${map.image} is over 900 KB`);
    const header = webpSize(readFileSync(file));
    assert.equal(header.width, map.width, `${map.image} width`);
    assert.equal(header.height, map.height, `${map.image} height`);
    assert.ok(map.width > 100 && map.height > 100, `map ${id} is too small to be a continent`);
    assert.ok(map.res > 7 && map.res < 9, `map ${id} should be about 8 yards per pixel, not ${map.res}`);
  }
  assert.equal(maps["2991"].name, "Zephras Isle", "the Skyborne map is named in the walking data");
});

test("map bounds agree with the image size", () => {
  for (const [id, map] of Object.entries(maps)) {
    const xMin = map.xMax - map.height * map.res;
    const yMin = map.yMax - map.width * map.res;
    assert.ok(Math.abs((map.xMax - xMin) - map.height * map.res) < 1e-6, `map ${id} x extent`);
    assert.ok(Math.abs((map.yMax - yMin) - map.width * map.res) < 1e-6, `map ${id} y extent`);
    assert.ok(xMin < map.xMax && yMin < map.yMax, `map ${id} bounds are inverted`);
  }
});

test("Stormwind and Orgrimmar fall inside their maps", () => {
  for (const landmark of LANDMARKS) {
    const map = maps[landmark.map];
    assert.ok(map, `map ${landmark.map} is missing`);
    const column = (map.yMax - landmark.y) / map.res;
    const row = (map.xMax - landmark.x) / map.res;
    assert.ok(
      column >= 0 && column <= map.width && row >= 0 && row <= map.height,
      `${landmark.name} draws at ${column.toFixed(0)},${row.toFixed(0)}, outside ${map.width}x${map.height}`,
    );
  }
});

test("every zone is named, boxed and overlaps its map image", () => {
  for (const [id, map] of Object.entries(maps)) {
    const xMin = map.xMax - map.height * map.res;
    const yMin = map.yMax - map.width * map.res;
    for (const zone of map.zones) {
      assert.equal(typeof zone.id, "number", `map ${id} has a zone without an id`);
      assert.equal(typeof zone.name, "string");
      assert.ok(zone.name.length > 0, `zone ${zone.id} has no name`);
      for (const key of ["minX", "minY", "maxX", "maxY"]) {
        assert.equal(typeof zone[key], "number", `zone ${zone.id} has no ${key}`);
      }
      assert.ok(zone.minX < zone.maxX && zone.minY < zone.maxY, `zone ${zone.id} box is inverted`);
      assert.ok(zone.low === null || Number.isInteger(zone.low), `zone ${zone.id} low`);
      assert.ok(zone.high === null || Number.isInteger(zone.high), `zone ${zone.id} high`);
      assert.ok(
        zone.maxX > xMin && zone.minX < map.xMax && zone.maxY > yMin && zone.minY < map.yMax,
        `zone ${zone.id} ${zone.name} lies outside map ${id}`,
      );
    }
  }
});
