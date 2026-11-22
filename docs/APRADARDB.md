# AP Radar's ApRadarDB.sdf: not imported (2026-11-21)

File: `D:\FFXI Apps\Apradar3\Data\ApRadarDB.sdf`, 56,918,016 bytes. It is a SQL Server Compact database (page header `8E 14 BB C0`).

## What was checked
- Pure Node / Python reader: none exists. The .sdf page format is proprietary and undocumented; text columns are stored inside engine specific pages and the file holds many embedded base64 PNG icons, so a string scan gives no usable tables or rows. Writing a reader from scratch is not a small job and could not be verified without the real engine.
- The real engine, offline: the only copy on this PC is SQL CE 3.5 (`System.Data.SqlServerCe.dll` 3.5.1.0 and `X86\sqlce*35.dll` in `D:\FFXI Apps\Kparser`). A 32-bit PowerShell opened a working copy of the file read only and also tried `SqlCeEngine.Upgrade`; both fail with "Unspecified error", consistent with a file from a newer SQL CE version than the 3.5 engine (not proven). The 4.0 runtime is an installer download, not available offline, and installing it changes the machine.

## Decision
Skipped. Nothing was installed and no file outside `D:\XI-Radar-Work` was written (the .sdf was copied to a work folder for the probe).

## What covers the same ground already
The Hunt window reads the mobdb addon data files (`Ashita\addons\mobdb\data\<zone>.lua`): level range, NM flag, respawn, aggro / link / sight / sound, drops (item ids), immunities and elemental modifiers per monster. The new info panel shows level, flags and respawn for the target. What is missing compared with AP's database browser: item names for drops, recipes / synthesis, a browser UI.

## If it is wanted later
Install the SQL Server Compact 4.0 runtime on a machine where that is acceptable, open the file with `System.Data.SqlServerCe` 4.0 from a 32-bit process, and dump each table to JSON into `dev\`. XI Radar could then read the JSON. That is a separate, online-install step.
