"""Collect free reference photos from Wikimedia Commons near each landmark into data/ref, with credits and contact sheets. For looking at, not shipped."""
import io, json, re, sys, time, urllib.parse, urllib.request, zlib
from concurrent.futures import ThreadPoolExecutor
from PIL import Image, ImageDraw
from common import ROOT

ONLY = set(sys.argv[1:])  # group names; none means all

OUT = ROOT / "data" / "ref"; OUT.mkdir(parents=True, exist_ok=True)
H = {"User-Agent": "city-model-research/1.0"}
SPOTS = {"square": (45.9568, 13.6485, 330), "station": (45.9552, 13.6352, 260), "rafut": (45.9478, 13.6395, 300), "kostanjevica": (45.9504, 13.6370, 260), "bridge": (45.9780, 13.6512, 450), "perla": (45.9589, 13.6494, 200), "solkan": (45.9726, 13.6499, 420), "town": (45.9560, 13.6440, 1500)}
SKIP = re.compile(r"Pahor|Srečanje|Minister|graffiti|Otvoritvena|načelnik|portrait|Maribor Boys|\.(pdf|svg|ogg|webm|tif)", re.I)


def get(u):
    for k in range(4):
        try: return urllib.request.urlopen(urllib.request.Request(u, headers=H), timeout=20).read()
        except Exception: time.sleep(1 + 2 * k)


def api(**k):
    return json.loads(get("https://commons.wikimedia.org/w/api.php?" + urllib.parse.urlencode(dict(format="json", action="query", **k))) or "{}")


found = {}
for n, (lat, lon, r) in SPOTS.items():
    if ONLY and n not in ONLY: continue
    for p in api(list="geosearch", gscoord=f"{lat}|{lon}", gsradius=r, gslimit=100, gsnamespace=6).get("query", {}).get("geosearch", []): found.setdefault(p["title"], n)
for n, q in {"square": ["Bevkov trg", "Trg Edvarda Kardelja Nova Gorica", "Nova Gorica town hall"], "theatre": ["Slovensko narodno gledališče Nova Gorica"], "kostanjevica": ["Kostanjevica Monastery"], "station": ["Transalpina Nova Gorica station"], "bridge": ["Solkan Bridge"], "rafut": ["Rafut"], "town": ["Nova Gorica"]}.items():
    if ONLY and n not in ONLY: continue
    for s in q:
        for p in api(list="search", srsearch=s, srnamespace=6, srlimit=40).get("query", {}).get("search", []): found.setdefault(p["title"], n)
titles = [t for t in found if not SKIP.search(t)]
info = {}
for i in range(0, len(titles), 40):
    for p in api(titles="|".join(titles[i:i + 40]), prop="imageinfo", iiprop="url|extmetadata", iiurlwidth=960, iiextmetadatafilter="Artist|LicenseShortName").get("query", {}).get("pages", {}).values():
        if "imageinfo" in p: info[p["title"]] = p["imageinfo"][0]
quota, pick = {}, []
for t in titles:
    if t in info and quota.get(found[t], 0) < 34: quota[found[t]] = quota.get(found[t], 0) + 1; pick.append(t)


def one(t):
    f = OUT / f"{found[t]}_{zlib.crc32(t.encode()):08x}.jpg"
    b = get(info[t]["thumburl"])
    try: im = Image.open(io.BytesIO(b)).convert("RGB")
    except Exception: return None
    im.save(f, quality=86)
    m = info[t].get("extmetadata", {})
    return {"file": f.name, "title": t[5:], "group": found[t], "page": info[t]["descriptionurl"], "author": re.sub("<.*?>", "", m.get("Artist", {}).get("value", "")).strip(), "licence": m.get("LicenseShortName", {}).get("value", "")}


with ThreadPoolExecutor(3) as ex: got = [r for r in ex.map(one, pick) if r]
old = json.loads((OUT / "credits.json").read_text(encoding="utf-8")) if (OUT / "credits.json").exists() else []
have = {r["title"] for r in got}; got += [r for r in old if r["title"] not in have and (OUT / r["file"]).exists()]
(OUT / "credits.json").write_text(json.dumps(got, ensure_ascii=False, indent=1), encoding="utf-8")
for g in sorted({r["group"] for r in got}):
    if ONLY and g not in ONLY: continue
    rs = [r for r in got if r["group"] == g]
    sh = Image.new("RGB", (6 * 300, ((len(rs) + 5) // 6) * 225)); d = ImageDraw.Draw(sh)
    for i, r in enumerate(rs):
        im = Image.open(OUT / r["file"]); im.thumbnail((296, 221)); sh.paste(im, (i % 6 * 300, i // 6 * 225)); d.text((i % 6 * 300 + 3, i // 6 * 225 + 3), str(i), fill="yellow", stroke_width=2, stroke_fill="black")
    sh.save(OUT / f"_sheet_{g}.jpg", quality=85)
    print(g, len(rs))
print("total", len(got))
