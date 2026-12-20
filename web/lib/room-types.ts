import { MAX_BUDGET_INR, isValidBudget } from "../../core/budget";
import { AppError } from "./errors";

export type RoomStatus = "open" | "drawn";

export interface Room {
  roomId: string;
  name: string;
  /** Whole rupees; 0 means no budget was set. */
  budget: number;
  organizerSub: string;
  status: RoomStatus;
  version: number;
  memberCount: number;
  createdAt: string;
}

export interface Member {
  sub: string;
  displayName: string;
  isOrganizer: boolean;
  hasKeys: boolean;
  hasPreferences: boolean;
  joinedAt: string;
}

export interface RoomView {
  room: Room;
  members: Member[];
}

export interface VersionResponse {
  version: number;
}

export interface ResultResponse {
  envelope: unknown;
  wrappedPrivateKey: unknown;
  version: number;
}

export interface CreateRoomInput {
  name: string;
  budget: number;
  displayName: string;
}

export const LIMITS = {
  roomName: 60,
  budget: MAX_BUDGET_INR,
  displayName: 40,
  wishlistChars: 500,
  wishlistBytes: 2000,
  exclusions: 29,
  members: 30,
  passphraseMin: 12,
} as const;

export const ROOM_ID_PATTERN = /^[A-Za-z0-9_-]{22}$/;

const UNSAFE_SINGLE_LINE = /[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/;
const UNSAFE_WISHLIST = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function codePointLength(value: string): number {
  return Array.from(value).length;
}

export function asRoomView(payload: unknown): RoomView {
  if (!isRecord(payload) || !isRecord(payload.room) || !Array.isArray(payload.members)) {
    throw new AppError("BAD_RESPONSE", "The API returned an unexpected room response.");
  }
  const { room } = payload;
  if (
    typeof room.roomId !== "string" ||
    typeof room.name !== "string" ||
    !isValidBudget(room.budget) ||
    typeof room.status !== "string" ||
    typeof room.version !== "number"
  ) {
    throw new AppError("BAD_RESPONSE", "The API returned an unexpected room response.");
  }
  return payload as unknown as RoomView;
}

export function asVersionResponse(payload: unknown): VersionResponse {
  if (!isRecord(payload) || typeof payload.version !== "number") {
    throw new AppError("BAD_RESPONSE", "The API returned an unexpected version response.");
  }
  return { version: payload.version };
}

export function asResultResponse(payload: unknown): ResultResponse {
  if (
    !isRecord(payload) ||
    !("envelope" in payload) ||
    !("wrappedPrivateKey" in payload) ||
    typeof payload.version !== "number" ||
    !Number.isInteger(payload.version) ||
    payload.version < 1
  ) {
    throw new AppError("BAD_RESPONSE", "The API returned an unexpected result response.");
  }
  return {
    envelope: payload.envelope,
    wrappedPrivateKey: payload.wrappedPrivateKey,
    version: payload.version,
  };
}

function validateSingleLine(value: string, label: string, max: number, required: boolean): string | null {
  const trimmed = value.trim();
  if (trimmed === "") {
    return required ? `Enter a ${label}.` : null;
  }
  if (codePointLength(trimmed) > max) {
    return `${label.charAt(0).toUpperCase()}${label.slice(1)} must be ${max} characters or fewer.`;
  }
  if (UNSAFE_SINGLE_LINE.test(trimmed)) {
    return `${label.charAt(0).toUpperCase()}${label.slice(1)} must not contain control or bidirectional characters.`;
  }
  return null;
}

export function validateRoomName(value: string): string | null {
  return validateSingleLine(value, "room name", LIMITS.roomName, true);
}

export function validateBudget(value: string): string | null {
  const trimmed = value.trim();
  if (trimmed === "") {
    return null;
  }
  if (!/^\d+$/.test(trimmed)) {
    return "Use whole rupees only, like 500.";
  }
  const amount = Number(trimmed);
  if (!Number.isSafeInteger(amount) || amount > LIMITS.budget) {
    return `Keep the budget at ₹${LIMITS.budget.toLocaleString("en-IN")} or less.`;
  }
  return null;
}

export function parseBudgetInput(value: string): number {
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) {
    return 0;
  }
  const amount = Number(trimmed);
  return Number.isSafeInteger(amount) && amount <= LIMITS.budget ? amount : 0;
}

export function formatBudget(value: number): string {
  if (!isValidBudget(value) || value === 0) {
    return "";
  }
  return `₹${value.toLocaleString("en-IN")}`;
}

export function validateDisplayName(value: string): string | null {
  return validateSingleLine(value, "display name", LIMITS.displayName, true);
}

export function wishlistLength(value: string): { chars: number; bytes: number } {
  return {
    chars: codePointLength(value),
    bytes: new TextEncoder().encode(value).length,
  };
}

export function validateWishlist(value: string): string | null {
  if (UNSAFE_WISHLIST.test(value)) {
    return "Wishlist must not contain control or bidirectional characters.";
  }
  const { chars, bytes } = wishlistLength(value);
  if (chars > LIMITS.wishlistChars) {
    return `Wishlist is ${chars} characters; the limit is ${LIMITS.wishlistChars}.`;
  }
  if (bytes > LIMITS.wishlistBytes) {
    return `Wishlist is ${bytes} UTF-8 bytes; the limit is ${LIMITS.wishlistBytes}.`;
  }
  return null;
}

export function validatePassphrase(passphrase: string, confirmation: string): string | null {
  if (passphrase.length === 0) {
    return "Enter a passphrase.";
  }
  if (passphrase.length < LIMITS.passphraseMin) {
    return `Use at least ${LIMITS.passphraseMin} characters for your passphrase.`;
  }
  if (passphrase !== confirmation) {
    return "The passphrase and its confirmation do not match.";
  }
  return null;
}

export type RoomIdParse = { roomId: string } | { error: string };

export function parseRoomIdInput(raw: string): RoomIdParse {
  const value = raw.trim();
  if (value === "") {
    return { error: "Enter a room id or paste the share link." };
  }
  if (ROOM_ID_PATTERN.test(value)) {
    return { roomId: value };
  }
  let url: URL;
  try {
    // A base lets someone paste a relative link such as /room?id=... from the address bar.
    url = new URL(value, "https://sealed-santa.invalid");
  } catch {
    return { error: "That is not a room id or a share link." };
  }
  const path = url.pathname.replace(/\/+$/, "");
  const id = url.searchParams.get("id");
  if (path !== "/room" || id === null) {
    return { error: "That link does not point to a Sealed Santa room. Share links look like https://<host>/room?id=<roomId>." };
  }
  if (!ROOM_ID_PATTERN.test(id)) {
    return { error: "The room id in that link is not valid." };
  }
  return { roomId: id };
}
