import {
  base64ToBytes,
  base64UrlToBytes,
  bytesToBase64,
  utf8ToBytes,
} from './base64';

export const PBKDF2_ITERATIONS = 600000;
export const SALT_BYTES = 16;
export const IV_BYTES = 12;
export const RSA_KEY_BITS = 2048;
export const PUBLIC_EXPONENT = 65537;
export const MIN_PASSPHRASE_LENGTH = 12;

const KEYWRAP_AAD = utf8ToBytes('sealed-santa:keywrap:v1');
const KEYWRAP_VERSION = 1;
const KDF_NAME = 'PBKDF2-SHA256';
const MAX_WRAPPED_KEY_BYTES = 2048;
const MAX_WRAPPED_KEY_JSON_BYTES = 4096;
const PUBLIC_JWK_FIELDS = ['alg', 'e', 'kty', 'n', 'use'];
const WRAPPED_KEY_FIELDS = ['ciphertext', 'iterations', 'iv', 'kdf', 'salt', 'v'];

export interface PublicJwk {
  kty: 'RSA';
  n: string;
  e: string;
  alg: 'RSA-OAEP-256';
  use: 'enc';
}

export interface WrappedPrivateKey {
  v: number;
  kdf: string;
  iterations: number;
  salt: string;
  iv: string;
  ciphertext: string;
}

/**
 * Generate the per-user RSA-OAEP keypair in the browser. The private key is
 * extractable only so it can be exported into the wrapped blob.
 */
export async function generateKeyPair(): Promise<{ publicKey: CryptoKey; privateKey: CryptoKey }> {
  const pair = await crypto.subtle.generateKey(
    {
      name: 'RSA-OAEP',
      modulusLength: RSA_KEY_BITS,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    true,
    ['encrypt', 'decrypt'],
  );
  return { publicKey: pair.publicKey, privateKey: pair.privateKey };
}

/**
 * Export the public half in the fixed shape stored by the server.
 */
export async function exportPublicJwk(publicKey: CryptoKey): Promise<PublicJwk> {
  const jwk = await crypto.subtle.exportKey('jwk', publicKey);
  if (typeof jwk.n !== 'string' || typeof jwk.e !== 'string') {
    throw new Error('Exported public key is not an RSA JWK');
  }
  return { kty: 'RSA', n: jwk.n, e: jwk.e, alg: 'RSA-OAEP-256', use: 'enc' };
}

function assertPassphrase(passphrase: unknown): asserts passphrase is string {
  if (typeof passphrase !== 'string') {
    throw new TypeError('passphrase must be a string');
  }
  if (passphrase.length < MIN_PASSPHRASE_LENGTH) {
    throw new RangeError(`passphrase must be at least ${MIN_PASSPHRASE_LENGTH} characters`);
  }
}

async function wrapPrivateKeyBytes(
  privateKey: CryptoKey,
  passphrase: string,
): Promise<{ blob: WrappedPrivateKey; pkcs8: Uint8Array<ArrayBuffer> }> {
  assertPassphrase(passphrase);
  const exported = await crypto.subtle.exportKey('pkcs8', privateKey);
  const pkcs8 = new Uint8Array(exported);
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const key = await deriveWrappingKey(passphrase, salt, ['encrypt']);
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: KEYWRAP_AAD },
    key,
    pkcs8,
  );
  return {
    blob: {
      v: KEYWRAP_VERSION,
      kdf: KDF_NAME,
      iterations: PBKDF2_ITERATIONS,
      salt: bytesToBase64(salt),
      iv: bytesToBase64(iv),
      ciphertext: bytesToBase64(new Uint8Array(ciphertext)),
    },
    pkcs8,
  };
}

/**
 * Encrypt the PKCS#8 private key with a passphrase-derived AES-256-GCM key.
 */
export async function wrapPrivateKey(privateKey: CryptoKey, passphrase: string): Promise<WrappedPrivateKey> {
  const { blob } = await wrapPrivateKeyBytes(privateKey, passphrase);
  return blob;
}

/**
 * Wrap the generated private key and return a fresh non-extractable decrypt
 * key for the current session. The extractable generated key is not handed
 * to callers after upload.
 */
export async function wrapPrivateKeyForSession(
  privateKey: CryptoKey,
  passphrase: string,
): Promise<{ wrappedPrivateKey: WrappedPrivateKey; privateKey: CryptoKey }> {
  const { blob, pkcs8 } = await wrapPrivateKeyBytes(privateKey, passphrase);
  const unlocked = await crypto.subtle.importKey(
    'pkcs8',
    pkcs8,
    { name: 'RSA-OAEP', hash: 'SHA-256' },
    false,
    ['decrypt'],
  );
  return { wrappedPrivateKey: blob, privateKey: unlocked };
}

/**
 * Decrypt the wrapped private key and import it as a non-extractable key.
 */
