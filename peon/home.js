// The home page map: one real journey, planned by the same code as the route planner.

import { formatTime, loadData } from "./lib/data.js";
import { INK, RED, createMap } from "./lib/map.js";
import { planRoute } from "./lib/route.js";

const JOURNEY = { from: "taxi22", to: "taxi53", faction: "Horde", speed: 7 };
const KALIMDOR = 1;

const caption = document.getElementById("home-caption");

try {
  const [maps, travel] = await Promise.all([loadData("maps.json"), loadData("travel.json")]);
  const map = createMap(document.getElementById("home-map"), maps);
  map.show(KALIMDOR);

  const result = planRoute(travel, { ...JOURNEY, flights: true, druid: false });
  if (result) {
    const [from, to] = [JOURNEY.from, JOURNEY.to].map((id) => travel.places.find((place) => place.id === id));
    map.setPaths(result.legs.map((leg) => ({ map: KALIMDOR, points: leg.points, mode: leg.mode })));
    map.setMarkers([
      { ...from, shape: "post", color: INK, label: from.name },
      { ...to, shape: "post", color: RED, label: to.name },
    ]);
    const link = document.createElement("a");
    link.href = "route/?" + new URLSearchParams(JOURNEY);
    link.textContent = [from, to].map((place) => place.name.split(",")[0]).join(" to ");
    caption.replaceChildren(link, `, ${formatTime(result.seconds)}`);
  }
} catch {
  caption.textContent = "The map could not be loaded. Reload the page to try again.";
}
