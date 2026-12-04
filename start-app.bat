@echo off
setlocal EnableExtensions

set "ROOT_DIR=%~dp0"
set "TINYTEX_BIN=C:\Users\samar\.gemini\antigravity\brain\8867dd68-b7de-4cf0-a536-7b115613b165\scratch\TinyTeX\bin\windows"

echo ==================================================
echo   VTU Report Studio - Starting Services
echo ==================================================
echo.

if not exist "%ROOT_DIR%render-service\node_modules" (
  echo [ERROR] render-service dependencies missing. Run:
  echo   cd "%ROOT_DIR%render-service" ^&^& npm install
  pause
  exit /b 1
)

if not exist "%ROOT_DIR%web\node_modules" (
  echo [ERROR] web dependencies missing. Run:
  echo   cd "%ROOT_DIR%web" ^&^& npm install
  pause
  exit /b 1
)

REM Ensure XeLaTeX is on PATH for render-service
where xelatex >nul 2>nul
if errorlevel 1 (
  if exist "%TINYTEX_BIN%\xelatex.exe" (
    set "PATH=%TINYTEX_BIN%;%PATH%"
    echo [OK] Added TinyTeX XeLaTeX to PATH.
  ) else (
    echo [WARN] xelatex.exe was not found on PATH. PDF preview rendering needs XeLaTeX or Docker.
  )
)

REM Build Next.js production bundle if missing or if web/.env.local is newer than the last build
set "NEEDS_BUILD=0"
if not exist "%ROOT_DIR%web\.next\BUILD_ID" set "NEEDS_BUILD=1"
if exist "%ROOT_DIR%web\.env.local" if exist "%ROOT_DIR%web\.next\BUILD_ID" (
  powershell -NoProfile -Command "if ((Get-Item '%ROOT_DIR%web\.env.local').LastWriteTime -gt (Get-Item '%ROOT_DIR%web\.next\BUILD_ID').LastWriteTime) { exit 0 } else { exit 1 }"
  if not errorlevel 1 set "NEEDS_BUILD=1"
)
if "%NEEDS_BUILD%"=="1" (
  echo [INFO] Building web production bundle with current environment...
  pushd "%ROOT_DIR%web"
  call npm run build
  if errorlevel 1 (
    popd
    echo [ERROR] Next.js build failed.
    pause
    exit /b 1
  )
  popd
)

REM Start Render Service (port 4000) if not already listening
powershell -NoProfile -Command "try { $c = New-Object System.Net.Sockets.TcpClient('127.0.0.1', 4000); $c.Close(); exit 0 } catch { exit 1 }"
if errorlevel 1 (
  echo [1/3] Launching Render Service on port 4000...
  start "VTU Render Service (Port 4000)" /D "%ROOT_DIR%render-service" cmd /k npm start
) else (
  echo [1/3] Render Service already listening on port 4000.
)

REM Start Next.js Web App (port 3000) if not already listening
powershell -NoProfile -Command "try { $c = New-Object System.Net.Sockets.TcpClient('127.0.0.1', 3000); $c.Close(); exit 0 } catch { exit 1 }"
if errorlevel 1 (
  echo [2/3] Launching Next.js Web App on port 3000...
  start "VTU Report Studio Web (Port 3000)" /D "%ROOT_DIR%web" cmd /k npm start
) else (
  echo [2/3] Next.js Web App already listening on port 3000.
)

echo [3/3] Waiting for services to become ready...
powershell -NoProfile -Command "$deadline = (Get-Date).AddSeconds(20); while ((Get-Date) -lt $deadline) { $r1 = $false; $r2 = $false; try { $c1 = New-Object System.Net.Sockets.TcpClient('127.0.0.1', 4000); $c1.Close(); $r1 = $true } catch {}; try { $c2 = New-Object System.Net.Sockets.TcpClient('127.0.0.1', 3000); $c2.Close(); $r2 = $true } catch {}; if ($r1 -and $r2) { exit 0 }; Start-Sleep -Milliseconds 500 }; exit 1"

REM Locate Brave Browser and launch http://localhost:3000
set "BRAVE_EXE="
if exist "%ProgramFiles%\BraveSoftware\Brave-Browser\Application\brave.exe" set "BRAVE_EXE=%ProgramFiles%\BraveSoftware\Brave-Browser\Application\brave.exe"
if not defined BRAVE_EXE if exist "%ProgramFiles(x86)%\BraveSoftware\Brave-Browser\Application\brave.exe" set "BRAVE_EXE=%ProgramFiles(x86)%\BraveSoftware\Brave-Browser\Application\brave.exe"
if not defined BRAVE_EXE if exist "%LocalAppData%\BraveSoftware\Brave-Browser\Application\brave.exe" set "BRAVE_EXE=%LocalAppData%\BraveSoftware\Brave-Browser\Application\brave.exe"
if not defined BRAVE_EXE (
  for /f "delims=" %%B in ('where brave 2^>nul') do (
    if not defined BRAVE_EXE set "BRAVE_EXE=%%B"
  )
)

echo.
if defined BRAVE_EXE (
  echo Opening http://localhost:3000 in Brave...
  start "" "%BRAVE_EXE%" "http://localhost:3000"
) else (
  echo [WARN] Brave not found in standard folders; opening default browser...
  start "" "http://localhost:3000"
)

echo.
echo Both services were launched in separate windows.
echo Close those two terminal windows when you want to stop the servers.
timeout /t 4 >nul
endlocal
