/* Einstieg: Ansichten aus den Spielbeschreibungen bauen und alles verdrahten. */
import { $, esc } from "./core/dom.js";
import { gameSection, menuCard } from "./core/layout.js";
import { initNames, openNames, setRemoteNames } from "./core/players.js";
import * as lobby from "./core/lobby.js";
import { initChat } from "./core/chat.js";
import { play, soundOn, toggleSound } from "./core/sound.js";
import * as link from "./core/link.js";
import { initSettings, openSettings } from "./core/settings.js";
import { MENU_GROUPS, byId, games } from "./games/index.js";

/* ---------- Ansichten erzeugen ----------
   Menue: je Gruppe eine Ueberschrift und darunter die Kacheln. Leere Gruppen
   fallen weg, und was keine Gruppe nennt, landet bei den Minispielen. */
$("cards").innerHTML = MENU_GROUPS.map((grp) => {
  const list = games.filter((spec) => (spec.group || "mini") === grp.id);
  if (!list.length) return "";
  return `<section class="cardGroup"><h2>${esc(grp.title)}</h2>` +
    (grp.hint ? `<p class="hint">${esc(grp.hint)}</p>` : "") +
    `<div class="cards">${list.map(menuCard).join("")}</div></section>`;
}).join("");

$("views").insertAdjacentHTML("beforeend", games.map(gameSection).join(""));

let active = null;
let lastGame = null;           // zuletzt geoeffnetes Spiel, fuer "zurueck zum Spiel"

function show(view) {
  document.querySelectorAll(".view").forEach((v) => v.classList.toggle("hidden", v.id !== view));
  document.body.classList.toggle("playing", view !== "menu");
  const el = $(view);                                  // Ansicht faehrt kurz herein
  if (el) { el.classList.remove("enter"); void el.offsetWidth; el.classList.add("enter"); }
  active = byId[view] || null;
  if (active) {
    lastGame = view;
    active.enter();
    active.publish();          // online: der Mitspieler folgt in dieselbe Ansicht
  }
  renderResume();
}

/* Der Knopf zurueck in die laufende Partie.

   "Uebersicht" liegt in der Leiste direkt neben den anderen Knoepfen und ist
   schnell verklickt - und wer einmal draussen war, kam ohne diesen Knopf nicht
   mehr hinein: ein Klick auf die Kachel beginnt ein neues Spiel, der Stand waere
   weg. Darum steht er mittig und gross, solange eine Partie laeuft.

   "Laeuft" heisst: das Spiel hat einen Stand und ist noch nicht entschieden.
   Nach dem Spielende gibt es nichts mehr fortzusetzen. */
function runningGame() {
  const spec = lastGame && byId[lastGame];
  return spec && spec.g && spec.g.phase !== "done" ? spec : null;
}

function renderResume() {
  const spec = active ? null : runningGame();
  const btn = $("resumeBtn");
  btn.classList.toggle("hidden", !spec);
  if (spec) btn.textContent = "Zurück zu " + spec.title;
}

/* ---------- Status / Board-Strom ---------- */
function setStatus(cls, text) {
  // Kurzfassung in der Kopfzeile, ganzer Satz im Board-Fenster. Die Kopfzeile
  // soll waehrend des Spiels lesbar bleiben und nicht umbrechen.
  const kurz = text.length > 28 ? text.slice(0, 27).trimEnd() + "…" : text;
  $("dot").className = $("dot2").className = "dot " + cls;
  $("statusText").textContent = kurz;
  $("statusFull").textContent = text;
  $("boardBtn").title = "Board – " + text;
}

/* "Trennen" nur, solange im Fenster genau das steht, was auch laeuft. Wer den Weg
   oder die Adresse aendert, will beim naechsten Klick verbinden, nicht trennen. */
function renderConnectBtn() {
  const changed = $("boardMode").value !== link.mode()
    || $("boardIp").value.trim() !== link.target();
  const live = link.snapshot().link !== "disconnected" && link.snapshot().link !== "manual";
  $("connectBtn").textContent = live && !changed ? "Trennen" : "Verbinden";
}

link.onLink((snap) => {
  renderConnectBtn();
  if (snap.link === "connected") {
    if (!snap.state) setStatus("ok", "verbunden – warte auf Board");
    return;
  }
  // Von Hand ist kein Fehler, sondern die getroffene Wahl – das darf in der
  // Kopfzeile nicht als "getrennt" stehen.
  if (snap.link === "manual") {
    setStatus("hand", "von Hand");
    $("throwCount").textContent = "–";
    $("startBtn").disabled = $("stopBtn").disabled = true;
    lastThrows = 0;
    return;
  }
  setStatus(snap.link === "connecting" ? "busy" : "off",
    // Beim Agenten steht hier, worauf gewartet wird – das ist mehr wert als "verbinde".
    snap.link === "connecting" ? (snap.message || "verbinde …")
    : snap.link === "error" ? "Fehler: " + (snap.message || "unbekannt")
    : "getrennt");
  $("throwCount").textContent = "0 Darts";
  $("startBtn").disabled = $("stopBtn").disabled = true;
  lastThrows = 0;
});

