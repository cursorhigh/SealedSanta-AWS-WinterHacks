import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSeededRng } from '../core/rng';
import { openEnvelope } from '../crypto/envelope';
import {
  exportPublicJwk,
  generateKeyPair,
  unwrapPrivateKey,
  wrapPrivateKey,
} from '../crypto/keys';
import { createApp } from './app';
import type { App } from './app';
import { createFakeKms } from './kms/fake';
import { createMemoryRepository } from './repository/memory';
import type { MemoryRepository } from './repository/memory';
import type { HttpEvent, HttpResponse, Repository, RoomView } from './types';

const PASSPHRASE = 'correct horse battery staple';
const FIXED_NOW = '2026-01-01T00:00:00.000Z';

interface TestUser {
  sub: string;
  displayName: string;
  publicKeyJwk: unknown;
  wrappedPrivateKey: unknown;
}

interface Preferences {
  wishlist: string;
  exclusions: string[];
}

interface OpenedResult {
  receiverName: string;
  wishlist: string;
  budget: number;
  version: number;
}

interface AccountResponse {
  account: {
    sub: string;
    email: string | null;
    lastUnlockAt: string | null;
    lastUnlockRoomId: string | null;
    lastUnlockRoomName: string | null;
  };
  rooms: Array<{
    roomId: string;
    name: string;
    role: 'host' | 'member';
    status: 'open' | 'drawn';
    budget: number;
    memberCount: number;
    version: number;
    joinedAt: string;
  }>;
  activity: Array<{
    id: string;
    type: string;
    roomId: string;
    roomName: string;
    at: string;
  }>;
}

async function createUsers(count: number): Promise<TestUser[]> {
  const users: TestUser[] = [];
  for (let index = 0; index < count; index += 1) {
    const pair = await generateKeyPair();
    users.push({
      sub: `user-${index + 1}`,
      displayName: `User ${String.fromCharCode(65 + index)}`,
      publicKeyJwk: await exportPublicJwk(pair.publicKey),
      wrappedPrivateKey: await wrapPrivateKey(pair.privateKey, PASSPHRASE),
    });
  }
  return users;
}

const USERS = await createUsers(6);
const PRIVATE_KEYS = new Map<string, Awaited<ReturnType<typeof unwrapPrivateKey>>>();

async function privateKeyFor(user: TestUser): Promise<Awaited<ReturnType<typeof unwrapPrivateKey>>> {
  const cached = PRIVATE_KEYS.get(user.sub);
  if (cached) {
    return cached;
  }
  const key = await unwrapPrivateKey(user.wrappedPrivateKey, PASSPHRASE);
  PRIVATE_KEYS.set(user.sub, key);
  return key;
}

interface EventOptions {
  sub?: string;
  email?: string;
  body?: unknown;
  rawBody?: string;
  pathParameters?: Record<string, string>;
}

function httpEvent(options: EventOptions): HttpEvent {
  const event: HttpEvent = {};
  if (options.sub !== undefined) {
    const claims: Record<string, unknown> = { sub: options.sub };
    if (options.email !== undefined) {
      claims.email = options.email;
    }
    event.requestContext = { authorizer: { jwt: { claims } } };
  }
  if (options.rawBody !== undefined) {
    event.body = options.rawBody;
  } else if (options.body !== undefined) {
    event.body = JSON.stringify(options.body);
  }
  if (options.pathParameters !== undefined) {
    event.pathParameters = options.pathParameters;
  }
  return event;
}

interface Api {
  createRoom(sub: string, body: unknown): Promise<HttpResponse>;
  joinRoom(sub: string, roomId: string, body: unknown): Promise<HttpResponse>;
  getRoom(sub: string, roomId: string): Promise<HttpResponse>;
  putKeys(sub: string, roomId: string, body: unknown): Promise<HttpResponse>;
  putPreferences(sub: string, roomId: string, body: unknown): Promise<HttpResponse>;
  draw(sub: string, roomId: string): Promise<HttpResponse>;
  dropMember(sub: string, roomId: string, targetSub: string): Promise<HttpResponse>;
  getResult(sub: string, roomId: string): Promise<HttpResponse>;
  getAccount(sub: string, email?: string): Promise<HttpResponse>;
  recordUnlock(sub: string, roomId: string, body: unknown): Promise<HttpResponse>;
}

function createApi(app: App): Api {
  return {
    createRoom: (sub, body) => app.createRoom(httpEvent({ sub, body })),
    joinRoom: (sub, roomId, body) =>
      app.joinRoom(httpEvent({ sub, body, pathParameters: { id: roomId } })),
    getRoom: (sub, roomId) => app.getRoom(httpEvent({ sub, pathParameters: { id: roomId } })),
    putKeys: (sub, roomId, body) =>
      app.putKeys(httpEvent({ sub, body, pathParameters: { id: roomId } })),
    putPreferences: (sub, roomId, body) =>
      app.putPreferences(httpEvent({ sub, body, pathParameters: { id: roomId } })),
    draw: (sub, roomId) => app.draw(httpEvent({ sub, pathParameters: { id: roomId } })),
    dropMember: (sub, roomId, targetSub) =>
      app.dropMember(
        httpEvent({ sub, pathParameters: { id: roomId, sub: targetSub } }),
      ),
    getResult: (sub, roomId) =>
      app.getResult(httpEvent({ sub, pathParameters: { id: roomId } })),
    getAccount: (sub, email) => app.getAccount(httpEvent({ sub, email })),
    recordUnlock: (sub, roomId, body) =>
      app.recordUnlock(httpEvent({ sub, body, pathParameters: { id: roomId } })),
  };
}

interface Harness {
  repository: MemoryRepository;
  app: App;
  api: Api;
}

function createHarness(seed: number, now: () => string = () => FIXED_NOW): Harness {
  const repository = createMemoryRepository();
  let counter = 0;
  const app = createApp({
    repository,
    kms: createFakeKms(),
    rng: createSeededRng(seed),
    now,
    generateRoomId: () => `room${(counter += 1).toString(36).padStart(18, '0')}`,
  });
  return { repository, app, api: createApi(app) };
}

function bodyOf<T>(response: HttpResponse): T {
  return JSON.parse(response.body) as T;
}

function expectError(response: HttpResponse, statusCode: number, code: string): void {
  assert.equal(response.statusCode, statusCode);
  const body = bodyOf<{ code: string }>(response);
  assert.equal(body.code, code);
}

interface SetupOptions {
  name?: string;
  budget?: number;
  preferences?: Map<string, Preferences>;
}

