// Shared helpers for the planners under /tools/.

// Fetches one of the JSON files in ../data/ beside this module, so the same code works under any
// sub-path the site is mirrored on.
export async function loadData(name) {
  const url = new URL("../data/" + name, import.meta.url);
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error("Could not load " + name + " (HTTP " + response.status + ").");
  }
  return response.json();
}

// Durations are whole seconds; hours drop the seconds, everything shorter keeps them.
export function formatTime(seconds) {
  if (!Number.isFinite(seconds)) return "unknown";
  const total = Math.max(0, Math.round(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = total % 60;
  if (hours > 0) return hours + "h " + minutes + "m";
  if (minutes > 0) return minutes + "m " + rest + "s";
  return rest + "s";
}

// Copper in, the game's gold, silver and copper out, without zero parts.
export function formatMoney(copper) {
  if (!Number.isFinite(copper)) return "unknown";
  const rounded = Math.round(copper);
  const total = Math.abs(rounded);
  const gold = Math.floor(total / 10000);
  const silver = Math.floor((total % 10000) / 100);
  const rest = total % 100;
  const parts = [];
  if (gold > 0) parts.push(gold + "g");
  if (silver > 0) parts.push(silver + "s");
  if (rest > 0) parts.push(rest + "c");
  if (parts.length === 0) return "0c";
  return (rounded < 0 ? "-" : "") + parts.join(" ");
}

// props: class, text, dataset, aria-* and other attributes, and event names (or on<event>) as
// functions. Children may be nodes, strings or nested arrays.
export function el(tag, props, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value === null || value === undefined || value === false) continue;
    if (typeof value === "function") {
      node.addEventListener(key.startsWith("on") ? key.slice(2) : key, value);
    } else if (key === "class") {
      node.className = value;
    } else if (key === "text") {
      node.textContent = value;
    } else if (key === "dataset") {
      Object.assign(node.dataset, value);
    } else {
      node.setAttribute(key, value === true ? "" : String(value));
    }
  }
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child);
  }
  return node;
}
