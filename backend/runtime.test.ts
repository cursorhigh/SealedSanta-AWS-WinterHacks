import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRuntime } from './runtime';

test('runtime requires TABLE_NAME and loads KMS only when a handler needs it', async () => {
  assert.throws(() => createRuntime({}), /Missing environment variable: TABLE_NAME/);
  const runtime = createRuntime({ TABLE_NAME: 'sealed-santa-test' });
  await assert.rejects(
    runtime.kms.encrypt(new Uint8Array([1]), { roomId: 'room', memberSub: 'sub' }),
    /Missing environment variable: KMS_KEY_ID/,
  );
});
