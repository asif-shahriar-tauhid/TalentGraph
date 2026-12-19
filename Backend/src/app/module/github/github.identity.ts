import httpStatus from "http-status";
import { prisma } from "../../lib/prisma";
import { TokenDecryptionError, decryptToken } from "../../lib/tokenCrypto";
import { AppError } from "../../utils/AppError";

export type GithubIdentityErrorCode =
  | "NOT_CONNECTED"
  | "TOKEN_REVOKED"
  | "ID_MISMATCH"
  | "OUTAGE";

export class GithubIdentityError extends AppError {
  readonly code: GithubIdentityErrorCode;
  readonly retryable: boolean;

  constructor(
    code: GithubIdentityErrorCode,
    statusCode: number,
    message: string,
    retryable: boolean,
  ) {
    super(statusCode, message);
    this.name = "GithubIdentityError";
    this.code = code;
    this.retryable = retryable;
  }
}

export interface VerifyGithubIdentityInput {
  userId: string;
  storedGithubId: string | null | undefined;
  encryptedToken: string | null | undefined;
}

export interface VerifiedGithubIdentity {
  token: string;
  login: string;
  githubNumericId: string;
}

export interface GithubIdentityVerifierDeps {
  fetchImpl?: typeof globalThis.fetch;
  timeoutMs?: number;
  onRevokedToken?: (userId: string) => Promise<void>;
}

const DEFAULT_TIMEOUT_MS = 10_000;
const GITHUB_USER_URL = "https://api.github.com/user";

const defaultClearRevokedToken = async (userId: string): Promise<void> => {
  await prisma.user.update({
    where: { id: userId },
    data: { githubToken: null },
  });
};

/**
 * Single source of truth for candidate GitHub identity verification.
 * Requires a linked githubId + OAuth token and a live GitHub /user lookup whose
 * numeric ID matches. Never falls back to profile.links.github; outages fail closed.
 */
export class GithubIdentityVerifier {
  private readonly fetchImpl: typeof globalThis.fetch;
  private readonly timeoutMs: number;
  private readonly onRevokedToken: (userId: string) => Promise<void>;

  constructor(deps: GithubIdentityVerifierDeps = {}) {
    this.fetchImpl = deps.fetchImpl ?? ((...args) => globalThis.fetch(...args));
    this.timeoutMs = deps.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.onRevokedToken = deps.onRevokedToken ?? defaultClearRevokedToken;
  }

  async verify(input: VerifyGithubIdentityInput): Promise<VerifiedGithubIdentity> {
    const expectedId = input.storedGithubId?.trim() ?? "";
    let token: string | null;
    try {
      token = decryptToken(input.encryptedToken ?? null);
    } catch (err) {
      if (err instanceof TokenDecryptionError) {
        if (err.reason !== "MISSING_KEY") {
          await this.onRevokedToken(input.userId);
        }
        throw new GithubIdentityError(
          "TOKEN_REVOKED",
          httpStatus.BAD_GATEWAY,
          "GITHUB_REAUTH_REQUIRED: Your stored GitHub token could not be decrypted. Please reconnect your GitHub account.",
          false,
        );
      }
      throw err;
    }

    if (!expectedId || !token) {
      throw new GithubIdentityError(
        "NOT_CONNECTED",
        httpStatus.BAD_REQUEST,
        "GITHUB_REAUTH_REQUIRED: Connect your GitHub account before selecting or syncing repositories.",
        false,
      );
    }

    let res: Response;
    try {
      res = await this.fetchImpl(GITHUB_USER_URL, {
        headers: {
          "User-Agent": "TalentGraph-Backend",
          Accept: "application/vnd.github+json",
          Authorization: `Bearer ${token}`,
        },
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch {
      throw new GithubIdentityError(
        "OUTAGE",
        httpStatus.SERVICE_UNAVAILABLE,
        "Could not reach GitHub to verify your account identity. Please retry shortly.",
        true,
      );
    }

    if (res.status === 401) {
      await res.body?.cancel().catch(() => {});
      await this.onRevokedToken(input.userId);
      throw new GithubIdentityError(
        "TOKEN_REVOKED",
        httpStatus.BAD_GATEWAY,
        "GITHUB_REAUTH_REQUIRED: Your GitHub token expired or was revoked. Please reconnect GitHub and retry.",
        false,
      );
    }

    if (res.status === 429 || res.status === 403) {
      await res.body?.cancel().catch(() => {});
      throw new GithubIdentityError(
        "OUTAGE",
        res.status === 429 ? httpStatus.TOO_MANY_REQUESTS : httpStatus.SERVICE_UNAVAILABLE,
        "GitHub temporarily rejected identity verification (rate limit or upstream access error). Please retry shortly.",
        true,
      );
    }

    if (!res.ok) {
      await res.body?.cancel().catch(() => {});
      throw new GithubIdentityError(
        "OUTAGE",
        httpStatus.SERVICE_UNAVAILABLE,
        `GitHub identity verification failed with HTTP ${res.status}. Please retry shortly.`,
        true,
      );
    }

    let body: { id?: number | string; login?: string };
    try {
      body = (await res.json()) as { id?: number | string; login?: string };
    } catch {
      throw new GithubIdentityError(
        "OUTAGE",
        httpStatus.BAD_GATEWAY,
        "GitHub returned an unreadable identity payload. Please retry shortly.",
        true,
      );
    }

    const liveId =
      body.id !== undefined && body.id !== null ? String(body.id).trim() : "";
    const liveLogin = typeof body.login === "string" ? body.login.trim() : "";

    if (!liveId || !liveLogin) {
      throw new GithubIdentityError(
        "OUTAGE",
        httpStatus.BAD_GATEWAY,
        "GitHub returned an incomplete identity payload. Please retry shortly.",
        true,
      );
    }

    if (liveId !== expectedId) {
      throw new GithubIdentityError(
        "ID_MISMATCH",
        httpStatus.FORBIDDEN,
        "Authenticated GitHub account ID does not match your linked GitHub profile. Please reconnect your GitHub account.",
        false,
      );
    }

    return {
      token,
      login: liveLogin,
      githubNumericId: liveId,
    };
  }
}

export const githubIdentityVerifier = new GithubIdentityVerifier();
