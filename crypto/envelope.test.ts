import test from 'node:test';
import assert from 'node:assert/strict';
import { base64ToBytes, bytesToBase64 } from './base64';
import { ENVELOPE_VERSION, openEnvelope, sealEnvelope, validateEnvelope } from './envelope';
import type { EnvelopeBinding, EnvelopePayload } from './envelope';
import { exportPublicJwk, generateKeyPair, unwrapPrivateKey, wrapPrivateKey } from './keys';

const alice = await generateKeyPair();
const bob = await generateKeyPair();
const aliceJwk = await exportPublicJwk(alice.publicKey);
const bobJwk = await exportPublicJwk(bob.publicKey);

const payload = {
  receiverName: 'Priya',
  wishlist: 'A book on distributed systems and a bag of filter coffee',
  budget: 500,
  version: 1,
};

const binding: EnvelopeBinding = {
  roomId: 'room-aaaaaaaaaaaaaaaaaa',
  giverSub: 'user-alice',
  version: 1,
};

test('sealEnvelope and openEnvelope round trip', async () => {
  const envelope = await sealEnvelope(payload, aliceJwk, binding);
  assert.doesNotThrow(() => validateEnvelope(envelope));
  assert.equal(envelope.v, ENVELOPE_VERSION);
  assert.equal(envelope.alg, 'RSA-OAEP-256+A256GCM');
  assert.equal(base64ToBytes(envelope.iv).length, 12);

  const opened = await openEnvelope(envelope, alice.privateKey, binding);
  assert.deepEqual(opened, payload);
});

test('a payload at the wishlist limit survives the round trip', async () => {
  const large = { ...payload, wishlist: 'x'.repeat(500) };
  const envelope = await sealEnvelope(large, aliceJwk, binding);
  const opened = await openEnvelope(envelope, alice.privateKey, binding);
  assert.equal(opened.wishlist.length, 500);
  assert.deepEqual(opened, large);
});

test('envelopes cannot be replayed in another room, giver or version', async () => {
  const envelope = await sealEnvelope(payload, aliceJwk, binding);
  const otherRoom = { ...binding, roomId: 'room-bbbbbbbbbbbbbbbbbb' };
  const otherGiver = { ...binding, giverSub: 'user-bob' };
  const otherVersion = { ...binding, version: 2 };
  for (const wrong of [otherRoom, otherGiver, otherVersion]) {
    await assert.rejects(openEnvelope(envelope, alice.privateKey, wrong), /authentication failed/);
  }
});

test('an envelope for Alice cannot be opened by Bob', async () => {
  const envelope = await sealEnvelope(payload, aliceJwk, binding);
  await assert.rejects(openEnvelope(envelope, bob.privateKey, binding), /not sealed for this key/);
});

test('tampered envelope fields fail authentication', async () => {
  const envelope = await sealEnvelope(payload, aliceJwk, binding);

  const ciphertext = base64ToBytes(envelope.ciphertext);
  ciphertext[0] ^= 0x01;
  await assert.rejects(
    openEnvelope({ ...envelope, ciphertext: bytesToBase64(ciphertext) }, alice.privateKey, binding),
    /authentication failed/,
  );

  const iv = base64ToBytes(envelope.iv);
  iv[0] ^= 0x01;
  await assert.rejects(
    openEnvelope({ ...envelope, iv: bytesToBase64(iv) }, alice.privateKey, binding),
    /authentication failed/,
  );

  const wrappedKey = base64ToBytes(envelope.wrappedKey);
  wrappedKey[0] ^= 0x01;
  await assert.rejects(
    openEnvelope({ ...envelope, wrappedKey: bytesToBase64(wrappedKey) }, alice.privateKey, binding),
    /not sealed for this key/,
  );
});

test('two seals of the same payload use fresh keys and IVs', async () => {
  const first = await sealEnvelope(payload, aliceJwk, binding);
  const second = await sealEnvelope(payload, aliceJwk, binding);
  assert.notEqual(first.iv, second.iv);
  assert.notEqual(first.wrappedKey, second.wrappedKey);
  assert.notEqual(first.ciphertext, second.ciphertext);
});

