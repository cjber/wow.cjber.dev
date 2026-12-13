"""Generate site/tools/data/gathering.json: where each herb and ore node spawns on the continents.

    python3 scripts/tools-data/gathering.py <addons dir> <classic-db dump .sql.gz> <out dir>

<addons dir> holds the Gathering Guide Forever and Shortest Path Forever checkouts, read only:

- GatheringGuideForever/Data/NodeSkills.lua: every node's name, skill line and required skill.
- GatheringGuideForever/Data/NodeNames.lua: the GatherMate2 node ID of every node it knows.
- GatheringGuideForever/Data/SmallNodes.lua: the starting zones' smaller nodes, as Wowhead map percent.
- ShortestPathForever/Data/ZoneCells.lua: the client's zone for every 64-yard square of a continent.
- ShortestPathForever/Data/Zones.lua: each zone's UiMapID, name and world box.

Spawns come from CMaNGOS classic-db 22b51464f1625f6ef6275771de1f5466c6f5d19e (GPL-3.0), joined from
gameobject_template to gameobject by exact name, on maps 0 (Eastern Kingdoms) and 1 (Kalimdor). Fetch
the dump once from
https://raw.githubusercontent.com/cmangos/classic-db/22b51464f1625f6ef6275771de1f5466c6f5d19e/Full_DB/ClassicDB_1_12_1_z2815.sql.gz
A spawn row whose ID is 0 holds one of its gameobject_spawn_entry rows at random, so each of those nodes
is recorded at the point. A pooled spawn (pool_gameobject) keeps its own node and position: only one
member of a pool is up at a time, and each member is a node of its own.

The output is world yards, x growing north and y growing west, rounded to whole yards and deduplicated
within a node and zone. Positions from SmallNodes.lua come from Wowhead map percent: map x runs west to
east and map y north to south, so world y comes from map x and world x from map y, both reversed against
the zone box.

A zone is the client's answer for the spawn's 64-yard square, so a city keeps its own UiMapID. Squares
the client answers with the continent itself (UiMapIDs 1414 and 1415 here) rather than a zone are open
sea and coast beyond the zones, and the site has no zone box or map for them, so their spawns are left
out, as are the spawns in Shen'dralas (2652), which Zones.lua gives no world box for.

GatherMate2 records a starting zone's smaller node under the same ID as the ordinary node, and the site
needs one ID per name, so the smaller nodes take that ID plus 10000: 10201 Poor Copper Vein, 10401 Wilted
Peacebloom and 10402 Stunted Silverleaf.

"missing" lists every node the addon knows by ID that has no known spawn position: the nodes new in
WoW: Forever (Demonsage, Heavy Thorium Vein, Marefoil, which the classic dump predates), and the nodes
the dump carries no spawn rows for (Incendicite Mineral Vein, Lesser Bloodstone Deposit, both Obsidian
Chunks, and six Ooze Covered nodes). Two node names have no GatherMate2 ID, so no file of this shape can
hold them: Ooze Covered Iron Deposit, which the dump has no spawns for either, and Hakkari Thorium Vein,
which spawns only inside Zul'Gurub.
"""

import gzip
import json
import re
import sys
from collections import defaultdict
from pathlib import Path

# Map IDs of the two continents. Every other map is an instance or a battleground.
CONTINENTS = (0, 1)
# The UiMapIDs of the two continents themselves: the client answers with one of these for open sea and
# for the coast outside every zone, which have no zone box in the site.
CONTINENT_MAPS = (1414, 1415)
# A starting zone's smaller node keeps its GatherMate2 ID plus this offset, so each name has an ID.
SMALL_NODE_OFFSET = 10000

