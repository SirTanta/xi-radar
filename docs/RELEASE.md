# Releasing XI Radar

Installed app: `C:\FFXI Forever\XI Radar`. Electron 33.4.11 runtime (XI Radar.exe). The app code is only `resources\app.asar`.

1. `npm install` (first time), then `npm run build`. Output: `dist/app.asar`.
2. Back up the current one: copy `resources\app.asar` to `resources\app.asar.bak-<tag>`.
3. Copy `dist/app.asar` to `C:\FFXI Forever\XI Radar\resources\app.asar.new`.
4. Run `Start XI Radar.bat`. It kills any running XI Radar, moves `app.asar.new` over `app.asar`, and starts the app.
5. Never overwrite `config.json` (user settings) and do not commit it.

Notes:
- `maps\` (about 503 MB) is not in git. It lives only in the install folder. Back it up separately.
- Feed addon: `feed/radarfeed.lua` goes to `Ashita\addons\radarfeed\` in the game folder (writes feed.json).
- Quick test without deploying: `npm start` (runs `electron src`).
