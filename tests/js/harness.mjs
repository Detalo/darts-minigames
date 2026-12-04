/* Test helpers: run a game mode's real rules without a page.

     const g = start(x01, { players: 2 });   // bull-off decided, player A throws
     visit(g, "T20", "T20", "T20");          // one visit, as if "Next" was pressed
     g.g.score                               // the game state

   Only the drawing is switched off (render, overlay, sending online). Everything
   else - turn order, scoring, bull-off, undo - is the code that runs in the browser. */
import { stub } from "./dom-stub.mjs";
import { BOARD } from "../../static/config.js";
import { segmentAt } from "../../static/core/board.js";

const R = BOARD.r;
const ORDER = BOARD.order;

/* A dart in the middle of the named bed, in the shape the board sends.
     T20 D16 S5 (big single) s5 (small single, near the bull)
     SB (25) DB (bull) MISS (off the board) */
export function dart(name) {
  let r, num = 20;
  const m = /^([TDSs])(\d+)$/.exec(name);
  if (name === "DB") r = 0;
  else if (name === "SB") r = (R.bull + R.obull) / 2;
  else if (name === "MISS") r = 1.08;
  else if (m) {
    num = Number(m[2]);
    if (!ORDER.includes(num)) throw new Error("no such number: " + name);
    r = { T: (R.tIn + R.tOut) / 2, D: (R.dIn + R.dOut) / 2,
          S: (R.tOut + R.dIn) / 2, s: (R.obull + R.tIn) / 2 }[m[1]];
  } else throw new Error("unknown dart: " + name);
  const deg = (ORDER.indexOf(num) * 18 * Math.PI) / 180;
  const coords = { x: r * Math.sin(deg), y: r * Math.cos(deg) };
  const segment = segmentAt(coords.x, coords.y);
  return { segment, coords };
}

/* Value a setup field gets, the way startGame() reads it from the form. */
function setupValue(f, v) {
  if (f.type === "check") return !!v;
  if (f.type === "select" && isNaN(parseFloat(v))) return v;
  return parseFloat(v);
}

/* A fresh game, ready to throw.
     players   number of players
     setup     values for the setup fields ({ doubleOut: false })
     order     who starts: the bull-off is thrown so that this is the order */
export function start(spec, { players = 2, setup = {}, order } = {}) {
  const game = Object.create(spec);
  game.render = () => {};
  game.flash = () => {};
  game.publish = () => {};
  game.board = null;
  game.el = () => stub();         // the game's own elements: present, but nowhere
  game.newGame(players);
  const g = game.g;
  if (g.phase === "setup") {
    (spec.setup || []).forEach((f) => {
      const v = f.key in setup ? setup[f.key] : f.key in g ? g[f.key] : f.def;
      if (v !== undefined) g[f.key] = setupValue(f, v);
    });
    if (game.afterSetup) game.afterSetup();
    game.beginBull();
  }
  if (game.g.phase === "bull") bullOff(game, order || game.seats());
  return game;
}

/* Throw the bull-off so the players end up in the given order. */
export function bullOff(game, order) {
  const dist = {};
  order.forEach((p, i) => { dist[p] = 0.01 + i * 0.02; });
  game.seats().forEach((p) => {
    const r = dist[p];
    game.pending = [{ segment: segmentAt(0, r), coords: { x: 0, y: r } }];
    game.endInput();
  });
}

/* One visit: the darts land, then "Next". Names or dart objects. */
export function visit(game, ...darts) {
  game.pending = darts.map((d) => (typeof d === "string" ? dart(d) : d));
  if (game.onDart && game.g.phase === "play") game.pending.forEach((d) => game.onDart(d));
  game.endInput();
  return game;
}

/* Several visits in a row: visits(game, ["T20","T20","T20"], ["S1","S1","S1"]) */
export function visits(game, ...list) {
  list.forEach((v) => visit(game, ...v));
  return game;
}
