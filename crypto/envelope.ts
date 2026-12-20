import { isValidBudget } from '../core/budget';
import {
  base64ToBytes,
  bytesToBase64,
  bytesToUtf8,
  utf8ToBytes,
} from './base64';
import { IV_BYTES, RSA_KEY_BITS, validatePublicJwk } from './keys';

// Version 2 changed the budget from free-form text to whole rupees.
export const ENVELOPE_VERSION = 2;
export const ENVELOPE_ALGORITHM = 'RSA-OAEP-256+A256GCM';

const AES_KEY_BYTES = 32;
const MAX_CIPHERTEXT_BYTES = 4096;
const MAX_RECEIVER_NAME_CODE_POINTS = 40;
const MAX_WISHLIST_CODE_POINTS = 500;
const MAX_WISHLIST_BYTES = 2000;
const ENVELOPE_AAD_DOMAIN = 'sealed-santa:envelope:v2';
const ENVELOPE_FIELDS = ['alg', 'ciphertext', 'iv', 'v', 'wrappedKey'];
const PAYLOAD_FIELDS = ['budget', 'receiverName', 'version', 'wishlist'];

export interface EnvelopePayload {
  receiverName: string;
  wishlist: string;
  /** Whole rupees; 0 means no budget was set. */
  budget: number;
  version: number;
}

export interface Envelope {
  v: number;
  alg: string;
  wrappedKey: string;
  iv: string;
  ciphertext: string;
}

export interface EnvelopeBinding {
  roomId: string;
  giverSub: string;
  version: number;
}

function validateBinding(binding: unknown): EnvelopeBinding {
  if (!isPlainObject(binding)) {
    throw new TypeError('Envelope binding must be an object');
  }
  const { roomId, giverSub, version } = binding;
  if (typeof roomId !== 'string' || roomId.length === 0 || roomId.length > 128) {
    throw new RangeError('Envelope binding roomId is invalid');
  }
  if (typeof giverSub !== 'string' || giverSub.length === 0 || giverSub.length > 128) {
    throw new RangeError('Envelope binding giverSub is invalid');
  }
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    throw new RangeError('Envelope binding version must be a positive integer');
  }
  return { roomId, giverSub, version };
}

// The AES-GCM AAD binds the envelope to its room, giver and payload version so
// a valid ciphertext cannot be replayed in another context.
function envelopeAad(binding: EnvelopeBinding): Uint8Array<ArrayBuffer> {
  return utf8ToBytes(JSON.stringify([ENVELOPE_AAD_DOMAIN, binding.roomId, binding.giverSub, binding.version]));
}

/**
 * Server side: seal a payload to the giver's public key, bound to the room,
 * giver and version.
 */
export async function sealEnvelope(
  payload: EnvelopePayload,
  publicJwk: unknown,
  bindingInput: EnvelopeBinding,
): Promise<Envelope> {
  const jwk = validatePublicJwk(publicJwk);
  validatePayload(payload);
  const binding = validateBinding(bindingInput);
  if (payload.version !== binding.version) {
    throw new RangeError('Envelope payload version must match the binding version');
  }
  const publicKey = await crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'RSA-OAEP', hash: 'SHA-256' },
    false,
    ['encrypt'],
  );
  const aesKey = await crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt'],
  );
  const rawKey = new Uint8Array(await crypto.subtle.exportKey('raw', aesKey));
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const plaintext = utf8ToBytes(JSON.stringify(canonicalPayload(payload)));
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: envelopeAad(binding) },
    aesKey,
    plaintext,
  );
  const wrappedKey = await crypto.subtle.encrypt({ name: 'RSA-OAEP' }, publicKey, rawKey);
  return {
    v: ENVELOPE_VERSION,
    alg: ENVELOPE_ALGORITHM,
    wrappedKey: bytesToBase64(new Uint8Array(wrappedKey)),
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(ciphertext)),
  };
}

/**
 * Browser side: open an envelope with the giver's unwrapped private key.
 */
export async function openEnvelope(
  envelope: unknown,
  privateKey: CryptoKey,
  bindingInput: EnvelopeBinding,
): Promise<EnvelopePayload> {
  const checked = validateEnvelope(envelope);
  const binding = validateBinding(bindingInput);
  let rawKey: Uint8Array<ArrayBuffer>;
  try {
    const decryptedKey = await crypto.subtle.decrypt(
      { name: 'RSA-OAEP' },
      privateKey,
      base64ToBytes(checked.wrappedKey),
    );
    rawKey = new Uint8Array(decryptedKey);
  } catch {
    throw new Error('Unable to open envelope: it is not sealed for this key or was tampered with');
  }
  if (rawKey.length !== AES_KEY_BYTES) {
    throw new Error('Unable to open envelope: wrapped key has an invalid length');
  }
  const aesKey = await crypto.subtle.importKey(
    'raw',
    rawKey,
    { name: 'AES-GCM' },
    false,
    ['decrypt'],
  );
  let plaintext: ArrayBuffer;
  try {
    plaintext = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: base64ToBytes(checked.iv), additionalData: envelopeAad(binding) },
      aesKey,
      base64ToBytes(checked.ciphertext),
    );
  } catch {
    throw new Error('Unable to open envelope: authentication failed');
  }
  let payload: unknown;
  try {
    payload = JSON.parse(bytesToUtf8(new Uint8Array(plaintext)));
  } catch {
    throw new Error('Envelope payload is not valid UTF-8 JSON');
  }
  validatePayload(payload);
  if (payload.version !== binding.version) {
    throw new RangeError('Envelope payload version does not match the stored envelope version');
  }
  return {
    receiverName: payload.receiverName,
    wishlist: payload.wishlist,
    budget: payload.budget,
    version: payload.version,
  };
}

