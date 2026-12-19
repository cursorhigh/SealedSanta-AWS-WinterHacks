const BASE64_PATTERN = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
const BASE64URL_PATTERN = /^[A-Za-z0-9_-]+$/;

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

export function base64ToBytes(value: unknown): Uint8Array<ArrayBuffer> {
  if (typeof value !== 'string' || !BASE64_PATTERN.test(value)) {
    throw new TypeError('Invalid base64 string');
  }
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function base64UrlToBytes(value: unknown): Uint8Array<ArrayBuffer> {
  if (typeof value !== 'string' || !BASE64URL_PATTERN.test(value) || value.length % 4 === 1) {
    throw new TypeError('Invalid base64url string');
  }
  const padding = '='.repeat((4 - (value.length % 4)) % 4);
  return base64ToBytes(value.replace(/-/g, '+').replace(/_/g, '/') + padding);
}

export function utf8ToBytes(text: unknown): Uint8Array<ArrayBuffer> {
  if (typeof text !== 'string') {
    throw new TypeError('Expected a string');
  }
  return new TextEncoder().encode(text);
}

export function bytesToUtf8(bytes: Uint8Array): string {
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}
