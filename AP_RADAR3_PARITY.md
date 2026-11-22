# AP Radar 3 parity matrix for XI Radar

Sources read: ChangeLog.txt, Settings/MappedSettings.xml and OverlaySettings.xml, Data/ (CampedMobs.dat, WatchList.dat, ApRadarDB.sdf header), Themes/, NMList.txt, ApRadar3.xml, UI strings from ApRadar3.exe / RadarControls.dll / DataLibrary.dll (strings only, nothing run or decompiled). 2026-11-20.

Totals: 34 done, 10 partial, 4 not possible without more feed data, 12 skipped.

| Feature (AP Radar 3) | XI Radar before | Now | How it works in XI Radar | Status |
|---|---|---|---|---|
| Mapped radar (zone map with dots) | yes | yes | Big map window (Ctrl+Alt+M), round/rect mini radar | done |
| Overlay radar (see-through, over the game) | no (mini radar only, framed) | yes | Ctrl+Alt+O. Frameless, transparent, never takes focus, click-through when locked, opacity, range (wheel), size/position (drag, corner), optional faint map and dark backing, camping timers and target line on it | done |
| Click Through | yes (Lock) | yes | Ctrl+Alt+L locks all radar windows incl. overlay; mouse moves still forwarded for hover fade | done |
| Stay On Top | yes | yes | all radar windows are always on top | done |
| Disable topmost / hide when FFXI not focused | no | yes | Right click > Hide radar windows when FFXI is not the active window (PowerShell foreground watcher, process names in config gameProcs) | done (untested live) |
| Transparency / map opacity | yes | yes | radar opacity, map opacity (Ctrl+wheel), overlay opacity, fade when mouse away | done |
| Zoom, Page Up/Down, Home reset | wheel | yes | wheel zooms at the cursor, + / - / 0 keys, Home/Space/double click re-centre, zoom kept per floor | done |
| Rotate with facing | yes | yes | Ctrl+Alt+R | done |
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
| Target info panel | line | yes | target name, HP, distance under the radar and on the overlay | partial (no level/family panel) |
| Hide target info in combat | no | no | feed has no own engaged status | not possible without feed field me.s (status) |
| Hide mobs on other floors | yes | yes |  | done |
| Hide objects and doors | no | no | feed only lists named entities; doors are unnamed so mostly absent already | partial |
| NM list (NMList.txt), NM colour | yes | yes | AP Radar 3 NMList.txt is byte-identical to XI Radar's bundled list (merged: nothing new) | done |
| Edit NM List | file | file | NMList.txt next to the exe overrides the built-in one | partial (no in-app editor) |
| Filters (PC / NPC / mob, regex, IDs, 0x) | yes | yes | Hunt window > Display | done |
| Aggro / Link / Sight / Sound detection marks | yes | yes | from mobdb data files | done |
| Custom Ranges (visible range, spell range, JA range) | no | partial | visible range ring 25/50/75 y; no per-spell ranges | partial |
| Show spell / Show job ability (casting) | no (feed had it, unused) | yes | 'casting X' / 'using X' under monsters from feed.cast; toggles in More display options | done |
| Camping mode, camped mobs, ToD | yes | yes | green ToD markers with countdown, Hunt > ToD tab (ToD browser), timers on overlay, camp spot markers, respawn-due alert | done |
| Start in camping mode | persisted | yes | setting is saved | done |
| Camped colour setting | no | no | fixed green | skipped (cosmetic) |
| Spawn alerts / Spawn Alert List / Global Watch List | hunt beep only | yes | Hunt > Alerts: NM, hunted, placeholder, ??? and watch-list rules (words, #id, 0x, /regex/); appear / pop (dead to alive) / back in range | done |
| Alert sound, Play alert on spawn | system beep | yes | 6 built-in sounds, per-rule sound, volume, test button, mute, quiet hours | done |
| Toast popup, suppress toast, toast timeout | no | yes | optional Windows notification; Windows decides the timeout | partial (no custom timeout) |
| Flash window on alert | border flash | yes | edge flash on every radar window | done |
| Show tracker after spawn (Mob Tracker arrow) | hunt arrows | yes | hunted monsters off the edge get an arrow + distance; flag arrow | done |
| Enable out of range spawn detection | no | no | needs the server's/client's full entity table, not only the ones in view | not possible without memory reading (feed: all zone entities, not just rendered ones) |
| Spawn log | no | yes | spawnlog.json, shown in Hunt > Alerts | done |
| Map versions (labeled Dynamis/Sea/Sky, Limbus chambers, Sacrarium maze, ship, simple Abyssea) | no | yes | right click > Map version for this zone | done |
| Map legend | no | yes | Map options > Map legend (AP Radar) | done |
| Map packs / map updater / Check for map updates | no | no | maps bundled in XI Radar\maps; no internet | skipped (offline) |
| Map.ini line generator / Ini viewer / Fix ini | no | no | calibrations live in mapdefs.json | skipped (developer tool) |
| Native game maps | no | yes | 779 maps from the game DATs, per-zone switch or 'everywhere' | done (beyond AP) |
| Zone timer / Clock | no | no |  | skipped (not built this pass) |
| Pedometer / VNM tracker | no | no | Voidwatch/VNM pedometer needs game memory | not possible without memory reading |
| Nyzul Isle lamps | no | no | lamp entity state not in feed | not possible without feed field (entity animation/state) |
| Linked radars (multi-box) | no | no |  | skipped (single character offline) |
| Select process (several FFXI windows) | no | no | feed path in config.json | partial |
| Database browser (mobs, drops, items, recipes, synth, weaknesses) | hunt list | partial | Hunt window lists zone mobs with level/respawn/NM/PH; AP's ApRadarDB.sdf (SQL CE, 57 MB) not read | partial (sdf not imported) |
| Dat item browser / scan dats for new mobs | no | no |  | skipped |
| FFXIAH price check (/check) | no | no | needs internet | skipped by Jon (online) |
| ApRadar chat / remote chat server | no | no | online service | skipped by Jon (online) |
| RSS news | no | no | online | skipped by Jon (online) |
| Auto updater | no | no | deploy is app.asar.new + Start XI Radar.bat | skipped by Jon |
| Themes / ApBar (docked bar, auto hide) | fixed theme | no | XI Radar has its own title bars | skipped by Jon (themed bar) |
| Save / load settings files | config.json | partial | one config.json; copy it to keep variants | partial |
| Refresh rate, smoothing, text rendering quality | fixed | partial | map smoothing on/off; feed read every 100 ms | partial |
| Hide from Alt-Tab | no | partial | overlay has no taskbar entry | partial |
| Debug viewer / memlocs / offsets | no | no |  | skipped (not needed: feed) |

## Feed fields that would unlock the 'not possible' rows

The feed (radarfeed addon / xihelper, feed.json) has me {i,n,x,y,z,yaw,hp}, target, e[] {i,n,k,x,y,z,hp,s} for rendered entities, cast[] {i,a,k}. Missing:

- `me.s` (own status: engaged / idle) for 'hide target info in combat'. One more field in the `me` object (entity status of the local player): small change.
- `me.tp`, `me.mp`, `me.job` / `lvl` for a fuller target/info panel: small.
- `e[].anim` or `e[].flags` (entity animation / render flags) for Nyzul lamps and doors: small, the loop already reads GetRenderFlags0.
- all zone entities including ones not rendered (out of range spawn detection): the loop skips entities without the render bit; writing the rest (or a separate `far[]`) would do it, but the client only knows entities it has been sent, so true out-of-range detection is not possible client-side.
- VNM pedometer needs the Voidwatch/abyssea locator packets; not small.

Where: the feed is written by the Lua addon `Ashita\addons\radarfeed\radarfeed.lua` (the loop around `string.format('%s{"i":%d...`). Adding `me.s` is one `ent:GetStatus(me)` in the `me` block. The xihelper C source (tools\xihelper) was not changed in this pass. The Project doc claude/XI_Forever_Custom_Work_Protection.md could not be read here (no Projects tool in this session).
