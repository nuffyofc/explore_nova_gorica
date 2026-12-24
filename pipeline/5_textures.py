"""Bake seamless surface textures from scratch: <name>_c.webp = colour, <name>_n.webp = normal x, normal y, roughness."""
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage
from scipy.spatial import cKDTree
from common import ROOT

S = 1024
OUT = ROOT / "public" / "tex"


def noise(rng, lo, hi, p=1.0):
    """Tileable noise with features between S/hi and S/lo pixels, scaled to about -1..1."""
    f = np.fft.fftfreq(S) * S
    r = np.hypot(*np.meshgrid(f, f))
    amp = np.where((r >= lo) & (r <= hi), 1 / np.maximum(r, 1) ** p, 0)
    a = np.fft.ifft2(np.fft.fft2(rng.normal(size=(S, S))) * amp).real
    return a / (a.std() * 2.2)


def cells(rng, n):
    """Tileable pebbles: distance to the nearest and second nearest point, and the pebble's number."""
    pts = rng.random((n, 2)) * S
    y, x = np.mgrid[0:S, 0:S]
    d, i = cKDTree(pts, boxsize=S).query(np.stack([x.ravel() + .5, y.ravel() + .5], 1) % S, k=2)
    return d[:, 0].reshape(S, S), d[:, 1].reshape(S, S), i[:, 0].reshape(S, S)


def save(name, colour, height, rough, strength):
    gx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * strength
    gy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) * strength
    l = np.sqrt(gx**2 + gy**2 + 1)
    n = np.stack([-gx / l * .5 + .5, gy / l * .5 + .5, np.broadcast_to(np.clip(rough, 0, 1), (S, S))], -1)
    for size, folder in ((1024, "hi"), (512, "lo")):
        (OUT / folder).mkdir(parents=True, exist_ok=True)
        for a, s, q in ((np.clip(colour, 0, 255), "c", 80), (n * 255, "n", 84)):
            Image.fromarray(a.astype(np.uint8)).resize((size, size), Image.LANCZOS).save(OUT / folder / f"{name}_{s}.webp", quality=q, method=6)


def tint(base, *layers):
    c = np.zeros((S, S, 3)) + base
    for a, col in layers:
        c += a[..., None] * np.array(col, float)
    return c


def asphalt():
    r = np.random.default_rng(1)
    d, e, i = cells(r, 26000)
    stone = np.clip((e - d) / 3, 0, 1)
    tone = r.normal(size=26000)[i]
    fine, big = noise(r, 60, 500, .3), noise(r, 1, 6)
    crack = np.clip(1 - np.abs(noise(r, 2, 40, 1.2)) * 60, 0, 1) * np.clip(noise(r, 1, 4) * 2 - .4, 0, 1)
    h = stone * (.5 + .3 * tone) + fine * .15 - crack * 2
    save("asphalt", tint((108, 109, 111), (tone * stone, (13, 13, 12)), (fine, (6, 6, 6)), (big, (8, 8, 8)), (1 - stone, (-16, -16, -15)), (crack, (-45, -45, -44))), h, .88 + tone * .04 - .05 * big, 1.1)


