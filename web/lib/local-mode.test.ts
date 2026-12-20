import test from "node:test";
import assert from "node:assert/strict";
import {
  exportPublicJwk,
  generateKeyPair,
  unwrapPrivateKey,
  wrapPrivateKey,
} from "../../crypto/keys";
import { openEnvelope } from "../../crypto/envelope";
import { GET as apiGet, POST as apiPost, PUT as apiPut } from "../app/api/[...path]/route";
import { POST as authPost } from "../app/api/local-auth/[action]/route";
import { isLocalModeEnabled } from "./local/config";
import { getLocalStore } from "./local/store";

// This file exercises the local-mode routes, so enable the flag before any request.
process.env.NEXT_PUBLIC_SEALED_SANTA_LOCAL = "true";
delete process.env.SEALED_SANTA_API_URL;

const PASSPHRASE = "correct horse battery staple";
const JSON_HEADERS = { "content-type": "application/json" };

function authRequest(action: string, body: unknown): Promise<Response> {
  const request = new Request(`http://localhost/api/local-auth/${action}`, {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify(body),
  });
  return authPost(request, { params: Promise.resolve({ action }) });
}

function apiRequest(
  method: "GET" | "POST" | "PUT",
  path: string[],
  token: string | null,
  body?: unknown,
): Promise<Response> {
  const headers: Record<string, string> = { ...JSON_HEADERS };
  if (token !== null) {
    headers.authorization = `Bearer ${token}`;
  }
  const init: RequestInit = { method, headers };
  if (body !== undefined) {
    init.body = JSON.stringify(body);
  }
  const request = new Request(`http://localhost/api/${path.join("/")}`, init);
  const context = { params: Promise.resolve({ path }) };
  if (method === "GET") {
    return apiGet(request, context);
  }
  if (method === "POST") {
    return apiPost(request, context);
  }
  return apiPut(request, context);
}

interface LocalUser {
  idToken: string;
  sub: string;
  email: string;
  publicKeyJwk: Awaited<ReturnType<typeof exportPublicJwk>>;
  wrappedPrivateKey: Awaited<ReturnType<typeof wrapPrivateKey>>;
}

async function createLocalUser(email: string, password: string): Promise<LocalUser> {
  const signup = await authRequest("signup", { email, password });
  assert.equal(signup.status, 200);
  assert.deepEqual(await signup.json(), { needsConfirmation: false });
  const signin = await authRequest("signin", { email, password });
  assert.equal(signin.status, 200);
  const session = (await signin.json()) as { email: string; sub: string; idToken: string };
  assert.equal(session.email, email);
  assert.match(session.sub, /^[A-Za-z0-9_-]{1,64}$/);
  const pair = await generateKeyPair();
  return {
    ...session,
    publicKeyJwk: await exportPublicJwk(pair.publicKey),
    wrappedPrivateKey: await wrapPrivateKey(pair.privateKey, PASSPHRASE),
  };
}

async function uploadKeysAndPreferences(
  user: LocalUser,
  roomId: string,
  wishlist: string,
): Promise<void> {
  const keys = await apiRequest("PUT", ["rooms", roomId, "me", "keys"], user.idToken, {
    publicKeyJwk: user.publicKeyJwk,
    wrappedPrivateKey: user.wrappedPrivateKey,
  });
  assert.equal(keys.status, 204);
  const preferences = await apiRequest("PUT", ["rooms", roomId, "me", "preferences"], user.idToken, {
    wishlist,
    exclusions: [],
  });
  assert.equal(preferences.status, 204);
}

async function openOwnResult(
  user: LocalUser,
  roomId: string,
): Promise<{ receiverName: string; wishlist: string; version: number }> {
  const response = await apiRequest("GET", ["rooms", roomId, "me", "result"], user.idToken);
  assert.equal(response.status, 200);
  const body = (await response.json()) as {
    envelope: unknown;
    wrappedPrivateKey: unknown;
    version: number;
  };
  const key = await unwrapPrivateKey(body.wrappedPrivateKey, PASSPHRASE);
  const payload = await openEnvelope(body.envelope, key, {
    roomId,
    giverSub: user.sub,
    version: body.version,
  });
  return { receiverName: payload.receiverName, wishlist: payload.wishlist, version: payload.version };
}

