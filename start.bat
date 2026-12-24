@echo off
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js was not found in PATH. Please install Node.js first.
  pause
  exit /b 1
)

echo Starting AppLaTeX at http://localhost:3000 ...
start "" cmd /c "ping -n 3 127.0.0.1 >nul & start http://localhost:3000"
node server.js
pause
