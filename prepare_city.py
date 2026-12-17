"""Rebuild local map layers with Python 3.12 plus shapely, pyproj and numpy.
Run separately from build.py. See CITY.md for the three source files."""

import csv
import json
import re
from functools import partial
from pathlib import Path
from xml.etree import ElementTree as ET

import shapely as sh
from pyproj import Transformer
from shapely.ops import transform

root = Path(__file__).resolve().parent
src = root / "data/city"
out = root / "static/city"
metric = partial(transform, Transformer.from_crs(4326, 32643, always_xy=True).transform)


def point(g):
    return [round(g.y, 6), round(g.x, 6)]


def coords(g):
    return [[round(y, 6), round(x, 6)] for x, y in g.coords]


def save(name, v):
    (out / (name + ".json")).write_text(
        json.dumps(v, separators=(",", ":"), ensure_ascii=False), encoding="utf8"
    )


def load(name):
    return json.loads((src / name).read_text(encoding="utf8"))


def pairs(a):
    return [(x / 1e5, y / 1e5) for y, x in zip(a[::2], a[1::2])]


roads = load("roads.json")["ways"]
(out / "roads.json").write_bytes((src / "roads.json").read_bytes())
streets = [
    (w[2], sh.LineString(pairs(w[1])))
    for w in roads
    if len(w) > 2 and w[2] and len(w[1]) >= 4
]
roadTree = sh.STRtree([s for _, s in streets])


def nearby(g):
    i = roadTree.nearest(g)
    return streets[i][0] if g.distance(streets[i][1]) < 0.006 else None


wards = {
    f["properties"]["KGISWardName"]: sh.geometry.shape(f["geometry"]).buffer(0)
    for f in load("wards.geojson")["features"]
}


def district(p):
    return min(wards, key=lambda n: wards[n].distance(p))


boundaries = []
for n, w in wards.items():
    g = w.simplify(0.00012)
    poly = max(sh.get_parts(g), key=lambda s: s.area)
    boundaries.append([n, point(w.representative_point()), coords(poly.exterior)])
save("districts", boundaries)
links = {}
geoms = []
for i, p in enumerate(ET.parse(src / "cwss.kml").findall(".//{*}Placemark"), 1):
    v = p.findtext(".//{*}LineString/{*}coordinates")
    g = sh.LineString([tuple(float(k) for k in pt.split(",")[:2]) for pt in v.split()])
    mid = g.interpolate(0.5, normalized=True)
    name = re.sub("^Pipeline *: *", "", p.findtext("{*}name")).strip()
    links[f"BLR-{i:03}"] = {
        "name": name,
        "coords": coords(g),
        "mid": point(mid),
        "area": district(mid),
        "street": nearby(mid),
        "length": round(metric(g).length, 2),
    }
    geoms.append(g)
save("lines", links)
memo = []
for row in csv.DictReader((src / "evidence.csv").open(encoding="utf8")):
    a = row["anchor"]
    if not a:
        memo.append(row)
        continue
    if a.startswith("road:"):
        road = max([s for n, s in streets if n == a[5:]], key=lambda g: g.length)
        centre = road.interpolate(0.5, normalized=True)
    else:
        centre = wards[a].representative_point()
    distances = sh.distance([metric(g) for g in geoms], metric(centre))
    idx = distances.argmin()
    g = geoms[idx]
    site = g.interpolate(g.project(centre))
    row.update(centre=point(centre), gap=round(distances[idx]))
    # No current asset can be inferred from an area-level news report.
    if distances[idx] <= 1500 and not row["date"].startswith("2024-11-14"):
        row.update(
            line=list(links)[idx],
            site=point(site),
            near=nearby(site),
            ward=district(site),
        )
    print(
        a, point(centre), row["gap"], row.get("line"), row.get("near"), row.get("ward")
    )
    memo.append(row)
save("reports", memo)
print(len(links), len(boundaries), len(memo))