async function setupRoom(
  api: Api,
  users: readonly TestUser[],
  options: SetupOptions = {},
): Promise<string> {
  const organizer = users[0];
  const created = await api.createRoom(organizer.sub, {
    name: options.name ?? 'Office party',
    budget: options.budget ?? 25,
    displayName: organizer.displayName,
  });
  assert.equal(created.statusCode, 201);
  const roomId = bodyOf<RoomView>(created).room.roomId;
  for (const user of users.slice(1)) {
    const joined = await api.joinRoom(user.sub, roomId, { displayName: user.displayName });
    assert.equal(joined.statusCode, 200);
  }
  for (const user of users) {
    const keysResponse = await api.putKeys(user.sub, roomId, {
      publicKeyJwk: user.publicKeyJwk,
      wrappedPrivateKey: user.wrappedPrivateKey,
    });
    assert.equal(keysResponse.statusCode, 204);
    const preferences = options.preferences?.get(user.sub) ?? {
      wishlist: `Wishlist for ${user.displayName}`,
      exclusions: [],
    };
    assert.equal((await api.putPreferences(user.sub, roomId, preferences)).statusCode, 204);
  }
  const drawn = await api.draw(organizer.sub, roomId);
  assert.equal(drawn.statusCode, 200);
  assert.deepEqual(bodyOf(drawn), { version: 1 });
  return roomId;
}

async function readResult(
  api: Api,
  roomId: string,
  user: TestUser,
): Promise<OpenedResult> {
  const response = await api.getResult(user.sub, roomId);
  assert.equal(response.statusCode, 200);
  const body = bodyOf<{
    envelope: Record<string, unknown>;
    wrappedPrivateKey: unknown;
    version: number;
  }>(response);
  const payload = await openEnvelope(body.envelope, await privateKeyFor(user), {
    roomId,
    giverSub: user.sub,
    version: body.version,
  });
  return {
    receiverName: payload.receiverName,
    wishlist: payload.wishlist,
    budget: payload.budget,
    version: payload.version,
  };
}

async function readResults(
  api: Api,
  roomId: string,
  users: readonly TestUser[],
): Promise<Map<string, OpenedResult>> {
  const results = new Map<string, OpenedResult>();
  for (const user of users) {
    results.set(user.sub, await readResult(api, roomId, user));
  }
  return results;
}

test('draw and result flow produces a valid sealed assignment', async () => {
  const harness = createHarness(3);
  const users = USERS.slice(0, 5);
  const [a, b, c, d, e] = users;
  const preferences = new Map<string, Preferences>([
    [a.sub, { wishlist: 'Wishlist for User A (snowglobe)', exclusions: [c.sub] }],
    [b.sub, { wishlist: 'Wishlist for User B', exclusions: [] }],
    [c.sub, { wishlist: 'Wishlist for User C', exclusions: [] }],
    [d.sub, { wishlist: 'Wishlist for User D', exclusions: [b.sub] }],
    [e.sub, { wishlist: 'Wishlist for User E', exclusions: [] }],
  ]);

  const created = await harness.api.createRoom(a.sub, {
    name: '  Winter party  ',
    budget: 25,
    displayName: a.displayName,
  });
  assert.equal(created.statusCode, 201);
  const createdView = bodyOf<RoomView>(created);
  assert.match(createdView.room.roomId, /^[A-Za-z0-9_-]{22}$/);
  assert.deepEqual(createdView.room, {
    roomId: createdView.room.roomId,
    name: 'Winter party',
    budget: 25,
    organizerSub: a.sub,
    status: 'open',
    version: 0,
    memberCount: 1,
    createdAt: FIXED_NOW,
  });
  assert.deepEqual(createdView.members, [
    {
      sub: a.sub,
      displayName: a.displayName,
      isOrganizer: true,
      hasKeys: false,
      hasPreferences: false,
      joinedAt: FIXED_NOW,
    },
  ]);
  const roomId = createdView.room.roomId;

  for (const user of users.slice(1)) {
    const joined = await harness.api.joinRoom(user.sub, roomId, {
      displayName: user.displayName,
    });
    assert.equal(joined.statusCode, 200);
    assert.equal(
      bodyOf<RoomView>(joined).room.memberCount,
      users.indexOf(user) + 1,
    );
  }

  const rejoined = await harness.api.joinRoom(b.sub, roomId, { displayName: b.displayName });
  assert.equal(rejoined.statusCode, 200);
  assert.equal(bodyOf<RoomView>(rejoined).room.memberCount, 5);
  assert.equal(bodyOf<RoomView>(rejoined).members.length, 5);

  for (const user of users) {
    const keysResponse = await harness.api.putKeys(user.sub, roomId, {
      publicKeyJwk: user.publicKeyJwk,
      wrappedPrivateKey: user.wrappedPrivateKey,
    });
    assert.equal(keysResponse.statusCode, 204);
    const prefResponse = await harness.api.putPreferences(
      user.sub,
      roomId,
      preferences.get(user.sub),
    );
    assert.equal(prefResponse.statusCode, 204);
  }

  const roomResponse = await harness.api.getRoom(c.sub, roomId);
  assert.equal(roomResponse.statusCode, 200);
  const openView = bodyOf<RoomView>(roomResponse);
  assert.equal(openView.room.memberCount, 5);
  assert.deepEqual(
    openView.members.map((member) => member.sub),
    users.map((user) => user.sub).sort(),
  );
  for (const member of openView.members) {
    assert.equal(member.isOrganizer, member.sub === a.sub);
    assert.equal(member.hasKeys, true);
    assert.equal(member.hasPreferences, true);
    assert.equal(member.joinedAt, FIXED_NOW);
  }

  const drawn = await harness.api.draw(a.sub, roomId);
  assert.equal(drawn.statusCode, 200);
  assert.deepEqual(bodyOf(drawn), { version: 1 });

  const drawnView = bodyOf<RoomView>(await harness.api.getRoom(e.sub, roomId));
  assert.equal(drawnView.room.status, 'drawn');
  assert.equal(drawnView.room.version, 1);
  assert.equal(drawnView.room.memberCount, 5);

  const results = await readResults(harness.api, roomId, users);
  const subByName = new Map(users.map((user) => [user.displayName, user.sub]));
  const receiverByGiver = new Map<string, string>();
  for (const [giverSub, payload] of results) {
    const receiverSub = subByName.get(payload.receiverName);
    assert.ok(receiverSub, `unknown receiver name ${payload.receiverName}`);
    assert.notEqual(receiverSub, giverSub);
    receiverByGiver.set(giverSub, receiverSub);
    assert.equal(payload.wishlist, preferences.get(receiverSub)?.wishlist);
    assert.equal(payload.budget, 25);
    assert.equal(payload.version, 1);
  }
  assert.equal(receiverByGiver.size, users.length);
  assert.equal(new Set(receiverByGiver.values()).size, users.length);
  for (const [giverSub, receiverSub] of receiverByGiver) {
    for (const [x, y] of [
      [a.sub, c.sub],
      [d.sub, b.sub],
    ]) {
      assert.ok(
        !((giverSub === x && receiverSub === y) || (giverSub === y && receiverSub === x)),
        'excluded pair was assigned',
      );
    }
  }
});

