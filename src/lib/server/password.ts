import {
  randomBytes,
  scrypt as scryptCallback,
  scryptSync,
  timingSafeEqual,
} from 'node:crypto';

const SCRYPT_OPTIONS = { N: 16_384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const KEY_LENGTH = 64;

function deriveScrypt(password: string, salt: Buffer, keyLength: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(password, salt, keyLength, SCRYPT_OPTIONS, (error, derivedKey) => {
      if (error) reject(error);
      else resolve(derivedKey as Buffer);
    });
  });
}

function serializeHash(salt: Buffer, derived: Buffer): string {
  return `scrypt$16384$8$1$${salt.toString('base64url')}$${derived.toString('base64url')}`;
}

/**
 * Used when an account or password hash does not exist so invalid credentials
 * still perform one scrypt verification and cannot be enumerated by timing.
 */
export const DUMMY_PASSWORD_HASH = serializeHash(
  Buffer.from('valora-dummy-password-salt-v1', 'utf8'),
  scryptSync('not-a-real-valora-password', 'valora-dummy-password-salt-v1', KEY_LENGTH, SCRYPT_OPTIONS),
);

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return serializeHash(salt, await deriveScrypt(password, salt, KEY_LENGTH));
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  if (!password || password.length > 128) return false;

  const [algorithm, n, r, p, saltPart, hashPart] = storedHash.split('$');
  if (algorithm !== 'scrypt' || n !== '16384' || r !== '8' || p !== '1' || !saltPart || !hashPart) {
    return false;
  }

  try {
    const salt = Buffer.from(saltPart, 'base64url');
    const expected = Buffer.from(hashPart, 'base64url');
    if (!salt.length || !expected.length) return false;

    const actual = await deriveScrypt(password, salt, expected.length);
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}
