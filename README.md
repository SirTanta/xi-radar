# xi-radar

Electron radar app for XI Forever Offline, replacing AP Radar 3. Overlay rotates with the player heading (feed me.yaw). Version 1.2.0 (draft, overlay work on branch feat/overlay-clickthrough; 1.1.0 is the last tagged release). See `README.txt` (user readme), `CHANGELOG.md`, `AP_RADAR3_PARITY.md`, `MAPPY_AND_AP_IMPORT_NOTES.md`, `docs/RELEASE.md`, `docs/APRADARDB.md`.

- `src/` app source (packed into app.asar): main.js, renderer.js, lib.js (pure helpers, unit tested), index.html, hunt.html, nmedit.html, namebox.html, legend.html, mapdefs.json, NMList.txt, phdata.json
- `test/` unit tests for lib.js (`npm test`)
- `scripts/build.js` packs `src/` into `dist/app.asar`; `scripts/smoke.js` runs the packed app against a sample feed
- `dev/` map import tools
- `server-feed/` server module `radar_feed.lua` (read only, off by default) that writes every monster of the zones players are in to a JSON file, for the Server feed (omniscient) option. See `server-feed/README.md`; harness test in `server-feed/test/`
- `feed/radarfeed.lua` Ashita addon producing feed.json (1.1: adds me.s / tp / mp / job / lvl, e[].anim / flags)
- `maps/` NOT in git (about 503 MB), stays in `C:\FFXI Forever\XI Radar\maps`

Build: `npm install && npm run build` gives `dist/app.asar`. Test: `npm test`. Smoke test of the packed app: `XIR_RUNTIME=<folder with an Electron exe> npm run smoke`.
Do not deploy from here without reading `docs/RELEASE.md`.

Source baseline: extracted from `resources\app.asar.new` (11/20 build, the newer Mappy/AP-import build).
