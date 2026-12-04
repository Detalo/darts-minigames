/* Das Lobby-Fenster: Spielernamen und das Online-Spiel.

   Erreichbar ueber den Knopf "Lobby" in der Navileiste. Gespeichert wird je
   Spieler unter "name0"/"name1" im Browser – wer nichts eintraegt, heisst wie
   in config.js (PLAYERS.names).

   ------------------------------------------------------------- Der Aufbau --
   Das Fenster folgt der Frage, die am Anfang steht: zu zweit hier oder online
   gegeneinander? Zwei Kacheln, und erst danach das, was der gewaehlte Weg
   braucht. Frueher steckte diese Entscheidung als Auswahlliste in der Zeile von
   Spieler B, und ein Knopf "Speichern" eroeffnete nebenbei die Lobby – man
   musste das Fenster kennen, um es zu bedienen.

   Jetzt tut jeder Knopf genau eine Sache: "Lobby eroeffnen" eroeffnet,
   "Beitreten" tritt bei, "Fertig" schliesst nur das Fenster. Die Namen werden
   im Tippen gespeichert, nicht erst beim Schliessen.

   --------------------------------------------------------- Namen und Rollen --
   Online zaehlt nur der eigene Name. Man traegt ihn in sein eigenes Feld ein
   (Gastgeber = Spieler A, wer beitritt = Spieler B), und wie der andere heisst,
   sagt dessen Seite mit jedem Spielstand. Vorher wurden beide Namen von beiden
   Seiten ueberschrieben – wer als Gast etwas eintippte, sah es beim naechsten
   Wurf des Gastgebers wieder verschwinden. */
import { PLAYERS } from "../config.js";
import { $ } from "./dom.js";
import * as lobby from "./lobby.js";

const KEY = (p) => "name" + p;
const SLOTS = PLAYERS.names.map((_, p) => p);

function load(p) {
  try { return (localStorage.getItem(KEY(p)) || "").trim(); } catch (e) { return ""; }
}
function store(p, v) {
  try { if (v) localStorage.setItem(KEY(p), v); else localStorage.removeItem(KEY(p)); }
  catch (e) { /* voll / privater Modus */ }
}

const names = SLOTS.map(load);

/* Der eigene Name fuer Online-Partien – bewusst neben den beiden Plaetzen und
   nicht in einem von ihnen. Welcher Platz einem gehoert, haengt ja daran, ob
   man eroeffnet oder beitritt; wuerde der eingetippte Name in den Platz
   geschrieben, machte ein Beitreten aus "Spieler B" den eigenen Namen und der
   Name des Mitspielers vom letzten Abend waere weg. */
const ONLINE_KEY = "nameOnline";
let ownName = (() => {
  try { return (localStorage.getItem(ONLINE_KEY) || "").trim(); } catch (e) { return ""; }
})();
let changed = null;
let pick = "local";        // welche Kachel gewaehlt ist: "local" | "online"

/* Von der Gegenseite uebernommene Namen. */
let remote = null;
export function setRemoteNames(list) {
  remote = Array.isArray(list) && list.length === 2 ? list.slice() : null;
}

/* Der Name eines Spielers – der Rueckfall steht in config.js.
   Online gilt fuer den eigenen Platz immer der eigene Eintrag; nur den Namen
   des anderen holt man sich von drueben. */
export function playerName(p) {
  if (lobby.isOnline() && p === lobby.myIndex()) {
    return ownName || names[0] || PLAYERS.names[p];
  }
  if (remote && remote[p]) return remote[p];
  return names[p] || PLAYERS.names[p];
}

/* Sich beim Mitspieler vorstellen. Der Spielstand bringt beide Namen mit, aber
   der kommt erst mit dem ersten Wurf – bis dahin stuende auf der Spielerkarte
   der Name, den man selbst irgendwann einmal fuer Platz B eingetippt hat. Diese
   Meldung hebt der Server nicht auf; sie geht neu raus, wenn beide da sind oder
   man seinen Namen aendert.

   Wichtig ist der **Gegengruss**: wer eine Vorstellung bekommt, stellt sich
   selbst vor. Ohne den bliebe ein neu geladener Browser namenlos, denn die
   andere Seite merkt von dem Neuladen unter Umstaenden gar nichts – der alte,
   tote Strom zaehlt noch ein paar Sekunden mit, der Zaehler faellt also nie
   unter zwei und "beide sind da" wechselt nicht. `reply` beendet den Austausch
   nach genau einem Hin und Her. */
