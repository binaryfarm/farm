import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from "node:crypto"

export function toBase64Url(buffer: Uint8Array): string {
  return Buffer.from(buffer)
    .toString("base64")
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/u, "")
}

export function generateToken(bytes = 32): string {
  return toBase64Url(randomBytes(bytes))
}

const SCRYPT_KEY_LENGTH = 64

let controlPlaneKey: string | null = null

export function initializeControlPlaneKey(value: string) {
  controlPlaneKey = value
}

export function ensureControlPlaneKey() {
  if (controlPlaneKey) {
    return controlPlaneKey
  }

  throw new Error("Control plane key has not been initialized")
}

function encryptionKey() {
  return createHash("sha256").update(ensureControlPlaneKey()).digest()
}

export function encryptValue(plaintext: string) {
  const iv = randomBytes(12)
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv)
  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ])
  const tag = cipher.getAuthTag()
  return `${iv.toString("base64")}:${tag.toString("base64")}:${encrypted.toString("base64")}`
}

export function decryptValue(ciphertext: string) {
  const [ivPart, tagPart, bodyPart] = ciphertext.split(":")
  if (!ivPart || !tagPart || !bodyPart) {
    throw new Error("Invalid encrypted payload")
  }

  const decipher = createDecipheriv(
    "aes-256-gcm",
    encryptionKey(),
    Buffer.from(ivPart, "base64")
  )
  decipher.setAuthTag(Buffer.from(tagPart, "base64"))
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(bodyPart, "base64")),
    decipher.final(),
  ])
  return decrypted.toString("utf8")
}

export function hashSecret(secret: string): string {
  const salt = randomBytes(16)
  const digest = scryptSync(secret, salt, SCRYPT_KEY_LENGTH)
  return `${salt.toString("base64")}:${Buffer.from(digest).toString("base64")}`
}

export function verifySecret(secret: string, storedHash: string): boolean {
  const [saltPart, digestPart] = storedHash.split(":")
  if (!saltPart || !digestPart) {
    return false
  }

  const salt = Buffer.from(saltPart, "base64")
  const expected = Buffer.from(digestPart, "base64")
  const actual = Buffer.from(scryptSync(secret, salt, expected.length))

  if (actual.length !== expected.length) {
    return false
  }

  return timingSafeEqual(actual, expected)
}
