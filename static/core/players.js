/* The lobby window: number of players, names and the online game.

   Reached via the "Lobby" button in the nav bar. Each seat's name is stored
   under "name0" … "name3" in the browser, the number of players for a game at
   one board under "darts.count" – anyone who enters nothing is called
   what config.js says (PLAYERS.names).

   ------------------------------------------------------------- The layout --
   The window follows the question that comes first: together at one board,
   or online? Two tiles, and only after that what the chosen way
   needs. Every button does exactly one thing: "Open lobby" opens,
   "Join" joins, "Done" only closes the window. Names are saved as you type,
   not only on closing.

   ------------------------------------------------------- Names and seats --
   The name fields always belong to the people at **this** browser. At one
   board that is all players (1–4). Online it is the seats the host has
   given this browser: if it has two, there are two fields here, and the
   first name belongs to the front one of the two seats.

   What the others are called, their browsers say themselves (message "who").
   Before, all names were overwritten by all sides – anything a guest
   typed vanished again with the host's next throw.

   The host hands out the seats, right here in the window: one dropdown per
   seat, choosing which browser it belongs to. Whoever joins gets a free
   seat by themselves (core/lobby.js), as long as no game is running. */
import { PLAYERS } from "../config.js";
import { $, esc } from "./dom.js";
import * as lobby from "./lobby.js";

const MAX = PLAYERS.max || 4;
const KEY = (p) => "name" + p;
const COUNT_KEY = "darts.count";
const SLOTS = Array.from({ length: MAX }, (_, p) => p);
const LETTER = (p) => "ABCD"[p] || String(p + 1);

function load(k) {
  try { return (localStorage.getItem(k) || "").trim(); } catch (e) { return ""; }
}
function store(k, v) {
  try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); }
  catch (e) { /* full / private mode */ }
}

const names = SLOTS.map((p) => load(KEY(p)));
// Online games used to have their own name next to the seats.
// Anyone who only entered that one should not lose it.
if (!names[0] && load("nameOnline")) names[0] = load("nameOnline");

let localCount = (() => {
  const n = parseInt(load(COUNT_KEY), 10);
  return n >= 1 && n <= MAX ? n : PLAYERS.count || 2;
})();

let changed = null;
let pick = "local";        // which tile is chosen: "local" | "online"

/* ---------- Number of players ---------- */

/* How many are playing right now? Online the host's seat assignment counts. */
export function playerCount() {
  if (lobby.isOnline()) return Math.max(1, lobby.seatCount());
  return localCount;
}

/* ---------- Names ---------- */

/* Names of the other browsers, per ID in the order of their seats. */
const peerNames = {};
/* Fallback: names per seat as the last game state brought them. */
let remote = null;
export function setRemoteNames(list) {
  remote = Array.isArray(list) ? list.slice(0, MAX) : null;
}

/* A player's name – the fallback is in config.js.
   Names reach many innerHTML templates and come from other browsers too, so
   markup characters are dropped here, once, instead of at every template. */
