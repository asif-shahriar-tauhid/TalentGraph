import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  clearClientAuthCookie,
  decodeJwtPayload,
  getClientAuthToken,
  getOAuthErrorMessage,
  getRoleDashboardUrl,
  resolvePostAuthUrl,
  resolveRecruiterOAuthState,
  syncClientAuthCookie,
} from "@/lib/authUtils";

function makeJwt(payload: Record<string, unknown>): string {
  const encodeBase64Url = (value: string) =>
    btoa(
      encodeURIComponent(value).replace(/%([0-9A-F]{2})/g, (_match, p1: string) =>
        String.fromCharCode(parseInt(p1, 16)),
      ),
    )
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");

  return `${encodeBase64Url('{"alg":"HS256","typ":"JWT"}')}.${encodeBase64Url(
    JSON.stringify(payload),
  )}.sig`;
}

describe("authUtils", () => {
  beforeEach(() => {
    clearClientAuthCookie();
  });

  afterEach(() => {
    clearClientAuthCookie();
  });

  describe("decodeJwtPayload", () => {
    it("decodes a valid base64url JWT with UTF-8 content", () => {
      const token = makeJwt({
        sub: "user-123",
        role: "CANDIDATE",
        name: "Fasiha Rahman — Dev",
      });
      expect(decodeJwtPayload(token)).toEqual({
        sub: "user-123",
        role: "CANDIDATE",
        name: "Fasiha Rahman — Dev",
      });
    });

    it("decodes URI-encoded tokens", () => {
      const token = encodeURIComponent(makeJwt({ role: "RECRUITER" }));
      expect(decodeJwtPayload(token)?.role).toBe("RECRUITER");
    });

    it("returns null for invalid, malformed, or empty tokens", () => {
      expect(decodeJwtPayload()).toBeNull();
      expect(decodeJwtPayload(null)).toBeNull();
      expect(decodeJwtPayload("")).toBeNull();
      expect(decodeJwtPayload("not-a-jwt")).toBeNull();
      expect(decodeJwtPayload("a.!!!invalid!!!.c")).toBeNull();
    });
  });

  describe("client auth cookie helpers", () => {
    it("syncs, reads, and clears the accessToken cookie", () => {
      expect(getClientAuthToken()).toBeNull();

      syncClientAuthCookie("token.with+chars=1");
      expect(getClientAuthToken()).toBe("token.with+chars=1");

      clearClientAuthCookie();
      expect(getClientAuthToken()).toBeNull();
    });

    it("ignores empty tokens when syncing cookies", () => {
      syncClientAuthCookie(undefined);
      syncClientAuthCookie("");
      expect(getClientAuthToken()).toBeNull();
    });
  });

  describe("getOAuthErrorMessage", () => {
    it("maps known OAuth error codes with whitespace trimming", () => {
      expect(getOAuthErrorMessage("github_authorization_cancelled")).toBe(
        "GitHub sign-in was cancelled.",
      );
      expect(getOAuthErrorMessage("  google_recruiter_only  ")).toContain(
        "recruiter accounts",
      );
      expect(getOAuthErrorMessage("oauth_service_unavailable")).toContain(
        "temporarily unavailable",
      );
    });

    it("returns null for unknown or missing error codes", () => {
      expect(getOAuthErrorMessage("unknown_code")).toBeNull();
      expect(getOAuthErrorMessage(null)).toBeNull();
      expect(getOAuthErrorMessage(undefined)).toBeNull();
    });
  });

  describe("resolveRecruiterOAuthState", () => {
    it("preserves safe recruiter routes and rejects unsafe or unrelated targets", () => {
      expect(resolveRecruiterOAuthState(null)).toBeUndefined();
      expect(resolveRecruiterOAuthState("/recruiter/jobs/123")).toBe(
        "/recruiter/jobs/123",
      );
      expect(resolveRecruiterOAuthState("/recruiter\\evil")).toBe("/recruiter");
      expect(resolveRecruiterOAuthState("//evil.com/recruiter")).toBe("/recruiter");
      expect(resolveRecruiterOAuthState("/candidate/dashboard")).toBe("/recruiter");
    });
  });

  describe("getRoleDashboardUrl", () => {
    it("maps roles case-insensitively to portal base paths", () => {
      expect(getRoleDashboardUrl("SYSTEM_ADMIN")).toBe("/admin");
      expect(getRoleDashboardUrl("admin")).toBe("/admin");
      expect(getRoleDashboardUrl("RECRUITER")).toBe("/recruiter");
      expect(getRoleDashboardUrl("SUB_RECRUITER")).toBe("/recruiter");
      expect(getRoleDashboardUrl("CANDIDATE")).toBe("/candidate");
      expect(getRoleDashboardUrl(undefined)).toBe("/candidate");
    });
  });

  describe("resolvePostAuthUrl", () => {
    it("extracts role from JWT when userRole is omitted", () => {
      const token = makeJwt({ role: "RECRUITER" });
      expect(resolvePostAuthUrl({ accessToken: token })).toBe("/recruiter");
    });

    it("blocks candidates from recruiter and admin routes", () => {
      expect(
        resolvePostAuthUrl({
          userRole: "CANDIDATE",
          redirectUrl: "/recruiter/jobs",
        }),
      ).toBe("/candidate");
      expect(
        resolvePostAuthUrl({
          userRole: "CANDIDATE",
          redirectUrl: "/admin/users",
        }),
      ).toBe("/candidate");
      expect(
        resolvePostAuthUrl({
          userRole: "CANDIDATE",
          redirectUrl: "/candidate/skillgraph",
        }),
      ).toBe("/candidate/skillgraph");
    });

    it("blocks recruiters from admin routes", () => {
      expect(
        resolvePostAuthUrl({
          userRole: "RECRUITER",
          redirectUrl: "/admin/audit",
        }),
      ).toBe("/recruiter");
      expect(
        resolvePostAuthUrl({
          userRole: "SUB_RECRUITER",
          redirectUrl: "/recruiter/applicants",
        }),
      ).toBe("/recruiter/applicants");
    });

    it("prevents open redirects and auth-route redirect loops", () => {
      expect(
        resolvePostAuthUrl({
          userRole: "CANDIDATE",
          redirectUrl: "//evil.example/steal",
        }),
      ).toBe("/candidate");
      expect(
        resolvePostAuthUrl({
          userRole: "CANDIDATE",
          redirectUrl: "/login?redirect=/candidate",
        }),
      ).toBe("/candidate");
      expect(
        resolvePostAuthUrl({
          userRole: "CANDIDATE",
          redirectUrl: "https://talentgraph.dev/candidate/jobs?tab=open",
        }),
      ).toBe("/candidate/jobs?tab=open");
    });
  });
});
