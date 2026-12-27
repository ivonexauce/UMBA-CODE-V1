import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes, timingSafeEqual } from "node:crypto"
import { join } from "node:path"
import { config, isValidEncryptionKey } from "./config"

const ALGORITHM = "aes-256-gcm"
const SALT_LENGTH = 16
const IV_LENGTH = 12
const TAG_LENGTH = 16
const KEY_LENGTH = 32
const KEY_FILENAME = ".encryption-key"

let cachedKey: Buffer | null = null

function decodeKey(raw: string): Buffer {
  const key = Buffer.from(raw, "base64")
  if (!isValidEncryptionKey(raw) || key.length !== KEY_LENGTH) {
    throw new Error("Encryption key must be a base64-encoded 32-byte key")
  }
  return key
}

/**
 * Resolve the AES-256-GCM key used for provider settings, stored BackAI
 * sessions, and authorization code copies.
 *
 * Production deployments must provide `UMBA_PROVIDER_ENCRYPTION_KEY`
 * (validated at startup, so ciphertext never depends on a key stored beside
 * the database). Development/test runs without the env var generate a random
 * key file with mode 0600 inside the private data directory.
 */
function encryptionKey(): Buffer {
  if (cachedKey) return cachedKey
  const configured = config.providerEncryptionKey
  if (configured) {
    if (!isValidEncryptionKey(configured)) {
      throw new Error("UMBA_PROVIDER_ENCRYPTION_KEY is not a base64-encoded 32-byte key")
    }
    cachedKey = decodeKey(configured)
    return cachedKey
  }
  if (config.isProduction) {
    throw new Error("UMBA_PROVIDER_ENCRYPTION_KEY is required in production")
  }
  mkdirSync(config.dataDir, { recursive: true, mode: 0o700 })
  const keyPath = join(config.dataDir, KEY_FILENAME)
  if (existsSync(keyPath)) {
    try {
      chmodSync(keyPath, 0o600)
    } catch {
      // Best effort; the file may be on a filesystem without chmod.
    }
    cachedKey = decodeKey(readFileSync(keyPath, "utf8").trim())
    return cachedKey
  }
  const generated = randomBytes(KEY_LENGTH).toString("base64")
  try {
    writeFileSync(keyPath, `${generated}\n`, { flag: "wx", mode: 0o600 })
    cachedKey = decodeKey(generated)
    return cachedKey
  } catch (error) {
    if ((error as NodeJS.ErrnoException)?.code === "EEXIST") {
      cachedKey = decodeKey(readFileSync(keyPath, "utf8").trim())
      return cachedKey
    }
    throw error
  }
}

/** Reset the cached key after tests change configuration. */
export function resetEncryptionKeyCache(): void {
  cachedKey = null
}

export interface SealedSecret {
  ciphertext: string // base64 of salt + iv + auth tag + ciphertext
}

/** Derive a per-record key from the master key and the record's random salt. */
function recordKey(masterKey: Buffer, salt: Buffer): Buffer {
  return Buffer.from(hkdfSync("sha256", masterKey, salt, "umba-gateway-secret-v1", KEY_LENGTH))
}

/** Encrypts a plaintext secret (for example a provider API key). */
export function encryptSecret(plaintext: string): string {
  const salt = randomBytes(SALT_LENGTH)
  const key = recordKey(encryptionKey(), salt)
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
  const key = recordKey(encryptionKey(), salt)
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
