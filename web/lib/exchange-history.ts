import { ROOM_ID_PATTERN, type RoomStatus } from "./room-types";

export const EXCHANGE_HISTORY_LIMIT = 8;

export interface ExchangeHistoryEntry {
  roomId: string;
  name: string;
  status: RoomStatus;
  lastOpenedAt: string;
}

const STORAGE_PREFIX = "sealed-santa:exchanges:";

export function exchangeHistoryKey(sub: string): string {
  return `${STORAGE_PREFIX}${sub}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isRoomStatus(value: unknown): value is RoomStatus {
  return value === "open" || value === "drawn";
}

export function parseExchangeHistory(raw: string | null): ExchangeHistoryEntry[] {
  if (raw === null || raw === "") {
    return [];
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) {
    return [];
  }
  const seen = new Set<string>();
  const entries: ExchangeHistoryEntry[] = [];
  for (const item of parsed) {
    if (!isRecord(item)) {
      continue;
    }
    const { roomId, name, status, lastOpenedAt } = item;
    if (
      typeof roomId !== "string" ||
      !ROOM_ID_PATTERN.test(roomId) ||
      seen.has(roomId) ||
      typeof name !== "string" ||
      name.trim() === "" ||
      name.length > 200 ||
      !isRoomStatus(status) ||
      typeof lastOpenedAt !== "string"
    ) {
      continue;
    }
    seen.add(roomId);
    entries.push({ roomId, name, status, lastOpenedAt });
    if (entries.length >= EXCHANGE_HISTORY_LIMIT) {
      break;
    }
  }
  return entries;
}

export function addExchangeEntry(
  entries: readonly ExchangeHistoryEntry[],
  entry: ExchangeHistoryEntry,
): ExchangeHistoryEntry[] {
  const withoutRoom = entries.filter((item) => item.roomId !== entry.roomId);
  return [entry, ...withoutRoom].slice(0, EXCHANGE_HISTORY_LIMIT);
}

export function removeExchangeEntry(
  entries: readonly ExchangeHistoryEntry[],
  roomId: string,
): ExchangeHistoryEntry[] {
  return entries.filter((item) => item.roomId !== roomId);
}

export function updateExchangeEntry(
  entries: readonly ExchangeHistoryEntry[],
  roomId: string,
  patch: Partial<Pick<ExchangeHistoryEntry, "name" | "status">>,
): ExchangeHistoryEntry[] {
  return entries.map((item) => (item.roomId === roomId ? { ...item, ...patch } : item));
}

export function readExchangeHistory(sub: string): ExchangeHistoryEntry[] {
  if (typeof window === "undefined") {
    return [];
  }
  try {
    return parseExchangeHistory(window.localStorage.getItem(exchangeHistoryKey(sub)));
  } catch {
    return [];
  }
}

export function writeExchangeHistory(sub: string, entries: readonly ExchangeHistoryEntry[]): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  const key = exchangeHistoryKey(sub);
  try {
    if (entries.length === 0) {
      window.localStorage.removeItem(key);
    } else {
      window.localStorage.setItem(key, JSON.stringify(entries.slice(0, EXCHANGE_HISTORY_LIMIT)));
    }
    return true;
  } catch {
    return false;
  }
}

export function recordExchangeVisit(sub: string, entry: ExchangeHistoryEntry): void {
  const current = readExchangeHistory(sub);
  writeExchangeHistory(sub, addExchangeEntry(current, entry));
}

export function forgetExchange(sub: string, roomId: string): void {
  const current = readExchangeHistory(sub);
  const next = removeExchangeEntry(current, roomId);
  if (next.length !== current.length) {
    writeExchangeHistory(sub, next);
  }
}
