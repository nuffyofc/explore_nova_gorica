# Nova Gorica walk and taxi: build plan

Free, non-commercial tourist app. Runs in a browser on desktop and phone, no install, no account.

## What the visitor can do (version 1)
1. **Walk** the real city with keyboard and mouse, or thumbs on a phone.
2. **Pick a place and be driven there** along real streets. The taxi always drives itself.
3. **Tap an attraction, large business or bus stop** and read a card: what it is, hours, open or closed now, lines, links.
4. **Open the place in Google Maps** for live hours, photos and menus.
5. Use it in Slovene, Italian or English.

Not in version 1: photographed shopfronts, small shops, live bus positions, traffic, sound, multiplayer.

## Area
45.936–45.984 N, 13.625–13.680 E, about 4.3 × 5.4 km: from the Gorizia side of the border to Kromberk, and from Rožna Dolina to the Solkan bridge.

## Data (all checked on 24 Dec 2026)
| Part | Source | Result of check |
|---|---|---|
| Streets, footprints, stops, places | OpenStreetMap | 5,759 buildings, 94 bus stops, 143 opening hours |
| Terrain, building heights, trees | GURS laser scan 2011–2015 | 28 tiles of 1 km, already classified |
| Ground and roof colour | GURS aerial photo, 25 cm | Works |
| Hours | OpenStreetMap, checked against official sites | See `public/data/places.json` |

The newer 2023 scan is not in the public mirror for these tiles. Buildings newer than the 2011–2015 scan fall back to OpenStreetMap heights.

### Google Maps
Google's terms for European accounts do not allow Places content (hours, menus) next to a non-Google map, and Places does not provide menus as data. So each card links to the place on Google Maps, where hours and menus are live. No key and no cost.

## How it works
```
OSM + laser scan + aerial photo
        │  pipeline/*.py (run once, on this computer)
        ▼
public/data: heights, buildings, roads, trees, places, ground photos
        │  loaded in 256 m squares around the visitor
        ▼
three.js app: terrain, buildings, trees, walking, taxi, cards
```

- **Coordinates:** metres, from the Slovenian national grid (EPSG:3794). x is east, z is south, y is up.
- **Terrain:** one height file on an 8 m grid. The same function draws the ground and holds up the player, so they cannot disagree.
- **Ground:** photo colour underneath, with streets, pavements and crossings painted on top. No separate road meshes, so no flicker.
- **Buildings:** real footprint and measured height. Pitched roof where the scan shows one. Roof colour from the photo. Windows are drawn by building type and are not real facades. The best-known buildings are modelled by hand in `src/landmarks.ts`.
- **Bridges:** separate decks, because the scan removes them. The Solkan bridge is modelled by hand.
- **Taxi:** route search over the street network, respecting one-way streets and avoiding hairpins. The path keeps to the right-hand lane, rounds every corner and sets the speed from the bend.
- **Speed:** squares ahead load first, only trees in view are drawn, and forest outside the town keeps a third of its trees. The view distance shortens by itself on slow devices.

## Phone targets
| | Target |
|---|---|
| Download before you can walk | under 5 MB |
| Triangles in view | under 400,000 |
| Draw calls | under 200 |

Phones get a shorter view distance, no shadows and fewer trees.

## Steps and checks
1. **Data pipeline.** Check: known heights match, all chosen places fall inside the map.
2. **City on screen.** Check: screenshots at Bevkov trg, the station and the monastery.
3. **Walking and taxi.** Check: cannot walk through walls; taxi reaches every place on the list.
4. **Cards.** Check: open/closed logic tested on weekdays, Sundays, holidays and past midnight.
5. **Phone.** Check: touch controls and layout at phone size, and the targets above.

## Later
Photographed shopfronts, bus timetables (national feed needs a registered account), smaller businesses, audio stories, street-level view of the Gorizia side.
