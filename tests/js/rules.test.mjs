/* Rule tests for the game modes - run with: node --test "tests/js/*.test.mjs"

   The games are plain objects with their rules; only drawing needs a browser.
   So the DOM is replaced by a stand-in that swallows every call, and the
   tests drive the rules directly: start a match, put darts into pending,
   end the visit, look at g. */
import { test } from "node:test";
import assert from "node:assert/strict";

const store = { "darts.count": "4", name0: "<img src=x onerror=alert(1)>" };
globalThis.localStorage = {
  getItem: (k) => (k in store ? store[k] : null),
  setItem: (k, v) => { store[k] = String(v); },
  removeItem: (k) => { delete store[k]; },
};
// Anything you touch on it is again a stand-in; calling it returns one too.
const fake = () => new Proxy(function () {}, {
  get: (t, k) => (k === Symbol.toPrimitive ? () => "" : k === "length" ? 0 : fake()),
  apply: () => fake(),
  set: () => true,
});
globalThis.document = fake();
globalThis.window = globalThis;
globalThis.requestAnimationFrame = () => 0;
globalThis.location = { origin: "http://localhost", search: "", hash: "", href: "http://localhost/" };
globalThis.fetch = async () => ({ ok: false, json: async () => ({}), text: async () => "" });

const { byId } = await import("../../static/games/index.js");
const { rnd, shuffle } = await import("../../static/core/game.js");
const { playerName } = await import("../../static/core/players.js");
const { ORDER, R, segmentAt } = await import("../../static/core/board.js");
const { GAME, UI } = await import("../../static/config.js");
const { esc } = await import("../../static/core/dom.js");

/* A dart in a named bed: "T20", "D16", "S5", "SB" (25), "DB" (bullseye), "OUT". */
function dart(name) {
  let c;
  if (name === "OUT") c = { x: 0, y: R.dOut + 0.05 };
  else if (name === "DB") c = { x: 0, y: 0 };
  else if (name === "SB") c = { x: 0, y: (R.bull + R.obull) / 2 };
  else {
    const m = name[0], n = Number(name.slice(1));
    const r = m === "T" ? (R.tIn + R.tOut) / 2 : m === "D" ? (R.dIn + R.dOut) / 2 : (R.tOut + R.dIn) / 2;
    const a = (ORDER.indexOf(n) * 18 * Math.PI) / 180;     // 0 = top, clockwise, y up
    c = { x: r * Math.sin(a), y: r * Math.cos(a) };
  }
  return { segment: segmentAt(c.x, c.y), coords: c };
}

/* Start a match with n players, straight into play, seat 0 throwing. */
function start(id, n, setup = {}) {
  const game = byId[id];
  game.board = fake();
  game.flashEl = fake();
  game.g = null;
  game.newGame();
  const g = game.g, cfg = GAME[id] || {};
  Object.assign(g, { n, order: [...Array(n).keys()], turns: [...Array(n)].map(() => []),
    thrown: [], tally: [...Array(n)].map(() => ({ d: 0, pts: 0, on: 0 })) });
  Object.assign(g, cfg, game.newState ? game.newState(cfg) : {}, setup);
  if (game.afterSetup) game.afterSetup();
  g.phase = "play";
  g.starter = g.thrower = 0;
  if (game.onStart) game.onStart(0);
  game.undos = [];
  game.clearTurn();
  return game;
}

function visit(game, ...names) {
  game.pending = names.map(dart);
  game.endTurn();
}

test("the dart helper hits the bed it names", () => {
  for (const nm of ["T20", "D16", "S5", "DB"]) assert.equal(dart(nm).segment.name, nm.replace(/^S/, "S"));
  assert.equal(dart("SB").segment.number, 25);
  assert.equal(dart("OUT").segment.multiplier, 0);
});

