import { loadData, formatTime, el } from "../lib/data.js";
import { createMap } from "../lib/map.js";
import { planRoute, visiblePlaces } from "../lib/route.js";

const SPEEDS = [7, 11.2, 14];
const START_COLOUR = "#f2c14e";
const END_COLOUR = "#d9a441";
const STOP_COLOUR = "#bdab92";

// Places exist in the travel data; an example is skipped when a regenerated data file lacks one.
const EXAMPLES = [
  { label: "Stormwind to Sentinel Hill", from: "taxi2", to: "taxi4", faction: "Alliance" },
  { label: "Orgrimmar to Undercity", from: "taxi23", to: "taxi11", faction: "Horde" },
  { label: "Ironforge to Theramore", from: "taxi6", to: "taxi32", faction: "Alliance" },
];

const fromInput = document.querySelector("#from");
const toInput = document.querySelector("#to");
const fromChosen = document.querySelector("#from-chosen");
const toChosen = document.querySelector("#to-chosen");
const fromOptions = document.querySelector("#from-options");
const toOptions = document.querySelector("#to-options");
const factionInputs = document.querySelectorAll("input[name='faction']");
const speedInputs = document.querySelectorAll("input[name='speed']");
const flightsInput = document.querySelector("#flights");
const druidInput = document.querySelector("#druid");
const planButton = document.querySelector("#plan");
const swapButton = document.querySelector("#swap");
const summary = document.querySelector("#summary");
const steps = document.querySelector("#steps");
const mapSwitch = document.querySelector("#map-switch");
const canvas = document.querySelector("#route-canvas");

const state = {
  from: null,
  to: null,
  faction: "Alliance",
  speed: 7,
  flights: true,
  druid: false,
};

let maps = null;
let travel = null;
let places = [];
let placesById = new Map();
let visibleById = new Map();
let labels = new Map();
let idLabels = new Map();
let map = null;
let activeMap = null;
let ready = false;

summary.append(el("p", { class: "notice", text: "Loading travel data." }));

try {
  [maps, travel] = await Promise.all([loadData("maps.json"), loadData("travel.json")]);
  places = travel.places;
  placesById = new Map(places.map((place) => [place.id, place]));
  map = createMap(canvas, maps);
  ready = true;
} catch (error) {
  summary.replaceChildren(
    el("p", { class: "error", text: "The planner could not start. " + error.message }),
  );
  planButton.disabled = true;
  swapButton.disabled = true;
  fromInput.disabled = true;
  toInput.disabled = true;
}

function readQuery() {
  const params = new URLSearchParams(location.search);
  state.faction = params.get("faction") === "Horde" ? "Horde" : "Alliance";
  const speed = Number(params.get("speed"));
  state.speed = SPEEDS.includes(speed) ? speed : 7;
  state.flights = params.get("flights") !== "0";
  state.druid = params.get("druid") === "1";
  state.from = params.get("from");
  state.to = params.get("to");
  if (state.from && !placesById.has(state.from)) state.from = null;
  if (state.to && !placesById.has(state.to)) state.to = null;
}

function writeQuery() {
  const url = new URL(location.href);
  const params = new URLSearchParams();
  if (state.from) params.set("from", state.from);
  if (state.to) params.set("to", state.to);
  params.set("faction", state.faction);
  params.set("speed", String(state.speed));
  params.set("flights", state.flights ? "1" : "0");
  params.set("druid", state.druid ? "1" : "0");
  url.search = params.toString();
  history.replaceState(null, "", url);
}

function syncControls() {
  for (const input of factionInputs) input.checked = input.value === state.faction;
  for (const input of speedInputs) input.checked = Number(input.value) === state.speed;
  flightsInput.checked = state.flights;
  druidInput.checked = state.druid;
}

// A name shared by two places gains its map's name, so a datalist pick is never ambiguous.
function buildLabels() {
  labels = new Map();
  idLabels = new Map();
  visibleById = new Map();

  const visible = visiblePlaces(places, { faction: state.faction, druid: state.druid });
  const counts = new Map();
  for (const place of visible) counts.set(place.name, (counts.get(place.name) ?? 0) + 1);
  visible.sort((a, b) => a.name.localeCompare(b.name, "en-GB"));

  const names = [];
  for (const place of visible) {
    const mapName = maps[place.map]?.name;
    const label =
      counts.get(place.name) > 1 && mapName ? `${place.name} (${mapName})` : place.name;
    labels.set(label.toLowerCase(), place.id);
    idLabels.set(place.id, label);
    visibleById.set(place.id, place);
    names.push(label);
  }

  fillOptions(fromOptions, names);
  fillOptions(toOptions, names);
}