test('storage and room views contain no plaintext or key material', async () => {
  const harness = createHarness(5);
  const users = USERS.slice(0, 4);
  const preferences = new Map<string, Preferences>(
    users.map((user) => [
      user.sub,
      { wishlist: `Wishlist for ${user.displayName} snowglobe`, exclusions: [] },
    ]),
  );
  const roomId = await setupRoom(harness.api, users, { preferences });

  const snapshot = harness.repository.snapshot();
  const serialized = JSON.stringify(snapshot);
  assert.ok(serialized.includes('ROOM#'));
  assert.ok(!serialized.includes('snowglobe'));
  assert.ok(!serialized.includes('Wishlist for'));

  const assignmentItems = snapshot.filter((item) => item.SK === 'ASSIGNMENT');
  assert.equal(assignmentItems.length, 1);
  assert.deepEqual(Object.keys(assignmentItems[0]).sort(), [
    'PK',
    'SK',
    'ciphertext',
    'version',
  ]);
  assert.equal(assignmentItems[0].version, 1);
  assert.equal(assignmentItems[0].PK, `ROOM#${roomId}`);

  const prefItems = snapshot.filter((item) => item.SK.startsWith('PREF#'));
  assert.equal(prefItems.length, users.length);
  for (const item of prefItems) {
    assert.deepEqual(Object.keys(item).sort(), ['PK', 'SK', 'ciphertext']);
  }

  const envelopeItems = snapshot.filter((item) => item.SK.startsWith('ENVELOPE#'));
  assert.equal(envelopeItems.length, users.length);
  for (const item of envelopeItems) {
    assert.deepEqual(Object.keys(item).sort(), ['PK', 'SK', 'envelope', 'version']);
  }

  const roomResponse = await harness.api.getRoom(users[0].sub, roomId);
  assert.equal(roomResponse.statusCode, 200);
  for (const forbidden of [
    'snowglobe',
    'Wishlist',
    'ciphertext',
    'publicKeyJwk',
    'wrappedPrivateKey',
    'envelope',
  ]) {
    assert.ok(!roomResponse.body.includes(forbidden), `room view leaked ${forbidden}`);
  }
});

test('rejects unauthenticated, non-member and non-organizer calls', async () => {
  const harness = createHarness(7);
  const users = USERS.slice(0, 4);
  const [a, b, c] = users;
  const created = await harness.api.createRoom(a.sub, {
    name: 'Room',
    displayName: a.displayName,
  });
  assert.equal(created.statusCode, 201);
  const roomId = bodyOf<RoomView>(created).room.roomId;
  assert.equal(
    (await harness.api.joinRoom(b.sub, roomId, { displayName: b.displayName })).statusCode,
    200,
  );

  const anonymousCalls = [
    harness.app.createRoom(httpEvent({ body: { name: 'Room', displayName: 'Anon' } })),
    harness.app.joinRoom(
      httpEvent({ body: { displayName: 'Anon' }, pathParameters: { id: roomId } }),
    ),
    harness.app.getRoom(httpEvent({ pathParameters: { id: roomId } })),
    harness.app.putKeys(httpEvent({ body: {}, pathParameters: { id: roomId } })),
    harness.app.putPreferences(httpEvent({ body: {}, pathParameters: { id: roomId } })),
    harness.app.draw(httpEvent({ pathParameters: { id: roomId } })),
    harness.app.dropMember(httpEvent({ pathParameters: { id: roomId, sub: b.sub } })),
    harness.app.getResult(httpEvent({ pathParameters: { id: roomId } })),
  ];
  for (const response of await Promise.all(anonymousCalls)) {
    expectError(response, 401, 'unauthorized');
  }

  expectError(await harness.api.getRoom(c.sub, roomId), 403, 'not_a_member');
  expectError(
    await harness.api.putKeys(c.sub, roomId, {
      publicKeyJwk: c.publicKeyJwk,
      wrappedPrivateKey: c.wrappedPrivateKey,
    }),
    403,
    'not_a_member',
  );
  expectError(
    await harness.api.putPreferences(c.sub, roomId, { wishlist: '', exclusions: [] }),
    403,
    'not_a_member',
  );
  expectError(await harness.api.getResult(c.sub, roomId), 403, 'not_a_member');
  expectError(await harness.api.draw(b.sub, roomId), 403, 'organizer_only');
  expectError(await harness.api.dropMember(b.sub, roomId, a.sub), 403, 'organizer_only');

  for (const user of [a, b]) {
    assert.equal(
      (
        await harness.api.putKeys(user.sub, roomId, {
          publicKeyJwk: user.publicKeyJwk,
          wrappedPrivateKey: user.wrappedPrivateKey,
        })
      ).statusCode,
      204,
    );
    assert.equal(
      (await harness.api.putPreferences(user.sub, roomId, { wishlist: '', exclusions: [] }))
        .statusCode,
      204,
    );
  }
  assert.equal((await harness.api.draw(a.sub, roomId)).statusCode, 200);
  expectError(await harness.api.dropMember(a.sub, roomId, a.sub), 400, 'cannot_drop_organizer');
  expectError(await harness.api.dropMember(a.sub, roomId, 'missing-user'), 404, 'member_not_found');
  expectError(await harness.api.dropMember(b.sub, roomId, a.sub), 403, 'organizer_only');
  expectError(await harness.api.draw(b.sub, roomId), 403, 'organizer_only');
});

