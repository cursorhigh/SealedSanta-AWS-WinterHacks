import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  TransactWriteCommand,
} from '@aws-sdk/lib-dynamodb';
import type { TransactWriteCommandInput } from '@aws-sdk/lib-dynamodb';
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
  roomFromItem,
  roomItem,
  roomPk,
  userPk,
  userRoomFromItem,
  userRoomItem,
  userRoomSk,
} from './items';

const STATUS_CONDITION = 'attribute_exists(PK) AND #status = :open';

export interface DynamoRepositoryOptions {
  tableName: string;
  client?: DynamoDBDocumentClient;
}

function createDocumentClient(): DynamoDBDocumentClient {
  return DynamoDBDocumentClient.from(new DynamoDBClient({}));
}

const TRANSACTION_CONFLICT_CODES = new Set(['ConditionalCheckFailed', 'TransactionConflict']);

interface CancellationReason {
  Code?: string;
}

// DynamoDB reports transaction cancellations as a list of per-item reasons. Only conflict or
// failed-condition reasons are request conflicts; throttling, validation and internal failures
// must stay unexpected errors instead of becoming a misleading 409.
export function mapDynamoTransactionError(error: unknown): Error {
  if (!(error instanceof Error)) {
    return new Error('Unknown DynamoDB error');
  }
  if (error.name === 'ConditionalCheckFailedException') {
    return new ConditionalCheckFailedError(error.name);
  }
  if (error.name === 'TransactionCanceledException') {
    const reasons = (error as Error & { CancellationReasons?: CancellationReason[] })
      .CancellationReasons;
    if (Array.isArray(reasons)) {
      const codes = reasons.map((reason) =>
        typeof reason?.Code === 'string' ? reason.Code : '',
      );
      const hasConflict = codes.some((code) => TRANSACTION_CONFLICT_CODES.has(code));
      const onlyExpected = codes.every(
        (code) => code === '' || code === 'None' || TRANSACTION_CONFLICT_CODES.has(code),
      );
      if (hasConflict && onlyExpected) {
        return new ConditionalCheckFailedError(error.name);
      }
    }
    return error;
  }
  return error;
}

