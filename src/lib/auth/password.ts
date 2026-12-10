import crypto from 'crypto';

const ITERATIONS = 100000;
const KEY_LENGTH = 64;
const DIGEST = 'sha512';
const SALT_BYTES = 16;

/**
 * Hashes a plaintext password using PBKDF2-SHA512 with a cryptographically secure random salt.
 * Output format: `$pbkdf2$v=1$iterations=${ITERATIONS}$salt$hash`
 */
export async function hashPassword(password: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(SALT_BYTES).toString('hex');
    crypto.pbkdf2(
      password,
      salt,
      ITERATIONS,
      KEY_LENGTH,
      DIGEST,
      (err, derivedKey) => {
        if (err) return reject(err);
        const hash = derivedKey.toString('hex');
        resolve(`$pbkdf2$v=1$${ITERATIONS}$${salt}$${hash}`);
      }
    );
  });
}

/**
 * Verifies a plaintext password against a stored hash string.
 * Supports timing-safe equality comparison to prevent timing attacks.
 */
export async function verifyPassword(
  password: string,
  storedHash: string
): Promise<boolean> {
  return new Promise((resolve, reject) => {
    if (!storedHash) return resolve(false);

    // Legacy or mock passwords in test/seeds
    if (!storedHash.startsWith('$pbkdf2$v=1$')) {
      if (process.env.NODE_ENV === 'production') {
        return resolve(false);
      }
      // Direct string comparison for unhashed legacy seed passwords (dev fallback only)
      return resolve(password === storedHash);
    }

    const parts = storedHash.split('$');
    // Expected parts: ['', 'pbkdf2', 'v=1', iterations, salt, hash]
    if (parts.length < 6) return resolve(false);

    const iterations = parseInt(parts[3], 10);
    const salt = parts[4];
    const originalHash = parts[5];

    crypto.pbkdf2(
      password,
      salt,
      iterations,
      KEY_LENGTH,
      DIGEST,
      (err, derivedKey) => {
        if (err) return reject(err);
        const derivedHex = derivedKey.toString('hex');

        try {
          const originalBuffer = Buffer.from(originalHash, 'hex');
          const derivedBuffer = Buffer.from(derivedHex, 'hex');
          if (originalBuffer.length !== derivedBuffer.length) {
            return resolve(false);
          }
          resolve(crypto.timingSafeEqual(originalBuffer, derivedBuffer));
        } catch {
          resolve(false);
        }
      }
    );
  });
}
