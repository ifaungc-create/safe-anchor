# Safe Anchor

Teen safety and conflict app from the C4I Center for Conflict Resolution and Peace, a program of C4I Veteran Services Corp. Live at https://safeanchor.app.

Open source under the Apache License 2.0 (see LICENSE and NOTICE). The name "Safe Anchor" and the Held logo are not part of the license (see TRADEMARKS.md).

## What it does

- Alert my people: hold 3 seconds to text up to three people your location, where you are heading, your meeting spot and a link to a parent page with a map, directions and Uber or Lyft.
- Going out: before-you-go plan, code word, quick-tap help buttons, friend in trouble, dating and safety help.
- Safe places map for 13 Triangle counties (police, fire, police exchange zones, plus grocery, pharmacy, coffee and library for meeting spots).
- Meeting spot picked by the teen and confirmed by the parent.
- Cool down, Before you respond, Work it out (two people, one phone), Talk to someone (911, text 911, 988, Crisis Text Line), Record bullying, Check-in timer, Parent guide.
- English and Spanish. Ages 13 and older.

## Privacy rules (do not break these)

- No accounts, no ads, no trackers, no analytics, no requests to other sites.
- Nothing is sent to C4I. Messages go from the teen's phone through the phone's own text app.
- Saved only on the teen's phone: contacts, name, meeting spots, code word, timer. Locations and going-out plans are never saved.
- Data for the parent page travels inside the link (after the #), never to a server.
- Map tiles are self-hosted, so no map company sees where anyone looks.

## Layout

- `app/` the web app (static files, no build step). Deployed to Netlify project `c4i-peace-app`.
- `app/tiles/parts/` the map tile file `triangle-v1.pmtiles` (about 72 MB) split into 20 MB parts, because GitHub's web upload limit is 25 MB per file. The Netlify build joins them back into `app/tiles/triangle-v1.pmtiles`. To rebuild the map from scratch, use `tools/data/extract.py` (Protomaps OpenStreetMap v4 extract for the Triangle area), then split it with `split -b 20m -d -a 2 triangle-v1.pmtiles triangle-v1.pmtiles.part`.
- `netlify.toml` the Netlify build: runs the unit tests, then joins the map parts. If a test fails, nothing is published.
- `tools/` local test server, unit tests and end-to-end tests.
- `tools/data/` scripts that built the place list from Overture Maps (release 2026-11-18.0) and the map tile extract.
- `app/assets/map/` map fonts and icons, and `app/assets/js/map-style.js` the map style (streets, street names, buildings, places and points of interest). Rebuild with `sh tools/data/get-map-assets.sh` and `node tools/data/gen-map-style.mjs <@protomaps/basemaps package folder>`. All self-hosted, so no map company sees where anyone looks.
- `design/logos/` logo files (Safe Anchor "Held", Center "Circle of Three" in Desert Sand).
- `ios/` and `android/` the iPhone and Android apps (Capacitor 8). They run the same web app from `app/`, bundled inside the phone app, with the map working offline.
- `app/assets/js/native.js` phone-only features: the phone's own location prompt, haptics, a check-in timer notification that fires even when the app is closed, and long-press icon shortcuts. On the website none of it runs.
- `scripts/build-native.mjs` copies `app/` into `www/` for the phone apps and joins the map parts. `www/` is generated and never committed.

## Run and test locally

```
cd tools
npm install
node server.js ../app 8790        # serves the app at http://localhost:8790
node test/unit.mjs ../app         # unit tests
node test/e2e.js                  # end-to-end tests (needs the server running and Playwright)
```

## Phone apps (iPhone and Android)

App id `app.safeanchor`, name Safe Anchor. Needs Node 22 or newer and, for iPhone, Xcode on a Mac.

```
npm install
npm run sync                     # build www/ and copy it into ios/ and android/
npx cap open ios                 # opens Xcode; pick a simulator or phone and press Run
npx cap open android             # opens Android Studio
```

- Run `npm run sync` after every change in `app/`, or the phone apps keep the old files.
- iPhone uses Swift Package Manager (no CocoaPods). Long-press icon shortcuts are handled in `ios/App/App/SceneDelegate.swift`.
- Android: `TileWebViewClient.java` serves the offline map file with correct byte ranges, because Capacitor's own Android server answers range requests from byte 0, which breaks the map. The map file is stored uncompressed in the APK (`noCompress 'pmtiles'` in `android/app/build.gradle`). Keep both.
- Parent links sent from the phone apps always use https://safeanchor.app, never the app's internal address.
- Signing keys and store accounts belong to C4I. Never commit keys, keystores or passwords.
- Keep this repository out of iCloud-synced folders (Documents, Desktop). iCloud makes copies named like `file 2.js` that break the Android build.

## Deploy

Netlify project `c4i-peace-app` (primary domain safeanchor.app) is linked to this repository. Every commit to `main` builds and publishes automatically if the unit tests pass. Only commit to `main` when the change is ready to go live; Donnell approves every release. Record every deploy in AGENT-STATUS.md in the c4i-agent-status repository the same day. Bump the service worker version in `app/sw.js` on every release.

## Data sources and credits

- Map data: OpenStreetMap contributors, through Protomaps.
- Places: Overture Maps Foundation. Police exchange zones from each police department's own pages.
- Hotlines (verified on official pages Dec 3, 2026): love is respect 1-866-331-9474, text LOVEIS to 22522; RAINN 800-656-HOPE, text HOPE to 64673; 988; Crisis Text Line (HOME or HOLA to 741741).
- Libraries: MapLibre GL JS, PMTiles, qrcode-generator. Font: Archivo (SIL Open Font License).

## License

- Code: Apache License 2.0, Copyright 2026 C4I Veteran Services Corp. See LICENSE.
- Third-party code, the font, the map data (OpenStreetMap, ODbL) and the place data (Overture Maps): see NOTICE.
- Name and logo: see TRADEMARKS.md.
- Security or privacy problems: see SECURITY.md. How to help: see CONTRIBUTING.md.

## Open items

- Expert review of Going Out content (dating and sexual assault, overdose steps, NC law wording).
- Real-phone tests of group text links and the Lyft link (iPhone and Android).
- Trademark clearance for "Safe Anchor".
- Phone apps: real-phone tests (Android map, text links, timer notification, icon shortcuts), store listings, privacy policy page, signing and release builds (see plan in the C4I project notes).
