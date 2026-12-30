@echo off
REM ====================================================================
REM  RailGuard AI — One-Click Setup & Local Demo Launcher (Windows)
REM  PS 07: Defect Growth Propagation Analysis in Rails and Welds
REM ====================================================================
setlocal EnableDelayedExpansion
set "ROOT=%~dp0"
if "%ROOT:~-1%"=="\" set "ROOT=%ROOT:~0,-1%"

echo.
echo [RailGuard AI] Checking prerequisites...
where python >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Python 3.12+ not found on PATH. Install Python and retry.
  pause
  exit /b 1
)
where node >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Node.js 22 LTS not found on PATH. Install Node.js 22 and retry.
  pause
  exit /b 1
)

REM Consistent local database URL
set "APP_ENV=development"
set "DATABASE_URL=sqlite:///%ROOT:\=/%/railguard_local_qa.db"
set "ALLOWED_ORIGINS=http://localhost:5173,http://127.0.0.1:5173"
set "VITE_API_BASE_URL=http://127.0.0.1:8000"
if not defined AUTH_RATE_LIMIT_PER_MINUTE set "AUTH_RATE_LIMIT_PER_MINUTE=120"
if not defined SECRET_KEY (
  for /f "usebackq delims=" %%K in (`powershell -NoProfile -Command "[Convert]::ToHexString((1..32 | ForEach-Object { Get-Random -Maximum 256 }))"`) do set "SECRET_KEY=%%K"
)

REM Create Python virtual environment if missing
if not exist "%ROOT%\backend\.venv\Scripts\python.exe" (
  echo [RailGuard AI] Creating Python virtual environment...
  python -m venv "%ROOT%\backend\.venv"
  if errorlevel 1 (
    echo [ERROR] Failed to create backend\.venv.
    pause
    exit /b 1
  )
)

set "PY=%ROOT%\backend\.venv\Scripts\python.exe"

echo [RailGuard AI] Installing local ML package and backend dependencies...
"%PY%" -m pip install --quiet --upgrade pip
"%PY%" -m pip install --quiet -e "%ROOT%\ml"
if errorlevel 1 (
  echo [ERROR] Failed to install ml package.
  pause
  exit /b 1
)
"%PY%" -m pip install --quiet -r "%ROOT%\backend\requirements.txt"
if errorlevel 1 (
  echo [ERROR] Failed to install backend dependencies.
  pause
  exit /b 1
)

REM Install frontend dependencies cleanly via npm ci if missing
if not exist "%ROOT%\frontend\node_modules" (
  echo [RailGuard AI] Installing frontend dependencies via npm ci...
  pushd "%ROOT%\frontend"
  call npm ci
  set "NPM_EC=!ERRORLEVEL!"
  popd
  if not "!NPM_EC!"=="0" (
    echo [ERROR] npm ci failed. Check network or package-lock.json.
    pause
    exit /b 1
  )
)

echo [RailGuard AI] Applying Alembic migrations (idempotent)...
"%PY%" -m alembic -c "%ROOT%\backend\alembic.ini" upgrade head
if errorlevel 1 (
  echo [ERROR] Alembic database migration failed.
  pause
  exit /b 1
)

echo [RailGuard AI] Starting FastAPI backend on http://127.0.0.1:8000 ...
start "RailGuard Backend" cmd /k "cd /d "%ROOT%\backend" && set APP_ENV=development && set DATABASE_URL=%DATABASE_URL% && set SECRET_KEY=%SECRET_KEY% && set AUTH_RATE_LIMIT_PER_MINUTE=%AUTH_RATE_LIMIT_PER_MINUTE% && set ALLOWED_ORIGINS=%ALLOWED_ORIGINS% && "%PY%" -m uvicorn app.main:app --host 127.0.0.1 --port 8000"

echo [RailGuard AI] Waiting for backend health check...
set /a TRIES=0
:WAIT_BE
set /a TRIES+=1
powershell -NoProfile -Command "try { $r = Invoke-WebRequest -Uri 'http://127.0.0.1:8000/healthz' -UseBasicParsing -TimeoutSec 2; if ($r.StatusCode -eq 200) { exit 0 } else { exit 1 } } catch { exit 1 }" >nul 2>&1
if errorlevel 1 (
  if !TRIES! GEQ 20 (
    echo [ERROR] Backend did not respond healthy on :8000 after 20 attempts.
    pause
    exit /b 1
  )
  timeout /t 1 /nobreak >nul
  goto WAIT_BE
)
echo [OK] Backend healthy!

echo [RailGuard AI] Starting Vite frontend on http://127.0.0.1:5173 ...
start "RailGuard Frontend" cmd /k "cd /d "%ROOT%\frontend" && set VITE_API_BASE_URL=%VITE_API_BASE_URL% && npm run dev -- --host 127.0.0.1 --port 5173 --strictPort"

timeout /t 3 /nobreak >nul
start "" "http://127.0.0.1:5173"
echo.
echo [RailGuard AI] Application ready!
echo   Frontend : http://127.0.0.1:5173
echo   Backend  : http://127.0.0.1:8000/docs
echo.
endlocal
