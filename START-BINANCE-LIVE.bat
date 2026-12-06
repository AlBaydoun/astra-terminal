@echo off
setlocal
chcp 65001 >nul 2>&1
title ASTRA - Binance LIVE trading (REAL MONEY)
cd /d "%~dp0bridge"

echo.
echo   ASTRA BINANCE LIVE TRADING - REAL MONEY
echo   =======================================
echo   Places REAL spot orders on your Binance account, each with a stop and a target.
echo   The first time you type a trading key below (Spot trading ON, withdrawals OFF); after that
echo   it is remembered, encrypted for your Windows user. Closing this window stops all Binance trading.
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

%PY% -u astra_binance_live.py %*

echo.
echo   The Binance live link has stopped.
pause
