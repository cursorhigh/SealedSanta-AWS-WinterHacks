import { isValidBudget } from '../../core/budget';
import type {
  AssignmentRecord,
  EnvelopeRecord,
  KeysRecord,
  Member,
  Room,
  RoomBundle,
  StoredItem,
} from '../types';

export const ROOM_PK_PREFIX = 'ROOM#';
export const META_SK = 'META';
export const ASSIGNMENT_SK = 'ASSIGNMENT';
export const MEMBER_SK_PREFIX = 'MEMBER#';
export const KEYS_SK_PREFIX = 'KEYS#';
export const PREF_SK_PREFIX = 'PREF#';
export const ENVELOPE_SK_PREFIX = 'ENVELOPE#';

export function roomPk(roomId: string): string {
  return `${ROOM_PK_PREFIX}${roomId}`;
}

export function memberSk(sub: string): string {
  return `${MEMBER_SK_PREFIX}${sub}`;
}

export function keysSk(sub: string): string {
  return `${KEYS_SK_PREFIX}${sub}`;
}

export function prefSk(sub: string): string {
  return `${PREF_SK_PREFIX}${sub}`;
}

export function envelopeSk(sub: string): string {
  return `${ENVELOPE_SK_PREFIX}${sub}`;
}

function readString(item: StoredItem, field: string): string {
  const value = item[field];
  if (typeof value !== 'string') {
    throw new Error(`Stored item ${item.SK} is missing ${field}`);
  }
  return value;
}

export function readNumberValue(item: StoredItem, field: string): number {
  const value = item[field];
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`Stored item ${item.SK} is missing ${field}`);
  }
  return value;
}

function readObject(item: StoredItem, field: string): Record<string, unknown> {
  const value = item[field];
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error(`Stored item ${item.SK} is missing ${field}`);
  }
  return structuredClone(value as Record<string, unknown>);
}

// Rooms created before budgets became whole rupees may hold free-form text. Only a plain
// number is migrated; anything else is treated as no budget instead of guessing a currency.
function readBudget(item: StoredItem): number {
  const value = item.budget;
  if (isValidBudget(value)) {
    return value;
  }
  if (typeof value === 'string' && /^\d{1,7}$/.test(value.trim())) {
    const parsed = Number(value.trim());
    if (isValidBudget(parsed)) {
      return parsed;
    }
  }
  return 0;
}

export function roomItem(room: Room): StoredItem {
  return {
    PK: roomPk(room.roomId),
    SK: META_SK,
    roomId: room.roomId,
    name: room.name,
    budget: room.budget,
    organizerSub: room.organizerSub,
    status: room.status,
    version: room.version,
    memberCount: room.memberCount,
    createdAt: room.createdAt,
    inputRevision: room.inputRevision,
  };
}

export function memberItem(roomId: string, member: Member): StoredItem {
  return {
    PK: roomPk(roomId),
    SK: memberSk(member.sub),
    sub: member.sub,
    displayName: member.displayName,
    joinedAt: member.joinedAt,
  };
}

export function keysItem(roomId: string, sub: string, keys: KeysRecord): StoredItem {
  return {
    PK: roomPk(roomId),
    SK: keysSk(sub),
    publicKeyJwk: structuredClone(keys.publicKeyJwk),
    wrappedPrivateKey: structuredClone(keys.wrappedPrivateKey),
  };
}

export function prefItem(roomId: string, sub: string, ciphertext: string): StoredItem {
  return {
    PK: roomPk(roomId),
    SK: prefSk(sub),
    ciphertext,
  };
}

export function envelopeItem(
  roomId: string,
  sub: string,
  envelope: object,
  version: number,
): StoredItem {
  return {
    PK: roomPk(roomId),
    SK: envelopeSk(sub),
    envelope: structuredClone(envelope),
    version,
  };
}

export function assignmentItem(
  roomId: string,
  ciphertext: string,
  version: number,
): StoredItem {
  return {
    PK: roomPk(roomId),
    SK: ASSIGNMENT_SK,
    ciphertext,
    version,
  };
}

export function readInputRevision(item: StoredItem): number {
  const value = item.inputRevision;
  if (value === undefined) {
    // Rooms created before the inputRevision field existed start at revision 0.
    return 0;
  }
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw new Error(`Stored item ${item.SK} has an invalid inputRevision`);
  }
  return value;
}

export function roomFromItem(item: StoredItem): Room {
  const status = readString(item, 'status');
  if (status !== 'open' && status !== 'drawn') {
    throw new Error(`Stored item ${item.SK} has an invalid status`);
  }
  return {
    roomId: readString(item, 'roomId'),
    name: readString(item, 'name'),
    budget: readBudget(item),
    organizerSub: readString(item, 'organizerSub'),
    status,
    version: readNumberValue(item, 'version'),
    memberCount: readNumberValue(item, 'memberCount'),
    createdAt: readString(item, 'createdAt'),
    inputRevision: readInputRevision(item),
  };
}

export function memberFromItem(item: StoredItem): Member {
  return {
    sub: readString(item, 'sub'),
    displayName: readString(item, 'displayName'),
    joinedAt: readString(item, 'joinedAt'),
  };
}

export function keysFromItem(item: StoredItem): KeysRecord {
  return {
    publicKeyJwk: readObject(item, 'publicKeyJwk'),
    wrappedPrivateKey: readObject(item, 'wrappedPrivateKey'),
  };
}

export function prefFromItem(item: StoredItem): string {
  return readString(item, 'ciphertext');
}

export function envelopeFromItem(item: StoredItem): EnvelopeRecord {
  return {
    envelope: readObject(item, 'envelope'),
    version: readNumberValue(item, 'version'),
  };
}

export function assignmentFromItem(item: StoredItem): AssignmentRecord {
  return {
    ciphertext: readString(item, 'ciphertext'),
    version: readNumberValue(item, 'version'),
  };
}

// Assembles one room from every item sharing its partition key. Missing
// keys, preferences or envelopes are legal; a missing room is not.
export function bundleFromItems(items: readonly StoredItem[]): RoomBundle | null {
  const roomEntry = items.find((item) => item.SK === META_SK);
  if (!roomEntry) {
    return null;
  }
  const bundle: RoomBundle = {
    room: roomFromItem(roomEntry),
    members: [],
    keys: new Map(),
    preferences: new Map(),
    envelopes: new Map(),
    assignment: null,
  };
  for (const item of items) {
    const sk = item.SK;
    if (sk === META_SK) {
      continue;
    }
    if (sk.startsWith(MEMBER_SK_PREFIX)) {
      bundle.members.push(memberFromItem(item));
    } else if (sk.startsWith(KEYS_SK_PREFIX)) {
      bundle.keys.set(sk.slice(KEYS_SK_PREFIX.length), keysFromItem(item));
    } else if (sk.startsWith(PREF_SK_PREFIX)) {
      bundle.preferences.set(sk.slice(PREF_SK_PREFIX.length), prefFromItem(item));
    } else if (sk.startsWith(ENVELOPE_SK_PREFIX)) {
      bundle.envelopes.set(sk.slice(ENVELOPE_SK_PREFIX.length), envelopeFromItem(item));
    } else if (sk === ASSIGNMENT_SK) {
      bundle.assignment = assignmentFromItem(item);
    }
  }
  bundle.members.sort((a, b) => (a.sub < b.sub ? -1 : a.sub > b.sub ? 1 : 0));
  return bundle;
}
