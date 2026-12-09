@echo off
REM DevPulse - double-click to install everything and start the app with sample data.
setlocal
cd /d "%~dp0"

set "PY="
where py >nul 2>nul && set "PY=py -3"
if not defined PY where python >nul 2>nul && set "PY=python"
if not defined PY goto :nopython
where npm >nul 2>nul || goto :nonode

REM .installed holds a copy of the requirements last installed, so new dependencies are
REM picked up automatically after an update.
set "NEED_INSTALL=1"
if exist "backend\.venv\.installed" fc /b "backend\requirements.txt" "backend\.venv\.installed" >nul 2>nul && set "NEED_INSTALL="
if defined NEED_INSTALL (
  echo [1/3] Installing backend (Python) packages...
  if not exist "backend\.venv" %PY% -m venv backend\.venv || goto :fail
  backend\.venv\Scripts\python -m pip install --disable-pip-version-check -q -r backend\requirements.txt || goto :fail
  copy /y "backend\requirements.txt" "backend\.venv\.installed" >nul
)
if not exist "backend\.env" copy "backend\.env.example" "backend\.env" >nul
if not exist "frontend\.env" copy "frontend\.env.example" "frontend\.env" >nul

if not exist "frontend\node_modules" (
  echo [2/3] Installing frontend (npm) packages...
  pushd frontend
  call npm install || (popd & goto :fail)
  popd
)

echo [3/3] Starting DevPulse...
echo     The API opens in a second window titled "DevPulse API". Keep both windows open.
start "DevPulse API" /D "%~dp0backend" cmd /k ".venv\Scripts\python -m uvicorn app.main:app --port 8000"
timeout /t 3 /nobreak >nul
pushd frontend
call npm run dev -- --open
popd
goto :eof

:nopython
echo Python was not found. Install Python 3.11+ from https://www.python.org/downloads/
echo (tick "Add python.exe to PATH" during setup), then run start.bat again.
pause
goto :eof

:nonode
echo Node.js was not found. Install the LTS version from https://nodejs.org/ then run start.bat again.
pause
goto :eof

:fail
echo.
echo Setup failed. Copy the error above and send it for help.
pause
