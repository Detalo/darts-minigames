<#
.SYNOPSIS
    Darts Minigames agent for Windows - connects an Autodarts board to the website.

.DESCRIPTION
    The same as agent.py, just without Python: runs on the home network next to
    the board, reads its state and reports it outbound over HTTPS to Darts
    Minigames. No port is opened to the outside and no certificate is needed -
    the connection always starts from here.

    Commands from the browser (Start/Stop/Reset) come back as the reply to its
    own report and are then sent to the board locally.

    Difference from agent.py: there the agent hangs on the Board Manager's
    WebSocket and learns of every dart the same instant. Here it polls four
    times a second instead. That is cheap on the home network - the browser
    does exactly the same with a direct connection - and saves the whole
    WebSocket setup, which is fiddly in Windows PowerShell 5.1.
    You cannot feel the difference: a dart is on screen within a quarter of a
    second at most.

.PARAMETER Server
    Different Darts Minigames address. The usual one is at the top of the
    script in $DefaultServer and is filled in by the site itself on download.

.PARAMETER Board
    Board Manager on the home network, e.g. 192.168.0.10 or 192.168.0.10:3180
    If missing, the script asks for it.

.PARAMETER Code
    Fixed Agent ID instead of the remembered one. Otherwise one is created on
    first start and remembered in .darts-minigames-code next to the script.

.PARAMETER Interval
    How often the board is polled, in seconds (default 0.25).

.PARAMETER Idle
    Interval in seconds while nobody is watching (default 5).

.EXAMPLE
    .\agent.ps1 -Board 192.168.0.10

.NOTES
    Runs in Windows PowerShell 5.1 (built into Windows) and in PowerShell 7.
    Nothing is installed and nothing is written to the registry.
    Press Ctrl+C to quit.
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

