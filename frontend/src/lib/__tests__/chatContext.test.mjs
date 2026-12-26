import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  extractChatRouteContext,
  getInitialQuickPromptGroups,
  getInitialQuickPrompts,
  isSafeChatHref,
  isValidUuid,
  shouldHideChatbot,
} from "../chatContext.ts";

const JOB_ID = "11111111-2222-3333-4444-555555555555";
const CANDIDATE_ID = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
const ASSESSMENT_ID = "99999999-8888-7777-6666-555555555555";

describe("isValidUuid", () => {
  it("accepts valid UUIDs regardless of letter casing", () => {
    assert.equal(isValidUuid(JOB_ID), true);
    assert.equal(isValidUuid(CANDIDATE_ID.toUpperCase()), true);
  });

  it("rejects empty, nullish, and malformed values", () => {
    assert.equal(isValidUuid(undefined), false);
    assert.equal(isValidUuid(null), false);
    assert.equal(isValidUuid(""), false);
    assert.equal(isValidUuid("not-a-uuid"), false);
    assert.equal(isValidUuid("11111111-2222-3333-4444-55555555555"), false);
  });
});

describe("shouldHideChatbot", () => {
  it("hides chatbot on /candidate/assessments and any sub-path", () => {
    assert.equal(shouldHideChatbot("/candidate/assessments"), true);
    assert.equal(shouldHideChatbot("/candidate/assessments/"), true);
    assert.equal(shouldHideChatbot(`/candidate/assessments/${ASSESSMENT_ID}`), true);
    assert.equal(
      shouldHideChatbot(`/candidate/assessments/${ASSESSMENT_ID}/take?step=2`),
      true,
    );
  });

  it("keeps chatbot visible on non-assessment routes", () => {
    assert.equal(shouldHideChatbot("/"), false);
    assert.equal(shouldHideChatbot("/pricing"), false);
    assert.equal(shouldHideChatbot("/candidate/skillgraph"), false);
    assert.equal(shouldHideChatbot(`/recruiter/assessments/${ASSESSMENT_ID}/review`), false);
    assert.equal(shouldHideChatbot("/candidate/assessments-info"), false);
    assert.equal(shouldHideChatbot(null), false);
    assert.equal(shouldHideChatbot(undefined), false);
  });
});

describe("extractChatRouteContext", () => {
  it("extracts jobId on /candidate/jobs/[jobId]", () => {
    assert.deepEqual(extractChatRouteContext(`/candidate/jobs/${JOB_ID}`), {
      jobId: JOB_ID,
    });
    assert.deepEqual(
      extractChatRouteContext(`/candidate/jobs/${JOB_ID}?tab=requirements`),
      { jobId: JOB_ID },
    );
  });

  it("extracts jobId and candidateId on /recruiter/jobs/[jobId]/candidates/[candidateId]", () => {
    assert.deepEqual(
      extractChatRouteContext(
        `/recruiter/jobs/${JOB_ID}/candidates/${CANDIDATE_ID}`,
      ),
      { jobId: JOB_ID, candidateId: CANDIDATE_ID },
    );
  });

  it("extracts jobId on /recruiter/jobs/[jobId] and sub-routes", () => {
    for (const suffix of [
      "",
      "/",
      "/applicants",
      "/candidates/compare",
      "/edit",
      "/pipeline",
    ]) {
      assert.deepEqual(
        extractChatRouteContext(`/recruiter/jobs/${JOB_ID}${suffix}`),
        { jobId: JOB_ID },
      );
    }
  });

  it("extracts candidateId on /recruiter/candidates/[candidateId]", () => {
    assert.deepEqual(
      extractChatRouteContext(`/recruiter/candidates/${CANDIDATE_ID}`),
      { candidateId: CANDIDATE_ID },
    );
  });

  it("extracts assessmentId on /recruiter/assessments/[assessmentId]/review", () => {
    assert.deepEqual(
      extractChatRouteContext(`/recruiter/assessments/${ASSESSMENT_ID}/review`),
      { assessmentId: ASSESSMENT_ID },
    );
  });

  it("rejects invalid UUID segments and unrelated routes", () => {
    assert.deepEqual(extractChatRouteContext("/candidate/jobs/not-a-uuid"), {});
    assert.deepEqual(extractChatRouteContext("/recruiter/jobs/new"), {});
    assert.deepEqual(
      extractChatRouteContext(`/recruiter/jobs/${JOB_ID}/candidates/invalid-id`),
      { jobId: JOB_ID },
    );
    assert.deepEqual(
      extractChatRouteContext("/recruiter/candidates/invalid-id"),
      {},
    );
    assert.deepEqual(
      extractChatRouteContext("/recruiter/assessments/bad-id/review"),
      {},
    );
    assert.deepEqual(extractChatRouteContext("/pricing"), {});
    assert.deepEqual(extractChatRouteContext(null), {});
  });
});

