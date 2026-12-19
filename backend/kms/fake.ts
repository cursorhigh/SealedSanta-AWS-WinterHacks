import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import type { KmsAdapter } from '../types';

const ALGORITHM = 'aes-256-gcm';
const KEY_BYTES = 32;
const IV_BYTES = 12;
const TAG_BYTES = 16;

// AAD is a canonical encoding of the encryption context, so a ciphertext can
// only be decrypted with the exact context it was encrypted under.
function canonicalContext(context: Record<string, string>): Buffer {
  const entries = Object.entries(context);
  for (const [key, value] of entries) {
    if (typeof key !== 'string' || typeof value !== 'string') {
      throw new TypeError('Encryption context values must be strings');
    }
  }
  entries.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return Buffer.from(JSON.stringify(entries), 'utf8');
}

export function createFakeKms(): KmsAdapter {
  const key = randomBytes(KEY_BYTES);
  return {
    async encrypt(plaintext, encryptionContext) {
      const iv = randomBytes(IV_BYTES);
      const cipher = createCipheriv(ALGORITHM, key, iv);
      cipher.setAAD(canonicalContext(encryptionContext));
      const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
      return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString('base64');
    },

    async decrypt(ciphertextBase64, encryptionContext) {
      const payload = Buffer.from(ciphertextBase64, 'base64');
      if (payload.length < IV_BYTES + TAG_BYTES) {
        throw new Error('Ciphertext is too short');
      }
      const iv = payload.subarray(0, IV_BYTES);
      const tag = payload.subarray(IV_BYTES, IV_BYTES + TAG_BYTES);
      const ciphertext = payload.subarray(IV_BYTES + TAG_BYTES);
      const decipher = createDecipheriv(ALGORITHM, key, iv);
      decipher.setAAD(canonicalContext(encryptionContext));
      decipher.setAuthTag(tag);
      return new Uint8Array(Buffer.concat([decipher.update(ciphertext), decipher.final()]));
    },
  };
}