function sayWho(reply) {
  const snap = lobby.snapshot();
  if (!snap.together) return;
  lobby.sendNow({ kind: "who", i: snap.index, name: playerName(snap.index), reply: !!reply });
}

/* Beim Tippen im Namensfeld nicht je Buchstabe melden. */
let whoTimer = null;
function sayWhoSoon() {
  clearTimeout(whoTimer);
  whoTimer = setTimeout(() => sayWho(false), 500);
}

let wasTogether = false;
lobby.onLobby((snap) => {
  if (snap.together && !wasTogether) sayWho(false);
  wasTogether = snap.together;
});
lobby.onMessage((msg) => {
  if (!msg || msg.kind !== "who" || msg.own) return;
  notePeerName(msg.i === 1 ? 1 : 0, msg.name);
  if (!msg.reply) sayWho(true);
});

/* Einen einzelnen Namen von drueben merken. Der Spielstand bringt beide Namen
   mit, aber der kommt erst mit dem ersten Wurf – eine Chatzeile ist oft frueher
   da, und bis dahin stuende auf der Spielerkarte "Spieler B". */
export function notePeerName(p, name) {
  const n = String(name || "").trim();
  if (!n || (lobby.isOnline() && p === lobby.myIndex())) return;
  if (!remote) remote = [null, null];
  if (remote[p] === n) return;
  remote[p] = n;
  render();
  if (changed) changed();
}

/* Namen, die diese Seite meldet: der eigene aus dem eigenen Feld, der andere
   so, wie er zuletzt von drueben kam. */
export function nameList() { return [playerName(0), playerName(1)]; }

function setName(p, v) {
  names[p] = (v || "").trim().slice(0, 14);
  store(p, names[p]);
  if (changed) changed();
}

function setOwnName(v) {
  ownName = (v || "").trim().slice(0, 14);
  try {
    if (ownName) localStorage.setItem(ONLINE_KEY, ownName);
    else localStorage.removeItem(ONLINE_KEY);
  } catch (e) { /* voll / privater Modus */ }
  if (changed) changed();
  sayWhoSoon();           // Umbenennen soll beim Mitspieler ankommen
}

/* ---------- Anzeige ---------- */

/* Fenster oeffnen, Felder auf den aktuellen Stand stellen. */
export function openNames() {
  pick = lobby.isOnline() ? "online" : pick;
  render();
  $("players").classList.add("show");
  const first = pick === "online" ? $("nameMe") : $("name0");
  if (first) { first.focus(); first.select(); }
}

/* Alles, was das Fenster zeigt, folgt aus zwei Dingen: der gewaehlten Kachel
   und dem Zustand der Lobby. Darum eine einzige Funktion statt verstreuter
   Umschalterei – sie laeuft auch bei jeder Meldung der Lobby. */