test('room lifecycle locks keys, preferences, joins and draws', async () => {
  const harness = createHarness(9);
  const users = USERS.slice(0, 4);
  const [a, b, c, d] = users;
  const created = await harness.api.createRoom(a.sub, {
    name: 'Room',
    displayName: a.displayName,
  });
  const roomId = bodyOf<RoomView>(created).room.roomId;

  expectError(await harness.api.draw(a.sub, roomId), 409, 'not_enough_members');
  assert.equal(
    (await harness.api.joinRoom(b.sub, roomId, { displayName: b.displayName })).statusCode,
    200,
  );
  assert.equal(
    (await harness.api.joinRoom(c.sub, roomId, { displayName: c.displayName })).statusCode,
    200,
  );

  assert.equal(
    (
      await harness.api.putKeys(a.sub, roomId, {
        publicKeyJwk: a.publicKeyJwk,
        wrappedPrivateKey: a.wrappedPrivateKey,
      })
    ).statusCode,
    204,
  );
  assert.equal(
    (await harness.api.putPreferences(a.sub, roomId, { wishlist: '', exclusions: [] }))
      .statusCode,
    204,
  );
  expectError(await harness.api.draw(a.sub, roomId), 409, 'keys_missing');
  expectError(await harness.api.dropMember(a.sub, roomId, b.sub), 409, 'not_drawn');

  for (const user of [b, c]) {
    assert.equal(
      (
        await harness.api.putKeys(user.sub, roomId, {
          publicKeyJwk: user.publicKeyJwk,
          wrappedPrivateKey: user.wrappedPrivateKey,
        })
      ).statusCode,
      204,
    );
    if (user.sub !== b.sub) {
      assert.equal(
        (await harness.api.putPreferences(user.sub, roomId, { wishlist: '', exclusions: [] }))
          .statusCode,
        204,
      );
    }
  }

  assert.equal((await harness.api.draw(a.sub, roomId)).statusCode, 200);
  expectError(await harness.api.draw(a.sub, roomId), 409, 'already_drawn');
  expectError(
    await harness.api.putKeys(a.sub, roomId, {
      publicKeyJwk: a.publicKeyJwk,
      wrappedPrivateKey: a.wrappedPrivateKey,
    }),
    409,
    'room_closed',
  );
  expectError(
    await harness.api.putPreferences(a.sub, roomId, { wishlist: '', exclusions: [] }),
    409,
    'room_closed',
  );
  expectError(
    await harness.api.joinRoom(d.sub, roomId, { displayName: d.displayName }),
    409,
    'room_closed',
  );
  const rejoin = await harness.api.joinRoom(b.sub, roomId, { displayName: b.displayName });
  assert.equal(rejoin.statusCode, 200);
  assert.equal(bodyOf<RoomView>(rejoin).room.status, 'drawn');

  const blockedHarness = createHarness(10);
  const [x, y, z] = users;
  const blockedPreferences = new Map<string, Preferences>([
    [x.sub, { wishlist: '', exclusions: [y.sub, z.sub] }],
    [y.sub, { wishlist: '', exclusions: [x.sub, z.sub] }],
    [z.sub, { wishlist: '', exclusions: [x.sub, y.sub] }],
  ]);
  const blockedCreated = await blockedHarness.api.createRoom(x.sub, {
    name: 'Blocked',
    displayName: x.displayName,
  });
  const blockedRoomId = bodyOf<RoomView>(blockedCreated).room.roomId;
  for (const user of [y, z]) {
    assert.equal(
      (
        await blockedHarness.api.joinRoom(user.sub, blockedRoomId, {
          displayName: user.displayName,
        })
      ).statusCode,
      200,
    );
  }
  for (const user of [x, y, z]) {
    assert.equal(
      (
        await blockedHarness.api.putKeys(user.sub, blockedRoomId, {
          publicKeyJwk: user.publicKeyJwk,
          wrappedPrivateKey: user.wrappedPrivateKey,
        })
      ).statusCode,
      204,
    );
    assert.equal(
      (
        await blockedHarness.api.putPreferences(
          user.sub,
          blockedRoomId,
          blockedPreferences.get(user.sub),
        )
      ).statusCode,
      204,
    );
  }
  expectError(await blockedHarness.api.draw(x.sub, blockedRoomId), 409, 'no_valid_draw');
  const blockedView = bodyOf<RoomView>(
    await blockedHarness.api.getRoom(x.sub, blockedRoomId),
  );
  assert.equal(blockedView.room.status, 'open');
  assert.equal(blockedView.room.version, 0);
});

