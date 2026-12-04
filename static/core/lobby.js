/* Online-Lobby: zwei Browser teilen sich eine Partie.

   Jeder wirft dabei auf sein eigenes Autodarts-Board – die Verbindung dorthin
   (core/link.js) bleibt unveraendert. Geteilt wird der Spielstand und der Chat
   (core/chat.js); beides laeuft ueber denselben Strom.

   ------------------------------------------------------------ Das Verfahren --
   Uebertragen wird nicht "wer hat was geworfen", sondern der komplette
   Spielzustand. Der Grund steht in core/game.js: this.g haelt den ganzen Stand
   und wird fuer "Aufnahme zurueck" ohnehin schon geklont – er ist also
   vollstaendig serialisierbar. Wuerden stattdessen nur die Wuerfe uebertragen
   und beide Seiten rechneten selbst weiter, liefen sie auseinander, sobald ein
   Modus wuerfelt (Sperrzahl, Fightclub, Turmverteidigung und drei weitere tun
   das) oder die Einstellungen der beiden Browser sich unterscheiden.

   Es sendet immer genau die Seite, die gerade wirft ("am Zug"). Die andere
   uebernimmt, was ankommt, und ignoriert solange ihr eigenes Board. Wechselt
   der Werfer, wechselt mit dem naechsten Zustand auch, wer sendet – beide
   lesen denselben Wert aus g, darum sind sie sich darueber immer einig.

   Gastgeber ist Spieler 0, wer beitritt ist Spieler 1.

   ------------------------------------------------- Neuladen mitten im Spiel --
   Ein F5 darf die Partie nicht kosten. Dafuer arbeiten drei Dinge zusammen:

     * Rolle und Code liegen im localStorage und werden **nur** von leave()
       geloescht. Frueher raeumte open() ueber leave() auf und schrieb beim
       Wiederherstellen nichts zurueck – die Lobby ueberlebte dann genau ein
       Neuladen, beim zweiten stand man ohne alles da.
     * Die eigene Kennung liegt in der sessionStorage. Sie ueberlebt damit das
       Neuladen (sonst haelt man die eigenen Nachrichten fuer fremde), gilt aber
       je Tab – zwei Tabs sind zwei Spieler.
     * Der Server hebt den letzten Stand und den Chatverlauf auf und liefert sie
       beim Verbinden mit replay=true nach. Nachgeliefertes darf auch von einem
       selbst sein; doppelt Zugestelltes faengt die laufende Nummer ab. */

const SEND_URL = "/api/lobby/send";
const STORE = "darts.lobby";
const ME_KEY = "darts.me";

/* Ohne verwechselbare Zeichen – der Code wird vorgelesen und abgetippt. */
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

let mode = "off";      // "off" | "host" | "guest"
let code = "";
let peers = 0;
let es = null;
let gen = 0;
let lastSeq = 0;       // hoechste gesehene laufende Nummer dieser Lobby

