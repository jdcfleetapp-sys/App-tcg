@echo off
setlocal
cd /d "%~dp0\.."
:run
python scripts\amazon_radar.py %*
if %errorlevel% neq 75 exit /b %errorlevel%
timeout /t 60 /nobreak >nul
goto run
