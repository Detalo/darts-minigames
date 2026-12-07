/* Entry point: build the views from the game descriptions and wire everything up. */
import { $, esc } from "./core/dom.js";
import { gameSection, menuCard, playersOf } from "./core/layout.js";
import { initNames, openNames, playerCount, setRemoteNames } from "./core/players.js";
import * as lobby from "./core/lobby.js";
import { initChat } from "./core/chat.js";
import { play, soundOn, toggleSound } from "./core/sound.js";
import * as awake from "./core/awake.js";
import * as screen from "./core/screen.js";
import { barIcon } from "./core/icons.js";
import { senderMayDrive } from "./core/game.js";
import * as link from "./core/link.js";
import { initSettings, openSettings } from "./core/settings.js";
import { fromLink, initStats, renderStats } from "./core/statsview.js";
import * as gameHistory from "./core/history.js";
import { MENU_GROUPS, byId, games } from "./games/index.js";

/* ---------- Build the views ----------
   Menu: one heading per group with its cards below (the hint from
   MENU_GROUPS is no longer shown - the cards speak for themselves). Empty groups
   are dropped, and anything that names no group ends up with the mini-games. */
$("cards").innerHTML = MENU_GROUPS.map((grp) => {
  const list = games.filter((spec) => (spec.group || "mini") === grp.id);
  if (!list.length) return "";
  return `<section class="cardGroup"><h2>${esc(grp.title)}</h2>` +
    `<div class="cards">${list.map(menuCard).join("")}</div></section>`;
}).join("");

$("views").insertAdjacentHTML("beforeend", games.map(gameSection).join(""));

let active = null;
let lastGame = null;           // last opened game, for "back to the game"

function show(view) {
  document.querySelectorAll(".view").forEach((v) => v.classList.toggle("hidden", v.id !== view));
  document.body.classList.remove("setupOpen");   // the game sets it again on entering
  document.body.classList.toggle("playing", !!byId[view]);
  awake.want(!!byId[view]);
  const el = $(view);                                  // the view slides in briefly
  if (el) { el.classList.remove("enter"); void el.offsetWidth; el.classList.add("enter"); }
  active = byId[view] || null;
  if (view === "stats") { renderStats(); gameHistory.sync(); }
  if (active) {
    lastGame = view;
    active.enter();
    active.publish();          // online: the opponent follows into the same view
  }
  renderResume();
}

/* ---------- Number of players ----------
   The cards say how many players a game is for. If the number currently set
   does not fit, the card is faded and does not start - otherwise you would
   end up in a three-way duel. */
function renderMenu() {
  const n = playerCount();
  $("menuCount").textContent = (n === 1 ? "1 player" : n + " players")
    + (lobby.isOnline() ? " online" : " at one board");
  $("menuCountBtn").classList.toggle("hidden", lobby.isOnline() && !lobby.isHost());
  $("menuHint").classList.add("hidden");
  document.querySelectorAll(".card[data-game]").forEach((c) => {
    const spec = byId[c.dataset.game];
    const r = playersOf(spec);
    const ok = n >= r.min && n <= r.max;
    c.classList.toggle("off", !ok);
    c.title = ok ? "" : `${spec.title} needs ${r.text} – right now there are ${n}. You set the number in the lobby.`;
  });
}

/* If the number of players changes, no match in progress fits any more -
   its state has one card per player. So drop it; the open game starts
   again (online only at the host, the others get the host's state). */
let lastCount = null;
function onCountChange() {
  const n = playerCount();
  if (n === lastCount) return;
  lastCount = n;
  renderMenu();
  const host = !lobby.isOnline() || lobby.isHost();
  Object.values(byId).forEach((spec) => {
    if (!spec.g || spec.g.n === n) return;
    if (spec === active) {
      const r = playersOf(spec);
      if (n < r.min || n > r.max) { if (host) show("menu"); return; }
      if (host) spec.newGame();
      return;
    }
    if (host) spec.g = null;
  });
  renderResume();
}

/* The button back into the running match.

   "Overview" sits in the bar right next to the other buttons and is easy to
   hit by mistake - and anyone who was out once could not get back in without
   this button: a click on the card starts a new game, and the score would be
   gone. So it sits centred and large while a match is running.

   "Running" means: the game has a state and is not decided yet. After the
   game is over there is nothing left to resume. */
