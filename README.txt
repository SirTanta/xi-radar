XI RADAR
========

INSTALLING
1. Download XI-AP-Radar-<version>-full.zip from the Releases page and unzip it anywhere (not inside Program Files).
2. Download the map packs you want and unzip them INTO the same folder, so a maps folder sits next to XI AP Radar.exe:
     XI-AP-Radar-maps-main.zip         the main zone maps (needed)
     XI-AP-Radar-maps-native.zip       maps read from the game files (needed for zones the main pack lacks)
     XI-AP-Radar-maps-special-sets.zip optional alternative map versions (Limbus, Sacrarium, ships, labeled)
3. The feed folder holds radarfeed.lua, only for the older addon feed; the XI Helper plugin feed needs nothing.

A map radar for XI Forever Offline. It floats on top of the game and shows
your position on the zone map, your party, monsters, NPCs, NMs and ??? spots. It replaces AP Radar.

STARTING IT
1. Start the game as usual. The XI Helper plugin (xihelper, loaded by your Ashita startup
   script, no addon needed) writes the live data to:
   C:\FFXI Forever\XI Forever Offline\Ashita\addons\radarfeed\feed.json
   (In game, a line "[xihelper] ready" shows when the plugin is up.)
2. Double click XI AP Radar.exe in this folder (make a desktop shortcut to it if you like).
3. The game must run in Windowed or Borderless mode. Exclusive fullscreen hides anything on top.
   Start order does not matter. Before the game is up the radar says "Waiting for the game...".
   If the game stops sending (closed, zoning) it keeps the last picture and says "paused".

MOUSE (map window)
  Left drag     look around the map (when zoomed in)
  Mouse wheel   zoom in / out
  Title bar     move the window (or Shift + drag)
  Right click   menu: lock, show monsters / NPCs / names, size, opacity, overlay, open config folder, quit

SHORTCUTS (work while the game has focus)
  Ctrl+Alt+Shift+L  lock / unlock the map window. Locked = click-through, clicks go to the game.
  Ctrl+Alt+L        overlay move mode
  Ctrl+Alt+M        map window on / off
  Stuck locked? Start XI AP Radar.exe again: it unlocks the running radar.

LEGEND
  Blue arrow + cone   you and your facing
  Blue dot            party member        Green dot     other player
  Red dot             monster             Orange dot    monster in combat
  Pink dot + name     NM (from NMList.txt) Yellow diamond ??? spot
  Small yellow dot    NPC                 Teal dot      pet
  White ring          your current target

SETTINGS: config.json (in this folder, created on first run)
  Close XI AP Radar before editing it by hand. Windows paths need double backslashes.
  "feed"  where radarfeed writes feed.json
  "maps"  folder with the zone map PNGs (AP Radar map set, named like 64_0.png)
  "big"   map window position and size
  "locked", "opacity", "showNPC", "showMobs", "showNames"
  Delete config.json to go back to defaults.

IF YOUR INSTALL MOVES
  Edit "feed" and "maps" in config.json, for example:
    "feed": "D:\\Games\\XI Forever Offline\\Ashita\\addons\\radarfeed\\feed.json",
    "maps": "D:\\Games\\XI Forever Offline\\Ashita\\addons\\radarplus\\maps",
  The XI AP Radar folder itself can live anywhere.

NM LIST
  A NMList.txt placed in this folder (one name per line) replaces the built in list.

The previews folder holds test renders made while building it. Safe to ignore or delete.

