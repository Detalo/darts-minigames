/* Chat between the browsers of an online lobby.

   It is only visible while you are online: a speech bubble in the bottom right,
   a click opens the window. During a local game there is nothing to write,
   so nothing gets in the way there either.

   The chat takes the same route as the game state (core/lobby.js, endpoint
   /api/lobby/send and the SSE stream back) and gets the same treatment
   for dropouts: the server keeps the last lines and sends them again on
   connect with replay=true. So an F5 mid-conversation costs nothing, and
   whatever arrives twice lobby.js has already sorted out by the sequence
   number.

   Unlike the game state, your own line is **not** shown locally right away,
   only once it comes back over the stream. That is a blink slower and
   honest in return: the window only shows what the server really
   accepted. */
import { UI } from "../config.js";
import { $, esc } from "./dom.js";
import * as lobby from "./lobby.js";
import { browserLabel, notePeerName, playerName } from "./players.js";
import { play } from "./sound.js";

const MAX_LINES = 200;        // in the window; the server keeps fewer anyway

let open = false;
let unread = 0;
let lastIds = null;        // who was here last time (not counting yourself)

const clock = (t) => new Date((t || Date.now() / 1000) * 1000)
  .toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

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

/* Seat from a chat line - 0 to 3, anything else becomes A. */
const seatOf = (msg) => ([0, 1, 2, 3].includes(msg.i) ? msg.i : 0);

/* A line from a person. The player colour comes from the seat, so
   you can see at a glance who wrote it. */
function line(msg) {
  const own = !!msg.own;
  const p = seatOf(msg);
  const who = msg.name || playerName(p);
  // "fresh" slides the line in. Replayed lines do not get it:
  // otherwise after a reload the whole history would slide in at once.
  return `<div class="cmsg ${own ? "own" : "them"} p${p}${msg.replay ? "" : " fresh"}">`
    + `<span class="cwho">${esc(who)}</span>`
    + `<span class="ctext">${esc(msg.text)}</span>`
    + `<span class="ctime">${esc(clock(msg.t))}</span></div>`;
}

/* A line from the system (someone comes, someone goes). */
function note(text) { return `<div class="cnote fresh">${esc(text)}</div>`; }

/* ---------- Pop-ups at the edge ----------
   An incoming message stays above the speech bubble for a few seconds,
   so you notice it without taking your eyes off the board. Only with
   the window closed – if it is open, the line is already there.

   Several in quick succession stack up (newest at the bottom) and each expires
   on its own; overwriting the last one would swallow the ones before. */
const POPS_MAX = 3;

function pop(msg) {
  const box = $("chatPops");
  const ms = UI.chatPopMs;
  if (!box || !(ms > 0)) return;
  // A button, so the keyboard reaches it too.
  const el = document.createElement("button");
  el.type = "button";
  el.className = "chatPop p" + seatOf(msg);
  el.innerHTML = `<span class="cwho">${esc(msg.name || playerName(seatOf(msg)))}</span>`
    + `<span class="ctext">${esc(msg.text)}</span>`;
  // A click leads to where you can reply - the obvious move when something
  // has just popped up.
  el.onclick = () => { drop(el); setOpen(true); };
  box.appendChild(el);
  while (box.children.length > POPS_MAX) drop(box.firstElementChild, true);
  el._t = setTimeout(() => drop(el), ms);
}

function drop(el, now) {
  if (!el || !el.parentNode) return;
  clearTimeout(el._t);
  if (now) return el.remove();
  // Fade out first, then remove. If the motion does not run (setting off,
  // or the system prefers none), the timer still kicks in.
  el.classList.add("go");
  setTimeout(() => el.remove(), 260);
}

function dropAll() {
  const box = $("chatPops");
  if (box) [...box.children].forEach((el) => drop(el, true));
}