let lastThrows = 0;               // zuletzt gemeldete Pfeilzahl, fuer das Takeout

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
  // Ausserhalb eines Spiels meldet der Ton hier, dass die Scheibe frei ist –
  // im Spiel uebernimmt das die Spiellogik, sonst gaebe es zwei Toene.
  else if (takeout) play("turn");
}

link.onState(handleState);

/* ---------- Online: Stand des Mitspielers uebernehmen ----------
   Die Spiellogik lief auf der anderen Seite; hier wird nur noch angezeigt.
   Steht ein anderes Spiel offen, wird zuerst dorthin gewechselt. */
lobby.onMessage((msg) => {
  if (!msg || msg.kind !== "state") return;
  const spec = byId[msg.game];
  if (!spec) return;
  setRemoteNames(msg.names);
  // Erst den Stand annehmen, dann erst die Ansicht bauen. Andersherum legt
  // enter() ein frisches Spiel an (this.g ist ja noch leer) und schickt es dem
  // Mitspieler - genau daran ist die Lobby nach einem F5 des Gastgebers
  // zerbrochen. Die lange Fassung steht bei adopt() in core/game.js.
  spec.adopt(msg);
  if (active !== spec) show(msg.game);
  else spec.render();
  // Erst jetzt, mit stehender Ansicht: die Einblendung, die drueben lief.
  spec.showNote();
});

/* Wer gerade nicht am Zug ist, soll das sehen – sonst wartet man vor seinem
   Board und wundert sich, warum die eigenen Pfeile nichts bewirken. */
function lobbyTagRefresh(snap) {
  const s = snap || lobby.snapshot();
  document.body.classList.toggle("online", s.mode !== "off");
  const el = $("lobbyTag");
  if (!el) return;
  el.classList.toggle("hidden", s.mode === "off");
  el.textContent = s.mode === "off" ? ""
    : s.together ? "Online · " + s.code
    : "Online · warte (" + s.code + ")";
}
lobby.onLobby(lobbyTagRefresh);

/* Testhilfe ohne Board: in der Konsole z. B.
   darts.feed({throws:[{segment:{name:"T20",number:20,multiplier:3,bed:"Triple"},coords:{x:0.1,y:0.5}}]})
   und darts.feed({throws:[]}) fuer den Takeout. */
window.darts = { show, games: byId, feed: (d) => handleState(Object.assign({ connected: true, running: true, status: "Throw" }, d)) };

/* ---------- Modale Fenster ---------- */
const closeModals = () => document.querySelectorAll(".modal.show").forEach((m) => m.classList.remove("show"));

function showRules(id) {
  const spec = byId[id];
  if (!spec || !spec.rules) return;
  $("rulesTitle").textContent = "Regeln – " + spec.title;
  $("rulesBody").innerHTML = "<ul>" + spec.rules.map((l) => `<li>${esc(l)}</li>`).join("") + "</ul>";
  $("rules").classList.add("show");
}

