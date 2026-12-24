"""Laser scan tiles -> 1 m rasters (ground mean, roof max, tree max). Cached per tile."""
import sys
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from common import WORK, E_MIN, E_MAX, N_MIN, N_MAX

URL = "https://open-lidar-data.s3.eu-central-1.amazonaws.com/data/SI/GURS/LSS_2011-2015/copc/TM_{}_{}.copc.laz"


def tile(en):
    e, n = en
    out = WORK / f"lidar_{e}_{n}.npz"
    if out.exists():
        return f"{e}_{n} cached"
    import laspy
    import requests
    url = URL.format(e, n)
    if requests.head(url, timeout=20).status_code != 200:
        return f"{e}_{n} not published"
    p = laspy.CopcReader.open(url).query(resolution=1.0)
    cls = np.asarray(p.classification)
    c = np.floor(np.asarray(p.x) - e * 1000).astype(int)
    r = np.floor((n + 1) * 1000 - np.asarray(p.y)).astype(int)
    z = np.asarray(p.z, dtype=np.float32)
    ok = (c >= 0) & (c < 1000) & (r >= 0) & (r < 1000)
    idx = r * 1000 + c

    def mean(sel):
        s = np.bincount(idx[sel], z[sel], 10**6)
        k = np.bincount(idx[sel], minlength=10**6)
        with np.errstate(invalid="ignore", divide="ignore"):
            return (s / k).reshape(1000, 1000).astype(np.float32)

    def top(sel):
        a = np.full(10**6, -np.inf, np.float32)
        np.maximum.at(a, idx[sel], z[sel])
        a[np.isinf(a)] = np.nan
        return a.reshape(1000, 1000)

    np.savez_compressed(out, ground=mean(ok & (cls == 2)), roof=top(ok & (cls == 6)), tree=top(ok & (cls == 5)))
    return f"{e}_{n} {len(z)} points"


if __name__ == "__main__":
    tiles = [(e, n) for e in range(E_MIN // 1000, E_MAX // 1000 + 1) for n in range(N_MIN // 1000, N_MAX // 1000 + 1)]
    with ProcessPoolExecutor(5) as ex:
        for m in ex.map(tile, tiles):
            print(m, flush=True)
