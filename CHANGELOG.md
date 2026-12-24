# Changelog

## 1.2.0-test4 (test release)

- Renamed to **XI AP Radar** (program, window titles, menus and downloads). Settings are kept.
- Added: **Map pack (all zones)** in the right-click menu: Standard, Native game maps or Remapster for every zone at once. A pack that is not in the maps folder is greyed out with a link to the download. Replaces the two checkboxes.
- Added: marks. Right-click a monster on the map and choose Mark, or target it in game and press Ctrl+Alt+T. A marked monster gets a numbered white ring on the map and the overlay until you unmark it.
- Fixed: placeholders for lottery NMs the server defines as spawn slots (Leaping Lizzy and about 150 others) were missing, so hunting those NMs highlighted nothing. All zones checked against the server's own placeholder calls.
- Added: auto update. The radar checks GitHub for a newer release (can be turned off), asks before downloading, checks the file, and installs it after you close the radar. Menu: Check for updates. Map packs still come from the zips.
- Changed: the walk trail shows only where you just came from. It clears itself after 60 seconds, and drops the steps from another floor.
- Fixed: the overlay wrote "???" beside every door, chest and home point. Only unidentified ??? spots are labelled now; identified objects show their diamond.
- Added: an optional "Remapster" map version, sharper hand-drawn maps for 160 zones (map window and map overlay). Maps by the Remapster project, CC BY-SA 4.0.
- Fixed: ordinary monsters (Sand Lizard and 74 other names) showing as NMs. A name that is both an NM and a normal monster is no longer in the NM list.
- Removed 7 older names that both the server and BG Wiki list as ordinary monsters. Monster and object data refreshed from server v0.5.0.

## 1.2.0-test3 (test release)

Objects and data: the radar now knows what a thing IS from the server's own data, instead of guessing from its name. Generated from XI: Forever Offline server v0.4.16 (commit ed9ccbd), 2026-12-08.

