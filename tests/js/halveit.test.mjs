import { test } from "node:test";
import assert from "node:assert/strict";
import { start, visit } from "./harness.mjs";

const { games } = await import("../../static/games/index.js");
const halveit = games.find((g) => g.id === "halveit");

test("hits on the target count with their points", () => {
  const game = start(halveit, { players: 1 });       // round 1: the 15
  visit(game, "T15", "S15", "S20");
  assert.equal(game.g.score[0], 40 + 45 + 15);
  assert.equal(game.g.round, 2);
});

test("no hit on the target halves the score, rounded up", () => {
  const game = start(halveit, { players: 1 });
  game.g.score[0] = 41;
  visit(game, "S20", "S20", "MISS");
  assert.equal(game.g.score[0], 21);
});

test("'any double' does not take the bullseye", () => {
  const game = start(halveit, { players: 1 });
  game.g.round = 3;
  visit(game, "DB");
  assert.equal(game.g.score[0], 20, "halved");
});

test("after the bull round the highest score wins", () => {
  const game = start(halveit, { players: 2 });
  game.g.round = 9;
  visit(game, "DB");             // A: 40 + 50
  visit(game, "MISS");           // B: halved to 20
  assert.equal(game.g.phase, "done");
  assert.match(game.g.result.main, /wins/);
  assert.deepEqual(game.g.score, [90, 20]);
});
