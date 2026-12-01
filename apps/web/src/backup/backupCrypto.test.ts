import { describe, expect, it } from 'vitest';
import { decryptBackupJson, encryptBackupJson, isEncryptedBackup } from './backupCrypto';

describe('backup/backupCrypto', () => {
  it('encrypts and decrypts a JSON payload with AES-256-GCM', async () => {
    const sample = '{"format":"mapera-backup","version":1}';
    const sealed = await encryptBackupJson(sample, 'secret-pass');
    expect(isEncryptedBackup(sealed)).toBe(true);
    expect(isEncryptedBackup(sample)).toBe(false);
    expect(sealed).not.toContain('mapera-backup","version');

    const opened = await decryptBackupJson(sealed, 'secret-pass');
    expect(opened).toBe(sample);
  });

  it('rejects wrong passphrase and tampered ciphertext', async () => {
    const sealed = await encryptBackupJson('{"secret":123}', 'right-pass');
    await expect(decryptBackupJson(sealed, 'wrong-pass')).rejects.toThrow();

    const parsed = JSON.parse(sealed) as { ciphertext: string };
    parsed.ciphertext = 'AAAA' + parsed.ciphertext.slice(4);
    await expect(decryptBackupJson(JSON.stringify(parsed), 'right-pass')).rejects.toThrow();
  });
});
