/* Chat between the two players of an online lobby.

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
import { notePeerName, playerName } from "./players.js";
import { play } from "./sound.js";

const MAX_LINES = 200;        // in the window; the server keeps fewer anyway

let open = false;
let unread = 0;
let lastPeers = 0;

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

/* A line from a person. The player colour comes from the slot (0/1), so
   you can see at a glance who wrote it. */
function line(msg) {
  const own = !!msg.own;
  const p = msg.i === 1 ? 1 : 0;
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
  const el = document.createElement("div");
  el.className = "chatPop p" + (msg.i === 1 ? 1 : 0);
  el.innerHTML = `<span class="cwho">${esc(msg.name || playerName(msg.i === 1 ? 1 : 0))}</span>`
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
function head() {
  const snap = lobby.snapshot();
  $("chatPeer").textContent = snap.mode === "off" ? "Chat"
    : snap.together ? "Chat with " + playerName(snap.index === 0 ? 1 : 0)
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
  if (!msg.own) notePeerName(msg.i === 1 ? 1 : 0, msg.name);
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
    lastPeers = 0;
    return;
  }
  head();
  // Only report comings and goings when something really changed. The
  // server counts open streams, and a stream whose browser is gone is only
  // noticed on the next write - so the counter may flicker.
  if (snap.peers >= 2 && lastPeers < 2) add(note("Your opponent is here."));
  else if (snap.peers < 2 && lastPeers >= 2) add(note("Your opponent has left."));
  lastPeers = snap.peers;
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
    const i = lobby.myIndex();
    lobby.sendChat(text, playerName(i), i);
  };

  // Escape only closes the chat, not the whole page - and only when it is
  // open, otherwise it takes the key away from the window handling in main.js.
  $("chatText").onkeydown = (ev) => {
    if (ev.key === "Escape") { ev.stopPropagation(); setOpen(false); }
  };

  setUnread(0);
}
