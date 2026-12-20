import test from "node:test";
import assert from "node:assert/strict";
import { buildInviteShareText, buildRoomLink } from "./room-link";

const ROOM_ID = "k3x9_AaBbCcDdEeFfGgHh";

test("buildRoomLink encodes the room id and stays empty without an origin", () => {
  assert.equal(buildRoomLink("", ROOM_ID), "");
  assert.equal(
    buildRoomLink("https://example.test", ROOM_ID),
    `https://example.test/room?id=${ROOM_ID}`,
  );
});

test("buildInviteShareText includes the room name and optional budget", () => {
  const link = `https://example.test/room?id=${ROOM_ID}`;
  assert.equal(
    buildInviteShareText("Team Secret Santa", "$25", link),
    `Join "Team Secret Santa" on Sealed Santa (budget: $25): ${link}`,
  );
  assert.equal(
    buildInviteShareText("Team", "  ", link),
    `Join "Team" on Sealed Santa: ${link}`,
  );
  assert.equal(buildInviteShareText("Team", "$25", ""), "");
});
