@echo off
title ASTRA - start everything (paper)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0desktop\start-trading.ps1" -Mode paper %*
