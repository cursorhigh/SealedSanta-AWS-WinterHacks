import { createHmac, randomBytes, randomUUID, scrypt, timingSafeEqual } from "node:crypto";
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
    throw new HttpError(400, "InvalidParameterException", "Check your email and password, then try again.");
  }
  const email = raw.trim().toLowerCase();
  if (!EMAIL_PATTERN.test(email)) {
    throw new HttpError(400, "InvalidParameterException", "Check your email and password, then try again.");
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
      "Use at least 8 characters, with upper and lower case letters and a number.",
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
  const secret = getLocalStore().tokenSecret;
  const expected = signToken(secret, `${header}.${payload}`);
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
  const { sub, email, exp } = record;
  if (
    typeof sub !== "string" ||
    typeof email !== "string" ||
    typeof exp !== "number" ||
    exp <= Math.floor(Date.now() / 1000)
  ) {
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
      "You already have an account with this email. Sign in instead.",
    );
  }
  const salt = randomBytes(SALT_BYTES);
  const user: LocalUser = {
    sub: randomUUID(),
    email,
    salt,
    passwordHash: await passwordHash(password, salt),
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
