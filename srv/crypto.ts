import {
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
