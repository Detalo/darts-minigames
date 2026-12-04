/* Online: who may move the match on. See senderMayDrive() in core/game.js. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { start, visit } from "./harness.mjs";
import { senderMayDrive } from "../../static/core/game.js";

const { games } = await import("../../static/games/index.js");
const x01 = games.find((g) => g.id === "x01");

const HOST = "HOST", GUEST = "GUEST", OTHER = "OTHER";
const owners = (list) => (p) => list[p];
const clone = (o) => JSON.parse(JSON.stringify(o));

test("the host may always send", () => {
  for (const phase of ["setup", "bull", "play", "done"]) {
    assert.ok(senderMayDrive({ phase, thrower: 1, bullPlayer: 1 }, HOST, owners([HOST, GUEST]), HOST), phase);
  }
});

test("a guest only while their seat is throwing", () => {
  const own = owners([HOST, GUEST]);
  assert.ok(senderMayDrive({ phase: "play", thrower: 1 }, GUEST, own, HOST));
  assert.ok(!senderMayDrive({ phase: "play", thrower: 0 }, GUEST, own, HOST));
  assert.ok(senderMayDrive({ phase: "bull", bullPlayer: 1, thrower: 0 }, GUEST, own, HOST), "bull-off counts who bulls");
  assert.ok(!senderMayDrive({ phase: "bull", bullPlayer: 0, thrower: 1 }, GUEST, own, HOST));
});

test("settings, a fresh game and a finished game belong to the host", () => {
  const own = owners([HOST, GUEST]);
  for (const phase of ["setup", "done"]) assert.ok(!senderMayDrive({ phase, thrower: 1 }, GUEST, own, HOST), phase);
  assert.ok(!senderMayDrive(null, GUEST, own, HOST), "no state of ours yet");
});

test("someone without a seat is refused, and so is a message without a sender", () => {
  const own = owners([HOST, GUEST]);
  assert.ok(!senderMayDrive({ phase: "play", thrower: 1 }, OTHER, own, HOST));
  assert.ok(!senderMayDrive({ phase: "play", thrower: 1 }, "", own, HOST));
});

test("before the first seat assignment everything is taken, as before", () => {
  assert.ok(senderMayDrive(null, OTHER, owners([]), ""));
});

test("a whole leg over two browsers: every state passes, a stale one does not", () => {
  // The host has seat A, the guest seat B. Each side keeps its own copy of g;
  // a state only replaces it if the check lets it through.
  const own = owners([HOST, GUEST]);
  const game = start(x01, { players: 2, setup: { doubleOut: false }, order: [0, 1] });
  let mine = clone(game.g);                 // what the host has
  const passes = (from) => senderMayDrive(mine, from, own, HOST);

  // A guest state from the start of the leg, kept by a tab that fell behind.
  const stale = clone(game.g);
  stale.thrower = 1;

  let rejected = 0;
  for (let i = 0; i < 40 && game.g.phase === "play"; i++) {
    const sender = own(game.g.thrower);     // whoever throws calculates and sends
    visit(game, "T20", "T20", "T20");
    if (sender === GUEST) {
      assert.ok(passes(GUEST), `visit ${i + 1}: the guest's state must pass`);
      mine = clone(game.g);
    } else {
      mine = clone(game.g);                 // the host's own visit
    }
    // The stale tab tries to push its old state while it is not its turn.
    if (mine.phase === "play" && own(mine.thrower) !== GUEST && !passes(GUEST)) rejected++;
  }
  assert.ok(rejected > 0, "the stale state was refused at least once");
  assert.notDeepEqual(mine, stale);
});
