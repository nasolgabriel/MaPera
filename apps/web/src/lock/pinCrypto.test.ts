import { describe, expect, it } from 'vitest';
import {
  PIN_KDF_ITERATIONS,
  constantTimeEqual,
  deriveDbKey,
  deriveVerifier,
  randomSalt,
} from './pinCrypto';

describe('constantTimeEqual', () => {
  it('matches identical strings', () => {
    expect(constantTimeEqual('abc123', 'abc123')).toBe(true);
  });

  it('rejects different strings of the same length', () => {
    expect(constantTimeEqual('abc123', 'abc124')).toBe(false);
  });

  it('rejects different lengths', () => {
    expect(constantTimeEqual('abc', 'abcd')).toBe(false);
    expect(constantTimeEqual('', 'a')).toBe(false);
  });

  it('matches two empty strings', () => {
    expect(constantTimeEqual('', '')).toBe(true);
  });
});

describe('randomSalt', () => {
  it('produces a fresh 16-byte base64 salt each call', () => {
    const a = randomSalt();
    const b = randomSalt();
    expect(a).not.toBe(b);
    expect(atob(a)).toHaveLength(16);
  });
});

describe('PBKDF2 derivation', () => {
  it('is deterministic for the same PIN and salt', async () => {
    const salt = randomSalt();
    expect(await deriveVerifier('1234', salt)).toBe(await deriveVerifier('1234', salt));
  });

  it('changes with the PIN', async () => {
    const salt = randomSalt();
    expect(await deriveVerifier('1234', salt)).not.toBe(await deriveVerifier('1235', salt));
  });

  it('changes with the salt, so the same PIN never yields the same verifier twice', async () => {
    expect(await deriveVerifier('1234', randomSalt())).not.toBe(
      await deriveVerifier('1234', randomSalt()),
    );
  });

  it('never lets the stored verifier double as the database key', async () => {
    const salt = randomSalt();
    expect(await deriveDbKey('1234', salt)).not.toBe(await deriveVerifier('1234', salt));
  });

  it('derives 256 bits at production PBKDF2 work factor (210,000 iterations)', async () => {
    const salt = randomSalt();
    const [verifier, dbKey] = await Promise.all([
      deriveVerifier('1234', salt, PIN_KDF_ITERATIONS),
      deriveDbKey('1234', salt, PIN_KDF_ITERATIONS),
    ]);
    expect(PIN_KDF_ITERATIONS).toBe(210_000);
    expect(atob(dbKey)).toHaveLength(32);
    expect(dbKey).not.toBe(verifier);
  });
});