# Out of the box Windows PowerShell 5.1 still speaks TLS 1.0 - which every
# current server rejects. Set it straight once; does no harm in 7 either.
try {
    [Net.ServicePointManager]::SecurityProtocol =
        [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
} catch { }

# The website's address. If you download this script from there, the server
# fills in the address it was just reached under - so all you have to enter is
# your own board. -Server overrides it.
$DefaultServer = 'https://darts.example.org'

$Alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'   # without I/O/0/1, easily misread
$CodeFile = Join-Path $PSScriptRoot '.darts-minigames-code'
$Commands = @{ start = 'PUT'; stop = 'PUT'; reset = 'POST' }

# ------------------------------------------------------------------- Tools --

function Get-AgentCode {
    <# Fetch the remembered Agent ID or create a new one.

       8 characters from 32 give about 1e12 possibilities. Together with the
       server's rate limiting, guessing is hopeless - and the randomness
       comes from the cryptographic generator, not from Get-Random. #>
    if ($script:Code) { return $script:Code.Trim().ToUpper() }

    if (Test-Path -LiteralPath $CodeFile) {
        $existing = (Get-Content -LiteralPath $CodeFile -Raw -ErrorAction SilentlyContinue)
        if ($existing) {
            $existing = $existing.Trim().ToUpper()
            if ($existing) { return $existing }
        }
    }

    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try {
        $bytes = New-Object byte[] 8
        $rng.GetBytes($bytes)
        $new = -join ($bytes | ForEach-Object { $Alphabet[$_ % $Alphabet.Length] })
    } finally {
        $rng.Dispose()
    }

    try {
        Set-Content -LiteralPath $CodeFile -Value $new -Encoding ASCII
    } catch {
        # Not writable (e.g. the script sits in a download folder without
        # rights): the Agent ID then only holds for this run.
        Write-Warning "The Agent ID could not be saved - it only holds for this run."
    }
    return $new
}

function Resolve-BoardHost {
    param([string] $Value)
    $v = $Value.Trim()
    $v = $v -replace '^https?://', ''     # for anyone copying the address from the browser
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
    <# Fetch the board's state. Always returns an object with link, message
       and state - just as board.py delivers it in Python, so the browser
       sees the same with both agents. #>
    param([string] $BoardHost)
    try {
        $s = Invoke-RestMethod -Uri "http://$BoardHost/api/state" -TimeoutSec 5 -UseBasicParsing
        return @{ link = 'connected'; message = ''; state = $s }
    } catch {
        return @{ link = 'error'; message = $_.Exception.Message; state = $null }
    }
}

function Send-Report {
    <# Report the state and collect the pending commands.

       link/message pass on how the agent is getting on with the board -
       otherwise the browser would only see "no state" for a silent board. #>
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

    # The detour via bytes is deliberate: give PowerShell 5.1 a string and it
    # sends it as ISO-8859-1, and the server receives garbage as soon as a
    # message contains a non-ASCII character.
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

if (-not $Server) { $Server = $DefaultServer }
if (-not $Board)  { $Board  = Read-Host 'Address of your Board Manager (e.g. 192.168.0.10)' }
if (-not $Board) {
    Write-Host "Cannot continue without the board's address. Aborting." -ForegroundColor Red
    exit 1
}

$ServerUrl = Resolve-ServerUrl $Server
$BoardHost = Resolve-BoardHost $Board
$AgentCode = Get-AgentCode

Write-Host ''
Write-Host '  Darts Minigames agent'
Write-Host "  Board   $BoardHost"
Write-Host "  Server  $ServerUrl"
Write-Host ''
Write-Host '  Agent ID for the website:   ' -NoNewline
Write-Host $AgentCode -ForegroundColor Cyan
Write-Host ''
Write-Host '  In the Board window, choose the agent connection and enter this Agent ID.'
Write-Host '  Press Ctrl+C to quit.'
Write-Host ''

# -------------------------------------------------------------------- Loop --

$clock      = [Diagnostics.Stopwatch]::StartNew()
$lastSent   = -1000.0
$lastState  = $null
$lastLink   = $null
$warned     = $null      # last error message, so it does not repeat every round
$watched    = $true      # until the server says nobody is watching

try {
    while ($true) {
        $snap = Get-BoardState $BoardHost
        $now  = $clock.Elapsed.TotalSeconds

        # Compare via the JSON form: the states are nested objects, which
        # PowerShell would otherwise only compare by reference.
        $stateJson = $null
        if ($null -ne $snap.state) {
            $stateJson = $snap.state | ConvertTo-Json -Depth 20 -Compress
        }

        # If a browser is attached to the room, every change is reported at
        # once and otherwise once a second - so commands arrive quickly, since
        # they ride back as the reply to exactly this report.
        # If nobody is watching, the slow rate is enough: nobody is waiting.
        $changed = ($stateJson -ne $lastState) -or ($snap.link -ne $lastLink)
        $limit   = 1.0
        if (-not $watched) { $limit = $Idle }
        $due     = ($now - $lastSent) -ge $limit

        if (($watched -and $changed) -or $due) {
            $reply = $null
            try {
                $reply = Send-Report -ServerUrl $ServerUrl -AgentCode $AgentCode `
                    -State $snap.state -Link $snap.link -Message $snap.message
                if ($null -ne $warned) {
                    Write-Host "connected to $ServerUrl" -ForegroundColor Green
                    $warned = $null
                }
                $lastState = $stateJson
                $lastLink  = $snap.link
                $lastSent  = $now
            } catch {
                $message = "Server unreachable: $($_.Exception.Message)"
                if ($message -ne $warned) {
                    Write-Host $message -ForegroundColor Yellow
                    $warned = $message
                }
                Start-Sleep -Seconds 2
                continue
            }

            # Older servers don't send watched - then better stay at the fast rate.
            $watched = $true
            if ($null -ne $reply -and $reply.PSObject.Properties['watched']) {
                $watched = [bool] $reply.watched
            }

            if ($null -ne $reply -and $reply.PSObject.Properties['cmds'] -and $reply.cmds) {
                foreach ($cmd in $reply.cmds) {
                    try {
                        Send-BoardCommand -BoardHost $BoardHost -Command $cmd
                        Write-Host "Command $cmd sent to the board"
                    } catch {
                        Write-Host "Command $cmd failed: $($_.Exception.Message)" -ForegroundColor Yellow
                    }
                }
            }
        }

        Start-Sleep -Milliseconds ([int]($Interval * 1000))
    }
} finally {
    Write-Host ''
    Write-Host 'Agent stopped.'
}
