# AP Radar 3 parity matrix for XI Radar

Sources read: ChangeLog.txt, Settings/MappedSettings.xml and OverlaySettings.xml, Data/ (CampedMobs.dat, WatchList.dat, ApRadarDB.sdf header), Themes/, NMList.txt, ApRadar3.xml, UI strings from ApRadar3.exe / RadarControls.dll / DataLibrary.dll (strings only, nothing run or decompiled). 2026-11-20.

Totals (1.0.0): 45 done, 3 partial, 2 not possible without more game data, 10 skipped. (0.9 build: 34 done, 10 partial, 4 not possible, 12 skipped.)

| Feature (AP Radar 3) | XI Radar before | Now | How it works in XI Radar | Status |
|---|---|---|---|---|
| Mapped radar (zone map with dots) | yes | yes | Big map window (Ctrl+Alt+M), round/rect mini radar | done |
| Overlay radar (see-through, over the game) | no (mini radar only, framed) | yes | Ctrl+Alt+O. Frameless, transparent, never takes focus, click-through when locked, opacity, range (wheel), size/position (drag, corner), optional faint map and dark backing, camping timers and target line on it | done |
| Click Through | yes (Lock) | yes | Ctrl+Alt+L locks all radar windows incl. overlay; mouse moves still forwarded for hover fade | done |
| Stay On Top | yes | yes | all radar windows are always on top | done |
| Disable topmost / hide when FFXI not focused | no | yes | Right click > Hide radar windows when FFXI is not the active window (PowerShell foreground watcher, process names in config gameProcs) | done (untested live) |
| Transparency / map opacity | yes | yes | radar opacity, map opacity (Ctrl+wheel), overlay opacity, fade when mouse away | done |
| Zoom, Page Up/Down, Home reset | wheel | yes | wheel zooms at the cursor, + / - / 0 keys, Home/Space/double click re-centre, zoom kept per floor | done |
| Rotate with facing | yes | yes | Overlay only (Overlay settings) | done |
| Compass | yes | yes | N/E/S/W on mini, N on big and overlay | done |
| Show Position / Map Coordinates | XYZ | yes | XYZ plus FFXI grid square (H-7) for you and for the mouse cursor | done |
| Show my pointer (facing cone) | yes | yes |  | done |
| Show PC / PC names / colours | yes | yes | green dots, names toggle | done |
| Party members / Allies (alliance) | party only | yes | party blue, alliance violet (kind 'a' was drawn as an NPC before) | done |
| Party Members Only | yes | yes |  | done |
| Show NPC / NPC names | yes | yes |  | done |
| Show Mobs, HP bars | yes | yes |  | done |
| Show ID | yes | yes |  | done |
| Show Distance | yes | yes |  | done |
| Draw line to target, Always show target, target highlight | yes | yes |  | done |
| Target info panel | line | yes | Box on the map and overlay (footer line on the round radar): your job / HP / MP / TP and engaged flag, target name, level range, HP, distance, NM, aggro / link / sight / sound, respawn. Level and flags come from the mobdb data files; they have no monster family, so no family line | done (needs radarfeed 1.1 for job / MP / TP; family not in the data) |
| Hide target info in combat | no | yes | Option "Hide the target info panel while you are engaged" uses me.s from radarfeed 1.1. With an older addon me.s is unknown and nothing is hidden | done (radarfeed 1.1) |
| Hide mobs on other floors | yes | yes |  | done |
| Hide objects and doors | no | yes | Option hides NPC entities whose name is a door, gate, lamp, elevator, lift, portal, switch, lever, mechanism, torch, brazier, barrel or crate (lamps stay while lamp tracking is on). Name based: unnamed objects are not in the feed anyway | done (name based) |
| NM list (NMList.txt), NM colour | yes | yes | AP Radar 3 NMList.txt is byte-identical to XI Radar's bundled list (merged: nothing new) | done |
| Edit NM List | file | yes | Right click > Edit NM list (or Hunt > Display): one name per line, find, sort, add current target, Save writes NMList.txt next to config.json, Use built-in list deletes it. Radar and Hunt window pick the change up at once | done |
| Filters (PC / NPC / mob, regex, IDs, 0x) | yes | yes | Hunt window > Display | done |
| Aggro / Link / Sight / Sound detection marks | yes | yes | from mobdb data files | done |
| Custom Ranges (visible range, spell range, JA range) | no | yes | ranges.json next to config.json is an editable table of named rings (Melee, Spell range, Job ability range, Ranged attack, Songs, Cure, Sneak...). Switch any number on in the right click menu; rings draw on the radar, map and overlay with their name. Radii are approximate defaults, edit them | done (static rings, not picked automatically from the spell being cast) |
| Show spell / Show job ability (casting) | no (feed had it, unused) | yes | 'casting X' / 'using X' under monsters from feed.cast; toggles in More display options | done |
| Camping mode, camped mobs, ToD | yes | yes | green ToD markers with countdown, Hunt > ToD tab (ToD browser), timers on overlay, camp spot markers, respawn-due alert | done |
| Start in camping mode | persisted | yes | setting is saved | done |
| Camped colour setting | no | yes | Right click > Camped monster colour (7 colours) or the colour box in Hunt > Display; the respawn-due colour is derived from it | done |
| Spawn alerts / Spawn Alert List / Global Watch List | hunt beep only | yes | Hunt > Alerts: NM, hunted, placeholder, ??? and watch-list rules (words, #id, 0x, /regex/); appear / pop (dead to alive) / back in range | done |
| Alert sound, Play alert on spawn | system beep | yes | 6 built-in sounds, per-rule sound, volume, test button, mute, quiet hours | done |
| Toast popup, suppress toast, toast timeout | no | yes | In-app banner and optional Windows notification; both stay for the toast timeout (1 to 60 s, default 8) set in Hunt > Alerts or the right click menu. The Windows toast is closed by the app after that time | done |
| Flash window on alert | border flash | yes | edge flash on every radar window | done |
| Show tracker after spawn (Mob Tracker arrow) | hunt arrows | yes | hunted monsters off the edge get an arrow + distance; flag arrow | done |
| Enable out of range spawn detection | no | no | needs the server's/client's full entity table, not only the ones in view | not possible without memory reading (feed: all zone entities, not just rendered ones) |
| Spawn log | no | yes | spawnlog.json, shown in Hunt > Alerts | done |
| Map versions (labeled Dynamis/Sea/Sky, Limbus chambers, Sacrarium maze, ship, simple Abyssea) | no | yes | right click > Map version for this zone | done |
| Map legend | no | yes | Map options > Map legend (AP Radar) | done |
| Map packs / map updater / Check for map updates | no | no | maps bundled in XI Radar\maps; no internet | skipped (offline) |
| Map.ini line generator / Ini viewer / Fix ini | no | no | calibrations live in mapdefs.json | skipped (developer tool) |
| Native game maps | no | yes | 779 maps from the game DATs, per-zone switch or 'everywhere' | done (beyond AP) |
| Zone timer / Clock | no | yes | Option "Vana'diel clock and zone timer": Vana'diel time, day of the week (element colour), day / night, and the time spent in the current zone, on the radar, map and overlay. Zone time comes from the feed (zone change time kept by the app). Moon phase is not shown | done (Vana'diel formulas not compared with the live game clock) |
| Pedometer / VNM tracker | no | no | Voidwatch/VNM pedometer needs game memory | not possible without memory reading |
| Nyzul Isle lamps | no | partial | radarfeed 1.1 writes e[].anim and e[].flags. Entities named "lamp" are drawn grey until their animation changes from the value first seen in the zone, then yellow, with a lit / total count on the map title. The feed cannot say which animation value means lit, so this is unverified against the real Nyzul Isle | partial (needs a live check) |
| Linked radars (multi-box) | no | no |  | skipped (single character offline) |
| Select process (several FFXI windows) | no | no | feed path in config.json | partial |
| Database browser (mobs, drops, items, recipes, synth, weaknesses) | hunt list | partial | Hunt window lists zone mobs with level/respawn/NM/PH; AP's ApRadarDB.sdf (SQL CE, 57 MB) not read | partial (sdf not imported) |
| Dat item browser / scan dats for new mobs | no | no |  | skipped |
| FFXIAH price check (/check) | no | no | needs internet | skipped by Jon (online) |
| ApRadar chat / remote chat server | no | no | online service | skipped by Jon (online) |
| RSS news | no | no | online | skipped by Jon (online) |
| Auto updater | no | no | deploy is app.asar.new + Start XI Radar.bat | skipped by Jon |
| Themes / ApBar (docked bar, auto hide) | fixed theme | no | XI Radar has its own title bars | skipped by Jon (themed bar) |
| Save / load settings files | config.json | yes | Right click > Settings profiles: save the current settings under a name (profiles\NAME.json next to config.json), load, overwrite, delete. Loading applies at once (windows move, overlay and round radar open or close). Camp timers, seen codes, flag and zoom memory stay as they are | done |
| Refresh rate, smoothing, text rendering quality | fixed | yes | Right click > Refresh, smoothing and text: feed read every 50 / 100 / 200 / 500 ms, redraw cap 15 / 30 / 60 per second, smooth movement between feed updates (adds up to one update of lag, off by default), text quality low / normal / high | done |
| Hide from Alt-Tab | no | yes | Option makes every radar window (map, round radar, overlay, hunt, NM editor, legend) a tool window: no Alt-Tab entry, no taskbar button. Windows are rebuilt when it is switched | done (confirm in Alt-Tab on your machine) |
| Debug viewer / memlocs / offsets | no | no |  | skipped (not needed: feed) |