test("local auth signs up, signs in, rejects mistakes and gates the API", async () => {
  const email = `auth-${Date.now()}@example.com`;
  const signup = await authRequest("signup", { email, password: "Passw0rd!" });
  assert.equal(signup.status, 200);

  const duplicate = await authRequest("signup", { email, password: "Passw0rd!" });
  assert.equal(duplicate.status, 409);
  assert.equal((await duplicate.json()).code, "UsernameExistsException");

  const weak = await authRequest("signup", { email: `weak-${Date.now()}@example.com`, password: "short" });
  assert.equal(weak.status, 400);

  const wrong = await authRequest("signin", { email, password: "Wrongpass1" });
  assert.equal(wrong.status, 401);

  const badToken = await apiRequest("POST", ["rooms"], "not.a.real-token", {
    name: "Room",
    displayName: "Host",
  });
  assert.equal(badToken.status, 401);

  const noToken = await apiRequest("POST", ["rooms"], null, {
    name: "Room",
    displayName: "Host",
  });
  assert.equal(noToken.status, 401);
});

test("local password reset rotates the password and invalidates old tokens", async () => {
  const email = `reset-${Date.now()}@example.com`;
  const oldPassword = "OldPass123";
  const newPassword = "NewPass456";
  const signup = await authRequest("signup", { email, password: oldPassword });
  assert.equal(signup.status, 200);
  const oldSignin = await authRequest("signin", { email, password: oldPassword });
  assert.equal(oldSignin.status, 200);
  const oldSession = (await oldSignin.json()) as { idToken: string };

  const forgot = await authRequest("forgot-password", { email });
  assert.equal(forgot.status, 200);
  const { localResetCode } = (await forgot.json()) as { localResetCode: string };
  assert.match(localResetCode, /^\d{6}$/);

  const wrongCode = localResetCode === "000000" ? "111111" : "000000";
  const wrong = await authRequest("reset-password", { email, code: wrongCode, newPassword });
  assert.equal(wrong.status, 400);
  assert.equal(((await wrong.json()) as { code: string }).code, "CodeMismatchException");

  const weak = await authRequest("reset-password", { email, code: localResetCode, newPassword: "weak" });
  assert.equal(weak.status, 400);
  assert.equal(((await weak.json()) as { code: string }).code, "InvalidPasswordException");

  const reset = await authRequest("reset-password", { email, code: localResetCode, newPassword });
  assert.equal(reset.status, 200);
  assert.deepEqual(await reset.json(), { passwordUpdated: true });

  const reused = await authRequest("reset-password", {
    email,
    code: localResetCode,
    newPassword: "ThirdPass789",
  });
  assert.equal(reused.status, 400);
  assert.equal(((await reused.json()) as { code: string }).code, "CodeMismatchException");

  const oldPasswordSignin = await authRequest("signin", { email, password: oldPassword });
  assert.equal(oldPasswordSignin.status, 401);
  const newSignin = await authRequest("signin", { email, password: newPassword });
  assert.equal(newSignin.status, 200);
  const newSession = (await newSignin.json()) as { idToken: string };

  const oldTokenUse = await apiRequest("GET", ["me", "account"], oldSession.idToken);
  assert.equal(oldTokenUse.status, 401);
  const newTokenUse = await apiRequest("GET", ["me", "account"], newSession.idToken);
  assert.equal(newTokenUse.status, 200);
});

test("local password reset limits wrong codes and rejects unknown accounts", async () => {
  const email = `reset-limit-${Date.now()}@example.com`;
  const signup = await authRequest("signup", { email, password: "OldPass123" });
  assert.equal(signup.status, 200);
  const forgot = await authRequest("forgot-password", { email });
  assert.equal(forgot.status, 200);
  const { localResetCode } = (await forgot.json()) as { localResetCode: string };
  const wrongCode = localResetCode === "000000" ? "111111" : "000000";

  for (let attempt = 1; attempt <= 4; attempt += 1) {
    const response = await authRequest("reset-password", {
      email,
      code: wrongCode,
      newPassword: "NewPass456",
    });
    assert.equal(response.status, 400);
    assert.equal(((await response.json()) as { code: string }).code, "CodeMismatchException");
  }
  const fifth = await authRequest("reset-password", {
    email,
    code: wrongCode,
    newPassword: "NewPass456",
  });
  assert.equal(fifth.status, 429);
  assert.equal(((await fifth.json()) as { code: string }).code, "LimitExceededException");
  const afterLimit = await authRequest("reset-password", {
    email,
    code: localResetCode,
    newPassword: "NewPass456",
  });
  assert.equal(afterLimit.status, 400);
  assert.equal(((await afterLimit.json()) as { code: string }).code, "CodeMismatchException");

  const missingEmail = `missing-${Date.now()}@example.com`;
  const unknown = await authRequest("forgot-password", { email: missingEmail });
  assert.equal(unknown.status, 200);
  const unknownBody = (await unknown.json()) as { localResetCode: string };
  assert.match(unknownBody.localResetCode, /^\d{6}$/);
  const unknownReset = await authRequest("reset-password", {
    email: missingEmail,
    code: unknownBody.localResetCode,
    newPassword: "NewPass456",
  });
  assert.equal(unknownReset.status, 400);
  assert.equal(((await unknownReset.json()) as { code: string }).code, "CodeMismatchException");
});

