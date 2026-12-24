"""Compare the Mini Skyline model with our buildings. Usage: check_model.py model.glb"""
import json
import struct
import sys
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage
from common import OUT, X_MIN, Z_MIN, NX, NZ, CHUNK, world

BBOX = 13.63261141704777, 45.94133461192479, 13.684855060147925, 45.97811391357166  # from miniskylines_sources.json
f = open(sys.argv[1], "rb"); f.read(12)
n, _ = struct.unpack("<I4s", f.read(8)); g = json.loads(f.read(n)); f.read(8); start = f.tell()


def acc(i):
    a = g["accessors"][i]; b = g["bufferViews"][a["bufferView"]]; k = 3 if a["type"] == "VEC3" else 1
    f.seek(start + b.get("byteOffset", 0) + a.get("byteOffset", 0))
    return np.frombuffer(f.read(a["count"] * k * (4 if a["componentType"] != 5123 else 2)), {5126: "<f4", 5125: "<u4", 5123: "<u2"}[a["componentType"]]).reshape(-1, k)


W, H = NX * CHUNK, NZ * CHUNK
model = Image.new("1", (W, H)); d = ImageDraw.Draw(model)
nw, ne, sw = world(BBOX[0], BBOX[3]), world(BBOX[2], BBOX[3]), world(BBOX[0], BBOX[1])
for nd in g["nodes"]:
    if nd.get("name") != "Buildings - Buildings": continue
    for p in g["meshes"][nd["mesh"]]["primitives"]:
        v = acc(p["attributes"]["POSITION"]); t = acc(p["indices"]).reshape(-1, 3)
        u, w = v[:, 0] / .158046 + .5, v[:, 2] / .16 + .5
        x = nw[0] + u * (ne[0] - nw[0]) + w * (sw[0] - nw[0]) - X_MIN
        z = nw[1] + u * (ne[1] - nw[1]) + w * (sw[1] - nw[1]) - Z_MIN
        for a, b, c in t:
            d.polygon([(x[a], z[a]), (x[b], z[b]), (x[c], z[c])], fill=1)
ours = Image.new("1", (W, H)); d = ImageDraw.Draw(ours)
for b in json.load(open(OUT / "city.json", encoding="utf-8"))["buildings"]:
    q = b["p"]; d.polygon([(q[i] / 10 - X_MIN, q[i + 1] / 10 - Z_MIN) for i in range(0, len(q), 2)], fill=1)
m, o = np.asarray(model), np.asarray(ours)
print("model area", m.sum(), "m2; also in ours", f"{(m & o).sum() / m.sum():.1%}")
lab, k = ndimage.label(ndimage.binary_opening(m & ~ndimage.binary_dilation(o, iterations=2), iterations=2))
size = ndimage.sum_labels(np.ones_like(lab), lab, range(1, k + 1))
print("blocks only in the model over 40 m2:", int((size > 40).sum()), "largest", sorted(size.astype(int))[-8:])
for i in np.argsort(-size)[:8]:
    r, c = ndimage.center_of_mass(lab == i + 1); print("  at", round(c + X_MIN), round(r + Z_MIN), int(size[i]), "m2")