describe("isSafeChatHref", () => {
  it("allows valid https URLs and safe relative paths", () => {
    assert.equal(
      isSafeChatHref("https://github.com/octocat/hello-world/blob/main/index.ts#L10"),
      true,
    );
    assert.equal(isSafeChatHref("/pricing"), true);
    assert.equal(isSafeChatHref("/billing/result?status=success"), true);
    assert.equal(isSafeChatHref("/candidate/skillgraph"), true);
  });

  it("rejects unsafe protocols, protocol-relative URLs, backslashes, and control chars", () => {
    assert.equal(isSafeChatHref("javascript:alert(1)"), false);
    assert.equal(isSafeChatHref("JAVASCRIPT:alert(1)"), false);
    assert.equal(isSafeChatHref("data:text/html,<script>alert(1)</script>"), false);
    assert.equal(isSafeChatHref("vbscript:msgbox(1)"), false);
    assert.equal(isSafeChatHref("http://example.com"), false);
    assert.equal(isSafeChatHref("//evil.com/path"), false);
    assert.equal(isSafeChatHref("/\\evil.com"), false);
    assert.equal(isSafeChatHref("/safe\npath"), false);
    assert.equal(isSafeChatHref("https://example.com/\tbad"), false);
    assert.equal(isSafeChatHref(""), false);
    assert.equal(isSafeChatHref("   "), false);
    assert.equal(isSafeChatHref("relative/path"), false);
  });
});

describe("getInitialQuickPrompts", () => {
  it("mixes core onboarding prompts with page context on /candidate/cv-builder without duplicates", () => {
    const groups = getInitialQuickPromptGroups("CANDIDATE", "/candidate/cv-builder");
    assert.equal(groups.all.length, 6);
    assert.equal(groups.onThisPage.length, 2);
    assert.equal(groups.essentials.length, 4);
    assert.equal(
      new Set(groups.all.map((p) => p.trim().toLowerCase())).size,
      groups.all.length,
    );

    assert.ok(groups.essentials.some((p) => /get started/i.test(p)));
    assert.ok(groups.essentials.some((p) => /github/i.test(p)));
    assert.ok(groups.essentials.some((p) => /75\/25/.test(p)));
    assert.ok(groups.onThisPage.some((p) => /cv builder/i.test(p)));
    assert.ok(groups.essentials.every((p) => !/ats cv/i.test(p)));
    assert.deepEqual(
      getInitialQuickPrompts("CANDIDATE", "/candidate/cv-builder"),
      groups.all,
    );
  });

  it("returns 5–6 non-empty deduplicated prompts for key routes across roles", () => {
    const cases = [
      [null, "/pricing", 6],
      [null, "/billing/result", 6],
      ["CANDIDATE", "/candidate/dashboard", 6],
      ["CANDIDATE", "/candidate/profile", 6],
      ["CANDIDATE", "/candidate/cv-builder", 6],
      ["CANDIDATE", "/candidate/skillgraph", 6],
      ["CANDIDATE", `/candidate/jobs/${JOB_ID}`, 6],
      ["RECRUITER", `/recruiter/jobs/${JOB_ID}/applicants`, 6],
      ["RECRUITER", `/recruiter/candidates/${CANDIDATE_ID}`, 6],
      ["RECRUITER", `/recruiter/assessments/${ASSESSMENT_ID}/review`, 6],
      ["SYSTEM_ADMIN", "/admin", 5],
    ];

    for (const [role, route, expectedCount] of cases) {
      const prompts = getInitialQuickPrompts(role, route);
      assert.equal(prompts.length, expectedCount, `Expected ${expectedCount} prompts for ${role} @ ${route}`);
      assert.equal(
        new Set(prompts.map((p) => p.trim().toLowerCase())).size,
        prompts.length,
        `Duplicate prompt found for ${role} @ ${route}`,
      );
      for (const prompt of prompts) {
        assert.equal(typeof prompt, "string");
        assert.ok(prompt.trim().length > 0);
      }
    }
  });

  it("returns distinct role-appropriate onboarding pools on generic pages", () => {
    const guestPrompts = getInitialQuickPrompts(null, "/");
    const candidatePrompts = getInitialQuickPrompts("CANDIDATE", "/candidate");
    const recruiterPrompts = getInitialQuickPrompts("RECRUITER", "/recruiter");
    const adminPrompts = getInitialQuickPrompts("SYSTEM_ADMIN", "/admin");

    assert.equal(guestPrompts.length, 6);
    assert.equal(candidatePrompts.length, 6);
    assert.equal(recruiterPrompts.length, 6);
    assert.equal(adminPrompts.length, 5);

    assert.notDeepEqual(guestPrompts, candidatePrompts);
    assert.notDeepEqual(candidatePrompts, recruiterPrompts);
    assert.notDeepEqual(recruiterPrompts, adminPrompts);
  });
});
