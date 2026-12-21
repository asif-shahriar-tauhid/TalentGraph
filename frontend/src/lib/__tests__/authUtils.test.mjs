import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  getOAuthErrorMessage,
  getRoleDashboardUrl,
  resolvePostAuthUrl,
  resolveRecruiterOAuthState,
} from "../authUtils.ts";

describe("getOAuthErrorMessage", () => {
  it("maps allowlisted Google and OAuth error codes to human-readable messages", () => {
    assert.ok(getOAuthErrorMessage("google_recruiter_only")?.includes("recruiter"));
    assert.ok(getOAuthErrorMessage("google_authorization_cancelled")?.includes("cancelled"));
    assert.ok(getOAuthErrorMessage("google_email_not_verified")?.includes("verified"));
    assert.ok(getOAuthErrorMessage("google_email_conflict")?.includes("different Google"));
    assert.ok(getOAuthErrorMessage("invalid_oauth_state")?.includes("verified"));
    assert.ok(getOAuthErrorMessage("oauth_state_expired")?.includes("expired"));
    assert.ok(getOAuthErrorMessage("account_blocked")?.includes("blocked"));
  });

  it("ignores unknown or injected error strings", () => {
    assert.equal(getOAuthErrorMessage(null), null);
    assert.equal(getOAuthErrorMessage(undefined), null);
    assert.equal(getOAuthErrorMessage(""), null);
    assert.equal(getOAuthErrorMessage("<script>alert(1)</script>"), null);
    assert.equal(getOAuthErrorMessage("arbitrary_phishing_message"), null);
  });
});

describe("resolveRecruiterOAuthState", () => {
  it("preserves recruiter portal paths and defaults unsafe or other-role paths to /recruiter", () => {
    assert.equal(resolveRecruiterOAuthState("/recruiter/jobs"), "/recruiter/jobs");
    assert.equal(resolveRecruiterOAuthState("/recruiter/company"), "/recruiter/company");
    assert.equal(resolveRecruiterOAuthState("/candidate/dashboard"), "/recruiter");
    assert.equal(resolveRecruiterOAuthState("/admin"), "/recruiter");
    assert.equal(resolveRecruiterOAuthState("//evil.com"), "/recruiter");
    assert.equal(resolveRecruiterOAuthState("https://evil.com/recruiter"), "/recruiter");
    assert.equal(resolveRecruiterOAuthState(undefined), undefined);
  });

  it("resolves recruiter dashboard and post-auth URLs properly", () => {
    assert.equal(getRoleDashboardUrl("RECRUITER"), "/recruiter");
    assert.equal(
      resolvePostAuthUrl({ userRole: "RECRUITER", redirectUrl: "/admin/users" }),
      "/recruiter",
    );
    assert.equal(
      resolvePostAuthUrl({ userRole: "RECRUITER", redirectUrl: "/recruiter/pipeline" }),
      "/recruiter/pipeline",
    );
  });

  it("blocks auth routes including /signup from post-auth redirects", () => {
    for (const authRoute of ["/login", "/register", "/signup", "/signup?redirect=/recruiter"]) {
      assert.equal(
        resolvePostAuthUrl({ userRole: "RECRUITER", redirectUrl: authRoute }),
        "/recruiter",
      );
      assert.equal(
        resolvePostAuthUrl({ userRole: "CANDIDATE", redirectUrl: authRoute }),
        "/candidate",
      );
    }
    assert.equal(
      resolvePostAuthUrl({ userRole: "CANDIDATE", redirectUrl: "/candidate/profile" }),
      "/candidate/profile",
    );
  });
});
