import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scryptAsync = promisify(scrypt) as (
  password: string,
  salt: string,
  keylen: number,
) => Promise<Buffer>;

const KEY_LEN = 64;

/** Hash a password with scrypt. Format: `scrypt:<salt-hex>:<hash-hex>`. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  const derived = await scryptAsync(password, salt, KEY_LEN);
  return `scrypt:${salt}:${derived.toString("hex")}`;
}

/** Verify a plaintext password against a stored `scrypt:<salt>:<hash>` string. */
export async function verifyPassword(
  password: string,
  stored: string,
): Promise<boolean> {
  const [scheme, salt, hash] = stored.split(":");
  if (scheme !== "scrypt" || !salt || !hash) return false;

  const derived = await scryptAsync(password, salt, KEY_LEN);
  const storedHash = Buffer.from(hash, "hex");
  if (storedHash.length !== derived.length) return false;

  return timingSafeEqual(storedHash, derived);
}
