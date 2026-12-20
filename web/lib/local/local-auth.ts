import {
  createHmac,
  randomBytes,
  randomInt,
  randomUUID,
  scrypt,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";
import { HttpError } from "../../../backend/errors";
import { getLocalStore } from "./store";
import type { LocalUser } from "./store";

const scryptAsync = promisify(scrypt) as (
  password: string,
  salt: Buffer,
  keylen: number,
) => Promise<Buffer>;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PASSWORD_HASH_BYTES = 64;
const SALT_BYTES = 16;
const TOKEN_TTL_SECONDS = 24 * 60 * 60;
const RESET_CODE_TTL_MS = 10 * 60 * 1000;
const RESET_CODE_MAX_ATTEMPTS = 5;

export interface LocalSession {
  email: string;
  sub: string;
  idToken: string;
}

function invalidCredentials(): HttpError {
  return new HttpError(401, "NotAuthorizedException", "That email and password don't match. Try again.");
}

export function validateLocalEmail(raw: unknown): string {
  if (typeof raw !== "string" || raw.trim().length > 254) {
    throw new HttpError(400, "InvalidParameterException", "Check your email and password and try again.");
  }
  const email = raw.trim().toLowerCase();
  if (!EMAIL_PATTERN.test(email)) {
    throw new HttpError(400, "InvalidParameterException", "Check your email and password and try again.");
  }
  return email;
}

export function validateLocalPassword(raw: unknown): string {
  if (
    typeof raw !== "string" ||
    raw.length > 200 ||
    raw.length < 8 ||
    !/[a-z]/.test(raw) ||
    !/[A-Z]/.test(raw) ||
    !/[0-9]/.test(raw)
  ) {
    throw new HttpError(
      400,
      "InvalidPasswordException",
      "Use 8+ characters with upper and lower case and a number.",
    );
  }
  return raw;
}

async function passwordHash(password: string, salt: Buffer): Promise<Buffer> {
  return scryptAsync(password, salt, PASSWORD_HASH_BYTES);
}

function signToken(secret: Buffer, data: string): string {
  return createHmac("sha256", secret).update(data).digest("base64url");
}

function issueToken(user: LocalUser, secret: Buffer): string {
  const nowSeconds = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" }), "utf8").toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({
      sub: user.sub,
      email: user.email,
      ver: user.tokenVersion,
      iat: nowSeconds,
      exp: nowSeconds + TOKEN_TTL_SECONDS,
    }),
    "utf8",
  ).toString("base64url");
  const signature = signToken(secret, `${header}.${payload}`);
  return `${header}.${payload}.${signature}`;
}

export function verifyLocalToken(token: string): { sub: string; email: string } | null {
  const parts = token.split(".");
  if (parts.length !== 3) {
    return null;
  }
  const [header, payload, signature] = parts;
  if (header === undefined || payload === undefined || signature === undefined) {
    return null;
  }
  const store = getLocalStore();
  const expected = signToken(store.tokenSecret, `${header}.${payload}`);
  const actualBytes = Buffer.from(signature, "base64url");
  const expectedBytes = Buffer.from(expected, "base64url");
  if (actualBytes.length !== expectedBytes.length || !timingSafeEqual(actualBytes, expectedBytes)) {
    return null;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return null;
  }
  const record = parsed as Record<string, unknown>;
  const { sub, email, ver, exp } = record;
  if (
    typeof sub !== "string" ||
    typeof email !== "string" ||
    typeof ver !== "number" ||
    typeof exp !== "number" ||
    exp <= Math.floor(Date.now() / 1000)
  ) {
    return null;
  }
  const user = store.users.get(email);
  if (user === undefined || user.sub !== sub || user.tokenVersion !== ver) {
    return null;
  }
  return { sub, email };
}

