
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
  Maps: XI AP Radar\maps holds its own copy of every map (used when a picture is not in the "maps" folder),
    maps\sets = AP Radar map versions, maps\native = maps taken from the game's DATs (dev\native_maps.py).