test('validates request input at the boundary', async () => {
  const harness = createHarness(11);
  const users = USERS.slice(0, 4);
  const [a, b, c, d] = users;

  expectError(
    await harness.api.createRoom(a.sub, { name: '', displayName: 'A' }),
    400,
    'invalid_input',
  );
  expectError(
    await harness.api.createRoom(a.sub, { name: 'x'.repeat(61), displayName: 'A' }),
    400,
    'invalid_input',
  );
  expectError(
    await harness.api.createRoom(a.sub, { name: 'bad\u0000name', displayName: 'A' }),
    400,
    'invalid_input',
  );
  expectError(
    await harness.api.createRoom(a.sub, { name: 'Room', displayName: '   ' }),
    400,
    'invalid_input',
  );
  expectError(
    await harness.api.createRoom(a.sub, { name: 'Room', displayName: 'x'.repeat(41) }),
    400,
    'invalid_input',
  );
  expectError(
    await harness.api.createRoom(a.sub, {
      name: 'Room',
      budget: '25',
      displayName: 'A',
    }),
    400,
    'invalid_input',
  );
  expectError(
    await harness.api.createRoom(a.sub, { name: 'Room', budget: 25.5, displayName: 'A' }),
    400,
    'invalid_input',
  );
  expectError(
    await harness.api.createRoom(a.sub, { name: 'Room', budget: -1, displayName: 'A' }),
    400,
    'invalid_input',
  );
  expectError(
    await harness.api.createRoom(a.sub, { name: 'Room', budget: 1_000_001, displayName: 'A' }),
    400,
    'invalid_input',
  );
  expectError(
    await harness.api.createRoom(a.sub, { name: 'Room', displayName: 'A', extra: true }),
    400,
    'invalid_input',
  );
  expectError(
    await harness.api.createRoom(a.sub, { displayName: 'A' }),
    400,
    'invalid_input',
  );
  expectError(
    await harness.app.createRoom(httpEvent({ sub: a.sub, rawBody: '{bad json' })),
    400,
    'invalid_json',
  );
  expectError(
    await harness.app.createRoom(httpEvent({ sub: a.sub })),
    400,
    'invalid_body',
  );
  expectError(
    await harness.app.createRoom(httpEvent({ sub: a.sub, rawBody: '[]' })),
    400,
    'invalid_body',
  );

  const created = await harness.api.createRoom(a.sub, {
    name: 'Room',
    displayName: a.displayName,
  });
  assert.equal(created.statusCode, 201);
  const createdRoom = bodyOf<RoomView>(created).room;
  assert.equal(createdRoom.budget, 0);
  const roomId = createdRoom.roomId;
  assert.equal(
    (await harness.api.joinRoom(b.sub, roomId, { displayName: b.displayName })).statusCode,
    200,
  );
  assert.equal(
    (await harness.api.joinRoom(c.sub, roomId, { displayName: c.displayName })).statusCode,
    200,
  );

  expectError(
    await harness.api.joinRoom(d.sub, roomId, { displayName: 'x'.repeat(41) }),
    400,
    'invalid_input',
  );
  expectError(
    await harness.api.joinRoom(d.sub, roomId, { displayName: 'D', extra: 1 }),
    400,
    'invalid_input',
  );

  const publicKeyJwk = a.publicKeyJwk as Record<string, unknown>;
  const wrappedPrivateKey = a.wrappedPrivateKey as Record<string, unknown>;
  const badJwk = { ...publicKeyJwk, d: 'private-part' };
  const badWrapped = { ...wrappedPrivateKey, iterations: 1 };
  expectError(
    await harness.api.putKeys(a.sub, roomId, {
      publicKeyJwk: badJwk,
      wrappedPrivateKey,
    }),
    400,
    'invalid_input',
  );
  expectError(
    await harness.api.putKeys(a.sub, roomId, {
      publicKeyJwk,
      wrappedPrivateKey: badWrapped,
    }),
    400,
    'invalid_input',
  );
  expectError(
    await harness.api.putKeys(a.sub, roomId, {
      publicKeyJwk,
      wrappedPrivateKey,
      extra: true,
    }),
    400,
    'invalid_input',
  );
  expectError(
    await harness.api.putKeys(a.sub, roomId, { publicKeyJwk }),
    400,
    'invalid_input',
  );

  expectError(
    await harness.api.putPreferences(a.sub, roomId, { wishlist: '', exclusions: [a.sub] }),
    400,
    'invalid_input',
  );
  expectError(
    await harness.api.putPreferences(a.sub, roomId, { wishlist: '', exclusions: [d.sub] }),
    400,
    'invalid_input',
  );
  expectError(
    await harness.api.putPreferences(a.sub, roomId, {
      wishlist: '',
      exclusions: [b.sub, b.sub],
    }),
    400,
    'invalid_input',
  );
  expectError(
    await harness.api.putPreferences(a.sub, roomId, {
      wishlist: 'x'.repeat(501),
      exclusions: [],
    }),
    400,
    'invalid_input',
  );
  expectError(
    await harness.api.putPreferences(a.sub, roomId, {
      wishlist: 'bad\u0000wish',
      exclusions: [],
    }),
    400,
    'invalid_input',
  );
  expectError(
    await harness.api.putPreferences(a.sub, roomId, {
      wishlist: 'spoof\u202eemordnilap',
      exclusions: [],
    }),
    400,
    'invalid_input',
  );
  expectError(
    await harness.api.joinRoom(d.sub, roomId, { displayName: 'D\u2066spoof' }),
    400,
    'invalid_input',
  );
  for (const spoof of ['\u061cmark', 'left\u200eto', 'right\u200fto']) {
    expectError(
      await harness.api.putPreferences(a.sub, roomId, { wishlist: spoof, exclusions: [] }),
      400,
      'invalid_input',
    );
  }
  expectError(
    await harness.api.joinRoom(d.sub, roomId, { displayName: 'D\u200espoof' }),
    400,
    'invalid_input',
  );
  expectError(
    await harness.api.putPreferences(a.sub, roomId, { wishlist: 42, exclusions: [] }),
    400,
    'invalid_input',
  );
  expectError(
    await harness.api.putPreferences(a.sub, roomId, { wishlist: '' }),
    400,
    'invalid_input',
  );
  expectError(
    await harness.api.putPreferences(a.sub, roomId, {
      wishlist: '',
      exclusions: [],
      extra: 1,
    }),
    400,
    'invalid_input',
  );

  expectError(await harness.api.getRoom(a.sub, 'short'), 400, 'invalid_input');
  expectError(await harness.api.getRoom(a.sub, '!'.repeat(22)), 400, 'invalid_input');
  expectError(await harness.api.getRoom(a.sub, 'a'.repeat(23)), 400, 'invalid_input');
  expectError(await harness.api.getRoom(a.sub, 'A'.repeat(22)), 404, 'room_not_found');
  expectError(
    await harness.api.putKeys(a.sub, 'A'.repeat(22), {
      publicKeyJwk: a.publicKeyJwk,
      wrappedPrivateKey: a.wrappedPrivateKey,
    }),
    404,
    'room_not_found',
  );
  expectError(
    await harness.api.joinRoom(d.sub, 'A'.repeat(22), { displayName: d.displayName }),
    404,
    'room_not_found',
  );
  expectError(await harness.api.draw(a.sub, 'A'.repeat(22)), 404, 'room_not_found');
  expectError(
    await harness.api.dropMember(a.sub, 'A'.repeat(22), b.sub),
    404,
    'room_not_found',
  );
  expectError(await harness.api.getResult(a.sub, 'A'.repeat(22)), 404, 'room_not_found');
});

