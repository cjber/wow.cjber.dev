// Canvas world map: north is up, x grows north and y grows west. The world-to-image maths is exported
// free of the DOM so it can be tested in Node.

const MAX_PIXEL_RATIO = 3;
const WHEEL_RATE = 0.0015;
const KEY_PAN = 60;
const HIT_RADIUS = 12;
const MARKER_RADIUS = 4.5;
const START_RADIUS = 7;
const FONT = '"IM Fell English", Georgia, serif';
// The bare paper of the map images, so the canvas around an image reads as more of the same sheet.
const GROUND = "#dcc690";
export const INK = "#3a2211";
export const RED = "#a32015";
const SEA = "#1d4757";
const PAPER = "#f6e8c4";
const HALO = "rgba(246, 232, 196, 0.9)";

// Where the compass lines of each map meet, as a share of its height and width from the north west.
const COMPASS = { x: 0.9, y: 0.4 };
const ROSE_RADIUS = 46;
const ROSE_INSET = ROSE_RADIUS + 34;
const ROSE_MIN_WIDTH = 480;
const BEARING = "rgba(58, 34, 17, 0.26)";

export const PATH_STYLES = {
  walk: { color: INK, width: 3.5, dash: [0.1, 7] },
  flight: { color: RED, width: 3.5, dash: [12, 8] },
  boat: { color: SEA, width: 3.5, dash: [12, 8] },
  zeppelin: { color: SEA, width: 3.5, dash: [12, 8] },
  portal: { color: "#6a3d8f", width: 3, dash: null },
  tram: { color: INK, width: 3.5, dash: [12, 8] },
  lift: { color: INK, width: 3.5, dash: [12, 8] },
};

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function mapBounds(map) {
  return {
    minX: map.xMax - map.height * map.res,
    maxX: map.xMax,
    minY: map.yMax - map.width * map.res,
    maxY: map.yMax,
  };
}

export function project(view, x, y, width, height) {
  return {
    x: width / 2 - (y - view.centerY) * view.scale,
    y: height / 2 - (x - view.centerX) * view.scale,
  };
}

export function unproject(view, px, py, width, height) {
  return {
    x: view.centerX + (height / 2 - py) / view.scale,
    y: view.centerY + (width / 2 - px) / view.scale,
  };
}

function clampView(view, map, width, height) {
  const rect = mapBounds(map);
  const halfX = height / 2 / view.scale;
  const halfY = width / 2 / view.scale;
  return {
    centerX: rect.maxX - rect.minX <= halfX * 2
      ? (rect.minX + rect.maxX) / 2
      : clamp(view.centerX, rect.minX + halfX, rect.maxX - halfX),
    centerY: rect.maxY - rect.minY <= halfY * 2
      ? (rect.minY + rect.maxY) / 2
      : clamp(view.centerY, rect.minY + halfY, rect.maxY - halfY),
    scale: view.scale,
  };
}

function maxScaleFor(map, minScale) {
  return Math.max(minScale * 2, Math.min(8 / map.res, minScale * 12));
}

export function fitView(map, bounds, width, height, padding = 24) {
  const rect = mapBounds(map);
  const canvasWidth = width || 1;
  const canvasHeight = height || 1;
  const pad = Math.min(padding, canvasWidth / 4, canvasHeight / 4);
  const usableWidth = Math.max(canvasWidth - pad * 2, 8);
  const usableHeight = Math.max(canvasHeight - pad * 2, 8);
  const mapSpanY = rect.maxY - rect.minY;
  const mapSpanX = rect.maxX - rect.minX;
  const minScale = Math.min(usableWidth / mapSpanY, usableHeight / mapSpanX);
  const maxScale = maxScaleFor(map, minScale);
  const target = bounds || rect;
  const minX = Math.min(target.minX, target.maxX);
  const minY = Math.min(target.minY, target.maxY);
  const maxX = Math.max(target.minX, target.maxX);
  const maxY = Math.max(target.minY, target.maxY);
  const rawSpanY = maxY - minY;
  const rawSpanX = maxX - minX;
  // A zero span would divide by zero, so fit the smallest useful box around the centre instead.
  const spanY = rawSpanY > 1e-6 ? rawSpanY : Math.min(mapSpanY, 200);
  const spanX = rawSpanX > 1e-6 ? rawSpanX : Math.min(mapSpanX, 200);
  const scale = clamp(Math.min(usableWidth / spanY, usableHeight / spanX), minScale, maxScale);
  return clampView({
    centerX: (minX + maxX) / 2,
    centerY: (minY + maxY) / 2,
    scale,
  }, map, canvasWidth, canvasHeight);
}

