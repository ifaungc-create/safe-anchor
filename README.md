# Safe Anchor

Teen safety and conflict app from the C4I Center for Conflict Resolution and Peace, a program of C4I Veteran Services Corp. Live at https://safeanchor.app.

This repository is private. Do not make it public.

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
- `design/logos/` logo files (Safe Anchor "Held", Center "Circle of Three" in Desert Sand).

## Run and test locally

```
cd tools
npm install
node server.js ../app 8790        # serves the app at http://localhost:8790
node test/unit.mjs ../app         # unit tests
node test/e2e.js                  # end-to-end tests (needs the server running and Playwright)
```

## Deploy

Netlify project `c4i-peace-app` (primary domain safeanchor.app) is linked to this repository. Every commit to `main` builds and publishes automatically if the unit tests pass. Only commit to `main` when the change is ready to go live; Donnell approves every release. Record every deploy in AGENT-STATUS.md in the c4i-agent-status repository the same day. Bump the service worker version in `app/sw.js` on every release.

## Data sources and credits

- Map data: OpenStreetMap contributors, through Protomaps.
- Places: Overture Maps Foundation. Police exchange zones from each police department's own pages.
- Hotlines (verified on official pages Dec 3, 2026): love is respect 1-866-331-9474, text LOVEIS to 22522; RAINN 800-656-HOPE, text HOPE to 64673; 988; Crisis Text Line (HOME or HOLA to 741741).
- Libraries: MapLibre GL JS, PMTiles, qrcode-generator. Font: Archivo (SIL Open Font License).

## Open items

- Expert review of Going Out content (dating and sexual assault, overdose steps, NC law wording).
- Real-phone tests of group text links and the Lyft link (iPhone and Android).
- Trademark clearance for "Safe Anchor".
- Native iPhone and Android app (see plan in the C4I project notes).
