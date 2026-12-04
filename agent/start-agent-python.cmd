@echo off
rem  Darts-Minigames-Agent (Python) starten - zum Doppelklicken unter Windows.
rem
rem  Das Gegenstueck zu start-agent.cmd, nur fuer den Python-Agenten. Wer Python
rem  ohnehin auf dem Rechner hat, kann ihn nehmen - er haengt an der WebSocket
rem  des Board-Managers und bekommt jeden Wurf im selben Augenblick mit.
rem  Wer kein Python hat, nimmt start-agent.cmd; das braucht nur PowerShell.
rem
rem  Diese Datei muss neben agent.py und board.py liegen.

setlocal
cd /d "%~dp0"

if not exist "agent.py" goto fehlt
if not exist "board.py" goto fehlt

rem  py ist der Windows-Starter, der auch ohne PATH-Eintrag gefunden wird;
rem  ohne ihn versuchen wir python.
where py >nul 2>nul && set "PY=py -3"
if not defined PY where python >nul 2>nul && set "PY=python"
if not defined PY (
    echo.
    echo   Python ist nicht installiert oder nicht auffindbar.
    echo   Entweder von python.org holen ^(beim Setup "Add to PATH" anhaken^)
    echo   oder start-agent.cmd nehmen - das braucht kein Python.
    echo.
    pause
    exit /b 1
)

rem  Die Adresse der Webseite steht schon in agent.py - sie wird beim
rem  Herunterladen dort eingetragen. Fehlt hier nur noch das Board.
rem
rem  Wer nicht bei jedem Start antworten will, traegt seine Board-Adresse
rem  zwischen die Anfuehrungszeichen ein, z. B.:  set "BOARD=192.168.0.10"
set "BOARD="

set "ARGS="
if not "%BOARD%"=="" set "ARGS= --board %BOARD%"

%PY% agent.py%ARGS%

echo.
echo   Der Agent wurde beendet.
pause
exit /b 0

:fehlt
echo.
echo   agent.py oder board.py fehlt - beide muessen neben dieser Datei liegen.
echo   Herunterladen:
echo     https://darts.example.org/download/agent.py
echo     https://darts.example.org/download/board.py
echo.
pause
exit /b 1
