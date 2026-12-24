# Releasing XI AP Radar

Installed app: `C:\FFXI Forever\XI AP Radar`. Electron 33.4.11 runtime (XI AP Radar.exe). The app code is only `resources\app.asar`.

1. `npm install` (first time), `npm test`, then `npm run build`. Output: `dist/app.asar`.
2. Optional smoke test of the packed app: copy the installed folder (without `maps\`, `previews\`, `config.json`) to a scratch folder and run `XIR_RUNTIME=<scratch folder> npm run smoke`. It packs, drops `app.asar` into the scratch runtime, runs `--app-version` and `--smoke` (sample feed, all windows, NM editor, profiles, menus) with its own temp data folder. Never point `XIR_RUNTIME` at the installed folder.
3. Back up the current one: copy `resources\app.asar` to `resources\app.asar.bak-<tag>`.
4. Copy `dist/app.asar` to `C:\FFXI Forever\XI AP Radar\resources\app.asar.new`.
5. Close XI AP Radar, rename `app.asar.new` to `app.asar`, then start `XI AP Radar.exe` (releases are plain: `XI AP Radar.exe` runs the app, no batch file).
6. Feed addon 1.1: copy `feed/radarfeed.lua` over `Ashita\addons\radarfeed\radarfeed.lua` and `/addon reload radarfeed`. The app works with the old addon too (job / MP / TP, hide-in-combat and lamp state stay off).
7. Never overwrite `config.json` (user settings) and do not commit it. New 1.0 settings are added with defaults on first start. `ranges.json`, `profiles\` and `NMList.txt` are created next to `config.json` only when used.

Notes:
- `maps\` (about 503 MB) is not in git. It lives only in the install folder. Back it up separately.
- Quick test without deploying: `npm start` (runs `electron src`). `XI AP Radar.exe --data-dir=<folder>` keeps config and lists out of the install folder.
- Release zips: `XI-AP-Radar-<version>-full.zip` (runtime + app) plus separate map packs (`-maps-main`, `-maps-native`, `-maps-special-sets`) that unzip into the same folder.
