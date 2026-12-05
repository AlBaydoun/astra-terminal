@echo off
setlocal
chcp 65001 >nul 2>&1
title ASTRA - Binance link (read only)
cd /d "%~dp0bridge"

echo.
echo   ASTRA BINANCE LINK - READ ONLY
echo   ==============================
echo   Shows your Binance balances, open orders and fills inside ASTRA.
echo   It cannot place, change or cancel an order, and cannot move money.
echo.
echo   To enter a new key later: ASTRA Settings - Binance, or START-BINANCE-LINK.bat setup
echo.

rem --- find a working Python (nothing to install: it uses Python's own parts) ---
set "PY="
py -3 -c "import sys" >nul 2>&1 && set "PY=py -3"
if not defined PY python -c "import sys" >nul 2>&1 && set "PY=python"
if not defined PY python3 -c "import sys" >nul 2>&1 && set "PY=python3"

if not defined PY (
  echo   Python is not installed on this computer.
  echo.
  echo   Install it once from  https://www.python.org/downloads/
  echo   During setup, tick "Add Python to PATH", then run this again.
  echo.
  pause
  exit /b 1
)

rem --- the first time, or when asked: enter the key, then run -----------------
set "NEEDSETUP="
if /i "%~1"=="setup" set "NEEDSETUP=1"
if not exist "%USERPROFILE%\astra-data\binance-read-key.json" if not defined ASTRA_BINANCE_KEY set "NEEDSETUP=1"

if defined NEEDSETUP if /i not "%~1"=="setup" (
  echo   No Binance key is saved yet. Where do you want to enter it?
  echo     W = type it here, in this window
  echo     S = in ASTRA: Settings - Binance - "Enter the key" - the link starts now and waits
  echo.
  choice /C WS /N /M "  Press W or S: "
  if errorlevel 2 set "NEEDSETUP="
  echo.
)

if defined NEEDSETUP (
  %PY% -u astra_binance.py --setup --then-run
) else (
  %PY% -u astra_binance.py
)

echo.
echo   The Binance link has stopped.
pause
