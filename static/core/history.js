/* Game history: every finished game as a short summary, so you can look up
   later who did how well.

   The history belongs to the device, not to the server. On the first game the
   browser rolls a secret code (128 bits) and keeps it in its own storage.
   Two things are derived from the code (HKDF):

     id    the block lives on the server under this ID
     key   AES-GCM key the browser encrypts the block with

   So the server only sees id and an unreadable block - neither names nor
   games, and without the code it cannot do anything with it either. Whoever
   enters the code on a second device ends up at the same id and can read the
   block; that is how you get your history back when the browser was cleared.
   If the code is gone, the history is gone - there is no way back.

   Limit: the page comes from this server. So this protects against a look
   into the files, not against a server that deliberately delivers different
   code.

   An entry:
     { gid, at, upd, game, title, setup, names[], winner, main, sub,
       p: [{ v, i, d, pts, on }] }
   v/i are the value and extra of the player card at the end, d/pts/on the
   counted darts, points and hits on the board. Deleted games stay as
   { gid, upd, del: 1 }, otherwise another device would bring them back. */

const K_CODE = "darts.history.code";
const K_GAMES = "darts.history.games";
const K_VER = "darts.history.ver";
const KEEP = 1000;                 // this many games the history keeps
const ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";   // without I, O, 0, 1 - for copying by hand

const listeners = new Set();
let status = { state: "idle", text: "" };
let derived = null;                // { code, id, key }
let syncing = null;
let again = false;
let timer = 0;

const load = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const save = (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* private mode */ } };

/* ---------- Code ---------- */
function newCode() {
  const b = crypto.getRandomValues(new Uint8Array(26));
  // 32 characters, 26 places: 130 bits. Each place is a byte modulo 32 - that
  // is exactly uniform, because 256 is divisible by 32.
  return Array.from(b, (x) => ALPHA[x % 32]).join("");
}

/* For display in groups of four; when typing it in, nothing matters except
   the characters themselves. */
export const pretty = (c) => (c || "").replace(/(.{4})(?=.)/g, "$1-");
export const clean = (c) => String(c || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
export const validCode = (c) => c.length === 26 && [...c].every((x) => ALPHA.includes(x));

export function code() {
  let c = load(K_CODE);
  if (!c || !validCode(c)) { c = newCode(); save(K_CODE, c); }
  return c;
}

async function keys() {
  const c = code();
  if (derived && derived.code === c) return derived;
  const raw = await crypto.subtle.importKey("raw", new TextEncoder().encode(c), "HKDF", false, ["deriveBits", "deriveKey"]);
  const salt = new TextEncoder().encode("darts-minigames-history");
  const idBits = await crypto.subtle.deriveBits(
    { name: "HKDF", hash: "SHA-256", salt, info: new TextEncoder().encode("id") }, raw, 256);
  const key = await crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt, info: new TextEncoder().encode("key") }, raw,
    { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  const id = Array.from(new Uint8Array(idBits), (x) => x.toString(16).padStart(2, "0")).join("");
  derived = { code: c, id, key };
  return derived;
}

/* ---------- Encryption ----------
   Block = base64url( 1 | compressed? | iv(12) | AES-GCM(JSON) ). Compressing
   saves a factor of ten with a thousand games; where the browser cannot do it,
   then without. */
const b64 = (u8) => btoa(Array.from(u8, (x) => String.fromCharCode(x)).join(""))
  .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

async function pipe(bytes, Stream) {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new Stream("gzip"))).arrayBuffer());
}

async function seal(list) {
  const { key } = await keys();
  let data = new TextEncoder().encode(JSON.stringify(list));
  const zip = typeof CompressionStream === "function";
  if (zip) data = await pipe(data, CompressionStream);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, data));
  const out = new Uint8Array(2 + 12 + ct.length);
  out.set([1, zip ? 1 : 0]); out.set(iv, 2); out.set(ct, 14);
  return b64(out);
}

