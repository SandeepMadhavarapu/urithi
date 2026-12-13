@echo off
cd /d "%~dp0"
node run.cjs && node --no-warnings crash.cjs && node verify.cjs
pause
