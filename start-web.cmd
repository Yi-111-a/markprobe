@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 22 or newer is required.
  pause
  exit /b 1
)
if exist "dist\apps\portable\server.js" (
  node "dist\apps\portable\server.js"
) else (
  node --no-warnings --experimental-strip-types "apps\portable\server.ts"
)
if errorlevel 1 pause