test('dropout repair re-matches a small pool and removes the dropped member', async () => {
  const harness = createHarness(23);
  const users = USERS.slice(0, 5);
  const organizer = users[0];
  const dropped = users[4];
  const roomId = await setupRoom(harness.api, users, {
    preferences: new Map<string, Preferences>(
      users.map((user) => [
        user.sub,
        { wishlist: `Wishlist for ${user.displayName}`, exclusions: [] },
      ]),
    ),
  });
  const before = await readResults(harness.api, roomId, users);
  const dropoutGiverEntry = [...before.entries()].find(
    ([, payload]) => payload.receiverName === dropped.displayName,
  );
  assert.ok(dropoutGiverEntry);
  const dropoutGiverSub = dropoutGiverEntry[0];

  const dropResponse = await harness.api.dropMember(organizer.sub, roomId, dropped.sub);
  assert.equal(dropResponse.statusCode, 200);
  assert.deepEqual(bodyOf(dropResponse), { version: 2 });

  const snapshot = harness.repository.snapshot();
  assert.equal(snapshot.filter((item) => item.SK.endsWith(`#${dropped.sub}`)).length, 0);
  const assignmentItem = snapshot.find((item) => item.SK === 'ASSIGNMENT');
  assert.ok(assignmentItem);
  assert.equal(assignmentItem.version, 2);

  const roomView = bodyOf<RoomView>(await harness.api.getRoom(organizer.sub, roomId));
  assert.equal(roomView.room.version, 2);
  assert.equal(roomView.room.memberCount, 4);
  assert.equal(roomView.room.status, 'drawn');
  assert.equal(roomView.members.length, 4);
  assert.ok(!roomView.members.some((member) => member.sub === dropped.sub));

  expectError(await harness.api.getResult(dropped.sub, roomId), 403, 'not_a_member');

  const remaining = users.slice(0, 4);
  const after = await readResults(harness.api, roomId, remaining);
  const subByName = new Map(users.map((user) => [user.displayName, user.sub]));
  const receiverByGiver = new Map<string, string>();
  let changedCount = 0;
  for (const [giverSub, payload] of after) {
    const receiverSub = subByName.get(payload.receiverName);
    assert.ok(receiverSub, `unknown receiver ${payload.receiverName}`);
    assert.notEqual(receiverSub, dropped.sub);
    assert.notEqual(receiverSub, giverSub);
    receiverByGiver.set(giverSub, receiverSub);
    assert.equal(payload.budget, 25);
    assert.equal(payload.wishlist, `Wishlist for ${payload.receiverName}`);
    const oldPayload = before.get(giverSub);
    assert.ok(oldPayload);
    if (oldPayload.receiverName !== payload.receiverName) {
      changedCount += 1;
      assert.equal(payload.version, 2);
    } else {
      assert.equal(payload.version, 1);
    }
  }
  assert.equal(receiverByGiver.size, 4);
  assert.equal(new Set(receiverByGiver.values()).size, 4);
  assert.ok(changedCount >= 1, 'no giver was re-matched');
  assert.ok(changedCount <= 3, `changed count ${changedCount} exceeded the pool`);
  const oldDropoutGiver = before.get(dropoutGiverSub);
  assert.ok(oldDropoutGiver);
  assert.equal(oldDropoutGiver.receiverName, dropped.displayName);
  const newDropoutGiver = after.get(dropoutGiverSub);
  assert.ok(newDropoutGiver);
  assert.notEqual(newDropoutGiver.receiverName, dropped.displayName);
  assert.equal(newDropoutGiver.version, 2);

  const secondDrop = await harness.api.dropMember(organizer.sub, roomId, users[3].sub);
  assert.equal(secondDrop.statusCode, 200);
  assert.deepEqual(bodyOf(secondDrop), { version: 3 });
  const afterSecond = await readResults(harness.api, roomId, users.slice(0, 3));
  const secondReceiverNames = [...afterSecond.values()].map((payload) => payload.receiverName);
  assert.equal(new Set(secondReceiverNames).size, 3);
  for (const [giverSub, payload] of afterSecond) {
    assert.notEqual(payload.receiverName, users[3].displayName);
    assert.notEqual(payload.receiverName, dropped.displayName);
    assert.notEqual(subByName.get(payload.receiverName), giverSub);
  }
  const secondSnapshot = harness.repository.snapshot();
  const secondAssignment = secondSnapshot.find((item) => item.SK === 'ASSIGNMENT');
  assert.ok(secondAssignment);
  assert.equal(secondAssignment.version, 3);
  const secondRoomView = bodyOf<RoomView>(
    await harness.api.getRoom(organizer.sub, roomId),
  );
  assert.equal(secondRoomView.room.version, 3);
  assert.equal(secondRoomView.room.memberCount, 3);

  expectError(await harness.api.dropMember(organizer.sub, roomId, dropped.sub), 404, 'member_not_found');

  const smallHarness = createHarness(29);
  const smallUsers = USERS.slice(0, 3);
  const smallRoomId = await setupRoom(smallHarness.api, smallUsers);
  const firstDrop = await smallHarness.api.dropMember(
    smallUsers[0].sub,
    smallRoomId,
    smallUsers[1].sub,
  );
  assert.equal(firstDrop.statusCode, 200);
  assert.deepEqual(bodyOf(firstDrop), { version: 2 });
  const beforeImpossible = bodyOf<RoomView>(
    await smallHarness.api.getRoom(smallUsers[0].sub, smallRoomId),
  );
  assert.equal(beforeImpossible.room.version, 2);
  assert.equal(beforeImpossible.room.memberCount, 2);
  const beforeSnapshot = JSON.stringify(smallHarness.repository.snapshot());
  expectError(
    await smallHarness.api.dropMember(smallUsers[0].sub, smallRoomId, smallUsers[2].sub),
    409,
    'repair_impossible',
  );
  const afterImpossible = bodyOf<RoomView>(
    await smallHarness.api.getRoom(smallUsers[0].sub, smallRoomId),
  );
  assert.deepEqual(afterImpossible.room, beforeImpossible.room);
  assert.equal(JSON.stringify(smallHarness.repository.snapshot()), beforeSnapshot);
});

test('draw, repair and result use only query and transaction operations', async () => {
  const repository = createMemoryRepository();
  const calls: string[] = [];
  const spy = new Proxy(repository as Repository, {
    get(target, property, receiver) {
      const value: unknown = Reflect.get(target, property, receiver);
      if (typeof value !== 'function') {
        return value;
      }
      return (...args: unknown[]) => {
        calls.push(String(property));
        return (value as (...callArgs: unknown[]) => unknown).apply(target, args);
      };
    },
  });
  let counter = 0;
  const app = createApp({
    repository: spy,
    kms: createFakeKms(),
    rng: createSeededRng(31),
    now: () => FIXED_NOW,
    generateRoomId: () => `room${(counter += 1).toString(36).padStart(18, '0')}`,
  });
  const api = createApi(app);
  const users = USERS.slice(0, 3);
  const created = await api.createRoom(users[0].sub, {
    name: 'Room',
    displayName: users[0].displayName,
  });
  const roomId = bodyOf<RoomView>(created).room.roomId;
  for (const user of users.slice(1)) {
    assert.equal(
      (await api.joinRoom(user.sub, roomId, { displayName: user.displayName })).statusCode,
      200,
    );
  }
  for (const user of users) {
    assert.equal(
      (
        await api.putKeys(user.sub, roomId, {
          publicKeyJwk: user.publicKeyJwk,
          wrappedPrivateKey: user.wrappedPrivateKey,
        })
      ).statusCode,
      204,
    );
    assert.equal(
      (await api.putPreferences(user.sub, roomId, { wishlist: '', exclusions: [] }))
        .statusCode,
      204,
    );
  }

  calls.length = 0;
  assert.equal((await api.draw(users[0].sub, roomId)).statusCode, 200);
  assert.deepEqual([...new Set(calls)].sort(), [
    'commitDraw',
    'getRoomBundle',
    'recordActivity',
  ]);

  calls.length = 0;
  assert.equal((await api.getResult(users[1].sub, roomId)).statusCode, 200);
  assert.deepEqual([...new Set(calls)].sort(), ['getRoomBundle']);

  calls.length = 0;
  assert.equal((await api.dropMember(users[0].sub, roomId, users[2].sub)).statusCode, 200);
  assert.deepEqual([...new Set(calls)].sort(), [
    'commitRepair',
    'getRoomBundle',
    'recordActivity',
  ]);
});

test('fake KMS binds ciphertexts to their encryption context', async () => {
  const kms = createFakeKms();
  const plaintext = new TextEncoder().encode('{"secret":true}');
  const ciphertext = await kms.encrypt(plaintext, { roomId: 'room-1', memberSub: 'user-1' });
  const decrypted = await kms.decrypt(ciphertext, { roomId: 'room-1', memberSub: 'user-1' });
  assert.deepEqual(decrypted, plaintext);
  await assert.rejects(kms.decrypt(ciphertext, { roomId: 'room-2', memberSub: 'user-1' }));
  await assert.rejects(kms.decrypt(ciphertext, { roomId: 'room-1', memberSub: 'user-2' }));
  await assert.rejects(kms.decrypt(ciphertext, { roomId: 'room-1', memberSub: '@assignment' }));
});