AP RADAR FEATURES (added 2026-11-18)
  Hunt window (Ctrl+Alt+H, or the Hunt button) now has two more tabs:
    ToD      camping mode. When an NM or a hunted monster dies, a green marker stays where it fell with
             the time left to respawn (or the time since it died). Per zone, kept for 24 hours.
    Display  every show/hide switch, dot size, and AP Radar style filters for monsters, NPCs and players
             (show only / hide; words, #spawn numbers, 0x codes, /regex/). Hunted monsters are never hidden.
  Right click > More display options: other players, party only, IDs on labels, rings for aggressive and
  linking monsters, approximate aggro ranges, camping mode.
  Hunting an NM lights up its placeholders with their spawn numbers (phdata.json, rebuilt with dev\build_ph.py).
  Zoom is remembered per zone.

MAPPY STYLE MAP + AP RADAR 3 FEATURES (added 2026-11-20, notes in MAPPY_AND_AP_IMPORT_NOTES.md)
  Big map (Ctrl+Alt+M)
    Left drag      look around (stops following you)      Shift + drag or title bar   move the window
    Mouse wheel    zoom toward the mouse (1x to 6x)       Double click / Home / Space back on you (follow)
    + - 0          zoom in / out / reset                  F follow on/off, M zone list, Esc close a panel
    Follow button  follow you on/off. Re-centre button shows while you look around.
    Maps button    every zone and floor, search by name or number, recent zones. Click a floor to view it.
    Footer         your grid square (H-7) and X Y Z, the point under the mouse, flag and nearest marker.
    Pan, zoom and follow are remembered per floor.
  Right click (any radar window)
    Set flag here / Recent flags / Clear flag      red flag, arrow + distance when it is off the edge
    Add marker here, Mark camp spot here, Add marker at my position, edit / remove / flag a marker
      (markers.json next to config.json, per zone and floor, 8 icons, 8 colours)
    Map version for this zone   AP Radar 3 sets: labeled / unlabeled Dynamis, Sea, Sky; Temenos North/East/
      West/Central; Sacrarium maze variants; original ship maps; simple Abyssea; Native game maps.
      "Use native game maps in every zone that has them" switches all zones to the game's own maps.
    Map options    movement trail, FFXI grid, sharp or smooth zoom, visible range ring, fade when the mouse
                   is away, map legend (AP Radar)
    Overlay radar (Ctrl+Alt+O) + Overlay settings   see-through radar drawn over the game, no frame.
    Overlay (1.2)   Click-through by default (clicks go to the game). Ctrl+Alt+L = Move overlay mode for 15 s (drag, wheel = range), again = back to click-through. Ctrl+Alt+Shift+L locks the map windows.
                    Overlay extras (right-click; Ctrl+Alt+U or the tray icon while locked): by default monster and ??? dots with their names, zone name, trail and re-center hint; every other part is a checkbox. Your target gets a bold cyan ring with its name and distance; doors, gates, chests and home points show as small diamonds (Overlay extras). Monsters more than 8 yalms above or below you are hidden (Overlay settings > Other floors). Overlay settings: Overlay rotates with my facing (needs me.yaw in feed.json), Center on me (ring around your character, screen centre), Follow the game window,
                    ring width and colour, dot outlines, label shadow, Triggers (??? spots, NMs, hunted, players near, labels,
                    flash, mute). Names and families of monsters: Hunt window, Alerts tab, Watch list type.
                    If a hotkey is taken by another program a banner says so and a tray icon gives Lock and Overlay.
      Unlocked: drag = move, corner = size, wheel = range. Ctrl+Alt+L locks it (click-through).
    Hide radar windows when FFXI is not the active window   (process names: "gameProcs" in config.json)
    Spawn alerts   on/off, mute, watch current target, settings
  Hunt window (Ctrl+Alt+H) > Alerts tab
    Alerts for NMs, hunted monsters, placeholders of hunted NMs, ??? spots and your own watch list
    (words, #spawn numbers, 0x codes, /regex/), sound per line, volume, test, quiet hours, flash, Windows
    toast, repeat. Spawn log with times (spawnlog.json). Camping: alert when a ToD timer is due.
  Legend additions: violet dot = alliance member, "casting X" / "using X" under monsters, red flag = your
    flag, coloured icons = your markers, light blue line = your trail.
  Maps: XI AP Radar\maps holds its own copy of every map (used when a picture is not in the "maps" folder),
    maps\sets = AP Radar map versions, maps\native = maps taken from the game's DATs (dev\native_maps.py).

VERSION 1.2.0-test4. Marks: right-click a monster, or Ctrl+Alt+T on your target. Map packs: right-click, Map pack
(all zones). The radar offers newer releases itself and installs them after you close it.
Earlier: 1.1.0 (server feed; 1.0.0 was 2026-11-21, notes in CHANGELOG.md and AP_RADAR3_PARITY.md)
  All of this is in the right click menu of any radar window unless it says otherwise.
  Needs radarfeed 1.1 (feed\radarfeed.lua in the source repo, Ashita\addons\radarfeed\ in the game) for: job / MP / TP,
  "hide target info while engaged", lamp state. With the old addon those switch themselves off, nothing breaks.
  Info panel and objects
    Target and player info panel   box on the map and overlay: job / HP / MP / TP, target level, HP, distance,
                                   NM, aggro / link / sight / sound, respawn.
    Hide target info while engaged, Hide objects and doors, Keep lamps and show lit / unlit (Nyzul Isle).
  Custom ranges     ranges.json (next to config.json) is a table of rings: name, yalms, colour. Tick the ones you
                    want (Melee, Spell range, Ranged attack, Songs...). "Edit the range table" opens it, "Reload" applies it.
  Edit NM list...   one name per line, Find, Sort, Add target, Save. Writes NMList.txt next to config.json.
                    "Use built-in list" deletes your file again.
  Settings profiles Save current settings as..., then Load / Overwrite / Delete from the same menu. Files are in
                    the profiles folder next to config.json (a copy of config.json without camp timers and zoom memory).
  Refresh, smoothing and text   feed read every 50 to 500 ms, redraw 15 / 30 / 60 per second, smooth movement between
                    updates (off by default, adds up to one update of lag), text quality.
  Alert popup (toast) stays 3 to 30 seconds (Hunt > Alerts has a free 1 to 60 box). Banner and Windows notification.
  Hide radar windows from Alt-Tab   all radar windows become tool windows (no Alt-Tab entry, no taskbar button).
  Vana'diel clock and zone timer    top right of every window: Vana'diel time and day, day / night, time in this zone.
  Camped monster colour   seven colours here, any colour in Hunt > Display.
  Hunt window > Display has all the new switches too.
  Server feed (omniscient)   needs the server module server-feedadar_feed.lua on the game server (see server-feedREADME.md).
                    With the module on and this ticked: spawn alerts for monsters that pop anywhere in your zone (not only in range),
                    exact time of death and respawn timers from the server (Hunt > Timers shows "server"), placeholders of a hunted NM
                    zone-wide. Out of range monsters are drawn fainter. Off by default. Server feed options: what to use, which file.
  Command line: "XI AP Radar.exe" --app-version prints the version. --data-dir=<folder> keeps config and lists elsewhere.

CREDITS
FINAL FANTASY XI and its map artwork are (c) SQUARE ENIX CO., LTD.
AP Radar was written by Apnea. XI AP Radar is a fan project, not affiliated with Apnea or Square Enix.
