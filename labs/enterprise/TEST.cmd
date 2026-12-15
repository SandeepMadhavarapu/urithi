@echo off
cd /d "%~dp0"
node --no-warnings tests.mjs || exit /b 1
node delivery-test.mjs || exit /b 1
if exist demo-export.json node audit.mjs demo-export.json
