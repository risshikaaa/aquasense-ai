@echo off
cd /d "%~dp0"
echo Close the local Flask server before running this rebuild.
call START.bat rebuild
