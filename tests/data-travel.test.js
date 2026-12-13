// The route planner's data has to describe one connected, honest network: ids that name places, rides that
// end at places, and walks that index the place list the page reads. The times below are the addon's own and
// catch a generator that swaps a ride's direction or forgets the dry walking cost.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const data = JSON.parse(readFileSync(new URL("../site/tools/data/travel.json", import.meta.url), "utf8"));
const places = new Map(data.places.map((place, index) => [place.id, { ...place, index }]));

function ride(from, to) {
	const found = data.rides.filter((candidate) => candidate.from === from && candidate.to === to);
	assert.equal(found.length >= 1, true, `no ride from ${from} to ${to}`);
	return found[0];
}

test("places have unique ids and a name, map and kind", () => {
	assert.equal(places.size, data.places.length);
	for (const place of data.places) {
		assert.match(place.id, /^(dock|taxi|portal)\d+$/, `${place.id} is not a walk key`);
		assert.equal(typeof place.name, "string");
		assert.ok(place.name.length > 0);
		assert.doesNotMatch(place.name, /^(dock|taxi|portal)\d+$/);
		assert.ok(["dock", "flight", "portal"].includes(place.kind), `${place.id} has kind ${place.kind}`);
		assert.ok(Number.isInteger(place.x) && Number.isInteger(place.y), `${place.id} is not whole yards`);
		assert.ok(Number.isInteger(place.map));
		assert.ok([null, "Alliance", "Horde"].includes(place.faction));
		assert.ok([null, "DRUID"].includes(place.class));
	}
});

test("a dock is named for a player, not by its id", () => {
	assert.equal(places.get("dock1")?.name, "Ratchet boat dock");
	for (const place of data.places) {
		if (place.kind === "dock") {
			assert.ok(place.name.length > 4, `${place.id} has no readable name`);
		}
	}
});

test("every ride ends at a place and carries whole, finite numbers", () => {
	for (const ride of data.rides) {
		assert.ok(places.has(ride.from), `${ride.from} is not a place`);
		assert.ok(places.has(ride.to), `${ride.to} is not a place`);
		assert.notEqual(ride.from, ride.to);
		assert.ok(["flight", "boat", "zeppelin", "lift", "tram", "portal"].includes(ride.mode), ride.mode);
		assert.ok(Number.isFinite(ride.seconds) && ride.seconds > 0, `${ride.from} to ${ride.to} has no time`);
		assert.ok(ride.period === null || (Number.isFinite(ride.period) && ride.period > 0));
		assert.equal(typeof ride.estimated, "boolean");
		assert.ok([null, "Alliance", "Horde"].includes(ride.faction));
		assert.ok([null, "DRUID"].includes(ride.class));
		if (ride.points !== null) {
			assert.equal(ride.points.length % 2, 0);
			assert.equal(ride.points.length >= 4, true, `${ride.from} to ${ride.to} has a line of one point`);
			for (const value of ride.points) {
				assert.ok(Number.isInteger(value));
			}
		}
	}
});

test("Stormwind to Sentinel Hill flies in 78 s and back in 86 s", () => {
	assert.equal(ride("taxi2", "taxi4").seconds, 78);
	assert.equal(ride("taxi4", "taxi2").seconds, 86);
	assert.equal(ride("taxi2", "taxi4").mode, "flight");
	assert.equal(ride("taxi2", "taxi4").estimated, false);
});

test("the Ratchet to Booty Bay boat sails at the route's own time", () => {
	const boat = ride("dock1", "dock2");
	assert.equal(boat.mode, "boat");
	assert.equal(boat.seconds, (233741 - 126887) / 1000);
	assert.equal(boat.period, 350.818);
	assert.equal(places.get("dock1").name, "Ratchet boat dock");
	assert.equal(places.get("dock2").name, "Booty Bay boat dock");
});

