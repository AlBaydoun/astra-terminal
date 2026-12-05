@echo off
setlocal
chcp 65001 >nul 2>&1
title ASTRA - Binance TESTNET trading (play money)
cd /d "%~dp0bridge"

echo.
echo   ASTRA BINANCE TESTNET TRADING - PLAY MONEY ONLY
echo   ===============================================
echo   Places orders on Binance's TEST exchange (testnet.binance.vision), never on the real one.
echo   You type the testnet key below; it is kept only while this window is open.
echo.

set "PY="
py -3 -c "import sys" >nul 2>&1 && set "PY=py -3"
if not defined PY python -c "import sys" >nul 2>&1 && set "PY=python"
if not defined PY python3 -c "import sys" >nul 2>&1 && set "PY=python3"
if not defined PY (
  echo   Python is not installed on this computer. Install it from https://www.python.org/downloads/
  echo   and tick "Add Python to PATH", then run this again.
  pause
  exit /b 1
)

%PY% -u astra_binance_testnet.py %*

echo.
echo   The testnet link has stopped.
pause