export function validatePayload(payload: unknown): asserts payload is EnvelopePayload {
  if (!isPlainObject(payload)) {
    throw new TypeError('Envelope payload must be an object');
  }
  const keys = Object.keys(payload).sort();
  if (keys.length !== PAYLOAD_FIELDS.length || keys.some((key, index) => key !== PAYLOAD_FIELDS[index])) {
    throw new RangeError('Envelope payload has unexpected fields');
  }
  if (typeof payload.receiverName !== 'string' || typeof payload.wishlist !== 'string') {
    throw new TypeError('Envelope payload text fields must be strings');
  }
  if (!isValidBudget(payload.budget)) {
    throw new RangeError('Envelope budget must be a whole number of rupees');
  }
  if (typeof payload.version !== 'number' || !Number.isInteger(payload.version) || payload.version < 1) {
    throw new RangeError('Envelope payload version must be a positive integer');
  }
  if ([...payload.receiverName].length > MAX_RECEIVER_NAME_CODE_POINTS) {
    throw new RangeError(`Envelope receiverName must be at most ${MAX_RECEIVER_NAME_CODE_POINTS} characters`);
  }
  if ([...payload.wishlist].length > MAX_WISHLIST_CODE_POINTS) {
    throw new RangeError(`Envelope wishlist must be at most ${MAX_WISHLIST_CODE_POINTS} characters`);
  }
  if (utf8ToBytes(payload.wishlist).length > MAX_WISHLIST_BYTES) {
    throw new RangeError(`Envelope wishlist must be at most ${MAX_WISHLIST_BYTES} UTF-8 bytes`);
  }
}

export function validateEnvelope(envelope: unknown): Envelope {
  if (!isPlainObject(envelope)) {
    throw new TypeError('Envelope must be an object');
  }
  const keys = Object.keys(envelope).sort();
  if (keys.length !== ENVELOPE_FIELDS.length || keys.some((key, index) => key !== ENVELOPE_FIELDS[index])) {
    throw new RangeError('Envelope has unexpected fields');
  }
  if (envelope.v !== ENVELOPE_VERSION || envelope.alg !== ENVELOPE_ALGORITHM) {
    throw new RangeError('Envelope has an unsupported format');
  }
  const wrappedKey = envelope.wrappedKey;
  const ivText = envelope.iv;
  const ciphertextText = envelope.ciphertext;
  if (typeof wrappedKey !== 'string' || typeof ivText !== 'string' || typeof ciphertextText !== 'string') {
    throw new TypeError('Envelope fields must be base64 strings');
  }
  let wrappedKeyBytes;
  let iv;
  let ciphertext;
  try {
    wrappedKeyBytes = base64ToBytes(wrappedKey);
    iv = base64ToBytes(ivText);
    ciphertext = base64ToBytes(ciphertextText);
  } catch {
    throw new RangeError('Envelope contains invalid base64');
  }
  if (wrappedKeyBytes.length !== RSA_KEY_BITS / 8) {
    throw new RangeError(`Envelope wrappedKey must be ${RSA_KEY_BITS / 8} bytes`);
  }
  if (iv.length !== IV_BYTES) {
    throw new RangeError(`Envelope iv must be ${IV_BYTES} bytes`);
  }
  if (ciphertext.length === 0) {
    throw new RangeError('Envelope ciphertext must not be empty');
  }
  if (ciphertext.length > MAX_CIPHERTEXT_BYTES) {
    throw new RangeError(`Envelope ciphertext must be at most ${MAX_CIPHERTEXT_BYTES} bytes`);
  }
  return {
    v: ENVELOPE_VERSION,
    alg: ENVELOPE_ALGORITHM,
    wrappedKey,
    iv: ivText,
    ciphertext: ciphertextText,
  };
}

function canonicalPayload(payload: EnvelopePayload): EnvelopePayload {
  return {
    receiverName: payload.receiverName,
    wishlist: payload.wishlist,
    budget: payload.budget,
    version: payload.version,
  };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
