import "../../../test/setup";
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import config from "../../config";
import {
  TokenDecryptionError,
  decryptToken,
  encryptToken,
} from "../tokenCrypto";

const savedKey = config.token_encryption_key;
const savedEnv = config.node_env;

describe("tokenCrypto", () => {
  afterEach(() => {
    config.token_encryption_key = savedKey;
    config.node_env = savedEnv;
  });

  it("encrypts and decrypts tokens round-trip with a 64-hex key", () => {
    config.token_encryption_key = "a".repeat(64);
    const encrypted = encryptToken("gho_secret_123");
    assert.ok(encrypted.startsWith("enc:v1:"));
    assert.equal(decryptToken(encrypted), "gho_secret_123");
  });

  it("returns legacy plaintext tokens unchanged", () => {
    config.token_encryption_key = "b".repeat(64);
    assert.equal(decryptToken("gho_legacy_plain"), "gho_legacy_plain");
    assert.equal(decryptToken(null), null);
  });

  it("throws TokenDecryptionError(DECRYPT_FAILED) when decrypted with the wrong key", () => {
    config.token_encryption_key = "a".repeat(64);
    const encrypted = encryptToken("gho_secret_123");

    config.token_encryption_key = "c".repeat(64);
    assert.throws(
      () => decryptToken(encrypted),
      (err: unknown) =>
        err instanceof TokenDecryptionError && err.reason === "DECRYPT_FAILED",
    );
  });

  it("throws TokenDecryptionError(MALFORMED) for invalid format or bad IV/tag lengths", () => {
    config.token_encryption_key = "a".repeat(64);
    for (const bad of ["enc:v1:onlytwo", "enc:v1:aa:bb:cc", "enc:v1:zz:bb:cc"]) {
      assert.throws(
        () => decryptToken(bad),
        (err: unknown) =>
          err instanceof TokenDecryptionError && err.reason === "MALFORMED",
      );
    }
  });

  it("throws TokenDecryptionError(MISSING_KEY) in dev and fails closed in production when key is empty", () => {
    config.token_encryption_key = "a".repeat(64);
    const encrypted = encryptToken("gho_secret_123");

    config.token_encryption_key = "";
    config.node_env = "development";
    assert.throws(
      () => decryptToken(encrypted),
      (err: unknown) =>
        err instanceof TokenDecryptionError && err.reason === "MISSING_KEY",
    );

    config.node_env = "production";
    assert.throws(() => encryptToken("gho_secret_123"), /TOKEN_ENCRYPTION_KEY/);
  });
});