### Added
- **Identification by server id.** `src/identdata.json` (made by `dev/build_ident.py` from every zone's `npcs.yaml` and NPC lua) maps zone id + target index to what the entity is. The feed's `i` is the target index (server id & 0xFFF) and the feed's `zone` is the zone, so the lookup is exact: home points, survival guides, ethereal junctions, waypoints, warp pads (`warp01` ...), teleporters, doors and gates (including the `_xxx` object scripts), chests, coffers, pyxides, crates and gathering spots are identified even when the game shows an internal name. Names only decide when an id is not in the table (instanced or dynamic entities, an older install without the file).
- Mini radar, big map and overlay draw identified objects with their own diamond: home point teal, survival guide green, ethereal junction purple, waypoint orange, warp pad and teleporter blue, chest gold, doors and other objects grey-yellow. The big map labels points (and chests and doors with Show IDs), the overlay uses the server's name for the object labels.
- ??? sorting: a ??? the server data says is an NM pop point or placeholder stays `???`; one that is a door, chest, warp pad or similar gets its real marker; one that is a quest or treasure object (not an NM) becomes a small dim diamond without a label. Where the server data cannot say (zones without NPC scripts) it stays `???` as before. New menu items (More display options): "Show all ??? as before" (`showAllUnknown`, default off) and "Mark home points, guides, warp pads" (`showPoints`, default on).
- Show IDs now also shows the server id for NPCs and objects (`#2 [17768450]`, the number npcs.yaml and the GM commands use). Hover tooltip and the target info panel show the id and what the server data says the thing is ("Warp pad  (server data)").
- `src/mobdata.json` (`dev/build_mobdata.py`): level range, respawn, NM, aggressive, links, sight and sound for every kind of monster of 248 zones, from the server's `mobs.yaml` and `ecosystems.yaml`. The mobdb addon's own file for a zone still comes first; the table fills in every monster that file lacks.
- Data refresh scripts, one per table plus `dev/refresh_all.py`: `build_ident.py`, `build_mobdata.py`, `build_nmlist.py`, `build_phdata.py`, `build_zones.py` (shared code in `dev/serverlib.py`; needs Python 3 and PyYAML; the server folder is the first argument or `XI_SERVER`). Each prints old / new / added / changed counts. `--check` reports without writing (where supported).

### Changed
- `NMList.txt`: 1681 NM names the server flags as notorious were added (1338 distinct names before, nothing removed, the 412 names the server does not flag by that spelling stay). A `NMList.txt` next to the exe still wins over the bundled one.
- `phdata.json`: 128 NMs added and 1 changed from the server's `-- Note: PH for` lines and `phList` tables; the 30 NMs the server no longer defines are kept (65 zones / 136 NMs before, 70 / 264 now).
- `mapdefs.json` zone names: 7 empty names filled from the server zone list. Existing names are kept (3 differ from the server's folder names and are only reported). Map pictures, rectangles and the AP Radar alias table come from the game client's files, not the server, and are unchanged.
- `hideObjects` also hides doors and gates the server data names, not only names that contain "door" or "gate".
- Removed "Rotate with facing" (menu and Ctrl+Alt+R): it only turned the removed round radar. The overlay keeps its own rotate setting.

### Not changed
- Nothing in an existing config.json breaks: the new settings default on load. An install without `identdata.json` or `mobdata.json` falls back to the old name rules.

## 1.2.0-test2 (not released on its own; included in test3)

- Fixed: mouse wheel zoom and map dragging froze the map (auto re-centre error).
- The round radar window is disabled; the map window is the radar. Its button and menu entries are gone.
- Auto re-centre after zooming or looking around (menu option, on by default).

## 1.2.0-test1 (test release)

Overlay radar: visible when locked, centred on you, and trigger rules. Everything is off or unchanged for the mini radar and the big map.

### Added
- Overlay rotates with your facing (Overlay settings > Overlay rotates with my facing, default on, `overlay.rotate`): like a normal radar, your facing is always the top; dots, the zone map, the range rings and the N marker turn around you as you turn. Compass letters E, S, W and tick marks ride the ring and stay upright, labels and the info box stay upright. Uses `me.yaw` (radians) from the feed. If a feed has no `me.yaw` the overlay stays north-up and shows a small note. The mini radar's own `rotate` key is unchanged.
- Overlay "Center on me" (default on): the overlay window is centred on the screen so the ring sits around the character in the middle of the game. Dragging it when unlocked remembers the offset; "Re-center now" clears it. Overlay settings > Size has square presets.
- Overlay "Follow the game window": finds the game window by title (`overlay.gameTitle`, default FINAL FANTASY XI) or by a `gameProcs` process name, reads its client area with one small PowerShell call every 4 seconds and centres on it. If the window or its position cannot be read the overlay centres on the screen and a red banner says so.
- Locked overlay is true click-through: mouse events are ignored (no forwarding), so you target and click everything underneath. A "LOCKED click-through (Ctrl+Alt+L)" badge shows while locked, switchable off (Overlay settings > LOCKED indicator).
- Visibility: ring width (1 to 12) and colour options (default 3 px yellow with an automatic dark or light halo), dark outline on every dot, shadow behind labels, an optional dark tint inside the ring (default Off), a centre cross, a brighter half-range ring. The ring and the LOCKED badge also draw while the game feed is not there yet.
- Minimal by default (config `overlay.extras`, marker `overlay.styleVer` 4): the overlay draws the monster and ??? dots, the zone name, the walk trail and a short re-center hint (only while unlocked and for a few seconds after locking). No ring, circles, cone, compass, info box, HP readout, LOCKED badge, tint, map, NPCs, players, party, NM highlight, labels, target line, grid, clock, coordinates or scale text. The migration applies this once to old configs and never overrides later choices; the dark tint (`overlay.background`) stays Off.
- Right-click menu > Overlay extras: presets 'Monsters, ???, zone name, trail, re-center hint' (default), 'Only monsters and ???' and 'All extras', plus one checkbox per extra (ring, second circle, range rings, cone, compass, info box, my HP readout, LOCKED badge, NPCs, players, party, NM highlight, labels, target line, grid, clock, coordinates, scale text, camping timers, markers, zone map). Also reachable while locked: Ctrl+Alt+U opens the full menu at the cursor, and the tray icon (now always present) has Lock, Overlay, Overlay extras, Re-center, Map window, Hunt and Full menu. The Mappy-style map window opens from the 'Map window' menu item or Ctrl+Alt+M and is unchanged.
- 'Show my HP in the info box' (`showMyHP`, default on in the map and radar windows) hides the HP percent of your own info line; on the overlay it is the extra 'My HP / MP / TP readout'.
- Trigger rules (Overlay settings > Triggers, and Hunt > Alerts tab): a watch line now has a type: monster name or family word (Goblin, #id, 0x code, /regex/), every ??? spot, every NM, or players (names optional, empty = any). Per line sound, on-screen label on/off. New global switch "Other players coming near" with a range (`alerts.pc`, `alerts.pcRange`) and "Label on the radar and overlay" (`alerts.overlayLabel`). Old rules keep working as name rules.
- Hotkey check: if Ctrl+Alt+L / O / M / H / R is already owned by another program, XI Radar shows a banner and a Windows notification naming it and adds a tray icon with Lock, Overlay, Re-center, Map, Hunt and Quit, so a locked overlay can always be unlocked.

- Overlay hides monsters on other floors (Overlay extras > 'Hide monsters on other floors', on by default): anything more than 8 yalms above or below you is hidden after a short fade over the next few yalms. Overlay settings > 'Other floors' offers 4, 8 (default), 12, 20 yalms or Off (`overlay.floorRange`). NMs and ??? are hidden on other floors too unless 'Show NMs and ??? on other floors' is ticked. Independent of the map windows' `hideFloors`. The feed's vertical axis is `z` (x and y are the ground plane the map uses); `overlay.floorAxis` can be set to `y` for a feed that swaps them.

- Monster names on the overlay (Overlay extras > 'Monster names next to the dots', on by default in the default preset, off in 'Only monsters and ???'): small outlined upright text next to each monster dot, coloured like its state (light red, amber for aggressive, orange when engaged, pink NM, hunted colour, yellow ???; ??? keep their ??? label). Long names are cut with an ellipsis. To keep it readable only the nearest N names are drawn (Overlay settings > Max monster names, default 12, `overlay.maxNames`); the target, NMs and ??? always keep theirs. 'Show level next to the name' is off by default. Names follow the dots, so monsters hidden by the other-floors filter lose their names too. Other labels (NPCs, players, casting, HP bars) stay under the 'Labels' extra, off. Old configs get the names turned on once (`overlay.styleVer` 5), later changes are kept.

- Separate locks: the overlay has its own click-through (`overlay.clickThrough`, default on, menu: Overlay click-through) and no longer follows the map's lock. The map, mini and big windows stay clickable and draggable whatever the overlay does, and the overlay never blocks clicks on them. Ctrl+Alt+L now switches the OVERLAY between click-through and 'Move overlay' mode (drag, resize, wheel = range; click-through returns after 15 s without activity or on the next Ctrl+Alt+L, with a short banner). Ctrl+Alt+Shift+L (or the Lock button) locks the map windows. The right-click menu, Ctrl+Alt+U and the tray keep working while the overlay is click-through; the tray has Overlay click-through, Move overlay, Overlay settings and Lock the map windows. Old configs are moved once to click-through on (`overlay.styleVer` 6). Also fixed a duplicate tray icon when a hotkey was taken.

- Your target on the overlay (extras 'Highlight my target' and 'Show target distance', both on by default and kept by every preset): the targeted monster, NPC or player gets a bold pulsing cyan ring with crosshair ticks, its name and distance always drawn (never decluttered away), an NPC or player target gets a dot even though NPCs and players are off, a target on another floor stays visible but fainter, and one beyond the ring shows as an arrow on the rim. The line from the centre only appears with the 'Target line' extra. Nothing is drawn when the feed has no target (`target` is the entity index, 0 = none) or the target has no position.
- Objects and points of interest (extra 'Objects and points of interest', on by default; sub-switches for gates and doors, treasure chests, home points / junctions / guides, and ??? placeholders): drawn as diamonds, gold for chests, teal for points, grey-yellow for doors, gates, lamps and other objects, big yellow with a glow for ???. Labels read '???' (the real name when the Labels extra is on) and obey 'Max monster names'. They respect the other-floors filter. The feed already lists every drawn named entity, so doors, chests and home points arrive as NPC entries and are told apart by name; unnamed or not-drawn ones never reach the feed. `feed/radarfeed.lua` now also publishes each entity's spawn flags as `sf` (optional, readers ignore it). The live xihelper plugin may need the same `sf` field if you want type-based matching later; the overlay does not need it today.
- Stronger markers on the overlay: large markers by default (about 40 percent bigger; Overlay settings > Marker size small / medium / large, `overlay.markerSize`), solid saturated dots with a 2 px dark outline, bigger ??? and object diamonds with a soft glow ring, bolder names (Overlay settings > Name text size, default 13 px, `overlay.textSize`), a more opaque trail, half-range ring and centre cross.
- Fixed the centre cross of the overlay's second circle being drawn (and a stray canvas restore popping the clip) when that extra was off.

### Fixed
- Solid pink (or other colour) fill over the whole overlay while unlocked: with the 'Info box' extra off, an unguarded fillRect over the whole window used whatever fill colour the previous frame left behind (for example the NM pink). The fill is now only drawn with the extra on, and every overlay frame resets the canvas state first.
- Overlay watchdog: the overlay window is recreated with the same bounds and lock state when its renderer dies, the GPU or utility process is lost, it becomes unresponsive, the display metrics change, or the PC resumes or unlocks. Every 4 seconds the background colour is re-applied, the window is repainted, and a hidden, not-on-top or displaced (when locked) window is repaired. Reset: right-click > Reset overlay, tray > Reset overlay, or Ctrl+Alt+K (Ctrl+Alt+R stays the rotate hotkey). Ctrl+Alt+O on always builds a fresh window. Overlay settings > Software rendering for the overlay (overlay.software, off by default, applies at the next start). Each recreate or repair is logged by reason only to %APPDATA%\xi-radar\overlay.log.

### Notes
- The mob data has no real "family" column, so family triggers are name word matches ("goblin" matches every Goblin ...). 
- Game window follow needs Windows and PowerShell. It was exercised against an ordinary window here, not against FFXI itself.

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
