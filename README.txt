XI RADAR
========
An FFXIV style round minimap for XI Forever Offline. It floats on top of the game and shows
your position on the zone map, your party, monsters, NPCs, NMs and ??? spots. It replaces AP Radar.

STARTING IT
1. Start the game as usual. The XI Helper plugin (xihelper, loaded by your Ashita startup
   script, no addon needed) writes the live data to:
   C:\FFXI Forever\XI Forever Offline\Ashita\addons\radarfeed\feed.json
   (In game, a line "[xihelper] ready" shows when the plugin is up.)
2. Double click "Start XI Radar.bat" (or XI Radar.exe) in this folder.
3. The game must run in Windowed or Borderless mode. Exclusive fullscreen hides anything on top.
   Start order does not matter. Before the game is up the radar says "Waiting for the game...".
   If the game stops sending (closed, zoning) it keeps the last picture and says "paused".

MOUSE (mini radar)
  Left drag     move the radar
  Mouse wheel   zoom in / out
  Right click   menu: lock, rotate, show monsters / NPCs / names, zoom, size, opacity,
                big map window, open config folder, quit

SHORTCUTS (work while the game has focus)
  Ctrl+Alt+L    lock / unlock. Locked = click-through, clicks go to the game.
  Ctrl+Alt+R    rotate with facing on / off (off = north up)
  Ctrl+Alt+M    big zone map window on / off
  Stuck locked? Run "Start XI Radar.bat" again: it unlocks the running radar.

LEGEND
  Blue arrow + cone   you and your facing
  Blue dot            party member        Green dot     other player
  Red dot             monster             Orange dot    monster in combat
  Pink dot + name     NM (from NMList.txt) Yellow diamond ??? spot
  Small yellow dot    NPC                 Teal dot      pet
  White ring          your current target

SETTINGS: config.json (in this folder, created on first run)
  Close XI Radar before editing it by hand. Windows paths need double backslashes.
  "feed"  where radarfeed writes feed.json
  "maps"  folder with the zone map PNGs (AP Radar map set, named like 64_0.png)
  "mini"  radar position and size, "big" map window position and size
  "zoom", "rotate", "locked", "opacity", "showNPC", "showMobs", "showNames"
  Delete config.json to go back to defaults.

IF YOUR INSTALL MOVES
  Edit "feed" and "maps" in config.json, for example:
    "feed": "D:\\Games\\XI Forever Offline\\Ashita\\addons\\radarfeed\\feed.json",
    "maps": "D:\\Games\\XI Forever Offline\\Ashita\\addons\\radarplus\\maps",
  The XI Radar folder itself can live anywhere.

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
      Unlocked: drag = move, corner = size, wheel = range. Ctrl+Alt+L locks it (click-through).
    Hide radar windows when FFXI is not the active window   (process names: "gameProcs" in config.json)
    Spawn alerts   on/off, mute, watch current target, settings
  Hunt window (Ctrl+Alt+H) > Alerts tab
    Alerts for NMs, hunted monsters, placeholders of hunted NMs, ??? spots and your own watch list
    (words, #spawn numbers, 0x codes, /regex/), sound per line, volume, test, quiet hours, flash, Windows
    toast, repeat. Spawn log with times (spawnlog.json). Camping: alert when a ToD timer is due.
  Legend additions: violet dot = alliance member, "casting X" / "using X" under monsters, red flag = your
    flag, coloured icons = your markers, light blue line = your trail.
  Maps: XI Radar\maps holds its own copy of every map (used when a picture is not in the "maps" folder),
    maps\sets = AP Radar map versions, maps\native = maps taken from the game's DATs (dev\native_maps.py).
