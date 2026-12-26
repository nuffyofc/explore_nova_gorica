# Explore Nova Gorica

Walk through Nova Gorica in 3D, or let a taxi drive you to the sights. It runs in the browser on computers and phones, with nothing to install.

## ▶ [Play now](https://nuffyofc.github.io/explore_nova_gorica/)

## ▶ [Play the newer version 2](https://nuffyofc.github.io/explore_sloveniago2026/)

![Flying around Eda center](docs/gifs/eda.gif)

| Solkan bridge over the Soča | Gorizia castle |
|---|---|
| ![Solkan bridge](docs/gifs/bridge.gif) | ![Gorizia castle](docs/gifs/castle.gif) |
| **Transalpina, one square in two countries** | **Day turns to night** |
| ![Transalpina](docs/gifs/transalpina.gif) | ![Day to night](docs/gifs/day-to-night.gif) |

### Gameplay shorts
| Take a taxi | Two cities from above | Live at the top |
|---|---|---|
| [![Taxi short](docs/shorts/short-1-taxi.jpg)](https://github.com/nuffyofc/explore_sloveniago2026/blob/main/docs/shorts/short-1-taxi.mp4) | [![From above short](docs/shorts/short-2-from-above.jpg)](https://github.com/nuffyofc/explore_sloveniago2026/blob/main/docs/shorts/short-2-from-above.mp4) | [![Eda short](docs/shorts/short-3-live-at-the-top.jpg)](https://github.com/nuffyofc/explore_sloveniago2026/blob/main/docs/shorts/short-3-live-at-the-top.mp4) |

The GIFs and shorts show the newer version 2. Click a picture to watch a short.

![Bevkov trg in the game](docs/bevkov-trg.jpg)

| The taxi reaching Bevkov trg | Transalpina station square |
|---|---|
| ![Taxi ride with the 3D GPS](docs/taxi.jpg) | ![Station](docs/station.jpg) |

## What you can do
- **Walk** the real streets. Sights tell you about themselves as you come near.
- **Take a taxi** to any place. It drives itself, and there are four camera views.
- **Take the tour**, which visits the sights one after another, hands-free.
- **Follow the 3D GPS** in the bottom left: street name, speed and next turn. Zoom it, tilt it or lock it north up.
- **Change the time and weather**: day and night, clouds, rain and fog.
- **Look up places**: opening hours, bus lines, and a Google Maps link for live hours, photos and menus.
- Use it in **Slovene, Italian or English**.

## Controls
| | Computer | Phone |
|---|---|---|
| Walk | W A S D or arrow keys, Shift to run | Left thumb |
| Look around | Drag the mouse | Right thumb |
| Change taxi view | V | Camera button |
| Zoom the outside taxi view | Mouse wheel | |
| GPS | Wheel zooms, drag up or down to tilt, click for the full map | + and − buttons |

Link straight to a place by adding its id, for example [`?place=solkanski-most`](https://nuffyofc.github.io/explore_nova_gorica/?place=solkanski-most). The ids are in [`public/data/places.json`](public/data/places.json).

## What is real and what is not
- **Real:** streets, building footprints and heights, terrain, tree positions, and ground and roof colours.
- **Modelled by hand from reference photos:** the town hall, theatre, library, Bevkov trg, Eda center, Perla, the station, Kostanjevica, Solkan church, Vila Rafut and the Solkan bridge. They are close likenesses, not surveyed copies.
- **Generated:** windows and walls of all other buildings, parked cars and street lamps.
- **Opening hours** were checked on 24 December 2026 and can change. There are no live bus times.

## Run it yourself
Needs Node.js 22 or newer.

```
npm install
npm run dev
```

`npm test` checks taxi routes, walls and opening hours. `npm run build` makes the site in `dist/`. Every push to `main` publishes it.

The scripts in [`pipeline/`](pipeline) made the city data. You only need them to rebuild it. The design is described in [`PLAN.md`](PLAN.md).

## Data
© OpenStreetMap contributors (ODbL) · GURS / ARSO laser scan and aerial photos (CC BY 4.0) · Mapzen Terrain Tiles. Built with [three.js](https://threejs.org), [postprocessing](https://github.com/pmndrs/postprocessing) and [N8AO](https://github.com/N8python/n8ao).
