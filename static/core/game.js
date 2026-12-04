/* Gemeinsame Basis aller Spielmodi.

   Hier steckt alles, was jedes Spiel gleich macht: Einstellungen einlesen,
   Ausbullen, Pfeile aus dem Board-Strom annehmen, Aufnahme beim Takeout beenden,
   manuell setzen/verschieben, Einblendungen, Toene und die Anzeige.
   Ein Modus beschreibt nur seine Regeln und wird mit defineGame({...}) gebaut.

   ---------------------------------------------------------------- Ein Wurf ---
   Was vom Board kommt (und was segmentAt() fuer manuell gesetzte Pfeile liefert):

     { segment: { name: "T20", number: 20, multiplier: 3, bed: "Triple" },
       coords:  { x: 0.12, y: 0.48 } }

   coords sind normiert: 0,0 = Bull, 1.0 = Aussenkante Double, y zeigt nach oben.
   bed ist "Triple" | "Double" | "SingleInner" | "SingleOuter" | "Bull" | "Outside".
   Ein Wurf neben die Scheibe hat multiplier 0. Nie direkt zugreifen, sondern die
   Helfer aus board.js nehmen: scoreOf, nameOf, segOf, coordsOf, radius, onBoard.

   --------------------------------------------------------- Der Spielzustand ---
   this.g haelt den ganzen Stand. Die Basis fuehrt davon:

     phase       "setup" -> "bull" -> "play" -> "done"
     thrower     wer gerade wirft (0 oder 1)
     starter     wer die laufende Runde begonnen hat
     firstDone   im Ablauf onTurn/onRound: hat der Startspieler schon geworfen?
     turns       [[...], [...]] die Pfeile beider Spieler in dieser Runde
     bullDarts   Abstaende zum Bull beim Ausbullen, bullPlayer wer gerade ausbullt

   Alles Weitere gehoert dem Spiel: was newState() liefert und was in config.js
   unter GAME[id] steht (das wird vorher hineinkopiert, siehe newGame()).
   this.pending sind die Pfeile der laufenden Aufnahme – noch nicht gewertet.

   ------------------------------------------------- Was ein Modus mitbringt ---
   Pflicht:
     id                               Praefix aller Element-Ids ("golf" -> golfBoard)
     title, blurb, rules[]            Ueberschrift, Menue-Kachel, Regeltext
     phaseText(), turnText()          Kopfzeile unter der Scheibe
     onTurnEnd(darts)                 volle Kontrolle ueber eine fertige Aufnahme
       ODER onTurn(darts) + onRound(turns, msg)  "beide werfen, dann Auswertung";
                                      onTurn darf {main, sub, cue} zurueckgeben, das
                                      wird eingeblendet und an onRound weitergereicht

   Optional:
     setup[]                          Einstellfelder; landen automatisch in this.g
     stats[]                          Werte auf den Spielerkarten
     stat(p)                          deren Werte als Objekt {key: wert};
                                      "<key>Color" faerbt den Wert (siehe fight.js)
     side + sideHtml()                Log oder Tabelle neben der Scheibe
     buttons[]                        zusaetzliche Knoepfe: {key, label, hidden, on()}
     newState(cfg)                    eigene Startwerte; cfg = GAME[id] aus config.js
     init()                           einmalig beim ersten Betreten (z. B. Canvas)
     afterRender()                    am Ende jeder Anzeige (z. B. eigene Knoepfe)
     afterSetup()                     nach dem Uebernehmen der Einstellungen
     onStart(p)                       Ausbullen entschieden, p beginnt
     startNote()                      Zusatz in der Meldung nach dem Ausbullen
     onDart(t)                        direkt nach einem erkannten Pfeil
     turnDarts()                      Pfeile je Aufnahme, wenn nicht immer drei
     box(t, i)                        ein Wurf-Feld: {main, sub, cls} ("dead" = zaehlt nicht)
     paint(layer)                     unter die Pfeile zeichnen (SVG-Gruppe)
     markerFill()                     Farbe der Marker der laufenden Aufnahme

   -------------------------------------------------- Was die Basis anbietet ---
     this.name(p) / this.col(p)       Spielername, Spielerfarbe
     this.flash(main, sub, ms)        Einblendung ueber der Scheibe
     this.next(main, sub, cue)        anzeigen + einblenden + Ton (weiter im Spiel)
     this.finish(main, sub)           Spielende: phase "done", Schlussmeldung, Ton
     this.leader(werte, "high"|"low") Sieger-Index oder null bei Gleichstand
     this.winnerText(werte, mode)     "Sieger: X" bzw. "Unentschieden"
     this.versus(werte, fmt)          "A (Spieler A) vs B (Spieler B)"
     this.hits(darts)                 "T20 S5 D18"
     this.li(p, html)                 Listenzeile in Spielerfarbe fuers Seitenpanel
     this.render()                    Anzeige neu aufbauen (macht die Basis selbst)
     this.stepBack() / this.undo()    ein Schritt zurueck bzw. letzte Aufnahme zurueckholen
     this.el(suffix)                  Element dieses Spiels, z. B. this.el("Side")
     this.remountBoard()              Scheibe neu zeichnen (nach einer Farbaenderung)
     OTHER(p)                         der andere Spieler

   Toene kommen ueber play("hit"|"turn"|"win"|"hurt"|"heal"|"miss") aus sound.js,
   neue Zahlen und Farben gehoeren nach config.js. Sollen sie im Einstellungsfenster
   verstellbar sein, kommt ein Eintrag in GROUPS (core/settings.js) dazu – und der
   Wert muss bei jedem Zugriff frisch gelesen werden, nicht einmal beim Laden in
   eine Modulkonstante kopiert. */

