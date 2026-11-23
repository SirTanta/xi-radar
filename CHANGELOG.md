# Changelog

## 1.1.0

Server feed (omniscient). Needs the new server module `server-feed/radar_feed.lua` on the game server (not installed by this release, see `server-feed/README.md`). Off by default on both sides: with the module off or the toggle off, XI Radar behaves exactly like 1.0.0.

### Added
- Right click menu: Server feed (omniscient). Reads the JSON file the server module writes (path in `config.json` under `serverFeed.path`, menu: Server feed options > Choose the feed file) and merges it with the game feed.
- True out-of-range spawn alerts: a monster that was dead and is now alive anywhere in your zone raises the normal alert (NM, hunted, placeholder of a hunted NM, watch list) with the distance, marked `server feed`. No second alert when you walk into range.
- Exact time of death and respawn timers from the server for NMs, hunted monsters and placeholders (everything with Track everything), also for deaths you never saw. They replace the radar's own guess and are marked `server` in Hunt > Timers.
- Placeholder tracking zone-wide: placeholders and NMs come from the server, alive ones are drawn on the map wherever they are, and the hunt window lists every placeholder of a hunted NM with its spawn number lit while it is up.
- Monsters out of game range are drawn a little fainter. The server's NM flag counts besides NMList.txt.
- The sign of the server's north-south axis is found from monsters both feeds show: nothing to configure.

### Server module (`server-feed/`)
- `radar_feed.lua`: read only, off by default (`xi.settings.main.RADAR_FEED_ENABLED = true` or `!radarfeed on`). About once a second it writes every monster of each zone that has a player in it. Tested on the Gambits real-engine harness (`server-feed/test/conf_radar_feed.lua`).

## 1.0.0

First full release. Source baseline is the 11/20 build (`app.asar.new`: Mappy style map, AP Radar 3 import, overlay radar, spawn alerts, map versions). This release finishes the AP Radar 3 parity list: 45 of 60 rows done, 3 partial, 2 not possible, 10 skipped on purpose (see `AP_RADAR3_PARITY.md`).

### Feed (radarfeed 1.1, `feed/radarfeed.lua`)
- New `me` fields: `s` (own status, 1 = engaged), `tp`, `mp`, `job`, `lvl`, `sj`, `slvl`.
- New entity fields: `anim` (entity animation id), `flags` (render flags).
- Backward compatible both ways: the app reads missing fields as unknown and switches the matching features off; an old app ignores the new fields.
- Deploy: copy `feed/radarfeed.lua` over `Ashita\addons\radarfeed\radarfeed.lua` and reload the addon. NOT done by this release.

### Added
- Target and player info panel on the map and overlay (footer line on the round radar): job / HP / MP / TP / engaged, target level range, HP, distance, NM, aggro / link / sight / sound flags, respawn time (from the mobdb data files).
- Option to hide the target info while you are engaged (needs radarfeed 1.1).
- Hide objects and doors (name based), Nyzul Isle style lamp markers (grey until their animation changes, yellow after; unverified against the real zone).
- In-app NM list editor (writes `NMList.txt` next to `config.json`; find, sort, add current target, back to built-in list).
- Custom ranges: `ranges.json` table of named rings (spell, ability, ranged, songs...), any number switched on from the right click menu.
- Toast timeout: in-app banner and Windows notification stay 1 to 60 seconds (default 8).
- Settings profiles: save, load, overwrite, delete named copies of `config.json` (`profiles\NAME.json`). Loading applies at once.
- Refresh rate (feed read 50 to 500 ms), redraw cap (15 / 30 / 60 per second), optional smoothing between feed updates, text quality low / normal / high.
- Hide from Alt-Tab for every radar window (tool windows, rebuilt when switched).
- Vana'diel clock and zone timer on the radar, map and overlay.
- Camped monster colour setting.
- `--app-version` and `--smoke=<file>` command line switches, `--data-dir=<folder>` to keep config and lists elsewhere.
- Unit tests (`npm test`, 15 tests) and a packed-app smoke test (`npm run smoke`).

### Changed
- The feed is read through one parser that fills in the new fields; polling uses the refresh rate setting instead of a fixed 100 ms.
- The draw loop has a watchdog so it keeps drawing in sessions that hold back animation frames.

### Not done
- Database browser stays partial: `ApRadarDB.sdf` (SQL Server Compact) cannot be read offline, see `docs/APRADARDB.md`.
- Out of range spawn detection and the Voidwatch / VNM pedometer need game data the feed cannot provide.
- Moon phase is not shown (formula not verifiable offline). Vana'diel clock formulas were checked against their own epoch only, not the live game clock.
- Not deployed: nothing under `C:\FFXI Forever` was changed.

### Existing settings
No setting was renamed or removed. New keys are added with defaults on first start (`hideTargetInCombat`, `targetPanel`, `hideObjects`, `showLamps`, `rangesOn`, `showClock`, `campColor`, `refreshMs`, `fps`, `smooth`, `textQuality`, `hideAltTab`, `alerts.toastSec`). With the defaults the app looks and behaves as before, plus the info panel.
