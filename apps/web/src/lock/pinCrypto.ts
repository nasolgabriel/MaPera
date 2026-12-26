import { base64ToBytes, bytesToBase64 } from '../utils/base64';

export const PIN_KDF_ITERATIONS = 210_000;
const DEFAULT_ITERATIONS = import.meta.env.MODE === 'test' ? 1_000 : PIN_KDF_ITERATIONS;
const SALT_BYTES = 16;
const KEY_BITS = 256;
const VERIFIER_CONTEXT = 'mapera-pin-verify-v1';
const DB_KEY_CONTEXT = 'mapera-db-key-v1';

function subtle(): SubtleCrypto {
  const c = globalThis.crypto;
  if (!c?.subtle) throw new Error('WebCrypto unavailable — cannot derive PIN keys');
  return c.subtle;
}

export function randomSalt(): string {
  const bytes = new Uint8Array(SALT_BYTES);
  globalThis.crypto.getRandomValues(bytes);
  return bytesToBase64(bytes);
}

async function derive(
  pin: string,
  salt: string,
  context: string,
  iterations = DEFAULT_ITERATIONS,
): Promise<string> {
  const encoder = new TextEncoder();
  const saltBytes = base64ToBytes(salt);
  const contextBytes = encoder.encode(context);
  const material = new Uint8Array(saltBytes.length + contextBytes.length);
  material.set(saltBytes, 0);
  material.set(contextBytes, saltBytes.length);

  const key = await subtle().importKey('raw', encoder.encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await subtle().deriveBits(
    { name: 'PBKDF2', salt: material, iterations, hash: 'SHA-256' },
    key,
    KEY_BITS,
  );
  return bytesToBase64(new Uint8Array(bits));
}

export function deriveVerifier(
  pin: string,
  salt: string,
  iterations = DEFAULT_ITERATIONS,
): Promise<string> {
  return derive(pin, salt, VERIFIER_CONTEXT, iterations);
}

export function deriveDbKey(
  pin: string,
  salt: string,
  iterations = DEFAULT_ITERATIONS,
): Promise<string> {
  return derive(pin, salt, DB_KEY_CONTEXT, iterations);
}

export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