test("walks index the place list and hold the dry cost both ways", () => {
	const seen = new Set();
	for (const walk of data.walks) {
		assert.ok(walk.length === 4 || walk.length === 5, `walk ${walk} has no readable length`);
		if (walk.length === 5) {
			assert.equal(walk[4], true, "an estimated walk is marked true");
		}
		const [from, to, forward, back] = walk;
		assert.ok(Number.isInteger(from) && from >= 0 && from < data.places.length, `${from} is not a place index`);
		assert.ok(Number.isInteger(to) && to >= 0 && to < data.places.length, `${to} is not a place index`);
		assert.notEqual(from, to);
		assert.equal(data.places[from].map, data.places[to].map, "a walk leaves its map");
		assert.ok(Number.isInteger(forward) && forward >= 0);
		assert.ok(Number.isInteger(back) && back >= 0);
		const key = from < to ? `${from} ${to}` : `${to} ${from}`;
		assert.equal(seen.has(key), false, `walk ${key} is listed twice`);
		seen.add(key);
	}
});

test("the tram docks connect to both cities' portals", () => {
	// Routing/Planner.lua:56-59 and :90: a map with no walking bake joins its fixed places by the straight-line
	// gap, height included, marked estimated. These are those figures for the Deeprun Tram interior (369).
	const links = [
		["dock1101", "portal12", 91],
		["dock1101", "portal5", 97],
		["dock1102", "portal10", 90],
		["dock1102", "portal7", 102],
	];
	const index = (id) => places.get(id).index;
	for (const [a, b, yards] of links) {
		assert.ok(places.has(a) && places.has(b), `${a} and ${b} are offered`);
		const walk = data.walks.find(
			(entry) =>
				(entry[0] === index(a) && entry[1] === index(b)) || (entry[0] === index(b) && entry[1] === index(a)),
		);
		assert.ok(walk, `${a} and ${b} are not walkable`);
		assert.equal(walk[4], true, `${a} and ${b} is a searched walk, not the addon's estimate`);
		assert.equal(walk[2], yards);
		assert.equal(walk[3], yards);
	}

	// The platforms reach the city through each passage, both ways: the tunnel's two entries land on the
	// platforms, and the two exits lead back out.
	const graph = new Map();
	const edge = (from, to) => {
		if (!graph.has(from)) graph.set(from, []);
		graph.get(from).push(to);
	};
	for (const ride of data.rides) edge(ride.from, ride.to);
	for (const [from, to] of data.walks) {
		const a = data.places[from].id;
		const b = data.places[to].id;
		edge(a, b);
		edge(b, a);
	}
	const reaches = (from, to) => {
		const seen = new Set([from]);
		const queue = [from];
		while (queue.length > 0) {
			for (const next of graph.get(queue.shift()) ?? []) {
				if (!seen.has(next)) {
					seen.add(next);
					queue.push(next);
				}
			}
		}
		return seen.has(to);
	};
	// portal12 is the Ironforge passage's landing, portal5 its exit; portal10 and portal7 do the same for Stormwind.
	assert.equal(reaches("portal12", "dock1101"), true);
	assert.equal(reaches("dock1101", "portal5"), true);
	assert.equal(reaches("portal6", "dock1101"), true);
	assert.equal(reaches("portal10", "dock1102"), true);
	assert.equal(reaches("dock1102", "portal7"), true);
	assert.equal(reaches("portal8", "dock1102"), true);
	assert.equal(reaches("dock1101", "portal8"), true);
	assert.equal(reaches("dock1102", "portal6"), true);
});

test("no portal place is offered without a portal ride", () => {
	const portaled = new Set();
	for (const ride of data.rides) {
		if (ride.mode === "portal") {
			portaled.add(ride.from);
			portaled.add(ride.to);
		}
	}
	for (const place of data.places) {
		if (place.kind === "portal") {
			assert.ok(portaled.has(place.id), `${place.id} at ${place.name} has no portal ride`);
		}
	}
});

test("a place nothing reaches is not offered", () => {
	assert.equal(places.has("portal13"), false);
	assert.equal(
		data.rides.some((ride) => ride.from === "portal13" || ride.to === "portal13"),
		false,
	);
});

test("nothing in the network is a NaN or a missing time", () => {
	const text = JSON.stringify(data);
	assert.doesNotMatch(text, /NaN|Infinity/);
	for (const place of data.places) {
		assert.ok(Number.isFinite(place.x) && Number.isFinite(place.y));
	}
});
