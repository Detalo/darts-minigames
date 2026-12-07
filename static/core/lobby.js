/* Online lobby: several browsers share one game.

   Each player throws at their own Autodarts board – the connection to it
   (core/link.js) stays unchanged. What is shared is the game state and the chat
   (core/chat.js); both run over the same stream.

   ------------------------------------------------------------ The approach --
   What is sent is not "who threw what" but the complete game state. The
   reason is in core/game.js: this.g holds the whole state and is cloned for
   "Undo" anyway – so it is fully serialisable. If only the throws were sent
   and every side kept calculating on its own, they would drift apart as soon
   as a mode rolls dice (Lockout, Fight Club, Tower Defence and three more
   do) or the settings of the browsers differ.

   Only the browser that owns the throwing seat ("to throw") sends. The others
   take what arrives and ignore their own board meanwhile. When the thrower
   changes, the sender changes with the next state too – everyone reads the
   same value from g, so they always agree on it.

   ------------------------------------------------------------- The seats --
   Up to four seats (A–D). The host decides which browser has which seats;
   one browser can own several (two people at the same board). The
   assignment travels as its own message "seats" – the server keeps the
   last one and sends it again, like the game state.

     seats   ID of the owner per seat, e.g. [hostId, hostId, guestId]
     skip    IDs whose seats are skipped (browser gone, host chose
             "skip"). If the browser comes back, the host takes it out
             again by itself.
     fixed   Names per seat that were taken along on a hand-over: a
             handed-over seat keeps its old name and is not named after the
             name fields of its new browser.
     known   IDs that have been here before. Only someone new gets a free
             seat automatically on joining – whoever the host made a
             spectator stays one even after a reload.

   The server reports which IDs are connected right now with every
   presence message (ids). That is how the host sees whose browser is gone.

   ------------------------------------------------- Reloading mid-game --
   An F5 must not cost the game. Three things work together for that:

     * Role and code live in localStorage and are deleted **only** by
       leave(). open() used to clean up via leave() and wrote nothing back
       on restore – the lobby then survived exactly one reload, and on the
       second you were left with nothing.
     * Your own key (and with it your ID) lives in sessionStorage. It survives the reload
       (otherwise you would take your own messages for someone else's and
       lose your seats), but applies per tab – two tabs are two
       participants.
     * The server keeps the last state, the seat assignment and the chat
       history and sends them again on connect with replay=true. Replayed
       messages may also be your own; duplicates are caught by the
       sequence number. */

import { idOf } from "./sha256.js";

const SEND_URL = "/api/lobby/send";
const STORE = "darts.lobby";
const KEY_KEY = "darts.key";

/* Without easily confused characters – the code is read aloud and typed in. */
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

let mode = "off";      // "off" | "host" | "guest"
let code = "";
let peers = 0;
let ids = [];          // IDs of the browsers connected right now (from the server)
let seats = [];        // owner per seat
let skip = [];         // skipped owners
let known = [];        // IDs seen before
let fixed = {};        // seat -> name, kept on a hand-over
let busy = () => false;  // is a game running right now? (set by main.js)
let es = null;
let gen = 0;
let lastSeq = 0;       // highest sequence number seen in this lobby
let hostId = "";       // who sent the last seat assignment - only the host does

