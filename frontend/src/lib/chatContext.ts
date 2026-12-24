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

export function getInitialQuickPrompts(
  role?: string | null,
  pathname?: string | null,
): string[] {
  const normalizedPath = normalizePathname(pathname).toLowerCase();

  if (normalizedPath.startsWith("/candidate/skillgraph")) {
    return [
      "How is my SkillGraph score calculated?",
      "Why is a skill still unverified?",
      "How do GitHub prooflines work?",
    ];
  }

  if (normalizedPath.startsWith("/candidate/jobs")) {
    return [
      "How do job skill requirements match my profile?",
      "What happens after I apply to a job?",
      "How should I prepare for a proctored assessment?",
    ];
  }

  if (
    normalizedPath.startsWith("/recruiter/assessments/") &&
    normalizedPath.includes("/review")
  ) {
    return [
      "How should I interpret integrity flags?",
      "What do webcam snapshots and audio checks capture?",
      "How do I finalize an assessment review verdict?",
    ];
  }

  if (normalizedPath.startsWith("/recruiter/candidates")) {
    return [
      "How do I verify a candidate's GitHub proofline?",
      "What makes up the 0–100 SkillGraph score?",
      "How does candidate comparison work?",
    ];
  }

  if (normalizedPath.startsWith("/recruiter/jobs")) {
    return [
      "How do active job limits work on my plan?",
      "What is required before publishing a job?",
      "How are applicants ranked on TalentGraph?",
    ];
  }

  if (
    normalizedPath.startsWith("/pricing") ||
    normalizedPath.startsWith("/billing")
  ) {
    return [
      "Compare the current bKash subscription plans",
      "How many GitHub syncs do I get on Free vs Premium?",
      "My bKash payment looks pending—what should I do?",
    ];
  }

  const normalizedRole = role?.trim().toUpperCase();
  if (normalizedRole === "CANDIDATE") {
    return [
      "How is my SkillGraph score calculated?",
      "How many GitHub syncs do I get each month?",
      "How do proctored assessments work?",
    ];
  }

  if (
    normalizedRole === "RECRUITER" ||
    normalizedRole === "SUB_RECRUITER"
  ) {
    return [
      "How do SkillGraph prooflines help screen candidates?",
      "Which recruiter plan fits our active jobs?",
      "How do assessment integrity reviews work?",
    ];
  }

  if (normalizedRole === "ADMIN" || normalizedRole === "SYSTEM_ADMIN") {
    return [
      "Summarize the current bKash plans and limits",
      "How does GitHub sync queuing work?",
      "How does the assistant behave during assessments?",
    ];
  }

  return [
    "How does TalentGraph verify coding skills?",
    "How do candidates and recruiters sign in?",
    "What are the current bKash plans and prices?",
  ];
}
