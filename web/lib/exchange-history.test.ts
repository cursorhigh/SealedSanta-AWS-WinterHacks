import test from "node:test";
import assert from "node:assert/strict";
import {
  EXCHANGE_HISTORY_LIMIT,
  addExchangeEntry,
  exchangeHistoryKey,
  parseExchangeHistory,
  removeExchangeEntry,
  updateExchangeEntry,
  type ExchangeHistoryEntry,
} from "./exchange-history";

const ROOM_A = "A".repeat(22);
const ROOM_B = "B".repeat(22);
const ROOM_C = "C".repeat(22);

function entry(roomId: string, overrides: Partial<ExchangeHistoryEntry> = {}): ExchangeHistoryEntry {
  return {
    roomId,
    name: "Team Secret Santa",
    status: "open",
    lastOpenedAt: "2026-12-20T10:00:00.000Z",
    ...overrides,
  };
}

test("parseExchangeHistory keeps valid unique entries up to the limit", () => {
  const raw = JSON.stringify([
    entry(ROOM_A),
    entry(ROOM_A, { name: "Duplicate" }),
    { ...entry(ROOM_B), roomId: "short" },
    { ...entry(ROOM_C), status: "closed" },
    entry(ROOM_B, { name: "Second" }),
  ]);
  assert.deepEqual(parseExchangeHistory(raw), [entry(ROOM_A), entry(ROOM_B, { name: "Second" })]);
  assert.deepEqual(parseExchangeHistory("not json"), []);
  assert.deepEqual(parseExchangeHistory(null), []);
});

test("addExchangeEntry moves an existing room to the front and caps the list", () => {
  const entries = [entry(ROOM_A), entry(ROOM_B)];
  const moved = addExchangeEntry(entries, entry(ROOM_B, { name: "Renamed" }));
  assert.deepEqual(
    moved.map((item) => item.roomId),
    [ROOM_B, ROOM_A],
  );
  assert.equal(moved[0]?.name, "Renamed");

  let capped: ExchangeHistoryEntry[] = [];
  for (let index = 0; index < EXCHANGE_HISTORY_LIMIT + 3; index += 1) {
    const roomId = String(index).padStart(22, "A");
    capped = addExchangeEntry(capped, entry(roomId));
  }
  assert.equal(capped.length, EXCHANGE_HISTORY_LIMIT);
  assert.equal(capped[0]?.roomId, String(EXCHANGE_HISTORY_LIMIT + 2).padStart(22, "A"));
});

test("removeExchangeEntry and updateExchangeEntry leave other rooms untouched", () => {
  const entries = [entry(ROOM_A), entry(ROOM_B)];
  assert.deepEqual(removeExchangeEntry(entries, ROOM_A), [entry(ROOM_B)]);
  assert.deepEqual(updateExchangeEntry(entries, ROOM_B, { status: "drawn", name: "Renamed" }), [
    entry(ROOM_A),
    entry(ROOM_B, { status: "drawn", name: "Renamed" }),
  ]);
  assert.match(exchangeHistoryKey("user-sub"), /user-sub$/);
});