import { GAME, PLAYERS, UI } from "../config.js";
import { $, esc } from "./dom.js";
import { play } from "./sound.js";
import {
  announceHit, boardCoords, buildBoard, coordsOf, hitMarker, mm, nameOf,
  MM, R, radius, scaleOverlay, segmentAt, zoomHome,
} from "./board.js";
import { playerName } from "./players.js";
import * as lobby from "./lobby.js";
import * as link from "./link.js";
import { cap, statId } from "./layout.js";

export const P_COL = PLAYERS.colors;
export const OTHER = (p) => 1 - p;

/* Kurz aufpoppen lassen: Animation neu starten, auch wenn sie noch laeuft. */
function bump(el, cls = "bump") {
  el.classList.remove(cls);
  void el.offsetWidth;                                // erzwingt den Neustart
  el.classList.add(cls);
}

/* Fortlaufende Kennung der Einblendungen, die online mitreisen. Sie muss
   zwischen beiden Browsern eindeutig sein - darum steckt die eigene
   Spielernummer mit drin, sonst hielte der eine die erste Meldung des anderen
   fuer seine eigene, schon gezeigte. */
let noteCount = 0;

/* Tiefe Kopie des Spielstands – enthaelt nur Daten, keine Funktionen oder Elemente. */
const clone = (o) => (typeof structuredClone === "function"
  ? structuredClone(o) : JSON.parse(JSON.stringify(o)));

