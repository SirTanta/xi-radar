# XI Radar: AP Radar import, native maps and Mappy features (2026-11-20)

Everything below was built and tested headlessly (Electron 39 under xvfb in the cloud container, real XI Radar renderer and main.js, scripted fake feeds). Nothing was checked against the live game. Previews: `previews\mappy_*.png`.

## Deploy
- New app: `resources\app.asar.new`. Run `Start XI Radar.bat`: it closes the running radar, swaps app.asar.new in and starts it.
- Backups: `resources\app.asar.bak-mappy` (the app before today), `resources\app.asar.new.bak-mappy`, `config.json.bak-mappy`, `README.txt.bak-mappy`. Inside the asar: `*.bak-mappy` copies of main.js, renderer.js, index.html, hunt.html, mapdefs.json.
- Nothing was deleted anywhere.

## 1. AP Radar import (sources)
Primary source: AP Radar 3 (`D:\FFXI Apps\Apradar3`, map pack of Mar 9 2014, map.ini 724 lines). It is the same set as the OneDrive copy `Documents\FFXI Apps\Apradar3` (only Data\CampedMobs.dat differs). Fallback: old AP Radar (`D:\FFXI Apps\AP Radarz`, Sean's pack of June 29 2010).

What was wrong before: XI Radar's mapdefs.json was built from AP Radar 3's map.ini but the importer kept only the FIRST box of each line and dropped 21 lines completely (lines with several boxes / spaces). So multi-floor dungeons picked floors badly and some zones had no calibration at all.

| Item | Before | After | Source |
|---|---|---|---|
| Calibration lines (mapdefs.defs) | 703 | 726 | 21 new from AP Radar 3 map.ini, `a4_3` and `81_15` from old AP Radar |
| Lines with all their boxes (floor selection) | 703 with box 1 only | 242 lines got their missing boxes back | AP Radar 3 map.ini |
| Map PNGs in radarplus\maps | 668 | 742 (+74 Seekers of Adoulin maps, 2BC..2E1, skipped before because the GIF names were upper case) | AP Radar 3 |
| `81_15` picture | AP3 picture had no calibration | old AP Radar picture in `maps\sets\apradar\81_15.png` with its calibration | old AP Radar |
| Special sets | none | 14 map versions, 89 PNGs in `maps\sets\<set>\` | AP Radar 3 first, old AP Radar fallback |
| Map legend | none | `legend.png` in the app, right click > Map options > Map legend | old AP Radar "- Map Legend.gif" |
| NMList.txt | | identical to XI Radar's list (byte for byte), nothing to merge | AP Radar 3 |
| Zone names | 299 | + server names for zones with no name | server sql zone_settings.sql |

Special sets (right click > Map version for this zone):
- Labeled maps: AP Radar 3's main set already holds the labeled Dynamis / Sea / Sky maps; the alternatives are "Unlabeled (original)" (26 maps) and "Labeled (AP Radar)" for Ru'Aun 82_0.
- Limbus: Temenos North / East / West / Central only (each with its own map.ini calibration, like AP's .bat swaps), Limbus 2010 backup. Apollyon (26_x) is in the main set.
- Sacrarium maze: Earth/Lightning, Fire/Ice, Water/Light, Wind/Dark, original backup (replace 1c_0 only, same calibration).
- Ship maps: main set = AP's ship maps; "Original ship maps" are the alternative (11).
- Simple Abyssea maps (9).
How AP picks them: by copying files over the main folder (.bat files); XI Radar lets you pick per zone instead.

Adoulin-era zone ids: AP Radar 3 files zones 256-298 at id + 444 (2BC = 700 = Western Adoulin) because it uses 0x100-0x124 for Mog Houses. mapdefs.alias maps server zone -> AP file id; ids 256-299 that would hit an AP Mog House are blocked.

Bundled maps: the full map folder is now also in `XI Radar\maps` (190 MB, 742 PNGs + sets + native). config.json "maps" still wins; any picture missing there is loaded from `XI Radar\maps`.

Not imported: Data\ApRadarDB.sdf (57 MB SQL Server Compact mob/item/recipe database: needs a SQL CE reader, not available here), Themes (ApBar skins), Settings (old window positions and colours; nothing XI Radar needs).

## Eldieme Necropolis (zone 195, c3_*)
Maps c3_0, c3_1, c3_2 were present in radarplus\maps, but ALL THREE calibration lines were missing from mapdefs.json (they are multi-box lines, dropped by the old importer). The radar showed "no map for this zone" there. Fixed: c3_0..c3_2 restored from AP Radar 3 map.ini with all boxes (5, 11 and 7 boxes). Checked with Jon's real position from feed.json (230.8, 99.5, -32): it lands on the corridor of the central building on c3_0, grid H-7. Native game maps for Eldieme (m_195_14..17) match the same positions.

## 2. Native maps from the game DATs
- Map textures: the game's "menumap m_<zone>_<nn>" images (512 x 512, 8 bit palette or DXT3), found by scanning `XI Forever Offline\Game\SquareEnix\FINAL FANTASY XI\ROM\*` for DATs of 263424 / 262416 bytes (dev\scan_map_dats.py -> dev\native_map_dats.json, 855 textures). DAT list of xurion/ffxi-map-dats confirmed the locations (ROM/17, 18, 282-292...).
- Converter: `dev\native_maps.py` -> `XI Radar\maps\native\m_<zone>_<nn>.png` (833 files).
- Calibration found in the game data: chunk 0x31 next to each texture holds the map rectangle (4 corner points, int16). The picture offset follows exactly: B = -xmin/2, D = -zmin/2 (checked: West Ronfaure 156/124 vs AP 155.94/123.80; 612 native maps sit within a few pixels of an AP map). The SCALE is not in that chunk (the rectangle is always 512 units), so:
  - 610 maps: exact match with an AP map, scale and floor boxes taken from it.
  - 169 maps: offset exact, scale = the AP scale used in that zone (ESTIMATE), no floor boxes (pick them in the Maps list).
  - 1 zone (286, unnamed) has a native map but no scale source: left out.
- In XI Radar: set "Native game maps" (261 zones, 779 maps). Per zone: right click > Map version for this zone > Native. Everywhere: same menu > "Use native game maps in every zone that has them".

## 3. Zone coverage vs the server (server\sql\zone_settings.sql, 300 zones, 299 enabled)
server zones 300, with AP map 291 (of which 6 estimated layout reuse), native only 0, no map 9: 210 GM Home, 278 Gwora-Corridor, 279 Walk of Echoes [P2], 284 Celennia Memorial Library, 286 286, 287 Maquette Abdhaljs-Legion B, 292 Reisenjima Henge, 298 Walk of Echoes [P1], 299 Gwora-Throne Room

Estimated (layout reuse, not checked in game): 294-297 Dynamis [D] use Dynamis San d'Oria / Bastok / Windurst / Jeuno maps, 133 Outer Ra'Kaznar [U2] uses Outer Ra'Kaznar, 229 Throne Room [V] uses Throne Room.
Exact = AP Radar 3 community calibrations (map.ini) or native maps matching them. Estimated = see above.
Zones with no map at all: the game has no menumap texture for them either (Gwora, Walk of Echoes [P1]/[P2], Celennia Memorial Library, Reisenjima Henge, Maquette Abdhaljs, GM Home). Deriving maps from spawn coordinates was not done: there is no picture to calibrate.

| Zone | Name | AP maps | Native maps (exact / total) | Source used by default |
|---|---|---|---|---|
| 0 | unknown | 1 | 0 / 1 | AP Radar 3 |
| 1 | Phanauet Channel | 1 | 1 / 2 | AP Radar 3 |
| 2 | Carpenters Landing | 2 | 3 / 4 | AP Radar 3 |
| 3 | Manaclipper | 1 | 1 / 2 | AP Radar 3 |
| 4 | Bibiki Bay | 2 | 2 / 4 | AP Radar 3 |
| 5 | Uleguerand Range | 1 | 2 / 2 | AP Radar 3 |
| 6 | Bearclaw Pinnacle | 1 | 1 / 1 | AP Radar 3 |
| 7 | Attohwa Chasm | 1 | 1 / 2 | AP Radar 3 |
| 8 | Boneyard Gully | 1 | 1 / 1 | AP Radar 3 |
| 9 | PsoXja | 21 | 16 / 17 | AP Radar 3 |
| 10 | The Shrouded Maw | 1 | 0 / 1 | AP Radar 3 |
| 11 | Oldton Movalpolos | 1 | 1 / 2 | AP Radar 3 |
| 12 | Newton Movalpolos | 1 | 1 / 2 | AP Radar 3 |
| 13 | Mine Shaft 2716 | 1 | 1 / 1 | AP Radar 3 |
| 14 | Hall of Transference | 3 | 3 / 4 | AP Radar 3 |
| 15 | Abyssea-Konschtat | 1 | 2 / 2 | AP Radar 3 |
| 16 | Promyvion-Holla | 1 | 1 / 2 | AP Radar 3 |
| 17 | Spire of Holla | 1 | 1 / 1 | AP Radar 3 |
| 18 | Promyvion-Dem | 1 | 1 / 2 | AP Radar 3 |
| 19 | Spire of Dem | 1 | 1 / 1 | AP Radar 3 |
| 20 | Promyvion-Mea | 1 | 2 / 2 | AP Radar 3 |
| 21 | Spire of Mea | 1 | 1 / 1 | AP Radar 3 |
| 22 | Promyvion-Vahzl | 1 | 1 / 2 | AP Radar 3 |
| 23 | Spire of Vahzl | 1 | 1 / 1 | AP Radar 3 |
| 24 | Lufaise Meadows | 1 | 1 / 3 | AP Radar 3 |
| 25 | Misareaux Coast | 1 | 1 / 2 | AP Radar 3 |
| 26 | Tavnazian Safehold | 3 | 4 / 4 | AP Radar 3 |
| 27 | Phomiuna Aqueducts | 3 | 3 / 4 | AP Radar 3 |
| 28 | Sacrarium | 2 | 2 / 3 | AP Radar 3 |
| 29 | Riverne-Site B01 | 2 | 2 / 3 | AP Radar 3 |
| 30 | Riverne-Site A01 | 2 | 2 / 3 | AP Radar 3 |
| 31 | Monarch Linn | 1 | 1 / 1 | AP Radar 3 |
| 32 | Sealions Den | 1 | 1 / 2 | AP Radar 3 |
| 33 | AlTaieu | 1 | 1 / 2 | AP Radar 3 |
| 34 | Grand Palace of HuXzoi | 3 | 3 / 4 | AP Radar 3 |
| 35 | The Garden of RuHmet | 4 | 4 / 5 | AP Radar 3 |
| 36 | Empyreal Paradox | 1 | 0 / 1 | AP Radar 3 |
| 37 | Temenos | 27 | 0 / 1 | AP Radar 3 |
| 38 | Apollyon | 8 | 0 / 1 | AP Radar 3 |
| 39 | Dynamis-Valkurm | 1 | 1 / 2 | AP Radar 3 |
| 40 | Dynamis-Buburimu | 1 | 1 / 2 | AP Radar 3 |
| 41 | Dynamis-Qufim | 1 | 2 / 2 | AP Radar 3 |
| 42 | Dynamis-Tavnazia | 3 | 4 / 4 | AP Radar 3 |
| 43 | Diorama Abdhaljs-Ghelsba | 1 | 1 / 2 | AP Radar 3 |
| 44 | Abdhaljs Isle-Purgonorgo | 1 | 1 / 3 | AP Radar 3 |
| 45 | Abyssea-Tahrongi | 1 | 2 / 2 | AP Radar 3 |
| 46 | Open sea route to Al Zahbi | 1 | 1 / 2 | AP Radar 3 |
| 47 | Open sea route to Mhaura | 1 | 1 / 2 | AP Radar 3 |
| 48 | Al Zahbi | 1 | 1 / 2 | AP Radar 3 |
| 49 | none | 1 | 1 / 1 | AP Radar 3 |
| 50 | Aht Urhgan Whitegate | 1 | 1 / 3 | AP Radar 3 |
| 51 | Wajaom Woodlands | 1 | 1 / 2 | AP Radar 3 |
| 52 | Bhaflau Thickets | 2 | 2 / 2 | AP Radar 3 |
| 53 | Nashmau | 1 | 1 / 2 | AP Radar 3 |
| 54 | Arrapago Reef | 11 | 11 / 12 | AP Radar 3 |
| 55 | Ilrusi Atoll | 11 | 10 / 11 | AP Radar 3 |
| 56 | Periqia | 11 | 10 / 11 | AP Radar 3 |
| 57 | Talacca Cove | 1 | 0 / 1 | AP Radar 3 |
| 58 | Silver Sea route to Nashmau | 1 | 1 / 2 | AP Radar 3 |
| 59 | Silver Sea route to Al Zahbi | 1 | 1 / 2 | AP Radar 3 |
| 60 | The Ashu Talif | 1 | 1 / 1 | AP Radar 3 |
| 61 | Mount Zhayolm | 1 | 1 / 2 | AP Radar 3 |
| 62 | Halvung | 4 | 4 / 5 | AP Radar 3 |
| 63 | Lebros Cavern | 11 | 10 / 11 | AP Radar 3 |
| 64 | Navukgo Execution Chamber | 1 | - | AP Radar 3 |
| 65 | Mamook | 3 | 3 / 3 | AP Radar 3 |
| 66 | Mamool Ja Training Grounds | 11 | 10 / 10 | AP Radar 3 |
| 67 | Jade Sepulcher | 1 | - | AP Radar 3 |
| 68 | Aydeewa Subterrane | 7 | 7 / 7 | AP Radar 3 |
| 69 | Leujaoam Sanctum | 11 | 10 / 10 | AP Radar 3 |
| 70 | Chocobo Circuit | 7 | 7 / 7 | AP Radar 3 |
| 71 | The Colosseum | 2 | 2 / 2 | AP Radar 3 |
| 72 | Alzadaal Undersea Ruins | 12 | 12 / 12 | AP Radar 3 |
| 73 | Zhayolm Remnants | 7 | 7 / 7 | AP Radar 3 |
| 74 | Arrapago Remnants | 7 | 7 / 7 | AP Radar 3 |
| 75 | Bhaflau Remnants | 5 | 5 / 5 | AP Radar 3 |
| 76 | Silver Sea Remnants | 5 | 5 / 5 | AP Radar 3 |
| 77 | Nyzul Isle | 8 | 8 / 8 | AP Radar 3 |
| 78 | Hazhalm Testing Grounds | 1 | - | AP Radar 3 |
| 79 | Caedarva Mire | 4 | 4 / 4 | AP Radar 3 |
| 80 | Southern San dOria [S] | 1 | 1 / 1 | AP Radar 3 |
| 81 | East Ronfaure [S] | 1 | 1 / 1 | AP Radar 3 |
| 82 | Jugner Forest [S] | 1 | 1 / 1 | AP Radar 3 |
| 83 | Vunkerl Inlet [S] | 1 | 1 / 1 | AP Radar 3 |
| 84 | Batallia Downs [S] | 1 | 1 / 1 | AP Radar 3 |
| 85 | La Vaule [S] | 1 | 1 / 1 | AP Radar 3 |
| 86 | Everbloom Hollow | 21 | 18 / 18 | AP Radar 3 |
| 87 | Bastok Markets [S] | 1 | 1 / 1 | AP Radar 3 |
| 88 | North Gustaberg [S] | 1 | 1 / 1 | AP Radar 3 |
| 89 | Grauberg [S] | 1 | 1 / 1 | AP Radar 3 |
| 90 | Pashhow Marshlands [S] | 1 | 1 / 1 | AP Radar 3 |
| 91 | Rolanberry Fields [S] | 1 | 1 / 1 | AP Radar 3 |
| 92 | Beadeaux [S] | 2 | 2 / 2 | AP Radar 3 |
| 93 | Ruhotz Silvermines | 21 | 16 / 18 | AP Radar 3 |
| 94 | Windurst Waters [S] | 2 | 2 / 2 | AP Radar 3 |
| 95 | West Sarutabaruta [S] | 1 | 1 / 1 | AP Radar 3 |
| 96 | Fort Karugo-Narugo [S] | 2 | 2 / 2 | AP Radar 3 |
| 97 | Meriphataud Mountains [S] | 1 | 1 / 1 | AP Radar 3 |
| 98 | Sauromugue Champaign [S] | 1 | 1 / 1 | AP Radar 3 |
| 99 | Castle Oztroja [S] | 6 | 6 / 6 | AP Radar 3 |
| 100 | West Ronfaure | 1 | 1 / 1 | AP Radar 3 |
| 101 | East Ronfaure | 1 | 1 / 1 | AP Radar 3 |
| 102 | La Theine Plateau | 1 | 1 / 1 | AP Radar 3 |
| 103 | Valkurm Dunes | 1 | 1 / 3 | AP Radar 3 |
| 104 | Jugner Forest | 1 | 4 / 4 | AP Radar 3 |
| 105 | Batallia Downs | 1 | 1 / 4 | AP Radar 3 |
| 106 | North Gustaberg | 1 | 1 / 5 | AP Radar 3 |
| 107 | South Gustaberg | 1 | 1 / 3 | AP Radar 3 |
| 108 | Konschtat Highlands | 1 | 3 / 3 | AP Radar 3 |
| 109 | Pashhow Marshlands | 1 | 4 / 4 | AP Radar 3 |
| 110 | Rolanberry Fields | 1 | 1 / 6 | AP Radar 3 |
| 111 | Beaucedine Glacier | 1 | 2 / 2 | AP Radar 3 |
| 112 | Xarcabard | 1 | 1 / 8 | AP Radar 3 |
| 113 | Cape Teriggan | 1 | 1 / 1 | AP Radar 3 |
| 114 | Eastern Altepa Desert | 1 | 1 / 1 | AP Radar 3 |
| 115 | West Sarutabaruta | 1 | 1 / 1 | AP Radar 3 |
| 116 | East Sarutabaruta | 1 | 1 / 1 | AP Radar 3 |
| 117 | Tahrongi Canyon | 1 | 1 / 1 | AP Radar 3 |
| 118 | Buburimu Peninsula | 1 | 1 / 1 | AP Radar 3 |
| 119 | Meriphataud Mountains | 1 | 1 / 1 | AP Radar 3 |
| 120 | Sauromugue Champaign | 1 | 1 / 1 | AP Radar 3 |
| 121 | The Sanctuary of ZiTah | 1 | 1 / 1 | AP Radar 3 |
| 122 | RoMaeve | 1 | 1 / 1 | AP Radar 3 |
| 123 | Yuhtunga Jungle | 1 | 1 / 1 | AP Radar 3 |
| 124 | Yhoator Jungle | 1 | 1 / 1 | AP Radar 3 |
| 125 | Western Altepa Desert | 1 | 1 / 1 | AP Radar 3 |
| 126 | Qufim Island | 1 | 1 / 1 | AP Radar 3 |
| 127 | Behemoths Dominion | 1 | 1 / 1 | AP Radar 3 |
| 128 | Valley of Sorrows | 1 | 1 / 1 | AP Radar 3 |
| 129 | Ghoyus Reverie | 19 | 18 / 18 | AP Radar 3 |
| 130 | RuAun Gardens | 1 | 1 / 1 | AP Radar 3 |
| 131 | Mordion Gaol | 1 | - | AP Radar 3 |
| 132 | Abyssea-La Theine | 1 | 1 / 1 | AP Radar 3 |
| 133 | Outer RaKaznar [U2] | 2 | 2 / 2 | AP (layout of zone 718 reused, ESTIMATE) |
| 134 | Dynamis-Beaucedine | 1 | 1 / 1 | AP Radar 3 |
| 135 | Dynamis-Xarcabard | 1 | 1 / 1 | AP Radar 3 |
| 136 | Beaucedine Glacier [S] | 1 | 1 / 1 | AP Radar 3 |
| 137 | Xarcabard [S] | 1 | 1 / 1 | AP Radar 3 |
| 138 | Castle Zvahl Baileys [S] | 4 | 4 / 4 | AP Radar 3 |
| 139 | Horlais Peak | 1 | 0 / 1 | AP Radar 3 |
| 140 | Ghelsba Outpost | 1 | 2 / 2 | AP Radar 3 |
| 141 | Fort Ghelsba | 1 | 1 / 1 | AP Radar 3 |
| 142 | Yughott Grotto | 2 | 3 / 3 | AP Radar 3 |
| 143 | Palborough Mines | 3 | 3 / 3 | AP Radar 3 |
| 144 | Waughroon Shrine | 1 | 0 / 1 | AP Radar 3 |
| 145 | Giddeus | 2 | 2 / 2 | AP Radar 3 |
| 146 | Balgas Dais | 1 | 0 / 1 | AP Radar 3 |
| 147 | Beadeaux | 2 | 2 / 3 | AP Radar 3 |
| 148 | Qulun Dome | 1 | 1 / 1 | AP Radar 3 |
| 149 | Davoi | 1 | 1 / 1 | AP Radar 3 |
| 150 | Monastic Cavern | 1 | 1 / 1 | AP Radar 3 |
| 151 | Castle Oztroja | 7 | 7 / 7 | AP Radar 3 |
| 152 | Altar Room | 1 | 1 / 1 | AP Radar 3 |
| 153 | The Boyahda Tree | 4 | 4 / 5 | AP Radar 3 |
| 154 | Dragons Aery | 1 | 1 / 1 | AP Radar 3 |
| 155 | Castle Zvahl Keep [S] | 4 | 4 / 8 | AP Radar 3 |
| 156 | Throne Room [S] | 1 | 0 / 1 | AP Radar 3 |
| 157 | Middle Delkfutts Tower | 6 | 6 / 6 | AP Radar 3 |
| 158 | Upper Delkfutts Tower | 6 | 6 / 6 | AP Radar 3 |
| 159 | Temple of Uggalepih | 4 | 4 / 6 | AP Radar 3 |
| 160 | Den of Rancor | 9 | 9 / 10 | AP Radar 3 |
| 161 | Castle Zvahl Baileys | 4 | 4 / 4 | AP Radar 3 |
| 162 | Castle Zvahl Keep | 4 | 4 / 5 | AP Radar 3 |
| 163 | Sacrificial Chamber | 1 | 0 / 3 | AP Radar 3 |
| 164 | Garlaige Citadel [S] | 4 | 4 / 5 | AP Radar 3 |
| 165 | Throne Room | 1 | 0 / 5 | AP Radar 3 |
| 166 | Ranguemont Pass | 1 | 1 / 1 | AP Radar 3 |
| 167 | Bostaunieux Oubliette | 3 | 3 / 3 | AP Radar 3 |
| 168 | Chamber of Oracles | 1 | 0 / 2 | AP Radar 3 |
| 169 | Toraimarai Canal | 2 | 2 / 2 | AP Radar 3 |
| 170 | Full Moon Fountain | 1 | 0 / 1 | AP Radar 3 |
| 171 | Crawlers Nest [S] | 3 | 3 / 4 | AP Radar 3 |
| 172 | Zeruhn Mines | 1 | 1 / 1 | AP Radar 3 |
| 173 | Korroloka Tunnel | 5 | 5 / 6 | AP Radar 3 |
| 174 | Kuftal Tunnel | 4 | 4 / 5 | AP Radar 3 |
| 175 | The Eldieme Necropolis [S] | 3 | 3 / 5 | AP Radar 3 |
| 176 | Sea Serpent Grotto | 5 | 4 / 6 | AP Radar 3 |
| 177 | VeLugannon Palace | 9 | 9 / 11 | AP Radar 3 |
| 178 | The Shrine of RuAvitau | 6 | 6 / 7 | AP Radar 3 |
| 179 | Stellar Fulcrum | 1 | 0 / 1 | AP Radar 3 |
| 180 | LaLoff Amphitheater | 1 | 0 / 1 | AP Radar 3 |
| 181 | The Celestial Nexus | 1 | 0 / 1 | AP Radar 3 |
| 182 | Walk of Echoes | 18 | 0 / 1 | AP Radar 3 |
| 183 | Maquette Abdhaljs-Legion A | 1 | - | AP Radar 3 |
| 184 | Lower Delkfutts Tower | 4 | 4 / 4 | AP Radar 3 |
| 185 | Dynamis-San dOria | 1 | 1 / 1 | AP Radar 3 |
| 186 | Dynamis-Bastok | 1 | 1 / 1 | AP Radar 3 |
| 187 | Dynamis-Windurst | 1 | 1 / 1 | AP Radar 3 |
| 188 | Dynamis-Jeuno | 1 | 1 / 1 | AP Radar 3 |
| 189 | Outer RaKaznar [U3] | 1 | - | AP Radar 3 |
| 190 | King Ranperres Tomb | 2 | 3 / 3 | AP Radar 3 |
| 191 | Dangruf Wadi | 2 | 3 / 3 | AP Radar 3 |
| 192 | Inner Horutoto Ruins | 4 | 4 / 4 | AP Radar 3 |
| 193 | Ordelles Caves | 4 | 4 / 4 | AP Radar 3 |
| 194 | Outer Horutoto Ruins | 6 | 6 / 6 | AP Radar 3 |
| 195 | The Eldieme Necropolis | 3 | 4 / 4 | AP Radar 3 |
| 196 | Gusgen Mines | 5 | 5 / 5 | AP Radar 3 |
| 197 | Crawlers Nest | 4 | 4 / 4 | AP Radar 3 |
| 198 | Maze of Shakhrami | 3 | 3 / 3 | AP Radar 3 |
| 199 | Residential Area 199 | 1 | - | AP Radar 3 |
| 200 | Garlaige Citadel | 4 | 5 / 5 | AP Radar 3 |
| 201 | Cloister of Gales | 1 | - | AP Radar 3 |
| 202 | Cloister of Storms | 1 | 0 / 1 | AP Radar 3 |
| 203 | Cloister of Frost | 1 | 0 / 1 | AP Radar 3 |
| 204 | FeiYin | 2 | 3 / 3 | AP Radar 3 |
| 205 | Ifrits Cauldron | 8 | 8 / 9 | AP Radar 3 |
| 206 | QuBia Arena | 1 | 0 / 1 | AP Radar 3 |
| 207 | Cloister of Flames | 1 | - | AP Radar 3 |
| 208 | Quicksand Caves | 8 | 8 / 8 | AP Radar 3 |
| 209 | Cloister of Tremors | 1 | - | AP Radar 3 |
| 210 | GM Home | - | - | - |
| 211 | Cloister of Tides | 1 | - | AP Radar 3 |
| 212 | Gustav Tunnel | 2 | 2 / 2 | AP Radar 3 |
| 213 | Labyrinth of Onzozo | 1 | 1 / 1 | AP Radar 3 |
| 214 | Residential Area 214 | 1 | - | AP Radar 3 |
| 215 | Abyssea-Attohwa | 1 | 1 / 1 | AP Radar 3 |
| 216 | Abyssea-Misareaux | 1 | 1 / 1 | AP Radar 3 |
| 217 | Abyssea-Vunkerl | 1 | 1 / 1 | AP Radar 3 |
| 218 | Abyssea-Altepa | 1 | 1 / 1 | AP Radar 3 |
| 219 | Residential Area 219 | 1 | - | AP Radar 3 |
| 220 | Ship bound for Selbina | 1 | 0 / 1 | AP Radar 3 |
| 221 | Ship bound for Mhaura | 1 | 0 / 1 | AP Radar 3 |
| 222 | Provenance | 1 | - | AP Radar 3 |
| 223 | San dOria-Jeuno Airship | 1 | 0 / 1 | AP Radar 3 |
| 224 | Bastok-Jeuno Airship | 1 | 0 / 1 | AP Radar 3 |
| 225 | Windurst-Jeuno Airship | 1 | 0 / 1 | AP Radar 3 |
| 226 | Kazham-Jeuno Airship | 1 | 0 / 1 | AP Radar 3 |
| 227 | Ship bound for Selbina Pirates | 1 | - | AP Radar 3 |
| 228 | Ship bound for Mhaura Pirates | 1 | - | AP Radar 3 |
| 229 | Throne Room [V] | 1 | 0 / 5 | AP (layout of zone 165 reused, ESTIMATE) |
| 230 | Southern San dOria | 1 | 1 / 1 | AP Radar 3 |
| 231 | Northern San dOria | 1 | 1 / 1 | AP Radar 3 |
| 232 | Port San dOria | 1 | 1 / 1 | AP Radar 3 |
| 233 | Chateau dOraguille | 1 | 1 / 1 | AP Radar 3 |
| 234 | Bastok Mines | 1 | 1 / 1 | AP Radar 3 |
| 235 | Bastok Markets | 1 | 1 / 1 | AP Radar 3 |
| 236 | Port Bastok | 1 | 1 / 1 | AP Radar 3 |
| 237 | Metalworks | 1 | 1 / 1 | AP Radar 3 |
| 238 | Windurst Waters | 2 | 2 / 3 | AP Radar 3 |
| 239 | Windurst Walls | 1 | 1 / 1 | AP Radar 3 |
| 240 | Port Windurst | 1 | 1 / 1 | AP Radar 3 |
| 241 | Windurst Woods | 1 | 1 / 1 | AP Radar 3 |
| 242 | Heavens Tower | 4 | 0 / 1 | AP Radar 3 |
| 243 | RuLude Gardens | 1 | 1 / 1 | AP Radar 3 |
| 244 | Upper Jeuno | 1 | 1 / 1 | AP Radar 3 |
| 245 | Lower Jeuno | 1 | 1 / 1 | AP Radar 3 |
| 246 | Port Jeuno | 1 | 1 / 1 | AP Radar 3 |
| 247 | Rabao | 1 | 1 / 1 | AP Radar 3 |
| 248 | Selbina | 1 | 1 / 1 | AP Radar 3 |
| 249 | Mhaura | 1 | 1 / 1 | AP Radar 3 |
| 250 | Kazham | 1 | 1 / 1 | AP Radar 3 |
| 251 | Hall of the Gods | 1 | 1 / 1 | AP Radar 3 |
| 252 | Norg | 1 | 1 / 1 | AP Radar 3 |
| 253 | Abyssea-Uleguerand | 1 | 1 / 1 | AP Radar 3 |
| 254 | Abyssea-Grauberg | 1 | 1 / 1 | AP Radar 3 |
| 255 | Abyssea-Empyreal Paradox | 1 | - | AP Radar 3 |
| 256 | Western Adoulin | 1 | 1 / 1 | AP Radar 3 (filed as 700) |
| 257 | Eastern Adoulin | 1 | 1 / 1 | AP Radar 3 (filed as 701) |
| 258 | Rala Waterways | 1 | 1 / 1 | AP Radar 3 (filed as 702) |
| 259 | Rala Waterways U | 15 | 14 / 15 | AP Radar 3 (filed as 703) |
| 260 | Yahse Hunting Grounds | 1 | 1 / 1 | AP Radar 3 (filed as 704) |
| 261 | Ceizak Battlegrounds | 1 | 1 / 1 | AP Radar 3 (filed as 705) |
| 262 | Foret de Hennetiel | 1 | 1 / 1 | AP Radar 3 (filed as 706) |
| 263 | Yorcia Weald | 1 | 1 / 1 | AP Radar 3 (filed as 707) |
| 264 | Yorcia Weald U | 1 | 1 / 11 | AP Radar 3 (filed as 708) |
| 265 | Morimar Basalt Fields | 1 | 1 / 1 | AP Radar 3 (filed as 709) |
| 266 | Marjami Ravine | 1 | 1 / 1 | AP Radar 3 (filed as 710) |
| 267 | Kamihr Drifts | 1 | 1 / 1 | AP Radar 3 (filed as 711) |
| 268 | Sih Gates | 2 | 2 / 2 | AP Radar 3 (filed as 712) |
| 269 | Moh Gates | 2 | 2 / 2 | AP Radar 3 (filed as 713) |
| 270 | Cirdas Caverns | 2 | 2 / 2 | AP Radar 3 (filed as 714) |
| 271 | Cirdas Caverns U | 4 | 3 / 18 | AP Radar 3 (filed as 715) |
| 272 | Dho Gates | 2 | 2 / 2 | AP Radar 3 (filed as 716) |
| 273 | Woh Gates | 2 | 2 / 2 | AP Radar 3 (filed as 717) |
| 274 | Outer RaKaznar | 2 | 2 / 2 | AP Radar 3 (filed as 718) |
| 275 | Outer RaKaznar [U1] | 3 | 0 / 16 | AP Radar 3 (filed as 719) |
| 276 | RaKaznar Inner Court | 2 | 2 / 2 | AP Radar 3 (filed as 720) |
| 277 | RaKaznar Turris | 1 | - | AP Radar 3 (filed as 721) |
| 278 | Gwora-Corridor | - | - | - |
| 279 | Walk of Echoes [P2] | - | - | - |
| 280 | Mog Garden | 1 | - | AP Radar 3 (filed as 724) |
| 281 | Leafallia | 1 | 1 / 1 | AP Radar 3 (filed as 725) |
| 282 | Mount Kamihr | 1 | - | AP Radar 3 (filed as 726) |
| 283 | Silver Knife | 1 | - | AP Radar 3 (filed as 727) |
| 284 | Celennia Memorial Library | - | - | - |
| 285 | Feretory | 1 | - | AP Radar 3 (filed as 729) |
| 286 | 286 | - | - | - |
| 287 | Maquette Abdhaljs-Legion B | - | - | - |
| 288 | Escha ZiTah | 1 | 1 / 1 | AP Radar 3 (filed as 732) |
| 289 | Escha RuAun | 1 | 1 / 1 | AP Radar 3 (filed as 733) |
| 290 | Desuetia Empyreal Paradox | 1 | - | AP Radar 3 (filed as 734) |
| 291 | Reisenjima | 3 | 1 / 1 | AP Radar 3 (filed as 735) |
| 292 | Reisenjima Henge | - | - | - |
| 293 | Reisenjima Sanctorium | 1 | - | AP Radar 3 (filed as 737) |
| 294 | Dynamis-San dOria [D] | 1 | 1 / 1 | AP (layout of zone 185 reused, ESTIMATE) |
| 295 | Dynamis-Bastok [D] | 1 | 1 / 1 | AP (layout of zone 186 reused, ESTIMATE) |
| 296 | Dynamis-Windurst [D] | 1 | 1 / 1 | AP (layout of zone 187 reused, ESTIMATE) |
| 297 | Dynamis-Jeuno [D] | 1 | 1 / 1 | AP (layout of zone 188 reused, ESTIMATE) |
| 298 | Walk of Echoes [P1] | - | - | - |
| 299 | Gwora-Throne Room | - | - | - |

## 4. Mappy (MidoriKami, Dalamud) research and what XI Radar does now
Mappy replaces FFXIV's main map (M key): follow player toggle, drag / zoom, window lock and fade, toolbar and coordinate bar, flag placing from a right click menu and a flag log, search window for maps and points of interest, per-icon visibility / size / colour, party, friend and FC member colours, quest and FATE lists, fog of war, IPC markers from other plugins, `/mappy` commands (sources: github.com/MidoriKami/Mappy README, github.com/ffxiv-tc-port/Mappy README; MidoriKami's repo itself could not be cloned from here).

Built (all tested headlessly):
- Drag to pan (free look, follow turns off), wheel zooms toward the mouse (spot under the mouse stays put; verified numerically), double click / Home / Space / Re-centre button / Follow button go back to you, + - 0 keys, zoom 1x to 6x (the AP maps are 512 px), sharp or smooth scaling (Map options), pan / zoom / follow remembered per floor map (config bigView). Dots, labels and markers keep their screen size at every zoom. Shift+drag or the title bar moves the window.
- Coordinate bar: your grid square (H-7) and X/Y/Z; cursor grid square, X/Y, distance and direction.
- FFXI map grid overlay (A-O, 1-15).
- Markers and notes per zone and floor: add / edit / remove / flag, 8 icons, 8 colours, saved in `markers.json` next to config.json; list per zone in the right click menu; nearest marker distance in the footers.
- Map flag: right click > Set flag here; red flag on the map, arrow + distance on the frame when off view (mini, big, overlay), "Flag 80y SE" in the footers, recent flags.
- Zone / floor browser: Maps button (or M): search by name or number, recent zones, click a floor to look at any map; "Back to me".
- Party (blue), alliance (violet, new), target ring and line, movement trail (last 400 points, fades).
- Hover tooltips (name, #id, kind, HP, distance) for entities and markers.
- Fade when the mouse is away (50 / 35 / 20 %), visible range ring 25 / 50 / 75 y, click-through lock now forwards mouse moves.
Left out: quest / FATE lists, fog of war, Lifestream / vnavmesh, friend / FC colours, IPC markers (no FFXI equivalent in the feed).

## 5. AP Radar 3 top items (Overlay, Camping, Spawn alerts)
See AP_RADAR3_PARITY.md for the full matrix.
- Overlay radar: Ctrl+Alt+O or right click. Unlocked: dashed box, drag = move, corner = size, wheel = range. Locked (Ctrl+Alt+L): click-through. Settings: range, opacity, faint zone map, dark backing, names, camping timers, target line. Never takes focus, no taskbar entry.
- Hide with the game: right click > Hide radar windows when FFXI is not the active window. Uses a hidden PowerShell loop (GetForegroundWindow). Allowed process names in config.json "gameProcs" (pol, ffxi, xiloader, ashita-cli, ashita, windower, XI Radar). UNTESTED on Windows: if the radar hides while you are in the game, add the game's process name there (Task Manager > Details).
- Camping: existing ToD markers and Hunt > ToD list, plus ToD timers on the overlay, "Mark camp spot here" markers, and a respawn-due alert when a timer reaches the respawn time (respawn times come from the mobdb data; untested live).
- Spawn alerts (Hunt window > Alerts tab): NMs, hunted, placeholders of hunted NMs (phdata.json), ??? within N yalms, and a watch list (words, #id, 0x, /regex/, own sound per line). Events: "is here" (on zone in), "appeared", "popped" (dead to alive), "appeared" again after 10 s out of range, optional repeat every N s. Sounds: chime, beep, ding, alarm, low (generated, no files), volume, test, mute, quiet hours, edge flash, optional Windows toast. Log in `spawnlog.json` (last 300). Headless test: fake feed spawned an NM, killed and re-popped it, spawned a watch-list mob and a ???; the log shows appeared / popped / watch / ??? exactly once each.
- Also new: monsters' spells / TP moves ("casting Blizzaga") from feed.cast.

## What Jon should check in game
1. Restart with Start XI Radar.bat. Eldieme: map shows, floors switch when you change level.
2. Big map: drag, wheel at a spot, double click, Follow; Maps list; right click > Set flag / Add marker.
3. Ctrl+Alt+O overlay over the game in borderless mode; lock it; check it never steals clicks when locked.
4. Hide-with-game option (process name list).
5. Spawn alert sound actually plays (Electron autoplay switch is set), toast if enabled.
6. Native maps in a few zones (right click > Map version) and the estimated ones (Dynamis [D]).
