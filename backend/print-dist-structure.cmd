@echo off
cd /d "%~dp0"
echo === backend/dist structure ===
if not exist dist (
  echo dist/ does not exist
  exit /b 0
)
dir /s /b dist | findstr /i "server.js"
exit /b 0

