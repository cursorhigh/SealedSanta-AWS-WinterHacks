import test from "node:test";
import assert from "node:assert/strict";
import { activityLabel, asAccountView, roleLabel } from "./account-types";

const ROOM_ID = "A".repeat(22);

function validPayload() {
  return {
    account: {
      sub: "user-1",
      email: "santa@example.com",
      lastUnlockAt: "2026-01-02T03:04:05.000Z",
      lastUnlockRoomId: ROOM_ID,
      lastUnlockRoomName: "Office party",
    },
    rooms: [
      {
        roomId: ROOM_ID,
        name: "Office party",
        role: "host",
        status: "drawn",
        budget: 500,
        memberCount: 4,
        version: 2,
        joinedAt: "2026-01-01T00:00:00.000Z",
      },
    ],
    activity: [
      {
        id: "abc",
        type: "result_unlocked",
        roomId: ROOM_ID,
        roomName: "Office party",
        at: "2026-01-02T03:04:05.000Z",
      },
    ],
  };
}

test("asAccountView accepts a valid account response", () => {
  const view = asAccountView(validPayload());
  assert.equal(view.account.email, "santa@example.com");
  assert.equal(view.rooms[0].role, "host");
  assert.equal(view.activity[0].type, "result_unlocked");
});

test("asAccountView rejects malformed account data", () => {
  const badBudget = validPayload();
  badBudget.rooms[0].budget = 12.5;
  assert.throws(() => asAccountView(badBudget), /unexpected account response/);

  const badRole = validPayload();
  (badRole.rooms[0] as { role: string }).role = "owner";
  assert.throws(() => asAccountView(badRole), /unexpected account response/);

  const badRoomId = validPayload();
  badRoomId.activity[0].roomId = "short";
  assert.throws(() => asAccountView(badRoomId), /unexpected account response/);

  const badType = validPayload();
  badType.activity[0].type = "unknown_event";
  assert.throws(() => asAccountView(badType), /unexpected account response/);

  const missingUnlock = validPayload();
  delete (missingUnlock.account as { lastUnlockAt?: string | null }).lastUnlockAt;
  assert.throws(() => asAccountView(missingUnlock), /unexpected account response/);
});

test("account labels are human readable", () => {
  assert.equal(activityLabel("result_unlocked"), "Unlocked match");
  assert.equal(activityLabel("removed_from_room"), "Removed from exchange");
  assert.equal(roleLabel("host"), "Host");
  assert.equal(roleLabel("member"), "Member");
});
