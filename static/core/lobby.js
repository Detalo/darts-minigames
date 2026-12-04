/* Online lobby: two browsers share one game.

   Each player throws at their own Autodarts board – the connection to it
   (core/link.js) stays unchanged. What is shared is the game state and the chat
   (core/chat.js); both run over the same stream.

   ------------------------------------------------------------ The approach --
   What is sent is not "who threw what" but the complete game state. The
   reason is in core/game.js: this.g holds the whole state and is cloned for
   "Undo" anyway – so it is fully serialisable. If only the throws were sent
   and both sides kept calculating on their own, they would drift apart as soon
   as a mode rolls dice (Lockout, Fight Club, Tower Defence and three more
   do) or the settings of the two browsers differ.

   Only the side that is currently throwing ("to throw") sends. The other one
   takes what arrives and ignores its own board meanwhile. When the thrower
   changes, the sender changes with the next state too – both read the same
   value from g, so they always agree on it.

   The host is player 0, whoever joins is player 1.

   ------------------------------------------------- Reloading mid-game --
   An F5 must not cost the game. Three things work together for that:

     * Role and code live in localStorage and are deleted **only** by
       leave(). open() used to clean up via leave() and wrote nothing back
       on restore – the lobby then survived exactly one reload, and on the
       second you were left with nothing.
     * Your own ID lives in sessionStorage. It survives the reload
       (otherwise you would take your own messages for someone else's), but
       applies per tab – two tabs are two players.
     * The server keeps the last state and the chat history and sends them
       again on connect with replay=true. Replayed messages may also be your
       own; duplicates are caught by the sequence number. */

const SEND_URL = "/api/lobby/send";
const STORE = "darts.lobby";
const ME_KEY = "darts.me";

/* Without easily confused characters – the code is read aloud and typed in. */
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

let mode = "off";      // "off" | "host" | "guest"
let code = "";
let peers = 0;
let es = null;
let gen = 0;
let lastSeq = 0;       // highest sequence number seen in this lobby

function rnd(n) {
  const r = new Uint32Array(n);
  if (window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(r);
  else for (let i = 0; i < n; i++) r[i] = Math.floor(Math.random() * 2 ** 32);
  return Array.from(r, (v) => ALPHABET[v % ALPHABET.length]).join("");
}

/* Your own ID, so your own message can be recognised in the stream and
   skipped – the server sends to everyone, including the sender. Kept in
   sessionStorage so a reload keeps the same ID. */
const me = (() => {
  try {
    const v = sessionStorage.getItem(ME_KEY);
    if (v) return v;
    const fresh = rnd(12);
    sessionStorage.setItem(ME_KEY, fresh);
    return fresh;
  } catch (e) { return rnd(12); }      // private mode: then a new one per load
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

/* Role and code are remembered. */
function load() {
  try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch (e) { return {}; }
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
  remember(kind, clean);
  gen += 1;
  const myGen = gen;
  es = new EventSource("/api/lobby/stream?code=" + encodeURIComponent(clean));
  es.onmessage = (ev) => {
    if (myGen !== gen) return;
    let d;
    try { d = JSON.parse(ev.data); } catch (e) { return; }

    // Presence: the server reports it on its own as soon as someone comes or
    // goes. The host used to learn only on the next throw that the other
    // player was there at all.
    if (d.hello || d.presence) { peers = d.peers || 0; return announce(); }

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
    if (own && !d.replay && d.payload.kind !== "chat") return;
    const msg = Object.assign({}, d.payload, { own, replay: !!d.replay });
    msgSubs.forEach((f) => f(msg));
  };
  es.onerror = () => { if (myGen === gen) { peers = 0; announce(); } };
  announce();
}

/* Disconnect without touching the remembered role. */
function close() {
  gen += 1;
  if (es) { es.close(); es = null; }
  mode = "off"; code = ""; peers = 0; lastSeq = 0;
}

/* Really leave the lobby – only here is the entry in the browser removed. */
export function leave() {
  remember("off");
  close();
  announce();
}

/* ---------- Sending ---------- */

let busy = false;
let queued = null;

/* Game state: only one request at a time; anything that comes up meanwhile
   replaces the waiting one – only the newest state counts, not the
   history. */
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
      body: JSON.stringify({ code, from: me, payload }),
    });
    const d = await r.json().catch(() => ({}));
    if (r.ok && typeof d.peers === "number" && d.peers !== peers) {
      peers = d.peers;
      announce();
    }
  } catch (e) { /* the next attempt comes with the next state */ }
}
