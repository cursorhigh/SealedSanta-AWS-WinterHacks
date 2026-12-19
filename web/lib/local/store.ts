import { randomBytes } from "node:crypto";
import { createApp } from "../../../backend/app";
import type { App } from "../../../backend/app";
import { createFakeKms } from "../../../backend/kms/fake";
import { createMemoryRepository } from "../../../backend/repository/memory";
import { createCryptoRng } from "../../../core/rng";

const TOKEN_SECRET_BYTES = 32;

export interface LocalUser {
  sub: string;
  email: string;
  salt: Buffer;
  passwordHash: Buffer;
}

export interface LocalStore {
  users: Map<string, LocalUser>;
  app: App;
  tokenSecret: Buffer;
}

interface GlobalWithLocalStore {
  __sealedSantaLocalStore?: LocalStore;
}

function generateRoomId(): string {
  return randomBytes(16).toString("base64url");
}

function createLocalStore(): LocalStore {
  return {
    users: new Map(),
    app: createApp({
      repository: createMemoryRepository(),
      kms: createFakeKms(),
      rng: createCryptoRng(),
      now: () => new Date().toISOString(),
      generateRoomId,
    }),
    tokenSecret: randomBytes(TOKEN_SECRET_BYTES),
  };
}

// Next can bundle route handlers separately; a global keeps one in-memory backend per server.
export function getLocalStore(): LocalStore {
  const holder = globalThis as typeof globalThis & GlobalWithLocalStore;
  holder.__sealedSantaLocalStore ??= createLocalStore();
  return holder.__sealedSantaLocalStore;
}
