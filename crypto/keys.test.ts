import test from 'node:test';
import assert from 'node:assert/strict';
import { base64ToBytes, bytesToBase64 } from './base64';
import {
  MIN_PASSPHRASE_LENGTH,
  PBKDF2_ITERATIONS,
  exportPublicJwk,
  generateKeyPair,
  unwrapPrivateKey,
  validatePublicJwk,
  validateWrappedPrivateKey,
  wrapPrivateKey,
  wrapPrivateKeyForSession,
} from './keys';

const PASSPHRASE = 'correct horse battery staple';
const keys = await generateKeyPair();
const publicJwk = await exportPublicJwk(keys.publicKey);
const wrapped = await wrapPrivateKey(keys.privateKey, PASSPHRASE);

test('exportPublicJwk returns only the public fields', () => {
  assert.deepEqual(Object.keys(publicJwk).sort(), ['alg', 'e', 'kty', 'n', 'use']);
  assert.equal(publicJwk.kty, 'RSA');
  assert.equal(publicJwk.alg, 'RSA-OAEP-256');
  assert.equal(publicJwk.use, 'enc');
  assert.equal(publicJwk.e, 'AQAB');
  assert.equal(base64ToBytes(publicJwk.n.replace(/-/g, '+').replace(/_/g, '/') + '==').length, 256);
  assert.doesNotThrow(() => validatePublicJwk(publicJwk));
});

test('wrapped private key round trip returns a non-extractable working key', async () => {
  assert.doesNotThrow(() => validateWrappedPrivateKey(wrapped));
  const unwrapped = await unwrapPrivateKey(wrapped, PASSPHRASE);
  assert.equal(unwrapped.type, 'private');
  assert.equal(unwrapped.extractable, false);
  assert.deepEqual(unwrapped.usages, ['decrypt']);

  const plaintext = new Uint8Array([1, 2, 3, 4]);
  const ciphertext = await crypto.subtle.encrypt({ name: 'RSA-OAEP' }, keys.publicKey, plaintext);
  const decrypted = await crypto.subtle.decrypt({ name: 'RSA-OAEP' }, unwrapped, ciphertext);
  assert.deepEqual([...new Uint8Array(decrypted)], [...plaintext]);
});

test('wrapped blob contains neither the passphrase nor plaintext key bytes', async () => {
  const serialized = JSON.stringify(wrapped);
  assert.equal(serialized.includes(PASSPHRASE), false);
  assert.equal(wrapped.v, 1);
  assert.equal(wrapped.kdf, 'PBKDF2-SHA256');
  assert.equal(wrapped.iterations, PBKDF2_ITERATIONS);
  assert.equal(base64ToBytes(wrapped.salt).length, 16);
  assert.equal(base64ToBytes(wrapped.iv).length, 12);
  const pkcs8 = new Uint8Array(await crypto.subtle.exportKey('pkcs8', keys.privateKey));
  assert.equal(wrapped.ciphertext.includes(bytesToBase64(pkcs8).slice(0, 64)), false);
});

test('wrong passphrase fails', async () => {
  await assert.rejects(unwrapPrivateKey(wrapped, 'wrong passphrase'), /Unable to unlock private key/);
});

test('tampered ciphertext fails', async () => {
  const bytes = base64ToBytes(wrapped.ciphertext);
  bytes[10] ^= 0x01;
  const tampered = { ...wrapped, ciphertext: bytesToBase64(bytes) };
  await assert.rejects(unwrapPrivateKey(tampered, PASSPHRASE), /Unable to unlock private key/);
});

test('tampered header fields fail validation', async () => {
  await assert.rejects(unwrapPrivateKey({ ...wrapped, iterations: 1000 }, PASSPHRASE), /iterations/);
  await assert.rejects(
    unwrapPrivateKey({ ...wrapped, salt: bytesToBase64(new Uint8Array(8)) }, PASSPHRASE),
    /salt must be 16 bytes/,
  );
  await assert.rejects(unwrapPrivateKey({ ...wrapped, kdf: 'PBKDF2-SHA1' }, PASSPHRASE), /unsupported format/);
  await assert.rejects(unwrapPrivateKey({ ...wrapped, extra: true }, PASSPHRASE), /unexpected fields/);
  await assert.rejects(unwrapPrivateKey({ ...wrapped, ciphertext: 'not base64!' }, PASSPHRASE), /invalid base64/);
});

test('validatePublicJwk rejects private fields, wrong sizes and extra fields', () => {
  assert.throws(() => validatePublicJwk({ ...publicJwk, d: 'secret' }), /unexpected fields/);
  assert.throws(() => validatePublicJwk({ ...publicJwk, alg: 'RSA-OAEP-1' }), /RSA-OAEP-256/);
  assert.throws(() => validatePublicJwk({ ...publicJwk, use: 'sig' }), /RSA-OAEP-256/);
  assert.throws(() => validatePublicJwk({ ...publicJwk, e: 'AQABAA' }), /exponent/);
  assert.throws(() => validatePublicJwk({ ...publicJwk, n: 'AQAB' }), /2048 bits/);
  assert.throws(() => validatePublicJwk({ ...publicJwk, n: '***' }), /base64url/);
  assert.throws(() => validatePublicJwk('not a jwk'), /must be an object/);
});

test('validateWrappedPrivateKey rejects wrong shapes', () => {
  assert.throws(() => validateWrappedPrivateKey(null), /must be an object/);
  assert.throws(() => validateWrappedPrivateKey({ ...wrapped, v: 2 }), /unsupported format/);
  assert.throws(
    () => validateWrappedPrivateKey({ ...wrapped, iv: bytesToBase64(new Uint8Array(8)) }),
    /iv must be 12 bytes/,
  );
  assert.throws(() => validateWrappedPrivateKey({ ...wrapped, ciphertext: '' }), /invalid length/);
  assert.throws(
    () => validateWrappedPrivateKey({ ...wrapped, ciphertext: bytesToBase64(new Uint8Array(2049)) }),
    /invalid length/,
  );
  assert.throws(
    () => validateWrappedPrivateKey({ ...wrapped, ciphertext: bytesToBase64(new Uint8Array(3000)) }),
    /too large/,
  );
});

test('short passphrases are rejected and session keys are non-extractable', async () => {
  assert.equal(MIN_PASSPHRASE_LENGTH, 12);
  await assert.rejects(wrapPrivateKey(keys.privateKey, 'short'), /at least 12 characters/);
  await assert.rejects(unwrapPrivateKey(wrapped, 'short'), /at least 12 characters/);
  const session = await wrapPrivateKeyForSession(keys.privateKey, PASSPHRASE);
  assert.equal(session.privateKey.type, 'private');
  assert.equal(session.privateKey.extractable, false);
  assert.deepEqual(session.privateKey.usages, ['decrypt']);
  const unwrapped = await unwrapPrivateKey(session.wrappedPrivateKey, PASSPHRASE);
  const plaintext = new Uint8Array([9, 8, 7]);
  const ciphertext = await crypto.subtle.encrypt({ name: 'RSA-OAEP' }, keys.publicKey, plaintext);
  const decrypted = await crypto.subtle.decrypt({ name: 'RSA-OAEP' }, session.privateKey, ciphertext);
  assert.deepEqual([...new Uint8Array(decrypted)], [...plaintext]);
  assert.equal(unwrapped.extractable, false);
});