export async function signUpLocal(rawEmail: unknown, rawPassword: unknown): Promise<{ needsConfirmation: boolean }> {
  const email = validateLocalEmail(rawEmail);
  const password = validateLocalPassword(rawPassword);
  const store = getLocalStore();
  if (store.users.has(email)) {
    throw new HttpError(
      409,
      "UsernameExistsException",
      "This email already has an account. Sign in instead.",
    );
  }
  const salt = randomBytes(SALT_BYTES);
  const user: LocalUser = {
    sub: randomUUID(),
    email,
    salt,
    passwordHash: await passwordHash(password, salt),
    tokenVersion: 1,
  };
  store.users.set(email, user);
  // Local mode has no email sender, so accounts are confirmed immediately.
  return { needsConfirmation: false };
}

export async function signInLocal(rawEmail: unknown, rawPassword: unknown): Promise<LocalSession> {
  const email = validateLocalEmail(rawEmail);
  if (typeof rawPassword !== "string" || rawPassword.length === 0) {
    throw invalidCredentials();
  }
  const store = getLocalStore();
  const user = store.users.get(email);
  if (user === undefined) {
    throw invalidCredentials();
  }
  const derived = await passwordHash(rawPassword, user.salt);
  if (derived.length !== user.passwordHash.length || !timingSafeEqual(derived, user.passwordHash)) {
    throw invalidCredentials();
  }
  return { email: user.email, sub: user.sub, idToken: issueToken(user, store.tokenSecret) };
}

function resetCodeHash(secret: Buffer, email: string, code: string): Buffer {
  return createHmac("sha256", secret).update(`${email}:${code}`).digest();
}

function invalidResetCode(): HttpError {
  return new HttpError(400, "CodeMismatchException", "That code isn't right. Check the email.");
}

export async function requestPasswordResetLocal(
  rawEmail: unknown,
): Promise<{ localResetCode: string }> {
  const email = validateLocalEmail(rawEmail);
  const store = getLocalStore();
  const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
  if (store.users.has(email)) {
    store.resetCodes.set(email, {
      codeHash: resetCodeHash(store.tokenSecret, email, code),
      expiresAt: Date.now() + RESET_CODE_TTL_MS,
      attempts: 0,
    });
  } else {
    store.resetCodes.delete(email);
  }
  // Local mode has no email sender, so the caller shows this code on screen.
  return { localResetCode: code };
}

export async function confirmPasswordResetLocal(
  rawEmail: unknown,
  rawCode: unknown,
  rawNewPassword: unknown,
): Promise<{ passwordUpdated: true }> {
  const email = validateLocalEmail(rawEmail);
  const code = typeof rawCode === "string" ? rawCode.trim() : "";
  const newPassword = validateLocalPassword(rawNewPassword);
  const store = getLocalStore();
  const record = store.resetCodes.get(email);
  if (record === undefined) {
    throw invalidResetCode();
  }
  if (Date.now() > record.expiresAt) {
    store.resetCodes.delete(email);
    throw new HttpError(400, "ExpiredCodeException", "That code expired. Send a new one.");
  }
  record.attempts += 1;
  if (record.attempts > RESET_CODE_MAX_ATTEMPTS) {
    store.resetCodes.delete(email);
    throw new HttpError(429, "LimitExceededException", "Too many tries. Wait a few minutes.");
  }
  const actual = resetCodeHash(store.tokenSecret, email, code);
  if (actual.length !== record.codeHash.length || !timingSafeEqual(actual, record.codeHash)) {
    if (record.attempts >= RESET_CODE_MAX_ATTEMPTS) {
      store.resetCodes.delete(email);
      throw new HttpError(429, "LimitExceededException", "Too many tries. Wait a few minutes.");
    }
    throw invalidResetCode();
  }
  const user = store.users.get(email);
  if (user === undefined) {
    store.resetCodes.delete(email);
    throw invalidResetCode();
  }
  const salt = randomBytes(SALT_BYTES);
  store.users.set(email, {
    ...user,
    salt,
    passwordHash: await passwordHash(newPassword, salt),
    tokenVersion: user.tokenVersion + 1,
  });
  store.resetCodes.delete(email);
  return { passwordUpdated: true };
}
