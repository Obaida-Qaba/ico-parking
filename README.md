# PortWay · Zeebrugge Parking

[Open PortWay](https://portway.be/) to look up a terminal parking code such as `H61 line 15`, `HC1`, `JC3`, `BB`, `AH4` or `Toyota B5`. The app is independent of terminal operators. The [GitHub Pages version](https://obaida-qaba.github.io/ico-parking/) preserves earlier shared links and installed shortcuts.

**Plan your trip while parked in a designated place.** Only enter authorised areas. Check current signs, site instructions and dispatch information. PortWay has no live gate information, vehicle tracking, truck clearance data or verified directions to individual lines. The [terminal safety guide](https://www.icoterminals.com/upload/ico_safety_regulations.pdf#page=3) gives the site's rules.

## What the driver sees

- With location permission, the map follows the device and prioritises nearby terminals. Search, destination previews and the local road map also work without GPS. Navigation waits for an accurate position and pauses on signal loss.
- The production map uses Google satellite imagery. The labels and routes come from a separate catalogue and road network. Imagery may predate the current layout. Offline, the app uses local roads and code layouts once the initial download succeeds.
- One search covers all terminals. The terminal appears beneath the parking code, for example **Hanze** beneath **H61**. GPS and typed terminal names help order the results. Different locations with the same code require a choice when no terminal was specified. Search accepts omitted or extra leading zeroes and optional line numbers.
- Tap individual map labels to choose a parking while parked. Zoom in for more labels. For codes sharing an entrance, swipe the strip of parking buttons on the destination card to choose another code. Shared approaches and older layouts are identified on the card. Line numbers remain references unless the user saves a specific line on their device.
- **Layout** opens a schematic code index. The return button restores the GPS map. The sliders next to Search open **Settings**. Original source documents are linked in **About PortWay**. Source images and operator logos are excluded from the installed app.
- A saved point overrides the built-in approach on that device. Destination links share the map, code, optional area choice and line. Other devices use their own points or the built-in route.

### Add PortWay to your Home Screen

Open the website and tap **Install app** for shortcut instructions for your browser. The browser may also offer **Add as web app**. Dismiss the suggestion for this tab with the close button. **Settings** keeps the instructions available. Standalone launches and navigation hide the suggestion. The small creator credit links to [CyGhost](https://cyghost.com/).

## Coverage in this release

| Source layout | Indexed references | Passed simulated local routes |
| --- | ---: | ---: |
| Zuidelijke Insteek | 273 | 273 |
| Noordelijke Insteek | 60 | 60 |
| Nissan | 14 | 14 |
| Bastenaken, older | 168 | 163 |
| Hanze, older | 43 | 43 |
| Toyota, older | 167 | 167 |
| **Total** | **725** | **720** |

Counts are per layout. Codes can recur across layouts. Four additional area choices give 729 browser cases. The [coverage CSV](public/parking-audit.csv) lists the road coordinates, precision and exceptions. The [route report](public/parking-audit.json) contains the tested start positions and road segments. The [browser report](public/parking-browser-audit.json) records the app behaviour for each choice.

- The 14 Nissan references have 16 choices. All 256 internal origin and destination combinations were checked. The public gate connection remains unverified, so trips from the outside test origin fail for all 16. The other 706 routable references passed their tested local and inter-terminal trips.
- The five remaining historical truck references are TP4, TP5, TP8, TP9 and TP10 on the older Bastenaken layout. TP5 appears at two places. Dispatch must confirm current assignments and permitted approaches. They remain searchable with a map overview and no invented route.
- 123 references use a shared area entrance and 222 use a shared perimeter approach. Other approaches can also serve more than one code. Historical references require current confirmation. The software checks establish road connectivity. No individual parking or line has been surveyed by this project.

### Toyota rows and blocks

Type `Y` for the list or `Y038` for Y38. The [older Toyota drawing, page 25](https://cewez.be/wp-content/uploads/2025/04/Onthaalbrochure-ICO.pdf#page=25) shows Y02 through Y34 in even numbers, then Y35, Y36, Y37 and Y38. It has no Y01. The estimated labels match the printed order to 21 painted strips visible in [Digitaal Vlaanderen aerial imagery](https://www.vlaanderen.be/datavindplaats/catalogus/orthofotomozaiek-middenschalig-winteropnamen). The dashed highlight identifies the selected strip. Current numbering needs an on-site check. The blue route ends at the shared entrance. A personal GPS pin overrides the estimate.

The quay and yard landmarks also support separate historical estimates for H01–H08 and H10–H11. Current photos do not establish the original partitions for every other group. Where only a common entrance or perimeter road is supported, the codes have separate choices and a shared road position.

## Local development

Use Node.js 22, npm and Python 3. Run these commands from the repository root.

```powershell
npm ci
npx playwright install chromium
npm start
```

Open [the local app](http://127.0.0.1:4173/). Local development uses the road map without a Google key. To use another port, set `PORT` before starting and set `PORTWAY_BASE_URL` to the corresponding origin for browser tests. Use HTTPS for testing on a phone.

The deployment workflow injects the restricted browser key from `PORTWAY_GOOGLE_MAPS_BROWSER_KEY`. Keep the website restriction on the Pages origin and restrict API use to the Maps JavaScript API. Keep local key files out of git. Monitor actual usage and quotas in the project's billing console. A single native map is reused for searches, GPS moves and layout changes. The service worker caches only app assets under its own scope.

## Data sources and regeneration

The [September 2026 southern plan](https://www.icoterminals.com/sites/default/files/SIT%20terminalplan%20SIT%2021%2009%202026.pdf) supplies the newer Bastenaken and Hanze codes. The [safety guide](https://www.icoterminals.com/upload/ico_safety_regulations.pdf) supplies North and Nissan on pages 5–6. The [Cewez brochure](https://cewez.be/wp-content/uploads/2025/04/Onthaalbrochure-ICO.pdf#page=23) supplies older Bastenaken, Hanze and Toyota layouts on pages 23–25. The upload date does not establish a drawing revision.

The road network uses [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) under ODbL 1.0, with local direction and geometry corrections. Builders record control points and reviewed imagery from [Digitaal Vlaanderen](https://geo.api.vlaanderen.be/ofw/wms?SERVICE=WMS&REQUEST=GetCapabilities). The application uses [Leaflet](public/vendor/leaflet-LICENSE.txt) and [Leaflet Rotate](public/vendor/leaflet-rotate-LICENSE.txt).

Install `requests`, `pymupdf` and `numpy` for catalogue generation. The app runs from checked-in assets.

```powershell
python scripts/build_maps.py
python scripts/refresh_nissan_roads.py
python scripts/build_destinations.py
node scripts/build_icons.mjs
```

The first command caches the PDFs under `scripts/sources/` and generates code-only SVGs. The second updates internal Nissan aisles in the existing road graph. A full road rebuild with `python scripts/build_roads.py` also applies these corrections. It requires the map extracts or network access. Review changed source points, junctions and direction guards before publishing. Increment the cache name in `public/sw.js` when shipping changed assets.

## Verification and release

With the local server running, use a second terminal. The local sweep avoids loading a paid satellite map for every case.

```powershell
node scripts/audit_all.mjs --report-only --publish-report
npm test
npm run test:browser
node tests/all-parkings-browser.mjs --report-only
```

Inspect the results before replacing the browser report. Only use a complete, stable run with zero UI failures. Then run the release check.

```powershell
Copy-Item -LiteralPath test-results/all-parking-browser-local.json -Destination public/parking-browser-audit.json
npm run audit:report-check
```

The default `npm run audit:all` and `npm run audit:browser` return a nonzero status while coverage is incomplete. Report mode keeps the exceptions in the output. The release check compares every row, input hash and tested choice. The local worksheet `test-results/PortWay-field-checks.csv` puts exceptions first and leaves surveyed coordinates blank. Keep completed operational checks private.

`npm run test:google` exercises the real SDK in Edge on Windows with the restricted key in an environment variable or the ignored `test-results/google-browser-key.txt`. Set `PORTWAY_GOOGLE_LIVE=1` for the deployed version. Each run uses one native Google map. No key is required by the other suites.

A push to `main` runs unit tests and report checks before GitHub Pages publishes `public/`. SiteGround has a separate release. Browser storage, location permission and Home Screen shortcuts stay with each origin. Review the [privacy notice](public/privacy.html) and [map information](public/terms.html) when changing hosting, location handling or imagery providers.

## Staff parking

Search by operator or workplace, or choose **Staff parking** in the empty search box. The staff parking coordinates supplied by the site owner are in `public/staff-parking.mjs`. ICO Hanze and ICO Toyota share a pin. Toyota and Canadakaai each have choices under different operators. Links such as `?staff=ico-bastenaken` open the pin directly. These are personal car destinations. Directions open in Google Maps with only the target coordinates, independent of the internal vehicle-storage routing graph. Gate access and street approaches have not been independently surveyed.

## Deploy portway.be

Use Node.js, Python 3.9+ and Git in the project checkout. Set `PORTWAY_GOOGLE_MAPS_BROWSER_KEY` in the build environment to the restricted Maps JavaScript browser key. Keep the GitHub Pages referrer and `https://portway.be/*` on that key. Never commit generated keys or archives.

1. Run `npm test` and `npm run audit:report-check`, then `npm run build:siteground`.
2. Stage `test-results/portway-siteground.zip` outside the web root on SiteGround. Extract its contents directly into the portway.be `public_html` directory, including `.htaccess`. The archive contains only tracked public files, the site-specific browser configuration and hosting rules. Keep a backup before replacing an existing release.
3. Run `node tests/siteground-live.mjs` to verify HTTPS, redirects, parking links, file contents and module MIME types. Purge any stale SiteGround cache after updates.
4. Set `PORTWAY_SITEGROUND=1` and `PORTWAY_GOOGLE_LIVE=1` for `npm run test:google` to exercise the published domain.
