/* The browser derives its lobby ID the same way the server does
   (id_of() in server.py) - if the two ever disagree, nobody's own
   messages are recognised as their own any more. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { sha256, idOf } from "../../static/core/sha256.js";

const hex = (u8) => Buffer.from(u8).toString("hex");

test("sha256 matches Node's on edge lengths around the padding", () => {
  for (const n of [0, 1, 3, 55, 56, 63, 64, 65, 119, 120, 1000]) {
    const s = "x".repeat(n);
    assert.equal(hex(sha256(new TextEncoder().encode(s))), createHash("sha256").update(s).digest("hex"), `length ${n}`);
  }
  assert.equal(hex(sha256(new TextEncoder().encode("abc"))),
    "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
});

test("the lobby ID is the server's", () => {
  // Same value as test_id_matches_the_browser in tests/test_server.py.
  assert.equal(idOf("TESTKEY23456789ABCDEFGHJK"), "STHDTGAAK6XC");
  assert.match(idOf("AAAAAAAAAAAAAAAAAAAAAAAA"), /^[A-HJ-NP-Z2-9]{12}$/);
});
