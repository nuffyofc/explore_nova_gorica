"""Aerial photo tiles -> one 1 m/pixel image on the national grid. Tiles are cached."""
import io
import math
from concurrent.futures import ThreadPoolExecutor
import numpy as np
import requests
from PIL import Image
from scipy.ndimage import map_coordinates
from common import RAW, WORK, E_MIN, E_MAX, N_MIN, N_MAX, to_mercator

Z = 17
URL = "https://gis.level2.si/geoserver/gwc/service/tms/1.0.0/level2%3ADOF025_latest@EPSG%3A3857@jpeg/{}/{}/{}.jpeg"
HALF = math.pi * 6378137
SIZE = 2 * HALF / 2**Z
cache = RAW / "photo"
cache.mkdir(exist_ok=True)


def get(xy):
    x, y = xy
    f = cache / f"{x}_{y}.jpg"
    if not f.exists():
        r = requests.get(URL.format(Z, x, 2**Z - 1 - y), timeout=30)
        if r.status_code != 200 or "image" not in r.headers.get("content-type", ""):
            return xy, None
        f.write_bytes(r.content)
    return xy, np.asarray(Image.open(io.BytesIO(f.read_bytes())).convert("RGB"))


if __name__ == "__main__":
    n = np.arange(N_MAX - 0.5, N_MIN, -1)
    e = np.arange(E_MIN + 0.5, E_MAX, 1)
    mx, my = to_mercator(*np.meshgrid(e, n))
    px, py = (mx + HALF) / SIZE, (HALF - my) / SIZE
    x0, x1, y0, y1 = int(px.min()), int(px.max()), int(py.min()), int(py.max())
    big = np.zeros(((y1 - y0 + 1) * 256, (x1 - x0 + 1) * 256, 3), np.uint8)
    tiles = [(x, y) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)]
    missing = 0
    with ThreadPoolExecutor(6) as ex:
        for (x, y), im in ex.map(get, tiles):
            if im is None:
                missing += 1
                continue
            big[(y - y0) * 256:(y - y0 + 1) * 256, (x - x0) * 256:(x - x0 + 1) * 256] = im
    out = np.stack([map_coordinates(big[..., k], [(py - y0) * 256 - .5, (px - x0) * 256 - .5], order=1, mode="nearest")
                    for k in range(3)], -1)
    Image.fromarray(out).save(WORK / "photo.png")
    Image.fromarray(out).resize((out.shape[1] // 5, out.shape[0] // 5)).save(WORK / "photo_small.jpg")
    print(len(tiles), "tiles,", missing, "missing,", out.shape, "black share", float((out.sum(-1) == 0).mean()))
