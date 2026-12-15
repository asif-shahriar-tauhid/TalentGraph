import "../../../../test/setup";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildMobileRedirect,
  classifyGithubState,
  getRoleDashboardPath,
  isSafeRedirectPath,
} from "../auth.helpers";
import { AuthValidation } from "../auth.validation";

describe("GitHub callback routing", () => {
  it("treats empty or path states as web, anything else as mobile", () => {
    assert.equal(classifyGithubState(undefined), "web");
    assert.equal(classifyGithubState(""), "web");
    assert.equal(classifyGithubState("/candidate/profile"), "web");
    assert.equal(classifyGithubState("k3j2h4g5f6d7s8a9"), "mobile");
    assert.equal(classifyGithubState("mobile_code"), "mobile");
  });

  it("only allows safe same-site redirect paths", () => {
    assert.equal(isSafeRedirectPath("/candidate"), true);
    assert.equal(isSafeRedirectPath("//evil.com"), false);
    assert.equal(isSafeRedirectPath("/\\evil.com"), false);
    assert.equal(isSafeRedirectPath("https://evil.com"), false);
    assert.equal(isSafeRedirectPath("/login"), false);
    assert.equal(isSafeRedirectPath("/a\nb"), false);
    assert.equal(isSafeRedirectPath(undefined), false);
  });

  it("maps roles to dashboards", () => {
    assert.equal(getRoleDashboardPath("SYSTEM_ADMIN"), "/admin");
    assert.equal(getRoleDashboardPath("RECRUITER"), "/recruiter");
    assert.equal(getRoleDashboardPath("SUB_RECRUITER"), "/recruiter");
    assert.equal(getRoleDashboardPath("CANDIDATE"), "/candidate");
  });

  it("builds the mobile deep link with code and the app's own state", () => {
    const url = buildMobileRedirect("talentgraph://auth/callback", {
      code: "abc 123",
      state: "xyz",
      error: undefined,
    });
    assert.ok(url.startsWith("talentgraph://auth/callback?"));
    const params = new URL(url).searchParams;
    assert.equal(params.get("code"), "abc 123");
    assert.equal(params.get("state"), "xyz");
    assert.equal(params.has("error"), false);
  });
});

describe("public role selection", () => {
  const base = { name: "Test User", email: "t@example.com", password: "Passw0rd!x" };

  it("accepts CANDIDATE, RECRUITER and omitted role", () => {
    for (const role of ["CANDIDATE", "RECRUITER", undefined]) {
      assert.equal(AuthValidation.RegisterZodSchema.safeParse({ ...base, role }).success, true);
    }
  });

  it("rejects SUB_RECRUITER and SYSTEM_ADMIN on register and GitHub auth", () => {
    for (const role of ["SUB_RECRUITER", "SYSTEM_ADMIN"]) {
      assert.equal(AuthValidation.RegisterZodSchema.safeParse({ ...base, role }).success, false);
      assert.equal(AuthValidation.GithubAuthZodSchema.safeParse({ code: "c", role }).success, false);
    }
  });
});
