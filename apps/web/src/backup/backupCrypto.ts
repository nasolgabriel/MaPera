export const ENCRYPTED_BACKUP_FORMAT = 'mapera-backup-encrypted' as const;
export const ENCRYPTED_BACKUP_VERSION = 1 as const;
const KDF_NAME = 'PBKDF2-SHA256' as const;
const KDF_ITERATIONS = 210_000;

interface EncryptedEnvelope {
  format: typeof ENCRYPTED_BACKUP_FORMAT;
  version: typeof ENCRYPTED_BACKUP_VERSION;
  kdf: typeof KDF_NAME;
  iterations: number;
  salt: string;
  iv: string;
  ciphertext: string;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> {
  if (hex.length === 0 || hex.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(hex)) {
    throw new Error('Invalid hex encoding.');
  }
  const buf = new ArrayBuffer(hex.length / 2);
  const out = new Uint8Array(buf);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) {
    bin += String.fromCharCode(bytes[i]!);
  }
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64);
  const buf = new ArrayBuffer(bin.length);
  const out = new Uint8Array(buf);
  for (let i = 0; i < bin.length; i += 1) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

async function deriveAesKey(passphrase: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<CryptoKey> {
  const rawKey = new TextEncoder().encode(passphrase);
  const keyMaterial = await crypto.subtle.importKey('raw', rawKey, 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export function isEncryptedBackup(raw: string): boolean {
  try {
    const parsed: unknown = JSON.parse(raw);
    return (
      typeof parsed === 'object' &&
      parsed !== null &&
      (parsed as Partial<EncryptedEnvelope>).format === ENCRYPTED_BACKUP_FORMAT
    );
  } catch {
    return false;
  }
}

export async function encryptBackupJson(plaintext: string, passphrase: string): Promise<string> {
  if (passphrase.length === 0) throw new Error('Passphrase is required.');
  const saltBuf = new ArrayBuffer(16);
  const salt = new Uint8Array(saltBuf);
  crypto.getRandomValues(salt);
  const ivBuf = new ArrayBuffer(12);
  const iv = new Uint8Array(ivBuf);
  crypto.getRandomValues(iv);

  const key = await deriveAesKey(passphrase, salt, KDF_ITERATIONS);
  const encoded = new TextEncoder().encode(plaintext);
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoded);

  const envelope: EncryptedEnvelope = {
    format: ENCRYPTED_BACKUP_FORMAT,
    version: ENCRYPTED_BACKUP_VERSION,
    kdf: KDF_NAME,
    iterations: KDF_ITERATIONS,
    salt: bytesToHex(salt),
    iv: bytesToHex(iv),
    ciphertext: bytesToBase64(new Uint8Array(cipher)),
  };
  return JSON.stringify(envelope, null, 2);
}

export async function decryptBackupJson(raw: string, passphrase: string): Promise<string> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('Encrypted backup is not valid JSON.');
  }
  const env = parsed as Partial<EncryptedEnvelope>;
  if (
    env.format !== ENCRYPTED_BACKUP_FORMAT ||
    env.version !== ENCRYPTED_BACKUP_VERSION ||
    env.kdf !== KDF_NAME ||
    typeof env.iterations !== 'number' ||
    env.iterations < 10_000 ||
    typeof env.salt !== 'string' ||
    typeof env.iv !== 'string' ||
    typeof env.ciphertext !== 'string'
  ) {
    throw new Error('Invalid encrypted backup envelope.');
  }
  const salt = hexToBytes(env.salt);
  const iv = hexToBytes(env.iv);
  const ciphertext = base64ToBytes(env.ciphertext);
  const key = await deriveAesKey(passphrase, salt, env.iterations);
  const plainBuf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ciphertext);
  return new TextDecoder().decode(plainBuf);
}