test("player names never carry markup", () => {
  const nm = playerName(0);
  assert.ok(!/[<>"'&]/.test(nm), nm);
  assert.equal(esc(`<a href='x'>&`), "&lt;a href=&#39;x&#39;&gt;&amp;");
});

test("rnd is repeatable and in [0, 1); shuffle keeps every element", () => {
  assert.equal(rnd(3, 7), rnd(3, 7));
  for (let i = 0; i < 200; i++) { const v = rnd(i, i * 3); assert.ok(v >= 0 && v < 1); }
  const a = [1, 2, 3, 4, 5, 6, 7, 8];
  assert.deepEqual(shuffle(a).sort(), a);
  assert.deepEqual(a, [1, 2, 3, 4, 5, 6, 7, 8]);        // original untouched
});

test("Bomb, Block Party and Quiz always take three darts", () => {
  const before = UI.dartsPerTurn;
  UI.dartsPerTurn = 2;
  try {
    for (const id of ["bomb", "blockparty", "quiz"]) assert.equal(start(id, 2).maxDarts(), 3, id);
    assert.equal(start("x01", 2).maxDarts(), 2);
  } finally { UI.dartsPerTurn = before; }
});

test("two darts reported at once both get onDart (Bomb stamps both)", () => {
  const game = start("bomb", 2);
  game.onState({ throws: [dart("S1"), dart("S2")] });
  assert.equal(game.pending.length, 2);
  assert.ok(game.pending.every((t) => t._shape && t._shape.at), "every dart has its landing time");
});

test("Quiz: no undo once the question is up", () => {
  const game = start("quiz", 2);
  visit(game, "S1", "S2", "S3");
  assert.ok(game.g.quiz, "a question is open");
  assert.equal(game.canStepBack(), false);
});

test("Tug of War with three: B's points count double", () => {
  const game = start("tugofwar", 3, { goal: 400, rounds: 5 });
  visit(game, "S20");                 // A pulls 20 to the left
  visit(game, "S20");                 // B pulls 20, worth 40, to the right
  assert.equal(game.g.pos, 20);
});

test("Test Match: whoever takes the last wicket does not throw twice in a row", () => {
  const game = start("testmatch", 2, { wickets: 3 });
  visit(game, "S1");                  // A bats, no runs
  assert.equal(game.g.thrower, 1);
  visit(game, "DB", "SB");            // B bowls: 2 + 1 wickets = all out
  assert.equal(game.g.inn, 2);
  assert.equal(game.g.bat, 1);        // B bats now ...
  assert.equal(game.g.thrower, 0);    // ... but A throws next (bowling)
});

test("Around the Clock: darts after the win do not count", () => {
  const game = start("clock", 2);
  game.g.at[0] = game.last();          // only the last target left
  const target = game.last() === 25 ? "SB" : "S" + game.last();
  visit(game, target, "S1", "S2");
  assert.equal(game.g.phase, "done");
  assert.equal(game.g.darts[0], 1);
});

test("x01: a bust is announced again after taking the dart back", () => {
  const game = start("x01", 2, { start: 501, doubleOut: true });
  game.g.score[0] = game.g.turnStart = 10;
  game.pending = [dart("T20")];
  game.onDart(game.pending[0]);
  assert.equal(game.g.said, "bust");
  game.stepBack();
  assert.equal(game.g.said, "");
});

test("Bomb: the last one standing wins at once", () => {
  const game = start("bomb", 2, { lives: 1, rounds: 8 });
  visit(game, "OUT", "OUT", "OUT");   // A loses the only life
  assert.equal(game.g.phase, "done");
  assert.match(game.g.result.main, /wins$/);
  assert.ok(game.g.result.main.startsWith(game.name(1)));
});

test("a solo game ends with 'Game over', not 'X wins'", () => {
  const game = start("x01", 1, { start: 301, doubleOut: false });
  game.finish(game.name(0) + " wins", "");
  assert.equal(game.g.result.main, "Game over");
});

test("game logs are capped", () => {
  const game = start("x01", 2, { start: 501, doubleOut: true });
  game.g.log = Array.from({ length: UI.logKeep + 25 }, (_, i) => ({ p: 0, hit: "", sum: i }));
  game.render();
  assert.equal(game.g.log.length, UI.logKeep);
});

test("Tower commits what the preview showed", () => {
  const game = start("tower", 1);
  game.pending = [dart("S1"), dart("S2"), dart("S3")];
  const shown = game.live();
  const darts = game.pending;
  game.clearTurn();
  assert.equal(game.preview(darts), shown);
});