test('draw returns conflict if preferences change between bundle read and commit', async () => {
  const harness = createHarness(101);
  const base = harness.repository;
  let afterBundleRead: (() => Promise<void>) | null = null;
  const repository: Repository = {
    createRoom: (room, member) => base.createRoom(room, member),
    getRoom: (roomId) => base.getRoom(roomId),
    getMember: (roomId, sub) => base.getMember(roomId, sub),
    listMembers: (roomId) => base.listMembers(roomId),
    getRoomBundle: async (roomId) => {
      const bundle = await base.getRoomBundle(roomId);
      const hook = afterBundleRead;
      afterBundleRead = null;
      if (hook) {
        await hook();
      }
      return bundle;
    },
    putKeys: (roomId, sub, keys) => base.putKeys(roomId, sub, keys),
    putPreferences: (roomId, sub, ciphertext) => base.putPreferences(roomId, sub, ciphertext),
    joinRoom: (roomId, member, maxMembers, roomName) =>
      base.joinRoom(roomId, member, maxMembers, roomName),
    commitDraw: (input) => base.commitDraw(input),
    commitRepair: (input) => base.commitRepair(input),
    listUserRooms: (sub) => base.listUserRooms(sub),
    getAccountProfile: (sub) => base.getAccountProfile(sub),
    listActivity: (sub, limit) => base.listActivity(sub, limit),
    recordActivity: (sub, activity) => base.recordActivity(sub, activity),
    recordUnlock: (input) => base.recordUnlock(input),
  };
  let counter = 0;
  const app = createApp({
    repository,
    kms: createFakeKms(),
    rng: createSeededRng(102),
    now: () => FIXED_NOW,
    generateRoomId: () => `room${(counter += 1).toString(36).padStart(18, '0')}`,
  });
  const api = createApi(app);
  const users = USERS.slice(0, 3);
  const created = await api.createRoom(users[0].sub, {
    name: 'Race room',
    displayName: users[0].displayName,
  });
  const roomId = bodyOf<RoomView>(created).room.roomId;
  for (const user of users.slice(1)) {
    assert.equal(
      (await api.joinRoom(user.sub, roomId, { displayName: user.displayName })).statusCode,
      200,
    );
  }
  for (const user of users) {
    assert.equal(
      (
        await api.putKeys(user.sub, roomId, {
          publicKeyJwk: user.publicKeyJwk,
          wrappedPrivateKey: user.wrappedPrivateKey,
        })
      ).statusCode,
      204,
    );
    assert.equal(
      (await api.putPreferences(user.sub, roomId, { wishlist: '', exclusions: [] })).statusCode,
      204,
    );
  }

  afterBundleRead = async () => {
    await base.putPreferences(users[1].sub, roomId, 'late-ciphertext');
  };
  expectError(await api.draw(users[0].sub, roomId), 409, 'conflict');
  const snapshot = harness.repository.snapshot();
  assert.equal(snapshot.some((item) => item.SK === 'ASSIGNMENT'), false);
  assert.equal(snapshot.some((item) => item.SK.startsWith('ENVELOPE#')), false);
  const roomView = bodyOf<RoomView>(await api.getRoom(users[0].sub, roomId));
  assert.equal(roomView.room.status, 'open');
});

test('duplicate join whose first read misses the member still returns 200', async () => {
  const harness = createHarness(103);
  const base = harness.repository;
  const users = USERS.slice(0, 2);
  const [a, b] = users;
  const created = await harness.api.createRoom(a.sub, {
    name: 'Join race',
    displayName: a.displayName,
  });
  const roomId = bodyOf<RoomView>(created).room.roomId;
  assert.equal(
    (await harness.api.joinRoom(b.sub, roomId, { displayName: b.displayName })).statusCode,
    200,
  );

  let hideMemberOnce = true;
  const repository: Repository = {
    createRoom: (room, member) => base.createRoom(room, member),
    getRoom: (roomId) => base.getRoom(roomId),
    getMember: async (roomId, sub) => {
      if (hideMemberOnce && sub === b.sub) {
        hideMemberOnce = false;
        return null;
      }
      return base.getMember(roomId, sub);
    },
    listMembers: (roomId) => base.listMembers(roomId),
    getRoomBundle: (roomId) => base.getRoomBundle(roomId),
    putKeys: (roomId, sub, keys) => base.putKeys(roomId, sub, keys),
    putPreferences: (roomId, sub, ciphertext) => base.putPreferences(roomId, sub, ciphertext),
    joinRoom: (roomId, member, maxMembers, roomName) =>
      base.joinRoom(roomId, member, maxMembers, roomName),
    commitDraw: (input) => base.commitDraw(input),
    commitRepair: (input) => base.commitRepair(input),
    listUserRooms: (sub) => base.listUserRooms(sub),
    getAccountProfile: (sub) => base.getAccountProfile(sub),
    listActivity: (sub, limit) => base.listActivity(sub, limit),
    recordActivity: (sub, activity) => base.recordActivity(sub, activity),
    recordUnlock: (input) => base.recordUnlock(input),
  };
  const app = createApp({
    repository,
    kms: createFakeKms(),
    rng: createSeededRng(104),
    now: () => FIXED_NOW,
    generateRoomId: () => `room${'z'.repeat(18)}`,
  });
  const response = await createApi(app).joinRoom(b.sub, roomId, { displayName: b.displayName });
  assert.equal(response.statusCode, 200);
  const view = bodyOf<RoomView>(response);
  assert.equal(view.room.memberCount, 2);
  assert.equal(view.members.length, 2);
});

