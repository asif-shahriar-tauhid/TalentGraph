import type { JWTPayload, UserRole } from "@/types/auth.types";

const AUTH_ROUTES = [
  "/login",
  "/register",
  "/signup",
  "/account-verify",
  "/forgot-password",
  "/reset-password",
];

/**
 * Safely decodes a base64url encoded JWT payload in browser or edge environments.
 */
export function decodeJwtPayload(token?: string | null): JWTPayload | null {
  if (!token || typeof token !== "string") return null;

  try {
    let cleanToken = token.trim();
    try {
      cleanToken = decodeURIComponent(cleanToken);
    } catch {
      // Keep original if not URI-encoded
    }
    const parts = cleanToken.split(".");
    if (parts.length < 2) return null;

    let base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    while (base64.length % 4) {
      base64 += "=";
    }

    const decodedString = decodeURIComponent(
      atob(base64)
        .split("")
        .map((c) => `%${`00${c.charCodeAt(0).toString(16)}`.slice(-2)}`)
        .join(""),
    );

    const parsed = JSON.parse(decodedString) as JWTPayload;
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Synchronizes accessToken to document.cookie on the frontend domain so
 * Next.js proxy.ts detects the session across cross-origin deployments.
 */
export function syncClientAuthCookie(token?: string | null) {
  if (typeof document === "undefined" || !token) return;
  const isHttps =
    typeof window !== "undefined" && window.location.protocol === "https:";
  const secureFlag = isHttps ? "; Secure" : "";
  document.cookie = `accessToken=${encodeURIComponent(token)}; path=/; max-age=86400; SameSite=Lax${secureFlag}`;
}

export function clearClientAuthCookie() {
  if (typeof document === "undefined") return;
  document.cookie =
    "accessToken=; path=/; max-age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT;";
}

export function getClientAuthToken(): string | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.match(/(?:^|;\s*)accessToken=([^;]*)/);
  return match ? decodeURIComponent(match[1]) : null;
}

const OAUTH_ERROR_MESSAGES: Record<string, string> = {
  invalid_oauth_state:
    "Your sign-in session could not be verified. Please try signing in again.",
  oauth_state_expired:
    "Your sign-in session expired before completion. Please try again.",
  github_authorization_cancelled: "GitHub sign-in was cancelled.",
  github_authorization_failed: "GitHub authorization failed. Please try again.",
  github_email_conflict:
    "This email is already linked to a different GitHub account.",
  github_authentication_failed:
    "Could not complete GitHub sign-in. Please try again.",
  google_authorization_cancelled: "Google sign-in was cancelled.",
  google_authorization_failed: "Google authorization failed. Please try again.",
  google_recruiter_only:
    "Google sign-in is only available for recruiter accounts. Candidates must sign in with GitHub.",
  google_email_not_verified:
    "Your Google account email must be verified before signing in.",
  google_email_conflict:
    "This email is already linked to a different Google account.",
  google_authentication_failed:
    "Could not complete Google sign-in. Please try again.",
  account_blocked: "Your account has been blocked. Please contact support.",
  account_deleted: "This account no longer exists.",
  oauth_service_unavailable:
    "Authentication service is temporarily unavailable. Please try again shortly.",
};

export function getOAuthErrorMessage(errorCode?: string | null): string | null {
  if (!errorCode || typeof errorCode !== "string") return null;
  const normalized = errorCode.trim();
  return OAUTH_ERROR_MESSAGES[normalized] ?? null;
}

export function resolveRecruiterOAuthState(
  redirectUrl?: string | null,
): string | undefined {
  if (!redirectUrl || typeof redirectUrl !== "string") return undefined;
  const trimmed = redirectUrl.trim();
  if (
    trimmed.startsWith("/recruiter") &&
    !trimmed.startsWith("//") &&
    !trimmed.includes("\\")
  ) {
    return trimmed;
  }
  return "/recruiter";
}

/**
 * Maps each application role to its base portal path.
 */
export function getRoleDashboardUrl(role?: UserRole | string | null): string {
  const normalized = role?.toUpperCase();
  switch (normalized) {
    case "SYSTEM_ADMIN":
    case "ADMIN":
      return "/admin";
    case "RECRUITER":
    case "SUB_RECRUITER":
      return "/recruiter";
    case "CANDIDATE":
    default:
      return "/candidate";
  }
}

/**
 * Resolves the post-authentication redirect URL safely (prevents open redirects
 * and enforces role path boundaries).
 */
export function resolvePostAuthUrl(options: {
  accessToken?: string | null;
  userRole?: string | null;
  redirectUrl?: string | null;
}): string {
  const { accessToken, userRole, redirectUrl } = options;

  let role = userRole;
  if (!role && accessToken) {
    const decoded = decodeJwtPayload(accessToken);
    if (decoded?.role) role = decoded.role;
  }

  const defaultDashboard = getRoleDashboardUrl(role);
  if (!redirectUrl) return defaultDashboard;

  let cleanRedirect = redirectUrl.trim();
  try {
    cleanRedirect = decodeURIComponent(cleanRedirect);
  } catch {
    // preserve if malformed
  }

  if (
    cleanRedirect.startsWith("http://") ||
    cleanRedirect.startsWith("https://")
  ) {
    try {
      const parsed = new URL(cleanRedirect);
      cleanRedirect = `${parsed.pathname}${parsed.search}`;
    } catch {
      return defaultDashboard;
    }
  }

  const isSafeRelative =
    cleanRedirect.startsWith("/") &&
    !cleanRedirect.startsWith("//") &&
    !AUTH_ROUTES.some((route) => cleanRedirect.startsWith(route));

  if (!isSafeRelative) return defaultDashboard;

  const normalizedRole = role?.toUpperCase();
  if (normalizedRole === "CANDIDATE") {
    if (
      cleanRedirect.startsWith("/admin") ||
      cleanRedirect.startsWith("/recruiter")
    ) {
      return "/candidate";
    }
    return cleanRedirect;
  }

  if (normalizedRole === "RECRUITER" || normalizedRole === "SUB_RECRUITER") {
    if (cleanRedirect.startsWith("/admin")) {
      return "/recruiter";
    }
    return cleanRedirect;
  }

  return cleanRedirect;
}
