# LA Rail Station Finder (SSCI 591 Project 5)

**One sentence:** Visitors and new Angelenos use this app to find the Metro rail station on a given line, by name, or nearest to where they are standing.

- Live app (Vercel): https://ssci591-project5.vercel.app
- Code: https://github.com/mjp123-creator/ssci591-project5
- Previous version (Project 3, GitHub Pages): https://mjp123-creator.github.io/ssci591-project3/

## The cloud's job

**Host the page** on **Vercel** (a PaaS). Vercel is connected to this GitHub repository: every push to `main` builds and publishes the site to Vercel's global CDN over HTTPS. The station data is not stored in this repository; it is requested live from the public LA GeoHub ArcGIS feature service each time the page loads.

| Layer | Where it lives |
| --- | --- |
| Page (HTML/CSS/JS) | Vercel edge network (this repo → Vercel) |
| Station data | LA GeoHub ArcGIS Online FeatureServer (`RAIL_BRT/FeatureServer/0`) |
| Basemap and map SDK | Esri CDN (`js.arcgis.com`, `gray-vector` basemap) |
| "Analysis" (filter, search, nearest station) | The visitor's browser |

## What is new compared with Project 3

1. **Line filter** – pick a line; the layer's `definitionExpression` is sent to the server, and shared stations (e.g. `Red/Purple`) show under both lines.
2. **Station search** – type part of a name; up to eight matches appear, and tapping one zooms there and opens the popup.
3. **Stations near me** – uses browser geolocation (possible now because Vercel serves HTTPS) and lists the five closest stations with straight-line distance.
4. **Phone layout** – the tools become a collapsible sheet above a full-screen map; 44 px touch targets and 16 px inputs (no iOS zoom).

## Run locally

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Safety

- No API key, token or password is used or stored. The LA GeoHub service and the Esri basemap are public.
- Only the three page files plus `vercel.json` and this README are published.
- `vercel.json` adds security headers and allows geolocation only for this site.
- Location is read once in the browser and never sent anywhere.

## Data and credits

- Data: LA GeoHub, *Rail Stations* (`RAIL_BRT` service, last edited 2017). Line names are historical labels (e.g. EXPO), so check Metro before travelling.
- Map: ArcGIS Maps SDK for JavaScript 5.1 and Esri `gray-vector` basemap. Starting sample in Project 3: Esri *Intro to FeatureLayer*.
- Hosting: Vercel Hobby (free) plan.
- AI tools: Claude Code (Anthropic) helped write the filter/search/nearest-station code, the phone layout, the automated browser test, the deployment commands and a draft of the Cloud Card. OpenAI Codex helped with the Project 3 version. I reviewed and tested the results.
