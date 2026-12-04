/* Every game, every allowed number of players: play it with random darts
   until it ends, and check what every game must hold to.

   - no exception anywhere in the rules
   - the state survives JSON (online it travels as JSON - a function, a Map or
     a cycle in this.g would break the lobby without anyone noticing)
   - the thrower is always a seat of this match
   - the game comes to an end */
import { test } from "node:test";
import assert from "node:assert/strict";
import { start, visit, dart } from "./harness.mjs";
import { BOARD } from "../../static/config.js";

const { games } = await import("../../static/games/index.js");

/* Reproducible randomness, for the darts and for the games themselves. */
function seeded(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const BEDS = ["T", "D", "S", "s"];
function randomDart(rnd) {
  const x = rnd();
  if (x < 0.04) return dart("DB");
  if (x < 0.1) return dart("SB");
  if (x < 0.16) return dart("MISS");
  const bed = BEDS[Math.floor(rnd() * BEDS.length)];
  return dart(bed + BOARD.order[Math.floor(rnd() * 20)]);
}

const MAX_VISITS = 1500;
const SEEDS = [1, 2, 3];

/* Not run here at all. */
const SKIP = {
  paint: "counts painted pixels on a canvas - there is none in Node",
};

/* Run, but not expected to end with random darts - for the reason given.
   They still have to get through 1500 visits without an error. */
const NO_END = {
  quiz: () => "every question waits for a click on an answer",
  zombies: () => "runs on the clock, not on visits",
  horserace: (n) => n >= 3 && "random darts hit other horses' numbers more often than your own",
  lockout: (n) => n >= 4 && "random darts rarely hit the one double that is left",
  callshot: (n) => n >= 4 && "four players share the beds - random darts take very long",
};

for (const spec of games) {
  const [lo, hi] = spec.players || [1, 4];
  for (let n = lo; n <= hi; n++) {
    const endless = NO_END[spec.id] && NO_END[spec.id](n);
    test(`${spec.id} with ${n} player${n > 1 ? "s" : ""}`, { skip: SKIP[spec.id] }, () => {
      const real = Math.random;
      try {
        for (const seed of SEEDS) {
          const rnd = seeded(seed * 100 + n);
          Math.random = rnd;
          const game = start(spec, { players: n });
          let i = 0;
          for (; i < MAX_VISITS && game.g.phase === "play"; i++) {
            const k = game.maxDarts();
            visit(game, ...Array.from({ length: k }, () => randomDart(rnd)));
            assert.ok(Number.isInteger(game.g.thrower) && game.g.thrower >= 0 && game.g.thrower < n,
              `thrower ${game.g.thrower} after visit ${i + 1}`);
          }
          assert.deepEqual(JSON.parse(JSON.stringify(game.g)), game.g, "state does not survive JSON");
          if (endless) continue;
          assert.equal(game.g.phase, "done", `not finished after ${i} visits (seed ${seed})`);
          assert.ok(game.g.result && game.g.result.main, "no final message");
        }
      } finally {
        Math.random = real;
      }
    });
  }
}