function fillOptions(datalist, names) {
  datalist.replaceChildren(...names.map((name) => el("option", { value: name })));
}

function syncInputs() {
  fromInput.value = idLabels.get(state.from) ?? "";
  toInput.value = idLabels.get(state.to) ?? "";
}

// The input clips long place names, so the chosen place is repeated in full underneath it.
function syncChoiceNotes() {
  for (const [node, id] of [
    [fromChosen, state.from],
    [toChosen, state.to],
  ]) {
    const label = id ? idLabels.get(id) : "";
    node.textContent = label ? `Selected: ${label}` : "";
    node.hidden = !label;
  }
}

function readControls() {
  state.faction = document.querySelector("input[name='faction']:checked")?.value ?? "Alliance";
  const speed = Number(document.querySelector("input[name='speed']:checked")?.value);
  state.speed = SPEEDS.includes(speed) ? speed : 7;
  state.flights = flightsInput.checked;
  state.druid = druidInput.checked;
}

function placeFromInput(input) {
  return labels.get(input.value.trim().toLowerCase()) ?? null;
}

function commitInputs() {
  state.from = placeFromInput(fromInput);
  state.to = placeFromInput(toInput);
}

function removeHiddenEnds() {
  if (state.from && !visibleById.has(state.from)) state.from = null;
  if (state.to && !visibleById.has(state.to)) state.to = null;
}

function stepTitle(leg) {
  const name = placesById.get(leg.to)?.name ?? leg.to;
  switch (leg.mode) {
    case "walk":
      return `Walk to ${name}`;
    case "flight":
      return `Fly to ${name}`;
    case "portal":
      return `Take the portal to ${name}`;
    case "boat":
    case "zeppelin":
    case "tram":
    case "lift":
      return `Take the ${leg.mode} to ${name}`;
    default:
      return `Travel to ${name}`;
  }
}

function stepMeta(leg) {
  const estimated = leg.estimated ? ", estimated" : "";
  if (leg.mode === "walk") {
    const yards = Math.round(leg.yards).toLocaleString("en-GB");
    return `${yards} yards, ${formatTime(leg.seconds)}${estimated}`;
  }
  if (leg.mode === "portal") return `${formatTime(leg.seconds)}${estimated}`;
  if (leg.mode === "flight") {
    const yards = Number.isFinite(leg.yards)
      ? `${Math.round(leg.yards).toLocaleString("en-GB")} yards`
      : "distance unknown";
    return `${formatTime(leg.seconds)}, ${yards}${estimated}`;
  }
  const crossing = formatTime(Math.max(0, leg.seconds - leg.wait));
  const every = `About every ${formatTime(leg.period)}; `;
  return `${every}${crossing} travelling, about ${formatTime(leg.wait)} waiting${estimated}`;
}

function stepColour(mode) {
  if (mode === "walk") return "is-grey";
  if (mode === "flight" || mode === "portal") return "is-green";
  return "is-yellow";
}

function renderSteps(result) {
  if (result.legs.length === 0) {
    steps.append(el("p", { class: "notice", text: "You are already there." }));
    return;
  }
  const list = el("ol", { class: "step-list" });
  for (const leg of result.legs) {
    list.append(
      el(
        "li",
        { class: `step ${stepColour(leg.mode)}` },
        el("span", { class: "step-title", text: stepTitle(leg) }),
        el("span", { class: "step-meta", text: stepMeta(leg) }),
      ),
    );
  }
  steps.append(list);
}

function exampleIsUsable(example) {
  return [example.from, example.to].every((id) => {
    const place = placesById.get(id);
    return place && (!place.faction || place.faction === example.faction) && !place.class;
  });
}

function renderExamples() {
  const usable = EXAMPLES.filter(exampleIsUsable);
  if (usable.length === 0) return;
  const buttons = usable.map((example) =>
    el("button", {
      type: "button",
      class: "button-quiet",
      text: example.label,
      click: () => useExample(example),
    }),
  );
  summary.append(
    el(
      "div",
      { class: "field" },
      el("p", { class: "field-label", text: "Example routes" }),
      el("div", { class: "field-row" }, ...buttons),
    ),
  );
}

function useExample(example) {
  state.faction = example.faction;
  state.from = example.from;
  state.to = example.to;
  state.flights = true;
  state.druid = false;
  syncControls();
  buildLabels();
  syncInputs();
  render();
}

