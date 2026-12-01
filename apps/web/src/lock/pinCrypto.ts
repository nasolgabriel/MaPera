const ITERATIONS = 210_000;
const SALT_BYTES = 16;
const KEY_BITS = 256;
const VERIFIER_CONTEXT = 'mapera-pin-verify-v1';
const DB_KEY_CONTEXT = 'mapera-db-key-v1';

function subtle(): SubtleCrypto {
  const c = globalThis.crypto;
  if (!c?.subtle) throw new Error('WebCrypto unavailable — cannot derive PIN keys');
  return c.subtle;
}

function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

function fromBase64(text: string): Uint8Array {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function randomSalt(): string {
  const bytes = new Uint8Array(SALT_BYTES);
  globalThis.crypto.getRandomValues(bytes);
  return toBase64(bytes);
}

async function derive(pin: string, salt: string, context: string): Promise<string> {
  const encoder = new TextEncoder();
  const saltBytes = fromBase64(salt);
  const contextBytes = encoder.encode(context);
  const material = new Uint8Array(saltBytes.length + contextBytes.length);
  material.set(saltBytes, 0);
  material.set(contextBytes, saltBytes.length);

  const key = await subtle().importKey('raw', encoder.encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await subtle().deriveBits(
    { name: 'PBKDF2', salt: material, iterations: ITERATIONS, hash: 'SHA-256' },
    key,
    KEY_BITS,
  );
  return toBase64(new Uint8Array(bits));
}

export function deriveVerifier(pin: string, salt: string): Promise<string> {
  return derive(pin, salt, VERIFIER_CONTEXT);
}

export function deriveDbKey(pin: string, salt: string): Promise<string> {
  return derive(pin, salt, DB_KEY_CONTEXT);
}

export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