function overlaps(a, b) {
  return a.x < b.x + b.width && b.x < a.x + a.width
    && a.y < b.y + b.height && b.y < a.y + a.height;
}

function tracePath(context, points) {
  context.beginPath();
  context.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i += 1) context.lineTo(points[i].x, points[i].y);
}

export function createMap(canvas, maps, { onSelect } = {}) {
  const context = canvas.getContext("2d");
  const imageCache = new Map();
  const pointers = new Map();

  let currentId = null;
  let view = null;
  let pendingFit;
  let markers = [];
  let paths = [];
  let hover = null;
  let drag = null;
  let pinch = null;
  let suppressClick = false;
  let width = 0;
  let height = 0;
  let dpr = 1;
  let frame = 0;

  canvas.tabIndex = 0;
  canvas.style.display = "block";
  // One finger scrolls the page past the map; two move and zoom it.
  canvas.style.touchAction = "pan-y";
  canvas.style.cursor = "grab";
  canvas.setAttribute("role", "application");
  canvas.setAttribute("aria-label", "Map. Choose a map to begin.");

  function imageFor(id) {
    let entry = imageCache.get(id);
    if (entry) return entry;
    entry = { img: null, ready: false, failed: false };
    imageCache.set(id, entry);
    const image = new Image();
    image.decoding = "async";
    entry.img = image;
    image.onload = () => {
      entry.ready = true;
      invalidate();
    };
    image.onerror = () => {
      entry.failed = true;
      invalidate();
    };
    image.src = new URL(`../data/${maps[id].image}`, import.meta.url).href;
    return entry;
  }

  function measure() {
    const rect = canvas.getBoundingClientRect();
    width = rect.width;
    height = rect.height;
    dpr = Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO);
    const pixelWidth = Math.max(1, Math.round(width * dpr));
    const pixelHeight = Math.max(1, Math.round(height * dpr));
    if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
    if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
  }

  function invalidate() {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      draw();
    });
  }

  function scaleLimits(map) {
    const whole = fitView(map, null, width, height);
    return { min: whole.scale, max: maxScaleFor(map, whole.scale) };
  }

  function ensureView(map) {
    if (pendingFit !== undefined) {
      view = fitView(map, pendingFit, width, height);
      pendingFit = undefined;
    } else if (!view) {
      view = fitView(map, null, width, height);
    } else {
      const limits = scaleLimits(map);
      view = clampView({
        centerX: view.centerX,
        centerY: view.centerY,
        scale: clamp(view.scale, limits.min, limits.max),
      }, map, width, height);
    }
  }

  function drawMessage(message) {
    context.fillStyle = INK;
    context.font = `20px ${FONT}`;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(message, width / 2, height / 2);
  }

  function drawImageSlice(map, image) {
    const rect = mapBounds(map);
    const halfHeight = height / 2 / view.scale;
    const halfWidth = width / 2 / view.scale;
    const north = Math.min(rect.maxX, view.centerX + halfHeight);
    const south = Math.max(rect.minX, view.centerX - halfHeight);
    const west = Math.min(rect.maxY, view.centerY + halfWidth);
    const east = Math.max(rect.minY, view.centerY - halfWidth);
    if (north <= south || west <= east) return;
    const sourceX = (rect.maxY - west) / map.res;
    const sourceY = (rect.maxX - north) / map.res;
    const sourceWidth = (west - east) / map.res;
    const sourceHeight = (north - south) / map.res;
    const topLeft = project(view, north, west, width, height);
    context.imageSmoothingEnabled = true;
    context.drawImage(
      image,
      sourceX,
      sourceY,
      sourceWidth,
      sourceHeight,
      topLeft.x,
      topLeft.y,
      sourceWidth * map.res * view.scale,
      sourceHeight * map.res * view.scale,
    );
  }

  // The sixteen bearings an old chart rules across its seas, fixed to the map so they move with it.
  function drawBearings(map) {
    const centre = project(
      view,
      map.xMax - map.height * map.res * COMPASS.y,
      map.yMax - map.width * map.res * COMPASS.x,
      width,
      height,
    );
    const reach = Math.hypot(centre.x, centre.y) + width + height;
    context.beginPath();
    for (let i = 0; i < 16; i += 1) {
      const angle = (i * Math.PI) / 8;
      context.moveTo(centre.x, centre.y);
      context.lineTo(centre.x + Math.cos(angle) * reach, centre.y + Math.sin(angle) * reach);
    }
    context.lineWidth = 0.8;
    context.strokeStyle = BEARING;
    context.stroke();
  }

  function roseBox() {
    const reach = ROSE_RADIUS + 26;
    return { x: width - ROSE_INSET - reach, y: height - ROSE_INSET - reach, width: reach * 2, height: reach * 2 };
  }

  // North is always up, so the rose stays in its corner while the map moves beneath it.
  function drawRose(x, y) {
    const point = (angle, length) => [x + Math.sin(angle) * length, y - Math.cos(angle) * length];
    context.lineWidth = 1.2;
    context.lineJoin = "miter";
    context.strokeStyle = INK;
    for (const share of [0.62, 0.55]) {
      context.beginPath();
      context.arc(x, y, ROSE_RADIUS * share, 0, Math.PI * 2);
      context.stroke();
    }
    for (const [turn, length, waist] of [[Math.PI / 4, 0.72, 0.21], [0, 1, 0.27]]) {
      for (let i = 0; i < 4; i += 1) {
        const angle = turn + (i * Math.PI) / 2;
        for (const side of [-1, 1]) {
          context.beginPath();
          context.moveTo(x, y);
          context.lineTo(...point(angle + (side * Math.PI) / 4, ROSE_RADIUS * waist));
          context.lineTo(...point(angle, ROSE_RADIUS * length));
          context.closePath();
          context.fillStyle = side < 0 ? INK : PAPER;
          context.fill();
          context.stroke();
        }
      }
    }
    context.font = `20px ${FONT}`;
    context.textAlign = "center";
    context.textBaseline = "middle";
    drawText("N", x, y - ROSE_RADIUS - 13);
  }

  function drawText(text, x, y) {
    context.lineJoin = "round";
    context.lineWidth = 4;
    context.strokeStyle = HALO;
    context.strokeText(text, x, y);
    context.fillStyle = INK;
    context.fillText(text, x, y);
  }

  function drawLabels(map) {
    const placed = width >= ROSE_MIN_WIDTH ? [roseBox()] : [];
    const place = (text, x, y) => {
      const labelWidth = context.measureText(text).width;
      const box = { x: x - labelWidth / 2 - 4, y: y - 11, width: labelWidth + 8, height: 22 };
      if (box.x < 2 || box.x + box.width > width - 2 || box.y < 2 || box.y + box.height > height - 2) return;
      if (placed.some((other) => overlaps(other, box))) return;
      placed.push(box);
      drawText(text, x, y);
    };
    context.textAlign = "center";
    context.textBaseline = "middle";

    // A journey's ends are named first, so a zone's name gives way to them.
    context.font = `20px ${FONT}`;
    for (const marker of markers) {
      if (!marker.name || String(marker.map) !== currentId) continue;
      const point = project(view, marker.x, marker.y, width, height);
      placed.push({ x: point.x - 12, y: point.y - 12, width: 24, height: 24 });
      const half = context.measureText(marker.name).width / 2 + 8;
      place(marker.name, clamp(point.x, half, Math.max(half, width - half)), point.y + 28);
    }

    const zones = map.zones
      .map((zone) => ({
        name: zone.name,
        point: project(view, (zone.minX + zone.maxX) / 2, (zone.minY + zone.maxY) / 2, width, height),
        zoneWidth: (zone.maxY - zone.minY) * view.scale,
        zoneHeight: (zone.maxX - zone.minX) * view.scale,
      }))
      .filter((zone) => zone.zoneWidth >= 28 && zone.zoneHeight >= 14)
      .sort((a, b) => b.zoneWidth * b.zoneHeight - a.zoneWidth * a.zoneHeight);
    context.font = `italic 18px ${FONT}`;
    for (const { name, point, zoneWidth } of zones) {
      if (context.measureText(name).width <= zoneWidth * 0.9) place(name, point.x, point.y);
    }
  }

  function drawPaths() {
    context.save();
    context.lineJoin = "round";
    context.lineCap = "round";
    for (const path of paths) {
      if (String(path.map) !== currentId) continue;
      const source = path.points;
      if (source.length < 4) continue;
      const points = [];
      for (let i = 0; i + 1 < source.length; i += 2) {
        points.push(project(view, source[i], source[i + 1], width, height));
      }
      if (points.length < 2) continue;
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const point of points) {
        if (point.x < minX) minX = point.x;
        if (point.x > maxX) maxX = point.x;
        if (point.y < minY) minY = point.y;
        if (point.y > maxY) maxY = point.y;
      }
      if (maxX < -64 || minX > width + 64 || maxY < -64 || minY > height + 64) continue;

      const style = PATH_STYLES[path.mode];
      context.setLineDash([]);
      context.lineWidth = style.width + 3;
      context.strokeStyle = HALO;
      tracePath(context, points);
      context.stroke();
      context.setLineDash(style.dash || []);
      context.lineWidth = style.width;
      context.strokeStyle = style.color;
      tracePath(context, points);
      context.stroke();
    }
    context.setLineDash([]);
    context.restore();
  }

  // The journey ends where the cross is.
  function drawCross(point, color) {
    context.beginPath();
    context.moveTo(point.x - 10, point.y - 9);
    context.lineTo(point.x + 10, point.y + 10);
    context.moveTo(point.x + 10, point.y - 10);
    context.lineTo(point.x - 9, point.y + 9);
    context.lineCap = "round";
    context.lineWidth = 10;
    context.strokeStyle = PAPER;
    context.stroke();
    context.lineWidth = 5;
    context.strokeStyle = color;
    context.stroke();
  }

  function drawMarkerGroup(group) {
    if (group.shape === "cross") {
      for (const point of group.points) drawCross(point, group.color);
      return;
    }
    context.beginPath();
    for (const point of group.points) {
      if (group.shape === "diamond") {
        context.moveTo(point.x, point.y - 5.5);
        context.lineTo(point.x + 5.5, point.y);
        context.lineTo(point.x, point.y + 5.5);
        context.lineTo(point.x - 5.5, point.y);
        context.closePath();
      } else {
        const radius = group.shape === "start" ? START_RADIUS : MARKER_RADIUS;
        context.moveTo(point.x + radius, point.y);
        context.arc(point.x, point.y, radius, 0, Math.PI * 2);
      }
    }
    if (group.shape === "ring" || group.shape === "start") {
      context.fillStyle = PAPER;
      context.fill();
      context.lineWidth = group.shape === "start" ? 4 : 2.5;
      context.strokeStyle = group.color;
      context.stroke();
      return;
    }
    // Halo before fill, so crowded markers merge into one halo instead of hiding each other.
    context.lineWidth = 3;
    context.strokeStyle = PAPER;
    context.stroke();
    context.fillStyle = group.color;
    context.fill();
  }

  function drawMarkers() {
    const groups = new Map();
    for (const marker of markers) {
      if (String(marker.map) !== currentId) continue;
      const point = project(view, marker.x, marker.y, width, height);
      if (point.x < -16 || point.x > width + 16 || point.y < -16 || point.y > height + 16) continue;
      const key = `${marker.shape} ${marker.color}`;
      let group = groups.get(key);
      if (!group) {
        group = { shape: marker.shape, color: marker.color, points: [] };
        groups.set(key, group);
      }
      group.points.push(point);
    }
    for (const group of groups.values()) drawMarkerGroup(group);
  }

  function drawHover() {
    if (!hover) return;
    const point = project(view, hover.x, hover.y, width, height);
    if (point.x < -20 || point.x > width + 20 || point.y < -20 || point.y > height + 20) return;
    context.beginPath();
    context.arc(point.x, point.y, MARKER_RADIUS + 4.5, 0, Math.PI * 2);
    context.lineWidth = 5;
    context.strokeStyle = PAPER;
    context.stroke();
    context.lineWidth = 2.5;
    context.strokeStyle = INK;
    context.stroke();
    if (!hover.label) return;

    context.font = `18px ${FONT}`;
    context.textAlign = "left";
    context.textBaseline = "middle";
    const padding = 9;
    const boxHeight = 30;
    const maxBoxWidth = Math.max(width - 8, 40);
    const fullWidth = context.measureText(hover.label).width + padding * 2;
    const boxWidth = Math.min(fullWidth, maxBoxWidth);
    const boxX = clamp(point.x + 12, 4, Math.max(4, width - boxWidth - 4));
    const boxY = clamp(point.y - 18 - boxHeight, 4, Math.max(4, height - boxHeight - 4));
    let text = hover.label;
    if (fullWidth > maxBoxWidth) {
      while (text.length > 1 && context.measureText(`${text}...`).width > boxWidth - padding * 2) {
        text = text.slice(0, -1);
      }
      text = `${text}...`;
    }

    context.fillStyle = INK;
    context.fillRect(boxX, boxY, boxWidth, boxHeight);
    context.fillStyle = PAPER;
    context.fillText(text, boxX + padding, boxY + boxHeight / 2 + 1);
  }

  function draw() {
    measure();
    context.save();
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    context.clearRect(0, 0, width, height);
    context.fillStyle = GROUND;
    context.fillRect(0, 0, width, height);
    if (width <= 0 || height <= 0) {
      context.restore();
      return;
    }

    const map = maps[currentId];
    if (!map) {
      context.restore();
      return;
    }
    ensureView(map);
    const entry = imageFor(currentId);
    if (entry.ready) drawImageSlice(map, entry.img);
    else drawMessage(entry.failed ? "The map image could not be loaded." : "Loading map...");

    context.beginPath();
    context.rect(0, 0, width, height);
    context.clip();
    drawBearings(map);
    drawPaths();
    drawMarkers();
    // Labels sit above the markers: a spawn map can put dozens of markers over a zone centre.
    drawLabels(map);
    if (width >= ROSE_MIN_WIDTH) drawRose(width - ROSE_INSET, height - ROSE_INSET);
    drawHover();
    context.restore();
  }

  function pointFrom(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
    };
  }

  function markerAt(point) {
    if (!view) return null;
    let best = null;
    let bestDistance = HIT_RADIUS * HIT_RADIUS;
    for (let i = markers.length - 1; i >= 0; i -= 1) {
      const marker = markers[i];
      if (String(marker.map) !== currentId) continue;
      const projected = project(view, marker.x, marker.y, width, height);
      const distance = (projected.x - point.x) ** 2 + (projected.y - point.y) ** 2;
      if (distance > HIT_RADIUS * HIT_RADIUS) continue;
      if (best === null || distance < bestDistance) {
        bestDistance = distance;
        best = marker;
      }
    }
    return best;
  }

  function setHover(marker) {
    const next = marker
      ? { id: marker.id, x: marker.x, y: marker.y, label: marker.label }
      : null;
    const changed = next === null
      ? hover !== null
      : hover === null
        || next.id !== hover.id
        || next.x !== hover.x
        || next.y !== hover.y
        || next.label !== hover.label;
    if (!changed) return;
    hover = next;
    invalidate();
  }

  function updateHover(point) {
    const marker = markerAt(point);
    setHover(marker);
    canvas.style.cursor = marker ? "pointer" : "grab";
  }

  function moveBy(dx, dy) {
    if (!view || (dx === 0 && dy === 0)) return;
    view = clampView({
      centerX: view.centerX + dy / view.scale,
      centerY: view.centerY + dx / view.scale,
      scale: view.scale,
    }, maps[currentId], width, height);
    invalidate();
  }

  function zoomAt(px, py, factor) {
    if (!view || width <= 0 || height <= 0) return;
    const limits = scaleLimits(maps[currentId]);
    const anchor = unproject(view, px, py, width, height);
    const scale = clamp(view.scale * factor, limits.min, limits.max);
    if (scale === view.scale) return;
    view = clampView({
      centerX: anchor.x - (height / 2 - py) / scale,
      centerY: anchor.y - (width / 2 - px) / scale,
      scale,
    }, maps[currentId], width, height);
    invalidate();
  }

  function show(mapId) {
    currentId = String(mapId);
    view = null;
    hover = null;
    pendingFit = null;
    imageFor(currentId);
    canvas.setAttribute("aria-label", `Map of ${maps[currentId].name}. Arrow keys pan, plus and minus zoom.`);
    invalidate();
  }

  function fit(bounds) {
    pendingFit = bounds || null;
    if (width > 0 && height > 0) {
      view = fitView(maps[currentId], pendingFit, width, height);
      pendingFit = undefined;
    }
    invalidate();
  }

  function setMarkers(next) {
    markers = next;
    if (hover && !markers.some((marker) => marker.id === hover.id)) hover = null;
    invalidate();
  }

  function setPaths(next) {
    paths = next;
    invalidate();
  }

  function releaseCapture(pointerId) {
    try {
      canvas.releasePointerCapture(pointerId);
    } catch {
      // A browser can throw when the pointer has already gone.
    }
  }

  function onPointerDown(event) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const point = pointFrom(event);
    pointers.set(event.pointerId, point);
    canvas.setPointerCapture(event.pointerId);
    if (pointers.size === 1) {
      drag = { id: event.pointerId, x: point.x, y: point.y, moved: 0 };
      pinch = null;
      suppressClick = false;
    } else {
      drag = null;
      pinch = null;
      suppressClick = true;
    }
    canvas.focus({ preventScroll: true });
    canvas.style.cursor = "grabbing";
  }

  function pinchMove() {
    const points = [...pointers.values()];
    const first = points[0];
    const second = points[1];
    const distance = Math.hypot(first.x - second.x, first.y - second.y);
    const midX = (first.x + second.x) / 2;
    const midY = (first.y + second.y) / 2;
    if (pinch) {
      moveBy(midX - pinch.x, midY - pinch.y);
      if (pinch.distance > 0 && distance > 0) zoomAt(midX, midY, distance / pinch.distance);
    }
    pinch = { x: midX, y: midY, distance };
  }

  function onPointerMove(event) {
    const point = pointFrom(event);
    if (!pointers.has(event.pointerId)) {
      if (event.pointerType === "mouse") updateHover(point);
      return;
    }
    pointers.set(event.pointerId, point);
    if (pointers.size >= 2) {
      pinchMove();
      return;
    }
    if (!drag || drag.id !== event.pointerId) return;
    const dx = point.x - drag.x;
    const dy = point.y - drag.y;
    drag.x = point.x;
    drag.y = point.y;
    drag.moved += Math.hypot(dx, dy);
    if (event.pointerType !== "touch") moveBy(dx, dy);
  }

  function onPointerUp(event) {
    if (!pointers.has(event.pointerId)) return;
    const point = pointers.get(event.pointerId);
    pointers.delete(event.pointerId);
    releaseCapture(event.pointerId);
    if (drag && drag.id === event.pointerId) {
      const moved = drag.moved > 4;
      if (moved) suppressClick = true;
      drag = null;
      if (!moved && event.pointerType !== "mouse") setHover(markerAt(point));
    }
    if (pointers.size < 2) pinch = null;
    canvas.style.cursor = "grab";
  }

  function onPointerCancel(event) {
    pointers.delete(event.pointerId);
    releaseCapture(event.pointerId);
    if (drag && drag.id === event.pointerId) drag = null;
    if (pointers.size < 2) pinch = null;
    suppressClick = true;
    canvas.style.cursor = "grab";
  }

  function onPointerLeave(event) {
    if (event.pointerType !== "mouse" || pointers.size > 0) return;
    setHover(null);
    canvas.style.cursor = "grab";
  }

  function onClick(event) {
    if (suppressClick) {
      suppressClick = false;
      return;
    }
    const marker = markerAt(pointFrom(event));
    setHover(marker);
    if (marker) onSelect?.(marker.id);
  }

  function onDoubleClick(event) {
    if (!view) return;
    event.preventDefault();
    const point = pointFrom(event);
    zoomAt(point.x, point.y, event.shiftKey ? 0.6 : 1.7);
  }

  function onWheel(event) {
    if (canvas.ownerDocument.activeElement !== canvas && !event.ctrlKey) return;
    if (!view) return;
    event.preventDefault();
    const point = pointFrom(event);
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? height : 1;
    const factor = clamp(Math.exp(-event.deltaY * unit * WHEEL_RATE), 0.5, 2);
    zoomAt(point.x, point.y, factor);
  }

  function onKeyDown(event) {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (!view) return;
    const step = event.shiftKey ? 150 : KEY_PAN;
    let handled = true;
    switch (event.key) {
      case "ArrowLeft":
        moveBy(step, 0);
        break;
      case "ArrowRight":
        moveBy(-step, 0);
        break;
      case "ArrowUp":
        moveBy(0, step);
        break;
      case "ArrowDown":
        moveBy(0, -step);
        break;
      case "+":
      case "=":
        zoomAt(width / 2, height / 2, 1.4);
        break;
      case "-":
      case "_":
        zoomAt(width / 2, height / 2, 1 / 1.4);
        break;
      case "0":
      case "Home":
        view = null;
        pendingFit = null;
        invalidate();
        break;
      default:
        handled = false;
    }
    if (handled) event.preventDefault();
  }

  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerCancel);
  canvas.addEventListener("pointerleave", onPointerLeave);
  canvas.addEventListener("click", onClick);
  canvas.addEventListener("dblclick", onDoubleClick);
  canvas.addEventListener("wheel", onWheel, { passive: false });
  canvas.addEventListener("keydown", onKeyDown);
  window.addEventListener("resize", invalidate);
  new ResizeObserver(invalidate).observe(canvas);
  // Only the canvas uses the italic, so nothing else asks the browser for it.
  const { fonts } = canvas.ownerDocument;
  Promise.all([fonts.load(`20px ${FONT}`), fonts.load(`italic 18px ${FONT}`)]).then(invalidate, () => {});

  invalidate();

  return { show, fit, setMarkers, setPaths };
}
