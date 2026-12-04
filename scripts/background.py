"""Prepare local orientation maps manually. See README for GDAL and source selection."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import gzip
import json
import math
import os
import re
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parents[1]
BASE = "https://tiles.openfreemap.org/planet/"
REGIONS = json.loads((ROOT / "web/config.json").read_text())["regions"]


def tiles(region):
    south, west, north, east = region["bbox"]
    z = 12 if east-west > .5 else 13
    # Include context outside the extract. Keep all intersecting tiles.
    dx, dy = (east-west)*.14, (north-south)*.14
    def x(lon):
        return math.floor((lon+180)/360 * 2**z)
    def y(lat):
        return math.floor((1-math.asinh(math.tan(math.radians(lat)))/math.pi)/2 * 2**z)
    for i in range(x(west-dx), x(east+dx)+1):
        for j in range(y(north+dy), y(south-dy)+1):
            yield f"{z}/{i}/{j}.pbf"


def download(cache, edition, name):
    path = cache / edition / name
    if path.is_file():
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_suffix(f".{os.getpid()}.part")
    subprocess.run(["curl", "-fsSL", "--compressed", "--max-time", "40", "--retry", "2",
                    "-A", "RestroomReach/1.0 (+https://coolcode.ca/restroomreach/)",
                    BASE+edition+"/"+name, "-o", str(temp)], check=True)
    temp.replace(path)


def parts(g):
    if g.GetGeometryName() in ("GEOMETRYCOLLECTION", "MULTILINESTRING", "MULTIPOLYGON", "MULTIPOINT"):
        for child in g:
            yield from parts(child)
    elif not g.IsEmpty():
        yield g


def path(g):
    return [round(n) for i in range(g.GetPointCount()) for n in g.GetPoint_2D(i)]


def collect(folder, region):
    from osgeo import ogr
    ogr.UseExceptions()
    layers = {k: [] for k in ("green", "water", "stream", "minor", "road", "highway")}
    labels = set()
    wide = region["bbox"][3]-region["bbox"][1] > .5
    for name in tiles(region):
        source = ogr.Open(str(folder / name))
        for layer in source:
            key = layer.GetName()
            if key not in {"place","transportation","transportation_name","water","waterway","landcover","park"}:
                continue
            for feature in layer:
                props = feature.items()
                kind = props.get("class")
                text = props.get("name") or props.get("name:en")
                shape = feature.GetGeometryRef()
                if not shape:
                    continue
                for g in parts(shape):
                    geometry = g.GetGeometryName()
                    if key == "place" and text and geometry == "POINT":
                        rank = {"city":0, "town":1, "village":2, "suburb":2, "neighbourhood":3}.get(kind)
                        if rank is not None:
                            labels.add((rank, *path(g), text))
                    elif geometry == "POLYGON" and key in {"water","park","landcover"}:
                        if key == "landcover" and kind not in {"wood","grass","wetland","scrub"}:
                            continue
                        if g.GetArea() < (18000 if wide else 4000):
                            continue
                        simple = g.SimplifyPreserveTopology(24 if wide else 5)
                        layers["water" if key=="water" else "green"].append([path(r) for r in simple])
                    elif geometry == "LINESTRING":
                        if key == "transportation_name" and text and g.Length() > 110:
                            point = g.Value(g.Length()/2)
                            rank = 4 if kind in {"motorway","trunk","primary","secondary"} else 5
                            if kind in {"motorway","trunk","primary","secondary","tertiary","minor"}:
                                labels.add((rank, *path(point), text))
                        elif key == "waterway" and kind in {"river","canal"}:
                            layers["stream"].append([path(g.Simplify(4))])
                        elif key == "transportation":
                            group = {"motorway":"highway", "trunk":"highway", "primary":"road",
                                     "secondary":"road", "tertiary":"road", "minor":"minor"}.get(kind)
                            if group:
                                layers[group].append([path(g.Simplify(3))])
    if not labels or not layers["road"]:
        raise ValueError("Missing roads or place names in "+region["id"])
    # Encode an absolute first point followed by x,y offsets in Web Mercator metres.
    for shapes in layers.values():
        for shape in shapes:
            for line in shape:
                for i in range(len(line)-1, 1, -1):
                    line[i] -= line[i-2]
    return dict(layers=layers, labels=sorted(labels))


def build(cache, edition):
    folder = ROOT / "web/background"
    folder.mkdir(exist_ok=True)
    files = {}
    for region in REGIONS:
        data = collect(cache / edition, region)
        terrain = dict(layers={key:data["layers"].pop(key) for key in ("water","green","stream")})
        for suffix, part in [("roads", data), ("terrain", terrain)]:
            raw = json.dumps(part, ensure_ascii=False, separators=(",",":")).encode()
            packed = gzip.compress(raw, mtime=0)
            print(region["id"], suffix, len(packed), flush=True)
            files[region["id"]+"-"+suffix+".bin"] = packed
    index = dict(edition=edition, regions={r["id"]:r["bbox"] for r in REGIONS})
    for name, data in files.items():
        (folder/name).write_bytes(data)
    (folder/"index.json").write_text(json.dumps(index, indent=2)+"\n")


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("edition")
    p.add_argument("cache", type=Path)
    p.add_argument("--download-only", action="store_true")
    args = p.parse_args()
    if not re.fullmatch(r"\d{8}_\d{6}_pt", args.edition):
        p.error("Expected a dated OpenFreeMap planet edition")
    names = sorted(set(name for r in REGIONS for name in tiles(r)))
    print(len(names), "source tiles", flush=True)
    with ThreadPoolExecutor(5) as pool:
        list(pool.map(lambda name: download(args.cache, args.edition, name), names))
    if not args.download_only:
        build(args.cache, args.edition)


if __name__ == "__main__":
    main()
