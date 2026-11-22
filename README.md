# xi-radar

Electron radar app for XI Forever Offline, replacing AP Radar 3. See `README.txt` (user readme), `AP_RADAR3_PARITY.md`, `MAPPY_AND_AP_IMPORT_NOTES.md`, `docs/RELEASE.md`.

- `src/` app source (packed into app.asar): main.js, renderer.js, index.html, hunt.html, legend.html, mapdefs.json, NMList.txt, phdata.json
- `dev/` map import tools
- `feed/radarfeed.lua` Ashita addon producing feed.json
- `maps/` NOT in git (about 503 MB), stays in `C:\FFXI Forever\XI Radar\maps`

Build: `npm install && npm run build` gives `dist/app.asar`.

Source baseline: extracted from `resources\app.asar.new` (11/20 build, the newer Mappy/AP-import build).
