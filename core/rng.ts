/**
 * Randomness helpers shared by draw and repair. Core logic never calls
 * Math.random directly so tests can inject a seeded generator.
 */
export type Rng = () => number;

/**
 * Mulberry32: small deterministic generator for tests and local scripts.
 */
export function createSeededRng(seed: number): Rng {
  if (!Number.isInteger(seed)) {
    throw new TypeError('seed must be an integer');
  }
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Cryptographically secure generator backed by WebCrypto. Used in Lambda.
 */
export function createCryptoRng(): Rng {
  const cryptoApi = globalThis.crypto;
  if (!cryptoApi || typeof cryptoApi.getRandomValues !== 'function') {
    throw new Error('A secure random source is unavailable');
  }
  const buffer = new Uint32Array(1);
  return () => {
    cryptoApi.getRandomValues(buffer);
    return buffer[0] / 4294967296;
  };
}

/**
 * Draw one integer in [0, bound) from the injected generator.
 */
export function randomInt(rng: Rng, bound: number): number {
  if (!Number.isInteger(bound) || bound < 1) {
    throw new RangeError('bound must be a positive integer');
  }
  const value = rng();
  if (typeof value !== 'number' || !(value >= 0 && value < 1)) {
    throw new RangeError('rng must return a number in [0, 1)');
  }
  return Math.floor(value * bound);
}

/**
 * Return a shuffled copy using Fisher-Yates.
 */
export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  if (typeof rng !== 'function') {
    throw new TypeError('rng must be a function');
  }
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = randomInt(rng, i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
