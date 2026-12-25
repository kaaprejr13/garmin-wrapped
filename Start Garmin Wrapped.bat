@echo off
title Garmin Wrapped
cd /d "%~dp0"

rem Use the app's own Python when it is set up, otherwise look for one on this computer.
rem Each one is tried first, because Windows has a fake "python" that only opens the Store.
set "PY="
if exist ".venv\Scripts\python.exe" ".venv\Scripts\python.exe" -c "import sys" >nul 2>&1 && set "PY=.venv\Scripts\python.exe"
if not defined PY py -3 -c "import sys; sys.exit(sys.version_info < (3, 11))" >nul 2>&1 && set "PY=py -3"
if not defined PY python -c "import sys; sys.exit(sys.version_info < (3, 11))" >nul 2>&1 && set "PY=python"

if not defined PY (
  echo.
  echo   Garmin Wrapped needs Python 3.11 or newer, and this computer doesn't have it yet.
  echo.
  echo   1. The download page opens now. Get Python and run the installer.
  echo   2. In its first window, tick "Add python.exe to PATH".
  echo   3. Then double-click this file again.
  echo.
  if not defined GARMIN_WRAPPED_TEST start "" "https://www.python.org/downloads/"
  if not defined GARMIN_WRAPPED_TEST pause
  exit /b 1
)

echo.
echo   Garmin Wrapped is starting. Your browser opens by itself.
echo   Keep this window open while you use it. Close it to stop the app.
echo.
%PY% start.py %*
if errorlevel 1 (
  echo.
  echo   Something went wrong. The message above says what.
  if not defined GARMIN_WRAPPED_TEST pause
  exit /b 1
)