async function open(blob) {
  const { key } = await keys();
  const u = unb64(blob);
  if (u[0] !== 1) throw new Error("unknown format");
  let data = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: u.slice(2, 14) }, key, u.slice(14)));
  if (u[1]) data = await pipe(data, DecompressionStream);
  return JSON.parse(new TextDecoder().decode(data));
}

/* ---------- List ---------- */
function stored() {
  try { const l = JSON.parse(load(K_GAMES) || "[]"); return Array.isArray(l) ? l : []; } catch (e) { return []; }
}
function store(list) { save(K_GAMES, JSON.stringify(list)); }

/* Merge two states: per game the newer entry wins. */
function merge(a, b) {
  const m = new Map();
  [...a, ...b].forEach((e) => {
    if (!e || !e.gid) return;
    const o = m.get(e.gid);
    if (!o || (e.upd || 0) > (o.upd || 0)) m.set(e.gid, e);
  });
  return [...m.values()].sort((x, y) => (y.at || y.upd || 0) - (x.at || x.upd || 0)).slice(0, KEEP);
}
const same = (a, b) => a.length === b.length && a.every((e, i) => e.gid === b[i].gid && e.upd === b[i].upd);

export const games = () => stored().filter((e) => !e.del);

/* ---------- Sync with the server ----------
   Fetch, merge, and only write back if something changed for the server
   in the process. If another device has written in the meantime (409),
   do the whole thing again. */
export function sync() {
  if (!(window.crypto && crypto.subtle)) { setStatus("off", "Encryption only works over https"); return Promise.resolve(); }
  if (syncing) { again = true; return syncing; }
  syncing = (async () => {
    setStatus("busy", "syncing …");
    try {
      for (let tries = 0; tries < 3; tries++) {
        const { id } = await keys();
        const r = await fetch("/api/history?id=" + id, { cache: "no-store" });
        if (!r.ok) throw new Error("Server does not respond");
        const remote = await r.json();
        let theirs = [];
        if (remote.blob) {
          try { theirs = await open(remote.blob); } catch (e) { throw new Error("Block cannot be decrypted"); }
        }
        const mine = stored();
        const all = merge(mine, theirs);
        if (!same(all, mine)) { store(all); emit(); }
        if (same(all, merge(theirs, []))) { save(K_VER, remote.ver); break; }
        const w = await fetch("/api/history", { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id, blob: await seal(all), base: remote.ver }) });
        if (w.status === 409) continue;
        if (!w.ok) throw new Error(w.status === 413 ? "History too large" : "Saving failed");
        save(K_VER, (await w.json()).ver);
        break;
      }
      setStatus("ok", "saved, encrypted");
    } catch (e) {
      setStatus("err", (e && e.message) || "not reachable");
    }
    syncing = null;
    if (again) { again = false; sync(); }
  })();
  return syncing;
}

function later() {
  clearTimeout(timer);
  timer = setTimeout(sync, 1500);
}

/* ---------- Recording ----------
   Called every time a finished game is drawn - so also on the other
   player's side when the state comes in online. There is one entry per
   game (gid); if it is decided anew after an "Undo", the new result
   replaces the old one. */
export function record(entry) {
  const list = stored();
  const old = list.find((e) => e.gid === entry.gid);
  if (old && old.at === entry.at) return;
  store(merge([{ ...entry, upd: Date.now() }], list));
  emit();
  later();
}

export function remove(gid) {
  store(merge([{ gid, upd: Date.now(), del: 1 }], stored()));
  emit();
  later();
}

/* Adopt the code of another device: its history is added, the games
   from here move over with it. */
export async function adoptCode(c) {
  c = clean(c);
  if (!validCode(c)) throw new Error("The code has 26 characters");
  save("darts.history.prev", code());       // in case of a typo
  save(K_CODE, c);
  save(K_VER, null);
  derived = null;
  emit();
  await sync();
  if (status.state === "err") throw new Error(status.text);
}

/* ---------- Observers ---------- */
function setStatus(state, text) { status = { state, text }; emit(); }
export const syncStatus = () => status;
export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function emit() { listeners.forEach((fn) => { try { fn(); } catch (e) { /* carry on */ } }); }
