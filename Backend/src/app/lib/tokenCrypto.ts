import crypto from "node:crypto";
import config from "../config";

const PREFIX = "enc:v1:";
const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;

let cachedKey: Buffer | null | undefined;

const getKey = (): Buffer | null => {
  if (cachedKey !== undefined) return cachedKey;

  const raw = config.token_encryption_key.trim();
  if (!raw) {
    if (config.node_env === "production") {
      throw new Error("TOKEN_ENCRYPTION_KEY must be set in production.");
    }
    console.warn(
      "[tokenCrypto] TOKEN_ENCRYPTION_KEY is not set; storing GitHub tokens unencrypted in development.",
    );
    cachedKey = null;
    return null;
  }

  const key = /^[0-9a-fA-F]{64}$/.test(raw)
    ? Buffer.from(raw, "hex")
    : crypto.createHash("sha256").update(raw).digest();

  cachedKey = key;
  return key;
};

export const isEncryptedToken = (value: string | null | undefined): boolean =>
  typeof value === "string" && value.startsWith(PREFIX);

export const encryptToken = (plainToken: string): string => {
  if (!plainToken || isEncryptedToken(plainToken)) return plainToken;

  const key = getKey();
  if (!key) return plainToken;

  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plainToken, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return `${PREFIX}${iv.toString("hex")}:${authTag.toString("hex")}:${encrypted.toString("hex")}`;
};

/**
 * Decrypts an `enc:v1:...` token. Legacy plaintext tokens stored before
 * encryption was enabled are returned as-is for seamless migration.
 */
export const decryptToken = (storedToken: string | null | undefined): string | null => {
  if (!storedToken) return null;
  if (!isEncryptedToken(storedToken)) return storedToken;

  const key = getKey();
  if (!key) {
    throw new Error(
      "Cannot decrypt stored GitHub token because TOKEN_ENCRYPTION_KEY is missing.",
    );
  }

  const parts = storedToken.slice(PREFIX.length).split(":");
  if (parts.length !== 3) {
    throw new Error("Malformed encrypted GitHub token.");
  }

  const [ivHex, tagHex, dataHex] = parts;
  const iv = Buffer.from(ivHex!, "hex");
  const authTag = Buffer.from(tagHex!, "hex");
  const ciphertext = Buffer.from(dataHex!, "hex");

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
};