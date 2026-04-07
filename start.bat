@echo off
title DiskReviewer Launcher
echo ================================================
echo  DiskReviewer - Disk Cleanup Tool
echo ================================================
echo.

:: Backend
echo [1/2] Starting backend (FastAPI)...
start "DiskReviewer Backend" cmd /k "cd /d "%~dp0backend" && pip install -r requirements.txt -q && echo. && echo Backend ready at http://localhost:8000 && uvicorn main:app --reload --port 8000"

:: Small delay so backend has a head start
timeout /t 3 /nobreak >nul

:: Frontend
echo [2/2] Starting frontend (React/Vite)...
start "DiskReviewer Frontend" cmd /k "cd /d "%~dp0frontend" && npm install && echo. && echo Frontend ready at http://localhost:5173 && npm run dev"

echo.
echo ================================================
echo  Backend  → http://localhost:8000
echo  Frontend → http://localhost:5173
echo ================================================
echo.
echo Open http://localhost:5173 in your browser.
echo Close the two terminal windows to stop the app.
echo.
pause