const safeName = (s) => String(s || "").replace(/[<>&"'`]/g, "").slice(0, 20);
export function playerName(p) { return safeName(rawName(p)); }
function rawName(p) {
  if (!lobby.isOnline()) return names[p] || PLAYERS.names[p] || LETTER(p);
  const fixed = lobby.fixedName(p);
  if (fixed) return fixed;
  const owner = lobby.ownerOf(p);
  const k = lobby.rankOf(p);
  if (owner === lobby.myId()) return names[k] || PLAYERS.names[p];
  const list = peerNames[owner];
  if (list && list[k]) return list[k];
  if (remote && remote[p]) return remote[p];
  return PLAYERS.names[p] || LETTER(p);
}

/* What a browser is called in the seat assignment: after its first name. */
function browserLabel(id) {
  if (id === lobby.myId()) return (names[0] || "Me") + " (you)";
  const list = peerNames[id];
  const n = (list && list[0]) || "Guest";
  return lobby.connected(id) ? n : n + " (gone)";
}
export { browserLabel };

/* The names this browser reports: one per own seat, at least
   one – even someone without a seat (yet) should show up by name in the
   host's dropdown. */
function ownNames() {
  const mine = lobby.myNamedSeats();
  const k = Math.max(1, mine.length);
  return names.slice(0, k).map((n, i) => n || PLAYERS.names[mine[i] ?? i]);
}

/* Introduce yourself to the others. The game state carries all names, but
   it only comes with the first throw – until then the player card would
   only say "Player B". The server does not keep this message; it goes out
   again when someone comes or when you change your name.

   The key is the **return greeting**: whoever receives an introduction
   introduces themselves. Without it a reloaded browser would stay nameless.
   `reply` ends the exchange after exactly one round trip. */
function sayWho(reply) {
  if (!lobby.isOnline()) return;
  lobby.sendNow({ kind: "who", id: lobby.myId(), names: ownNames(), reply: !!reply });
}

let whoTimer = null;
function sayWhoSoon() {
  clearTimeout(whoTimer);
  whoTimer = setTimeout(() => sayWho(false), 500);
}

let lastIds = "";
let lastSeats = "";
lobby.onLobby((snap) => {
  // If someone joins, you introduce yourself. If your own number of seats
  // changes, so does the number of names you report.
  const idsKey = snap.ids.slice().sort().join(",");
  const seatKey = lobby.myNamedSeats().join(",");
  if (snap.mode !== "off" && (idsKey !== lastIds || seatKey !== lastSeats)) sayWhoSoon();
  lastIds = idsKey;
  lastSeats = seatKey;
});
lobby.onMessage((msg) => {
  // The sender as the server confirmed it - not the id inside the message,
  // which anyone could set to someone else's and rename them.
  if (!msg || msg.kind !== "who" || msg.own || !msg.from) return;
  const list = Array.isArray(msg.names) ? msg.names.map((n) => String(n || "").trim().slice(0, 14)) : [];
  const before = JSON.stringify(peerNames[msg.from] || null);
  peerNames[msg.from] = list;
  if (!msg.reply) sayWho(true);
  if (JSON.stringify(list) !== before) { render(); if (changed) changed(); }
});

/* Remember a single name that came with a chat line – that is often
   there earlier than the introduction. */
export function notePeerName(p, name) {
  const n = String(name || "").trim();
  const owner = lobby.ownerOf(p);
  if (!n || !owner || owner === lobby.myId()) return;
  const list = peerNames[owner] || [];
  const k = lobby.rankOf(p);
  if (list[k] === n) return;
  list[k] = n;
  peerNames[owner] = list;
  render();
  if (changed) changed();
}

/* Names of all seats as this side knows them – they travel with the game state. */
export function nameList() {
  return Array.from({ length: playerCount() }, (_, p) => playerName(p));
}

function setName(k, v) {
  names[k] = (v || "").trim().slice(0, 14);
  store(KEY(k), names[k]);
  if (lobby.isOnline()) renderSeats(lobby.snapshot());   // own name in the seat list
  if (changed) changed();
  sayWhoSoon();           // a rename should reach the others
}

function setCount(n) {
  const v = Math.max(1, Math.min(MAX, n));
  if (v === localCount) return;
  localCount = v;
  store(COUNT_KEY, String(v));
  render();
  if (changed) changed({ count: true });
}

/* ---------- Display ---------- */

export function openNames() {
  pick = lobby.isOnline() ? "online" : pick;
  render();
  $("players").classList.add("show");
  const first = $("name0");
  if (first) { first.focus(); first.select(); }
}

/* Which seats this browser's name fields mean right now. */
function fieldSeats(online) {
  if (!online) return SLOTS.slice(0, localCount);
  const mine = lobby.myNamedSeats();
  return mine.length ? mine : [lobby.isHost() ? 0 : -1];
}

/* Everything the window shows follows from two things: the chosen tile
   and the state of the lobby. Hence one single function instead of scattered
   toggling – it also runs on every lobby update. */
function render() {
  const snap = lobby.snapshot();
  const live = snap.mode !== "off";
  const online = live ? true : pick === "online";

  document.querySelectorAll("#modePick .pickOpt").forEach((b) => {
    b.classList.toggle("on", (b.dataset.kind === "online") === online);
    // While a lobby is running the choice is not overturned in passing –
    // that is what "Leave lobby" is for.
    b.disabled = live;
  });

  $("countBox").classList.toggle("hidden", online);
  document.querySelectorAll("#countBox [data-count]").forEach((b) => {
    b.classList.toggle("on", Number(b.dataset.count) === localCount);
  });
  $("onlineBox").classList.toggle("hidden", !online);
  $("waysBox").classList.toggle("hidden", live);
  $("liveBox").classList.toggle("hidden", !live);
  $("lobbyLeave").classList.toggle("hidden", !live);

  // Name fields: one per seat of this browser, the colour in front shows the seat.
  const seatsHere = fieldSeats(online);
  $("namesHint").textContent = !online ? ""
    : !live ? "Your name – if several people play at this browser, the host hands out more seats after joining."
    : lobby.myNamedSeats().length > 1 ? `${lobby.myNamedSeats().length} people play at this browser. Enter your names:`
    : snap.mine.length ? "Your name:"
    : "You have no seat right now – the host can give you one. Your name:";
  $("namesHint").classList.toggle("hidden", !online);
  SLOTS.forEach((k) => {
    const row = $("row" + k), el = $(KEY(k));
    if (!row || !el) return;
    const seat = seatsHere[k];
    row.classList.toggle("hidden", k >= seatsHere.length);
    if (el !== document.activeElement) el.value = names[k];
    el.placeholder = seat >= 0 ? PLAYERS.names[seat] : "Your name";
    row.querySelector(".who").className = "who p" + (seat >= 0 ? seat : 0);
  });

  if (live) {
    $("lobbyCode").textContent = snap.code;
    $("lobbyLink").classList.toggle("hidden", snap.mode !== "host");
    $("lobbyDot").className = "dot " + (snap.together ? "ok" : "busy");
    const others = snap.ids.filter((id) => id !== lobby.myId()).length;
    $("lobbyState").textContent = snap.mode === "host"
      ? (others ? `${others === 1 ? "One player is" : others + " players are"} here – you choose the game and hand out the seats.`
                : "Waiting for players. Give them the code or the link.")
      : (snap.together ? "Connected – the host chooses the game and hands out the seats."
                       : "Waiting for the host of code " + snap.code + " …");
    renderSeats(snap);
  }
}

/* The seat assignment. The host picks the browser per seat; the others
   see the same list read-only. */
function renderSeats(snap) {
  const box = $("seatBox");
  const host = snap.mode === "host";
  // The choice includes everyone who is here right now and everyone who
  // already has a seat (even if they are gone right now - otherwise their
  // seat would vanish from the dropdown).
  const pool = [];
  [lobby.myId(), ...snap.ids, ...snap.seats].forEach((id) => { if (id && !pool.includes(id)) pool.push(id); });

  const rows = snap.seats.map((id, p) => {
    const name = esc(playerName(p));
    const gone = !lobby.connected(id);
    const who = host
      ? `<select data-seat="${p}">` + pool.map((o) =>
          `<option value="${esc(o)}"${o === id ? " selected" : ""}>${esc(browserLabel(o))}</option>`).join("") + `</select>`
      : `<span class="seatOwner">${esc(browserLabel(id))}</span>`;
    const del = host && snap.seats.length > 1
      ? `<button type="button" class="ghost icon" data-drop="${p}" title="Remove seat">✕</button>` : "";
    return `<div class="seatRow${gone ? " gone" : ""}"><span class="who p${p}"></span>` +
      `<b>${LETTER(p)}</b><span class="seatName">${name}</span>${who}${del}</div>`;
  }).join("");

  const spare = pool.filter((id) => !snap.seats.includes(id) && lobby.connected(id));
  box.innerHTML = `<h3>Seats</h3>` + rows +
    (host && snap.seats.length < MAX
      ? `<button type="button" class="ghost" id="seatAdd">+ Seat</button>` : "") +
    (spare.length ? `<p class="hint">Spectators without a seat: ${spare.map((id) => esc(browserLabel(id))).join(", ")}</p>` : "") +
    (host ? `<p class="hint">Several seats for one browser means: several people play there at the same board. ` +
            `The bull-off decides the order at the board.</p>` : "");

  if (!host) return;
  box.querySelectorAll("select[data-seat]").forEach((sel) => {
    sel.onchange = () => {
      const list = lobby.seatList();
      list[Number(sel.dataset.seat)] = sel.value;
      lobby.setSeats(list);
    };
  });
  box.querySelectorAll("[data-drop]").forEach((b) => {
    b.onclick = () => {
      const list = lobby.seatList();
      list.splice(Number(b.dataset.drop), 1);
      lobby.setSeats(list);
    };
  });
  const add = $("seatAdd");
  if (add) add.onclick = () => {
    const list = lobby.seatList();
    // Suggestion: whoever is here and has no seat yet, otherwise yourself.
    list.push(spare[0] || lobby.myId());
    lobby.setSeats(list);
  };
}

lobby.onLobby(() => render());

/* ---------- Controls ---------- */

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
  document.querySelectorAll("#countBox [data-count]").forEach((b) => {
    b.onclick = () => setCount(Number(b.dataset.count));
  });

  SLOTS.forEach((k) => {
    const el = $(KEY(k));
    if (!el) return;
    el.oninput = () => setName(k, el.value);
    el.onkeydown = (ev) => { if (ev.key === "Enter") $("players").classList.remove("show"); };
  });

  $("lobbyOpen").onclick = () => {
    say("");
    try { lobby.host(lobby.newCode()); } catch (e) { say(e.message); }
  };

  const doJoin = () => {
    const code = $("joinCode").value;
    if (!lobby.validCode(code)) return say("The code needs 6 to 16 characters – letters and digits only.");
    say("");
    try { lobby.join(code); } catch (e) { say(e.message); }
  };
  $("joinGo").onclick = doJoin;
  $("joinCode").onkeydown = (ev) => { if (ev.key === "Enter") doJoin(); };

  const flash = (btn, text) => {
    const prev = btn.textContent;
    btn.textContent = text;
    setTimeout(() => (btn.textContent = prev), 1600);
  };
  const copy = async (btn, text) => {
    try { await navigator.clipboard.writeText(text); flash(btn, "Copied ✓"); }
    catch (e) { flash(btn, text); }      // no access: then at least it is shown
  };
  $("lobbyCopy").onclick = () => copy($("lobbyCopy"), lobby.snapshot().code);
  $("lobbyLink").onclick = () => copy($("lobbyLink"), inviteUrl(lobby.snapshot().code));

  $("lobbyLeave").onclick = () => {
    lobby.leave();
    setRemoteNames(null);
    pick = "local";
    say("");
    render();
    if (changed) changed({ count: true });
  };

  $("namesSave").onclick = () => $("players").classList.remove("show");

  render();
  // Open once on the very first visit, so the names are set before anyone
  // plays. Anyone who has been here before – or is just returning to a running
  // lobby – no longer gets the window pushed in their face; that was
  // especially annoying after an F5 in the middle of a game.
  if (!names.some(Boolean) && !lobby.isOnline()) openNames();
}

/* The invite link is the easiest way: whoever opens it is in, without
   typing anything. main.js reads the parameter on load. */
export function inviteUrl(code) {
  const u = new URL(window.location.href);
  u.search = "?lobby=" + encodeURIComponent(code);
  u.hash = "";
  return u.toString();
}