function runningGame() {
  const spec = lastGame && byId[lastGame];
  return spec && spec.g && spec.g.phase !== "done" ? spec : null;
}

function renderResume() {
  const spec = active ? null : runningGame();
  const btn = $("resumeBtn");
  btn.classList.toggle("hidden", !spec);
  if (spec) btn.textContent = "Back to " + spec.title;
}

/* ---------- Status / board stream ---------- */
function setStatus(cls, text) {
  // Short version in the header, full sentence in the Board window. The header
  // should stay readable during play and not wrap.
  const short = text.length > 28 ? text.slice(0, 27).trimEnd() + "…" : text;
  $("dot").className = $("dot2").className = "dot " + cls;
  $("statusText").textContent = short;
  $("statusFull").textContent = text;
  $("boardBtn").title = "Board – " + text;
}

/* "Disconnect" only while the window shows exactly what is running. Anyone
   changing the mode or address wants the next click to connect, not disconnect. */
function renderConnectBtn() {
  const changed = $("boardMode").value !== link.mode()
    || $("boardIp").value.trim() !== link.target();
  const live = link.snapshot().link !== "disconnected" && link.snapshot().link !== "manual";
  $("connectBtn").textContent = live && !changed ? "Disconnect" : "Connect";
}

link.onLink((snap) => {
  renderConnectBtn();
  if (snap.link === "connected") {
    if (!snap.state) setStatus("ok", "connected – waiting for the board");
    return;
  }
  // By hand is not an error but the choice made – the header must not
  // show it as "disconnected".
  if (snap.link === "manual") {
    setStatus("hand", "by hand");
    $("throwCount").textContent = "–";
    $("startBtn").disabled = $("stopBtn").disabled = true;
    lastThrows = 0;
    return;
  }
  setStatus(snap.link === "connecting" ? "busy" : "off",
    // For the agent this says what we are waiting for – worth more than "connecting".
    snap.link === "connecting" ? (snap.message || "connecting …")
    : snap.link === "error" ? "Error: " + (snap.message || "unknown")
    : "disconnected");
  $("throwCount").textContent = "0 Darts";
  $("startBtn").disabled = $("stopBtn").disabled = true;
  lastThrows = 0;
});

let lastThrows = 0;               // last reported dart count, for the takeout

function handleState(d) {
  const s = d.status || "?";
  setStatus(/takeout/i.test(s) || !d.connected || !d.running ? "busy" : "ok",
    s + (d.event ? " · " + d.event : ""));
  $("startBtn").disabled = !!d.running;
  $("stopBtn").disabled = !d.running;
  $("throwCount").textContent = (d.numThrows || 0) + " Darts";
  const n = (d.throws || []).length;
  const takeout = lastThrows > 0 && n === 0;
  lastThrows = n;
  if (active) active.onState(d);
  // Outside a game the sound here signals that the board is clear –
  // in a game the game logic does that, otherwise there would be two sounds.
  else if (takeout) play("turn");
}

link.onState(handleState);

/* ---------- Online: take over the opponent's state ----------
   The game logic ran on the other side; here it is only displayed.
   If a different game is open, switch to the right one first. */
lobby.onMessage((msg) => {
  if (!msg || msg.kind !== "state") return;
  const spec = byId[msg.game];
  if (!spec) return;
  // Only the browser whose turn it is (or the host) may move the match on -
  // see senderMayDrive() in core/game.js.
  if (!msg.replay && !senderMayDrive(spec.g, msg.from, lobby.ownerOf, lobby.hostOf())) {
    console.warn("lobby: ignored a game state from", msg.from, "- not their turn");
    return;
  }
  setRemoteNames(msg.names);
  // Adopt the state first, only then build the view. The other way round,
  // enter() creates a fresh game (this.g is still empty) and sends it to the
  // opponent - that is exactly how the lobby broke after the host pressed F5.
  // The long version is at adopt() in core/game.js.
  spec.adopt(msg);
  if (active !== spec) show(msg.game);
  else spec.render();
  // Only now, with the view up: the overlay that ran on the other side.
  spec.showNote();
});

/* Whoever is not on throw should see it – otherwise you wait in front of your
   board and wonder why your own darts do nothing. */