SQL_VALUE = r"'(?:[^'\\]|\\.|'')*'|[^,()']+"
# The row and field patterns are the ones Gathering Guide Forever's tools/gen_node_yields.py reads this dump with.
SQL_ROW = re.compile(rf"\(({SQL_VALUE})(?:,(?:{SQL_VALUE}))*\)")
FIELD = re.compile(SQL_VALUE)
# The parsers below read the generated layout of the addon data files.
NODE_SKILL = re.compile(r'\["([^"]+)"\] = \{ (\d+), (\d+) \}')
NODE_ID = re.compile(r'\[(\d+)\] = "([^"]+)"')
SMALL_BLOCK = re.compile(r'\n\t\[(\d+)\] = \{\n\t\tname = "([^"]+)",(.*?)\n\t\},', re.S)
SMALL_ZONE = re.compile(r'\n\t\t\[(\d+)\] = \{ --([^\n]*)\n(.*?)\n\t\t\},', re.S)
NUMBER = re.compile(r"-?\d+(?:\.\d+)?")
ZONE_CELLS = re.compile(r"\[(\d+)\] = \{ i0 = (-?\d+), j0 = (-?\d+), columns = \{(.*?)\n\t\} \},", re.S)
ZONE_BOX = re.compile(r"\[(\d+)\] = \{([^}]*)\}")
BOX_FIELD = re.compile(r"(minX|minY|maxX|maxY) = (-?\d+)")


def sql_rows(dump: Path, table: str):
    """Every row of one table in the dump, split into its fields. The dump writes one INSERT per table."""
    prefix = f"INSERT INTO `{table}` VALUES "
    with gzip.open(dump, "rt", encoding="utf-8") as stream:
        for line in stream:
            if line.startswith(prefix):
                for row in SQL_ROW.finditer(line[len(prefix) :]):
                    yield FIELD.findall(row[0][1:-1])


def sql_text(field: str) -> str:
    """A quoted SQL string field as its text: the dump escapes a character with a backslash, a quote also as ''."""
    return re.sub(r"\\(.)|''", lambda match: match[1] or "'", field[1:-1])


def node_skills(path: Path) -> dict[str, tuple[int, int]]:
    """Each node's skill line and required skill, by name."""
    return {name: (int(line), int(skill)) for name, line, skill in NODE_SKILL.findall(path.read_text())}


def node_ids(path: Path) -> dict[str, int]:
    """Each node's GatherMate2 ID, by name."""
    return {name: int(node) for node, name in NODE_ID.findall(path.read_text())}


def small_nodes(path: Path) -> list[tuple[int, str, dict[int, list[float]]]]:
    """Each smaller starting node: its GatherMate2 ID, name, and map percent coordinates by UiMapID."""
    result = []
    for node, name, body in SMALL_BLOCK.findall(path.read_text()):
        zones = {}
        for ui_map, _, numbers in SMALL_ZONE.findall(body):
            zones[int(ui_map)] = [float(value) for value in NUMBER.findall(numbers)]
        result.append((int(node), name, zones))
    return result


def zone_boxes(path: Path) -> dict[int, tuple[int, int, int, int]]:
    """Each UiMapID's world box (min north, min west, max north, max west)."""
    text = path.read_text().split("ns.Zones = {", 1)[1].split("\n}", 1)[0]
    boxes = {}
    for ui_map, body in ZONE_BOX.findall(text):
        fields = {name: int(value) for name, value in BOX_FIELD.findall(body)}
        if len(fields) != 4:
            raise SystemExit(f"Zones.lua zone {ui_map} has no complete world box")
        boxes[int(ui_map)] = (fields["minX"], fields["minY"], fields["maxX"], fields["maxY"])
    return boxes


def zone_cells(path: Path) -> dict[int, tuple[int, int, list[str]]]:
    """Each continent's grid: the first column and row, and one run-length string per column."""
    text = path.read_text()
    return {
        int(map_id): (int(first), int(first_row), re.findall(r'"([^"]*)"', body))
        for map_id, first, first_row, body in ZONE_CELLS.findall(text)
    }