document.addEventListener("click", (ev) => {
  const r = ev.target.closest("[data-rules]");
  if (r) { ev.stopPropagation(); return showRules(r.dataset.rules); }   // auf der Kachel nicht mitstarten
  const c = ev.target.closest(".card[data-game]");
  if (c) {
    // Online bestimmt der Gastgeber das Spiel. Ohne diese Sperre wechselt der
    // Gast kurz die Ansicht und wird vom naechsten Stand zurueckgeholt - das
    // sieht nach einem Fehler aus, ist aber nur die Synchronisierung.
    if (lobby.isOnline() && lobby.myIndex() === 1) {
      const el = $("lobbyTag");
      if (el) { el.textContent = "Der Gastgeber wählt das Spiel"; setTimeout(() => lobbyTagRefresh(), 2500); }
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

/* ---------- Knopfleiste ---------- */
async function cmd(name) {
  const btn = $(name + "Btn");
  btn.disabled = true;
  try { await link.boardCmd(name); }
  catch (e) { setStatus("busy", name + " fehlgeschlagen: " + e.message); }
  finally { btn.disabled = false; }
}

/* ---------- Board-Fenster: Weg zum Board waehlen ----------
   Welche Wege es gibt und was sie brauchen, steht in core/link.js – hier wird
   nur ausgefuellt, was von dort kommt. */
$("boardMode").innerHTML = link.MODES
  .map((m) => `<option value="${m.id}">${esc(m.title)}</option>`).join("");

/* ---------- Dateien fuer den Agenten ----------
   Drei Varianten, die dasselbe koennen. Alle drei gleichzeitig auszubreiten
   ergab eine Textwand, von der jeden nur ein Drittel angeht - also eine Wahl
   oben und darunter nur die gewaehlte. Vorbelegt wird nach dem System, auf dem
   dieser Browser laeuft; die Beschreibungen stehen in core/link.js. */

/* Grob raten, worauf wir hier laufen. Mehr als grob braucht es nicht: es
   entscheidet nur, welche Kachel vorne steht, und umschalten kostet einen
   Klick. Unbekannt heisst "" - dann bleibt die erste Kachel vorn. */
function systemRaten() {
  const nav = navigator;
  const plattform = (nav.userAgentData && nav.userAgentData.platform) || nav.platform || "";
  const text = (plattform + " " + (nav.userAgent || "")).toLowerCase();
  if (/iphone|ipad|ipod|android/.test(text)) return "handy";
  if (text.includes("win")) return "windows";
  if (text.includes("mac")) return "mac";
  if (text.includes("linux") || text.includes("x11")) return "linux";
  return "";
}

const dlSystem = systemRaten();
let dlWahl = null;               // id der gezeigten Variante

function dlVorauswahl(gruppen) {
  const passend = gruppen.find((g) => (g.systems || []).includes(dlSystem));
  return (passend || gruppen[0]).id;
}

/* Das Lesezeichen entsteht aus static/bruecke.js: Text holen, Code und Ziel
   einsetzen, als javascript:-Adresse an einen Verweis haengen. Eine Datei
   gaebe es also zu holen - aber nicht fuer den Spieler, sondern nur hier im
   Fenster. Wer wissen will, was er sich da in die Leiste zieht, findet den
   lesbaren Text unter /bruecke.js. */
const CODE_ZEICHEN = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";   // ohne I/O/0/1

function neuerCode() {
  const z = new Uint8Array(8);
  (window.crypto || {}).getRandomValues
    ? window.crypto.getRandomValues(z)
    : z.forEach((_, i) => (z[i] = Math.floor(Math.random() * 256)));
  return [...z].map((b) => CODE_ZEICHEN[b % CODE_ZEICHEN.length]).join("");
}

let bruecke = null;      // der Text von bruecke.js, einmal geholt

async function renderLesezeichen(wurzel) {
  const feld = $("boardIp");
  // Beim Lesezeichen gibt nicht der Agent den Code vor, sondern diese Seite.
  if (!/^[A-Z0-9]{6,16}$/.test(feld.value.trim().toUpperCase())) {
    feld.value = neuerCode();
    renderConnectBtn();
  }
  const code = feld.value.trim().toUpperCase();
  const ziel = wurzel.querySelector(".dlZiehen");
  if (!ziel) return;
  try {
    if (bruecke === null) bruecke = await (await fetch("bruecke.js")).text();
  } catch (e) {
    ziel.textContent = "Das Lesezeichen konnte nicht gebaut werden.";
    return;
  }
  // Ueberall ersetzen, nicht nur beim ersten Treffer: replace() mit einer
  // Zeichenkette nimmt genau das erste Vorkommen, und das stand schon einmal
  // im Kommentarkopf der Datei - der Code landete dort und die Zuweisung
  // behielt den Platzhalter.
  const quelle = bruecke.replace(/__CODE__/g, code)
                        .replace(/__ZIEL__/g, location.origin);
  if (/__CODE__|__ZIEL__/.test(quelle)) {
    ziel.textContent = "Das Lesezeichen konnte nicht gebaut werden.";
    return;
  }
  ziel.innerHTML = `<a class="dlMark" href="javascript:${encodeURIComponent(quelle)}"`
    + ` title="In die Lesezeichenleiste ziehen">⬆ Darts Minigames ${esc(code)}</a>`
    + `<span>diesen Knopf nach oben in die Lesezeichenleiste ziehen</span>`;
  // Ein Klick hier wuerde das Lesezeichen auf dieser Seite ausfuehren, wo es
  // nichts findet - also abfangen und sagen, was gemeint ist.
  ziel.querySelector("a").onclick = (ev) => {
    ev.preventDefault();
    ziel.querySelector("span").textContent =
      "Nicht hier klicken – den Knopf mit gedrückter Maustaste nach oben in "
      + "die Lesezeichenleiste ziehen. Keine Leiste zu sehen? Strg+Umschalt+B "
      + "blendet sie ein, am Mac Cmd+Umschalt+B.";
  };
}

function renderDownloads(spec) {
  const box = $("boardLinks");
  const gruppen = spec.downloads || [];
  box.classList.toggle("hidden", gruppen.length === 0);
  if (!gruppen.length) return;

  if (!dlWahl || !gruppen.some((g) => g.id === dlWahl)) dlWahl = dlVorauswahl(gruppen);
  const g = gruppen.find((x) => x.id === dlWahl);
  // Wer am Handy sitzt, laedt hier nichts herunter - der Agent gehoert auf den
  // Rechner neben dem Board. Das zu sagen erspart eine ratlose Minute.
  const handy = dlSystem === "handy" && !gruppen.some((x) => x.bookmarklet)
    ? `<p class="dlNote">Du bist gerade an einem Handy oder Tablet. Das Programm `
      + `gehört nicht hierher, sondern auf den Rechner, der bei dir neben dem `
      + `Board steht – lade es dort herunter und starte es dort.</p>`
    : "";

  /* Die Marke im Kachelkopf. Erkannt, welches System hier laeuft? Dann sagt sie
     das ausdruecklich - "fuer dein System" hilft mehr als "empfohlen", und es
     steht nur an einer Kachel. Sonst tragen beide empfohlenen ihr "empfohlen". */
  const marke = (x) => {
    if (dlSystem && (x.systems || []).includes(dlSystem)) return { text: "für dein System", an: true };
    if (x.empfohlen) return { text: "empfohlen", an: !dlSystem || dlSystem === "handy" };
    return null;
  };

  box.innerHTML =
    `<div class="dlHead"><h4>${esc(spec.downloadTitle || "Dateien")}</h4>`
    + `<p class="dlHint">${esc(spec.downloadHint || "")}</p></div>`
    + handy
    + (gruppen.length < 2 ? "" : `<div class="dlPick">` + gruppen.map((x) =>
        `<button type="button" class="pickOpt${x.id === dlWahl ? " on" : ""}" data-dl="${esc(x.id)}">`
        + `<b>${esc(x.title)}`
        + ((m) => m ? `<i class="dlBadge${m.an ? " on" : ""}">${esc(m.text)}</i>` : "")(marke(x))
        + `</b><span>${esc(x.short)}</span></button>`).join("") + `</div>`)
    + `<div class="dlPanel">`
    + (g.when ? `<p class="dlWhen">${esc(g.when)}</p>` : "")
    + (g.bookmarklet
        ? `<ol class="dlSchritte">`
          + `<li>Den blauen Knopf unten mit gedrückter Maustaste nach oben in `
          + `die Lesezeichenleiste deines Browsers ziehen. Keine Leiste zu sehen? `
          + `<b>Strg+Umschalt+B</b> blendet sie ein, am Mac <b>Cmd+Umschalt+B</b>.</li>`
          + `<li>Hier auf <b>Verbinden</b> klicken – die Agent-ID steht schon im Feld.</li>`
          + `<li>In einem neuen Tab die Seite deines Boards öffnen – die, auf `
          + `der du sonst deine Würfe siehst, z. B. `
          + `<code>http://192.168.0.10:3180</code>.</li>`
          + `<li>Dort oben das neue Lesezeichen anklicken. Danach steht hier im `
          + `Darts-Minigames-Fenster „verbunden“.</li>`
          + `</ol><div class="dlZiehen">…</div>`
        : "")
    + (g.files || []).map((f) =>
        `<div class="dlFile">`
        + `<a href="download/${encodeURIComponent(f.name)}" download>${esc(f.name)}</a>`
        + `<em>${esc(f.need)}</em>`
        + `<p>${esc(f.what)}</p></div>`).join("")
    // Verweise nach draussen: neues Fenster, und noopener, damit die fremde
    // Seite keinen Griff auf diese hier bekommt.
    + (g.links || []).map((l) =>
        `<div class="dlFile dlOut">`
        + `<a href="${esc(l.href)}" target="_blank" rel="noopener noreferrer">${esc(l.label)} ↗</a>`
        + (l.note ? `<p>${esc(l.note)}</p>` : "")
        + `</div>`).join("")
    + `</div>`;

  box.querySelectorAll("[data-dl]").forEach((b) => {
    b.onclick = () => { dlWahl = b.dataset.dl; renderDownloads(spec); };
  });
  if (g.bookmarklet) renderLesezeichen(box);
}

function renderMode() {
  const spec = link.modeSpec($("boardMode").value);
  $("boardIp").placeholder = spec.placeholder;
  // Die Beschriftung steht jetzt ueber dem Feld statt nur im Tooltip: welcher
  // Weg eine Adresse will und welcher eine Agent-ID, soll man sehen und nicht
  // erst mit der Maus suchen muessen.
  if (spec.label) $("boardIpLabel").textContent = spec.label;
  // Laenge begrenzen, wo es eine feste gibt: eine Agent-ID hat hoechstens 16
  // Zeichen, eine Adresse keine sinnvolle Obergrenze.
  if (spec.maxTarget) $("boardIp").maxLength = spec.maxTarget;
  else $("boardIp").removeAttribute("maxlength");
  $("boardHelp").textContent = spec.hint;
  renderDownloads(spec);
  // Ohne Board gibt es weder eine Adresse noch etwas zu starten oder zu stoppen.
  // Zustand und Befehle stehen zusammen im Fuss, darum reicht ein Schalter.
  const hand = !!spec.manual;
  $("boardTargetRow").classList.toggle("hidden", hand);
  $("boardStatusRow").classList.toggle("hidden", hand);
  if (hand) return;
  // Frueh warnen statt spaet scheitern: der Browser wuerde diesen Aufruf blocken.
  const warn = spec.id === "direct" && link.mixedContent($("boardIp").value);
  $("boardWarn").classList.toggle("hidden", !warn);
  renderConnectBtn();
  if (warn) {
    // Nur noch bei einer Adresse ausserhalb des Heimnetzes - fuer Geraete im
    // eigenen Netz nimmt Chrome den Aufruf inzwischen von der Sperre aus.
    $("boardWarn").textContent = "Diese Adresse sieht nicht nach deinem Heimnetz "
      + "aus. Der Browser lässt von dieser gesicherten Seite aus keine "
      + "ungesicherte Verbindung dorthin zu und würde sie blockieren. Trag "
      + "stattdessen die Adresse ein, unter der du dein Board zuhause erreichst – "
      + "sie fängt meist mit 192.168. an – oder nimm einen der beiden Agenten.";
  }
}

$("boardMode").onchange = () => {
  // Jeder Weg hat sein eigenes Ziel: Adresse beim einen, Agent-ID beim anderen.
  // Beim WebTool bleibt das Feld leer - renderLesezeichen() legt gleich eine an.
  $("boardIp").value = link.target($("boardMode").value);
  renderMode();
  // "Von Hand" braucht keine Eingabe – also gleich uebernehmen, statt den
  // Nutzer auf einen Knopf zu schicken, der nichts mehr zu tun haette.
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
$("soundBtn").onclick = () => renderSound(toggleSound());

function renderSound(on) {
  const b = $("soundBtn");
  b.textContent = on ? "♫" : "✕";
  b.title = on ? "Ton an" : "Ton aus";
  b.classList.toggle("muted", !on);
}

/* ---------- Einstellungen ----------
   Das Fenster kennt nur Pfade aus config.js; was danach zu tun ist, steht hier:
   neu zeichnen – und bei Scheibenfarben jedes schon gebaute Brett neu bauen. */
initSettings({
  onLive: () => active && active.render(),
  onBoard: () => {
    Object.values(byId).forEach((g) => g.remountBoard && g.remountBoard());
    if (active) active.render();
  },
});
$("settingsBtn").onclick = openSettings;

/* ---------- Start ---------- */
/* Ein Einladungslink (?lobby=CODE) tritt direkt bei – das ist der bequemste Weg
   hinein, weil nichts abgetippt werden muss. Danach faellt der Parameter aus der
   Adresse: sonst landet man nach jedem Neuladen wieder als Gast in genau dieser
   Lobby, auch wenn man sie laengst verlassen hat. */
function fromInvite() {
  const code = (new URLSearchParams(window.location.search).get("lobby") || "").trim().toUpperCase();
  if (!code) return false;
  history.replaceState(null, "", window.location.pathname);
  if (!lobby.validCode(code)) return false;
  try { lobby.join(code); return true; } catch (e) { return false; }
}

const invited = fromInvite();
if (!invited) lobby.restore();           // sonst: war man in einer Lobby, wieder hinein
initNames(() => active && active.render());
initChat();
// Wer gerade ueber einen Link hereingekommen ist, sieht einmal das Lobby-Fenster:
// dort steht, dass es geklappt hat, und dort traegt er seinen Namen ein.
if (invited) openNames();
$("boardMode").value = link.mode();
$("boardIp").value = link.target();
renderMode();
renderSound(soundOn());
link.start();
