import { ConditionalCheckFailedError } from '../errors';
import type {
  AccountProfile,
  ActivityRecord,
  CommitDrawInput,
  CommitRepairInput,
  KeysRecord,
  Member,
  RecordUnlockInput,
  Repository,
  Room,
  RoomBundle,
  StoredItem,
  UserRoom,
} from '../types';
import {
  ACTIVITY_SK_PREFIX,
  ASSIGNMENT_SK,
  META_SK,
  MEMBER_SK_PREFIX,
  PROFILE_SK,
  USER_ROOM_SK_PREFIX,
  accountProfileFromItem,
  activityFromItem,
  activityItem,
  assignmentItem,
  bundleFromItems,
  envelopeItem,
  envelopeSk,
  keysItem,
  keysSk,
  memberFromItem,
  memberItem,
  memberSk,
  prefItem,
  prefSk,
  profileItem,
  readInputRevision,
  readNumberValue,
  roomFromItem,
  roomItem,
  roomPk,
  userPk,
  userRoomFromItem,
  userRoomItem,
  userRoomSk,
} from './items';

function itemKey(pk: string, sk: string): string {
  return `${pk}\u0000${sk}`;
}

// Mirrors the DynamoDB transaction conditions so the handlers see the same
// conflicts in tests as they would in production.
export class MemoryRepository implements Repository {
  private readonly items = new Map<string, StoredItem>();

  async createRoom(room: Room, member: Member): Promise<void> {
    const roomEntry = roomItem(room);
    const memberEntry = memberItem(room.roomId, member);
    this.assertAbsent(roomEntry.PK, roomEntry.SK);
    this.assertAbsent(memberEntry.PK, memberEntry.SK);
    this.put(roomEntry);
    this.put(memberEntry);
    this.put(
      userRoomItem(room.organizerSub, {
        roomId: room.roomId,
        role: 'host',
        joinedAt: member.joinedAt,
      }),
    );
    this.put(
      activityItem(room.organizerSub, {
        id: `room_created:${room.roomId}`,
        type: 'room_created',
        roomId: room.roomId,
        roomName: room.name,
        at: room.createdAt,
      }),
    );
  }

  async getRoom(roomId: string): Promise<Room | null> {
    const item = this.get(roomPk(roomId), META_SK);
    return item ? roomFromItem(item) : null;
  }

  async getMember(roomId: string, sub: string): Promise<Member | null> {
    const item = this.get(roomPk(roomId), memberSk(sub));
    return item ? memberFromItem(item) : null;
  }

  async listMembers(roomId: string): Promise<Member[]> {
    return this.query(roomPk(roomId), MEMBER_SK_PREFIX).map(memberFromItem);
  }

  async getRoomBundle(roomId: string): Promise<RoomBundle | null> {
    return bundleFromItems(this.query(roomPk(roomId)));
  }

  async putKeys(roomId: string, sub: string, keys: KeysRecord): Promise<void> {
    this.assertRoomOpen(roomId);
    this.assertMemberExists(roomId, sub);
    this.bumpInputRevision(roomId);
    this.put(keysItem(roomId, sub, keys));
  }

  async putPreferences(roomId: string, sub: string, ciphertext: string): Promise<void> {
    this.assertRoomOpen(roomId);
    this.assertMemberExists(roomId, sub);
    this.bumpInputRevision(roomId);
    this.put(prefItem(roomId, sub, ciphertext));
  }

  async joinRoom(roomId: string, member: Member, maxMembers: number, roomName: string): Promise<void> {
    const roomEntry = this.get(roomPk(roomId), META_SK);
    if (!roomEntry) {
      throw new ConditionalCheckFailedError('room_missing');
    }
    if (roomEntry.status !== 'open') {
      throw new ConditionalCheckFailedError('room_closed');
    }
    const memberCount = readNumberValue(roomEntry, 'memberCount');
    if (memberCount >= maxMembers) {
      throw new ConditionalCheckFailedError('room_full');
    }
    this.assertAbsent(roomEntry.PK, memberSk(member.sub));
    this.put(memberItem(roomId, member));
    this.put({ ...roomEntry, memberCount: memberCount + 1 });
    this.put(
      userRoomItem(member.sub, {
        roomId,
        role: 'member',
        joinedAt: member.joinedAt,
      }),
    );
    this.put(
      activityItem(member.sub, {
        id: `room_joined:${roomId}`,
        type: 'room_joined',
        roomId,
        roomName,
        at: member.joinedAt,
      }),
    );
  }

  async commitDraw(input: CommitDrawInput): Promise<void> {
    const roomEntry = this.get(roomPk(input.roomId), META_SK);
    if (!roomEntry) {
      throw new ConditionalCheckFailedError('room_missing');
    }
    if (roomEntry.status !== 'open') {
      throw new ConditionalCheckFailedError('room_closed');
    }
    if (readNumberValue(roomEntry, 'memberCount') !== input.expectedMemberCount) {
      throw new ConditionalCheckFailedError('member_count_changed');
    }
    if (readInputRevision(roomEntry) !== input.expectedInputRevision) {
      throw new ConditionalCheckFailedError('input_revision_changed');
    }
    this.assertAbsent(roomEntry.PK, ASSIGNMENT_SK);
    for (const envelope of input.envelopes) {
      this.assertAbsent(roomEntry.PK, envelopeSk(envelope.sub));
    }
    this.put(assignmentItem(input.roomId, input.assignmentCiphertext, 1));
    for (const envelope of input.envelopes) {
      this.put(envelopeItem(input.roomId, envelope.sub, envelope.envelope, envelope.version));
    }
    this.put({ ...roomEntry, status: 'drawn', version: 1 });
  }