def zone_at(grid: dict[int, tuple[int, int, list[str]]], map_id: int, x: float, y: float) -> int | None:
    """The client's zone for the 64-yard square holding a point, or None off the baked grid."""
    first, first_row, columns = grid[map_id]
    column = int(x // 64) - first
    row = int(y // 64)
    if not 0 <= column < len(columns) or row < first_row:
        return None
    end = first_row
    for zone, count in re.findall(r"(\d+) (\d+)", columns[column]):
        end += int(count)
        if row < end:
            return int(zone) or None
    return None


def percent_to_yards(box: tuple[int, int, int, int], map_x: float, map_y: float) -> tuple[float, float]:
    """World north and west for Wowhead map percent inside a zone box.

    Map x grows east and map y grows south, while world x grows north and world y grows west, so map x
    maps onto the reversed west axis and map y onto the reversed north axis.
    """
    min_x, min_y, max_x, max_y = box
    west = max_y - map_x / 100 * (max_y - min_y)
    north = max_x - map_y / 100 * (max_x - min_x)
    return north, west


def add(points, node_id: int, zone: int, x: float, y: float) -> None:
    """Record a spawn in whole yards, where two spawns in the same yard are one point."""
    points[node_id][zone].add((round(x), round(y)))


def classic_spawns(dump: Path, skills, ids, grid, boxes, points) -> dict[str, int]:
    """Add every continent spawn of every node in the dump to points, and report what was left out."""
    templates = {}
    for row in sql_rows(dump, "gameobject_template"):
        name = sql_text(row[3])
        if name in skills:
            templates[int(row[0])] = name
    random_entries = defaultdict(list)
    for row in sql_rows(dump, "gameobject_spawn_entry"):
        random_entries[int(row[0])].append(int(row[1]))
    left_out = defaultdict(int)
    for row in sql_rows(dump, "gameobject"):
        guid, entry, map_id = int(row[0]), int(row[1]), int(row[2])
        if map_id not in CONTINENTS:
            continue
        # A spawn row with ID 0 holds one of its entry list at random; the core ignores that list otherwise.
        candidates = random_entries[guid] if entry == 0 and guid in random_entries else [entry]
        names = [templates[candidate] for candidate in candidates if candidate in templates]
        if not names:
            continue
        x, y = float(row[4]), float(row[5])
        zone = zone_at(grid, map_id, x, y)
        for name in names:
            if name not in ids:
                raise SystemExit(f"{name!r} spawns on map {map_id} but NodeNames.lua has no ID for it")
            if zone is None:
                left_out["off the zone grid"] += 1
            elif zone in CONTINENT_MAPS:
                left_out["outside every zone"] += 1
            elif zone not in boxes:
                left_out["in a zone with no map"] += 1
            else:
                add(points, ids[name], zone, x, y)
    return dict(left_out)


def small_spawns(nodes, ids, skills, boxes, points) -> None:
    """Add the starting zones' smaller nodes, converting their map percent to world yards."""
    for node, name, zones in nodes:
        if name not in skills:
            raise SystemExit(f"SmallNodes.lua names {name!r}, which NodeSkills.lua does not have")
        for ui_map, coordinates in zones.items():
            if ui_map not in boxes:
                raise SystemExit(f"SmallNodes.lua puts {name!r} in zone {ui_map}, which Zones.lua does not have")
            if len(coordinates) % 2:
                raise SystemExit(f"SmallNodes.lua gives {name!r} an odd number of coordinates in zone {ui_map}")
            for index in range(0, len(coordinates), 2):
                north, west = percent_to_yards(boxes[ui_map], coordinates[index], coordinates[index + 1])
                add(points, ids[name], ui_map, north, west)


def point_lines(opening: str, values, closing: str) -> list[str]:
    """One wrapped line group for a list of numbers, continuation lines aligned under the opening one."""
    parts = [str(value) for value in values]
    lines = []
    line = opening
    pad = " " * len(opening)
    for index, part in enumerate(parts):
        piece = part + (", " if index + 1 < len(parts) else closing)
        if index and len(line) + len(piece) > 110:
            lines.append(line.rstrip())
            line = pad
        line += piece
    lines.append(line)
    return lines


def string_lines(opening: str, values) -> list[str]:
    """One wrapped line group for a list of strings, closed with "]."""
    lines = []
    line = opening
    pad = " " * len(opening)
    for index, value in enumerate(values):
        last = index + 1 == len(values)
        part = json.dumps(value) + ("]" if last else ",")
        if index and len(line) + len(part) > 110:
            lines.append(line.rstrip())
            line = pad
        line += part + ("" if last else " ")
    lines.append(line)
    return lines


def render(nodes, zones, missing) -> str:
    """The JSON file: one node per line, one zone per block, each point list wrapped at 110 columns."""
    lines = ["{", '  "nodes": [']
    for index, node in enumerate(nodes):
        lines.append("    " + json.dumps(node) + ("," if index + 1 < len(nodes) else ""))
    lines.append("  ],")
    lines.append('  "zones": {')
    blocks = []
    for zone in sorted(zones):
        block = [f'    "{zone}": {{']
        entries = sorted(zones[zone])
        for index, node_id in enumerate(entries):
            last = index + 1 == len(entries)
            block += point_lines('      "' + str(node_id) + '": [', zones[zone][node_id], "]" if last else "],")
        block.append("    }")
        blocks.append(block)
    for index, block in enumerate(blocks):
        if index + 1 < len(blocks):
            block[-1] += ","
        lines += block
    lines.append("  },")
    lines += string_lines('  "missing": [', missing)
    lines.append("}")
    return "\n".join(lines) + "\n"


def main(argv) -> int:
    if len(argv) != 4:
        raise SystemExit("usage: gathering.py <addons dir> <classic-db dump .sql.gz> <out dir>")
    addons, dump, out = Path(argv[1]), Path(argv[2]), Path(argv[3])
    guide = addons / "gathering-guide-forever/Data"
    path = addons / "shortest-path-forever/Data"
    skills = node_skills(guide / "NodeSkills.lua")
    ids = node_ids(guide / "NodeNames.lua")
    small = small_nodes(guide / "SmallNodes.lua")
    small_ids = {name: node + SMALL_NODE_OFFSET for node, name, _ in small}
    boxes = zone_boxes(path / "Zones.lua")
    grid = zone_cells(path / "ZoneCells.lua")
    for what, parsed in (("NodeSkills.lua", skills), ("NodeNames.lua", ids), ("SmallNodes.lua", small),
                         ("Zones.lua", boxes), ("ZoneCells.lua", grid)):
        if not parsed:
            raise SystemExit(f"{what} has no entries this script can read")
    if set(CONTINENTS) - set(grid):
        raise SystemExit("ZoneCells.lua has no grid for a continent")
    points = defaultdict(lambda: defaultdict(set))

    left_out = classic_spawns(dump, skills, ids, grid, boxes, points)
    small_spawns(small, ids | small_ids, skills, boxes, points)

    nodes = []
    missing = []
    unknown = []
    for name, (line, skill) in sorted(skills.items()):
        node_id = ids.get(name, small_ids.get(name))
        if node_id is None:
            unknown.append(name)
        elif points[node_id]:
            nodes.append({"id": node_id, "name": name, "skillLine": line, "skill": skill})
        else:
            missing.append(name)
    nodes.sort(key=lambda node: (node["skillLine"], node["skill"], node["name"]))
    zones = defaultdict(dict)
    for node in nodes:
        for zone, coordinates in points[node["id"]].items():
            zones[zone][node["id"]] = [value for point in sorted(coordinates) for value in point]

    target = out / "gathering.json"
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(render(nodes, zones, sorted(missing)), encoding="utf-8")
    total = sum(len(zones[zone][node_id]) // 2 for zone in zones for node_id in zones[zone])
    print(f"{target}: {len(nodes)} nodes, {total} spawn points, {len(zones)} zones")
    print(f"  no known positions: {', '.join(sorted(missing))}")
    print(f"  left out: {', '.join(f'{count} {reason}' for reason, count in left_out.items())}")
    print(f"  no GatherMate2 ID: {', '.join(unknown)}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
