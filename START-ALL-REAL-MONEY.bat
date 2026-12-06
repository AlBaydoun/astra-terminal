@echo off
title ASTRA - start everything (REAL MONEY)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0desktop\start-trading.ps1" -Mode real %*