function lobbyTagRefresh(snap) {
  const s = snap || lobby.snapshot();
  document.body.classList.toggle("online", s.mode !== "off");
  const el = $("lobbyTag");
  if (!el) return;
  el.classList.toggle("hidden", s.mode === "off");
  el.textContent = s.mode === "off" ? ""
    : s.together ? "Online · " + s.code
    : "Online · waiting (" + s.code + ")";
}
lobby.onLobby(lobbyTagRefresh);
// Players coming and going changes what the game view shows (names, "no longer
// connected") - even when the number of players stays the same.
lobby.onLobby(() => { onCountChange(); if (active && active.g) active.render(); });
// New players only get a seat by themselves while no match is running -
// in the middle of a game the number of players would change otherwise.
lobby.setBusy(() => {
  const s = runningGame() || active;
  return !!(s && s.g && (s.g.phase === "play" || s.g.phase === "bull"));
});

/* Test helper without a board: in the console e.g.
   darts.feed({throws:[{segment:{name:"T20",number:20,multiplier:3,bed:"Triple"},coords:{x:0.1,y:0.5}}]})
   and darts.feed({throws:[]}) for the takeout. */
window.darts = { show, games: byId, feed: (d) => handleState(Object.assign({ connected: true, running: true, status: "Throw" }, d)) };

/* ---------- Modal windows ---------- */
const closeModals = () => document.querySelectorAll(".modal.show").forEach((m) => m.classList.remove("show"));

function showRules(id) {
  const spec = byId[id];
  if (!spec || !spec.rules) return;
  $("rulesTitle").textContent = "Rules – " + spec.title;
  $("rulesBody").innerHTML = `<p class="hint">${esc(playersOf(spec).text)}</p>` +
    "<ul>" + spec.rules.map((l) => `<li>${esc(l)}</li>`).join("") + "</ul>";
  $("rules").classList.add("show");
}

document.addEventListener("click", (ev) => {
  const r = ev.target.closest("[data-rules]");
  if (r) { ev.stopPropagation(); return showRules(r.dataset.rules); }   // do not start the game on the card too
  const c = ev.target.closest(".card[data-game]");
  if (c) {
    // Online the host picks the game. Without this lock the guest switches
    // view briefly and is pulled back by the next state - that looks like a
    // bug, but it is only the synchronisation.
    if (lobby.isOnline() && !lobby.isHost()) {
      const el = $("lobbyTag");
      if (el) { el.textContent = "The host picks the game"; setTimeout(() => lobbyTagRefresh(), 2500); }
      return;
    }
    if (c.classList.contains("off")) {
      const el = $("menuHint");
      el.textContent = c.title;
      el.classList.remove("hidden");
      clearTimeout(el._t);
      el._t = setTimeout(() => el.classList.add("hidden"), 6000);
      return;
    }
    show(c.dataset.game);
  }
});
document.querySelectorAll(".modal").forEach((m) => {
  m.onclick = (ev) => { if (ev.target === m) m.classList.remove("show"); };
});
document.querySelectorAll(".modalBox button.close").forEach((b) => (b.onclick = closeModals));
document.addEventListener("keydown", (ev) => { if (ev.key === "Escape") closeModals(); });

/* Keyboard in a game: Enter = "Next", Backspace = "Undo". Not while you are
   typing in a field (chat, names) or a window is open - and only when that
   button could be clicked right now as well. */
document.addEventListener("keydown", (ev) => {
  if (!active || !active.g || ev.altKey || ev.ctrlKey || ev.metaKey) return;
  if (ev.target.closest("input, textarea, select, button, [contenteditable]")) return;
  if (document.querySelector(".modal.show")) return;
  if (ev.key === "Enter" && active.canEnd()) { ev.preventDefault(); active.endInput(); }
  else if (ev.key === "Backspace" && active.canStepBack()) { ev.preventDefault(); active.stepBack(); }
});

/* ---------- Button bar ---------- */
async function cmd(name) {
  const btn = $(name + "Btn");
  btn.disabled = true;
  try { await link.boardCmd(name); }
  catch (e) { setStatus("busy", name + " failed: " + e.message); }
  finally { btn.disabled = false; }
}

/* ---------- Board window: choose how to reach the board ----------
   Which modes exist and what they need is in core/link.js – here we only
   fill in what comes from there. */
$("boardMode").innerHTML = link.MODES
  .map((m) => `<option value="${m.id}">${esc(m.title)}</option>`).join("");

