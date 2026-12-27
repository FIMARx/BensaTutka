@echo off
cd /d "%~dp0"
node scripts\stats.mjs %*
echo.
pause
