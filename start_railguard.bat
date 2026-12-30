@echo off
REM RailGuard AI — One-Click Local Demo Launcher (Windows)
REM Starts FastAPI backend (:8000) and Vite frontend (:5173) using local synthetic SQLite DB.
REM No credentials are hardcoded; configure SECRET_KEY or env overrides if desired.

setlocal
set "ROOT=%~dp0"
if not defined APP_ENV set "APP_ENV=development"
if not defined DATABASE_URL set "DATABASE_URL=sqlite:///%ROOT%railguard_local_qa.db"
if not defined ALLOWED_ORIGINS set "ALLOWED_ORIGINS=http://localhost:5173,http://127.0.0.1:5173"
if not defined VITE_API_BASE_URL set "VITE_API_BASE_URL=http://127.0.0.1:8000"

echo [RailGuard AI] Starting FastAPI backend on http://127.0.0.1:8000 ...
start "RailGuard Backend" cmd /k "cd /d "%ROOT%backend" && .venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000"

echo [RailGuard AI] Starting Vite frontend on http://127.0.0.1:5173 ...
start "RailGuard Frontend" cmd /k "cd /d "%ROOT%frontend" && npm run dev -- --host 127.0.0.1 --port 5173 --strictPort"

timeout /t 4 /nobreak >nul
start "" "http://127.0.0.1:5173"
echo [RailGuard AI] Both servers launched. Open http://127.0.0.1:5173
endlocal
