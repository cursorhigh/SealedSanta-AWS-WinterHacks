import { MAX_BUDGET_INR, isValidBudget } from '../core/budget';
import { utf8ToBytes } from '../crypto/base64';
import { validatePublicJwk, validateWrappedPrivateKey } from '../crypto/keys';
import { HttpError } from './errors';

export const MAX_MEMBERS = 30;
export const MAX_WISHLIST_CODE_POINTS = 500;
export const MAX_WISHLIST_BYTES = 2000;
export const MAX_KMS_PLAINTEXT_BYTES = 4096;

const ROOM_ID_PATTERN = /^[A-Za-z0-9_-]{22}$/;
const MEMBER_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const UNSAFE_SINGLE_LINE =
  /[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/;
const UNSAFE_WISHLIST =
  /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/;

function invalid(message: string): HttpError {
  return new HttpError(400, 'invalid_input', message);
}

export function assertAllowedFields(
  body: Record<string, unknown>,
  allowed: readonly string[],
  required: readonly string[] = allowed,
): void {
  for (const key of Object.keys(body)) {
    if (!allowed.includes(key)) {
      throw invalid(`Unexpected field: ${key}`);
    }
  }
  for (const key of required) {
    if (!(key in body)) {
      throw invalid(`Missing field: ${key}`);
    }
  }
}

export function validateRoomIdParam(value: unknown): string {
  if (typeof value !== 'string' || !ROOM_ID_PATTERN.test(value)) {
    throw invalid('Invalid room id');
  }
  return value;
}

export function isValidRoomId(value: unknown): value is string {
  return typeof value === 'string' && ROOM_ID_PATTERN.test(value);
}

export function validateMemberIdParam(value: unknown): string {
  if (typeof value !== 'string' || !MEMBER_ID_PATTERN.test(value)) {
    throw invalid('Invalid member id');
  }
  return value;
}

function validateShortText(value: unknown, maxLength: number, label: string): string {
  if (typeof value !== 'string') {
    throw invalid(`${label} must be a string`);
  }
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > maxLength) {
    throw invalid(`${label} must be between 1 and ${maxLength} characters`);
  }
  if (UNSAFE_SINGLE_LINE.test(trimmed)) {
    throw invalid(`${label} must not contain control or bidirectional characters`);
  }
  return trimmed;
}

export function validateRoomName(value: unknown): string {
  return validateShortText(value, 60, 'Room name');
}

export function validateDisplayName(value: unknown): string {
  return validateShortText(value, 40, 'Display name');
}

export function validateBudget(value: unknown): number {
  if (value === undefined) {
    return 0;
  }
  if (!isValidBudget(value)) {
    throw invalid(`Budget must be a whole number of rupees from 0 to ${MAX_BUDGET_INR}`);
  }
  return value;
}

export function validateVersion(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 1000000) {
    throw invalid('Version must be a positive integer');
  }
  return value;
}

export function validateKeysBody(body: Record<string, unknown>): {
  publicKeyJwk: Record<string, unknown>;
  wrappedPrivateKey: Record<string, unknown>;
} {
  assertAllowedFields(body, ['publicKeyJwk', 'wrappedPrivateKey']);
  try {
    validatePublicJwk(body.publicKeyJwk);
    validateWrappedPrivateKey(body.wrappedPrivateKey);
  } catch (error) {
    throw invalid(error instanceof Error ? error.message : 'Invalid key material');
  }
  return {
    publicKeyJwk: body.publicKeyJwk as Record<string, unknown>,
    wrappedPrivateKey: body.wrappedPrivateKey as Record<string, unknown>,
  };
}

export function validatePreferencesBody(
  body: Record<string, unknown>,
  memberSubs: readonly string[],
  selfSub: string,
): { wishlist: string; exclusions: string[] } {
  assertAllowedFields(body, ['wishlist', 'exclusions']);
  const { wishlist, exclusions } = body;
  if (typeof wishlist !== 'string') {
    throw invalid('Wishlist must be a string');
  }
  if (UNSAFE_WISHLIST.test(wishlist)) {
    throw invalid('Wishlist must not contain control or bidirectional characters');
  }
  if ([...wishlist].length > MAX_WISHLIST_CODE_POINTS) {
    throw invalid(`Wishlist must be at most ${MAX_WISHLIST_CODE_POINTS} characters`);
  }
  if (utf8ToBytes(wishlist).length > MAX_WISHLIST_BYTES) {
    throw invalid(`Wishlist must be at most ${MAX_WISHLIST_BYTES} UTF-8 bytes`);
  }
  if (!Array.isArray(exclusions)) {
    throw invalid('Exclusions must be an array of member ids');
  }
  if (exclusions.length > MAX_MEMBERS - 1) {
    throw invalid('Too many exclusions');
  }
  const known = new Set(memberSubs);
  const seen = new Set<string>();
  for (const value of exclusions) {
    if (typeof value !== 'string' || !MEMBER_ID_PATTERN.test(value)) {
      throw invalid('Exclusions must be member ids');
    }
    if (value === selfSub) {
      throw invalid('You cannot exclude yourself');
    }
    if (!known.has(value)) {
      throw invalid('Exclusions must reference current room members');
    }
    if (seen.has(value)) {
      throw invalid('Exclusions must not contain duplicates');
    }
    seen.add(value);
  }
  // Sorted exclusions keep the KMS plaintext stable for the same input.
  const canonical = { wishlist, exclusions: [...exclusions].sort() };
  if (utf8ToBytes(JSON.stringify(canonical)).length > MAX_KMS_PLAINTEXT_BYTES) {
    throw invalid('Preferences are too large');
  }
  return canonical;
}
