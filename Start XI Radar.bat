@echo off
rem Closes any running XI Radar first (a swapped app file confuses a running copy), then starts it fresh.
cd /d "%~dp0"
taskkill /f /im "XI Radar.exe" >nul 2>&1
timeout /t 1 /nobreak >nul
rem an updated app waiting as app.asar.new is moved into place here
if exist "%~dp0resources\app.asar.new" move /y "%~dp0resources\app.asar.new" "%~dp0resources\app.asar" >nul
start "" "%~dp0XI Radar.exe"