/* ---------- Files for the agent ----------
   Several variants that can do the same. Spreading them all out at once
   made a wall of text of which only a fraction concerned anyone - so there
   is a choice at the top and only the chosen one below. It is preselected by
   the system this browser runs on; the descriptions are in core/link.js. */

/* Roughly guess what we are running on. Rough is enough: it only decides
   which card is in front, and switching costs one click. Unknown means "" -
   then the first card stays in front. */
function guessSystem() {
  const nav = navigator;
  const platform = (nav.userAgentData && nav.userAgentData.platform) || nav.platform || "";
  const text = (platform + " " + (nav.userAgent || "")).toLowerCase();
  if (/iphone|ipad|ipod|android/.test(text)) return "mobile";
  if (text.includes("win")) return "windows";
  if (text.includes("mac")) return "mac";
  if (text.includes("linux") || text.includes("x11")) return "linux";
  return "";
}

const dlSystem = guessSystem();
let dlChoice = null;             // id of the variant shown

function dlPreselect(groups) {
  const match = groups.find((g) => (g.systems || []).includes(dlSystem));
  return (match || groups[0]).id;
}

/* The bookmark is made from static/bridge.js: fetch the text, insert the code
   and target, and attach it to a link as a javascript: address. So there is a
   file to fetch - but not for the player, only here in the window. Anyone who
   wants to know what they are dragging into their bar finds the readable text
   at /bridge.js. */
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";   // without I/O/0/1

function newCode() {
  const z = new Uint8Array(8);
  (window.crypto || {}).getRandomValues
    ? window.crypto.getRandomValues(z)
    : z.forEach((_, i) => (z[i] = Math.floor(Math.random() * 256)));
  return [...z].map((b) => CODE_CHARS[b % CODE_CHARS.length]).join("");
}

let bridge = null;      // the text of bridge.js, fetched once

async function renderBookmark(root) {
  const field = $("boardIp");
  // For the bookmark it is not the agent that sets the code, but this page.
  if (!/^[A-Z0-9]{6,16}$/.test(field.value.trim().toUpperCase())) {
    field.value = newCode();
    renderConnectBtn();
  }
  const code = field.value.trim().toUpperCase();
  const slot = root.querySelector(".dlDrag");
  if (!slot) return;
  try {
    if (bridge === null) bridge = await (await fetch("bridge.js")).text();
  } catch (e) {
    slot.textContent = "The bookmark could not be built.";
    return;
  }
  // Replace everywhere, not just the first match: replace() with a string
  // only takes the first occurrence, and that was once in the file's header
  // comment - the code landed there and the assignment kept the placeholder.
  const source = bridge.replace(/__CODE__/g, code)
                        .replace(/__TARGET__/g, location.origin);
  if (/__CODE__|__TARGET__/.test(source)) {
    slot.textContent = "The bookmark could not be built.";
    return;
  }
  slot.innerHTML = `<a class="dlMark" href="javascript:${encodeURIComponent(source)}"`
    + ` title="Drag to the bookmarks bar">⬆ Darts Minigames ${esc(code)}</a>`
    + `<span>drag this button up to the bookmarks bar</span>`;
  // A click here would run the bookmark on this page, where it finds
  // nothing - so catch it and say what is meant.
  slot.querySelector("a").onclick = (ev) => {
    ev.preventDefault();
    slot.querySelector("span").textContent =
      "Don't click it here – hold down the mouse button and drag it up to the "
      + "bookmarks bar. No bar visible? Ctrl+Shift+B shows it, on a Mac "
      + "Cmd+Shift+B.";
  };
}

/* The Windows package is built on the server (tools/build-windows-package.sh)
   and is missing in a fresh Docker image. Ask once; if it is not there, its
   card is left out instead of leading to a 404. */
let zipMissing = false;
fetch("download/darts-minigames-agent-windows.zip", { method: "HEAD" })
  .then((r) => { if (!r.ok) { zipMissing = true; renderMode(); } })
  .catch(() => {});