test('the envelope does not contain plaintext fields or values', async () => {
  const envelope = await sealEnvelope(payload, bobJwk, binding);
  const serialized = JSON.stringify(envelope);
  for (const needle of ['receiverName', 'wishlist', 'budget', 'Priya', 'distributed systems', '"budget":500']) {
    assert.equal(serialized.includes(needle), false);
  }
  const raw = Buffer.from(envelope.ciphertext, 'base64');
  assert.equal(raw.includes(Buffer.from('Priya')), false);
});

test('a wrapped and unlocked key opens the envelope', async () => {
  const envelope = await sealEnvelope(payload, aliceJwk, binding);
  const blob = await wrapPrivateKey(alice.privateKey, 'a long demo passphrase');
  const key = await unwrapPrivateKey(blob, 'a long demo passphrase');
  const opened = await openEnvelope(envelope, key, binding);
  assert.deepEqual(opened, payload);
});

test('malformed payloads and envelopes are rejected', async () => {
  await assert.rejects(
    sealEnvelope('not an object' as unknown as EnvelopePayload, aliceJwk, binding),
    /payload must be an object/,
  );
  await assert.rejects(
    sealEnvelope({ ...payload, extra: 1 } as EnvelopePayload, aliceJwk, binding),
    /unexpected fields/,
  );
  await assert.rejects(sealEnvelope({ ...payload, version: 0 }, aliceJwk, binding), /positive integer/);
  await assert.rejects(sealEnvelope(payload, { ...aliceJwk, d: 'secret' }, binding), /unexpected fields/);
  await assert.rejects(
    sealEnvelope({ ...payload, receiverName: 'x'.repeat(41) }, aliceJwk, binding),
    /receiverName/,
  );
  await assert.rejects(
    sealEnvelope({ ...payload, budget: 1_000_001 }, aliceJwk, binding),
    /budget/,
  );
  await assert.rejects(
    sealEnvelope({ ...payload, budget: '500' as unknown as number }, aliceJwk, binding),
    /budget/,
  );
  await assert.rejects(
    sealEnvelope({ ...payload, wishlist: 'x'.repeat(501) }, aliceJwk, binding),
    /wishlist/,
  );
  const emojiWishlist = { ...payload, wishlist: '🎁'.repeat(500) };
  const emojiEnvelope = await sealEnvelope(emojiWishlist, aliceJwk, binding);
  assert.equal((await openEnvelope(emojiEnvelope, alice.privateKey, binding)).wishlist, emojiWishlist.wishlist);
  await assert.rejects(
    sealEnvelope({ ...payload, wishlist: '🎁'.repeat(501) }, aliceJwk, binding),
    /at most 500 characters/,
  );
  await assert.rejects(
    sealEnvelope(payload, aliceJwk, { ...binding, version: 2 }),
    /must match the binding version/,
  );

  const envelope = await sealEnvelope(payload, aliceJwk, binding);
  await assert.rejects(openEnvelope({ ...envelope, extra: 1 }, alice.privateKey, binding), /unexpected fields/);
  await assert.rejects(openEnvelope({ ...envelope, v: 3 }, alice.privateKey, binding), /unsupported format/);
  await assert.rejects(openEnvelope({ ...envelope, iv: 'AAAA' }, alice.privateKey, binding), /iv must be 12 bytes/);
  await assert.rejects(openEnvelope({ ...envelope, ciphertext: '' }, alice.privateKey, binding), /must not be empty/);
  await assert.rejects(
    openEnvelope(
      { ...envelope, ciphertext: bytesToBase64(new Uint8Array(4097)) },
      alice.privateKey,
      binding,
    ),
    /at most 4096 bytes/,
  );
  await assert.rejects(
    openEnvelope({ ...envelope, wrappedKey: bytesToBase64(new Uint8Array(255)) }, alice.privateKey, binding),
    /wrappedKey must be 256 bytes/,
  );
  await assert.rejects(openEnvelope('not an envelope', alice.privateKey, binding), /must be an object/);
});
