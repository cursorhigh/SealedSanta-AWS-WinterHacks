import test from "node:test";
import assert from "node:assert/strict";
import { buildPreferencesPayload, selectedExclusionSubs } from "./preferences";

test("selectedExclusionSubs keeps only current other members in roster order", () => {
  const others = [{ sub: "b" }, { sub: "c" }, { sub: "d" }];
  assert.deepEqual(selectedExclusionSubs(others, ["d", "unknown", "b"]), ["b", "d"]);
  assert.deepEqual(selectedExclusionSubs([], ["b"]), []);
});

test("buildPreferencesPayload deduplicates and sorts exclusions without trimming the wishlist", () => {
  const payload = buildPreferencesPayload("  Books\nand tea  ", ["c", "a", "c"]);
  assert.deepEqual(payload, {
    wishlist: "  Books\nand tea  ",
    exclusions: ["a", "c"],
  });
});
