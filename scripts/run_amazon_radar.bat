@echo off
setlocal
cd /d "%~dp0\.."
python scripts\amazon_radar.py %*