def paving():
    r = np.random.default_rng(2)
    y, x = np.mgrid[0:S, 0:S]
    ch, cw = S / 6, S / 4                      # slabs 60 x 40 cm on a 2.4 m tile
    row = (y // ch).astype(int)
    xs = (x + (row % 2) * cw / 2) % S
    col = (xs // cw).astype(int)
    edge = np.minimum(np.minimum(xs % cw, cw - xs % cw), np.minimum(y % ch, ch - y % ch))
    slab = np.clip((edge - 2.2) / 4, 0, 1)
    tone = r.normal(size=(6, 4))[row, col]
    fine, big = noise(r, 40, 500, .4), noise(r, 1, 10)
    tilt = (r.normal(size=(6, 4))[row, col] * (xs % cw - cw / 2) / cw + r.normal(size=(6, 4))[row, col] * (y % ch - ch / 2) / ch)
    save("paving", tint((186, 179, 168), (tone, (9, 8, 7)), (fine, (8, 8, 7)), (big, (9, 9, 9)), (1 - slab, (-74, -72, -70))), slab * 5 + fine * .35 + tilt * .7, .82 + .06 * fine + (1 - slab) * .1, .8)


def grass():
    r = np.random.default_rng(3)
    k = 2
    im = Image.new("RGB", (S * k, S * k), (62, 70, 36)); d = ImageDraw.Draw(im)
    hm = Image.new("L", im.size, 20); hd = ImageDraw.Draw(hm)
    n = 60000
    px, py, a, ln = r.random(n) * S * k, r.random(n) * S * k, r.random(n) * 6.283, r.uniform(18, 58, n)
    patch = noise(r, 1, 8)
    for i in range(n):
        t = i / n
        s = .55 + .5 * t + r.normal() * .1 + patch[int(py[i] / k) % S, int(px[i] / k) % S] * .1
        dry = r.random() < .09
        c = tuple(int(np.clip(v * s, 0, 255)) for v in ((168, 158, 96) if dry else (104 + r.integers(-12, 16), 128 + r.integers(-12, 14), 58)))
        dx, dy = np.cos(a[i]) * ln[i], np.sin(a[i]) * ln[i]
        for ox in (0, -S * k, S * k):
            for oy in (0, -S * k, S * k):
                x0, y0 = px[i] + ox, py[i] + oy
                if -60 < x0 < S * k + 60 and -60 < y0 < S * k + 60:
                    p = [(x0, y0), (x0 + dx * .5 + dy * .12, y0 + dy * .5 - dx * .12), (x0 + dx, y0 + dy)]
                    d.line(p, fill=c, width=4); hd.line(p, fill=int(40 + 200 * t), width=4)
    c = np.asarray(im.resize((S, S), Image.LANCZOS)).astype(float)
    h = ndimage.gaussian_filter(np.asarray(hm.resize((S, S), Image.LANCZOS)).astype(float), 1, mode="wrap") / 40
    save("grass", c, h, .95, .45)


def gravel():
    r = np.random.default_rng(4)
    d, e, i = cells(r, 5200)
    dome = np.sqrt(np.clip((e - d) / 9, 0, 1))
    tone, warm = r.normal(size=5200)[i], r.normal(size=5200)[i]
    fine = noise(r, 60, 500, .3)
    save("gravel", tint((150, 141, 124), (tone, (17, 16, 15)), (warm, (6, 1, -6)), (fine, (7, 7, 6)), (1 - dome, (-62, -60, -55))), dome * 3 + fine * .3, .9, .9)


def plaster():
    r = np.random.default_rng(5)
    a, b, c = noise(r, 60, 400, .5), noise(r, 6, 60, .8), noise(r, 1, 6)
    stain = np.clip(noise(r, 1, 14) - .5, 0, 1)
    save("plaster", tint((232, 231, 229), (a, (7, 7, 7)), (b, (5, 5, 5)), (c, (6, 6, 7)), (stain, (-22, -23, -25))), a * .7 + b * 1.2, .9 + .04 * a, .7)


def roof():
    r = np.random.default_rng(6)
    y, x = np.mgrid[0:S, 0:S]
    cols, rows = 10, 6
    u, v = x / S * cols, y / S * rows
    c, w = (u % cols).astype(int), (v % rows).astype(int)
    fu, fv = u % 1, v % 1
    arch = np.sin(np.pi * fu) ** .7                                  # rounded tile
    lip = np.clip(fv / .07, 0, 1)                                    # shadow under the row above
    tone = r.normal(size=(rows, cols))[w, c]; dark = (r.random((rows, cols)) < .12)[w, c]
    fine, moss = noise(r, 40, 500, .5), np.clip(noise(r, 2, 20) - .75, 0, 1)
    h = arch * 7 + fv * 5 + fine * .4
    save("roof", tint((204, 200, 196), (tone, (20, 18, 17)), (dark, (-34, -30, -26)), (fine, (10, 10, 9)), (1 - arch, (-88, -86, -84)), (1 - lip, (-80, -78, -76)), (moss, (-50, -34, -52))), h, .84 + fine * .05, .7)


def concrete():
    r = np.random.default_rng(7)
    a, b, c = noise(r, 60, 500, .4), noise(r, 4, 60, 1), noise(r, 1, 5)
    pit = np.clip(noise(r, 30, 200, .2) - .95, 0, 1)
    save("concrete", tint((206, 204, 199), (a, (7, 7, 7)), (b, (10, 10, 10)), (c, (9, 9, 10)), (pit, (-90, -90, -90))), a * .4 + b * .6 - pit * 5, .87, .8)


if __name__ == "__main__":
    jobs = [asphalt, paving, grass, gravel, plaster, roof, concrete]
    with ProcessPoolExecutor(7) as ex:
        [f.result() for f in [ex.submit(j) for j in jobs]]
    for folder in ("hi", "lo"):
        print(folder, sum(f.stat().st_size for f in (OUT / folder).iterdir()) // 1024, "KB")
    sheet = Image.new("RGB", (7 * 300, 600))
    for i, j in enumerate(jobs):
        for k, s in enumerate("cn"):
            t = Image.open(OUT / "hi" / f"{j.__name__}_{s}.webp"); two = Image.new("RGB", (2048, 2048))
            for a in (0, 1024):
                for b in (0, 1024): two.paste(t, (a, b))
            sheet.paste(two.crop((512, 512, 1536, 1536)).resize((298, 298)), (i * 300, k * 300))
    sheet.save(ROOT / "data" / "work" / "textures.png")
