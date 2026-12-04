@echo off
rem  Start the Darts Minigames agent (Python) - double-click it on Windows.
rem
rem  The counterpart to start-agent.cmd, just for the Python agent. If you have
rem  Python on the computer anyway, you can use it - it hangs on the Board
rem  Manager's WebSocket and sees every dart the same instant.
rem  Without Python, use start-agent.cmd; it only needs PowerShell.
rem
rem  This file must sit next to agent.py and board.py.

setlocal
cd /d "%~dp0"

if not exist "agent.py" goto missing
if not exist "board.py" goto missing

rem  py is the Windows launcher, found even without a PATH entry;
rem  without it we try python.
where py >nul 2>nul && set "PY=py -3"
if not defined PY where python >nul 2>nul && set "PY=python"
if not defined PY (
    echo.
    echo   Python is not installed or cannot be found.
    echo   Either get it from python.org ^(tick "Add to PATH" during setup^)
    echo   or use start-agent.cmd - that needs no Python.
    echo.
    pause
    exit /b 1
)

rem  The website's address is already in agent.py - it is filled in there on
rem  download. All that is missing here is the board.
rem
rem  If you don't want to answer on every start, put your board address
rem  between the quotes, e.g.:  set "BOARD=192.168.0.10"
set "BOARD="

set "ARGS="
if not "%BOARD%"=="" set "ARGS= --board %BOARD%"

%PY% agent.py%ARGS%

echo.
echo   The agent has stopped.
pause
exit /b 0

:missing
echo.
echo   agent.py or board.py is missing - both must sit next to this file.
echo   Download:
echo     https://darts.example.org/download/agent.py
echo     https://darts.example.org/download/board.py
echo.
pause
exit /b 1
