import { isValidBudget } from "../../core/budget";
import { AppError } from "./errors";
import { ROOM_ID_PATTERN, type RoomStatus } from "./room-types";

export type RoomRole = "host" | "member";

export type AccountActivityType =
  | "room_created"
  | "room_joined"
  | "keys_saved"
  | "preferences_saved"
  | "draw_completed"
  | "member_dropped"
  | "removed_from_room"
  | "result_unlocked";

export interface AccountDetails {
  sub: string;
  email: string | null;
  lastUnlockAt: string | null;
  lastUnlockRoomId: string | null;
  lastUnlockRoomName: string | null;
}

export interface AccountRoom {
  roomId: string;
  name: string;
  role: RoomRole;
  status: RoomStatus;
  budget: number;
  memberCount: number;
  version: number;
  joinedAt: string;
}

export interface AccountActivity {
  id: string;
  type: AccountActivityType;
  roomId: string;
  roomName: string;
  at: string;
}

export interface AccountView {
  account: AccountDetails;
  rooms: AccountRoom[];
  activity: AccountActivity[];
}

const ACTIVITY_LABELS: Record<AccountActivityType, string> = {
  room_created: "Created exchange",
  room_joined: "Joined exchange",
  keys_saved: "Set up passphrase",
  preferences_saved: "Saved wishlist",
  draw_completed: "Ran the draw",
  member_dropped: "Removed a member",
  removed_from_room: "Removed from exchange",
  result_unlocked: "Unlocked match",
};

const ACTIVITY_TYPES = new Set<string>(Object.keys(ACTIVITY_LABELS));

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === "string";
}

function isRoomStatus(value: unknown): value is RoomStatus {
  return value === "open" || value === "drawn";
}

function isRole(value: unknown): value is RoomRole {
  return value === "host" || value === "member";
}

function isActivityType(value: unknown): value is AccountActivityType {
  return typeof value === "string" && ACTIVITY_TYPES.has(value);
}

function badAccountResponse(): AppError {
  return new AppError("BAD_RESPONSE", "The API returned an unexpected account response.");
}

export function asAccountView(payload: unknown): AccountView {
  if (!isRecord(payload) || !isRecord(payload.account)) {
    throw badAccountResponse();
  }
  if (!Array.isArray(payload.rooms) || !Array.isArray(payload.activity)) {
    throw badAccountResponse();
  }
  const account = payload.account;
  if (
    typeof account.sub !== "string" ||
    !isNullableString(account.email) ||
    !isNullableString(account.lastUnlockAt) ||
    !isNullableString(account.lastUnlockRoomId) ||
    !isNullableString(account.lastUnlockRoomName)
  ) {
    throw badAccountResponse();
  }
  const rooms: AccountRoom[] = [];
  for (const room of payload.rooms) {
    if (
      !isRecord(room) ||
      typeof room.roomId !== "string" ||
      !ROOM_ID_PATTERN.test(room.roomId) ||
      typeof room.name !== "string" ||
      !isRole(room.role) ||
      !isRoomStatus(room.status) ||
      !isValidBudget(room.budget) ||
      typeof room.memberCount !== "number" ||
      typeof room.version !== "number" ||
      typeof room.joinedAt !== "string"
    ) {
      throw badAccountResponse();
    }
    rooms.push({
      roomId: room.roomId,
      name: room.name,
      role: room.role,
      status: room.status,
      budget: room.budget,
      memberCount: room.memberCount,
      version: room.version,
      joinedAt: room.joinedAt,
    });
  }
  const activity: AccountActivity[] = [];
  for (const entry of payload.activity) {
    if (
      !isRecord(entry) ||
      typeof entry.id !== "string" ||
      !isActivityType(entry.type) ||
      typeof entry.roomId !== "string" ||
      !ROOM_ID_PATTERN.test(entry.roomId) ||
      typeof entry.roomName !== "string" ||
      typeof entry.at !== "string"
    ) {
      throw badAccountResponse();
    }
    activity.push({
      id: entry.id,
      type: entry.type,
      roomId: entry.roomId,
      roomName: entry.roomName,
      at: entry.at,
    });
  }
  return {
    account: {
      sub: account.sub,
      email: account.email,
      lastUnlockAt: account.lastUnlockAt,
      lastUnlockRoomId: account.lastUnlockRoomId,
      lastUnlockRoomName: account.lastUnlockRoomName,
    },
    rooms,
    activity,
  };
}

export function activityLabel(type: AccountActivityType): string {
  return ACTIVITY_LABELS[type];
}

export function roleLabel(role: RoomRole): string {
  return role === "host" ? "Host" : "Member";
}
