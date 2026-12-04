/* Woher die Pfeile kommen – vier Wege, ein Ergebnis.

   Der Rest der Plattform sieht davon nichts: wer den Board-Zustand braucht,
   meldet sich mit onState() an, wer den Verbindungszustand braucht, mit onLink().
   Beide bekommen genau das, was sie vorher auch bekommen haben.

   Wege
     "manual" Gar kein Board: die Pfeile werden im Spiel auf die Scheibe
               geklickt. Hier ist nichts zu verbinden, darum meldet dieser Weg
               sofort link "manual" und liefert nie einen Board-Zustand – die
               Spiellogik braucht auch keinen, sie nimmt manuell gesetzte Pfeile
               seit jeher entgegen (core/game.js, place/onDown).
     "direct"  Der Browser fragt den Board-Manager selbst, im Takt von UI.pollMs.
               Ziel ist eine Adresse: "192.168.0.10:3180" (http, Port faellt auf
               3180, wenn keiner dasteht) oder "https://board.example.com", wenn
               vor dem Board ein TLS-Proxy steht. Letzteres ist noetig, sobald
               Darts Minigames selbst ueber https laeuft – sonst blockt der Browser den
               Aufruf als Mixed Content. Siehe docs/ANBINDUNG.md.
     "webtool" und "agent" – zweimal derselbe Transport: ein Agent im Heimnetz
               meldet den Zustand ausgehend an Darts Minigames, der Browser liest ihn
               von dort per SSE. Ziel ist in beiden Faellen die Agent-ID.
               Unterschied ist nur, wer den Agenten stellt: beim WebTool ein
               Lesezeichen, das diese Seite baut (die ID kommt also von hier),
               beim Download ein Skript neben dem Board (die ID zeigt es beim
               Start an). Funktioniert in jedem Browser.

   onLink liefert:
     { link: "disconnected"|"connecting"|"connected"|"error", mode, target, message, state }

   onState liefert das state-Objekt des Board-Managers – unveraendert, egal welcher
   Transport es gebracht hat:
     throws[]    die aktuell steckenden Pfeile (Aufbau siehe core/game.js)
     numThrows   deren Anzahl laut Board
     status      Text des Boards, z. B. "Throw" oder "Takeout in progress"
     event       letztes Ereignis, nur zur Anzeige
     running     laeuft die Erkennung?   connected  haengt das Board dran?

   Wichtig fuer die Spiellogik: ein Takeout zeigt sich daran, dass throws wieder
   leer ist – daran erkennt die Basis das Ende einer Aufnahme. */
import { UI } from "../config.js";

const stateSubs = [];
const linkSubs = [];

export const onState = (fn) => stateSubs.push(fn);
export const onLink = (fn) => linkSubs.push(fn);

/* Was im Board-Fenster zur Auswahl steht. Die Texte stehen hier, damit das
   Fenster nichts ueber die Transporte wissen muss. */
