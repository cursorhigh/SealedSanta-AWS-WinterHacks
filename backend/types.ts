import type { Rng } from '../core/rng';

export type RoomStatus = 'open' | 'drawn';

export type RoomRole = 'host' | 'member';

export type ActivityType =
  | 'room_created'
  | 'room_joined'
  | 'keys_saved'
  | 'preferences_saved'
  | 'draw_completed'
  | 'member_dropped'
  | 'removed_from_room'
  | 'result_unlocked';

export interface UserRoom {
  roomId: string;
  role: RoomRole;
  joinedAt: string;
}

export interface ActivityRecord {
  id: string;
  type: ActivityType;
  roomId: string;
  roomName: string;
  at: string;
}

export interface AccountProfile {
  lastUnlockAt: string | null;
  lastUnlockRoomId: string | null;
  lastUnlockRoomName: string | null;
}

export interface RecordUnlockInput {
  sub: string;
  roomId: string;
  roomName: string;
  version: number;
  at: string;
  activityId: string;
}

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
  /** Incremented on every key or preference write while the room is open. */
  inputRevision: number;
}

export interface Member {
  sub: string;
  displayName: string;
  joinedAt: string;
}

export interface KeysRecord {
  publicKeyJwk: Record<string, unknown>;
  wrappedPrivateKey: Record<string, unknown>;
}

export interface EnvelopeRecord {
  envelope: Record<string, unknown>;
  version: number;
}

export interface AssignmentRecord {
  ciphertext: string;
  version: number;
}

export interface RoomBundle {
  room: Room;
  members: Member[];
  keys: Map<string, KeysRecord>;
  preferences: Map<string, string>;
  envelopes: Map<string, EnvelopeRecord>;
  assignment: AssignmentRecord | null;
}

export interface EnvelopeInput {
  sub: string;
  envelope: object;
  version: number;
}

export interface CommitDrawInput {
  roomId: string;
  expectedMemberCount: number;
  expectedInputRevision: number;
  assignmentCiphertext: string;
  envelopes: EnvelopeInput[];
}

export interface CommitRepairInput {
  roomId: string;
  expectedVersion: number;
  expectedInputRevision: number;
  newVersion: number;
  assignmentCiphertext: string;
  envelopes: EnvelopeInput[];
  removedSub: string;
  remainingCount: number;
}

export interface Repository {
  createRoom(room: Room, member: Member): Promise<void>;
  getRoom(roomId: string): Promise<Room | null>;
  getMember(roomId: string, sub: string): Promise<Member | null>;
  listMembers(roomId: string): Promise<Member[]>;
  getRoomBundle(roomId: string): Promise<RoomBundle | null>;
  putKeys(roomId: string, sub: string, keys: KeysRecord): Promise<void>;
  putPreferences(roomId: string, sub: string, ciphertext: string): Promise<void>;
  joinRoom(roomId: string, member: Member, maxMembers: number, roomName: string): Promise<void>;
  commitDraw(input: CommitDrawInput): Promise<void>;
  commitRepair(input: CommitRepairInput): Promise<void>;
  listUserRooms(sub: string): Promise<UserRoom[]>;
  getAccountProfile(sub: string): Promise<AccountProfile>;
  listActivity(sub: string, limit: number): Promise<ActivityRecord[]>;
  recordActivity(sub: string, activity: ActivityRecord): Promise<void>;
  recordUnlock(input: RecordUnlockInput): Promise<void>;
}

export interface KmsAdapter {
  encrypt(plaintext: Uint8Array, encryptionContext: Record<string, string>): Promise<string>;
  decrypt(ciphertextBase64: string, encryptionContext: Record<string, string>): Promise<Uint8Array>;
}

export interface AppDeps {
  repository: Repository;
  kms: KmsAdapter;
  rng: Rng;
  now: () => string;
  generateRoomId: () => string;
}

export interface MemberView {
  sub: string;
  displayName: string;
  isOrganizer: boolean;
  hasKeys: boolean;
  hasPreferences: boolean;
  joinedAt: string;
}

export type PublicRoom = Omit<Room, 'inputRevision'>;

export interface RoomView {
  room: PublicRoom;
  members: MemberView[];
}

export interface StoredItem {
  PK: string;
  SK: string;
  [field: string]: unknown;
}

export interface HttpResponse {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
}

export interface HttpEvent {
  routeKey?: string;
  pathParameters?: Record<string, string | undefined>;
  body?: string | null;
  isBase64Encoded?: boolean;
  requestContext?: {
    authorizer?: {
      jwt?: {
        claims?: Record<string, unknown>;
      };
    };
  };
}

export type Handler = (event: HttpEvent) => Promise<HttpResponse>;
