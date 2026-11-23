# Server feed (omniscient) for XI Radar

`radar_feed.lua` is a server module for the XI Forever Offline game server. While a player is in a zone it writes a JSON file about once a second with EVERY monster of that zone, in range or not. XI Radar 1.1 reads that file ("Server feed (omniscient)" in the right click menu) for out-of-range spawn alerts, exact time of death / respawn timers and zone-wide placeholder tracking.

It is read only: it asks the server questions and never changes a monster, a player, the database or a setting. The only thing it writes is its own JSON file. It is OFF by default.

## Install (steps for Jon, nothing here is installed by the repo)

1. Copy `server-feed/radar_feed.lua` to `<server>\modules\custom\lua\radar_feed.lua`.
2. Add one line to `<server>\modules\init.txt`: `custom/lua/radar_feed.lua`
3. Turn it on, either way:
   - permanent: in `<server>\settings\main.lua` set `xi.settings.main.RADAR_FEED_ENABLED = true`
   - this server run only, in game: `!radarfeed on` (GM command, `!radarfeed off`, `!radarfeed` shows the status)
4. Restart the server (module list is read at start).
5. In XI Radar: right click > Server feed (omniscient). If the file is not at `C:\FFXI Forever\xi-forever-offline-server-v0.1.28\radar_feed.json`: Server feed options > Choose the feed file. The status line there tells you whether the file is arriving.

Optional settings (same place as `RADAR_FEED_ENABLED`):

| setting | default | meaning |
| --- | --- | --- |
| `xi.settings.main.RADAR_FEED_PATH` | `radar_feed.json` | file to write (relative to the server folder, or a full path with forward slashes) |
| `xi.settings.main.RADAR_FEED_INTERVAL_MS` | `1000` | time between writes, 500 to 10000 |

To remove it: delete the init.txt line and the file.

## What it writes

```
{"v":1,"t":<server seconds>,"zones":{"<zoneId>":{"players":N,"mobs":[ ... ]}}}
```

One row per monster of a zone that has a player in it (zones nobody is in are not written, the server does not run them either):

| key | meaning |
| --- | --- |
| `id` | full server id of the monster |
| `i` | target index (`id` modulo 4096): the same number the game feed and the radar call `#id` |
| `n` | name (underscores turned into spaces) |
| `x` `y` `z` | server position (`y` is height). Dead monsters: where they stood, or their spawn point when not in the world |
| `a` | 1 alive, 0 dead or not spawned |
| `nm` | 1 = NM according to the server (`isNM`), or the target of a placeholder link |
| `r` | configured respawn length in seconds (0 = none configured) |
| `ph` `phi` | placeholder of this NM (name) and its target index. From the NM's `phList` where the server has one, otherwise from the `-- Note: PH for <NM>` line at the top of the monster's lua file |
| `d` | death time, server seconds, only while dead. Seen when it dies, or worked out from the engine's own countdown for deaths the module did not see |
| `w` | next respawn window, server seconds, only while dead and known. The engine's own remaining time when it has one, otherwise `d + r`; an NM held back by the lottery uses its `pop` time |

Times are plain epoch seconds of the machine the server runs on; XI Radar compares them with its own clock (same PC).

How it runs: every player in a zone runs one timer chain (started in `xi.player.onGameIn`, so on every zone-in). They refresh "who is in which zone"; the player with the lowest character id writes, so there is exactly one write per interval however many players are on. The file is written through `radar_feed.json.tmp` and renamed.

## Tests

`server-feed/test/conf_radar_feed.lua` runs on the real engine (`xi_test.exe`, scratch DB, private run tree): off by default, file schema, every monster of the zone present with its own id / index / position / alive / NM flag, read-only fingerprint of every monster, death time and window of a kill, placeholder links from the lua notes, two players one writer, empty zone not written, `off` stops the writes.

```
xi_test.exe --file conf.conf_radar_feed --seed 12345 --verbose --keep-going
```

(The test file needs the module in `modules\init.txt` of that private tree and writes to `OUT` at the top of the file: adjust the path for your tree.)

The app side is covered by `npm test` (`test/serverfeed.test.js`, includes a real file the module wrote, `test/fixtures/server-feed-sample.json`) and by `npm run smoke`.