export const MODES = [
  {
    id: "manual",
    title: "Manuelle Eingabe",
    label: "",
    placeholder: "",
    hint: "Spielen ganz ohne Autodarts: Du setzt jeden Pfeil selbst, mit einem "
      + "Klick auf die Scheibe. Knapp daneben geklickt zählt als Fehlwurf. "
      + "Ein gesetzter Pfeil lässt sich noch verschieben, mit „zurück“ "
      + "nimmst du ihn wieder weg – und mit „weiter“ ist der Nächste dran.",
    manual: true,
  },
  {
    id: "direct",
    title: "Direktverbindung",
    label: "Adresse des Boards",
    placeholder: "192.168.0.10:3180",
    maxTarget: 64,
    hint: "Der einfachste Weg, wenn du gerade im selben WLAN bist wie dein Board: "
      + "Diese Seite fragt das Board direkt. Du lädst nichts herunter und "
      + "startest nichts. Chrome und Edge fragen einmal nach, ob sie auf Geräte "
      + "in deinem Heimnetz zugreifen dürfen – einfach erlauben. In Firefox "
      + "und Safari geht das leider nicht, dort nimmst du einen der beiden Agenten. "
      + "Ins Feld kommt die Adresse, unter der du dein Board zuhause aufrufst – "
      + "meist etwas wie 192.168.0.10:3180.",
  },
  {
    id: "webtool",
    title: "Agent - WebTool",
    label: "Agent-ID",
    placeholder: "ABC12345",
    maxTarget: 16,
    viaAgent: true,
    // Die Agent-ID gibt hier nicht ein Programm vor, sondern diese Seite: das
    // Lesezeichen wird mit ihr gebaut. Darum steht sie beim Oeffnen schon im
    // Feld - siehe renderLesezeichen() in main.js.
    eigeneId: true,
    hint: "Du lädst nichts herunter und installierst nichts: Du legst dir "
      + "einmal ein Lesezeichen an und klickst es vor dem Spielen auf der Seite "
      + "deines Boards an. Ab da schickt es deine Würfe hierher. Klappt in "
      + "jedem Browser, auch in Firefox und Safari.",
    downloadTitle: "Lesezeichen einrichten",
    downloadHint: "Einmal in die Leiste ziehen, danach genügt dort ein Klick.",
    downloads: [
      {
        id: "lesezeichen",
        title: "Lesezeichen",
        short: "jeder Browser · du lädst nichts herunter",
        systems: [],
        badge: "nichts zu laden",
        empfohlen: true,
        bookmarklet: true,
        // Was der Weg ist, steht schon im hint oben. Hier nur, was daran
        // besonders ist und was man beim Spielen davon merkt.
        when: "Warum das ohne Nachfrage und in jedem Browser klappt: Du klickst "
          + "das Lesezeichen direkt auf der Seite deines Boards an, und von dort "
          + "aus darf es das Board einfach fragen. Das Fenster mit der Board-Seite "
          + "muss dabei offen bleiben. In den Hintergrund legen darfst du es – "
          + "deine Würfe kommen trotzdem sofort an. Nur Start, Stop und Reset "
          + "können dann etwas träge reagieren, bis du das Fenster wieder "
          + "nach vorn holst.",
      },
    ],
  },
  {
    id: "agent",
    title: "Agent - Download",
    label: "Agent-ID",
    placeholder: "ABC12345",
    // Der Server laesst 6 bis 16 Zeichen zu (CODE_RE), die Agenten erzeugen 8.
    // Das Feld begrenzt auf das Maximum: laenger kann keine Agent-ID sein, und
    // wer eine zu lange einfuegt, merkt es hier statt an einer Fehlermeldung.
    maxTarget: 16,
    viaAgent: true,
    // Kurz halten: was welche Datei tut, steht unten bei den Dateien selbst.
    hint: "Ein kleines Programm läuft auf dem Rechner neben deinem Board und "
      + "schickt deine Würfe von sich aus hierher. Das richtest du einmal ein, "
      + "danach startest du es vor dem Spielen per Doppelklick. Funktioniert in "
      + "jedem Browser – auch dann, wenn die Direktverbindung nicht will. Ins "
      + "Feld kommt die Agent-ID, die dir das Programm beim Start anzeigt.",
    // Woher man die Dateien bekommt und wozu jede da ist. Ohne das stuende in
    // der Anleitung "Skript holen" und niemand wuesste, wo – die Seite liefert
    // sie selbst aus.
    //
    // Gezeigt wird immer nur eine Variante. Sie koennen alle dasselbe, und wer
    // einen Mac hat, muss nicht lesen, was Windows braucht: das Fenster waehlt
    // anhand des Systems vor, umschalten geht mit einem Klick.
    downloadTitle: "So kommt dein Board an Darts Minigames",
    downloadHint: "Vier Varianten, die alle dasselbe tun. Nimm die, die zu deinem "
      + "Rechner passt – sie ist schon vorausgewählt.",
    downloads: [
      {
        id: "shell",
        title: "Shell",
        short: "Mac und Linux · nichts zu installieren",
        systems: ["mac", "linux"],
        empfohlen: true,
        when: "Für Mac und Linux. Alles, was dazu gebraucht wird, ist dort ab "
          + "Werk schon vorhanden – du musst nichts nachinstallieren.",
        files: [
          { name: "agent.sh", need: "die Hauptdatei",
            what: "Das eigentliche Programm. Es holt deine Würfe vom Board und "
              + "schickt sie hierher; Start, Stop und Reset gibt es umgekehrt ans "
              + "Board weiter. Beim Start zeigt es dir die Agent-ID an, die oben "
              + "ins Feld gehört." },
          { name: "start-agent-shell.command", need: "zum Doppelklicken am Mac",
            what: "Startet das Programm per Doppelklick. Einmal vorab nötig, "
              + "damit der Mac die Datei öffnen darf: im Terminal "
              + "chmod +x start-agent-shell.command eingeben. Unter Linux brauchst "
              + "du diese Datei nicht, dort startest du direkt mit: sh agent.sh" },
        ],
      },
      {
        id: "powershell",
        title: "PowerShell",
        short: "Windows · nichts zu installieren",
        systems: ["windows"],
        empfohlen: true,
        when: "Für Windows. Alles Nötige ist bei Windows 10 und 11 schon "
          + "dabei – du musst nichts nachinstallieren.",
        files: [
          { name: "agent.ps1", need: "die Hauptdatei",
            what: "Das eigentliche Programm. Es holt deine Würfe vom Board und "
              + "schickt sie hierher; Start, Stop und Reset gibt es umgekehrt ans "
              + "Board weiter. Beim Start zeigt es dir die Agent-ID an, die oben "
              + "ins Feld gehört." },
          { name: "start-agent.cmd", need: "zum Doppelklicken",
            what: "Startet das Programm. Ein Doppelklick auf agent.ps1 selbst "
              + "würde die Datei nur im Editor öffnen – dafür gibt "
              + "es diese zweite Datei. Beide müssen im selben Ordner liegen." },
        ],
      },
      {
        id: "windows-paket",
        title: "Windows-Paket",
        short: "Windows · fertiges Paket, ~12 MB",
        systems: [],
        when: "Ein fertiges Paket, in dem schon alles drin ist: entpacken, Starter "
          + "doppelklicken, fertig. Installiert wird nichts, und an deinem Rechner "
          + "ändert sich dauerhaft nichts – löschst du den Ordner wieder, "
          + "ist auch alles wieder weg. Nimm es, wenn dir ein fertiges Paket lieber "
          + "ist als eine einzelne Programmdatei.",
        files: [
          { name: "darts-minigames-agent-windows.zip", need: "hier ist alles drin",
            what: "Erst vollständig entpacken: Rechtsklick auf die Datei, dann "
              + "„Alle extrahieren“. Im entpackten Ordner "
              + "„darts-minigames-agent starten.cmd“ doppelklicken – direkt aus "
              + "der ZIP-Datei heraus läuft es nicht. Beim ersten Start warnt "
              + "Windows vielleicht vor einer unbekannten Datei; das liegt daran, "
              + "dass hinter diesem Programm keine Firma steht, die es "
              + "unterschrieben hat. Über „Weitere Informationen“ und "
              + "„Trotzdem ausführen“ geht es weiter." },
        ],
      },
      {
        id: "python",
        title: "Python",
        short: "alle Systeme · Python muss installiert sein",
        systems: [],
        when: "Diese Variante erfährt von jedem Wurf einen Wimpernschlag "
          + "früher als die anderen, weil sie nicht nachfragt, sondern vom Board "
          + "benachrichtigt wird. Beim Spielen merkt man den Unterschied nicht – "
          + "extra dafür Python zu installieren lohnt sich also nicht. Nimm sie, "
          + "wenn Python bei dir sowieso schon läuft.",
        files: [
          { name: "agent.py", need: "die Hauptdatei",
            what: "Das eigentliche Programm. Es schickt deine Würfe hierher und "
              + "gibt Start, Stop und Reset umgekehrt ans Board weiter. Beim Start "
              + "zeigt es dir die Agent-ID an, die oben ins Feld gehört." },
          { name: "board.py", need: "gehört dazu",
            what: "Der zweite Teil des Programms, den agent.py beim Start braucht. "
              + "Beide Dateien müssen im selben Ordner liegen, sonst geht es "
              + "nicht los." },
          { name: "start-agent.command", need: "zum Doppelklicken am Mac",
            what: "Startet das Programm per Doppelklick. Einmal vorab nötig, "
              + "damit der Mac die Datei öffnen darf: im Terminal "
              + "chmod +x start-agent.command eingeben." },
          { name: "start-agent-python.cmd", need: "zum Doppelklicken unter Windows",
            what: "Startet das Programm per Doppelklick. Es sucht Python selbst und "
              + "sagt Bescheid, wenn keines installiert ist." },
        ],
        links: [
          { label: "Python herunterladen", href: "https://www.python.org/downloads/",
            note: "Die offizielle Seite. Wichtig unter Windows: beim Installieren "
              + "den Haken bei „Add python.exe to PATH“ setzen, sonst wird "
              + "Python später nicht gefunden." },
        ],
      },
    ],
  },
];

