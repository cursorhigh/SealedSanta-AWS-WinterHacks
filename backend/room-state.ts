import { bytesToUtf8, utf8ToBytes } from '../crypto/base64';
import type {
  KmsAdapter,
  Member,
  PublicRoom,
  Room,
  RoomBundle,
  RoomView,
} from './types';

export const ASSIGNMENT_SUB = '@assignment';
export const MAX_KMS_PLAINTEXT_BYTES = 4096;

export interface MemberPreferences {
  wishlist: string;
  exclusions: string[];
}

export function preferencesContext(roomId: string, memberSub: string): Record<string, string> {
  return { roomId, memberSub };
}

export function assignmentContext(roomId: string): Record<string, string> {
  return { roomId, memberSub: ASSIGNMENT_SUB };
}

export function serializeRoom(room: Room): PublicRoom {
  return {
    roomId: room.roomId,
    name: room.name,
    budget: room.budget,
    organizerSub: room.organizerSub,
    status: room.status,
    version: room.version,
    memberCount: room.memberCount,
    createdAt: room.createdAt,
  };
}

// Public room view for members. Never includes keys, ciphertexts,
// preferences, envelopes or assignments.
export function buildRoomView(bundle: RoomBundle): RoomView {
  const { room, members, keys, preferences } = bundle;
  return {
    room: serializeRoom(room),
    members: members.map((member) => ({
      sub: member.sub,
      displayName: member.displayName,
      isOrganizer: member.sub === room.organizerSub,
      hasKeys: keys.has(member.sub),
      hasPreferences: preferences.has(member.sub),
      joinedAt: member.joinedAt,
    })),
  };
}

export async function encryptWithKms(
  kms: KmsAdapter,
  value: unknown,
  context: Record<string, string>,
): Promise<string> {
  const plaintext = utf8ToBytes(JSON.stringify(value));
  if (plaintext.length > MAX_KMS_PLAINTEXT_BYTES) {
    throw new Error('Plaintext exceeds the KMS 4096-byte limit');
  }
  return kms.encrypt(plaintext, context);
}

export async function decryptPreferences(
  kms: KmsAdapter,
  roomId: string,
  memberSub: string,
  ciphertext: string,
): Promise<MemberPreferences> {
  const bytes = await kms.decrypt(ciphertext, preferencesContext(roomId, memberSub));
  let parsed: unknown;
  try {
    parsed = JSON.parse(bytesToUtf8(bytes));
  } catch {
    throw new Error('Stored preferences are corrupted');
  }
  if (
    typeof parsed !== 'object' ||
    parsed === null ||
    typeof (parsed as Record<string, unknown>).wishlist !== 'string' ||
    !Array.isArray((parsed as Record<string, unknown>).exclusions) ||
    ((parsed as Record<string, unknown>).exclusions as unknown[]).some(
      (value) => typeof value !== 'string',
    )
  ) {
    throw new Error('Stored preferences are corrupted');
  }
  const record = parsed as { wishlist: string; exclusions: string[] };
  return { wishlist: record.wishlist, exclusions: record.exclusions };
}

export async function decryptAssignment(
  kms: KmsAdapter,
  roomId: string,
  ciphertext: string,
): Promise<Map<string, string>> {
  const bytes = await kms.decrypt(ciphertext, assignmentContext(roomId));
  let parsed: unknown;
  try {
    parsed = JSON.parse(bytesToUtf8(bytes));
  } catch {
    throw new Error('Stored assignment is corrupted');
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('Stored assignment is corrupted');
  }
  const assignments = new Map<string, string>();
  for (const [giver, receiver] of Object.entries(parsed as Record<string, unknown>)) {
    if (typeof receiver !== 'string') {
      throw new Error('Stored assignment is corrupted');
    }
    assignments.set(giver, receiver);
  }
  return assignments;
}

// Sort keys so the encrypted plaintext is stable for a given assignment.
export function encodeAssignment(
  assignments: ReadonlyMap<string, string>,
): Record<string, string> {
  const entries = [...assignments.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return Object.fromEntries(entries);
}

// Missing preferences are treated as an empty wishlist and no exclusions.
export async function loadPreferences(
  kms: KmsAdapter,
  roomId: string,
  members: readonly Member[],
  stored: ReadonlyMap<string, string>,
): Promise<Map<string, MemberPreferences>> {
  const result = new Map<string, MemberPreferences>();
  for (const member of members) {
    const ciphertext = stored.get(member.sub);
    if (ciphertext === undefined) {
      result.set(member.sub, { wishlist: '', exclusions: [] });
      continue;
    }
    result.set(member.sub, await decryptPreferences(kms, roomId, member.sub, ciphertext));
  }
  return result;
}

// Exclusions only bind current members; the core treats each pair as
// symmetric, so one listed direction is enough.
export function collectExclusions(
  members: readonly Member[],
  preferences: ReadonlyMap<string, MemberPreferences>,
): Array<[string, string]> {
  const memberSubs = new Set(members.map((member) => member.sub));
  const pairs: Array<[string, string]> = [];
  for (const member of members) {
    const prefs = preferences.get(member.sub);
    if (!prefs) {
      continue;
    }
    for (const excluded of prefs.exclusions) {
      if (excluded !== member.sub && memberSubs.has(excluded)) {
        pairs.push([member.sub, excluded]);
      }
    }
  }
  return pairs;
}