export function createDynamoRepository({
  tableName,
  client = createDocumentClient(),
}: DynamoRepositoryOptions): Repository {
  async function transact(
    items: NonNullable<TransactWriteCommandInput['TransactItems']>,
  ): Promise<void> {
    try {
      await client.send(new TransactWriteCommand({ TransactItems: items }));
    } catch (error) {
      throw mapDynamoTransactionError(error);
    }
  }

  async function queryPartition(pk: string, skPrefix?: string): Promise<StoredItem[]> {
    const items: StoredItem[] = [];
    let exclusiveStartKey: Record<string, unknown> | undefined;
    do {
      const response = await client.send(
        new QueryCommand({
          TableName: tableName,
          KeyConditionExpression:
            skPrefix === undefined ? 'PK = :pk' : 'PK = :pk AND begins_with(SK, :prefix)',
          ExpressionAttributeValues:
            skPrefix === undefined ? { ':pk': pk } : { ':pk': pk, ':prefix': skPrefix },
          ExclusiveStartKey: exclusiveStartKey,
          ConsistentRead: true,
        }),
      );
      items.push(...((response.Items ?? []) as StoredItem[]));
      exclusiveStartKey = response.LastEvaluatedKey;
    } while (exclusiveStartKey !== undefined);
    return items;
  }

  async function getItem(pk: string, sk: string): Promise<StoredItem | null> {
    const response = await client.send(
      new GetCommand({ TableName: tableName, Key: { PK: pk, SK: sk }, ConsistentRead: true }),
    );
    return response.Item === undefined ? null : (response.Item as StoredItem);
  }

  async function getRoom(roomId: string): Promise<Room | null> {
    const item = await getItem(roomPk(roomId), META_SK);
    return item ? roomFromItem(item) : null;
  }

  async function getMember(roomId: string, sub: string): Promise<Member | null> {
    const item = await getItem(roomPk(roomId), memberSk(sub));
    return item ? memberFromItem(item) : null;
  }

  async function listMembers(roomId: string): Promise<Member[]> {
    const items = await queryPartition(roomPk(roomId), MEMBER_SK_PREFIX);
    return items.map(memberFromItem);
  }

  async function getRoomBundle(roomId: string): Promise<RoomBundle | null> {
    return bundleFromItems(await queryPartition(roomPk(roomId)));
  }

  async function createRoom(room: Room, member: Member): Promise<void> {
    await transact([
      {
        Put: {
          TableName: tableName,
          Item: roomItem(room),
          ConditionExpression: 'attribute_not_exists(PK)',
        },
      },
      {
        Put: {
          TableName: tableName,
          Item: memberItem(room.roomId, member),
          ConditionExpression: 'attribute_not_exists(PK)',
        },
      },
      {
        Put: {
          TableName: tableName,
          Item: userRoomItem(room.organizerSub, {
            roomId: room.roomId,
            role: 'host',
            joinedAt: member.joinedAt,
          }),
        },
      },
      {
        Put: {
          TableName: tableName,
          Item: activityItem(room.organizerSub, {
            id: `room_created:${room.roomId}`,
            type: 'room_created',
            roomId: room.roomId,
            roomName: room.name,
            at: room.createdAt,
          }),
        },
      },
    ]);
  }

  async function putKeys(roomId: string, sub: string, keys: KeysRecord): Promise<void> {
    await transact([
      {
        Update: {
          TableName: tableName,
          Key: { PK: roomPk(roomId), SK: META_SK },
          ConditionExpression: STATUS_CONDITION,
          UpdateExpression:
            'SET inputRevision = if_not_exists(inputRevision, :zero) + :one',
          ExpressionAttributeNames: { '#status': 'status' },
          ExpressionAttributeValues: { ':open': 'open', ':zero': 0, ':one': 1 },
        },
      },
      {
        ConditionCheck: {
          TableName: tableName,
          Key: { PK: roomPk(roomId), SK: memberSk(sub) },
          ConditionExpression: 'attribute_exists(PK)',
        },
      },
      { Put: { TableName: tableName, Item: keysItem(roomId, sub, keys) } },
    ]);
  }

  async function putPreferences(roomId: string, sub: string, ciphertext: string): Promise<void> {
    await transact([
      {
        Update: {
          TableName: tableName,
          Key: { PK: roomPk(roomId), SK: META_SK },
          ConditionExpression: STATUS_CONDITION,
          UpdateExpression:
            'SET inputRevision = if_not_exists(inputRevision, :zero) + :one',
          ExpressionAttributeNames: { '#status': 'status' },
          ExpressionAttributeValues: { ':open': 'open', ':zero': 0, ':one': 1 },
        },
      },
      {
        ConditionCheck: {
          TableName: tableName,
          Key: { PK: roomPk(roomId), SK: memberSk(sub) },
          ConditionExpression: 'attribute_exists(PK)',
        },
      },
      { Put: { TableName: tableName, Item: prefItem(roomId, sub, ciphertext) } },
    ]);
  }

  async function joinRoom(
    roomId: string,
    member: Member,
    maxMembers: number,
    roomName: string,
  ): Promise<void> {
    await transact([
      {
        Put: {
          TableName: tableName,
          Item: memberItem(roomId, member),
          ConditionExpression: 'attribute_not_exists(PK)',
        },
      },
      {
        Update: {
          TableName: tableName,
          Key: { PK: roomPk(roomId), SK: META_SK },
          ConditionExpression:
            'attribute_exists(PK) AND #status = :open AND memberCount < :maxMembers',
          UpdateExpression: 'SET memberCount = memberCount + :one',
          ExpressionAttributeNames: { '#status': 'status' },
          ExpressionAttributeValues: { ':open': 'open', ':maxMembers': maxMembers, ':one': 1 },
        },
      },
      {
        Put: {
          TableName: tableName,
          Item: userRoomItem(member.sub, {
            roomId,
            role: 'member',
            joinedAt: member.joinedAt,
          }),
        },
      },
      {
        Put: {
          TableName: tableName,
          Item: activityItem(member.sub, {
            id: `room_joined:${roomId}`,
            type: 'room_joined',
            roomId,
            roomName,
            at: member.joinedAt,
          }),
        },
      },
    ]);
  }

  async function commitDraw(input: CommitDrawInput): Promise<void> {
    await transact([
      {
        Put: {
          TableName: tableName,
          Item: assignmentItem(input.roomId, input.assignmentCiphertext, 1),
          ConditionExpression: 'attribute_not_exists(PK)',
        },
      },
      ...input.envelopes.map((envelope) => ({
        Put: {
          TableName: tableName,
          Item: envelopeItem(
            input.roomId,
            envelope.sub,
            envelope.envelope,
            envelope.version,
          ),
          ConditionExpression: 'attribute_not_exists(PK)',
        },
      })),
      {
        Update: {
          TableName: tableName,
          Key: { PK: roomPk(input.roomId), SK: META_SK },
          ConditionExpression:
            'attribute_exists(PK) AND #status = :open AND memberCount = :expectedMembers' +
            ' AND (attribute_not_exists(inputRevision) OR inputRevision = :expectedInputRevision)',
          UpdateExpression: 'SET #status = :drawn, #version = :version',
          ExpressionAttributeNames: { '#status': 'status', '#version': 'version' },
          ExpressionAttributeValues: {
            ':open': 'open',
            ':drawn': 'drawn',
            ':version': 1,
            ':expectedMembers': input.expectedMemberCount,
            ':expectedInputRevision': input.expectedInputRevision,
          },
        },
      },
    ]);
  }

  async function commitRepair(input: CommitRepairInput): Promise<void> {
    await transact([
      {
        Put: {
          TableName: tableName,
          Item: assignmentItem(input.roomId, input.assignmentCiphertext, input.newVersion),
          ConditionExpression: 'attribute_exists(PK)',
        },
      },
      ...input.envelopes.map((envelope) => ({
        Put: {
          TableName: tableName,
          Item: envelopeItem(
            input.roomId,
            envelope.sub,
            envelope.envelope,
            envelope.version,
          ),
          ConditionExpression: 'attribute_exists(PK)',
        },
      })),
      {
        Delete: {
          TableName: tableName,
          Key: { PK: roomPk(input.roomId), SK: memberSk(input.removedSub) },
          ConditionExpression: 'attribute_exists(PK)',
        },
      },
      {
        Delete: {
          TableName: tableName,
          Key: { PK: roomPk(input.roomId), SK: keysSk(input.removedSub) },
        },
      },
      {
        Delete: {
          TableName: tableName,
          Key: { PK: roomPk(input.roomId), SK: prefSk(input.removedSub) },
        },
      },
      {
        Delete: {
          TableName: tableName,
          Key: { PK: roomPk(input.roomId), SK: envelopeSk(input.removedSub) },
        },
      },
      {
        Delete: {
          TableName: tableName,
          Key: { PK: userPk(input.removedSub), SK: userRoomSk(input.roomId) },
        },
      },
      {
        Update: {
          TableName: tableName,
          Key: { PK: roomPk(input.roomId), SK: META_SK },
          ConditionExpression:
            'attribute_exists(PK) AND #status = :drawn AND #version = :expectedVersion' +
            ' AND (attribute_not_exists(inputRevision) OR inputRevision = :expectedInputRevision)',
          UpdateExpression: 'SET #version = :newVersion, memberCount = :remainingCount',
          ExpressionAttributeNames: { '#status': 'status', '#version': 'version' },
          ExpressionAttributeValues: {
            ':drawn': 'drawn',
            ':expectedVersion': input.expectedVersion,
            ':newVersion': input.newVersion,
            ':remainingCount': input.remainingCount,
            ':expectedInputRevision': input.expectedInputRevision,
          },
        },
      },
    ]);
  }

  async function listUserRooms(sub: string): Promise<UserRoom[]> {
    const items = await queryPartition(userPk(sub), USER_ROOM_SK_PREFIX);
    return items.map(userRoomFromItem);
  }

  async function getAccountProfile(sub: string): Promise<AccountProfile> {
    return accountProfileFromItem(await getItem(userPk(sub), PROFILE_SK));
  }

  async function listActivity(sub: string, limit: number): Promise<ActivityRecord[]> {
    if (!Number.isInteger(limit) || limit < 1) {
      return [];
    }
    const response = await client.send(
      new QueryCommand({
        TableName: tableName,
        KeyConditionExpression: 'PK = :pk AND begins_with(SK, :prefix)',
        ExpressionAttributeValues: { ':pk': userPk(sub), ':prefix': ACTIVITY_SK_PREFIX },
        ScanIndexForward: false,
        Limit: limit,
        ConsistentRead: true,
      }),
    );
    return ((response.Items ?? []) as StoredItem[]).map(activityFromItem);
  }

  async function recordActivity(sub: string, activity: ActivityRecord): Promise<void> {
    await client.send(
      new PutCommand({ TableName: tableName, Item: activityItem(sub, activity) }),
    );
  }

  async function recordUnlock(input: RecordUnlockInput): Promise<void> {
    await transact([
      {
        Update: {
          TableName: tableName,
          Key: { PK: userPk(input.sub), SK: PROFILE_SK },
          UpdateExpression:
            'SET lastUnlockAt = :at, lastUnlockRoomId = :roomId, lastUnlockRoomName = :roomName',
          ExpressionAttributeValues: {
            ':at': input.at,
            ':roomId': input.roomId,
            ':roomName': input.roomName,
          },
        },
      },
      {
        Put: {
          TableName: tableName,
          Item: activityItem(input.sub, {
            id: input.activityId,
            type: 'result_unlocked',
            roomId: input.roomId,
            roomName: input.roomName,
            at: input.at,
          }),
        },
      },
    ]);
  }

  return {
    createRoom,
    getRoom,
    getMember,
    listMembers,
    getRoomBundle,
    putKeys,
    putPreferences,
    joinRoom,
    commitDraw,
    commitRepair,
    listUserRooms,
    getAccountProfile,
    listActivity,
    recordActivity,
    recordUnlock,
  };
}
