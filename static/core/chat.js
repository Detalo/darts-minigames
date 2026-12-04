/* Chat zwischen den beiden Spielern einer Online-Lobby.

   Sichtbar ist er nur, solange man online ist: unten rechts eine Sprechblase,
   ein Klick klappt das Fenster auf. Waehrend eines lokalen Spiels gibt es nichts
   zu schreiben, also steht dort auch nichts im Weg.

   Der Chat nimmt denselben Weg wie der Spielstand (core/lobby.js, Endpunkt
   /api/lobby/send und der SSE-Strom zurueck) und bekommt auch dieselbe
   Behandlung fuer Abrisse: der Server hebt die letzten Zeilen auf und liefert
   sie beim Verbinden mit replay=true nach. Ein F5 mitten im Gespraech kostet
   also nichts, und was doppelt ankommt, hat lobby.js schon an der laufenden
   Nummer aussortiert.

   Anders als beim Spielstand wird die eigene Zeile **nicht** sofort lokal
   angezeigt, sondern erst, wenn sie ueber den Strom zurueckkommt. Das ist einen
   Wimpernschlag langsamer und dafuer ehrlich: im Fenster steht nur, was der
   Server auch wirklich angenommen hat. */
import { UI } from "../config.js";
import { $, esc } from "./dom.js";
import * as lobby from "./lobby.js";
import { notePeerName, playerName } from "./players.js";
import { play } from "./sound.js";

const MAX_LINES = 200;        // im Fenster; der Server haelt ohnehin weniger vor

let open = false;
let unread = 0;
let lastPeers = 0;

const uhr = (t) => new Date((t || Date.now() / 1000) * 1000)
  .toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });

function atBottom() {
  const el = $("chatLog");
  return el.scrollHeight - el.scrollTop - el.clientHeight < 40;
}
function toBottom() { const el = $("chatLog"); el.scrollTop = el.scrollHeight; }

function add(html) {
  const log = $("chatLog");
  const stick = atBottom();
  log.insertAdjacentHTML("beforeend", html);
  while (log.children.length > MAX_LINES) log.removeChild(log.firstElementChild);
  if (stick || open) toBottom();
}

/* Eine Zeile vom Menschen. Die Spielerfarbe kommt aus dem Platz (0/1), damit
   man im Vorbeischauen sieht, wer geschrieben hat. */
function line(msg) {
  const own = !!msg.own;
  const p = msg.i === 1 ? 1 : 0;
  const wer = msg.name || playerName(p);
  // "fresh" laesst die Zeile hereinfahren. Nachgeliefertes bekommt es nicht:
  // nach einem Neuladen faehrt sonst der ganze Verlauf auf einmal herein.
  return `<div class="cmsg ${own ? "own" : "them"} p${p}${msg.replay ? "" : " fresh"}">`
    + `<span class="cwho">${esc(wer)}</span>`
    + `<span class="ctext">${esc(msg.text)}</span>`
    + `<span class="ctime">${esc(uhr(msg.t))}</span></div>`;
}

/* Eine Zeile vom System (jemand kommt, jemand geht). */
function note(text) { return `<div class="cnote fresh">${esc(text)}</div>`; }

/* ---------- Aufpoppen am Rand ----------
   Eine hereinkommende Nachricht steht ein paar Sekunden ueber der Sprechblase,
   damit man sie mitbekommt, ohne den Blick von der Scheibe zu nehmen. Nur bei
   geschlossenem Fenster – ist es offen, steht die Zeile ja schon da.

   Mehrere kurz hintereinander stapeln sich (die neueste unten) und laufen jede
   fuer sich ab; wer die letzte ueberschriebe, verschluckte die davor. */
const POPS_MAX = 3;

function pop(msg) {
  const box = $("chatPops");
  const ms = UI.chatPopMs;
  if (!box || !(ms > 0)) return;
  const el = document.createElement("div");
  el.className = "chatPop p" + (msg.i === 1 ? 1 : 0);
  el.innerHTML = `<span class="cwho">${esc(msg.name || playerName(msg.i === 1 ? 1 : 0))}</span>`
    + `<span class="ctext">${esc(msg.text)}</span>`;
  // Ein Klick fuehrt dahin, wo man antworten kann - das ist die naheliegende
  // Bewegung, wenn da gerade etwas aufgeploppt ist.
  el.onclick = () => { drop(el); setOpen(true); };
  box.appendChild(el);
  while (box.children.length > POPS_MAX) drop(box.firstElementChild, true);
  el._t = setTimeout(() => drop(el), ms);
}