function rnd(n) {
  const r = new Uint32Array(n);
  if (window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(r);
  else for (let i = 0; i < n; i++) r[i] = Math.floor(Math.random() * 2 ** 32);
  return Array.from(r, (v) => ALPHABET[v % ALPHABET.length]).join("");
}

/* Your own secret key and the public ID derived from it.

   The key goes with every message you send; the server derives your ID from
   it and puts that in as the sender (id_of() in server.py). That is why
   nobody can send under someone else's ID: they would need the key, and it
   never leaves this browser except to the server. The ID is public - it is
   in every message and in the list of who is connected.

   Kept in sessionStorage so a reload keeps the same key and ID, but per tab:
   two tabs are two participants. */
const key = (() => {
  try {
    const v = sessionStorage.getItem(KEY_KEY);
    if (v && /^[A-HJ-NP-Z2-9]{24}$/.test(v)) return v;
    const fresh = rnd(24);
    sessionStorage.setItem(KEY_KEY, fresh);
    return fresh;
  } catch (e) { return rnd(24); }      // private mode: then a new one per load
})();
const me = idOf(key);

const msgSubs = [];
const stateSubs = [];
export const onMessage = (fn) => msgSubs.push(fn);
export const onLobby = (fn) => stateSubs.push(fn);

export const isOnline = () => mode !== "off";
export const isHost = () => mode === "host";
export const myId = () => me;

/* ---------- Seats ----------
   Offline every seat belongs to this browser. */
export const seatList = () => seats.slice();
export const seatCount = () => seats.length;
export const ownerOf = (p) => seats[p];
/* The host's ID: the sender of the last seat assignment. The server only
   lets the host send one (NotOwner in server.py). Empty until the first one
   has arrived. */
export const hostOf = () => (isHost() ? me : hostId);
export const owns = (p) => !isOnline() || seats[p] === me;
export const mySeats = () => seats.map((id, p) => (id === me ? p : -1)).filter((p) => p >= 0);
export const fixedName = (p) => (isOnline() ? fixed[p] || "" : "");
/* Own seats whose names this browser fills in itself - without the
   handed-over ones, which keep their name. */
export const myNamedSeats = () => mySeats().filter((p) => !fixed[p]);
/* Which (self-named) seat of its owner is p? That decides which of this
   browser's names goes on the seat. */
export const rankOf = (p) => seats.slice(0, p).filter((id, q) => id === seats[p] && !fixed[q]).length;
export const connected = (id) => ids.includes(id);
export const connectedIds = () => ids.slice();
export const knownIds = () => known.slice();
export const isSkipped = (p) => isOnline() && skip.includes(seats[p]) && !connected(seats[p]);
/* Seat orphaned: its browser is no longer connected. */
export const isGone = (p) => isOnline() && seats[p] !== undefined && !connected(seats[p]);
/* First own seat – for the colour in the chat. */
export const myFirstSeat = () => { const m = mySeats(); return m.length ? m[0] : 0; };

export function setBusy(fn) { busy = fn; }

export const snapshot = () => ({ mode, code, peers, ids: ids.slice(), seats: seats.slice(),
  skip: skip.slice(), mine: mySeats(), together: peers >= 2 });

function announce() { const s = snapshot(); stateSubs.forEach((f) => f(s)); }

export function newCode() { return rnd(8); }

export function validCode(c) {
  return /^[A-Z0-9]{6,16}$/.test(String(c || "").trim().toUpperCase());
}

/* Role and code are remembered. */
function load() {
  try {
    const v = JSON.parse(localStorage.getItem(STORE));
    return v && typeof v === "object" ? v : {};
  } catch (e) { return {}; }
}
function remember(kind, c) {
  try {
    if (kind === "off") localStorage.removeItem(STORE);
    else localStorage.setItem(STORE, JSON.stringify({ mode: kind, code: c }));
  } catch (e) { /* full / private mode */ }
}

export function savedCode() { return load().code || ""; }

/* Call on page load: if you were in a lobby, go back in.
   The entry stays – the second and third reload still find their
   way back too. */
export function restore() {
  const v = load();
  if (v.mode === "host" || v.mode === "guest") {
    try { open(v.mode, v.code); } catch (e) { remember("off"); }
  }
}

/* ---------- Connecting ---------- */

export function host(c) { open("host", c || savedCode() || newCode()); }
export function join(c) { open("guest", c); }

function open(kind, c) {
  const clean = String(c || "").trim().toUpperCase();
  if (!validCode(clean)) throw new Error("The code needs 6 to 16 characters – letters and digits only.");
  close();
  mode = kind;
  code = clean;
  lastSeq = 0;
  seats = kind === "host" ? [me] : [];
  skip = [];
  known = [me];
  remember(kind, clean);
  gen += 1;
  const myGen = gen;
  es = new EventSource("/api/lobby/stream?code=" + encodeURIComponent(clean)
    + "&me=" + encodeURIComponent(me));
  es.onmessage = (ev) => {
    if (myGen !== gen) return;
    let d;
    try { d = JSON.parse(ev.data); } catch (e) { return; }

    // Presence: the server reports it on its own as soon as someone comes or
    // goes. The host used to learn only on the next throw that the other
    // player was there at all.
    if (d.hello || d.presence) {
      peers = d.peers || 0;
      ids = Array.isArray(d.ids) ? d.ids.map(String) : ids;
      // Tidy up only on the presence message, not already on "hello":
      // the kept assignment (replay) still comes after it. Assigning here
      // would, after a reload of the host, overwrite the seats he had
      // given out before.
      if (d.presence) hostTidy();
      return announce();
    }

    // Catch duplicates: if the SSE stream drops, the browser reconnects
    // by itself and gets the history a second time.
    if (typeof d.seq === "number") {
      if (d.seq <= lastSeq) return;
      lastSeq = d.seq;
    }
    if (!d.payload) return;

    // The echo of your own game state is worthless – a replayed one is
    // not: after a reload it is exactly your own lost state.
    // Chat lines always get through, your own too: that way the window shows
    // what the server really accepted.
    const own = d.from === me;
    // The seat assignment is the same for everyone, the host himself too
    // after a reload - hence before the echo check.
    if (d.payload.kind === "seats") {
      if (d.from) hostId = String(d.from);
      adoptSeats(d.payload);
      return announce();
    }
    if (own && !d.replay && d.payload.kind !== "chat") return;
    const msg = Object.assign({}, d.payload, { own, replay: !!d.replay, from: String(d.from || "") });
    msgSubs.forEach((f) => f(msg));
  };
  es.onerror = () => { if (myGen === gen) { peers = 0; announce(); } };
  announce();
}

/* Disconnect without touching the remembered role. */
function close() {
  gen += 1;
  if (es) { es.close(); es = null; }
  mode = "off"; code = ""; peers = 0; lastSeq = 0; hostId = "";
  ids = []; seats = []; skip = []; known = []; fixed = {};
}

/* ---------- Seat assignment ---------- */

function adoptSeats(m) {
  if (Array.isArray(m.seats) && m.seats.length) seats = m.seats.map(String).slice(0, 4);
  skip = Array.isArray(m.skip) ? m.skip.map(String) : [];
  known = Array.isArray(m.known) ? m.known.map(String) : known;
  fixed = {};
  if (m.fixed && typeof m.fixed === "object") Object.keys(m.fixed).forEach((p) => { fixed[p] = String(m.fixed[p] || "").slice(0, 14); });
}

function sendSeats() {
  if (!isHost()) return;
  sendNow({ kind: "seats", seats: seats.slice(), skip: skip.slice(), known: known.slice(), fixed });
}

/* The host keeps the assignment up to date as soon as someone comes or goes:
   newcomers get a free seat (as long as no game is running - mid-game the
   number of players would change otherwise), and whoever comes back is
   no longer skipped. */
function hostTidy() {
  if (!isHost()) return;
  let changed = false;
  ids.forEach((id) => {
    if (known.includes(id)) return;
    known.push(id);
    changed = true;
    if (!busy() && seats.length < 4 && !seats.includes(id)) seats.push(id);
  });
  const back = skip.filter((id) => connected(id));
  if (back.length) { skip = skip.filter((id) => !back.includes(id)); changed = true; }
  if (changed) sendSeats();
}

/* Host only: set the whole assignment (lobby window). */
export function setSeats(list) {
  if (!isHost()) return;
  const clean = list.map(String).filter(Boolean).slice(0, 4);
  if (!clean.length) return;
  // Whoever gives a seat to someone new gives it away along with its name.
  Object.keys(fixed).forEach((p) => { if (clean[p] !== seats[p]) delete fixed[p]; });
  seats = clean;
  sendSeats();
  announce();
}

/* Skip the seats of a browser that has gone. */
export function skipOwner(id) {
  if (!isHost() || skip.includes(id)) return;
  skip.push(id);
  sendSeats();
  announce();
}

/* Give the seats of a browser that has gone to another one. names are
   the previous names per seat - the seats keep them. */
export function handOver(from, to, names = []) {
  if (!isHost() || !to) return;
  seats.forEach((id, p) => { if (id === from && names[p]) fixed[p] = String(names[p]).slice(0, 14); });
  seats = seats.map((id) => (id === from ? to : id));
  skip = skip.filter((id) => id !== from);
  sendSeats();
  announce();
}

/* Really leave the lobby – only here is the entry in the browser removed. */
export function leave() {
  remember("off");
  close();
  announce();
}

/* ---------- Sending ---------- */

let sending = false;
let queued = null;

/* Game state: only one request at a time; anything that comes up meanwhile
   replaces the waiting one – only the newest state counts, not the
   history. */
export function send(payload) {
  if (!isOnline()) return;
  queued = payload;
  if (sending) return;
  flush();
}

async function flush() {
  if (!queued || !isOnline()) return;
  sending = true;
  const payload = queued;
  queued = null;
  await post(payload);
  sending = false;
  if (queued) flush();
}

/* Everything except the game state: nothing may be swallowed here, every
   message has to go out. Hence a real queue instead of "the newest
   wins" – and separate from the game state, otherwise a chat line would throw
   away the waiting state (or the other way round). */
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
      body: JSON.stringify({ code, key, payload }),
    });
    const d = await r.json().catch(() => ({}));
    if (r.ok && typeof d.peers === "number" && d.peers !== peers) {
      peers = d.peers;
      announce();
    }
  } catch (e) { /* the next attempt comes with the next state */ }
}