function boundsOf(points) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < points.length; i += 2) {
    minX = Math.min(minX, points[i]);
    maxX = Math.max(maxX, points[i]);
    minY = Math.min(minY, points[i + 1]);
    maxY = Math.max(maxY, points[i + 1]);
  }
  if (!Number.isFinite(minX)) return null;
  const padX = Math.max(300, (maxX - minX) * 0.12);
  const padY = Math.max(300, (maxY - minY) * 0.12);
  return { minX: minX - padX, minY: minY - padY, maxX: maxX + padX, maxY: maxY + padY };
}

// Without a route the map still shows the chosen place, or the first continent.
function showPlaceMap(shown) {
  map.setPaths([]);
  map.setMarkers(
    shown.map((place) => ({
      id: place.id,
      map: place.map,
      x: place.x,
      y: place.y,
      color: START_COLOUR,
      shape: "dot",
      label: place.name,
    })),
  );
  const first = shown.find((place) => maps[place.map]);
  const mapId = first?.map ?? Object.keys(maps)[0];
  if (mapId === undefined || !maps[mapId]) return;
  activeMap = mapId;
  map.show(mapId);
  const onMap = shown.filter((place) => String(place.map) === String(mapId));
  const bounds = boundsOf(onMap.flatMap((place) => [place.x, place.y]));
  if (bounds) map.fit(bounds);
}

function renderMap(result, fromPlace, toPlace) {
  const views = new Map();
  const viewFor = (mapId) => {
    if (!views.has(mapId)) views.set(mapId, { paths: [], markers: new Map(), points: [] });
    return views.get(mapId);
  };
  const mark = (place, shape, colour, label) => {
    const view = viewFor(place.map);
    view.markers.set(place.id, {
      id: place.id,
      map: place.map,
      x: place.x,
      y: place.y,
      color: colour,
      shape,
      label,
    });
    view.points.push(place.x, place.y);
  };
  const markStop = (place) => {
    const view = viewFor(place.map);
    if (view.markers.has(place.id)) return;
    view.markers.set(place.id, {
      id: place.id,
      map: place.map,
      x: place.x,
      y: place.y,
      color: STOP_COLOUR,
      shape: "ring",
      label: place.name,
    });
    view.points.push(place.x, place.y);
  };

  if (fromPlace.id === toPlace.id) {
    mark(fromPlace, "dot", START_COLOUR, `Start and finish: ${fromPlace.name}`);
  } else {
    mark(fromPlace, "dot", START_COLOUR, `Start: ${fromPlace.name}`);
    mark(toPlace, "diamond", END_COLOUR, `Finish: ${toPlace.name}`);
  }

  for (const leg of result.legs) {
    const a = placesById.get(leg.from);
    const b = placesById.get(leg.to);
    if (!a || !b) continue;
    if (a.map === b.map && Array.isArray(leg.points) && leg.points.length >= 4) {
      const view = viewFor(a.map);
      view.paths.push({ map: a.map, points: leg.points, mode: leg.mode });
      view.points.push(...leg.points);
    }
    if (a.map !== b.map || leg.mode !== "walk") {
      markStop(a);
      markStop(b);
    }
  }

  map.setPaths([...views.values()].flatMap((view) => view.paths));
  map.setMarkers([...views.values()].flatMap((view) => [...view.markers.values()]));

  const order = [fromPlace.map];
  for (const leg of result.legs) {
    const place = placesById.get(leg.to);
    if (place && !order.includes(place.map)) order.push(place.map);
  }
  const usable = order.filter((mapId) => maps[mapId]);
  if (usable.length === 0) {
    summary.append(
      el("p", {
        class: "notice",
        text: "This route is on a map that is not drawn here. The steps list the way.",
      }),
    );
    return;
  }
  if (usable.length < order.length) {
    summary.append(
      el("p", {
        class: "notice",
        text: "Part of this route is on a map that is not drawn here, so the map shows the rest and the steps list every leg.",
      }),
    );
  }

  if (!usable.includes(activeMap)) activeMap = usable[0];

  const show = (mapId) => {
    activeMap = mapId;
    map.show(mapId);
    const bounds = boundsOf(views.get(mapId)?.points ?? []);
    if (bounds) map.fit(bounds);
    for (const button of mapSwitch.querySelectorAll("button")) {
      button.setAttribute("aria-pressed", String(button.dataset.map === String(mapId)));
    }
  };

  if (usable.length > 1) {
    const group = el("div", { class: "segmented", role: "group", "aria-label": "Map to show" });
    for (const mapId of usable) {
      group.append(
        el("button", {
          type: "button",
          text: maps[mapId].name,
          "aria-pressed": String(mapId === activeMap),
          dataset: { map: String(mapId) },
          click: () => show(mapId),
        }),
      );
    }
    mapSwitch.append(group);
  }

  show(activeMap);
}