function drop(el, now) {
  if (!el || !el.parentNode) return;
  clearTimeout(el._t);
  if (now) return el.remove();
  // Erst ausblenden, dann wegnehmen. Laeuft die Bewegung nicht (Einstellung aus
  // oder das System mag keine), greift der Zeitgeber trotzdem.
  el.classList.add("go");
  setTimeout(() => el.remove(), 260);
}

function dropAll() {
  const box = $("chatPops");
  if (box) [...box.children].forEach((el) => drop(el, true));
}

/* Die Kopfzeile des Fensters: mit wem man da schreibt. */
function head() {
  const snap = lobby.snapshot();
  $("chatPeer").textContent = snap.mode === "off" ? "Chat"
    : snap.together ? "Chat mit " + playerName(snap.index === 0 ? 1 : 0)
    : "Chat – noch niemand da";
}

function setUnread(n) {
  unread = Math.max(0, n);
  const b = $("chatBadge");
  b.textContent = unread > 9 ? "9+" : String(unread);
  b.classList.toggle("hidden", unread === 0);
  $("chatBubble").classList.toggle("alert", unread > 0);
}

function setOpen(v) {
  open = v;
  if (open) dropAll();                    // im Fenster steht alles ohnehin
  $("chat").classList.toggle("open", open);
  $("chatBubble").setAttribute("aria-expanded", open ? "true" : "false");
  if (open) { setUnread(0); toBottom(); $("chatText").focus(); }
}

/* ---------- Anbindung an die Lobby ---------- */

lobby.onMessage((msg) => {
  if (!msg) return;
  // Alles, was kein Chat ist (die Vorstellung "so heisse ich", ein Spielstand),
  // kann den Namen des anderen mitbringen – players.js hat ihn dann schon
  // uebernommen, denn dessen Modul wird vor diesem geladen. Also Kopfzeile neu.
  if (msg.kind !== "chat") return head();
  if (!msg.own) notePeerName(msg.i === 1 ? 1 : 0, msg.name);
  add(line(msg));
  head();
  if (msg.own || msg.replay) return;      // eigenes und Nachgeliefertes stoert nicht
  if (!open) { setUnread(unread + 1); pop(msg); }
  play("chat");
});

lobby.onLobby((snap) => {
  const live = snap.mode !== "off";
  $("chat").classList.toggle("hidden", !live);
  if (!live) {                            // Lobby verlassen: Fenster leeren
    $("chatLog").innerHTML = "";
    dropAll();
    setUnread(0);
    setOpen(false);
    lastPeers = 0;
    return;
  }
  head();
  // Kommen und Gehen nur melden, wenn es wirklich eine Aenderung ist. Der
  // Server zaehlt offene Stroeme, und ein Strom, dessen Browser weg ist, faellt
  // erst beim naechsten Schreiben auf - der Zaehler darf also zappeln.
  if (snap.peers >= 2 && lastPeers < 2) add(note("Dein Mitspieler ist da."));
  else if (snap.peers < 2 && lastPeers >= 2) add(note("Dein Mitspieler ist weg."));
  lastPeers = snap.peers;
});

/* ---------- Bedienung ---------- */

export function initChat() {
  $("chatBubble").onclick = () => setOpen(!open);
  $("chatClose").onclick = () => setOpen(false);

  $("chatForm").onsubmit = (ev) => {
    ev.preventDefault();
    const el = $("chatText");
    const text = el.value.trim();
    if (!text) return;
    el.value = "";
    const i = lobby.myIndex();
    lobby.sendChat(text, playerName(i), i);
  };

  // Escape schliesst nur den Chat, nicht die ganze Seite - und nur, wenn er
  // offen ist, sonst nimmt er der Fenster-Behandlung in main.js die Taste weg.
  $("chatText").onkeydown = (ev) => {
    if (ev.key === "Escape") { ev.stopPropagation(); setOpen(false); }
  };

  setUnread(0);
}
