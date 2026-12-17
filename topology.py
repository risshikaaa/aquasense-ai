"""Read EPANET asset identifiers, link endpoints, coordinates and dimensions directly."""

from collections import defaultdict
from heapq import heappop, heappush

from core import LABELS, RAW, SENSORS


def read_graph():
    nodes, links = {}, {}
    adj = defaultdict(list)
    section = ""
    for raw in (RAW / "L-TOWN.inp").read_text(encoding="latin1").splitlines():
        row = raw.split(";")[0].split()
        if not row:
            continue
        key = row[0]
        if key.startswith("["):
            section = key.strip("[]")
        elif section in ("JUNCTIONS", "TANKS", "RESERVOIRS"):
            nodes[key] = {
                "kind": section[:-1].lower(),
                "sensor": key in SENSORS,
                "links": [],
            }
        elif section in ("PIPES", "VALVES", "PUMPS"):
            a, b = row[1:3]
            is_pipe = section == "PIPES"
            length = float(row[3]) if is_pipe else None
            diameter = (
                float(row[4])
                if is_pipe
                else float(row[3])
                if section == "VALVES"
                else None
            )
            links[key] = {
                "a": a,
                "b": b,
                "kind": section[:-1].lower(),
                "length": length,
                "diameter": diameter,
                "available": is_pipe and row[7].lower() != "closed",
                "metered": key in ["p227", "p235", "PUMP_1"],
                "labelled": key in LABELS,
            }
            nodes[a]["links"].append(key)
            nodes[b]["links"].append(key)
            # Avoid suggesting an inspection route through a pump or pressure control valve.
            if is_pipe and row[7].lower() != "closed":
                adj[a].append((b, key, length))
                adj[b].append((a, key, length))
        elif section == "COORDINATES":
            nodes[key].update(x=float(row[1]), y=float(row[2]))
    if (
        not all("x" in n for n in nodes.values())
        or set(SENSORS) - nodes.keys()
        or set(LABELS) - links.keys()
    ):
        raise ValueError("Network is missing asset coordinates or sensor identifiers")
    for edge in links.values():
        edge["connections"] = (
            len(set(nodes[edge["a"]]["links"] + nodes[edge["b"]]["links"])) - 1
        )
    # Stop the shortest-path search at each intervening pressure meter.
    paths = []
    distances = {}
    for source in SENSORS:
        seen = set()
        distances[source] = {}
        heap = [(0.0, source, ())]
        while heap:
            distance, node, path = heappop(heap)
            if node in seen:
                continue
            seen.add(node)
            distances[source][node] = distance
            if node != source and node in SENSORS:
                if node > source:
                    paths.append((source, node, path, distance))
                continue
            for dest, edge, length in adj[node]:
                if dest not in seen:
                    heappush(heap, (distance + length, dest, path + (edge,)))
    return {"nodes": nodes, "links": links}, paths, distances


GRAPH, PATHS, DIST = read_graph()


def investigate(z):
    """Screen the two strongest deficits. Never force a route across control devices."""
    high, second = sorted(SENSORS, key=lambda s: -z[s])[:2]
    if z[high] < 3 or z[second] < 1.5:
        return None
    for a, b, path, length in PATHS:
        if {a, b} != {high, second} or length > 1000:
            continue
        # A short diversion off the main route can expose another branch of the same loop.
        # The 25% margin is a visual search allowance, not a probability or a hydraulic model.
        branches = []
        for key, edge in GRAPH["links"].items():
            if edge["kind"] != "pipe" or key in path:
                continue
            u, v = edge["a"], edge["b"]
            via = (
                min(
                    DIST[a].get(u, float("inf")) + DIST[b].get(v, float("inf")),
                    DIST[a].get(v, float("inf")) + DIST[b].get(u, float("inf")),
                )
                + edge["length"]
            )
            if via <= 1.25 * length:
                branches.append(key)
        return {
            "a": high,
            "b": second,
            "pipes": path if a == high else path[::-1],
            "length": round(length, 1),
            "branches": branches,
        }
    return None


EMERGENCY = 20.0
# Urgency tiers have non-overlapping ranges. Persistence and connectivity break ties.
TIERS = ("Low", "Medium", "High", "Emergency")


def priority(rate, minutes, links, observation=None):
    touch = set()
    for key in links:
        edge = GRAPH["links"][key]
        for n in (edge["a"], edge["b"]):
            touch.update(GRAPH["nodes"][n]["links"])
    adjacent = len(touch - set(links))
    flow = rate or 0
    band = sum(flow >= x for x in (6, 12, EMERGENCY))
    minimum = {None: 0, "Seepage": 0, "Steady leak": 1, "Heavy leak": 2, "Burst": 3}[
        observation
    ]
    band = max(band, minimum)
    lower, upper = [(0, 6), (6, 12), (12, EMERGENCY), (EMERGENCY, 35)][band]
    magnitude = max(0, min(1, (flow - lower) / (upper - lower)))
    points = round(
        15 * magnitude + 6 * min(minutes / 1440, 1) + 3 * min(adjacent / 6, 1)
    )
    return {"score": 1 + 25 * band + points, "level": TIERS[band], "adjacent": adjacent}


def candidates(z, route, context):
    """Order an inspection near a pressure deficit. No per-pipe flow attribution."""
    if context < 3:
        return [], None
    sensor = max(z, key=z.get)
    if z[sensor] < 3:
        return [], None
    # With no two-meter route, inspect a short local neighbourhood instead.
    # The far side of an adjacent valve is a separate, explicitly flagged lead.
    # Distances sum pipe lengths only. No valve state or flow direction is assumed.
    sides = [(sensor, None)]
    if not route:
        for k in GRAPH["nodes"][sensor]["links"]:
            link = GRAPH["links"][k]
            if link["kind"] == "valve":
                sides.append((link["a"] if link["b"] == sensor else link["b"], k))
    rows = {}
    for origin, valve in sides:
        heap = [(0.0, origin)]
        visited = set()
        while heap:
            d, n = heappop(heap)
            if n in visited:
                continue
            visited.add(n)
            if n != origin and n in SENSORS:
                continue
            for k in GRAPH["nodes"][n]["links"]:
                e = GRAPH["links"][k]
                if not e["available"] or (route and k not in route["pipes"]):
                    continue
                distance = d + e["length"] / 2
                if not route and distance > 150:
                    continue
                if k not in rows or distance < rows[k]["distance"]:
                    rows[k] = {
                        "asset": k,
                        "distance": round(distance, 1),
                        "adjacent": e["connections"],
                        "via": valve,
                    }
                other = e["b"] if e["a"] == n else e["a"]
                if other not in visited:
                    heappush(heap, (d + e["length"], other))
    return sorted(
        rows.values(), key=lambda p: (p["distance"], -p["adjacent"], p["asset"])
    ), sensor