## Feed fields (radarfeed 1.1)

radarfeed.lua 1.1 (feed/radarfeed.lua in the repo, Ashita\addons\radarfeed\ in the game) writes:

- me: i, n, x, y, z, yaw, hp, and new `s` (own status, 1 = engaged), `tp`, `mp`, `job`, `lvl`, `sj`, `slvl`
- e[]: i, n, k, x, y, z, hp, s, and new `anim` (entity animation), `flags` (render flags)
- target, cast[] as before

Backward compatible both ways: an older addon simply leaves the new fields out (the app reads them as unknown and turns the matching features off), and an older XI Radar ignores the extra fields. Copy feed/radarfeed.lua over the game's copy and `/addon reload radarfeed` to get them; the addon itself was NOT changed in the game folder by this work.

## Still not possible

- Out of range spawn detection: the client only knows entities it has been sent, and the feed lists only the rendered ones. Writing the rest into a `far[]` would not give true out-of-range detection.
- Pedometer / VNM tracker: needs the Voidwatch / Abyssea locator packets (not a small change).
- Nyzul lamps are partial for the reason above.

## Skipped on purpose

Online features (map updater, FFXIAH, chat, RSS, updater), themes / ApBar, linked radars, dat browsers, debug tools, map ini tools. The Database browser stays partial because ApRadarDB.sdf cannot be read offline, see docs/APRADARDB.md.
