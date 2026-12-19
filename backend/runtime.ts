import { createCryptoRng } from '../core/rng';
import { createAwsKms } from './kms/aws';
import { createDynamoRepository } from './repository/dynamodb';
import type { AppDeps } from './types';

const ROOM_ID_BYTES = 16;

export interface RuntimeEnv {
  TABLE_NAME?: string;
  KMS_KEY_ID?: string;
}

function requireEnv(env: RuntimeEnv, name: 'TABLE_NAME' | 'KMS_KEY_ID'): string {
  const value = env[name];
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(`Missing environment variable: ${name}`);
  }
  return value;
}

// 16 random bytes encoded as unpadded base64url is 22 URL-safe characters.
function generateRoomId(): string {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(ROOM_ID_BYTES));
  return Buffer.from(bytes).toString('base64url');
}

export function createRuntime(env: RuntimeEnv = process.env): AppDeps {
  return {
    repository: createDynamoRepository({ tableName: requireEnv(env, 'TABLE_NAME') }),
    kms: createAwsKms({ keyId: requireEnv(env, 'KMS_KEY_ID') }),
    rng: createCryptoRng(),
    now: () => new Date().toISOString(),
    generateRoomId,
  };
}
