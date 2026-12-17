@echo off
setlocal
cd /d "%~dp0"
title AquaSense AI - Local water operations
if exist ".venv\Scripts\python.exe" goto packages
echo Creating a local Python environment...
where py >nul 2>nul
if errorlevel 1 goto defaultpython
py -3.12 -m venv .venv
if not errorlevel 1 goto packages
py -3 -m venv .venv
if not errorlevel 1 goto packages
:defaultpython
python -m venv .venv
if errorlevel 1 goto problem
:packages
if exist ".venv\aqua_ready" goto launch
echo Installing packages. An internet connection is needed for this first step.
".venv\Scripts\python.exe" -m pip install --disable-pip-version-check --only-binary=:all: -r requirements.txt
if errorlevel 1 goto problem
echo ready>".venv\aqua_ready"
:launch
if /I "%~1"=="rebuild" goto rebuild
echo Keep this window open. The app opens at http://127.0.0.1:5000
".venv\Scripts\python.exe" app.py --open
if errorlevel 1 goto problem
exit /b 0
:rebuild
".venv\Scripts\python.exe" build.py
if errorlevel 1 goto problem
".venv\Scripts\python.exe" -m unittest discover -s tests -v
if errorlevel 1 goto problem
echo Rebuild finished. Run START.bat to open the dashboard.
pause
exit /b 0
:problem
echo Check the error above. Use 64-bit Python 3.12 and extract the complete ZIP first.
echo See README.md for manual startup and port settings.
pause
exit /b 1
