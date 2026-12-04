# Connecting a board to Darts Minigames

> **Running Darts Minigames yourself at home?** Then you need almost none of this.
> Open the page over `http://` from that computer (`http://localhost:8080`, or
> `http://<its address>:8080` from a tablet), choose
> [option 1](#option-1--direct-nothing-else), enter your board's address, done.
> Page and board are on the same network, so the browser talks to the board
> directly – in any browser, without a prompt. The rest of this guide is for the
> other case.

Here Darts Minigames runs on a server on the internet; your Autodarts board is at
home. There are several ways to bring the two together. **You only need one.**

They all end in the same place: click **Board** in the bar, pick the option at the
top, enter the address or code below it, then **Connect**. Your choice is saved
in your browser.

---

## Which option is mine?

| | Option | What you need | Browser |
|---|---|---|---|
| 0 | [No board – by hand](#option-0--no-board-by-hand) | nothing | all |
| 1 | [Direct, nothing else](#option-1--direct-nothing-else) | Chrome or Edge | only these |
| 2 | [Via the agent](#option-2--via-the-agent) | start a script | all |
| 3 | [Agent running permanently](#option-3--agent-running-permanently) | option 2, set up once | all |
| 4 | [Direct, but over https](#option-4--direct-but-over-https) | own domain + proxy | all |

**In short:**

* **Mac or Linux?** Option 2, **Shell** variant. Nothing to install.
* **Windows?** Option 2, **PowerShell** variant. Nothing to install either.
  If you would rather download a ready-made package: the **Windows package** variant.
* **Already have Python?** Option 2, **Python** variant – it notices every throw
  a touch sooner.
* **Don't want to download anything?** Two options: option 1 in Chrome and Edge
  (this device must then be on the same network as the board), or option 2 with
  the **bookmark** – that works in any browser.
* **No board, just fancy the games?** Option 0.
* **Phone, tablet, different network?** Only via the agent (option 2).

Every system has at least one agent variant that needs **nothing extra
installed**.

**You never have to enter the address of the website.** When you download a
script here, the server fills it in as it serves the file – namely the address
you currently have the page open under. All that is left is the address of your
own board. You can still override it with `--server` or `-Server` if you run a
second instance.

---

## Why there is anything to do at all

Darts Minigames is served over `https://`. Your Board Manager speaks `http://` on
your home network. Browsers block `http` requests from an `https` page
("mixed content") – that is the only reason it doesn't simply work. The network
is not the problem: your computer could reach the board.

Option 1 uses an exception Chrome offers for exactly this case. Option 4 removes
the cause by making the board itself speak `https`. The agent sidesteps the whole
thing, because then the browser never talks to the board at all.

CORS, by the way, is not an obstacle: the Autodarts Board Manager sends
`Access-Control-Allow-Origin: *` by itself and also answers preflights.

---

## Option 0 – No board, by hand

You don't need this guide at all. In the **Board** window choose
*By hand* and place the darts by clicking on the board. Clicking just outside
counts as a miss, then **Next**. A placed dart can be moved, or taken off again
with **Undo**.

Every game mode works fully this way – online against someone else too. If you
have no board, you play with the mouse.

---

## Option 1 – Direct, nothing else

The simplest option, and the only one with no file at all: the browser talks to
the board itself.

**What you need:** Chrome or Edge. Nothing else.

1. The Board Manager is running and you know its address on your home network
   (e.g. `192.168.0.10`). If no port is given, Darts Minigames uses `3180`.
2. In the Board window choose **Direct – board on the same Wi-Fi**, enter the address, **Connect**.
3. Chrome asks once whether the page may access devices on the local network –
   allow it. It remembers the answer.

The browser then polls the board about three times a second.

**Nothing needs setting up on the board.** No certificate, no proxy, no setting.
That used to be different: the older mechanism (Private Network Access) required
the device to send its own header in the response. The new *Local Network
Access* from Chrome 142 replaced it – now it is enough for **the page** to
announce the request beforehand, and Darts Minigames does that:

```js
fetch("http://192.168.0.10:3180/api/state", { targetAddressSpace: "local" })
```

This announcement also exempts the request from the mixed-content block – which
is why an `https` page can reach an `http` board here, which would otherwise be
forbidden.

**Limits of this option:**

* Firefox and Safari don't know this announcement. When the page comes over
  `https://`, it stays blocked there. (A page over `http://` from your own home
  network has nothing to announce – see the note at the top.)
* Browser and board must be on the **same network**. It won't work from your
  phone when you're out.
* Chrome has reworked this permission several times already. It may be called
  something else again tomorrow.

If it doesn't work: option 2. It doesn't depend on any browser whims.

---

## Option 2 – Via the agent

A small script runs at your place next to the board and connects **from the
inside out** to Darts Minigames. No port is opened, no port forwarding is needed,
no certificate, and it works in every browser – even from a phone that isn't on
the same network.

The Board window has two entries for this: **Bookmark – no download** for the
bookmark and **Agent – download** for the scripts. Both report under a code;
they only differ in what runs at your place.

The agent comes in five variants. They do the same thing and are
interchangeable; the only difference is what your computer already brings along.

| Variant | Runs on | Needs | Notices a throw after | |
|---|---|---|---|---|
| [Bookmark](#bookmark-any-browser-nothing-to-download) | any browser | nothing at all | immediately | **nothing to download** |
| [Shell](#shell-macos-linux) | macOS, Linux | just `curl` – built in | ≤ 0.25 s | **recommended on Mac and Linux** |
| [PowerShell](#powershell-windows) | Windows | just PowerShell – built in | ≤ 0.25 s | **recommended on Windows** |
| [Windows package](#windows-package-python-included) | Windows | nothing, brings Python along | immediately | ready-made package, ~12 MB |
| [Python](#python-macos-linux-windows) | all three | Python 3.7 | immediately | if you already have Python |

**If in doubt, take the recommended one.** Both work without installing anything,
and that is exactly the point: a fellow player should be able to download two
files and get going.

The Python variant listens on the Board Manager's WebSocket and learns about
every throw the instant it happens. The other two ask four times a second – on a
home network that costs next to nothing, and the browser does the same in
option 1. **This head start alone isn't worth installing anything for**; you
won't notice it while playing. If you have Python anyway, feel free to use it.

The **bookmark** needs no file at all – it is the same deal, only the browser
does the work instead of a script.

**Where to get the files:** in the Board window, choose **Agent – download**. Every
file is listed there with a short description, and the server fills in its own
address as it hands the file out – that is the way to take. The links below point
to the same files in this repository; they still carry the placeholder
`https://darts.example.org`, so start them with `--server https://<your server>`
(PowerShell: `-Server`), or use the Board window after all.

**Common to all the others:** the address of this website is already in the
script – it is filled in when you download it. All you enter is the address of
your board. On start the agent shows a code; enter it in the Board window under
**Agent – download**. The agent's window must stay open while you play (or see
[option 3](#option-3--agent-running-permanently)).

---

### Bookmark (any browser, nothing to download)

> **If you don't want to download anything at all.**

A bookmark in your browser's bar that you click **on your Board Manager's
page**. No file, no script, no installation – and it works in every browser,
Firefox and Safari included.

**Why this works:** on the Board Manager's page the bookmark has the same origin
as the board. So neither the mixed-content block nor a permission prompt applies –
the two obstacles that make it necessary to start anything else in the first
place.

1. In the Board window choose **Bookmark – no download**. A code is generated
   and is already in the field.
2. **Drag** the blue button **into the bookmarks bar** (don't click it). If the
   bar isn't visible: `Ctrl`+`Shift`+`B`, on a Mac `Cmd`+`Shift`+`B`.
3. Click **Connect** here.
4. Open your Board Manager's page, e.g. `http://192.168.0.10:3180`.
5. Click the bookmark there. "connected" appears in the bottom right.

The Board Manager's window must stay open – just like the black window with the
agent. It may, however, **sit in the background**: throws arrive via the board's
WebSocket and wake the page. Only start, stop and reset from the browser can then
become sluggish, because their way back depends on the heartbeat, and a hidden
window throttles that.

Clicking the bookmark a second time ends the connection, as does the **end**
button in the display at the bottom right.

**What's inside:** the readable text is [`static/bridge.js`](../static/bridge.js),
and every server serves it at `/bridge.js`. The bookmark is exactly this text with
the code and the server's address filled in – nothing is loaded afterwards.

**If nothing happens:** some pages forbid their own scripts from contacting other
addresses (Content Security Policy). Should the Board Manager do that, the
display stays at "Darts Minigames not reachable" – then only one of the script
variants will help.

---

### Shell (macOS, Linux)

> **Recommended if you have a Mac or Linux.**

**What you need:** nothing to install. A POSIX shell and `curl`; both are present
on every Mac and practically every Linux installation. If `curl` is missing, the
script uses `wget`.

1. Get the files:

   | File | | what for |
   |---|---|---|
   | [agent.sh](../agent/agent.sh) | required | The agent itself. Asks your board for its state and passes it on unchanged to Darts Minigames; start, stop and reset go back to the board. Shows the code on start. |
   | [start-agent-shell.command](../agent/start-agent-shell.command) | double-click, macOS | Starts `agent.sh` in Terminal. Not needed on Linux. |

2. Start it:

   ```
   sh agent.sh --board 192.168.0.10
   ```

   Without `--board` it asks for it. On a Mac you can also double-click
   `start-agent-shell.command`; this is needed once beforehand:

   ```
   chmod +x start-agent-shell.command
   ```

   On the first double-click the Gatekeeper warning appears. Right-click the
   file → **Open**, confirm once.

3. Enter the code shown in the Board window under **Agent – download**.

**Why this works without `jq`:** the board's state isn't parsed at all, it is
passed through unchanged – the board's response goes as a whole into the `state`
field. Only Darts Minigames' response needs reading, and it is so small and so
fixed in shape that `sed` is enough.

---

### PowerShell (Windows)

> **Recommended if you have Windows.**

**What you need:** Windows 10 or 11. **No Python.** PowerShell comes built in.

1. Put both files in the same folder (e.g. `Documents\darts-minigames`):

   | File | | what for |
   |---|---|---|
   | [agent.ps1](../agent/agent.ps1) | required | The agent itself. Asks your board for its state four times a second and reports it to Darts Minigames; it passes start, stop and reset from the browser on to the board. Shows the code on start. |
   | [start-agent.cmd](../agent/start-agent.cmd) | recommended | Starts `agent.ps1` with a double-click. Without this file you have to type the command yourself (see below). |

   You'll also find them in the Board window: choose **Agent – download**, and the files
   are listed below with the same description.

2. **Double-click `start-agent.cmd`.** It only asks for your board – the script
   already knows where Darts Minigames is:

   ```
   Address of your Board Manager (e.g. 192.168.0.10): 192.168.0.10
   ```

3. The window shows a code, e.g. `K7M2QX5B`. It stays the same – it is kept in
   `.darts-minigames-code` next to the script.

4. In the Board window choose **Agent – download**, enter the code, **Connect**. Done. The
   black window must stay open while you play.

#### Why `start-agent.cmd` and not `agent.ps1` directly?

Windows doesn't run `.ps1` files on double-click, it opens them in an editor –
the execution policy is set to `Restricted` out of the box. The starter gets
round that **for this one run only**; nothing about your computer's settings
changes.

If you'd rather type it yourself, you can of course:

```powershell
powershell -ExecutionPolicy Bypass -File .\agent.ps1 -Board 192.168.0.10
```

#### Setting the board permanently

If you don't want to answer every time: open `start-agent.cmd` in an editor and
fill in the one line.

```bat
set "BOARD=192.168.0.10"
```

Setting up a WebSocket in Windows PowerShell 5.1 is tricky and error-prone, which
is why this variant polls instead of listening.

---

### Windows package (Python included)

> **For anyone who prefers a ready-made package to a script.**

A ZIP with everything inside: the agent and its own Python runtime. Nothing is
installed, nothing is written to the registry, and any Python already on the
computer is left untouched. Deleting the folder removes everything without a
trace.

**What you need:** Windows (64-bit) and ~12 MB of space.

1. Download `darts-minigames-agent-windows.zip` from the Board window
   (**Agent – download**). It is not in the repository: the operator builds it
   once on the server with `tools/build-windows-package.sh`. If it is missing
   there, use the PowerShell variant – it needs nothing either.
2. **Extract it fully** – right-click → *Extract All*. Windows shows ZIP files
   like folders but doesn't extract them; started from there, the agent can't
   find its runtime. The starter tells you if that happens.
3. Double-click **`start darts-minigames agent.cmd`**.
4. It asks for the board address, then the code appears.

On first start the SmartScreen filter may complain, because none of it is signed
with a bought certificate: *More info* → *Run anyway*.

**What's inside:** `runtime\` is the unmodified embeddable distribution of
Python 3.14.7 from python.org (licence in `runtime\LICENSE.txt`), next to it
`agent.py` and `board.py`. The package is built with
`tools/build-windows-package.sh`; the runtime's checksum is in the script and is
verified on every build.

---

### Python (macOS, Linux, Windows)

> **Makes sense if you already run Python** – or want it anyway. You don't need
> it just for Darts Minigames; that is what the Shell and PowerShell variants are for.

The only variant that listens on the board's WebSocket and so notices every
throw without delay.

**What you need:** Python 3.7 or newer on a computer on your home network that is
running while you play. On Linux it is almost always there already, on macOS it
comes with `xcode-select --install`, on Windows from
**<https://www.python.org/downloads/>** (tick **"Add python.exe to PATH"** during
setup – otherwise the command prompt won't find it later).

Check whether you already have it:

```
python3 --version        # macOS, Linux
py -3 --version          # Windows
```

#### Setting up

1. Put these files in the same folder:

   | File | | what for |
   |---|---|---|
   | [agent.py](../agent/agent.py) | required | The agent itself. Reports the board's state to Darts Minigames and passes start, stop and reset back to the board. Shows the code on start. |
   | [board.py](../agent/board.py) | required | The connection to the Board Manager – a WebSocket client that notices every throw the instant it happens. `agent.py` loads it on start; if it is missing, the agent won't run. |
   | [start-agent.command](../agent/start-agent.command) | double-click, macOS | Starts `agent.py` in Terminal. |
   | [start-agent-python.cmd](../agent/start-agent-python.cmd) | double-click, Windows | Starts `agent.py` in the command prompt. Finds Python by itself (`py`, otherwise `python`) and tells you if there is none. |

   `board.py` isn't optional, it is required – which is why it is in the list.
   You only need the starter for your own system.

2. Start it – either with the board given:

   ```
   python3 agent.py --board 192.168.0.10
   ```

   or without; then it asks for it:

   ```
   python3 agent.py
   ```

   On macOS you can also double-click `start-agent.command`. Needed once for
   that to work:

   ```
   chmod +x start-agent.command
   ```

   On first start the Gatekeeper warning appears. Right-click the file →
   **Open**, confirm once.

3. The agent shows a code. Enter it in the Board window under **Agent – download**,
   **Connect**.

#### Nothing gets installed

Both scripts make do with the standard library. No `pip`, no virtual
environment, no dependencies. Two files, that's it.

---

## Option 3 – Agent running permanently

If the agent should run along with the computer instead of you starting it before
every game. If the server goes down briefly, the agent keeps retrying by itself.

### Windows – Task Scheduler

1. `Win`+`R`, `taskschd.msc`, **Create Task**.
2. **General** tab: give it a name, choose *Run whether user is logged on or not*
   so that no window opens.
3. **Triggers** tab: New → *At startup*.
4. **Actions** tab: New → program `powershell.exe`, arguments:

   ```
   -NoProfile -ExecutionPolicy Bypass -File "C:\path\to\agent.ps1" -Board 192.168.0.10
   ```

5. **Settings** tab: tick *If the task fails, restart every*.

For the simple case this is enough too: put a shortcut to `start-agent.cmd` in
the Startup folder (`Win`+`R`, `shell:startup`). A black window will then open at
every sign-in, though.

### Linux – systemd

`/etc/systemd/system/darts-minigames-agent.service`:

```ini
[Unit]
Description=darts-minigames agent
After=network-online.target
Wants=network-online.target

[Service]
ExecStart=/bin/sh /opt/darts-minigames-agent/agent.sh --board 192.168.0.10
WorkingDirectory=/opt/darts-minigames-agent
Restart=always
RestartSec=5
User=darts

[Install]
WantedBy=multi-user.target
```

For the Python variant use instead:

```ini
ExecStart=/usr/bin/python3 /opt/darts-minigames-agent/agent.py --board 192.168.0.10
```

```
sudo systemctl enable --now darts-minigames-agent
journalctl -u darts-minigames-agent -f      # also shows the code
```

`WorkingDirectory` matters: `.darts-minigames-code` lives there, and only if the
agent finds it does your code stay the same across restarts.

### macOS – Login Items

System Settings → **General** → **Login Items** → add the starter for your
variant: `start-agent-shell.command` or `start-agent.command`.

### Docker – for a NAS or Raspberry Pi

No image of your own needed, the container fetches the files itself. Replace
`https://darts.example.org` with the address of the Darts Minigames server you
play on – then the downloaded agent already knows it:

```
docker run -d --name darts-minigames-agent --restart unless-stopped \
  -v darts-minigames-agent:/data -w /data alpine \
  sh -c 'apk add --no-cache curl >/dev/null &&
         wget -q -O agent.sh https://darts.example.org/download/agent.sh &&
         exec sh agent.sh --board 192.168.0.10'
```

The Shell variant makes do with the bare `alpine` image here – all it needs is
`curl`. If you prefer the Python variant:

```
docker run -d --name darts-minigames-agent --restart unless-stopped \
  -v darts-minigames-agent:/data -w /data python:3-alpine \
  sh -c 'wget -q -O agent.py https://darts.example.org/download/agent.py &&
         wget -q -O board.py https://darts.example.org/download/board.py &&
         exec python agent.py --board 192.168.0.10'
```

`docker logs darts-minigames-agent` shows the code. The named volume makes sure it
stays the same across restarts.

---

## Option 4 – Direct, but over https

Here the board gets a real certificate of its own. After that there is no mixed
content any more and it works in every browser without a prompt. The most
involved option – and the only direct one that doesn't depend on Chrome.

**What you need:** a domain whose DNS you can edit, and a computer on your home
network that can run next to the board (the same one is fine).

1. **DNS:** create an A record pointing to the board's *local* address, e.g.
   `board.yourdomain.com` → `192.168.0.10`. A private IP in public DNS is
   allowed; nothing becomes reachable from outside that way.
2. **Certificate:** have it issued via the **DNS-01** challenge. It needs no
   reachability from the internet – which is exactly why it works here. Caddy
   does this itself if you give it DNS access.
3. **Put a proxy in front.** An example `Caddyfile` is in the same folder:

```
board.yourdomain.com {
    tls {
        dns <your-dns-provider> <api-token>
    }
    reverse_proxy 192.168.0.10:3180
}
```

4. In the Board window choose **Direct – board on the same Wi-Fi** and enter `https://board.yourdomain.com`
   (with `https://` in front, otherwise `http` is assumed).

**Note:** the certificate expires after 90 days. Caddy renews it by itself as
long as it is running – run it as a service, not in a terminal.

---

## The code, and what it means

On first start the agent creates an 8-character code and keeps it in
`.darts-minigames-code` next to the script. With `--code` (Python) or `-Code`
(PowerShell) you set your own; deleting the file creates a new one.

**Anyone who knows the code sees your throws and can start, stop and reset your
board.** There is no login – the code *is* the secret. Among friends that is
fine; it doesn't belong in a public chat.

It can't be guessed: 8 characters from 32 make roughly 1e12 possibilities, drawn
from the system's randomness, and the server also slows down attempts.

---

## How often the agent reports

When a browser is attached to your code, the agent reports every change
immediately and otherwise once a second – this beat is also the **way back** for
start/stop/reset, which is why it is short. When nobody is watching, it drops back
to every 5 seconds, a fifth of the load. An opened browser brings it straight back
to the fast beat.

You still don't wait when opening the page: the server keeps the last reported
state ready.

Both intervals can be adjusted: `--interval` / `--idle` (Python),
`-Interval` / `-Idle` (PowerShell).

---

## Troubleshooting

| What the Board window says | What's behind it |
|---|---|
| "Board not reachable" | Option 1: the browser can't reach the board. Wrong address, board off, different network – or the browser is blocking (see option 1). |
| "Darts Minigames not reachable" | The server isn't answering. Not the agent's fault. |
| "waiting for the agent for code …" | The code is right, but nobody is reporting. Is the agent window still running? Does it show the same code? |
| "Agent connected, board reports an error: …" | The agent is running and reaches Darts Minigames, but can't reach the board itself. The message after it is the board's. |
| "invalid Agent ID" | Fewer than 6 or more than 16 characters, or special characters. |

**The shell says "Permission denied":** the script isn't executable. Either run
`sh agent.sh …` instead of `./agent.sh`, or `chmod +x agent.sh` once.

**The shell says "Neither curl nor wget found":** a very stripped-down system.
Install `curl` (`apt install curl`, `apk add curl`) or use the Python variant.

**PowerShell says the file "cannot be loaded":** you started `agent.ps1`
directly instead of via `start-agent.cmd`. Use the starter.

**PowerShell says something about TLS or "The request was aborted":** a very old
Windows version. The script turns on TLS 1.2 itself; if that doesn't help,
Windows updates are missing.

**The code changes on every start:** the script can't write
`.darts-minigames-code` – it is in a folder without write permission. Move it to
your Documents.

---

## For the operator: Darts Minigames behind nginx

Only the agent needs anything from the server at all – options 1 and 4 make do
with the static files.

Two things matter: the SSE stream on `/api/stream` must not be buffered,
otherwise nothing ever reaches the browser. And the proxy must not overwrite the
application's cache headers, otherwise after an update it serves old JavaScript
files with new HTML – the page then stays blank.

```nginx
server {
    server_name darts-minigames.example.org;
    listen 443 ssl;
    # ssl_certificate ... (Let's Encrypt)

    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        expires off;                  # the application sets its own headers
        proxy_cache off;
    }

    location /api/stream {
        proxy_pass http://127.0.0.1:8080;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_buffering off;          # without this the SSE stream stalls
        proxy_read_timeout 1h;        # otherwise the connection keeps dropping
    }
}
```

`server.py` also sends `X-Accel-Buffering: no`, which nginx respects too – the
`location` above is the more reliable way.

### Required: set TRUSTED_PROXIES

Behind a proxy, all requests look as if they came from the same address. The
server's rate limit then counts all users together. For it to count per user
again, the server has to know which sender it may trust for `X-Forwarded-For`:

    Environment=TRUSTED_PROXIES=<IP of the nginx>

in `/etc/systemd/system/darts-minigames.service`, then `systemctl daemon-reload`
and `systemctl restart darts-minigames`. Taken over unchecked, the header would
defeat the limit, hence the explicit list.

### Which files the server serves

Under `/download/` the server hands out the agent files from `agent/`, so that
the guide can say where to get them:

    agent.py   board.py   agent.ps1   agent.sh
    start-agent.cmd   start-agent-python.cmd
    start-agent.command   start-agent-shell.command
    darts-minigames-agent-windows.zip (built with tools/build-windows-package.sh)

This is a fixed list in `server.py` (`Handler.DOWNLOADS`), not a directory –
anything not listed there isn't served. Offering a new file means adding an
entry.

### What the server limits itself

| Limit | Value | against what |
|---|---|---|
| request body | 64 KB | a single large request eating up memory |
| simultaneous rooms | 200 | made-up codes making memory grow |
| open SSE streams | 120 in total, 8 per room | every stream costs a thread |
| requests per address | 20/s, burst 60 | trying out codes |
| code length | 6 to 16 characters | codes that are too short would be guessable |
| chat line | 400 characters | the history stays in memory |
| chat history per lobby | 40 lines | ditto – a reload doesn't need to rescue more |

### What the server does *not* do

There is **no login**. The agent code is also the secret: anyone who knows it
sees the throws and can start, stop and reset the board. Together with the rate
limit, trying codes out is hopeless. Still: the code doesn't belong in public
chats, and whoever plays along can also control things.