function renderDownloads(spec) {
  const box = $("boardLinks");
  const groups = (spec.downloads || []).filter((x) => !(zipMissing && x.id === "windows-package"));
  box.classList.toggle("hidden", groups.length === 0);
  if (!groups.length) return;

  if (!dlChoice || !groups.some((g) => g.id === dlChoice)) dlChoice = dlPreselect(groups);
  const g = groups.find((x) => x.id === dlChoice);
  // On a phone there is nothing to download here - the agent belongs on the
  // computer next to the board. Saying so saves a puzzled minute.
  const mobileNote = dlSystem === "mobile" && !groups.some((x) => x.bookmarklet)
    ? `<p class="dlNote">You are on a phone or tablet right now. The program `
      + `does not belong here but on the computer next to your `
      + `board – download it there and start it there.</p>`
    : "";

  /* The badge in the card header. Detected which system this is? Then it says
     so explicitly - "for your system" helps more than "recommended", and it
     only appears on one card. Otherwise both recommended ones carry "recommended". */
  const badge = (x) => {
    if (dlSystem && (x.systems || []).includes(dlSystem)) return { text: "for your system", on: true };
    if (x.recommended) return { text: "recommended", on: !dlSystem || dlSystem === "mobile" };
    return null;
  };

  box.innerHTML =
    `<div class="dlHead"><h4>${esc(spec.downloadTitle || "Files")}</h4>`
    + `<p class="dlHint">${esc(spec.downloadHint || "")}</p></div>`
    + mobileNote
    + (groups.length < 2 ? "" : `<div class="dlPick">` + groups.map((x) =>
        `<button type="button" class="pickOpt${x.id === dlChoice ? " on" : ""}" data-dl="${esc(x.id)}">`
        + `<b>${esc(x.title)}`
        + ((m) => m ? `<i class="dlBadge${m.on ? " on" : ""}">${esc(m.text)}</i>` : "")(badge(x))
        + `</b><span>${esc(x.short)}</span></button>`).join("") + `</div>`)
    + `<div class="dlPanel">`
    + (g.when ? `<p class="dlWhen">${esc(g.when)}</p>` : "")
    + (g.bookmarklet
        ? `<ol class="dlSteps">`
          + `<li>Hold down the mouse button and drag the blue button below up to `
          + `your browser's bookmarks bar. No bar visible? `
          + `<b>Ctrl+Shift+B</b> shows it, on a Mac <b>Cmd+Shift+B</b>.</li>`
          + `<li>Click <b>Connect</b> here – the agent ID is already in the field.</li>`
          + `<li>Open your board's page in a new tab – the one where you `
          + `normally see your throws, e.g. `
          + `<code>http://192.168.0.10:3180</code>.</li>`
          + `<li>Click the new bookmark up there. After that this `
          + `Darts Minigames window shows “connected”.</li>`
          + `</ol><div class="dlDrag">…</div>`
        : "")
    + (g.files || []).map((f) =>
        `<div class="dlFile">`
        + `<a href="download/${encodeURIComponent(f.name)}" download>${esc(f.name)}</a>`
        + `<em>${esc(f.need)}</em>`
        + `<p>${esc(f.what)}</p></div>`).join("")
    // Links to the outside: new window, and noopener so the foreign page
    // gets no handle on this one.
    + (g.links || []).map((l) =>
        `<div class="dlFile dlOut">`
        + `<a href="${esc(l.href)}" target="_blank" rel="noopener noreferrer">${esc(l.label)} ↗</a>`
        + (l.note ? `<p>${esc(l.note)}</p>` : "")
        + `</div>`).join("")
    + `</div>`;

  box.querySelectorAll("[data-dl]").forEach((b) => {
    b.onclick = () => { dlChoice = b.dataset.dl; renderDownloads(spec); };
  });
  if (g.bookmarklet) renderBookmark(box);
}

function renderMode() {
  const spec = link.modeSpec($("boardMode").value);
  $("boardIp").placeholder = spec.placeholder;
  // The label now sits above the field instead of only in the tooltip: which
  // mode wants an address and which an agent ID should be visible, not
  // something to hunt for with the mouse.
  if (spec.label) $("boardIpLabel").textContent = spec.label;
  // Limit the length where there is a fixed one: an agent ID has at most 16
  // characters, an address has no sensible upper limit.
  if (spec.maxTarget) $("boardIp").maxLength = spec.maxTarget;
  else $("boardIp").removeAttribute("maxlength");
  $("boardHelp").textContent = spec.hint;
  renderDownloads(spec);
  // Without a board there is neither an address nor anything to start or stop.
  // State and commands sit together in the footer, so one switch is enough.
  const hand = !!spec.manual;
  $("boardTargetRow").classList.toggle("hidden", hand);
  $("boardStatusRow").classList.toggle("hidden", hand);
  if (hand) return;
  // Warn early rather than fail late: the browser would block this request.
  const warn = spec.id === "direct" && link.mixedContent($("boardIp").value);
  $("boardWarn").classList.toggle("hidden", !warn);
  renderConnectBtn();
  if (warn) {
    // Only for an address outside the home network now - for devices on your
    // own network Chrome now exempts the request from the block.
    $("boardWarn").textContent = "This address does not look like your home "
      + "network. The browser does not allow an insecure connection there from "
      + "this secure page and would block it. Enter the address you reach your "
      + "board with at home instead – it usually starts with 192.168. – or use "
      + "one of the two agents.";
  }
}

