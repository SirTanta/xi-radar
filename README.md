# XI AP Radar

**Apnea's old AP Radar, rebuilt for 2026 to 2027.** A radar and map for FFXI on XI Forever Offline. It keeps what made AP Radar useful (live monster dots, NMs, ??? spots, a hunt list, camping timers) and adds a see-through overlay that sits right on the game, a Mappy-style big map, and a live feed that works with the current server.

XI AP Radar is a fan project built on the ideas of AP Radar. It is not made by or affiliated with Apnea or Square Enix.

## Screenshots

The overlay on the game, marking your target in a fight:

![XI AP Radar overlay over a party fight, with the target highlighted](docs/images/overlay.webp)

| Map window | Hunt window |
|---|---|
| ![Big map of Eastern Altepa Desert with monsters, NMs and walk trail](docs/images/map.webp) | ![Hunt window listing monsters in Rolanberry Fields](docs/images/hunt.png) |

## Install

1. Download `XI-AP-Radar-1.2.0-test4-full.zip` from [Releases](https://github.com/SirTanta/xi-radar/releases) and unzip it somewhere (not inside Program Files).
2. Download the map packs you want from the same release and unzip them **into the same folder**, so a `maps` folder sits next to `XI AP Radar.exe`:
   - `XI-AP-Radar-maps-main.zip` (the main zone maps)
   - `XI-AP-Radar-maps-native.zip` (maps read from the game files)
   - `XI-AP-Radar-maps-remapster.zip` (optional: sharper hand-drawn maps; turn on with right-click, Map version)
   - `XI-AP-Radar-maps-special-sets.zip` (optional: Limbus, Sacrarium, ship and labeled versions)
3. Start the game in Windowed or Borderless mode (exclusive fullscreen hides anything on top), then double-click **XI AP Radar.exe**.

The live data comes from the XI Helper plugin that your Ashita startup script loads. There is nothing else to install. Every shortcut and setting is in [README.txt](README.txt).

**Main shortcuts:** Ctrl+Alt+Shift+L lock or unlock the map, Ctrl+Alt+L move the overlay, Ctrl+Alt+M map window, Ctrl+Alt+H hunt window, Ctrl+Alt+O overlay on or off, Ctrl+Alt+K reset the overlay.

## Everything it has

### Overlay radar (new in 1.2)
- See-through, frameless layer drawn over the game, centered on your character and turning with your facing
- Click-through by default, so clicks go to the game; a Move mode lets you drag it and change the range, and the big map stays clickable
- Shows only monsters and ??? by default, plus the zone name, a short walk trail of where you just came from and a re-center hint; every other part is a toggle
- Monster names next to the dots, coloured by state
- Your target gets a bold pulsing highlight
- Doors, gates and objects (like the Priming Gate) shown as ??? diamonds; chests, points and lamps have their own colours
- Monsters on other floors are hidden
- Large, bold markers; ring width and colour, dot outlines and label shadow are adjustable
- Presets for what to show, tray icon and menu, a Reset overlay key, and a banner when another program owns a hotkey
- Hides when the game is not the active window (optional)

### Big map
- Mappy-style: drag to look around, wheel to zoom toward the mouse (1x to 6x), follow you with one key, per-floor memory of pan and zoom
- Zone and floor browser with search by name or number, and recent zones
- Grid squares (like H-7), your X Y Z, the point under the mouse, and your HP, MP and TP in the status bar
- Flags with distance and arrow, and your own markers (8 icons, 8 colours) per zone and floor
- Camp spots, movement trail, FFXI grid, visible range ring, map legend
- Colour per state (in combat, NM, hunted, camped), a ring on your current target, and the Vana'diel clock

### Hunting and camping
- Hunt window: click a name to hunt every spawn of it, or just one spawn number
- NM list with an in-app editor (find, sort, add your target), placeholders of hunted NMs lit up with their spawn numbers
- Camping mode: a marker where an NM or hunted monster died, with the respawn time
- AP Radar style filters: show only or hide by name, spawn number, 0x code or regex; hunted monsters are never hidden
- Aggro, link, sight and sound rings and approximate aggro ranges

### Alerts
- Spawn alerts for NMs, hunted monsters, placeholders, ??? spots and your own watch list (names, families, #spawn numbers, 0x codes, regex)
- Sound per line, volume, quiet hours, screen flash, banner, Windows notification, repeat, mute
- Spawn log with times, and an alert when a camping timer is due

### Info and tools
- Target and player info panel: job, HP, MP, TP, target level, HP, distance, NM, aggro, respawn
- Hide target info while engaged, hide objects and doors, Nyzul Isle lamp tracking
- Custom range rings (melee, spell range, ranged, songs and more) from an editable table
- Settings profiles: save, load, overwrite, delete
- Refresh and smoothing options, hide from Alt-Tab, Windows and PowerShell game-window follow

### Maps
- Over 700 zone and floor maps, 833 native maps read from the game files, and alternative versions (labeled and unlabeled Dynamis, Sea and Sky, Temenos, Sacrarium, ships, Abyssea)
- Maps come in separate downloads so you only get what you want

### Server feed (optional)
- A server module (`server-feed/`, read only, off by default) writes every monster in your zone, not just those in range
- Gives spawn alerts anywhere in the zone, exact time of death and respawn timers from the server, and zone-wide placeholders

## Map packs

Right-click the map, **Map pack (all zones)**: Standard, Native game maps, or Remapster. Zones that a pack does not cover keep the standard map, and any single zone can still be set on its own under **Map version for this zone**. Packs you have not downloaded are greyed out.

## Marking monsters

To keep track of which ones you are killing, right-click a monster on the map and choose **Mark**, or target it in game and press **Ctrl+Alt+T**. It gets a numbered white ring on the map and the overlay, also after it respawns. The same action removes the mark.

## Updates

The radar checks GitHub for a newer release a few seconds after it starts. It asks before downloading, checks the file against the release's SHA-256, and installs it after you close the radar, keeping the old one as `resources\app.asar.bak`. Right-click for **Check for updates**, or to turn the startup check off. This updates the radar itself; map packs still come from the zips.

## This is a test release

Version 1.2.0-test4. Please report problems as [issues](https://github.com/SirTanta/xi-radar/issues), and say what you were doing and which zone you were in.

## Credits

The optional Remapster maps are by the [Remapster project](https://github.com/AkadenTK/remapster_maps), shared under CC BY-SA 4.0.

FINAL FANTASY XI and its map artwork are (c) SQUARE ENIX CO., LTD.

AP Radar was written by Apnea. XI AP Radar began as a replacement for AP Radar 3 and keeps its spirit and many of its features. The map pictures in the map packs come from AP Radar's map set and from the game's own files, and belong to their original authors. NM data and calibrations were imported from AP Radar 3. See [MAPPY_AND_AP_IMPORT_NOTES.md](MAPPY_AND_AP_IMPORT_NOTES.md) and [AP_RADAR3_PARITY.md](AP_RADAR3_PARITY.md).

## For developers

- `src/` app source (packed into `app.asar`): `main.js`, `renderer.js`, `lib.js` (pure helpers, unit tested), the windows, `mapdefs.json`, `NMList.txt`, `phdata.json`
- `test/` unit tests (`npm test`); `scripts/build.js` packs `src/` into `dist/app.asar` (attach it to every release under that name, or the updater will not see the release); `scripts/smoke.js` runs the packed app against a sample feed
- `dev/` map import tools; `server-feed/` the server module; `feed/radarfeed.lua` the older Ashita addon feed
- Build: `npm install && npm run build`. Release steps: [docs/RELEASE.md](docs/RELEASE.md). Change history: [CHANGELOG.md](CHANGELOG.md).
