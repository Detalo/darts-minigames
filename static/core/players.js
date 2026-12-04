/* The lobby window: player names and the online game.

   Reached via the "Lobby" button in the nav bar. Each player's name is stored
   under "name0"/"name1" in the browser – anyone who enters nothing is called
   what config.js says (PLAYERS.names).

   ------------------------------------------------------------- The layout --
   The window follows the question that comes first: two players here, or online
   against each other? Two tiles, and only after that what the chosen way
   needs. This decision used to be a dropdown in Player B's row, and a "Save"
   button opened the lobby on the side – you had to know the window to use it.

   Now every button does exactly one thing: "Open lobby" opens,
   "Join" joins, "Done" only closes the window. Names are saved as you type,
   not only on closing.

   ------------------------------------------------------- Names and roles --
   Online only your own name counts. You enter it in your own field
   (host = Player A, whoever joins = Player B), and the other side reports
   its own name with every game state. Before, both names were overwritten
   by both sides – anything a guest typed vanished again with the host's
   next throw. */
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
  catch (e) { /* full / private mode */ }
}

const names = SLOTS.map(load);

/* Your own name for online games – deliberately next to the two slots and
   not in one of them. Which slot is yours depends on whether you open or
   join; if the typed name were written into the slot, joining would turn
   "Player B" into your own name, and last night's opponent's name would be
   gone. */
const ONLINE_KEY = "nameOnline";
let ownName = (() => {
  try { return (localStorage.getItem(ONLINE_KEY) || "").trim(); } catch (e) { return ""; }
})();
let changed = null;
let pick = "local";        // which tile is chosen: "local" | "online"

/* Names taken over from the other side. */
let remote = null;
export function setRemoteNames(list) {
  remote = Array.isArray(list) && list.length === 2 ? list.slice() : null;
}

/* A player's name – the fallback is in config.js.
   Online, your own slot always uses your own entry; only the other
   player's name comes from across. */
export function playerName(p) {
  if (lobby.isOnline() && p === lobby.myIndex()) {
    return ownName || names[0] || PLAYERS.names[p];
  }
  if (remote && remote[p]) return remote[p];
  return names[p] || PLAYERS.names[p];
}

/* Introduce yourself to the other player. The game state carries both names,
   but it only comes with the first throw – until then the player card would
   show whatever name you once typed for slot B yourself. The server does not
   keep this message; it goes out again when both are there or when you change
   your name.

   The key is the **return greeting**: whoever receives an introduction
   introduces themselves. Without it a reloaded browser would stay nameless,
   because the other side may not notice the reload at all – the old, dead
   stream still counts for a few seconds, so the counter never drops below
   two and "both are there" never changes. `reply` ends the exchange after
   exactly one round trip. */
function sayWho(reply) {
  const snap = lobby.snapshot();
  if (!snap.together) return;
  lobby.sendNow({ kind: "who", i: snap.index, name: playerName(snap.index), reply: !!reply });
}

/* Do not report every letter while typing in the name field. */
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

/* Remember a single name from across. The game state carries both names,
   but it only comes with the first throw – a chat line is often there
   earlier, and until then the player card would say "Player B". */
export function notePeerName(p, name) {
  const n = String(name || "").trim();
  if (!n || (lobby.isOnline() && p === lobby.myIndex())) return;
  if (!remote) remote = [null, null];
  if (remote[p] === n) return;
  remote[p] = n;
  render();
  if (changed) changed();
}

/* Names this side reports: your own from your own field, the other one
   as it last came from across. */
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
  } catch (e) { /* full / private mode */ }
  if (changed) changed();
  sayWhoSoon();           // a rename should reach the other player
}

/* ---------- Display ---------- */

/* Open the window, set the fields to the current state. */
export function openNames() {
  pick = lobby.isOnline() ? "online" : pick;
  render();
  $("players").classList.add("show");
  const first = pick === "online" ? $("nameMe") : $("name0");
  if (first) { first.focus(); first.select(); }
}

/* Everything the window shows follows from two things: the chosen tile
   and the state of the lobby. Hence one single function instead of scattered
   toggling – it also runs on every lobby update. */
function render() {
  const snap = lobby.snapshot();
  const online = snap.mode !== "off" ? true : pick === "online";
  const live = snap.mode !== "off";
  const mine = snap.index;

  document.querySelectorAll("#modePick .pickOpt").forEach((b) => {
    b.classList.toggle("on", (b.dataset.kind === "online") === online);
    // While a lobby is running the choice is not overturned in passing –
    // that is what "Leave lobby" is for.
    b.disabled = live;
  });

  $("localBox").classList.toggle("hidden", online);
  $("onlineBox").classList.toggle("hidden", !online);
  $("waysBox").classList.toggle("hidden", live);
  $("liveBox").classList.toggle("hidden", !live);
  $("lobbyLeave").classList.toggle("hidden", !live);

  SLOTS.forEach((p) => { const el = $(KEY(p)); if (el) el.value = names[p]; });

  // The field belongs to your own name; the colour next to it shows which slot
  // is yours right now – as the guest you are Player B.
  $("nameMe").value = ownName || names[0];
  $("nameMe").placeholder = PLAYERS.names[mine];
  $("whoMe").className = "who p" + mine;

  if (live) {
    $("lobbyCode").textContent = snap.code;
    $("lobbyLink").classList.toggle("hidden", snap.mode !== "host");
    $("lobbyDot").className = "dot " + (snap.together ? "ok" : "busy");
    $("lobbyState").textContent = snap.together
      ? (snap.mode === "host"
          ? "Your opponent is here – you are Player A and choose the game."
          : "Connected – you are Player B. The host chooses the game.")
      : (snap.mode === "host"
          ? "Waiting for your opponent. Give them the code or the link."
          : "Waiting for the host of code " + snap.code + " …");
  }
}

lobby.onLobby(render);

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
    if (!lobby.validCode(code)) return say("The code needs 6 to 16 characters – letters and digits only.");
    setOwnName($("nameMe").value);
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
    if (changed) changed();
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
