@echo off
setlocal enabledelayedexpansion

set "ROOT=%~dp0"
set "NODE_EXE=C:\Program Files\nodejs\node.exe"
if not exist "%NODE_EXE%" set "NODE_EXE=node"

echo ===================================================
echo   Auralis AI - Full Stack Launcher
echo   (MySQL + NVIDIA Nemotron Local LLM + Node API + React)
echo ===================================================
echo.

:: 1. Check & start MySQL if XAMPP is present
echo [1/4] Checking MySQL Database...
netstat -ano | findstr :3306 > nul
if errorlevel 1 (
    if exist "C:\xampp\mysql\bin\mysqld.exe" (
        echo MySQL is not running. Starting XAMPP MySQL...
        if exist "C:\xampp\mysql\data\mysql.pid" del /f /q "C:\xampp\mysql\data\mysql.pid" > nul 2>&1
        start /b "" "C:\xampp\mysql\bin\mysqld.exe" --defaults-file="C:\xampp\mysql\bin\my.ini" --standalone
        timeout /t 2 /nobreak > nul
        echo MySQL started successfully.
    ) else (
        echo [WARNING] MySQL is not detected on port 3306. Please ensure MySQL is started.
    )
) else (
    echo MySQL is active on port 3306.
)

:: 2. Check Local LLM (Ollama)
echo.
echo [2/4] Checking Local LLM (Ollama)...
curl -s http://127.0.0.1:11434/api/tags > nul 2>&1
if errorlevel 1 (
    where ollama > nul 2>&1
    if not errorlevel 1 (
        echo Starting Ollama local LLM service...
        start "Ollama Service" ollama serve
        timeout /t 2 /nobreak > nul
    ) else (
        echo [INFO] Ollama not found in PATH. Cloud AI fallback will be used if configured.
    )
) else (
    echo Local Ollama LLM is active and ready.
)

:: 3. Start Backend
echo.
echo [3/4] Starting Auralis Backend Server...
start "Auralis Backend" /D "%ROOT%backend" cmd /k ""%NODE_EXE%" "node_modules\tsx\dist\cli.mjs" "src\server.ts""

timeout /t 3 /nobreak > nul

:: 4. Start Frontend
echo.
echo [4/4] Starting Auralis React Frontend...
start "Auralis Frontend" /D "%ROOT%frontend" cmd /k ""%NODE_EXE%" "node_modules\vite\bin\vite.js" "--host" "127.0.0.1""

echo.
echo ===================================================
echo   Auralis AI is running!
echo ===================================================
echo.
echo Backend API : http://localhost:5000/api
echo Frontend UI : http://localhost:3000
echo Local LLM   : http://127.0.0.1:11434 (NVIDIA Nemotron)
echo Database    : MySQL (localhost:3306)
echo.
echo Keep the backend and frontend command windows open.
echo.
pause