function render() {
  writeQuery();
  syncChoiceNotes();
  summary.replaceChildren();
  steps.replaceChildren();
  mapSwitch.replaceChildren();

  if (!state.from || !state.to) {
    showPlaceMap([state.from, state.to].filter(Boolean).map((id) => placesById.get(id)));
    summary.append(
      el("p", { class: "notice", text: "Choose a start and a destination to plan a route." }),
    );
    renderExamples();
    return;
  }

  const fromPlace = placesById.get(state.from);
  const toPlace = placesById.get(state.to);
  const result = planRoute(travel, {
    from: state.from,
    to: state.to,
    faction: state.faction,
    speed: state.speed,
    druid: state.druid,
    flights: state.flights,
  });

  if (!result) {
    showPlaceMap([fromPlace, toPlace]);
    summary.append(
      el("p", {
        class: "error",
        text: "No route found with these settings. Try allowing flight paths, or choose another place.",
      }),
    );
    return;
  }

  const walked = result.legs
    .filter((leg) => leg.mode === "walk")
    .reduce((total, leg) => total + leg.yards, 0);

  summary.append(
    el(
      "div",
      { class: "stat-row" },
      el(
        "div",
        { class: "stat" },
        el("span", { class: "stat-label", text: "Total time" }),
        el("strong", {
          text: result.estimated
            ? `${formatTime(result.seconds)} (estimated)`
            : formatTime(result.seconds),
        }),
      ),
      el(
        "div",
        { class: "stat" },
        el("span", { class: "stat-label", text: "Waiting" }),
        el("strong", { text: result.wait > 0 ? formatTime(result.wait) : "None" }),
      ),
      el(
        "div",
        { class: "stat" },
        el("span", { class: "stat-label", text: "Walked" }),
        el("strong", {
          text: walked > 0 ? `${Math.round(walked).toLocaleString("en-GB")} yards` : "None",
        }),
      ),
    ),
  );

  const usesFlight = result.legs.some((leg) => leg.mode === "flight");
  const usesWalk = result.legs.some((leg) => leg.mode === "walk");
  const sentences = [
    "Waits are averages: boats, zeppelins, trams and lifts are assumed to leave halfway through their timetable.",
  ];
  if (result.estimated) sentences.push("This is an estimate: at least one time is estimated.");
  if (usesFlight) sentences.push("Every flight path is assumed to be unlocked.");
  if (usesWalk) {
    sentences.push(
      "Walking is measured along real paths, but the map draws each walk as a straight line.",
    );
  }
  summary.append(
    el("div", { class: "notice" }, ...sentences.map((text) => el("p", { text }))),
  );

  renderSteps(result);
  renderMap(result, fromPlace, toPlace);
}

planButton.addEventListener("click", () => {
  if (!ready) return;
  commitInputs();
  render();
});

swapButton.addEventListener("click", () => {
  if (!ready) return;
  commitInputs();
  [state.from, state.to] = [state.to, state.from];
  syncInputs();
  render();
});

for (const input of factionInputs) {
  input.addEventListener("change", () => {
    if (!ready) return;
    readControls();
    buildLabels();
    removeHiddenEnds();
    syncInputs();
    render();
  });
}

for (const input of speedInputs) {
  input.addEventListener("change", () => {
    if (!ready) return;
    readControls();
    render();
  });
}

flightsInput.addEventListener("change", () => {
  if (!ready) return;
  readControls();
  render();
});

// Turning the druid option off hides class restricted places, including a selected one.
druidInput.addEventListener("change", () => {
  if (!ready) return;
  readControls();
  buildLabels();
  removeHiddenEnds();
  syncInputs();
  render();
});

fromInput.addEventListener("change", () => {
  if (!ready) return;
  state.from = placeFromInput(fromInput);
  render();
});

toInput.addEventListener("change", () => {
  if (!ready) return;
  state.to = placeFromInput(toInput);
  render();
});

for (const input of [fromInput, toInput]) {
  input.addEventListener("keydown", (event) => {
    if (!ready || event.key !== "Enter") return;
    event.preventDefault();
    commitInputs();
    render();
  });
}

if (ready) {
  readQuery();
  syncControls();
  buildLabels();
  removeHiddenEnds();
  syncInputs();
  render();
}