test("local password reset rejects expired codes and unknown actions", async () => {
  const email = `reset-expiry-${Date.now()}@example.com`;
  const signup = await authRequest("signup", { email, password: "OldPass123" });
  assert.equal(signup.status, 200);
  const forgot = await authRequest("forgot-password", { email });
  assert.equal(forgot.status, 200);
  const { localResetCode } = (await forgot.json()) as { localResetCode: string };

  const record = getLocalStore().resetCodes.get(email);
  assert(record !== undefined, "reset code was not stored");
  record.expiresAt = Date.now() - 1;

  const expired = await authRequest("reset-password", {
    email,
    code: localResetCode,
    newPassword: "NewPass456",
  });
  assert.equal(expired.status, 400);
  assert.equal(((await expired.json()) as { code: string }).code, "ExpiredCodeException");

  const unknownAction = await authRequest("delete-account", { email });
  assert.equal(unknownAction.status, 404);
  assert.equal(((await unknownAction.json()) as { code: string }).code, "not_found");
});

test("local mode drives the full encrypted room flow through the BFF", async () => {
  const suffix = Date.now();
  const host = await createLocalUser(`host-${suffix}@example.com`, "HostPass1");
  const guestB = await createLocalUser(`guest-a-${suffix}@example.com`, "GuestPass1");
  const guestC = await createLocalUser(`guest-b-${suffix}@example.com`, "GuestPass2");

  const created = await apiRequest("POST", ["rooms"], host.idToken, {
    name: "Local exchange",
    budget: 500,
    displayName: "Host",
  });
  assert.equal(created.status, 201);
  const createdView = (await created.json()) as { room: { roomId: string } };
  const roomId = createdView.room.roomId;
  assert.match(roomId, /^[A-Za-z0-9_-]{22}$/);

  for (const [guest, displayName] of [
    [guestB, "Guest B"],
    [guestC, "Guest C"],
  ] as const) {
    const joined = await apiRequest("POST", ["rooms", roomId, "join"], guest.idToken, { displayName });
    assert.equal(joined.status, 200);
  }

  await uploadKeysAndPreferences(host, roomId, "Mug");
  await uploadKeysAndPreferences(guestB, roomId, "Book");
  await uploadKeysAndPreferences(guestC, roomId, "Socks");

  const drawn = await apiRequest("POST", ["rooms", roomId, "draw"], host.idToken);
  assert.equal(drawn.status, 200);
  assert.deepEqual(await drawn.json(), { version: 1 });

  const hostResult = await openOwnResult(host, roomId);
  assert.equal(hostResult.version, 1);
  assert.ok(["Guest B", "Guest C"].includes(hostResult.receiverName));

  const unlock = await apiRequest(
    "POST",
    ["rooms", roomId, "me", "unlock"],
    host.idToken,
    { version: hostResult.version },
  );
  assert.equal(unlock.status, 204);
  const staleUnlock = await apiRequest(
    "POST",
    ["rooms", roomId, "me", "unlock"],
    host.idToken,
    { version: hostResult.version + 1 },
  );
  assert.equal(staleUnlock.status, 409);
  assert.equal(((await staleUnlock.json()) as { code: string }).code, "version_mismatch");

  const accountResponse = await apiRequest("GET", ["me", "account"], host.idToken);
  assert.equal(accountResponse.status, 200);
  const account = (await accountResponse.json()) as {
    account: {
      sub: string;
      email: string | null;
      lastUnlockAt: string | null;
      lastUnlockRoomId: string | null;
      lastUnlockRoomName: string | null;
    };
    rooms: Array<{ roomId: string; role: string; status: string; memberCount: number; version: number }>;
    activity: Array<{ type: string; roomId: string; roomName: string }>;
  };
  assert.equal(account.account.sub, host.sub);
  assert.equal(account.account.email, host.email);
  assert.equal(account.account.lastUnlockRoomId, roomId);
  assert.equal(account.account.lastUnlockRoomName, "Local exchange");
  assert.ok(account.account.lastUnlockAt !== null);
  assert.deepEqual(
    account.rooms.map((room) => ({
      roomId: room.roomId,
      role: room.role,
      status: room.status,
      memberCount: room.memberCount,
      version: room.version,
    })),
    [{ roomId, role: "host", status: "drawn", memberCount: 3, version: 1 }],
  );
  assert.ok(
    account.activity.some((entry) => entry.type === "result_unlocked" && entry.roomId === roomId),
  );

  const dropped = await apiRequest(
    "POST",
    ["rooms", roomId, "members", guestC.sub, "drop"],
    host.idToken,
  );
  assert.equal(dropped.status, 200);
  const droppedVersion = (await dropped.json()) as { version: number };
  assert.ok(droppedVersion.version >= 2);

  const hostAfterDrop = await openOwnResult(host, roomId);
  assert.equal(hostAfterDrop.receiverName, "Guest B");
  assert.equal(hostAfterDrop.wishlist, "Book");
  const guestAfterDrop = await openOwnResult(guestB, roomId);
  assert.equal(guestAfterDrop.receiverName, "Host");
  assert.equal(guestAfterDrop.wishlist, "Mug");

  const removedView = await apiRequest("GET", ["rooms", roomId], guestC.idToken);
  assert.equal(removedView.status, 403);

  const removedAccountResponse = await apiRequest("GET", ["me", "account"], guestC.idToken);
  assert.equal(removedAccountResponse.status, 200);
  const removedAccount = (await removedAccountResponse.json()) as typeof account;
  assert.deepEqual(removedAccount.rooms, []);
  assert.ok(removedAccount.activity.some((entry) => entry.type === "removed_from_room"));

  const hostAccountAfterDropResponse = await apiRequest("GET", ["me", "account"], host.idToken);
  assert.equal(hostAccountAfterDropResponse.status, 200);
  const hostAccountAfterDrop = (await hostAccountAfterDropResponse.json()) as typeof account;
  assert.equal(hostAccountAfterDrop.rooms[0].memberCount, 2);
  assert.equal(hostAccountAfterDrop.rooms[0].version, droppedVersion.version);
  assert.ok(hostAccountAfterDrop.activity.some((entry) => entry.type === "member_dropped"));
  assert.ok(
    hostAccountAfterDrop.activity.some(
      (entry) => entry.type === "result_unlocked" && entry.roomId === roomId,
    ),
  );
});

