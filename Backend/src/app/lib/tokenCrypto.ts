import crypto from "node:crypto";
import config from "../config";

const PREFIX = "enc:v1:";
const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;
const HEX_PATTERN = /^[0-9a-fA-F]+$/;

export type TokenDecryptionErrorReason = "MISSING_KEY" | "MALFORMED" | "DECRYPT_FAILED";

export class TokenDecryptionError extends Error {
  constructor(
    public readonly reason: TokenDecryptionErrorReason,
    message: string,
  ) {
    super(message);
    this.name = "TokenDecryptionError";
  }
}

let cachedKeyId: string | undefined;
let cachedKey: Buffer | null = null;

const getKey = (): Buffer | null => {
  const raw = config.token_encryption_key.trim();
  const keyId = `${config.node_env}:${raw}`;
  if (cachedKeyId === keyId) return cachedKey;

  if (!raw) {
    if (config.node_env === "production") {
      throw new Error("TOKEN_ENCRYPTION_KEY must be set in production.");
    }
    console.warn(
      "[tokenCrypto] TOKEN_ENCRYPTION_KEY is not set; storing GitHub tokens unencrypted in development.",
    );
    cachedKeyId = keyId;
    cachedKey = null;
    return null;
  }

  const key = /^[0-9a-fA-F]{64}$/.test(raw)
    ? Buffer.from(raw, "hex")
    : crypto.createHash("sha256").update(raw).digest();

  cachedKeyId = keyId;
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
    throw new TokenDecryptionError(
      "MISSING_KEY",
      "Cannot decrypt stored GitHub token because TOKEN_ENCRYPTION_KEY is missing.",
    );
  }

  const parts = storedToken.slice(PREFIX.length).split(":");
  if (
    parts.length !== 3 ||
    !parts.every((part) => part.length > 0 && part.length % 2 === 0 && HEX_PATTERN.test(part))
  ) {
    throw new TokenDecryptionError("MALFORMED", "Malformed encrypted GitHub token.");
  }

  const [ivHex, tagHex, dataHex] = parts;
  const iv = Buffer.from(ivHex!, "hex");
  const authTag = Buffer.from(tagHex!, "hex");
  const ciphertext = Buffer.from(dataHex!, "hex");

  if (iv.length !== IV_LENGTH || authTag.length !== AUTH_TAG_LENGTH) {
    throw new TokenDecryptionError("MALFORMED", "Malformed encrypted GitHub token.");
  }

  try {
    const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]);
    return decrypted.toString("utf8");
  } catch {
    throw new TokenDecryptionError(
      "DECRYPT_FAILED",
      "Stored GitHub token could not be decrypted. Please reconnect your GitHub account.",
    );
  }
};