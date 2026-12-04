/* What every game inherits from core/game.js. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { start, visit, dart } from "./harness.mjs";
import { scoreOf, segmentAt } from "../../static/core/board.js";

const { games } = await import("../../static/games/index.js");
const x01 = games.find((g) => g.id === "x01");

test("the test darts land where their name says", () => {
  for (const [name, score] of [["T20", 60], ["D16", 32], ["S5", 5], ["s5", 5], ["SB", 25], ["DB", 50], ["MISS", 0], ["T19", 57]]) {
    assert.equal(scoreOf(dart(name)), score, name);
  }
  assert.equal(segmentAt(0, 0).name, "DB");
});

test("after() skips players who are out and wraps round", () => {
  const game = start(x01, { players: 4 });
  assert.equal(game.after(3), 0);
  game.g.place = [null, 1, null, null];
  assert.equal(game.after(0), 2);
});

test("leader() gives null on a tie at the top", () => {
  const game = start(x01, { players: 3 });
  assert.equal(game.leader([5, 9, 9]), null);
  assert.equal(game.leader([5, 9, 7]), 1);
  assert.equal(game.leader([5, 9, 7], "low"), 0);
});

test("a tie in the bull-off is thrown again", () => {
  const game = Object.getPrototypeOf(start(x01, { players: 2 }));   // the spec
  const fresh = start(game, { players: 2 });
  fresh.g.phase = "bull"; fresh.g.bullDarts = []; fresh.g.bullPlayer = 0;
  fresh.pending = [dart("DB")]; fresh.endInput();
  fresh.pending = [dart("DB")]; fresh.endInput();
  assert.equal(fresh.g.phase, "bull");
  assert.equal(fresh.g.bullPlayer, 0);
});

test("the tally counts darts, points and hits for the statistics", () => {
  const game = start(x01, { players: 2 });
  visit(game, "T20", "MISS", "S5");
  assert.deepEqual(game.g.tally[0], { d: 3, pts: 65, on: 2, hi: 65 });
});

test("an empty visit does nothing", () => {
  const game = start(x01, { players: 2 });
  visit(game);
  assert.equal(game.g.thrower, 0);
});

test("the overlay shows names as text, not as HTML", () => {
  const game = start(x01, { players: 2 });
  const el = { innerHTML: "", classList: { add() {}, remove() {} } };
  game.flashEl = el;
  x01.flash.call(game, "<s>Tim</s> to throw", 'Ann: "60" & more', 1);
  assert.equal(el.innerHTML, "<b>&lt;s&gt;Tim&lt;/s&gt; to throw</b><span>Ann: &quot;60&quot; &amp; more</span>");
});
