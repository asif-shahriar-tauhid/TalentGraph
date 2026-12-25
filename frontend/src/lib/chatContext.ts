import type { ChatContextPayload } from "@/types/chat.types";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CONTROL_CHAR_PATTERN = /[\u0000-\u001F\u007F]/;

function normalizePathname(pathname?: string | null): string {
  if (!pathname || typeof pathname !== "string") return "";
  const trimmed = pathname.trim();
  if (!trimmed) return "";
  const withoutSuffix = trimmed.split(/[?#]/)[0] ?? "";
  const collapsed = withoutSuffix.replace(/\/+$/, "");
  return collapsed || "/";
}

export function isValidUuid(value?: string | null): boolean {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

export function shouldHideChatbot(pathname?: string | null): boolean {
  const normalized = normalizePathname(pathname).toLowerCase();
  return (
    normalized === "/candidate/assessments" ||
    normalized.startsWith("/candidate/assessments/")
  );
}

export function extractChatRouteContext(
  pathname?: string | null,
): ChatContextPayload {
  const normalized = normalizePathname(pathname);
  if (!normalized || normalized === "/") return {};

  const segments = normalized.split("/").filter(Boolean);
  const lower = segments.map((segment) => segment.toLowerCase());

  if (lower[0] === "candidate" && lower[1] === "jobs" && segments[2]) {
    return isValidUuid(segments[2]) ? { jobId: segments[2] } : {};
  }

  if (lower[0] === "recruiter" && lower[1] === "jobs" && segments[2]) {
    const context: ChatContextPayload = {};
    if (isValidUuid(segments[2])) {
      context.jobId = segments[2];
    }
    if (
      lower[3] === "candidates" &&
      segments[4] &&
      lower[4] !== "compare" &&
      isValidUuid(segments[4])
    ) {
      context.candidateId = segments[4];
    }
    return context;
  }

  if (lower[0] === "recruiter" && lower[1] === "candidates" && segments[2]) {
    return isValidUuid(segments[2]) ? { candidateId: segments[2] } : {};
  }

  if (
    lower[0] === "recruiter" &&
    lower[1] === "assessments" &&
    segments[2] &&
    lower[3] === "review"
  ) {
    return isValidUuid(segments[2]) ? { assessmentId: segments[2] } : {};
  }

  return {};
}

export function isSafeChatHref(href: string): boolean {
  if (typeof href !== "string") return false;
  const trimmed = href.trim();
  if (!trimmed) return false;
  if (CONTROL_CHAR_PATTERN.test(trimmed) || trimmed.includes("\\")) {
    return false;
  }

  if (trimmed.startsWith("/")) {
    if (trimmed.startsWith("//")) return false;
    try {
      const parsed = new URL(trimmed, "https://talentgraph.local");
      return (
        parsed.origin === "https://talentgraph.local" &&
        parsed.pathname.startsWith("/")
      );
    } catch {
      return false;
    }
  }

  if (!/^https:\/\//i.test(trimmed)) return false;

  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

export interface QuickPromptGroups {
  essentials: string[];
  onThisPage: string[];
  all: string[];
}

type PromptRoleKey = "CANDIDATE" | "RECRUITER" | "ADMIN" | "GUEST";

interface TaggedPrompt {
  topic: string;
  text: string;
}

const MAX_ON_THIS_PAGE_PROMPTS = 2;

const CORE_PROMPTS_BY_ROLE: Record<PromptRoleKey, ReadonlyArray<TaggedPrompt>> = {
  CANDIDATE: [
    {
      topic: "onboarding",
      text: "I'm new here — how do I get started step by step?",
    },
    {
      topic: "github_sync",
      text: "How do I connect and sync my GitHub repositories?",
    },
    {
      topic: "skillgraph_75_25",
      text: "How is the 75/25 SkillGraph score calculated and why does it matter?",
    },
    {
      topic: "cv_builder",
      text: "How do I build and save an ATS CV to My Profile?",
    },
    {
      topic: "jobs_assessments",
      text: "How do I apply for jobs and complete mobile assessments?",
    },
    {
      topic: "plans_quotas",
      text: "How do Free vs Paid plans and monthly quotas work?",
    },
  ],
  RECRUITER: [
    {
      topic: "rec_onboarding",
      text: "I'm new as a recruiter — how do I set up my company and get verified?",
    },
    {
      topic: "rec_jobs",
      text: "How do I create and publish a job with skill weights?",
    },
    {
      topic: "rec_skillgraph",
      text: "How do I read a candidate's 75/25 SkillGraph score and GitHub prooflines?",
    },
    {
      topic: "rec_pipeline",
      text: "How do I shortlist applicants, compare candidates, and manage the hiring pipeline?",
    },
    {
      topic: "rec_assessments",
      text: "How do mobile proctored assessments and integrity reviews work?",
    },
    {
      topic: "rec_billing",
      text: "How do recruiter bKash plans and active job limits work?",
    },
  ],
  GUEST: [
    {
      topic: "guest_overview",
      text: "What is TalentGraph and how does it verify real coding skills?",
    },
    {
      topic: "guest_signup",
      text: "How do I sign up as a Candidate (GitHub) vs Recruiter (Google)?",
    },
    {
      topic: "guest_skillgraph",
      text: "How does the 75/25 SkillGraph scoring formula work?",
    },
    {
      topic: "guest_cv",
      text: "What can I build with the score-free ATS CV Builder?",
    },
    {
      topic: "guest_assessments",
      text: "How do mobile proctored assessments work?",
    },
    {
      topic: "guest_pricing",
      text: "Compare Free vs Paid plans and bKash pricing",
    },
  ],
  ADMIN: [
    {
      topic: "admin_overview",
      text: "What can I manage in the Admin Workspace?",
    },
    {
      topic: "admin_verification",
      text: "How does Company Verification affect job publishing?",
    },
    {
      topic: "admin_plans",
      text: "Summarize the current bKash subscription plans and limits",
    },
    {
      topic: "admin_sync",
      text: "How do GitHub sync queuing and monthly quotas work?",
    },
    {
      topic: "admin_assessments",
      text: "How do proctored assessments and assistant pausing work?",
    },
  ],
};

function resolvePromptRole(
  role?: string | null,
  normalizedPath = "",
): PromptRoleKey {
  const normalizedRole = role?.trim().toUpperCase();
  if (normalizedRole === "CANDIDATE") return "CANDIDATE";
  if (normalizedRole === "RECRUITER" || normalizedRole === "SUB_RECRUITER") {
    return "RECRUITER";
  }
  if (normalizedRole === "ADMIN" || normalizedRole === "SYSTEM_ADMIN") {
    return "ADMIN";
  }

  if (normalizedPath.startsWith("/candidate/")) return "CANDIDATE";
  if (normalizedPath === "/candidate") return "CANDIDATE";
  if (normalizedPath.startsWith("/recruiter/")) return "RECRUITER";
  if (normalizedPath === "/recruiter") return "RECRUITER";
  if (normalizedPath === "/admin" || normalizedPath.startsWith("/admin/")) {
    return "ADMIN";
  }

  return "GUEST";
}

function getPageSpecificPrompts(
  roleKey: PromptRoleKey,
  normalizedPath: string,
): TaggedPrompt[] {
  if (!normalizedPath) return [];

  if (roleKey === "CANDIDATE") {
    if (normalizedPath.startsWith("/candidate/cv-builder")) {
      return [
        {
          topic: "cv_builder",
          text: "How does the 2-tab ATS CV Builder work and stay score-free?",
        },
        {
          topic: "cv_quota",
          text: "How do CV generation quotas, PDF/DOCX exports, and Save as My Profile CV work?",
        },
      ];
    }
    if (normalizedPath.startsWith("/candidate/profile")) {
      return [
        {
          topic: "profile_readiness",
          text: "How is my Profile Readiness % calculated and how do I reach 100%?",
        },
        {
          topic: "profile_details",
          text: "How do I add academic results, custom portfolio links, or upload my CV?",
        },
      ];
    }
    if (normalizedPath.startsWith("/candidate/skillgraph")) {
      return [
        {
          topic: "skillgraph_75_25",
          text: "Break down the exact 75% rubric and 25% Git metrics — how can I improve?",
        },
        {
          topic: "skillgraph_prooflines",
          text: "How do GitHub prooflines and the +8 multi-repo bonus work?",
        },
      ];
    }
    if (normalizedPath.startsWith("/candidate/dashboard")) {
      return [
        {
          topic: "profile_readiness",
          text: "Why is my Profile Readiness % not 100% yet?",
        },
      ];
    }
    if (normalizedPath.startsWith("/candidate/jobs")) {
      return [
        {
          topic: "jobs_assessments",
          text: "How do job skill requirements match my SkillGraph and what happens after I apply?",
        },
        {
          topic: "job_gaps",
          text: "How can I close skill gaps for a job before applying?",
        },
      ];
    }
    if (normalizedPath.startsWith("/candidate/applications")) {
      return [
        {
          topic: "jobs_assessments",
          text: "What do the application stages mean and when do I take a mobile assessment?",
        },
      ];
    }
    if (normalizedPath.startsWith("/candidate/assessments")) {
      return [
        {
          topic: "jobs_assessments",
          text: "How do I download the mobile app and complete a proctored assessment?",
        },
      ];
    }
    if (
      normalizedPath.startsWith("/candidate/subscription") ||
      normalizedPath.startsWith("/pricing") ||
      normalizedPath.startsWith("/billing")
    ) {
      return [
        {
          topic: "plans_quotas",
          text: "Compare Candidate Free vs Premium (৳299/mo) sync & CV quotas",
        },
        {
          topic: "billing_status",
          text: "My bKash payment looks pending — what should I check?",
        },
      ];
    }
    return [];
  }

  if (roleKey === "RECRUITER") {
    if (
      normalizedPath.startsWith("/recruiter/assessments/") &&
      normalizedPath.includes("/review")
    ) {
      return [
        {
          topic: "rec_assessments",
          text: "How should I interpret integrity flags, snapshots, and audio logs?",
        },
        {
          topic: "rec_verdict",
          text: "How do I finalize an assessment review verdict?",
        },
      ];
    }
    if (normalizedPath.startsWith("/recruiter/assessments")) {
      return [
        {
          topic: "rec_assessments",
          text: "How do I create assessment templates and review mobile proctored attempts?",
        },
      ];
    }
    if (
      normalizedPath.startsWith("/recruiter/candidates") ||
      (normalizedPath.startsWith("/recruiter/jobs/") &&
        normalizedPath.includes("/candidates"))
    ) {
      return [
        {
          topic: "rec_skillgraph",
          text: "How do I verify a candidate's 75/25 SkillGraph score and GitHub prooflines?",
        },
        {
          topic: "rec_compare",
          text: "How does side-by-side candidate comparison work?",
        },
      ];
    }
    if (normalizedPath.startsWith("/recruiter/jobs")) {
      return [
        {
          topic: "rec_jobs",
          text: "What is required before publishing a job and setting skill weights?",
        },
        {
          topic: "rec_billing",
          text: "How do active job limits work on Starter, Growth, and Pay Per Job plans?",
        },
      ];
    }
    if (
      normalizedPath.startsWith("/recruiter/applicants") ||
      normalizedPath.startsWith("/recruiter/pipeline")
    ) {
      return [
        {
          topic: "rec_pipeline",
          text: "How are applicants ranked and how do I move candidates through the hiring pipeline?",
        },
      ];
    }
    if (normalizedPath.startsWith("/recruiter/company")) {
      return [
        {
          topic: "rec_onboarding",
          text: "How do I submit company verification evidence and add sub-recruiters?",
        },
      ];
    }
    if (
      normalizedPath.startsWith("/recruiter/billing") ||
      normalizedPath.startsWith("/pricing") ||
      normalizedPath.startsWith("/billing")
    ) {
      return [
        {
          topic: "rec_billing",
          text: "Compare Recruiter Starter, Growth, and Pay Per Job bKash plans",
        },
        {
          topic: "billing_status",
          text: "My bKash payment looks pending — what should I check?",
        },
      ];
    }
    return [];
  }

  if (roleKey === "GUEST") {
    if (
      normalizedPath.startsWith("/pricing") ||
      normalizedPath.startsWith("/billing")
    ) {
      return [
        {
          topic: "guest_pricing",
          text: "Compare all Candidate & Recruiter bKash plans and prices",
        },
        {
          topic: "billing_status",
          text: "My bKash payment looks pending — what should I check?",
        },
      ];
    }
    if (
      normalizedPath.startsWith("/login") ||
      normalizedPath.startsWith("/register") ||
      normalizedPath.startsWith("/signup")
    ) {
      return [
        {
          topic: "guest_signup",
          text: "Which sign-in method should I use: GitHub OAuth or Google OAuth?",
        },
      ];
    }
  }

  return [];
}

export function getInitialQuickPromptGroups(
  role?: string | null,
  pathname?: string | null,
): QuickPromptGroups {
  const normalizedPath = normalizePathname(pathname).toLowerCase();
  const roleKey = resolvePromptRole(role, normalizedPath);
  const maxTotal = roleKey === "ADMIN" ? 5 : 6;
  const corePool = CORE_PROMPTS_BY_ROLE[roleKey];
  const rawPagePrompts = getPageSpecificPrompts(roleKey, normalizedPath);

  const usedTopics = new Set<string>();
  const usedTexts = new Set<string>();
  const onThisPage: string[] = [];

  for (const item of rawPagePrompts) {
    if (onThisPage.length >= MAX_ON_THIS_PAGE_PROMPTS) break;
    const textKey = item.text.trim().toLowerCase();
    if (!textKey || usedTopics.has(item.topic) || usedTexts.has(textKey)) {
      continue;
    }
    usedTopics.add(item.topic);
    usedTexts.add(textKey);
    onThisPage.push(item.text);
  }

  const essentials: string[] = [];
  const essentialsBudget = Math.max(0, maxTotal - onThisPage.length);

  for (const item of corePool) {
    if (essentials.length >= essentialsBudget) break;
    const textKey = item.text.trim().toLowerCase();
    if (!textKey || usedTopics.has(item.topic) || usedTexts.has(textKey)) {
      continue;
    }
    usedTopics.add(item.topic);
    usedTexts.add(textKey);
    essentials.push(item.text);
  }

  return {
    essentials,
    onThisPage,
    all: [...essentials, ...onThisPage],
  };
}

export function getInitialQuickPrompts(
  role?: string | null,
  pathname?: string | null,
): string[] {
  return getInitialQuickPromptGroups(role, pathname).all;
}
