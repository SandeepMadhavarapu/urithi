@echo off
cd /d "%~dp0"
node run.cjs --run
if errorlevel 1 echo Nonzero exit. A check failed: see the output above.
pause
