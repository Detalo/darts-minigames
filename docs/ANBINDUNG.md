# Board an Darts Minigames anbinden

Darts Minigames laeuft auf einem Server im Internet, dein Autodarts-Board steht bei dir
zuhause. Damit beide zusammenkommen, gibt es mehrere Wege. **Du brauchst nur einen.**

Alle enden an derselben Stelle: in der Leiste auf **Board** klicken, oben den Weg
waehlen, darunter Adresse bzw. Code eintragen, **Verbinden**. Die Wahl bleibt in
deinem Browser gespeichert.

---

## Welcher Weg ist meiner?

| | Weg | Was du dafuer brauchst | Browser |
|---|---|---|---|
| 0 | [Ohne Board – von Hand](#weg-0--ohne-board-von-hand) | nichts | alle |
| 1 | [Direkt, ohne alles](#weg-1--direkt-ohne-alles) | Chrome oder Edge | nur diese |
| 2 | [Ueber den Agenten](#weg-2--ueber-den-agenten) | ein Skript starten | alle |
| 3 | [Agent im Dauerbetrieb](#weg-3--agent-im-dauerbetrieb) | Weg 2, einmal eingerichtet | alle |
| 4 | [Direkt, aber ueber https](#weg-4--direkt-aber-ueber-https) | eigene Domain + Proxy | alle |

**Kurzfassung:**

* **Mac oder Linux?** Weg 2, Variante **Shell**. Nichts zu installieren.
* **Windows?** Weg 2, Variante **PowerShell**. Auch nichts zu installieren.
  Wer lieber ein fertiges Paket herunterlaedt: Variante **Windows-Paket**.
* **Python schon da?** Weg 2, Variante **Python** – die bekommt jeden Wurf eine
  Spur frueher mit.
* **Gar nichts herunterladen?** Zwei Wege: Weg 1 in Chrome und Edge (dieses
  Geraet muss dann im selben Netz wie das Board haengen), oder Weg 2 mit dem
  **Lesezeichen** – das geht in jedem Browser.
* **Kein Board, nur Lust auf die Spiele?** Weg 0.
* **Handy, Tablet, anderes Netz?** Nur ueber den Agenten (Weg 2).

Fuer jedes System gibt es mindestens eine Agenten-Variante, die **ohne
Nachinstallieren** auskommt.

**Die Adresse der Webseite musst du nirgends eintragen.** Laedst du ein Skript
hier herunter, traegt der Server sie beim Ausliefern selbst ein – und zwar die,
unter der du die Seite gerade offen hast. Zu tun bleibt nur die Adresse deines
eigenen Boards. Mit `--server` bzw. `-Server` laesst sie sich trotzdem
uebergehen, falls du eine zweite Instanz betreibst.

---

## Warum es ueberhaupt etwas zu tun gibt

Darts Minigames wird ueber `https://` ausgeliefert. Dein Board-Manager spricht im
Heimnetz `http://`. Browser blockieren `http`-Aufrufe aus einer `https`-Seite
("Mixed Content") – das ist der einzige Grund, warum es nicht einfach so geht.
Das Netz ist nicht das Problem: dein Rechner kaeme an das Board heran.

Weg 1 nutzt eine Ausnahme, die Chrome fuer genau diesen Fall anbietet. Weg 4
beseitigt den
Grund, indem das Board selbst `https` spricht. Der Agent geht dem Ganzen aus
dem Weg, weil der Browser dann gar nicht mit dem Board redet.

CORS ist uebrigens keine Huerde: der Autodarts-Board-Manager schickt von sich aus
`Access-Control-Allow-Origin: *` und beantwortet auch Preflights.

---

## Weg 0 – Ohne Board, von Hand

Du brauchst diese Anleitung gar nicht. Im Fenster **Board** den Weg
*Ohne Board – von Hand* waehlen und die Pfeile mit einem Klick auf die Scheibe
setzen. Knapp daneben klicken zaehlt als Fehlwurf, dann **weiter**. Ein gesetzter
Pfeil laesst sich verschieben oder mit **zurueck** wieder abraeumen.

Alle Spielmodi funktionieren damit vollstaendig – auch online gegen jemand
anderen. Wer kein Board hat, spielt eben mit der Maus.

---

## Weg 1 – Direkt, ohne alles

Der einfachste Weg, und der einzige ganz ohne Datei: der Browser spricht selbst
mit dem Board.

**Was du brauchst:** Chrome oder Edge. Sonst nichts.

1. Board-Manager laeuft, du kennst seine Adresse im Heimnetz (z. B. `192.168.0.10`).
   Steht kein Port dabei, nimmt Darts Minigames `3180`.
2. Im Board-Fenster **Direkt zum Board** waehlen, Adresse eintragen, **Verbinden**.
3. Chrome fragt einmal, ob die Seite auf Geraete im lokalen Netz zugreifen darf –
   erlauben. Die Antwort merkt er sich.

Der Browser fragt das Board dann rund dreimal pro Sekunde ab.

**Am Board ist nichts einzurichten.** Kein Zertifikat, kein Proxy, keine
Einstellung. Das war frueher anders: das aeltere Verfahren (Private Network
Access) verlangte vom Geraet einen eigenen Kopf in der Antwort. Die neue
*Local Network Access* ab Chrome 142 hat das abgeloest – jetzt genuegt es, dass
**die Seite** den Aufruf vorher anmeldet, und Darts Minigames tut das:

```js
fetch("http://192.168.0.10:3180/api/state", { targetAddressSpace: "local" })
```

Diese Anmeldung nimmt den Aufruf zugleich von der Mixed-Content-Sperre aus –
deshalb geht eine `https`-Seite hier an ein `http`-Board heran, was sonst
verboten waere.

**Grenzen dieses Wegs:**

* Firefox und Safari kennen diese Anmeldung nicht. Dort bleibt es blockiert.
* Browser und Board muessen im **selben Netz** sein. Vom Handy unterwegs geht es
  nicht.
* Chrome hat diese Erlaubnis schon mehrfach umgebaut. Sie kann morgen wieder
  anders heissen.

Wenn es nicht klappt: Weg 2. Der haengt von keiner Browser-Laune ab.

---

## Weg 2 – Ueber den Agenten

Ein kleines Skript laeuft bei dir neben dem Board und meldet sich **von innen
nach aussen** bei Darts Minigames. Es wird kein Port geoeffnet, keine Portfreigabe
gebraucht, kein Zertifikat, und es funktioniert in jedem Browser – auch vom
Handy aus, das gar nicht im selben Netz haengt.

Den Agenten gibt es dreimal. Sie koennen dasselbe und sind untereinander
austauschbar; unterschiedlich ist nur, was dein Rechner dafuer schon mitbringt.

| Variante | Laeuft auf | Braucht | Merkt einen Wurf nach | |
|---|---|---|---|---|
| [Lesezeichen](#lesezeichen-jeder-browser-nichts-zu-laden) | jeden Browser | gar nichts | sofort | **nichts herunterzuladen** |
| [Shell](#shell-macos-linux) | macOS, Linux | nur `curl` – ab Werk da | ≤ 0,25 s | **empfohlen auf Mac und Linux** |
| [PowerShell](#powershell-windows) | Windows | nur PowerShell – ab Werk da | ≤ 0,25 s | **empfohlen unter Windows** |
| [Windows-Paket](#windows-paket-python-inklusive) | Windows | nichts, bringt Python mit | sofort | fertiges Paket, ~12 MB |
| [Python](#python-macos-linux-windows) | alle drei | Python 3.7 | sofort | wenn Python schon da ist |

**Im Zweifel die empfohlene.** Beide kommen ohne Nachinstallieren aus, und
genau das ist der Punkt: ein Mitspieler soll zwei Dateien herunterladen und
loslegen koennen.

Die Python-Variante haengt an der WebSocket des Board-Managers und erfaehrt
jeden Wurf im selben Augenblick. Die beiden anderen fragen viermal je Sekunde
nach – im Heimnetz kostet das fast nichts, der Browser macht es in Weg 1
genauso. **Nur wegen dieses Vorsprungs lohnt sich das Nachinstallieren nicht**;
beim Spielen ist er nicht zu merken. Wer Python ohnehin hat, nimmt gern sie.

Ganz ohne Datei geht das **Lesezeichen** – es ist derselbe Handel, nur dass der
Browser die Arbeit macht statt eines Skripts.

**Allen uebrigen gemeinsam:** Die Adresse dieser Webseite steht schon im Skript – sie
wird beim Herunterladen eingetragen. Einzutragen ist nur die Adresse deines
Boards. Beim Start zeigt der Agent einen Code; den traegst du im Board-Fenster
unter **Ueber den Agenten** ein. Das Fenster des Agenten muss offen bleiben,
solange ihr spielt (oder siehe [Weg 3](#weg-3--agent-im-dauerbetrieb)).

---

### Lesezeichen (jeder Browser, nichts zu laden)

> **Wenn du gar nichts herunterladen willst.**

Ein Lesezeichen in der Leiste deines Browsers, das du **auf der Seite deines
Board-Managers** anklickst. Keine Datei, kein Skript, keine Installation – und
es geht in jedem Browser, auch in Firefox und Safari.

**Warum das geht:** Auf der Seite des Board-Managers ist das Lesezeichen
gleicher Ursprung wie das Board. Damit greift weder die Mixed-Content-Sperre
noch eine Erlaubnisfrage – die beiden Huerden, die es ueberhaupt erst noetig
machen, sonst etwas zu starten.

1. Im Board-Fenster **Ueber den Agenten** waehlen, dann die Kachel
   **Lesezeichen**. Ein Code wird erzeugt und steht schon im Feld.
2. Den blauen Knopf **in die Lesezeichenleiste ziehen** (nicht anklicken).
   Ist die Leiste nicht zu sehen: `Strg`+`Umschalt`+`B`, auf dem Mac
   `Cmd`+`Umschalt`+`B`.
3. Hier auf **Verbinden** klicken.
4. Die Seite deines Board-Managers oeffnen, z. B. `http://192.168.0.10:3180`.
5. Dort das Lesezeichen anklicken. Unten rechts erscheint „verbunden".

Das Fenster des Board-Managers muss offen bleiben – so wie beim Agenten das
schwarze Fenster. Es darf aber **im Hintergrund liegen**: Wuerfe kommen ueber
die WebSocket des Boards und wecken die Seite. Nur Start, Stop und Reset aus dem
Browser koennen dann traege werden, weil ihr Rueckweg am Herzschlag haengt, und
den drosselt ein verstecktes Fenster.

Ein zweiter Klick auf das Lesezeichen beendet die Verbindung, genauso der Knopf
**beenden** in der Anzeige unten rechts.

**Was drinsteht:** der lesbare Text liegt unter
[/bruecke.js](https://darts.example.org/bruecke.js). Das Lesezeichen ist genau
dieser Text mit eingesetztem Code – nichts wird nachgeladen.

**Wenn nichts passiert:** Manche Seiten verbieten ihren eigenen Skripten,
fremde Adressen anzusprechen (Content Security Policy). Sollte der
Board-Manager das tun, bleibt die Anzeige bei „Darts Minigames nicht erreichbar" –
dann hilft nur eine der Skript-Varianten.

---

### Shell (macOS, Linux)

> **Empfohlen, wenn du einen Mac oder Linux hast.**

**Was du brauchst:** nichts nachzuinstallieren. Eine POSIX-Shell und `curl`;
beides ist auf jedem Mac und praktisch jeder Linux-Installation vorhanden.
Fehlt `curl`, nimmt das Skript `wget`.

1. Dateien holen:

   | Datei | | wozu |
   |---|---|---|
   | [agent.sh](https://darts.example.org/download/agent.sh) | noetig | Der Agent selbst. Fragt dein Board nach dem Zustand und reicht ihn unveraendert an Darts Minigames weiter; Start, Stop und Reset gehen zurueck ans Board. Zeigt beim Start den Code. |
   | [start-agent-shell.command](https://darts.example.org/download/start-agent-shell.command) | Doppelklick, macOS | Startet `agent.sh` im Terminal. Unter Linux nicht noetig. |

2. Starten:

   ```
   sh agent.sh --board 192.168.0.10
   ```

   Ohne `--board` fragt er danach. Auf dem Mac geht auch Doppelklick auf
   `start-agent-shell.command`; einmal vorher noetig:

   ```
   chmod +x start-agent-shell.command
   ```

   Beim ersten Doppelklick meldet sich die Gatekeeper-Warnung. Rechtsklick auf
   die Datei → **Oeffnen**, einmal bestaetigen.

3. Den angezeigten Code im Board-Fenster unter **Ueber den Agenten** eintragen.

**Warum das ohne `jq` auskommt:** Der Zustand des Boards wird gar nicht
ausgewertet, sondern unveraendert durchgereicht – die Antwort des Boards wandert
als Ganzes in das Feld `state`. Auszulesen ist nur die Antwort von Darts Minigames,
und die ist so klein und so fest geformt, dass `sed` genuegt.

---

### PowerShell (Windows)

> **Empfohlen, wenn du Windows hast.**

**Was du brauchst:** Windows 10 oder 11. **Kein Python.** PowerShell ist ab Werk
dabei.

1. Beide Dateien in denselben Ordner legen (z. B. `Dokumente\darts-minigames`):

   | Datei | | wozu |
   |---|---|---|
   | [agent.ps1](https://darts.example.org/download/agent.ps1) | noetig | Der Agent selbst. Fragt dein Board viermal je Sekunde nach dem Zustand und meldet ihn an Darts Minigames; Start, Stop und Reset aus dem Browser reicht er ans Board weiter. Zeigt beim Start den Code. |
   | [start-agent.cmd](https://darts.example.org/download/start-agent.cmd) | empfohlen | Startet `agent.ps1` per Doppelklick. Ohne diese Datei musst du den Befehl selbst tippen (siehe unten). |

   Du findest sie auch im Board-Fenster: Weg **Ueber den Agenten** waehlen, die
   Dateien stehen dann mit derselben Beschreibung darunter.

2. **`start-agent.cmd` doppelklicken.** Gefragt wird nur nach deinem Board –
   wo Darts Minigames steht, weiss das Skript schon:

   ```
   Adresse deines Board-Managers (z. B. 192.168.0.10): 192.168.0.10
   ```

3. Das Fenster zeigt einen Code, z. B. `K7M2QX5B`. Der bleibt gleich – er wird
   in `.darts-minigames-code` neben dem Skript gemerkt.

4. Im Board-Fenster **Ueber den Agenten** waehlen, den Code eintragen,
   **Verbinden**. Fertig. Das schwarze Fenster muss offen bleiben, solange ihr
   spielt.

#### Warum `start-agent.cmd` und nicht gleich `agent.ps1`?

Windows fuehrt `.ps1`-Dateien beim Doppelklick nicht aus, sondern oeffnet sie im
Editor – die Ausfuehrungsrichtlinie steht ab Werk auf `Restricted`. Der Starter
umgeht das **nur fuer diesen einen Lauf**; an den Einstellungen deines Rechners
aendert sich nichts.

Wer lieber selbst tippt, kann natuerlich auch:

```powershell
powershell -ExecutionPolicy Bypass -File .\agent.ps1 -Board 192.168.0.10
```

#### Board fest eintragen

Wenn du nicht jedes Mal antworten willst: `start-agent.cmd` mit dem Editor
oeffnen und die eine Zeile ausfuellen.

```bat
set "BOARD=192.168.0.10"
```

Der WebSocket-Aufbau ist in Windows PowerShell 5.1 heikel und fehleranfaellig,
deshalb fragt diese Variante nach, statt zu lauschen.

---

### Windows-Paket (Python inklusive)

> **Fuer alle, die ein fertiges Paket einem Skript vorziehen.**

Ein ZIP mit allem drin: dem Agenten und einer eigenen Python-Laufzeit. Es wird
nichts installiert, in die Registry wird nichts geschrieben, und ein Python,
das auf dem Rechner schon liegt, bleibt unberuehrt. Den Ordner loeschen
entfernt alles restlos.

**Was du brauchst:** Windows (64 Bit) und ~12 MB Platz.

1. [darts-minigames-agent-windows.zip](https://darts.example.org/download/darts-minigames-agent-windows.zip)
   herunterladen.
2. **Vollstaendig entpacken** – Rechtsklick → *Alle extrahieren*. Windows zeigt
   ZIP-Dateien wie Ordner an, entpackt sie dabei aber nicht; direkt von dort
   gestartet findet der Agent seine Laufzeit nicht. Der Starter sagt es dir,
   falls es passiert.
3. Doppelklick auf **`darts-minigames-agent starten.cmd`**.
4. Nach der Board-Adresse wird gefragt, dann steht der Code da.

Beim ersten Start meldet sich womoeglich der SmartScreen-Filter, weil nichts
davon mit einem gekauften Zertifikat unterschrieben ist: *Weitere
Informationen* → *Trotzdem ausfuehren*.

**Was drinsteckt:** `laufzeit\` ist die unveraenderte eingebettete Fassung von
Python 3.14.7 von python.org (Lizenz in `laufzeit\LICENSE.txt`), daneben
`agent.py` und `board.py`. Gebaut wird das Paket mit
`tools/build-windows-paket.sh`; die Pruefsumme der Laufzeit steht im Skript und
wird bei jedem Bauen geprueft.

---

### Python (macOS, Linux, Windows)

> **Sinnvoll, wenn Python bei dir schon laeuft** – oder wenn du es ohnehin
> haben willst. Nur fuer Darts Minigames muss es nicht sein; dafuer gibt es die
> Varianten A und B.

Die einzige Variante, die an der WebSocket des Boards haengt und damit jeden
Wurf ohne Verzoegerung mitbekommt.

**Was du brauchst:** Python 3.7 oder neuer auf einem Rechner im Heimnetz, der
waehrend des Spielens laeuft. Auf Linux ist es fast immer schon da, auf macOS
kommt es mit `xcode-select --install`, unter Windows von
**<https://www.python.org/downloads/>** (beim Setup **„Add python.exe to PATH"**
anhaken – sonst findet die Eingabeaufforderung es spaeter nicht).

Pruefen, ob schon etwas da ist:

```
python3 --version        # macOS, Linux
py -3 --version          # Windows
```

#### Einrichten

1. Diese Dateien in denselben Ordner legen:

   | Datei | | wozu |
   |---|---|---|
   | [agent.py](https://darts.example.org/download/agent.py) | noetig | Der Agent selbst. Meldet den Zustand des Boards an Darts Minigames und reicht Start, Stop und Reset zurueck ans Board. Zeigt beim Start den Code. |
   | [board.py](https://darts.example.org/download/board.py) | noetig | Die Verbindung zum Board-Manager – ein WebSocket-Client, der jeden Wurf im selben Augenblick mitbekommt. `agent.py` laedt sie beim Start; fehlt sie, laeuft er nicht an. |
   | [start-agent.command](https://darts.example.org/download/start-agent.command) | Doppelklick, macOS | Startet `agent.py` im Terminal. |
   | [start-agent-python.cmd](https://darts.example.org/download/start-agent-python.cmd) | Doppelklick, Windows | Startet `agent.py` in der Eingabeaufforderung. Sucht Python selbst (`py`, sonst `python`) und sagt Bescheid, wenn keines da ist. |

   `board.py` ist kein Zubehoer, sondern Pflicht – deshalb steht sie hier mit
   in der Liste. Den Starter brauchst du nur fuer dein eigenes System.

2. Starten – entweder mit Angabe des Boards:

   ```
   python3 agent.py --board 192.168.0.10
   ```

   oder ohne; dann fragt er danach:

   ```
   python3 agent.py
   ```

   Auf macOS geht auch Doppelklick auf `start-agent.command`. Einmal noetig,
   damit das geht:

   ```
   chmod +x start-agent.command
   ```

   Beim ersten Start meldet sich die Gatekeeper-Warnung. Rechtsklick auf die
   Datei → **Oeffnen**, einmal bestaetigen.

3. Der Agent zeigt einen Code an. Den im Board-Fenster unter **Ueber den
   Agenten** eintragen, **Verbinden**.

#### Es wird nichts installiert

Beide Skripte kommen mit der Standardbibliothek aus. Kein `pip`, keine
virtuelle Umgebung, keine Abhaengigkeiten. Zwei Dateien, das war es.

---

## Weg 3 – Agent im Dauerbetrieb

Wenn der Agent mit dem Rechner mitlaufen soll, statt dass du ihn vor jedem Spiel
startest. Faellt der Server kurz aus, versucht der Agent von selbst weiter.

### Windows – Aufgabenplanung

1. `Win`+`R`, `taskschd.msc`, **Aufgabe erstellen**.
2. Reiter **Allgemein**: Name vergeben, *Unabhaengig von der Benutzeranmeldung
   ausfuehren* waehlen, damit kein Fenster aufgeht.
3. Reiter **Trigger**: Neu → *Beim Start*.
4. Reiter **Aktionen**: Neu → Programm `powershell.exe`, Argumente:

   ```
   -NoProfile -ExecutionPolicy Bypass -File "C:\Pfad\zu\agent.ps1" -Board 192.168.0.10
   ```

5. Reiter **Einstellungen**: *Neu starten, falls Fehler auftritt* anhaken.

Fuer den einfachen Fall reicht auch: Verknuepfung auf `start-agent.cmd` in den
Autostart-Ordner legen (`Win`+`R`, `shell:startup`). Dann geht allerdings bei
jeder Anmeldung ein schwarzes Fenster auf.

### Linux – systemd

`/etc/systemd/system/darts-minigames-agent.service`:

```ini
[Unit]
Description=darts-minigames-Agent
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

Fuer die Python-Variante stattdessen:

```ini
ExecStart=/usr/bin/python3 /opt/darts-minigames-agent/agent.py --board 192.168.0.10
```

```
sudo systemctl enable --now darts-minigames-agent
journalctl -u darts-minigames-agent -f      # zeigt auch den Code
```

`WorkingDirectory` ist wichtig: dort liegt `.darts-minigames-code`, und nur wenn der
Agent sie findet, bleibt dein Code ueber Neustarts derselbe.

### macOS – Anmeldeobjekt

Systemeinstellungen → **Allgemein** → **Anmeldeobjekte** → den Starter deiner
Variante hinzufuegen: `start-agent-shell.command` oder `start-agent.command`.

### Docker – fuer NAS und Raspberry Pi

Ohne eigenes Abbild, das Python-Abbild holt sich die zwei Dateien selbst:

```
docker run -d --name darts-minigames-agent --restart unless-stopped \
  -v darts-minigames-agent:/data -w /data alpine \
  sh -c 'apk add --no-cache curl >/dev/null &&
         wget -q -O agent.sh https://darts.example.org/download/agent.sh &&
         exec sh agent.sh --board 192.168.0.10'
```

Die Shell-Variante kommt hier mit dem nackten `alpine`-Abbild aus – gebraucht
wird nur `curl`. Wer lieber die Python-Variante nimmt:

```
docker run -d --name darts-minigames-agent --restart unless-stopped \
  -v darts-minigames-agent:/data -w /data python:3-alpine \
  sh -c 'wget -q -O agent.py https://darts.example.org/download/agent.py &&
         wget -q -O board.py https://darts.example.org/download/board.py &&
         exec python agent.py --board 192.168.0.10'
```

Den Code zeigt `docker logs darts-minigames-agent`. Das benannte Volume sorgt dafuer,
dass er ueber Neustarts derselbe bleibt.

---

## Weg 4 – Direkt, aber ueber https

Hier bekommt das Board ein eigenes, echtes Zertifikat. Danach ist kein Mixed
Content mehr im Spiel und es laeuft in jedem Browser, ohne Nachfrage. Der
aufwendigste Weg – und der einzige direkte, der nicht von Chrome abhaengt.

**Was du brauchst:** eine Domain, deren DNS du bearbeiten kannst, und einen
Rechner im Heimnetz, der neben dem Board laufen kann (gern derselbe).

1. **DNS:** Einen A-Record anlegen, der auf die *lokale* Adresse des Boards
   zeigt, z. B. `board.deinedomain.de` → `192.168.0.10`. Eine private IP im
   oeffentlichen DNS ist erlaubt; von aussen ist damit nichts erreichbar.
2. **Zertifikat:** ueber die **DNS-01**-Challenge ausstellen lassen. Die braucht
   keine Erreichbarkeit aus dem Internet – genau deshalb funktioniert sie hier.
   Caddy macht das selbst, wenn du ihm einen DNS-Zugang gibst.
3. **Proxy davorstellen.** Beispiel-`Caddyfile` liegt daneben:

```
board.deinedomain.de {
    tls {
        dns <dein-dns-anbieter> <api-token>
    }
    reverse_proxy 192.168.0.10:3180
}
```

4. Im Board-Fenster **Direkt zum Board** waehlen und `https://board.deinedomain.de`
   eintragen (mit `https://` davor, sonst wird `http` angenommen).

**Achtung:** Das Zertifikat laeuft nach 90 Tagen ab. Caddy erneuert von selbst,
solange es laeuft – lass es als Dienst laufen, nicht im Terminal.

---

## Der Code, und was er bedeutet

Der Agent erzeugt beim ersten Start einen Code aus 8 Zeichen und merkt ihn in
`.darts-minigames-code` neben dem Skript. Mit `--code` (Python) bzw. `-Code`
(PowerShell) setzt du einen eigenen; die Datei loeschen erzeugt einen neuen.

**Wer den Code kennt, sieht deine Wuerfe und kann dein Board starten, stoppen
und zuruecksetzen.** Es gibt keine Anmeldung – der Code *ist* das Geheimnis.
Unter Freunden reicht das; in einen oeffentlichen Chat gehoert er nicht.

Erraten laesst er sich nicht: 8 Zeichen aus 32 sind rund 1e12 Moeglichkeiten,
aus dem Systemzufall gezogen, und der Server bremst Versuche zusaetzlich aus.

---

## Wie oft der Agent meldet

Haengt ein Browser an deinem Code, meldet der Agent jede Aenderung sofort und
sonst einmal je Sekunde – dieser Takt ist zugleich der **Rueckweg** fuer
Start/Stop/Reset, deshalb ist er kurz. Sieht niemand zu, faellt er auf alle
5 Sekunden zurueck, ein Fuenftel der Last. Ein geoeffneter Browser holt ihn
sofort wieder in den schnellen Takt.

Beim Oeffnen der Seite wartest du trotzdem nicht: der Server haelt den zuletzt
gemeldeten Zustand bereit.

Beide Takte lassen sich verstellen: `--interval` / `--idle` (Python),
`-Interval` / `-Idle` (PowerShell).

---

## Wenn es klemmt

| Was im Board-Fenster steht | Was dahintersteckt |
|---|---|
| „Board nicht erreichbar" | Weg 1: Browser kommt nicht ans Board. Adresse falsch, Board aus, anderes Netz – oder der Browser blockt (siehe Weg 1). |
| „Darts Minigames nicht erreichbar" | Der Server antwortet nicht. Liegt nicht am Agenten. |
| „warte auf den Agenten zum Code …" | Der Code stimmt, aber es meldet sich niemand. Laeuft das Agenten-Fenster noch? Steht dort derselbe Code? |
| „Agent da, Board meldet Fehler: …" | Der Agent laeuft und erreicht Darts Minigames, kommt aber selbst nicht ans Board. Die Meldung dahinter ist die des Boards. |
| „ungueltiger Code" | Weniger als 6 oder mehr als 16 Zeichen, oder Sonderzeichen. |

**Die Shell meldet „Permission denied":** Das Skript ist nicht ausfuehrbar.
Entweder `sh agent.sh …` aufrufen statt `./agent.sh`, oder einmal
`chmod +x agent.sh`.

**Die Shell meldet „Weder curl noch wget gefunden":** Sehr abgespecktes System.
`curl` nachinstallieren (`apt install curl`, `apk add curl`) oder die
Python-Variante nehmen.

**PowerShell meldet „Die Datei kann nicht geladen werden":** Du hast `agent.ps1`
direkt gestartet statt ueber `start-agent.cmd`. Nimm den Starter.

**PowerShell meldet etwas mit TLS oder „Anfrage abgebrochen":** Sehr alte
Windows-Version. Das Skript schaltet TLS 1.2 selbst ein; hilft das nicht,
fehlen Windows-Updates.

**Der Code aendert sich bei jedem Start:** Das Skript kann `.darts-minigames-code`
nicht schreiben – es liegt in einem Ordner ohne Schreibrecht. Verschiebe es in
deine Dokumente.

---

## Fuer den Betreiber: Darts Minigames hinter nginx

Nur der Agent braucht ueberhaupt etwas vom Server – die Wege 1 und 4 kommen
mit den statischen Dateien aus.

Wichtig sind zwei Dinge: der SSE-Strom auf `/api/stream` darf nicht gepuffert
werden, sonst kommt beim Browser nie etwas an. Und der Proxy darf die
Cache-Header der Anwendung nicht ueberschreiben, sonst liefert er nach einem
Update alte JavaScript-Dateien zu neuem HTML aus – die Seite bleibt dann leer.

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
        expires off;                  # die Anwendung setzt ihre Header selbst
        proxy_cache off;
    }

    location /api/stream {
        proxy_pass http://127.0.0.1:8080;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_buffering off;          # ohne das steht der SSE-Strom
        proxy_read_timeout 1h;        # sonst reisst die Verbindung staendig ab
    }
}
```

`server.py` schickt zusaetzlich `X-Accel-Buffering: no` mit, was nginx ebenfalls
respektiert – die `location` oben ist der zuverlaessigere Weg.

### Zwingend: TRUSTED_PROXIES setzen

Hinter einem Proxy sehen alle Anfragen so aus, als kaemen sie von derselben
Adresse. Die Ratenbegrenzung im Server zaehlt dann alle Nutzer zusammen. Damit
sie wieder je Nutzer zaehlt, muss der Server wissen, welchem Absender er
`X-Forwarded-For` glauben darf:

    Environment=TRUSTED_PROXIES=<IP des nginx>

in `/etc/systemd/system/darts-minigames.service`, danach `systemctl daemon-reload`
und `systemctl restart darts-minigames`. Ungeprueft uebernommen wuerde der Kopf die
Begrenzung aushebeln, darum die ausdrueckliche Liste.

### Welche Dateien der Server ausliefert

Unter `/download/` gibt der Server die Agenten-Dateien aus `agent/` heraus, damit die
Anleitung sagen kann, woher man sie bekommt:

    agent.py   board.py   agent.ps1   agent.sh
    start-agent.cmd   start-agent-python.cmd
    start-agent.command   start-agent-shell.command
    darts-minigames-agent-windows.zip (wird mit tools/build-windows-paket.sh gebaut)

Das ist eine feste Liste in `server.py` (`Handler.DOWNLOADS`), kein Verzeichnis
– was dort nicht steht, wird nicht ausgeliefert. Neue Datei anbieten heisst:
Eintrag ergaenzen.

### Was der Server selbst begrenzt

| Grenze | Wert | wogegen |
|---|---|---|
| Koerper einer Anfrage | 64 KB | eine einzige grosse Anfrage frisst den Speicher |
| gleichzeitige Raeume | 200 | erfundene Codes lassen den Speicher wachsen |
| offene SSE-Stroeme | 120 gesamt, 8 je Raum | jeder Strom kostet einen Thread |
| Anfragen je Adresse | 20/s, Puffer 60 | Durchprobieren von Codes |
| Laenge des Codes | 6 bis 16 Zeichen | zu kurze Codes waeren erratbar |
| Chatzeile | 400 Zeichen | der Verlauf bleibt im Speicher stehen |
| Chatverlauf je Lobby | 40 Zeilen | dito – mehr muss ein Neuladen nicht retten |

### Was der Server *nicht* leistet

Es gibt **keine Anmeldung**. Der Agenten-Code ist zugleich das Geheimnis: Wer
ihn kennt, sieht die Wuerfe und kann das Board starten, stoppen und
zuruecksetzen. Zusammen mit der Ratenbegrenzung ist Durchprobieren aussichtslos.
Trotzdem gilt: Der Code gehoert nicht in oeffentliche Chats, und wer mitspielt,
kann mitsteuern.
