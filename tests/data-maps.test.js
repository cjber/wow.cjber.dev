// The tools' continent maps: the WebP headers must match maps.json, named travel places must project into their
// map image and zone box, and every zone box must reach the image.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const data = fileURLToPath(new URL("../site/tools/data/", import.meta.url));
const maps = JSON.parse(readFileSync(path.join(data, "maps.json"), "utf8"));
const travel = JSON.parse(readFileSync(path.join(data, "travel.json"), "utf8"));
const places = new Map(travel.places.map((place) => [place.id, place]));
const LIMIT = 900 * 1024;

// Travel places by their travel.json id, with the zone box the place must sit inside. The Skyborne map carries no
// zone boxes, so its place is only checked against the image.
const KNOWN_PLACES = [
  { map: "0", place: "taxi2", zone: "Elwynn Forest" }, // Stormwind
  { map: "0", place: "dock2", zone: "Stranglethorn Vale" }, // Booty Bay
  { map: "0", place: "portal6", zone: "Ironforge" },
  { map: "0", place: "taxi67", zone: "Eastern Plaguelands" }, // Light's Hope Chapel
  { map: "1", place: "taxi39", zone: "Tanaris" }, // Gadgetzan
  { map: "1", place: "taxi23", zone: "Durotar" }, // Orgrimmar
  { map: "2991", place: "dock23", zone: null }, // Zephras Isle
];

// The contract's image mapping: px = (yMax - y) / res, py = (xMax - x) / res.
function project(map, x, y) {
  return { column: (map.yMax - y) / map.res, row: (map.xMax - x) / map.res };
}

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

test("known places project inside their map image and their zone box", () => {
  for (const { map: mapId, place: placeId, zone: zoneName } of KNOWN_PLACES) {
    const map = maps[mapId];
    assert.ok(map, `map ${mapId} is missing from maps.json`);
    const place = places.get(placeId);
    assert.ok(place, `place ${placeId} is missing from travel.json`);
    assert.equal(place.map, Number(mapId), `${place.name} belongs to map ${mapId}`);
    const { column, row } = project(map, place.x, place.y);
    assert.ok(column >= 0 && column <= map.width, `${place.name} column ${column.toFixed(1)} is outside 0..${map.width}`);
    assert.ok(row >= 0 && row <= map.height, `${place.name} row ${row.toFixed(1)} is outside 0..${map.height}`);
    if (zoneName === null) {
      assert.equal(map.zones.length, 0, `map ${mapId} has zone boxes, so its place should name one`);
      continue;
    }
    const zone = map.zones.find((candidate) => candidate.name === zoneName);
    assert.ok(zone, `map ${mapId} has no zone named ${zoneName}`);
    assert.ok(
      place.x >= zone.minX && place.x <= zone.maxX && place.y >= zone.minY && place.y <= zone.maxY,
      `${place.name} at ${place.x},${place.y} is outside the ${zoneName} box`,
    );
  }
});

test("north is above south and west is left of east on every map", () => {
  for (const [mapId, map] of Object.entries(maps)) {
    const here = travel.places.filter((place) => place.map === Number(mapId));
    assert.ok(here.length >= 2, `map ${mapId} has fewer than two travel places to orient by`);
    for (const a of here) {
      for (const b of here) {
        const from = project(map, a.x, a.y);
        const to = project(map, b.x, b.y);
        if (a.x > b.x) {
          assert.ok(from.row < to.row, `${a.name} is north of ${b.name}, so it must draw above it`);
        }
        if (a.y > b.y) {
          assert.ok(from.column < to.column, `${a.name} is west of ${b.name}, so it must draw left of it`);
        }
      }
    }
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