test('account lists rooms with roles, activity, and last unlock', async () => {
  let tick = 0;
  let lastNow = FIXED_NOW;
  const start = Date.parse(FIXED_NOW);
  const clock = () => {
    lastNow = new Date(start + tick * 1000).toISOString();
    tick += 1;
    return lastNow;
  };
  const harness = createHarness(41, clock);
  const [a, b, c, d] = USERS.slice(0, 4);

  const roomOneId = await setupRoom(harness.api, [a, b, c], {
    name: 'First room',
    budget: 500,
  });
  const createdTwo = await harness.api.createRoom(b.sub, {
    name: 'Second room',
    budget: 0,
    displayName: b.displayName,
  });
  assert.equal(createdTwo.statusCode, 201);
  const roomTwoId = bodyOf<RoomView>(createdTwo).room.roomId;
  assert.equal(
    (await harness.api.joinRoom(a.sub, roomTwoId, { displayName: a.displayName })).statusCode,
    200,
  );

  expectError(await harness.app.getAccount(httpEvent({})), 401, 'unauthorized');

  const beforeResponse = await harness.api.getAccount(a.sub, 'a@example.com');
  assert.equal(beforeResponse.statusCode, 200);
  const before = bodyOf<AccountResponse>(beforeResponse);
  assert.deepEqual(before.account, {
    sub: a.sub,
    email: 'a@example.com',
    lastUnlockAt: null,
    lastUnlockRoomId: null,
    lastUnlockRoomName: null,
  });
  assert.deepEqual(
    before.rooms.map((room) => ({
      roomId: room.roomId,
      name: room.name,
      role: room.role,
      status: room.status,
      budget: room.budget,
      memberCount: room.memberCount,
      version: room.version,
    })),
    [
      {
        roomId: roomTwoId,
        name: 'Second room',
        role: 'member',
        status: 'open',
        budget: 0,
        memberCount: 2,
        version: 0,
      },
      {
        roomId: roomOneId,
        name: 'First room',
        role: 'host',
        status: 'drawn',
        budget: 500,
        memberCount: 3,
        version: 1,
      },
    ],
  );
  assert.deepEqual(
    before.activity.map((entry) => [entry.type, entry.roomId]),
    [
      ['room_joined', roomTwoId],
      ['draw_completed', roomOneId],
      ['preferences_saved', roomOneId],
      ['keys_saved', roomOneId],
      ['room_created', roomOneId],
    ],
  );

  expectError(
    await harness.api.recordUnlock(a.sub, roomOneId, { version: 0 }),
    400,
    'invalid_input',
  );
  expectError(
    await harness.api.recordUnlock(a.sub, roomOneId, { version: 1, extra: true }),
    400,
    'invalid_input',
  );
  expectError(
    await harness.api.recordUnlock(a.sub, 'short', { version: 1 }),
    400,
    'invalid_input',
  );
  expectError(
    await harness.api.recordUnlock(a.sub, 'A'.repeat(22), { version: 1 }),
    404,
    'room_not_found',
  );
  expectError(
    await harness.api.recordUnlock(d.sub, roomOneId, { version: 1 }),
    403,
    'not_a_member',
  );
  expectError(
    await harness.api.recordUnlock(a.sub, roomTwoId, { version: 1 }),
    409,
    'not_drawn',
  );
  expectError(
    await harness.api.recordUnlock(a.sub, roomOneId, { version: 2 }),
    409,
    'version_mismatch',
  );

  const unlockResponse = await harness.api.recordUnlock(a.sub, roomOneId, { version: 1 });
  assert.equal(unlockResponse.statusCode, 204);
  const unlockAt = lastNow;
  const afterUnlock = bodyOf<AccountResponse>(await harness.api.getAccount(a.sub));
  assert.equal(afterUnlock.account.lastUnlockAt, unlockAt);
  assert.equal(afterUnlock.account.lastUnlockRoomId, roomOneId);
  assert.equal(afterUnlock.account.lastUnlockRoomName, 'First room');
  assert.equal(afterUnlock.activity[0].type, 'result_unlocked');
  assert.equal(afterUnlock.activity[0].at, unlockAt);
  assert.equal(afterUnlock.activity[0].roomId, roomOneId);
  assert.ok(!JSON.stringify(afterUnlock.activity).includes('Wishlist'));

  const dropped = await harness.api.dropMember(a.sub, roomOneId, c.sub);
  assert.equal(dropped.statusCode, 200);
  expectError(
    await harness.api.recordUnlock(c.sub, roomOneId, { version: 2 }),
    403,
    'not_a_member',
  );
  const removedAccount = bodyOf<AccountResponse>(await harness.api.getAccount(c.sub));
  assert.deepEqual(removedAccount.rooms, []);
  assert.equal(removedAccount.activity[0].type, 'removed_from_room');
  assert.equal(removedAccount.activity[0].roomId, roomOneId);

  const hostAfterDrop = bodyOf<AccountResponse>(await harness.api.getAccount(a.sub));
  assert.equal(hostAfterDrop.activity[0].type, 'member_dropped');
  const hostRoomAfterDrop = hostAfterDrop.rooms.find((room) => room.roomId === roomOneId);
  assert.ok(hostRoomAfterDrop);
  assert.equal(hostRoomAfterDrop.memberCount, 2);
  assert.equal(hostRoomAfterDrop.version, 2);
  const memberAccount = bodyOf<AccountResponse>(await harness.api.getAccount(b.sub));
  assert.deepEqual(
    memberAccount.rooms.map((room) => ({
      roomId: room.roomId,
      role: room.role,
      status: room.status,
      memberCount: room.memberCount,
      version: room.version,
    })),
    [
      {
        roomId: roomTwoId,
        role: 'host',
        status: 'open',
        memberCount: 2,
        version: 0,
      },
      {
        roomId: roomOneId,
        role: 'member',
        status: 'drawn',
        memberCount: 2,
        version: 2,
      },
    ],
  );

  const activityItems = harness.repository
    .snapshot()
    .filter((item) => item.SK.startsWith('ACTIVITY#'));
  assert.ok(activityItems.length > 0);
  for (const item of activityItems) {
    assert.equal(typeof item.expiresAt, 'number');
  }
});

test('account keeps separate activity for rooms created or joined at the same timestamp', async () => {
  const harness = createHarness(42);
  const [a, b] = USERS.slice(0, 2);
  for (const name of ['Room one', 'Room two']) {
    const created = await harness.api.createRoom(a.sub, {
      name,
      displayName: a.displayName,
    });
    assert.equal(created.statusCode, 201);
    const roomId = bodyOf<RoomView>(created).room.roomId;
    assert.equal(
      (await harness.api.joinRoom(b.sub, roomId, { displayName: b.displayName })).statusCode,
      200,
    );
  }

  const accountA = bodyOf<AccountResponse>(await harness.api.getAccount(a.sub));
  const createdEvents = accountA.activity.filter((entry) => entry.type === 'room_created');
  assert.equal(createdEvents.length, 2);
  assert.equal(new Set(createdEvents.map((entry) => entry.id)).size, 2);
  assert.equal(accountA.rooms.length, 2);

  const accountB = bodyOf<AccountResponse>(await harness.api.getAccount(b.sub));
  const joinedEvents = accountB.activity.filter((entry) => entry.type === 'room_joined');
  assert.equal(joinedEvents.length, 2);
  assert.equal(new Set(joinedEvents.map((entry) => entry.id)).size, 2);
  assert.equal(accountB.rooms.length, 2);
});

test('failed activity writes do not fail room actions', async () => {
  const harness = createHarness(43);
  harness.repository.recordActivity = async () => {
    throw new Error('activity store unavailable');
  };
  const [a, b] = USERS.slice(0, 2);
  const roomId = await setupRoom(harness.api, [a, b], { name: 'Resilient room' });
  const accountA = bodyOf<AccountResponse>(await harness.api.getAccount(a.sub));
  assert.equal(accountA.rooms.length, 1);
  assert.deepEqual(
    accountA.activity.map((entry) => entry.type),
    ['room_created'],
  );
  const accountB = bodyOf<AccountResponse>(await harness.api.getAccount(b.sub));
  assert.deepEqual(
    accountB.activity.map((entry) => entry.type),
    ['room_joined'],
  );
  assert.equal(roomId.length, 22);
});