export async function unwrapPrivateKey(blob: unknown, passphrase: string): Promise<CryptoKey> {
  const validated = validateWrappedPrivateKey(blob);
  assertPassphrase(passphrase);
  const salt = base64ToBytes(validated.salt);
  const iv = base64ToBytes(validated.iv);
  const key = await deriveWrappingKey(passphrase, salt, ['decrypt']);
  let pkcs8: ArrayBuffer;
  try {
    pkcs8 = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv, additionalData: KEYWRAP_AAD },
      key,
      base64ToBytes(validated.ciphertext),
    );
  } catch {
    throw new Error('Unable to unlock private key: wrong passphrase or corrupted data');
  }
  return crypto.subtle.importKey(
    'pkcs8',
    pkcs8,
    { name: 'RSA-OAEP', hash: 'SHA-256' },
    false,
    ['decrypt'],
  );
}

/**
 * Server-side validation of an uploaded public JWK. Rejects private
 * parameters, non-2048-bit moduli and extra fields.
 */
export function validatePublicJwk(jwk: unknown): PublicJwk {
  if (!isPlainObject(jwk)) {
    throw new TypeError('publicKeyJwk must be an object');
  }
  assertExactFields(jwk, PUBLIC_JWK_FIELDS, 'publicKeyJwk');
  if (jwk.kty !== 'RSA' || jwk.alg !== 'RSA-OAEP-256' || jwk.use !== 'enc') {
    throw new RangeError('publicKeyJwk must be an RSA-OAEP-256 encryption key');
  }
  if (jwk.e !== 'AQAB') {
    throw new RangeError('publicKeyJwk exponent must be 65537');
  }
  const n = jwk.n;
  if (typeof n !== 'string') {
    throw new RangeError('publicKeyJwk modulus must be base64url');
  }
  let modulus;
  try {
    modulus = base64UrlToBytes(n);
  } catch {
    throw new RangeError('publicKeyJwk modulus must be base64url');
  }
  if (modulus.length !== RSA_KEY_BITS / 8 || (modulus[0] & 0x80) === 0) {
    throw new RangeError('publicKeyJwk modulus must be 2048 bits');
  }
  return { kty: 'RSA', n, e: 'AQAB', alg: 'RSA-OAEP-256', use: 'enc' };
}

/**
 * Validate the wrapped private key blob before storing or using it.
 */
export function validateWrappedPrivateKey(blob: unknown): WrappedPrivateKey {
  if (!isPlainObject(blob)) {
    throw new TypeError('wrappedPrivateKey must be an object');
  }
  assertExactFields(blob, WRAPPED_KEY_FIELDS, 'wrappedPrivateKey');
  if (blob.v !== KEYWRAP_VERSION || blob.kdf !== KDF_NAME) {
    throw new RangeError('wrappedPrivateKey has an unsupported format');
  }
  if (blob.iterations !== PBKDF2_ITERATIONS) {
    throw new RangeError(`wrappedPrivateKey must use ${PBKDF2_ITERATIONS} iterations`);
  }
  if (JSON.stringify(blob).length > MAX_WRAPPED_KEY_JSON_BYTES) {
    throw new RangeError('wrappedPrivateKey is too large');
  }
  const saltText = blob.salt;
  const ivText = blob.iv;
  const ciphertextText = blob.ciphertext;
  if (typeof saltText !== 'string' || typeof ivText !== 'string' || typeof ciphertextText !== 'string') {
    throw new RangeError('wrappedPrivateKey contains invalid base64');
  }
  let salt;
  let iv;
  let ciphertext;
  try {
    salt = base64ToBytes(saltText);
    iv = base64ToBytes(ivText);
    ciphertext = base64ToBytes(ciphertextText);
  } catch {
    throw new RangeError('wrappedPrivateKey contains invalid base64');
  }
  if (salt.length !== SALT_BYTES) {
    throw new RangeError(`wrappedPrivateKey salt must be ${SALT_BYTES} bytes`);
  }
  if (iv.length !== IV_BYTES) {
    throw new RangeError(`wrappedPrivateKey iv must be ${IV_BYTES} bytes`);
  }
  if (ciphertext.length === 0 || ciphertext.length > MAX_WRAPPED_KEY_BYTES) {
    throw new RangeError('wrappedPrivateKey ciphertext has an invalid length');
  }
  return {
    v: KEYWRAP_VERSION,
    kdf: KDF_NAME,
    iterations: PBKDF2_ITERATIONS,
    salt: saltText,
    iv: ivText,
    ciphertext: ciphertextText,
  };
}

async function deriveWrappingKey(
  passphrase: string,
  salt: Uint8Array<ArrayBuffer>,
  usages: KeyUsage[],
): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey(
    'raw',
    utf8ToBytes(passphrase),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    usages,
  );
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function assertExactFields(object: Record<string, unknown>, allowed: string[], label: string): void {
  const keys = Object.keys(object).sort();
  if (keys.length !== allowed.length || keys.some((key, index) => key !== allowed[index])) {
    throw new RangeError(`${label} has unexpected fields`);
  }
}
