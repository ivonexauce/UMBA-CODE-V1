import { createCipheriv, createDecipheriv, randomBytes, scryptSync, timingSafeEqual } from "node:crypto"
import { config, logError } from "./config"

const ALGORITHM = "aes-256-gcm"
const SALT_LENGTH = 16
const IV_LENGTH = 12
const TAG_LENGTH = 16
const KEY_LENGTH = 32
const DERIVATION_CONTEXT = "umba-provider-v1"

/**
 * Reads the gateway-level provider secret encryption key.
 *
 * When `UMBA_PROVIDER_ENCRYPTION_KEY` is set it must be a base64-encoded 32-byte
 * key and is used directly. Otherwise a key is derived per random salt from the
 * data directory, which keeps settings opaque across restarts but is weaker than
 * an operator-provided key. Production deployments should set the env var.
 */
function secretKey(salt: Buffer): Buffer {
  const raw = process.env.UMBA_PROVIDER_ENCRYPTION_KEY
  if (raw) {
    const key = Buffer.from(raw, "base64")
    if (key.length === KEY_LENGTH) return key
    logError("UMBA_PROVIDER_ENCRYPTION_KEY is not a base64-encoded 32-byte key; deriving a per-salt key instead")
  }
  return scryptSync(salt, DERIVATION_CONTEXT, KEY_LENGTH)
}

export interface SealedSecret {
  ciphertext: string // base64 of salt + iv + auth tag + ciphertext
}

/** Encrypts a plaintext secret (for example a provider API key). */
export function encryptSecret(plaintext: string): string {
  const salt = randomBytes(SALT_LENGTH)
  const key = secretKey(salt)
  const iv = randomBytes(IV_LENGTH)
  const cipher = createCipheriv(ALGORITHM, key, iv)
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()])
  const tag = cipher.getAuthTag()
  const blob = Buffer.concat([salt, iv, tag, ciphertext])
  return blob.toString("base64")
}

/** Decrypts a secret produced by `encryptSecret`. */
export function decryptSecret(sealed: string): string {
  const blob = Buffer.from(sealed, "base64")
  if (blob.length < SALT_LENGTH + IV_LENGTH + TAG_LENGTH) {
    throw new Error("Sealed secret is too short")
  }
  const salt = blob.subarray(0, SALT_LENGTH)
  const iv = blob.subarray(SALT_LENGTH, SALT_LENGTH + IV_LENGTH)
  const tag = blob.subarray(SALT_LENGTH + IV_LENGTH, SALT_LENGTH + IV_LENGTH + TAG_LENGTH)
  const ciphertext = blob.subarray(SALT_LENGTH + IV_LENGTH + TAG_LENGTH)
  const key = secretKey(salt)
  const decipher = createDecipheriv(ALGORITHM, key, iv)
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8")
}

/**
 * Constant-time comparison for masked-secret equality checks when rotating.
 * Avoids leaking whether a guess is close through timing.
 */
export function secretEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  return timingSafeEqual(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"))
}
