@echo off
setlocal
pushd "%~dp0" || exit /b 1

where node.exe >nul 2>&1 || goto :missing_node
where pnpm.cmd >nul 2>&1 || goto :missing_pnpm
where uv.exe >nul 2>&1 || goto :missing_uv

if not exist "backend\.env" (
    copy "backend\.env.example" "backend\.env" >nul || goto :failed
)

uv sync --locked --directory backend || goto :failed

if not exist "frontend\node_modules\.bin\vite.cmd" (
    call pnpm.cmd --dir frontend install --frozen-lockfile || goto :failed
)

start "FastAPI Backend (8080)" /d "%CD%\backend" "%ComSpec%" /k "uv run --no-sync uvicorn app.main:app --host 127.0.0.1 --port 8080"
start "Vite Frontend (5173)" /d "%CD%\frontend" "%ComSpec%" /k "pnpm exec vite --host 127.0.0.1 --port 5173 --strictPort --open"
popd
exit /b 0

:missing_node
echo Node.js is required. Install it from https://nodejs.org/en/download.
goto :failed

:missing_pnpm
echo pnpm is required. Run npm install --global pnpm.
goto :failed

:missing_uv
echo uv is required. See https://docs.astral.sh/uv/getting-started/installation/.

:failed
echo Startup failed. Review the messages above and try again.
popd
pause
exit /b 1
