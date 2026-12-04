<#
.SYNOPSIS
    Darts-Minigames-Agent fuer Windows - verbindet ein Autodarts-Board mit der Webseite.

.DESCRIPTION
    Dasselbe wie agent.py, nur ohne Python: laeuft im Heimnetz neben dem Board,
    liest dessen Zustand und meldet ihn ausgehend per HTTPS an Darts Minigames. Nach
    aussen wird kein Port geoeffnet und kein Zertifikat gebraucht - die
    Verbindung geht immer von hier los.

    Befehle aus dem Browser (Start/Stop/Reset) kommen als Antwort auf die eigene
    Meldung zurueck und werden dann lokal ans Board geschickt.

    Unterschied zu agent.py: dort haengt der Agent an der WebSocket des
    Board-Managers und erfaehrt jeden Wurf im selben Augenblick. Hier wird
    stattdessen viermal je Sekunde nachgefragt. Das ist im Heimnetz billig -
    der Browser macht es im Weg "Direkt zum Board" genauso - und spart den
    ganzen WebSocket-Aufbau, der in Windows PowerShell 5.1 heikel ist.
    Spuerbar ist der Unterschied nicht: ein Pfeil steht nach hoechstens einer
    Viertelsekunde auf dem Schirm.

.PARAMETER Server
    Andere Adresse von Darts Minigames. Die uebliche steht oben im Skript unter
    $ServerVorgabe und wird beim Herunterladen von der Seite selbst eingetragen.

.PARAMETER Board
    Board-Manager im Heimnetz, z. B. 192.168.0.10 oder 192.168.0.10:3180
    Fehlt er, fragt das Skript danach.

.PARAMETER Code
    Fester Code statt des gemerkten. Sonst wird beim ersten Start einer
    erzeugt und in .darts-minigames-code neben dem Skript gemerkt.

.PARAMETER Interval
    Takt in Sekunden, in dem das Board gefragt wird (Standard 0.25).

.PARAMETER Idle
    Takt in Sekunden, solange niemand zusieht (Standard 5).

.EXAMPLE
    .\agent.ps1 -Board 192.168.0.10

.NOTES
    Laeuft in Windows PowerShell 5.1 (ab Werk auf jedem Windows 10/11) und in
    PowerShell 7. Es wird nichts installiert und nichts in die Registry
    geschrieben. Beenden mit Strg+C.
#>
[CmdletBinding()]
param(
    [string] $Server,
    [string] $Board,
    [string] $Code,
    [double] $Interval = 0.25,
    [double] $Idle = 5.0
)

Set-StrictMode -Version 2.0
$ErrorActionPreference = 'Stop'