/* The window's header: who you are writing to. */
function others(snap) { return snap.ids.filter((id) => id !== lobby.myId()); }
function head() {
  const snap = lobby.snapshot();
  const list = others(snap);
  $("chatPeer").textContent = snap.mode === "off" ? "Chat"
    : list.length ? "Chat with " + list.map((id) => browserLabel(id)).join(", ")
    : "Chat – nobody here yet";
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
  if (open) dropAll();                    // the window shows everything anyway
  $("chat").classList.toggle("open", open);
  $("chatBubble").setAttribute("aria-expanded", open ? "true" : "false");
  if (open) { setUnread(0); toBottom(); $("chatText").focus(); }
}

/* ---------- Hooking into the lobby ---------- */

lobby.onMessage((msg) => {
  if (!msg) return;
  // Anything that is not chat (the "this is my name" introduction, a game state)
  // can bring the other player's name – players.js has already taken it
  // over, because its module is loaded before this one. So redraw the header.
  if (msg.kind !== "chat") return head();
  // A chat line names its seat itself; the name only counts for a seat the
  // sender really owns - otherwise anyone could rename another player.
  if (!msg.own && lobby.ownerOf(seatOf(msg)) === msg.from) notePeerName(seatOf(msg), msg.name);
  add(line(msg));
  head();
  if (msg.own || msg.replay) return;      // your own and replayed lines are no bother
  if (!open) { setUnread(unread + 1); pop(msg); }
  play("chat");
});

lobby.onLobby((snap) => {
  const live = snap.mode !== "off";
  $("chat").classList.toggle("hidden", !live);
  if (!live) {                            // lobby left: empty the window
    $("chatLog").innerHTML = "";
    dropAll();
    setUnread(0);
    setOpen(false);
    lastIds = null;
    return;
  }
  head();
  // Only report comings and goings when something really changed. The
  // server counts open streams, and a stream whose browser is gone is only
  // noticed on the next write - so the list may flicker. The very first
  // state reports nothing, that would only be the starting point.
  const now = others(snap);
  if (lastIds) {
    now.filter((id) => !lastIds.includes(id)).forEach(hello);
    lastIds.filter((id) => !now.includes(id))
      .forEach((id) => { hellos.delete(id); add(note(`${label(id)} has left.`)); });
  }
  lastIds = now;
});

/* "… is here" only once the name is known: the server reports presence
   right away, the name arrives a moment later with the new browser's
   introduction. If it does not come, after a few seconds there is at
   least "A player is here". */
const hellos = new Map();
const label = (id) => browserLabel(id).replace(/ \(gone\)$/, "");
function hello(id) {
  if (hellos.has(id)) return;
  hellos.set(id, setTimeout(() => {
    if (!hellos.has(id)) return;
    hellos.delete(id);
    const n = label(id);
    add(note(n === "Guest" ? "A player is here." : `${n} is here.`));
  }, 3000));
}
lobby.onMessage((msg) => {
  if (!msg || msg.kind !== "who" || !hellos.has(msg.from)) return;
  clearTimeout(hellos.get(msg.from));
  hellos.delete(msg.from);
  // players.js has already taken over the name - its module runs first.
  add(note(`${label(msg.from)} is here.`));
});

/* ---------- Controls ---------- */

export function initChat() {
  $("chatBubble").onclick = () => setOpen(!open);
  $("chatClose").onclick = () => setOpen(false);

  $("chatForm").onsubmit = (ev) => {
    ev.preventDefault();
    const el = $("chatText");
    const text = el.value.trim();
    if (!text) return;
    el.value = "";
    // Without a seat of your own (spectator) your own first name goes there,
    // not the name of whoever sits in seat A.
    const i = lobby.myFirstSeat();
    const name = lobby.mySeats().length ? playerName(i)
      : browserLabel(lobby.myId()).replace(/ \(you\)$/, "");
    lobby.sendChat(text, name, i);
  };

  // Escape only closes the chat, not the whole page - and only when it is
  // open, otherwise it takes the key away from the window handling in main.js.

  $("chatText").onkeydown = (ev) => {
    if (ev.key === "Escape") { ev.stopPropagation(); setOpen(false); }
  };

  setUnread(0);
}
