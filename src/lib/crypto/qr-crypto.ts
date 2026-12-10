import crypto from 'crypto';

export interface Ed25519KeyPair {
  publicKeyPem: string;
  privateKeyPem: string;
}

/**
 * Generates an Ed25519 keypair for gate devices or institutional signing authorities.
 */
export function generateEd25519KeyPair(): Ed25519KeyPair {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519', {
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  return {
    publicKeyPem: publicKey,
    privateKeyPem: privateKey,
  };
}

/**
 * Signs data using Ed25519 private key.
 * Output: Base64Url-encoded signature string.
 */
export function signEd25519(data: string, privateKeyPem: string): string {
  const signature = crypto.sign(
    null,
    Buffer.from(data, 'utf-8'),
    privateKeyPem
  );
  return signature
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

/**
 * Verifies an Ed25519 signature against data using public key.
 */
export function verifyEd25519(
  data: string,
  signatureBase64Url: string,
  publicKeyPem: string
): boolean {
  try {
    let base64 = signatureBase64Url.replace(/-/g, '+').replace(/_/g, '/');
    while (base64.length % 4) {
      base64 += '=';
    }
    const signatureBuffer = Buffer.from(base64, 'base64');
    return crypto.verify(
      null,
      Buffer.from(data, 'utf-8'),
      publicKeyPem,
      signatureBuffer
    );
  } catch {
    return false;
  }
}

/**
 * Encrypts sensitive student identifiers using AES-256-GCM.
 * Output: `iv:authTag:ciphertext` in hex.
 */
export function encryptAesGcm(text: string, secret32Bytes: Buffer): string {
  const iv = crypto.randomBytes(12); // Standard 96-bit IV for GCM
  const cipher = crypto.createCipheriv('aes-256-gcm', secret32Bytes, iv);

  let encrypted = cipher.update(text, 'utf-8', 'hex');
  encrypted += cipher.final('hex');

  const authTag = cipher.getAuthTag().toString('hex');
  return `${iv.toString('hex')}:${authTag}:${encrypted}`;
}

/**
 * Decrypts AES-256-GCM encrypted payload.
 */
export function decryptAesGcm(
  encryptedPayload: string,
  secret32Bytes: Buffer
): string | null {
  try {
    const parts = encryptedPayload.split(':');
    if (parts.length !== 3) return null;

    const [ivHex, authTagHex, cipherHex] = parts;
    const iv = Buffer.from(ivHex, 'hex');
    const authTag = Buffer.from(authTagHex, 'hex');

    const decipher = crypto.createDecipheriv('aes-256-gcm', secret32Bytes, iv);
    decipher.setAuthTag(authTag);

    let decrypted = decipher.update(cipherHex, 'hex', 'utf-8');
    decrypted += decipher.final('utf-8');
    return decrypted;
  } catch {
    return null;
  }
}

/**
 * Computes SHA-256 hash in lowercase hexadecimal format.
 */
export function sha256Hex(data: string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}
