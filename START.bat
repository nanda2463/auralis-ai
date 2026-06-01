@echo off
echo ========================================
echo   MindMirror AI - Starting Servers
echo ========================================
echo.

echo Starting Backend Server...
start "MindMirror Backend" cmd /k "cd backend && npm run dev"

timeout /t 3 /nobreak > nul

echo Starting Frontend Server...
start "MindMirror Frontend" cmd /k "cd frontend && npm run dev"

echo.
echo ========================================
echo   Servers are starting!
echo ========================================
echo.
echo Backend: http://localhost:5000
echo Frontend: http://localhost:3000
echo.
echo Two windows will open. Keep them open!
echo.
echo Press any key to exit this window...
pause > nul