# Windows PowerShell 5.1 spricht ab Werk noch TLS 1.0 - damit weist jeder
# heutige Server die Verbindung ab. Einmal geraderuecken, schadet auch in 7 nicht.
try {
    [Net.ServicePointManager]::SecurityProtocol =
        [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
} catch { }

# Adresse der Webseite. Laedt man dieses Skript dort herunter, traegt der Server
# hier die Adresse ein, unter der er gerade erreicht wurde - eintragen muss man
# also nur noch sein eigenes Board. Mit -Server laesst sie sich uebergehen.
$ServerVorgabe = 'https://darts.example.org'

$Alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'   # ohne I/O/0/1, die verliest man
$CodeFile = Join-Path $PSScriptRoot '.darts-minigames-code'
$Commands = @{ start = 'PUT'; stop = 'PUT'; reset = 'POST' }

# ---------------------------------------------------------------- Werkzeug --

function Get-AgentCode {
    <# Gemerkten Code holen oder einen neuen erzeugen.

       8 Zeichen aus 32 sind rund 1e12 Moeglichkeiten. Zusammen mit der
       Ratenbegrenzung im Server ist Durchprobieren damit aussichtslos - und
       der Zufall kommt aus dem Kryptografie-Generator, nicht aus Get-Random. #>
    if ($script:Code) { return $script:Code.Trim().ToUpper() }

    if (Test-Path -LiteralPath $CodeFile) {
        $vorhanden = (Get-Content -LiteralPath $CodeFile -Raw -ErrorAction SilentlyContinue)
        if ($vorhanden) {
            $vorhanden = $vorhanden.Trim().ToUpper()
            if ($vorhanden) { return $vorhanden }
        }
    }

    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try {
        $bytes = New-Object byte[] 8
        $rng.GetBytes($bytes)
        $neu = -join ($bytes | ForEach-Object { $Alphabet[$_ % $Alphabet.Length] })
    } finally {
        $rng.Dispose()
    }

    try {
        Set-Content -LiteralPath $CodeFile -Value $neu -Encoding ASCII
    } catch {
        # Nicht schreibbar (z. B. Skript liegt im Download-Ordner ohne Rechte):
        # der Code gilt dann nur fuer diesen Lauf.
        Write-Warning "Code konnte nicht gemerkt werden - er gilt nur fuer diesen Lauf."
    }
    return $neu
}

function Resolve-BoardHost {
    param([string] $Value)
    $v = $Value.Trim()
    $v = $v -replace '^https?://', ''     # wer die Adresse aus dem Browser kopiert
    $v = $v.TrimEnd('/')
    if ($v -notmatch ':\d+$') { $v = "$v`:3180" }
    return $v
}

function Resolve-ServerUrl {
    param([string] $Value)
    $v = $Value.Trim().TrimEnd('/')
    if ($v -notmatch '^https?://') { $v = "https://$v" }
    return $v
}

function Get-BoardState {
    <# Zustand des Boards holen. Zurueck kommt immer ein Objekt mit link,
       message und state - wie board.py es in Python liefert, damit der Browser
       bei beiden Agenten dasselbe sieht. #>
    param([string] $BoardHost)
    try {
        $s = Invoke-RestMethod -Uri "http://$BoardHost/api/state" -TimeoutSec 5 -UseBasicParsing
        return @{ link = 'connected'; message = ''; state = $s }
    } catch {
        return @{ link = 'error'; message = $_.Exception.Message; state = $null }
    }
}

function Send-Report {
    <# Zustand melden und die offenen Befehle einsammeln.

       link/message reichen durch, wie es dem Agenten mit dem Board geht - sonst
       saehe der Browser bei einem stummen Board nur "kein Zustand". #>
    param(
        [string] $ServerUrl,
        [string] $AgentCode,
        $State,
        [string] $Link,
        [string] $Message
    )
    $payload = @{
        code    = $AgentCode
        state   = $State
        board   = $Link
        message = $Message
    } | ConvertTo-Json -Depth 20 -Compress

    # Der Umweg ueber Bytes ist Absicht: gibt man PowerShell 5.1 eine
    # Zeichenkette, schickt es sie als ISO-8859-1 und der Server bekommt Muell,
    # sobald ein Umlaut in einer Meldung steht.
    $bytes = [Text.Encoding]::UTF8.GetBytes($payload)

    return Invoke-RestMethod -Uri "$ServerUrl/api/agent/state" -Method Post `
        -ContentType 'application/json; charset=utf-8' -Body $bytes `
        -TimeoutSec 10 -UseBasicParsing
}

function Send-BoardCommand {
    param([string] $BoardHost, [string] $Command)
    $method = $Commands[$Command]
    if (-not $method) { return }
    Invoke-WebRequest -Uri "http://$BoardHost/api/$Command" -Method $method `
        -TimeoutSec 5 -UseBasicParsing | Out-Null
}

# ------------------------------------------------------------------ Start ---

if (-not $Server) { $Server = $ServerVorgabe }
if (-not $Board)  { $Board  = Read-Host 'Adresse deines Board-Managers (z. B. 192.168.0.10)' }
if (-not $Board) {
    Write-Host 'Ohne die Adresse des Boards geht es nicht. Abbruch.' -ForegroundColor Red
    exit 1
}

$ServerUrl = Resolve-ServerUrl $Server
$BoardHost = Resolve-BoardHost $Board
$AgentCode = Get-AgentCode

Write-Host ''
Write-Host '  Darts-Minigames-Agent'
Write-Host "  Board   $BoardHost"
Write-Host "  Server  $ServerUrl"
Write-Host ''
Write-Host '  Code fuer die Webseite:   ' -NoNewline
Write-Host $AgentCode -ForegroundColor Cyan
Write-Host ''
Write-Host '  Im Board-Fenster "Ueber den Agenten" waehlen und diesen Code eintragen.'
Write-Host '  Beenden mit Strg+C.'
Write-Host ''

# ----------------------------------------------------------------- Schleife --

$uhr        = [Diagnostics.Stopwatch]::StartNew()
$letzterRuf = -1000.0
$letzterZustand = $null
$letzterLink    = $null
$gemeldet   = $null      # letzte Stoermeldung, damit sie nicht jede Runde kommt
$beobachtet = $true      # bis der Server sagt, dass niemand zusieht

try {
    while ($true) {
        $schnapp = Get-BoardState $BoardHost
        $jetzt   = $uhr.Elapsed.TotalSeconds

        # Vergleich ueber die JSON-Form: die Zustaende sind verschachtelte
        # Objekte, die PowerShell sonst nur als Referenz vergleichen wuerde.
        $zustandJson = $null
        if ($null -ne $schnapp.state) {
            $zustandJson = $schnapp.state | ConvertTo-Json -Depth 20 -Compress
        }

        # Haengt ein Browser am Raum, wird jede Aenderung sofort gemeldet und
        # sonst einmal je Sekunde - damit Befehle schnell ankommen, denn sie
        # reisen als Antwort auf genau diese Meldung zurueck.
        # Sieht niemand zu, reicht der langsame Takt: es wartet ja keiner.
        $geaendert = ($zustandJson -ne $letzterZustand) -or ($schnapp.link -ne $letzterLink)
        $grenze    = 1.0
        if (-not $beobachtet) { $grenze = $Idle }
        $faellig   = ($jetzt - $letzterRuf) -ge $grenze

        if (($beobachtet -and $geaendert) -or $faellig) {
            $antwort = $null
            try {
                $antwort = Send-Report -ServerUrl $ServerUrl -AgentCode $AgentCode `
                    -State $schnapp.state -Link $schnapp.link -Message $schnapp.message
                if ($null -ne $gemeldet) {
                    Write-Host "verbunden mit $ServerUrl" -ForegroundColor Green
                    $gemeldet = $null
                }
                $letzterZustand = $zustandJson
                $letzterLink    = $schnapp.link
                $letzterRuf     = $jetzt
            } catch {
                $meldung = "Server nicht erreichbar: $($_.Exception.Message)"
                if ($meldung -ne $gemeldet) {
                    Write-Host $meldung -ForegroundColor Yellow
                    $gemeldet = $meldung
                }
                Start-Sleep -Seconds 2
                continue
            }

            # watched fehlt bei aelteren Servern - dann lieber im schnellen Takt bleiben.
            $beobachtet = $true
            if ($null -ne $antwort -and $antwort.PSObject.Properties['watched']) {
                $beobachtet = [bool] $antwort.watched
            }

            if ($null -ne $antwort -and $antwort.PSObject.Properties['cmds'] -and $antwort.cmds) {
                foreach ($befehl in $antwort.cmds) {
                    try {
                        Send-BoardCommand -BoardHost $BoardHost -Command $befehl
                        Write-Host "Befehl $befehl ans Board"
                    } catch {
                        Write-Host "Befehl $befehl fehlgeschlagen: $($_.Exception.Message)" -ForegroundColor Yellow
                    }
                }
            }
        }

        Start-Sleep -Milliseconds ([int]($Interval * 1000))
    }
} finally {
    Write-Host ''
    Write-Host 'Agent beendet.'
}