const STORE = "darts.link";

/* Jeder Weg merkt sich sein eigenes Ziel. Frueher gab es nur eines fuer alle:
   beim Umschalten stand dann die Board-Adresse in dem Feld, das eine Agent-ID
   erwartet - und die vom WebTool erzeugte ID ueberschrieb die des Agenten. */
function load() {
  try {
    const v = JSON.parse(localStorage.getItem(STORE));
    if (v && v.mode) {
      const targets = v.targets || {};
      if (v.target && !targets[v.mode]) targets[v.mode] = v.target;   // alter Stand
      return { mode: v.mode, targets };
    }
  } catch (e) { /* nichts gespeichert oder privates Fenster */ }
  const old = localStorage.getItem("boardHost");      // Stand vor den Transporten
  // Wer zum ersten Mal kommt, hat meist kein Board am Netz: gleich spielbar statt "verbinde ..."
  return { mode: old ? "direct" : "manual", targets: { direct: old || UI.defaultHost } };
}

function save() {
  try { localStorage.setItem(STORE, JSON.stringify(cfg)); } catch (e) { /* voll / privat */ }
}

let cfg = load();
export const mode = () => cfg.mode;
export const target = (id) => cfg.targets[id || cfg.mode] || "";
export const modeSpec = (id) => MODES.find((m) => m.id === (id || cfg.mode)) || MODES[0];
/* Ohne Board? Dann gibt es nichts zu verbinden und keine Board-Befehle. */
/* Geht dieser Weg ueber die Agenten-Vermittlung? Download-Agent und WebTool
   unterscheiden sich nur darin, wie die Agent-ID zustande kommt - im Browser
   ist beides derselbe SSE-Strom unter dieser ID. */