$("boardMode").onchange = () => {
  // Each mode has its own target: an address for one, an agent ID for another.
  // For the WebTool the field stays empty - renderBookmark() creates one shortly.
  $("boardIp").value = link.target($("boardMode").value);
  renderMode();
  // "By hand" needs no input – so apply it right away instead of sending the
  // user to a button that would have nothing left to do.
  if (link.isManual($("boardMode").value)) link.connect({ mode: "manual", target: "" });
};
$("boardIp").oninput = renderMode;

$("connectBtn").onclick = () => {
  const mode = $("boardMode").value;
  const target = $("boardIp").value.trim();
  const changed = mode !== link.mode() || target !== link.target();
  if (link.snapshot().link !== "disconnected" && !changed) return link.disconnect();
  if (target) link.connect({ mode, target });
};
["start", "stop", "reset"].forEach((n) => ($(n + "Btn").onclick = () => cmd(n)));
$("boardBtn").onclick = () => $("boardModal").classList.add("show");
$("homeBtn").onclick = () => show("menu");
$("resumeBtn").onclick = () => { const s = runningGame(); if (s) show(s.id); };
$("lobbyBtn").onclick = openNames;
$("statsBtn").onclick = () => show("stats");
$("menuCountBtn").onclick = openNames;
$("soundBtn").onclick = () => renderSound(toggleSound());

function renderSound(on) {
  const b = $("soundBtn");
  b.innerHTML = barIcon(on ? "sound" : "soundOff");
  b.title = on ? "Sound on" : "Sound off";
  b.setAttribute("aria-label", b.title);
  b.classList.toggle("muted", !on);
}
$("settingsBtn").innerHTML = barIcon("settings");
screen.initScreen();

/* ---------- Settings ----------
   The window only knows paths from config.js; what to do afterwards is here:
   redraw – and for board colours rebuild every board already built. */
initSettings({
  onLive: () => { awake.refresh(); if (active) active.render(); },
  onBoard: () => {
    Object.values(byId).forEach((g) => g.remountBoard && g.remountBoard());
    if (active) active.render();
  },
});
$("settingsBtn").onclick = openSettings;

/* ---------- Start ---------- */
/* An invite link (?lobby=CODE) joins directly – the most convenient way in,
   because nothing has to be typed. Afterwards the parameter is dropped from
   the address: otherwise every reload would put you back into exactly this
   lobby as a guest, even long after you left it. */
function fromInvite() {
  const code = (new URLSearchParams(window.location.search).get("lobby") || "").trim().toUpperCase();
  if (!code) return false;
  history.replaceState(null, "", window.location.pathname);
  if (!lobby.validCode(code)) return false;
  try { lobby.join(code); return true; } catch (e) { return false; }
}

const invited = fromInvite();
if (!invited) lobby.restore();           // otherwise: if you were in a lobby, rejoin it
initNames(() => { onCountChange(); if (active) active.render(); });
onCountChange();
initChat();
// Anyone who just came in via a link sees the Lobby window once: it says that
// it worked, and that is where they enter their name.
if (invited) openNames();
$("boardMode").value = link.mode();
$("boardIp").value = link.target();
renderMode();
renderSound(soundOn());
link.start();
initStats();
// A link from another device's QR code: go straight to the statistics, the
// code is already in the field there.
// A fresh device without a name would otherwise open the Lobby window right
// away - and it would then sit on top of the code.
const openFromLink = () => { if (!fromLink()) return; $("players").classList.remove("show"); show("stats"); };
openFromLink();
window.addEventListener("hashchange", openFromLink);
// Sync once on load: fetches games from other devices with the same code
// and sends on whatever did not arrive last time.
setTimeout(() => gameHistory.sync(), 3000);
