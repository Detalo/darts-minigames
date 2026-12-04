/* 501: the rules everybody knows by heart - and notices first when they break. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { start, visit, visits } from "./harness.mjs";

const { games } = await import("../../static/games/index.js");
const x01 = games.find((g) => g.id === "x01");

/* A game where player A is on `rest` and throws next. */
function at(rest, setup = {}) {
  const game = start(x01, { players: 2, setup });
  game.g.score[0] = rest;
  game.g.turnStart = rest;
  return game;
}

test("a visit is taken off and the turn passes", () => {
  const game = start(x01, { players: 2 });
  visit(game, "T20", "T20", "T20");
  assert.deepEqual(game.g.score, [321, 501]);
  assert.equal(game.g.thrower, 1);
  assert.equal(game.g.turnStart, 501, "turnStart is the next player's score");
});

test("the bull-off decides who starts", () => {
  const game = start(x01, { players: 3, order: [2, 0, 1] });
  assert.equal(game.g.thrower, 2);
  visit(game, "S1", "S1", "S1");
  assert.equal(game.g.thrower, 0);
  visit(game, "S1", "S1", "S1");
  assert.equal(game.g.thrower, 1);
});

test("too many points is a bust: the score stays", () => {
  const game = at(40);
  visit(game, "T20");
  assert.equal(game.g.score[0], 40);
  assert.equal(game.g.log[0].bust, true);
  assert.equal(game.g.thrower, 1);
});

test("the darts after a bust do not count", () => {
  const game = at(50);
  visit(game, "S20", "T20", "S10");      // 30 left, then bust - the S10 would have reached 20
  assert.equal(game.g.score[0], 50);
});

test("Double-Out: a rest of 1 is a bust", () => {
  const game = at(21);
  visit(game, "S20");
  assert.equal(game.g.score[0], 21);
});

test("Double-Out: zero on a single is a bust", () => {
  const game = at(20);
  visit(game, "S20");
  assert.equal(game.g.score[0], 20);
  assert.equal(game.g.phase, "play");
});

test("Double-Out: zero on a double wins the leg", () => {
  const game = at(40);
  visit(game, "D20");
  assert.equal(game.g.score[0], 0);
  assert.equal(game.g.phase, "done");
  assert.equal(game.g.finished[0], 0);
  assert.deepEqual(game.g.legs, [1, 0]);
});

test("Double-Out: the bullseye counts as a double", () => {
  const game = at(50);
  visit(game, "DB");
  assert.equal(game.g.phase, "done");
});

test("the darts after the checkout are not counted", () => {
  const game = at(32);
  visit(game, "D16", "T20", "T20");
  assert.equal(game.g.darts[0], 1);
});

test("without Double-Out a single finishes and a rest of 1 is fine", () => {
  const game = at(21, { doubleOut: false });
  visit(game, "S20");
  assert.equal(game.g.score[0], 1);
  visit(game, "S1", "S1", "S1");          // player B
  visit(game, "S1");
  assert.equal(game.g.phase, "done");
});

test("with three players the others play on for the places", () => {
  const game = start(x01, { players: 3, setup: { doubleOut: false } });
  game.g.score = [20, 20, 20];
  game.g.turnStart = 20;
  visit(game, "S20");                     // A out, first place
  assert.equal(game.g.phase, "play");
  assert.equal(game.g.place[0], 1);
  assert.equal(game.g.thrower, 1);
  visit(game, "S20");                     // B out, second place - C is last
  assert.equal(game.g.phase, "done");
  assert.deepEqual(game.g.finished, [0, 1, 2]);
  assert.equal(game.g.legLoser, 2);
});

test("the next leg starts with the last player and everyone back on 501", () => {
  const game = at(40);
  visit(game, "D20");
  game.nextLeg();
  assert.equal(game.g.phase, "play");
  assert.equal(game.g.thrower, 1);
  assert.deepEqual(game.g.score, [501, 501]);
  assert.deepEqual(game.g.legs, [1, 0], "the legs are kept");
});

test("undo brings the last visit back", () => {
  const game = start(x01, { players: 2 });
  visits(game, ["T20", "T20", "T20"], ["S5", "S5", "S5"]);
  game.undo();
  assert.deepEqual(game.g.score, [321, 501]);
  assert.equal(game.g.thrower, 1);
  assert.equal(game.pending.length, 3, "the darts are back on the board to fix");
});
