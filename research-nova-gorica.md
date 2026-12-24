# Walkable and drivable Nova Gorica: research (24 Dec 2026)

## Short answer
Start with a small, grey, walkable block built from free measured data. Add the look afterwards. You do not need to model the city by hand, and you should not start from Google's 3D city.

## What already exists

### Elsewhere
| Project | What it is | Lesson for us |
|---|---|---|
| [Tiny Ljubljana](https://tinyljubljana.si/made) | Ljubljana in three.js, by one person with Claude Code, December 2026. Uses GURS cadastre, lidar, orthophoto and OSM. Has live buses, bikes and weather. | Closest match. Same national data covers Nova Gorica. Tilted city-builder view, not street level. |
| [Roadarium](https://discourse.threejs.org/t/roadarium-drive-the-real-streets-of-119-cities-in-your-browser/95169) | Driving simulator, 119 cities, OSM + three.js. Code written by AI agents. | Phone performance was a hard part. |
| [Islamabad open world](https://github.com/AnoushahWasif/islamabad-open-world) | Drive and explore, phone controls, flat colours, no textures. MIT code. | Good open code to study. 636 KB download. No phone benchmarks. |
| [Luxembourg driving game](https://github.com/donmutti/city) | GTA-style, three.js + OSM. | Ships city data with the game. |
| [Roadster](https://github.com/BrandeisPatrick/roadster) | San Francisco drive/fly, OSM + terrain. | Terrain plus AI traffic. |
| [gghere](https://dev.to/gghere/walking-a-real-city-in-the-browser-what-goes-into-ggheres-3d-hong-kong-2ehg) | Walk real cities in the browser. | Stylised look works. |

### In Nova Gorica
I found no 3D model or walkable version of the city. That is from a few searches, not proof that none exists.
- [GO! 2025 digital platform and apps](https://euro-go.eu/sl/notizie-ed-eventi/news/go-2025-il-digitale-conquista-cittadini-e-turisti/)
- [BulevAR](https://www.lokalne-ajdovscina.si/novice/2025021621151907/bulevar-spletna-aplikacija-ki-nagrajuje-zveste-obiskovalce-programa-go-2025/), a visitor rewards web app by the local company Arctur. A possible partner.
- [360° panoramas](https://www.slovenia360.si/en/tourist-spots/nova-gorica-360)

## How people used AI
- **Writing the code.** Tiny Ljubljana: several Claude Code agents wrote the Python pipeline and the page; the author directed and deployed. Roadarium: the same pattern.
- **Not inventing the city.** Tiny Ljubljana states that nothing is guessed from a photo or drawn by an image model. Its 132 landmarks were modelled from lidar heights and reference photos.
- **Inside the product.** Tiny Ljubljana has an "Ask the map" search: AI turns a question into a map query, and the map computes the answer.
- **Not found:** a documented AI pipeline for real storefront textures. Expect this to be your own work.

## Data

| Need | Source | Licence / note |
|---|---|---|
| Roads, names, shops, parks | OpenStreetMap | ODbL, attribution |
| Building footprints, heights, use | [GURS building cadastre](https://egp.gu.gov.si/egp/?lang=en) | CC BY 4.0 |
| Ground and roof shapes | GURS lidar 2023–2024 ([mirror list](https://github.com/flai-ai/open-lidar-data)) | CC BY 4.0 |
| Ground and roof colour | GURS orthophoto 25 cm | CC BY 4.0 |
| Facades and shopfronts | Your own photos | See legal section |

### OpenStreetMap check of central Nova Gorica
Box 45.945–45.968 N, 13.630–13.665 E, queried 24 Dec 2026. The box also takes in part of Gorizia (Italy).

| Item | Count |
|---|---|
| Buildings | 3,074 |
| with a height tag | 582 (19%) |
| with a floor count | 354 (12%) |
| Road and path segments | 2,311 |
| Shops | 145 (107 named) |
| Cafés, bars, restaurants, pub, fast food | 55 |
| Mapped trees | 144 |

Roads are good enough to start. Heights should come from GURS. Trees should come from lidar. Shop entries need a check on foot.

GURS data stops at the border. I did not check Italian data sources for the Gorizia side.

### Why not Google 3D
Google's [Photorealistic 3D Tiles are blocked for EEA billing accounts](https://developers.google.com/maps/comms/eea/map-tiles) (new or changed projects since 8 July 2025). Google suggests its own 3D Maps widget, which is not a base for a custom walk/drive game. Do not take textures from Street View either.

## Storefronts and textures

Three levels, cheapest first:
1. **Generic facades** by building type and floor count, drawn in code or from a small texture atlas.
2. **Real shopfronts** on the main street only: photograph each straight on, correct the perspective, pack into an atlas. About one photo per shop.
3. **Hero places** (for example Solkan bridge, Kostanjevica, the station square): hand model, or Gaussian splats. [PlayCanvas shows a London street splat](https://agihunt.info/en/e/1a1ac5e34a15a69bc064d19f7f4) compressed to 76 MB, which is still heavy for phones, and splats give no collision on their own.

AI is useful for removing perspective, cleaning parked cars and people, and making missing side walls. Keep real signs real.

## Legal checks before publishing
This is not legal advice. Ask a Slovenian lawyer before charging money.
- **Freedom of panorama is narrow.** [Commons' reading of ZASP art. 55](https://meta.wikimedia.org/wiki/Wikimedia_Europe/Advocacy/Studies/FoP2/) is that it excludes 3D copies and commercial use. A commercial tourism product with recognisable modern buildings or artworks may need permission.
- **Protected monuments:** commercial use of their image or name may need the owner's consent.
- **Privacy:** blur faces and number plates.
- **Shop signs and logos:** get each shop's written OK. This can double as your business model (the shop gets a clickable card).

## Recommended stack
- **three.js + Vite + TypeScript**, installable as a web app. One codebase for desktop and phone.
- **Python pipeline:** OSM + GURS → terrain and buildings → compressed GLB chunks (about 100–200 m squares).
- **Phone budget to aim for** (my targets, to be measured on a real device): first load under 10 MB, under 300k visible triangles, under 200 draw calls, 30 fps or better on a mid-range Android.
- **Taxi:** follow a road path, not free physics. It becomes a guided tour: pick a stop, ride, hear the story. Free driving can come later.

## Roadmap
| Phase | Result | Done when |
|---|---|---|
| 0. Data | Terrain, buildings, roads for one pilot area | Heights match what you see on site |
| 1. Walk | Grey city, first person, touch joystick | Runs on your phone |
| 2. Taxi | Ride between 5 stops | A full loop with no clipping |
| 3. Look | Orthophoto ground, roofs, facades, trees | A local recognises the street |
| 4. Storefronts | Main street shopfronts and info cards | Permissions collected |
| 5. Tourism | Stories, languages (SL, IT, EN), audio | 5 visitors try it |

**Pilot area:** the pedestrian core around Bevkov trg and Delpinova ulica. Trg Evrope at the station is the second area (the cross-border story).

## First steps for you
1. Choose the pilot street and the audience (visitor at home, or visitor standing in the city).
2. Walk it and photograph every shopfront straight on, on an overcast day.
3. Ask the municipality and tourist office whether they have a 3D model and whether they want to back the project.

## Not verified
- Street-level photo coverage (Mapillary, KartaView) in Nova Gorica.
- Whether the municipality holds a 3D model.
- Current GURS download steps.
- I did not run any of the projects listed above.