export const isAgent = (id) => modeSpec(id).viaAgent === true;
export const isManual = (id) => modeSpec(id).manual === true;

/* ---------- Adressen ---------- */

/* "192.168.0.10" -> "http://192.168.0.10:3180", "https://board.x.de" bleibt.
   Ohne Schema wird http angenommen, ohne Port der Standardport des Boards. */
export function baseUrl(t) {
  const s = String(t == null ? target() : t).trim().replace(/\/+$/, "");
  if (!s) return "";
  try {
    const u = new URL(/^https?:\/\//i.test(s) ? s : "http://" + s);
    if (!u.port && u.protocol === "http:") u.port = "3180";
    return u.origin;
  } catch (e) {
    return "";
  }
}

/* Zeigt die Adresse auf ein Geraet im Heimnetz? Dann darf der Aufruf mit
   targetAddressSpace angemeldet werden - siehe fetchOpts(). Erkannt wird, was
   die Norm als "local" fuehrt: die privaten IPv4-Bereiche, das Linklokale,
   IPv6-ULA und alles unter .local. Ein Name wie board.example.com faellt nicht
   darunter: was dahintersteckt, weiss erst der Browser nach dem Aufloesen. */
export function addressSpace(t) {
  let h;
  try { h = new URL(baseUrl(t)).hostname.replace(/^\[|\]$/g, ""); } catch (e) { return null; }
  // Derselbe Rechner. Die Norm fuehrt das als eigenen Bereich - "local" waere
  // hier falsch, und ein falscher Wert laesst den Aufruf scheitern.
  if (/^127\./.test(h) || h === "::1" || h === "localhost") return "loopback";
  if (/^10\./.test(h)
      || /^192\.168\./.test(h)
      || /^172\.(1[6-9]|2\d|3[01])\./.test(h)
      || /^169\.254\./.test(h)
      || /^f[cd][0-9a-f]{2}:/i.test(h)
      || /\.local$/i.test(h)) return "local";
  return null;
}

/* Bequemlichkeit fuer alles, was nur wissen will: liegt das im eigenen Netz? */
export const localAddress = (t) => addressSpace(t) !== null;

/* Die Zusatzangaben fuer fetch.

   targetAddressSpace meldet dem Browser vorher an, in welchen Netzbereich
   dieser Aufruf geht ("local" fuers Heimnetz, "loopback" fuer denselben
   Rechner). Chrome fragt den Nutzer dann einmal um Erlaubnis - und
   nimmt den Aufruf von der Mixed-Content-Sperre aus. Genau die war der Grund,
   warum eine https-Seite bisher nicht an ein http-Board kam.

   Am Board muss dafuer nichts geaendert werden: die neue Local Network Access
   hat das aeltere Verfahren abgeloest, das noch einen eigenen Kopf vom Geraet
   verlangte (Access-Control-Allow-Private-Network). Browser, die die Angabe
   nicht kennen, ueberlesen sie - ein unbekannter Eintrag in den fetch-Angaben
   ist laut Norm einfach wirkungslos. */
function fetchOpts(extra) {
  const o = Object.assign({ mode: "cors" }, extra);
  const raum = addressSpace();
  if (raum) o.targetAddressSpace = raum;
  return o;
}

/* true, wenn der Browser diesen Aufruf als Mixed Content blocken wird.

   Bei einem Geraet im Heimnetz ist das kein sicheres Urteil mehr: Chrome laesst
   den Aufruf mit der Anmeldung oben durch. Gewarnt wird deshalb nur noch, wo
   wirklich keine Ausnahme greift - bei einem http-Namen ausserhalb des
   Heimnetzes. */
export function mixedContent(t) {
  return location.protocol === "https:"
    && baseUrl(t).indexOf("http://") === 0
    && !localAddress(t);
}

/* ---------- Zustand ---------- */

let snap = { link: "disconnected", mode: cfg.mode, target: target(), message: "", state: null };
let gen = 0;
let timer = null;
let es = null;

function set(link, message, state) {
  snap = {
    link, mode: cfg.mode, target: target(), message: message || "",
    state: state === undefined ? snap.state : state,
  };
  linkSubs.forEach((f) => f(snap));
  if (link === "connected" && snap.state) stateSubs.forEach((f) => f(snap.state));
}

export const snapshot = () => snap;

/* ---------- Verbinden ---------- */

export function connect(next) {
  disconnect();
  if (next) {
    cfg.mode = next.mode || cfg.mode;
    cfg.targets[cfg.mode] = String(next.target || "").trim();
    save();
  }
  gen += 1;
  // Von Hand: nichts zu oeffnen, nichts abzufragen. Der Zustand sagt das
  // ausdruecklich, damit die Kopfzeile nicht "getrennt" meldet - getrennt ist
  // hier ja kein Fehler, sondern die Wahl.
  if (isManual()) return set("manual", "");
  if (!target()) return set("error", "Hier fehlt noch " + (isAgent() ? "die Agent-ID" : "die Adresse deines Boards"), null);
  set("connecting", "");
  if (isAgent()) openAgent(gen);
  else openDirect(gen);
}

export function disconnect() {
  gen += 1;
  if (timer) { clearInterval(timer); timer = null; }
  if (es) { es.close(); es = null; }
  set("disconnected", "", null);
}

/* Beim Laden: war schon etwas eingestellt, gleich verbinden. */
export function start() {
  if (isManual() || target()) connect();
  else set("disconnected", "", null);
}

/* ---------- Transport: direkt ---------- */

function openDirect(myGen) {
  const base = baseUrl();
  if (!base) return set("error", "Mit dieser Adresse kann Darts Minigames nichts anfangen – ein Beispiel steht grau im Feld.", null);
  let failed = 0;

  const tick = async () => {
    if (myGen !== gen) return;
    try {
      const r = await fetch(base + "/api/state", fetchOpts({ cache: "no-store" }));
      if (!r.ok) throw new Error("Board antwortet mit HTTP " + r.status);
      const d = await r.json();
      if (myGen !== gen) return;
      failed = 0;
      set("connected", "", d);
    } catch (e) {
      if (myGen !== gen) return;
      // Ein einzelner Aussetzer soll ein laufendes Spiel nicht aus der Anzeige werfen.
      if (snap.link === "connected" && (failed += 1) < 3) return;
      set("error", reason(e, base), null);
    }
  };

  tick();
  timer = setInterval(tick, Math.max(120, UI.pollMs || 350));
}

/* fetch meldet aus Sicherheitsgruenden nur "Failed to fetch" – der Grund ist aber
   fast immer einer von zweien, und der Unterschied entscheidet, was zu tun ist. */
function reason(e, base) {
  const m = (e && e.message) || String(e);
  if (!/Failed to fetch|NetworkError|Load failed/i.test(m)) return m;
  if (mixedContent()) {
    return "Der Browser lässt von dieser gesicherten Seite aus keine "
      + "ungesicherte Verbindung dorthin zu. Nimm die Adresse, unter der du dein "
      + "Board zuhause aufrufst – oder einen der beiden Agenten.";
  }
  return "Unter " + base + " meldet sich nichts. Läuft dein Board, und stimmt die Adresse?";
}

/* ---------- Transport: Agent ---------- */

function openAgent(myGen) {
  const code = target().trim().toUpperCase();
  es = new EventSource("/api/stream?code=" + encodeURIComponent(code));
  es.onmessage = (ev) => {
    if (myGen !== gen) return;
    let d;
    try { d = JSON.parse(ev.data); } catch (e) { return; }
    if (!d.agent) return set("connecting", "warte auf den Agenten mit der ID " + code, null);
    // Agent meldet sich, das Board dahinter aber nicht: das ist ein eigener Zustand
    // und keine fehlende Verbindung – sonst sucht man an der falschen Stelle.
    if (d.board && d.board !== "connected") {
      return set(d.board === "error" ? "error" : "connecting",
        "Der Agent ist da, sein Board "
        + (d.board === "error" ? "meldet einen Fehler" : "verbindet sich gerade")
        + (d.message ? ": " + d.message : ""), null);
    }
    set("connected", "", d.state || null);
  };
  es.onerror = async () => {
    if (myGen !== gen) return;
    const why = await agentReason(code);
    if (myGen === gen) set("error", why, null);
  };
}

/* EventSource verraet nie, woran es lag. Also einmal nachfragen – sonst heisst
   jeder Fehler "Server weg", auch ein vertippter Code. */
async function agentReason(code) {
  try {
    const r = await fetch("/api/state?code=" + encodeURIComponent(code), { cache: "no-store" });
    if (r.status === 400) {
      // Der Server laesst 6 bis 16 Zeichen zu (CODE_RE). Hier stand frueher
      // "4 bis 12" - wer sich danach richtete, kam nicht weiter.
      return "Mit der ID \"" + code + "\" stimmt etwas nicht – sie besteht aus "
        + "6 bis 16 Buchstaben und Ziffern. Der Agent zeigt sie dir in seinem "
        + "Fenster an.";
    }
    if (r.ok) return "Verbindung unterbrochen, es geht gleich von selbst weiter";
    return "Darts Minigames meldet einen Fehler (" + r.status + ")";
  } catch (e) {
    return "Darts Minigames selbst ist gerade nicht erreichbar – an deinem Agenten "
      + "liegt es nicht. Versuch es in einem Moment noch einmal.";
  }
}

/* ---------- Befehle ans Board ---------- */

/* start | stop | reset – das Board erwartet PUT fuer start/stop und POST fuer reset. */
export async function boardCmd(cmd) {
  if (isManual()) throw new Error("ohne angebundenes Board gibt es nichts zu starten oder zu stoppen");
  if (isAgent()) {
    const r = await fetch("/api/cmd", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: target().trim().toUpperCase(), cmd }),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || "HTTP " + r.status);
    return d;
  }
  const r = await fetch(baseUrl() + "/api/" + cmd,
    fetchOpts({ method: cmd === "reset" ? "POST" : "PUT" }));
  if (!r.ok) throw new Error("dein Board meldet einen Fehler (" + r.status + ")");
  return { ok: true };
}