test("local auth is unavailable when local mode is off", async () => {
  process.env.NEXT_PUBLIC_SEALED_SANTA_LOCAL = "false";
  try {
    const response = await authRequest("signin", { email: "a@b.co", password: "Passw0rd!" });
    assert.equal(response.status, 404);
  } finally {
    process.env.NEXT_PUBLIC_SEALED_SANTA_LOCAL = "true";
  }
});

test("local mode fails closed when Amplify Hosting markers are present", () => {
  const previousAppId = process.env.AWS_APP_ID;
  const previousBranch = process.env.AWS_BRANCH;
  try {
    delete process.env.AWS_BRANCH;
    process.env.AWS_APP_ID = "dummy-app";
    assert.throws(() => isLocalModeEnabled(), /Amplify Hosting/);

    delete process.env.AWS_APP_ID;
    process.env.AWS_BRANCH = "main";
    assert.throws(() => isLocalModeEnabled(), /Amplify Hosting/);

    delete process.env.AWS_BRANCH;
    assert.equal(isLocalModeEnabled(), true);

    process.env.NEXT_PUBLIC_SEALED_SANTA_LOCAL = "false";
    process.env.AWS_APP_ID = "dummy-app";
    assert.equal(isLocalModeEnabled(), false);
  } finally {
    process.env.NEXT_PUBLIC_SEALED_SANTA_LOCAL = "true";
    if (previousAppId === undefined) {
      delete process.env.AWS_APP_ID;
    } else {
      process.env.AWS_APP_ID = previousAppId;
    }
    if (previousBranch === undefined) {
      delete process.env.AWS_BRANCH;
    } else {
      process.env.AWS_BRANCH = previousBranch;
    }
  }
});
