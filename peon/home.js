// The home page map: one real journey, planned by the same code as the route planner.

import { formatTime, loadData } from "./lib/data.js";
import { INK, RED, createMap } from "./lib/map.js";
import { planRoute } from "./lib/route.js";

const JOURNEY = { from: "taxi22", to: "taxi23", faction: "Horde", speed: 7 };
const KALIMDOR = 1;
// From Feralas to Ashenvale, with the journey in the middle.
const VIEW = { minX: -4600, maxX: 3400, minY: -5200, maxY: 3400 };

const caption = document.getElementById("home-caption");

try {
  const [maps, travel] = await Promise.all([loadData("maps.json"), loadData("travel.json")]);
  const map = createMap(document.getElementById("home-map"), maps);
  map.show(KALIMDOR);
  map.fit(VIEW);

  const result = planRoute(travel, { ...JOURNEY, flights: true, druid: false });
  if (result) {
    const [from, to] = [JOURNEY.from, JOURNEY.to].map((id) => travel.places.find((place) => place.id === id));
    map.setPaths(result.legs.map((leg) => ({ map: KALIMDOR, points: leg.points, mode: leg.mode })));
    map.setMarkers([
      { ...from, shape: "start", color: INK, name: from.name.split(",")[0] },
      { ...to, shape: "cross", color: RED, name: to.name.split(",")[0] },
    ]);
    const link = document.createElement("a");
    link.href = "route/?" + new URLSearchParams(JOURNEY);
    link.textContent = [from, to].map((place) => place.name.split(",")[0]).join(" to ");
    caption.replaceChildren(link, `, ${formatTime(result.seconds)}`);
  }
} catch {
  caption.textContent = "The map could not be loaded. Reload the page to try again.";
}
