export type TGithubFlow = "web" | "mobile";

export type OAuthOriginPath = "/login" | "/register" | "/signup";

const ALLOWED_OAUTH_ORIGIN_PATHS = new Set<string>(["/login", "/register", "/signup"]);

export const normalizeOAuthOriginPath = (path?: string): OAuthOriginPath | undefined => {
  if (typeof path !== "string") return undefined;
  const trimmed = path.trim();
  return ALLOWED_OAUTH_ORIGIN_PATHS.has(trimmed) ? (trimmed as OAuthOriginPath) : undefined;
};

export const isAllowedOAuthOriginPath = (path?: string): path is OAuthOriginPath =>
  normalizeOAuthOriginPath(path) !== undefined;

/**
 * GitHub redirects every client to the same backend callback. We tell them apart by `state`:
 *  - empty, a site-relative path ("/candidate"), or a server-issued "web.<token>" -> web flow
 *  - anything else (the mobile app's random CSRF state) -> mobile: hand the raw code back via deep link
 */
export const classifyGithubState = (state?: string): TGithubFlow => {
  if (!state) return "web";
  return state.startsWith("/") || state.startsWith("web.") ? "web" : "mobile";
};

/** Only same-site relative paths, never protocol-relative or backslash tricks. */
export const isSafeRedirectPath = (path?: string): path is string =>
  Boolean(path) &&
  path!.startsWith("/") &&
  !path!.startsWith("//") &&
  !path!.includes("\\") &&
  !/[\u0000-\u001f]/.test(path!) &&
  !path!.startsWith("/login") &&
  !path!.startsWith("/register") &&
  !path!.startsWith("/signup");

export const isSafeRecruiterRedirectPath = (path?: string): path is string =>
  isSafeRedirectPath(path) &&
  !path.startsWith("/candidate") &&
  !path.startsWith("/admin");

export const getRoleDashboardPath = (role: string): string => {
  if (role === "SYSTEM_ADMIN") return "/admin";
  if (role === "RECRUITER" || role === "SUB_RECRUITER") return "/recruiter";
  return "/candidate";
};

export const buildMobileRedirect = (
  baseUrl: string,
  params: Record<string, string | undefined>,
): string => {
  const url = new URL(baseUrl);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) url.searchParams.set(key, value);
  }
  return url.toString();
};