function render() {
  const snap = lobby.snapshot();
  const online = snap.mode !== "off" ? true : pick === "online";
  const live = snap.mode !== "off";
  const mine = snap.index;

  document.querySelectorAll("#modePick .pickOpt").forEach((b) => {
    b.classList.toggle("on", (b.dataset.kind === "online") === online);
    // Solange eine Lobby laeuft, wird die Wahl nicht nebenbei umgeworfen –
    // dafuer gibt es "Lobby verlassen".
    b.disabled = live;
  });

  $("localBox").classList.toggle("hidden", online);
  $("onlineBox").classList.toggle("hidden", !online);
  $("waysBox").classList.toggle("hidden", live);
  $("liveBox").classList.toggle("hidden", !live);
  $("lobbyLeave").classList.toggle("hidden", !live);

  SLOTS.forEach((p) => { const el = $(KEY(p)); if (el) el.value = names[p]; });

  // Das Feld gehoert dem eigenen Namen; die Farbe daneben zeigt, welcher Platz
  // einem gerade gehoert – als Gast ist man Spieler B.
  $("nameMe").value = ownName || names[0];
  $("nameMe").placeholder = PLAYERS.names[mine];
  $("whoMe").className = "who p" + mine;

  if (live) {
    $("lobbyCode").textContent = snap.code;
    $("lobbyLink").classList.toggle("hidden", snap.mode !== "host");
    $("lobbyDot").className = "dot " + (snap.together ? "ok" : "busy");
    $("lobbyState").textContent = snap.together
      ? (snap.mode === "host"
          ? "Mitspieler ist da – du bist Spieler A und wählst das Spiel."
          : "Verbunden – du bist Spieler B. Der Gastgeber wählt das Spiel.")
      : (snap.mode === "host"
          ? "Warte auf den Mitspieler. Gib ihm den Code oder den Link."
          : "Warte auf den Gastgeber zum Code " + snap.code + " …");
  }
}

lobby.onLobby(render);

/* ---------- Bedienung ---------- */

function say(text) {
  const el = $("joinState");
  el.textContent = text || "";
  el.classList.toggle("hidden", !text);
}

export function initNames(onChange) {
  changed = onChange;

  document.querySelectorAll("#modePick .pickOpt").forEach((b) => {
    b.onclick = () => { pick = b.dataset.kind; say(""); render(); };
  });

  SLOTS.forEach((p) => {
    const el = $(KEY(p));
    if (!el) return;
    el.oninput = () => setName(p, el.value);
    el.onkeydown = (ev) => { if (ev.key === "Enter") $("players").classList.remove("show"); };
  });

  $("nameMe").oninput = () => setOwnName($("nameMe").value);

  $("lobbyOpen").onclick = () => {
    setOwnName($("nameMe").value);
    say("");
    try { lobby.host(lobby.newCode()); } catch (e) { say(e.message); }
  };

  const doJoin = () => {
    const code = $("joinCode").value;
    if (!lobby.validCode(code)) return say("Der Code braucht 6 bis 16 Zeichen – nur Buchstaben und Ziffern.");
    setOwnName($("nameMe").value);
    say("");
    try { lobby.join(code); } catch (e) { say(e.message); }
  };
  $("joinGo").onclick = doJoin;
  $("joinCode").onkeydown = (ev) => { if (ev.key === "Enter") doJoin(); };

  const flash = (btn, text) => {
    const alt = btn.textContent;
    btn.textContent = text;
    setTimeout(() => (btn.textContent = alt), 1600);
  };
  const copy = async (btn, text) => {
    try { await navigator.clipboard.writeText(text); flash(btn, "Kopiert ✓"); }
    catch (e) { flash(btn, text); }      // kein Zugriff: dann steht er wenigstens da
  };
  $("lobbyCopy").onclick = () => copy($("lobbyCopy"), lobby.snapshot().code);
  $("lobbyLink").onclick = () => copy($("lobbyLink"), inviteUrl(lobby.snapshot().code));

  $("lobbyLeave").onclick = () => {
    lobby.leave();
    setRemoteNames(null);
    pick = "local";
    say("");
    render();
    if (changed) changed();
  };

  $("namesSave").onclick = () => $("players").classList.remove("show");

  render();
  // Beim allerersten Besuch einmal oeffnen, damit die Namen stehen, bevor
  // gespielt wird. Wer schon einmal da war – oder gerade in eine laufende Lobby
  // zurueckkehrt – bekommt das Fenster nicht mehr vor die Nase gesetzt; genau
  // das war nach einem F5 mitten im Spiel besonders laestig.
  if (!names.some(Boolean) && !lobby.isOnline()) openNames();
}

/* Der Einladungslink ist der bequemste Weg: wer ihn oeffnet, ist drin, ohne
   etwas abzutippen. main.js liest den Parameter beim Laden aus. */
export function inviteUrl(code) {
  const u = new URL(window.location.href);
  u.search = "?lobby=" + encodeURIComponent(code);
  u.hash = "";
  return u.toString();
}