  async commitRepair(input: CommitRepairInput): Promise<void> {
    const roomEntry = this.get(roomPk(input.roomId), META_SK);
    if (!roomEntry) {
      throw new ConditionalCheckFailedError('room_missing');
    }
    if (roomEntry.status !== 'drawn') {
      throw new ConditionalCheckFailedError('room_not_drawn');
    }
    if (readNumberValue(roomEntry, 'version') !== input.expectedVersion) {
      throw new ConditionalCheckFailedError('version_changed');
    }
    if (readInputRevision(roomEntry) !== input.expectedInputRevision) {
      throw new ConditionalCheckFailedError('input_revision_changed');
    }
    if (!this.get(roomEntry.PK, memberSk(input.removedSub))) {
      throw new ConditionalCheckFailedError('member_missing');
    }
    this.assertPresent(roomEntry.PK, ASSIGNMENT_SK);
    for (const envelope of input.envelopes) {
      this.assertPresent(roomEntry.PK, envelopeSk(envelope.sub));
    }
    this.put(assignmentItem(input.roomId, input.assignmentCiphertext, input.newVersion));
    for (const envelope of input.envelopes) {
      this.put(envelopeItem(input.roomId, envelope.sub, envelope.envelope, envelope.version));
    }
    this.delete(roomEntry.PK, memberSk(input.removedSub));
    this.delete(roomEntry.PK, keysSk(input.removedSub));
    this.delete(roomEntry.PK, prefSk(input.removedSub));
    this.delete(roomEntry.PK, envelopeSk(input.removedSub));
    this.delete(userPk(input.removedSub), userRoomSk(input.roomId));
    this.put({
      ...roomEntry,
      version: input.newVersion,
      memberCount: input.remainingCount,
    });
  }

  async listUserRooms(sub: string): Promise<UserRoom[]> {
    return this.query(userPk(sub), USER_ROOM_SK_PREFIX).map(userRoomFromItem);
  }

  async getAccountProfile(sub: string): Promise<AccountProfile> {
    return accountProfileFromItem(this.get(userPk(sub), PROFILE_SK) ?? null);
  }

  async listActivity(sub: string, limit: number): Promise<ActivityRecord[]> {
    if (!Number.isInteger(limit) || limit < 1) {
      return [];
    }
    return this.query(userPk(sub), ACTIVITY_SK_PREFIX)
      .sort((a, b) => (a.SK < b.SK ? 1 : a.SK > b.SK ? -1 : 0))
      .slice(0, limit)
      .map(activityFromItem);
  }

  async recordActivity(sub: string, activity: ActivityRecord): Promise<void> {
    this.put(activityItem(sub, activity));
  }

  async recordUnlock(input: RecordUnlockInput): Promise<void> {
    this.put(profileItem(input.sub, input));
    this.put(
      activityItem(input.sub, {
        id: input.activityId,
        type: 'result_unlocked',
        roomId: input.roomId,
        roomName: input.roomName,
        at: input.at,
      }),
    );
  }

  // Tests inspect the raw stored items to prove no plaintext is persisted.
  snapshot(): StoredItem[] {
    return [...this.items.values()]
      .map((item) => structuredClone(item))
      .sort((a, b) => (itemKey(a.PK, a.SK) < itemKey(b.PK, b.SK) ? -1 : 1));
  }

  private bumpInputRevision(roomId: string): void {
    const roomEntry = this.get(roomPk(roomId), META_SK);
    if (!roomEntry) {
      throw new ConditionalCheckFailedError('room_missing');
    }
    if (roomEntry.status !== 'open') {
      throw new ConditionalCheckFailedError('room_closed');
    }
    this.put({ ...roomEntry, inputRevision: readInputRevision(roomEntry) + 1 });
  }

  private assertRoomOpen(roomId: string): void {
    const roomEntry = this.get(roomPk(roomId), META_SK);
    if (!roomEntry) {
      throw new ConditionalCheckFailedError('room_missing');
    }
    if (roomEntry.status !== 'open') {
      throw new ConditionalCheckFailedError('room_closed');
    }
  }

  private assertMemberExists(roomId: string, sub: string): void {
    if (!this.get(roomPk(roomId), memberSk(sub))) {
      throw new ConditionalCheckFailedError('member_missing');
    }
  }

  private assertAbsent(pk: string, sk: string): void {
    if (this.items.has(itemKey(pk, sk))) {
      throw new ConditionalCheckFailedError('item_exists');
    }
  }

  private assertPresent(pk: string, sk: string): void {
    if (!this.items.has(itemKey(pk, sk))) {
      throw new ConditionalCheckFailedError('item_missing');
    }
  }

  private get(pk: string, sk: string): StoredItem | undefined {
    const item = this.items.get(itemKey(pk, sk));
    return item ? structuredClone(item) : undefined;
  }

  private put(item: StoredItem): void {
    this.items.set(itemKey(item.PK, item.SK), structuredClone(item));
  }

  private delete(pk: string, sk: string): void {
    this.items.delete(itemKey(pk, sk));
  }

  private query(pk: string, skPrefix?: string): StoredItem[] {
    const matches: StoredItem[] = [];
    for (const item of this.items.values()) {
      if (item.PK !== pk) {
        continue;
      }
      if (skPrefix !== undefined && !item.SK.startsWith(skPrefix)) {
        continue;
      }
      matches.push(structuredClone(item));
    }
    return matches.sort((a, b) => (a.SK < b.SK ? -1 : a.SK > b.SK ? 1 : 0));
  }
}

export function createMemoryRepository(): MemoryRepository {
  return new MemoryRepository();
}