function rnd(n) {
  const r = new Uint32Array(n);
  if (window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(r);
  else for (let i = 0; i < n; i++) r[i] = Math.floor(Math.random() * 2 ** 32);
  return Array.from(r, (v) => ALPHABET[v % ALPHABET.length]).join("");
}

/* Eigene Kennung, damit die eigene Nachricht im Strom erkannt und uebersprungen
   werden kann – der Server verteilt an alle, auch an den Absender. In der
   sessionStorage, damit ein Neuladen dieselbe Kennung behaelt. */
const me = (() => {
  try {
    const v = sessionStorage.getItem(ME_KEY);
    if (v) return v;
    const neu = rnd(12);
    sessionStorage.setItem(ME_KEY, neu);
    return neu;
  } catch (e) { return rnd(12); }      // privater Modus: dann eben je Laden neu
})();

const msgSubs = [];
const stateSubs = [];
export const onMessage = (fn) => msgSubs.push(fn);
export const onLobby = (fn) => stateSubs.push(fn);

export const isOnline = () => mode !== "off";
export const isHost = () => mode === "host";
export const myIndex = () => (mode === "guest" ? 1 : 0);
export const snapshot = () => ({ mode, code, peers, index: myIndex(), together: peers >= 2 });

function announce() { const s = snapshot(); stateSubs.forEach((f) => f(s)); }

export function newCode() { return rnd(8); }

export function validCode(c) {
  return /^[A-Z0-9]{6,16}$/.test(String(c || "").trim().toUpperCase());
}

/* Gemerkt wird Rolle und Code. */
function load() {
  try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch (e) { return {}; }
}
function remember(kind, c) {
  try {
    if (kind === "off") localStorage.removeItem(STORE);
    else localStorage.setItem(STORE, JSON.stringify({ mode: kind, code: c }));
  } catch (e) { /* voll / privat */ }
}

export function savedCode() { return load().code || ""; }

/* Beim Laden der Seite aufrufen: war man in einer Lobby, wieder hinein.
   Der Eintrag bleibt dabei stehen – auch das zweite und dritte Neuladen
   findet noch zurueck. */
export function restore() {
  const v = load();
  if (v.mode === "host" || v.mode === "guest") {
    try { open(v.mode, v.code); } catch (e) { remember("off"); }
  }
}

/* ---------- Verbinden ---------- */

export function host(c) { open("host", c || savedCode() || newCode()); }
export function join(c) { open("guest", c); }

function open(kind, c) {
  const clean = String(c || "").trim().toUpperCase();
  if (!validCode(clean)) throw new Error("Der Code braucht 6 bis 16 Zeichen – nur Buchstaben und Ziffern.");
  close();
  mode = kind;
  code = clean;
  lastSeq = 0;
  remember(kind, clean);
  gen += 1;
  const myGen = gen;
  es = new EventSource("/api/lobby/stream?code=" + encodeURIComponent(clean));
  es.onmessage = (ev) => {
    if (myGen !== gen) return;
    let d;
    try { d = JSON.parse(ev.data); } catch (e) { return; }

    // Anwesenheit: der Server meldet sie von sich aus, sobald jemand kommt oder
    // geht. Frueher erfuhr der Gastgeber erst beim naechsten Wurf, dass sein
    // Mitspieler ueberhaupt da ist.
    if (d.hello || d.presence) { peers = d.peers || 0; return announce(); }

    // Doppelt Zugestelltes abfangen: reisst der SSE-Strom ab, verbindet der
    // Browser von selbst neu und bekommt den Verlauf ein zweites Mal.
    if (typeof d.seq === "number") {
      if (d.seq <= lastSeq) return;
      lastSeq = d.seq;
    }
    if (!d.payload) return;

    // Das eigene Echo eines Spielstands ist wertlos – nachgeliefertes dagegen
    // nicht: nach einem Neuladen ist genau das der eigene, verlorene Stand.
    // Chatzeilen kommen immer durch, auch die eigenen: so steht im Fenster,
    // was der Server wirklich angenommen hat.
    const own = d.from === me;
    if (own && !d.replay && d.payload.kind !== "chat") return;
    const msg = Object.assign({}, d.payload, { own, replay: !!d.replay });
    msgSubs.forEach((f) => f(msg));
  };
  es.onerror = () => { if (myGen === gen) { peers = 0; announce(); } };
  announce();
}

/* Verbindung trennen, ohne die gemerkte Rolle anzufassen. */
function close() {
  gen += 1;
  if (es) { es.close(); es = null; }
  mode = "off"; code = ""; peers = 0; lastSeq = 0;
}

/* Die Lobby wirklich verlassen – erst hier faellt der Eintrag im Browser weg. */
export function leave() {
  remember("off");
  close();
  announce();
}

/* ---------- Senden ---------- */

let busy = false;
let queued = null;

/* Spielstand: nur eine Anfrage gleichzeitig; was waehrenddessen anfaellt,
   ersetzt die wartende – es zaehlt immer nur der neueste Stand, nicht die
   Historie. */
export function send(payload) {
  if (!isOnline()) return;
  queued = payload;
  if (busy) return;
  flush();
}

async function flush() {
  if (!queued || !isOnline()) return;
  busy = true;
  const payload = queued;
  queued = null;
  await post(payload);
  busy = false;
  if (queued) flush();
}

/* Alles ausser dem Spielstand: hier darf nichts verschluckt werden, jede
   Nachricht muss raus. Darum eine echte Warteschlange statt "der neueste
   gewinnt" – und getrennt vom Spielstand, sonst wuerfe eine Chatzeile den
   wartenden Stand weg (oder umgekehrt). */
const outQueue = [];
let outBusy = false;

export function sendNow(payload) {
  if (!isOnline() || !payload) return;
  outQueue.push(payload);
  if (!outBusy) drain();
}

export function sendChat(text, name, index) {
  const t = String(text || "").trim();
  if (!t) return;
  sendNow({ kind: "chat", text: t.slice(0, 400), name: String(name || ""), i: index });
}

async function drain() {
  outBusy = true;
  while (outQueue.length && isOnline()) await post(outQueue.shift());
  outBusy = false;
}

async function post(payload) {
  try {
    const r = await fetch(SEND_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code, from: me, payload }),
    });
    const d = await r.json().catch(() => ({}));
    if (r.ok && typeof d.peers === "number" && d.peers !== peers) {
      peers = d.peers;
      announce();
    }
  } catch (e) { /* naechster Versuch kommt mit dem naechsten Stand */ }
}
