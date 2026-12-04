@echo off
rem  Darts-Minigames-Agent starten - zum Doppelklicken unter Windows.
rem
rem  Warum es diese Datei gibt: Windows fuehrt .ps1-Dateien beim Doppelklick
rem  nicht aus, sondern oeffnet sie im Editor. Die Ausfuehrungsrichtlinie steht
rem  ab Werk auf "Restricted". Dieser Starter umgeht das nur fuer diesen einen
rem  Lauf (-ExecutionPolicy Bypass) - an den Einstellungen des Rechners aendert
rem  sich nichts.
rem
rem  Diese Datei muss neben agent.ps1 liegen.

setlocal
cd /d "%~dp0"

if not exist "agent.ps1" (
    echo.
    echo   agent.ps1 fehlt - sie muss neben dieser Datei liegen.
    echo   Herunterladen: https://darts.example.org/download/agent.ps1
    echo.
    pause
    exit /b 1
)

rem  Die Adresse der Webseite steht schon in agent.ps1 - sie wird beim
rem  Herunterladen dort eingetragen. Fehlt hier nur noch das Board.
rem
rem  Wer nicht bei jedem Start antworten will, traegt seine Board-Adresse
rem  zwischen die Anfuehrungszeichen ein, z. B.:  set "BOARD=192.168.0.10"
set "BOARD="

set "ARGS="
if not "%BOARD%"=="" set "ARGS= -Board %BOARD%"

powershell -NoProfile -ExecutionPolicy Bypass -File "agent.ps1"%ARGS%

echo.
echo   Der Agent wurde beendet.
pause
