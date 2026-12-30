@echo off
REM Stop RailGuard AI local dev servers (ports 8000 and 5173)
echo [RailGuard AI] Stopping local backend (:8000) and frontend (:5173)...
powershell -NoProfile -Command "foreach ($port in 8000,5173) { Get-NetTCPConnection -LocalPort $port -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique | ForEach-Object { Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue } }"
echo [OK] Stopped.
