-- luacheck settings. Only names supplied by Ashita, LuaJIT or the game server are declared here.
std = 'luajit'

files['feed'] = {
    globals = { 'addon' },                          -- Ashita: the addon's own table, filled in by the addon
    read_globals = { 'ashita', 'AshitaCore' },      -- Ashita
}

files['server-feed'] = {
    globals = { 'xi' },                             -- game server: its namespace (the module and settings live in it)
    read_globals = { 'Module', 'super', 'GetMobByID', 'GetMobRespawnTime' },   -- game server
}

files['server-feed/test'] = {
    read_globals = { 'describe', 'it' },            -- game server test runner
}
