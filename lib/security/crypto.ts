import crypto from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const IV_BYTES = 12;
const TAG_BYTES = 16;

/** Refuses shortened IVs or tags: a truncated GCM tag makes forged ciphertext far easier to get accepted. */
function exact(b64: string, bytes: number, what: string): Buffer {
  const b = Buffer.from(b64, "base64");
  if (b.byteLength !== bytes) throw new RangeError(`${what} must be exactly ${bytes} bytes`);
  return b;
}
const KEY_BYTES = 32;

export interface EnvelopeEncryptedPayload {
  ciphertextBase64: string;
  ivBase64: string;
  authTagBase64: string;
  wrappedDekBase64: string;
  wrappedDekIvBase64: string;
  wrappedDekAuthTagBase64: string;
  sha256Hex: string;
}

export function sha256Hex(data: Uint8Array): string {
  return crypto.createHash("sha256").update(data).digest("hex");
}

export function generateDataKey(): Buffer {
  return crypto.randomBytes(KEY_BYTES);
}

/**
 * Envelope encryption using AES-256-GCM:
 * 1. Encrypts document bytes with a fresh per-case/per-file 256-bit DEK.
 * 2. Wraps the DEK with the master KEK (stored in Supabase Vault in production).
 * 3. Computes SHA-256 of the plaintext for integrity verification.
 */
export function envelopeEncrypt(
  plaintext: Uint8Array,
  masterKey: Buffer
): EnvelopeEncryptedPayload {
  if (masterKey.byteLength !== KEY_BYTES) {
    throw new RangeError("Master key must be exactly 32 bytes (256 bits)");
  }

  const dek = generateDataKey();
  const dataIv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv(ALGORITHM, dek, dataIv);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();

  const wrapIv = crypto.randomBytes(IV_BYTES);
  const wrapCipher = crypto.createCipheriv(ALGORITHM, masterKey, wrapIv);
  const wrappedDek = Buffer.concat([wrapCipher.update(dek), wrapCipher.final()]);
  const wrappedDekAuthTag = wrapCipher.getAuthTag();

  // Zeroize plaintext DEK in memory immediately after wrapping
  dek.fill(0);

  return {
    ciphertextBase64: ciphertext.toString("base64"),
    ivBase64: dataIv.toString("base64"),
    authTagBase64: authTag.toString("base64"),
    wrappedDekBase64: wrappedDek.toString("base64"),
    wrappedDekIvBase64: wrapIv.toString("base64"),
    wrappedDekAuthTagBase64: wrappedDekAuthTag.toString("base64"),
    sha256Hex: sha256Hex(plaintext),
  };
}

export function envelopeDecrypt(
  payload: EnvelopeEncryptedPayload,
  masterKey: Buffer
): Buffer {
  if (masterKey.byteLength !== KEY_BYTES) {
    throw new RangeError("Master key must be exactly 32 bytes (256 bits)");
  }

  const unwrapDecipher = crypto.createDecipheriv(
    ALGORITHM,
    masterKey,
    exact(payload.wrappedDekIvBase64, IV_BYTES, "Wrapped key IV"),
    { authTagLength: TAG_BYTES }
  );
  unwrapDecipher.setAuthTag(
    exact(payload.wrappedDekAuthTagBase64, TAG_BYTES, "Wrapped key tag")
  );
  const dek = Buffer.concat([
    unwrapDecipher.update(Buffer.from(payload.wrappedDekBase64, "base64")),
    unwrapDecipher.final(),
  ]);

  try {
    const decipher = crypto.createDecipheriv(
      ALGORITHM,
      dek,
      exact(payload.ivBase64, IV_BYTES, "IV"),
      { authTagLength: TAG_BYTES }
    );
    decipher.setAuthTag(exact(payload.authTagBase64, TAG_BYTES, "Tag"));
    const plaintext = Buffer.concat([
      decipher.update(Buffer.from(payload.ciphertextBase64, "base64")),
      decipher.final(),
    ]);

    const actualHash = sha256Hex(plaintext);
    if (actualHash !== payload.sha256Hex) {
      throw new Error("Integrity check failed: SHA-256 mismatch");
    }
    return plaintext;
  } finally {
    dek.fill(0);
  }
}
