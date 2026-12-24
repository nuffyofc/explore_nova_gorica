"""Shared grid and paths. World metres: x = east - E0, z = -(north - N0)."""
from pathlib import Path
from pyproj import Transformer

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw"
WORK = ROOT / "data" / "work"
OUT = ROOT / "public" / "data"
for p in (RAW, WORK, OUT):
    p.mkdir(parents=True, exist_ok=True)

E0, N0 = 395244, 91596          # origin: Bevkov trg area
CHUNK = 256
# 17 x 21 chunks
E_MIN, N_MAX = E0 - 7 * CHUNK, N0 + 12 * CHUNK
NX, NZ = 17, 21
E_MAX, N_MIN = E_MIN + NX * CHUNK, N_MAX - NZ * CHUNK
X_MIN, Z_MIN = E_MIN - E0, -(N_MAX - N0)

_fwd = Transformer.from_crs(4326, 3794, always_xy=True)
_merc = Transformer.from_crs(3794, 3857, always_xy=True)


def world(lon, lat):
    e, n = _fwd.transform(lon, lat)
    return e - E0, -(n - N0)


def to_mercator(e, n):
    return _merc.transform(e, n)