const GameBase = {
  board: null,
  g: null,
  pending: [],        // Pfeile der laufenden Aufnahme
  undos: [],          // gesicherte Staende fuer "Aufnahme zurueck"
  boardCount: 0,      // zuletzt vom Board gemeldete Pfeilzahl
  drag: null,         // Index des Pfeils, der gerade gezogen wird
  dragFrom: null,     // wo das Ziehen begann – entscheidet Tippen gegen Ziehen
  dragged: false,     // hat sich der Zeiger seitdem weit genug bewegt?

  el(suffix) { return $(this.id + suffix); },

  /* ---------- Online: wer darf was? ----------
     Zwei Fragen, die man leicht verwechselt:

       inControl()    Darf ich gerade Pfeile setzen, verschieben, wegnehmen und
                      die Aufnahme abschliessen? Das haengt an der Reihe: nur
                      wer wirft, fasst Pfeile an - und zwar seine eigenen.
       mayConfigure() Darf ich das Spiel waehlen, einstellen, neu beginnen oder
                      ein neues Leg starten? Das gehoert dem Gastgeber. Sonst
                      zoege einer dem anderen mitten im Spiel den Boden weg.

     Offline ist beides immer wahr. Online lesen beide Seiten denselben g, sie
     sind sich ueber die Reihe also immer einig. */
  inControl() {
    if (!lobby.isOnline()) return true;
    const g = this.g;
    if (!g || g.phase === "setup" || g.phase === "done") return lobby.myIndex() === 0;
    return (g.phase === "bull" ? g.bullPlayer : g.thrower) === lobby.myIndex();
  },

  mayConfigure() { return !lobby.isOnline() || lobby.myIndex() === 0; },

  /* Darf "zurueck" ueberhaupt etwas tun?

     Online endet der Knopf an der **laufenden** Aufnahme: er raeumt die eigenen
     Pfeile ab, solange sie auf dem Brett liegen, und hoert dann auf. Der Schritt
     darueber hinaus holte einen Stand von vor dem Zug des Mitspielers zurueck -
     dessen Wuerfe waeren damit weg, und genau das soll nicht gehen.

     Dazu kommt ein technischer Grund, den man leicht uebersieht: undos liegt
     nur lokal, jede Seite sichert also ausschliesslich ihre eigenen Aufnahmen.
     Sobald der andere einmal geworfen hat, ist der oberste Eintrag veraltet -
     ihn zurueckzuholen wuerde eine Runde ueberschreiben, nicht zuruecknehmen.

     Offline bleibt alles wie gehabt: bis zurueck ins Ausbullen. */
  canStepBack() {
    if (!this.g || !this.inControl()) return false;
    if (this.pending.length) return true;
    return !lobby.isOnline() && this.undos.length > 0;
  },

  /* Stand an den Mitspieler schicken - nur wenn sich wirklich etwas geaendert
     hat, denn render() laeuft auch bei jedem Ziehen eines Pfeils. */
  publish() {
    if (!lobby.isOnline() || !this.g) return;
    // Wichtig: Es reicht nicht, nur zu senden, solange man am Zug ist. Gerade
    // der Zustand, der den Zug uebergibt, entsteht ja im selben Augenblick, in
    // dem man ihn verliert - ohne _drove bliebe er liegen und der Mitspieler
    // saehe nie, dass er dran ist. Also: eine Meldung darf noch raus.
    const mine = this.inControl();
    if (!mine && !this._drove) return;
    this._drove = mine;
    const payload = { kind: "state", game: this.id, g: this.g, pending: this.pending,
                      names: [playerName(0), playerName(1)], note: this._note };
    const key = JSON.stringify([payload.g, payload.pending]);
    if (key === this._sent) return;
    this._sent = key;
    lobby.send(payload);
  },

  /* Stand des Mitspielers uebernehmen, ohne zu zeichnen.

     Das muss getrennt vom Zeichnen gehen, und zwar wegen des Neuladens: kommt
     ein Stand herein, waehrend die Ansicht noch gar nicht offen ist, baut
     main.js sie erst auf - und enter() legt dabei ein frisches Spiel an, weil
     this.g noch leer ist. Dessen render() ruft publish(), und weil ein frisches
     Spiel in "setup" steht und Einstellungen dem Gastgeber gehoeren, haelt der
     sich fuer zustaendig und schickt das leere Spiel los. Der Mitspieler stand
     damit schlagartig wieder bei 501. Wer zuerst adopt() ruft, hat this.g schon
     gesetzt: enter() legt nichts Neues an und publish() erkennt an _sent, dass
     es nichts zu melden gibt. */
  adopt(payload) {
    this.g = payload.g;
    this.pending = payload.pending || [];
    this.boardCount = this.pending.length;
    this.drag = null;
    this._sent = JSON.stringify([this.g, this.pending]);
    this._drove = false;

    // Die Einblendung der anderen Seite uebernehmen - einmal. Nachgeliefertes
    // (replay, also nach einem Neuladen) wird nur abgehakt, nicht gezeigt:
    // "Timo ist dran" mitten beim Wiederaufbau waere nur verwirrend.
    const n = payload.note;
    if (n && n.id !== this._seenNote) {
      this._seenNote = n.id;
      if (!payload.replay) this._noteToShow = n;
    }
  },

  /* Stand des Mitspielers uebernehmen und anzeigen. Gerechnet wird hier
     nichts, das hat die andere Seite getan. */
  applyRemote(payload) {
    this.adopt(payload);
    this.render();
  },
  stat(p) { return {}; },
  name(p) { return playerName(p); },
  col(p) { return P_COL[p]; },

  /* ---------- Aufbau ---------- */
  enter() {
    if (!this.wired) {
      const go = this.el("Go");
      if (go) go.onclick = () => this.startGame();
      this.el("New").onclick = () => { if (this.mayConfigure()) this.newGame(); };
      this.el("End").onclick = () => this.endInput();
      this.el("Undo").onclick = () => this.stepBack();
      // Die zusaetzlichen Knoepfe der Modi ("Neues Leg") beginnen einen neuen
      // Abschnitt - das ist dieselbe Entscheidung wie "Neues Spiel".
      (this.buttons || []).forEach((b) => {
        this.el(cap(b.key)).onclick = () => { if (this.mayConfigure()) b.on.call(this); };
      });
      if (this.init) this.init();
      this.wired = true;
    }
    if (!this.board) this.mountBoard();
    if (!this.g) this.newGame();
    this.render();
  },

  /* Scheibe bauen und einhaengen. Die Zeiger-Ereignisse haengen am SVG selbst,
     darum werden sie hier mitgegeben und nicht einmalig beim Verdrahten. */
  mountBoard() {
    this.board = buildBoard();
    this.flashEl = this.el("Flash");
    this.el("Board").insertBefore(this.board, this.flashEl);
    this.board.style.touchAction = "none";
    this.board.addEventListener("pointerdown", (ev) => this.onDown(ev));
    this.board.addEventListener("pointermove", (ev) => this.onMove(ev));
    this.board.addEventListener("pointerup", (ev) => this.onUp(ev));
    this.board.addEventListener("pointercancel", () => { this.drag = null; });
  },

  /* Die Scheibenfarben stecken im gezeichneten SVG. Wer sie in den Einstellungen
     aendert, bekommt darum ein frisches Brett – der Spielstand bleibt unberuehrt. */
  remountBoard() {
    if (!this.board) return;                 // Spiel noch nie betreten: baut spaeter ohnehin neu
    this.board.remove();
    this.mountBoard();
    this.render();
  },

  newGame() {
    const cfg = GAME[this.id] || {};             // Standardwerte aus der Konfiguration
    this.g = Object.assign(
      { phase: (this.setup && this.setup.length) ? "setup" : "bull",   // setup -> bull -> play -> done
        bullDarts: [], bullPlayer: 0, starter: 0, thrower: 0,
        firstDone: false, turns: [[], []] },
      cfg,
      this.newState ? this.newState(cfg) : {},   // newState(cfg) sieht die Standardwerte
    );
    this.fillSetup(cfg);
    (this.buttons || []).forEach((b) => { if (b.hidden) this.el(cap(b.key)).hidden = true; });
    this.undos = [];
    this.clearTurn();
    this.render();
    if (this.g.phase === "bull") this.flashBull();
  },

  /* Die Felder im Startpanel auf die aktuellen Standardwerte stellen. Das Panel
     entsteht einmal beim Laden der Seite – ohne das hier wuerde eine im
     Einstellungsfenster geaenderte Vorgabe dort nicht ankommen. Ein Wert, den die
     Auswahlliste nicht kennt, wird uebergangen (die Liste bleibt dann, wie sie ist). */
  fillSetup(cfg) {
    (this.setup || []).forEach((f) => {
      const e = this.el(cap(f.key));
      if (!e || !(f.key in cfg)) return;
      if (f.type === "check") { e.checked = !!cfg[f.key]; return; }
      if (f.type === "select" && ![...e.options].some((o) => o.value == cfg[f.key])) return;
      e.value = cfg[f.key];
    });
  },

  /* Einstellungen uebernehmen und mit dem Ausbullen beginnen. */
  startGame() {
    if (!this.mayConfigure()) return;
    (this.setup || []).forEach((f) => {
      const e = this.el(cap(f.key));
      this.g[f.key] = f.type === "check" ? e.checked
        : f.type === "select" && isNaN(parseFloat(e.value)) ? e.value
        : parseFloat(e.value);
    });
    if (this.afterSetup) this.afterSetup();
    this.g.phase = "bull";
    this.render();
    this.flashBull();
  },

  flashBull() { this.flash("Ausbullen", this.name(0) + " wirft einen Pfeil auf Bull"); },

  clearTurn() {
    this.pending = []; this.boardCount = 0; this.shown = 0;
    this.drag = null; this.dragFrom = null; this.dragged = false;
  },

  /* Grosse Einblendung ueber der Scheibe. */
  flash(main, sub, ms = UI.flashMs) {
    const el = this.flashEl;
    el.innerHTML = `<b>${main}</b>` + (sub ? `<span>${sub}</span>` : "");
    el.classList.add("show");
    clearTimeout(this._flashT);
    this._flashT = setTimeout(() => el.classList.remove("show"), ms);
  },

  /* Weiter im Spiel: anzeigen, einblenden, Ton. */
  next(main, sub, cue = "turn") {
    this.mark(main, sub, cue);
    this.render();
    this.flash(main, sub);
    play(cue);
  },

  /* Spielende: Schlussmeldung stehen lassen. */
  finish(main, sub) {
    this.g.phase = "done";
    this.mark(main, sub, "win", UI.resultMs);
    this.render();
    this.flash(main, sub, UI.resultMs);
    play("win");
  },

  /* ---------- Einblendungen, die online mitreisen ----------
     Gerechnet wird immer nur auf der Seite, die gerade wirft - und dort lief
     bisher auch die Einblendung. Der Mitspieler sah davon nichts: Er bekam den
     neuen Stand, aber niemand sagte ihm, dass er jetzt dran ist. Wer nicht
     gerade auf die Spielerkarten schaut, wartet dann vor seinem Board.

     Darum haengt sich die Meldung an den naechsten veroeffentlichten Stand. Die
     Kennung sorgt dafuer, dass die andere Seite sie genau einmal zeigt. */
  mark(main, sub, cue, ms) {
    noteCount += 1;
    this._note = { main, sub, cue, ms, id: lobby.myIndex() + "-" + noteCount };
  },

  /* Eine mitgereiste Meldung zeigen. Wird von main.js gerufen, sobald die
     Ansicht steht - vorher gibt es das Element fuer die Einblendung nicht. */
  showNote() {
    const n = this._noteToShow;
    if (!n || !this.flashEl) return;
    this._noteToShow = null;
    this.flash(n.main, n.sub, n.ms || UI.flashMs);
    play(n.cue || "turn");
  },

  /* Sieger aus zwei Werten. mode "high" (mehr gewinnt) oder "low". */
  leader(v, mode = "high") {
    if (Math.abs(v[0] - v[1]) < 1e-9) return null;
    return (mode === "low" ? v[0] < v[1] : v[0] > v[1]) ? 0 : 1;
  },
  /* "Sieger: X" bzw. "Unentschieden" – fuer turnText(). */
  winnerText(v, mode = "high") {
    const w = this.leader(v, mode);
    return w === null ? "Unentschieden" : "Sieger: " + this.name(w);
  },
  /* Zeile "A (Spieler A) vs B (Spieler B)". */
  versus(v, fmt = (x) => x) {
    return `${fmt(v[0])} (${this.name(0)}) vs ${fmt(v[1])} (${this.name(1)})`;
  },

  /* Beim Ausbullen ist genau ein Pfeil erlaubt, sonst UI.dartsPerTurn. */
  maxDarts() {
    if (this.g.phase === "bull") return 1;
    return this.turnDarts ? this.turnDarts() : UI.dartsPerTurn;
  },

  /* ---------- Pfeile vom Board ---------- */
  onState(d) {
    const g = this.g;
    if (!g || g.phase === "setup" || g.phase === "done") return;
    // Online zaehlt nur das Board dessen, der gerade wirft. Ohne das wuerde der
    // eigene Takeout die Aufnahme des Mitspielers beenden.
    if (!this.inControl()) return;
    const max = this.maxDarts();
    const th = (d.throws || []).slice(0, max);
    if (th.length > this.boardCount) {
      // nur die neu erkannten Pfeile uebernehmen – manuelle Korrekturen bleiben erhalten
      th.slice(this.boardCount).forEach((t) => {
        if (this.pending.length < max) this.pending.push(t);
      });
      this.boardCount = th.length;
      this.render();
      const last = th[th.length - 1];
      announceHit(this.board, last);
      if (this.onDart && g.phase === "play") this.onDart(last);
      return;
    }
    this.boardCount = th.length;
    if (th.length === 0 && this.pending.length) {       // Takeout
      if (g.phase === "bull") this.endBull(); else this.endTurn();
    }
  },

  /* Der Knopf "weiter". Mit angebundenem Board beendet ein Takeout die Aufnahme
     von selbst; von Hand gibt es keinen Takeout, also muss dieser Knopf beides
     koennen - sonst steckt jedes Spiel schon beim Ausbullen fest, und genau da
     hat es festgesteckt. */
  endInput() {
    if (!this.g) return;
    if (this.g.phase === "bull") return this.endBull();
    this.endTurn();
  },

  /* Ist gerade etwas abzuschliessen? Ausbullen zaehlt mit. */
  canEnd() {
    const g = this.g;
    if (!g || !this.pending.length || !this.inControl()) return false;
    return g.phase === "play" || g.phase === "bull";
  },

  endTurn() {
    const g = this.g;
    if (!g || g.phase !== "play" || !this.pending.length) return;
    if (!this.inControl()) return;
    const darts = this.pending;
    this.saveUndo(darts);
    this.clearTurn();
    zoomHome(this.board);
    this.onTurnEnd(darts);
  },

  /* ---------- Aufnahme zurueckholen ----------
     Eine Fehlerkennung faellt oft erst auf, wenn die Pfeile schon raus sind und der
     naechste Spieler dransteht. Darum wird vor jeder Wertung der komplette Stand
     kopiert; "Aufnahme zurueck" stellt ihn wieder her und legt die Pfeile zur
     Korrektur zurueck aufs Brett. Weil der ganze Zustand gesichert wird, gilt das
     fuer jeden Spielmodus – auch fuer ausgeloste Ziele, Felder und Rundenzaehler. */
  saveUndo(darts) {
    this.undos.push(clone({ g: this.g, darts }));
    if (this.undos.length > UI.undoSteps) this.undos.shift();
  },

  /* Der Knopf "zurueck" nimmt immer genau einen Schritt zurueck: zuerst die Pfeile
     der laufenden Aufnahme, einen nach dem anderen; liegt keiner mehr, kommt die
     vorige Aufnahme zurueck – deren Pfeile lassen sich dann genauso abraeumen.
     boardCount bleibt stehen, sonst legt das Board den geloeschten Pfeil neu ab. */
  stepBack() {
    if (!this.canStepBack()) return;
    if (this.pending.length) {
      this.pending.pop();
      this.drag = null;
      return this.render();
    }
    this.undo();
  },

  undo() {
    const last = this.undos.pop();
    if (!last) return;
    this.g = last.g;
    this.pending = last.darts;
    this.boardCount = 0;
    this.drag = null;
    zoomHome(this.board);
    this.render();
    const g = this.g;
    this.flash("Aufnahme zurück",
      g.phase === "bull" ? `${this.name(g.bullPlayer)} bullt noch einmal aus`
        : `${this.name(g.thrower)} – Pfeile korrigieren, dann weiter`);
  },

  /* Standardablauf "beide werfen, dann Auswertung" – aktiv, sobald onRound da ist. */
  onTurnEnd(darts) {
    const g = this.g;
    g.turns[g.thrower] = darts;
    const msg = this.onTurn ? this.onTurn(darts) : null;
    if (g.phase === "done") return;                       // schon entschieden
    if (!g.firstDone) {
      g.firstDone = true;
      g.thrower = OTHER(g.starter);
      this.next((msg && msg.main) || this.name(g.thrower) + " ist dran",
        (msg && msg.sub) || "Scheibe ist frei", (msg && msg.cue) || "turn");
      return;
    }
    g.firstDone = false;
    this.onRound(g.turns, msg);   // msg = Rueckgabe von onTurn
  },

  /* ---------- Ausbullen: ein Pfeil je Spieler, dazwischen abnehmen ---------- */
  endBull() {
    const g = this.g;
    if (!this.pending.length || !this.inControl()) return;
    this.saveUndo(this.pending);
    g.bullDarts[g.bullPlayer] = radius(coordsOf(this.pending[0]));
    this.clearTurn();
    zoomHome(this.board);

    if (g.bullPlayer === 0) {
      g.bullPlayer = 1;
      return this.next(this.name(1) + " ausbullen",
        `${this.name(0)}: ${mm(g.bullDarts[0])} vom Bull`);
    }
    const d = g.bullDarts;
    if (Math.abs(d[0] - d[1]) < 1e-9) {
      g.bullDarts = []; g.bullPlayer = 0;
      return this.next("Gleichstand", "Noch einmal ausbullen");
    }
    const starter = d[0] < d[1] ? 0 : 1;
    g.starter = g.thrower = starter;
    g.phase = "play";
    if (this.onStart) this.onStart(starter);
    this.render();
    this.flash(this.name(starter) + " beginnt",
      this.versus(d, mm) + (this.startNote ? " · " + this.startNote() : ""));
    play("turn");
  },

  /* ---------- Von Hand setzen / Korrigieren ----------
     Klick auf eine freie Stelle setzt einen Pfeil, ein vorhandener laesst sich
     ziehen. Das ist nicht nur zum Korrigieren da: wer kein Autodarts-Board hat,
     spielt so eine ganze Partie (Weg "Ohne Board – von Hand" im Board-Fenster).

     Der schmale Rand um die Scheibe zaehlt als Fehlwurf. Das ist derselbe
     Bereich, in den man einen Pfeil auch ziehen kann (siehe onMove), und noetig,
     weil ein Daneben sonst gar nicht einzugeben waere - die Pfeilzahl stimmte
     dann nicht, und davon haengen Schnitt, Golf-Strafen und anderes ab. */
  MISS_EDGE: 0.1,               // wie weit neben der Scheibe noch "daneben" ist
  DRAG_MIN: 0.02,               // ab hier ist es ein Ziehen und kein Tippen
  at(ev) { return boardCoords(this.board, ev); },

  place(i, c) {
    const keep = this.pending[i] && this.pending[i]._shape;   // Form beim Ziehen behalten
    this.pending[i] = { segment: segmentAt(c.x, c.y), coords: c, manual: true, _shape: keep };
  },

  onDown(ev) {
    const g = this.g;
    if (!g || g.phase === "setup" || g.phase === "done") return;
    // Online nur in der eigenen Aufnahme. Ohne das setzte man dem Mitspieler
    // Pfeile ins Brett - auf dem eigenen Schirm, bis der naechste Stand von
    // drueben alles wieder ueberschreibt. Das sieht nach einem Fehler aus.
    if (!this.inControl()) return;
    const c = this.at(ev);
    const near = this.pending.findIndex((t) => radius({
      x: (coordsOf(t).x || 0) - c.x, y: (coordsOf(t).y || 0) - c.y }) < UI.grabRadius);
    if (near >= 0) {
      // Noch nicht entschieden: Tippen oder Ziehen? Wer einen liegenden Pfeil
      // anfasst und ihn bewegt, korrigiert - wer nur tippt, will einen zweiten
      // Pfeil ins selbe Feld. Von Hand ist genau das der Normalfall (dreimal
      // T20), und vorher fiel jeder zweite Klick im Fangradius unter den Tisch.
      this.drag = near;
      this.dragFrom = c;
      this.dragged = false;
      this.board.setPointerCapture(ev.pointerId);
      ev.preventDefault();
      return;
    }
    this.addDart(c);
  },

  /* Einen Pfeil ans Ende der laufenden Aufnahme setzen. */
  addDart(c) {
    const g = this.g;
    // Weit daneben ist ein Vertipper, kein Fehlwurf - der soll keinen Pfeil kosten.
    if (this.pending.length >= this.maxDarts() || radius(c) > R.dOut + this.MISS_EDGE) return;
    const i = this.pending.length;
    this.place(i, c);
    this.render();
    // Dieselbe Rueckmeldung wie bei einem erkannten Pfeil: Ton, Zoom auf den
    // Treffer und die Zwischenmeldungen des Modus ("BUST", "Gesperrt", ...).
    // Ohne das fuehlt sich das Spiel von Hand halb tot an.
    const t = this.pending[i];
    announceHit(this.board, t);
    if (this.onDart && g.phase === "play") this.onDart(t);
  },

  onMove(ev) {
    if (this.drag === null || !this.inControl()) return;
    const c = this.at(ev);
    if (radius(c) > R.dOut + this.MISS_EDGE) return;
    // Ein Wackeln von ein paar Pixeln ist noch kein Ziehen.
    if (!this.dragged) {
      const d = this.dragFrom || c;
      if (radius({ x: c.x - d.x, y: c.y - d.y }) < this.DRAG_MIN) return;
      this.dragged = true;
    }
    this.place(this.drag, c);
    this.render();
  },

  onUp(ev) {
    if (this.drag === null) return;
    try { this.board.releasePointerCapture(ev.pointerId); } catch (e) {}
    const tap = !this.dragged && this.dragFrom;
    this.drag = null;
    this.dragged = false;
    const from = this.dragFrom;
    this.dragFrom = null;
    if (tap) return this.addDart(from);      // nur getippt: ein weiterer Pfeil
    this.render();
  },

  /* ---------- Anzeige ---------- */
  isBull() { return this.g.phase === "bull" || this.g.phase === "setup"; },
  markerFill() { return undefined; },              // undefined = weiss

  drawPending(layer) {
    this.pending.forEach((t, i) => {
      const m = hitMarker(coordsOf(t), i + 1, this.markerFill());
      if (this.drag === i) {
        const c = m.querySelector("circle");
        c.setAttribute("stroke", "#ffffff");
        c.setAttribute("stroke-width", "0.03");
      }
      layer.appendChild(m);
    });
  },

  /* Ein Wurf-Feld bauen. */
  dartBox(main, sub, cls = "") {
    return `<div class="dartbox ${cls}"><b>${main}</b><span>${sub || "&nbsp;"}</span></div>`;
  },
  emptyBox() { return this.dartBox("–", "", "empty"); },

  /* Wurf-Felder waehrend des Spiels: das Spiel liefert nur box(t, i). */
  dartBoxes() {
    return Array.from({ length: this.maxDarts() }, (_, i) => {
      const t = this.pending[i];
      if (!t) return this.emptyBox();
      const b = (this.box && this.box(t, i)) || { main: nameOf(t) };
      return this.dartBox(b.main, b.sub ?? nameOf(t), b.cls || "");
    }).join("");
  },

  /* Wurf-Felder waehrend des Ausbullens: Abstand zum Bull je Spieler. */
  bullBoxes() {
    const g = this.g;
    return [0, 1].map((p) => {
      const live = (p === g.bullPlayer && this.pending.length)
        ? radius(coordsOf(this.pending[0])) : g.bullDarts[p];
      const none = live === undefined;
      return this.dartBox(none ? "–" : (live * MM).toFixed(1),
        this.name(p) + (none ? "" : " · mm"), none ? "empty" : "");
    }).join("");
  },

  render() {
    const g = this.g;
    if (!g) return;
    const layer = this.board.hitLayer;
    layer.innerHTML = "";
    const bull = this.isBull();

    // Das Setup-Panel: als Gast stehen dort keine Felder, sondern der Satz,
    // worauf man wartet. Gesperrte Felder waeren zwar ehrlicher, aber man
    // sucht dann trotzdem, was man denn nun anklicken soll.
    const darfStellen = this.mayConfigure();
    const setup = this.el("Setup");
    if (setup) {
      setup.classList.toggle("show", g.phase === "setup");
      setup.classList.toggle("waiting", !darfStellen);
    }

    if (!bull && this.paint) this.paint(layer);
    this.drawPending(layer);
    if (this.board._k) scaleOverlay(this.board, this.board._k);

    this.el("Phase").textContent = g.phase === "setup" ? this.title
      : bull ? "Ausbullen" : this.phaseText();
    this.el("Turn").textContent = g.phase === "setup" ? "Einstellungen"
      : bull ? `${this.name(g.bullPlayer)} wirft einen Pfeil auf Bull`
      : this.turnText();
    this.el("Turn").style.color = (g.phase === "done" || g.phase === "setup")
      ? "" : this.col(bull ? g.bullPlayer : g.thrower);
    // Von Hand gespielt steht hier, was zu tun ist - solange noch kein Pfeil
    // liegt. Danach ist es offensichtlich und der Hinweis nur noch im Weg.
    if (link.isManual() && this.inControl() && !this.pending.length
        && (g.phase === "play" || g.phase === "bull")) {
      this.el("Turn").insertAdjacentHTML("beforeend",
        ` <span class="byHand">· Pfeile auf die Scheibe klicken</span>`);
    }

    // Gesperrt statt stillschweigend wirkungslos: man soll sehen, dass man
    // gerade nicht dran ist, und nicht erst durch Druecken merken, dass nichts
    // passiert.
    const meins = this.inControl();
    const end = this.el("End");
    end.disabled = !this.canEnd();
    end.title = g.phase === "bull"
      ? "Bull-Wurf bestätigen – dann ist der andere dran"
      : "Aufnahme abschließen – der nächste Spieler ist dran";
    this.el("Undo").disabled = !this.canStepBack();
    this.el("New").disabled = !darfStellen;
    (this.buttons || []).forEach((b) => { this.el(cap(b.key)).disabled = !darfStellen; });

    // "Warte auf Host" am Ende der Knopfzeile. Nur beim Spielende – waehrend
    // des Setups steht es schon gross im Panel ueber der Scheibe.
    const wait = this.el("Wait");
    if (wait) wait.classList.toggle("hidden", darfStellen || g.phase !== "done");

    [0, 1].forEach((p) => {
      this.el("Name" + p).textContent = this.name(p);
      this.el("Card" + p).classList.toggle("active", g.phase === "play" && p === g.thrower);
      const vals = this.stat(p) || {};
      (this.stats || []).forEach((s) => {
        const e = $(statId(this.id, s.key, p));
        if (!e) return;
        const v = vals[s.key];
        const text = v ?? "–";
        if (s.kind === "nums") e.innerHTML = v ?? "";
        else {
          // Geaenderte Zahlen kurz aufpoppen lassen – nur die grossen, sonst zappelt alles.
          if (s.kind !== "small" && e.textContent !== String(text)) bump(e);
          e.textContent = text;
        }
        if (s.color) e.style.color = (vals[s.key + "Color"] || "");
      });
    });
    if (this.side) this.el("Side").innerHTML = this.sideHtml ? this.sideHtml() : "";

    this.publish();          // nach jeder Aenderung: Stand an den Mitspieler

    const row = this.el("Darts");
    row.innerHTML = bull ? this.bullBoxes() : this.dartBoxes();
    // Ist ein Pfeil dazugekommen, huepft sein Feld einmal – nicht bei jedem Neuzeichnen.
    const n = this.pending.length;
    if (!bull && n > (this.shown || 0) && row.children[n - 1]) bump(row.children[n - 1], "pop");
    this.shown = n;

    if (this.afterRender) this.afterRender();
  },

  /* Kleine Helfer fuer die Spiele. */
  li(p, html) { return `<li><b style="color:${this.col(p)}">${esc(this.name(p))}</b>: ${html}</li>`; },
  hits(darts) { return darts.map(nameOf).join(" "); },
};

/* Ein Spiel bauen: Basis + eigene Regeln. */
export function defineGame(spec) { return Object.assign(Object.create(GameBase), spec); }
