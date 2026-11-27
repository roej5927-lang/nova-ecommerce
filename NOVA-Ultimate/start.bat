@echo off
cd /d "%~dp0"
node configure.js
if errorlevel 1 (pause & exit /b 1)
call npm run build
if errorlevel 1 (pause & exit /b 1)
call npm start
pause
