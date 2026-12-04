@echo off
rem  Start the Darts Minigames agent - double-click it on Windows.
rem
rem  Why this file exists: Windows does not run .ps1 files on double-click, it
rem  opens them in the editor. The execution policy is "Restricted" out of the
rem  box. This starter bypasses that for this one run only
rem  (-ExecutionPolicy Bypass) - the computer's settings are not changed.
rem
rem  This file must sit next to agent.ps1.

setlocal
cd /d "%~dp0"

if not exist "agent.ps1" (
    echo.
    echo   agent.ps1 is missing - it must sit next to this file.
    echo   Download: https://darts.example.org/download/agent.ps1
    echo.
    pause
    exit /b 1
)

rem  The website's address is already in agent.ps1 - it is filled in there on
rem  download. All that is missing here is the board.
rem
rem  If you don't want to answer on every start, put your board address
rem  between the quotes, e.g.:  set "BOARD=192.168.0.10"
set "BOARD="

set "ARGS="
if not "%BOARD%"=="" set "ARGS= -Board %BOARD%"

powershell -NoProfile -ExecutionPolicy Bypass -File "agent.ps1"%ARGS%

echo.
echo   The agent has stopped.
pause
