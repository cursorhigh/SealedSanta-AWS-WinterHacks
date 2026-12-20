import test from "node:test";
import assert from "node:assert/strict";
import {
  isOpenedStale,
  resolvePayload,
  resolveVersionCheckStatus,
  resultBadgeLabel,
} from "./result-state";

test("isOpenedStale compares the opened room version with the current room version", () => {
  assert.equal(isOpenedStale(null, 1), false);
  assert.equal(isOpenedStale(2, 2), false);
  assert.equal(isOpenedStale(1, 2), true);
});

test("resolvePayload hides stale results until the version matches again", () => {
  const opened = { payload: { receiverName: "Maya" }, roomVersion: 2 };
  assert.deepEqual(resolvePayload(opened, 2), { receiverName: "Maya" });
  assert.equal(resolvePayload(opened, 3), null);
  assert.equal(resolvePayload(null, 3), null);
});

test("resolveVersionCheckStatus reports idle, checking, changed and error", () => {
  assert.equal(resolveVersionCheckStatus(false, null, 2), "idle");
  assert.equal(resolveVersionCheckStatus(true, null, 2), "checking");
  assert.equal(resolveVersionCheckStatus(true, { roomVersion: 1, outcome: "changed" }, 2), "checking");
  assert.equal(resolveVersionCheckStatus(true, { roomVersion: 2, outcome: "changed" }, 2), "changed");
  assert.equal(resolveVersionCheckStatus(true, { roomVersion: 2, outcome: "error" }, 2), "error");
});

test("resultBadgeLabel surfaces a missing key setup instead of Locked", () => {
  assert.equal(
    resultBadgeLabel({ hasKeys: false, stale: false, versionStatus: "idle", hasPayload: false }),
    "No key set",
  );
  assert.equal(
    resultBadgeLabel({ hasKeys: true, stale: false, versionStatus: "idle", hasPayload: false }),
    "Locked",
  );
  assert.equal(
    resultBadgeLabel({ hasKeys: true, stale: false, versionStatus: "idle", hasPayload: true }),
    "Opened",
  );
  assert.equal(
    resultBadgeLabel({ hasKeys: true, stale: true, versionStatus: "checking", hasPayload: false }),
    "Checking",
  );
  assert.equal(
    resultBadgeLabel({ hasKeys: true, stale: true, versionStatus: "changed", hasPayload: false }),
    "Updated",
  );
});
