import { PAYMENT_PLANS, getMonthlySyncLimit } from "../payment/payment.plans";
import type { ChatRoleMode } from "./chat.interface";

const formatPlanLine = (plan: (typeof PAYMENT_PLANS)[keyof typeof PAYMENT_PLANS]): string => {
  const details: string[] = [
    `${plan.amountBdt} ${plan.currency}`,
    `${plan.durationDays} days`,
    plan.isOneTimeCredit ? "one-time credit" : "recurring period",
  ];

  if (plan.monthlySyncLimit !== null) {
    details.push(`${plan.monthlySyncLimit} GitHub syncs/month`);
  }
  if (plan.softActiveJobLimit !== null) {
    details.push(`soft active job limit: ${plan.softActiveJobLimit}`);
  }
  if (plan.jobSlotCredits > 0) {
    details.push(`job slot credits: ${plan.jobSlotCredits}`);
  }
  details.push(`clients: ${plan.allowedClients.join("/")}`);

  return `- ${plan.name} (${plan.planCode}, ${plan.ownerRole}): ${details.join(" | ")}. ${plan.description}`;
};

export const buildPlatformKnowledge = (): string => {
  const freeSyncLimit = getMonthlySyncLimit("FREE");
  const planLines = Object.values(PAYMENT_PLANS).map(formatPlanLine);

  return [
    "## TalentGraph Platform Knowledge",
    "",
    "### Overview",
    "- TalentGraph is an evidence-backed technical hiring platform that verifies real coding skills from GitHub repositories and proctored assessments.",
    "",
    "### SkillGraph Scoring",
    "- Authored code is isolated using `git blame` so only the candidate's own contributions are evaluated.",
    "- Each verified skill uses a 2-layer composite score (0–100): 75% Code Rubric + 25% Objective Git Metrics.",
    "- Scores are backed by clickable, verifiable GitHub code prooflines.",
    "",
    "### Sign-In & Roles",
    "- Candidates sign in using GitHub OAuth.",
    "- Recruiters sign in using Google OAuth (email/password login is not used for recruiters).",
    "- Admins oversee company verification, payments, and platform operations.",
    "",
    "### Subscription & bKash Plans",
    `- Candidate Free Tier (FREE, CANDIDATE): 0 BDT | ${freeSyncLimit} GitHub syncs/month.`,
    ...planLines,
    "- Payments use bKash Tokenized Checkout. After completing or returning from bKash, check `/billing/result` to confirm payment status.",
    "",
    "### Assessments & Integrity Monitoring",
    "- Proctored assessments are timed and use webcam snapshot and audio integrity checks.",
    "- Recruiters review submitted attempts, snapshots, audio logs, and integrity flags.",
    "- TalentGraph Assistant is automatically paused while a candidate has an active (`STARTED`) proctored assessment.",
    "",
    "### Quick Troubleshooting",
    "- GitHub sync runs asynchronously via a background worker queue; newly triggered syncs may remain queued/processing before finishing.",
    "- The backend free-tier host may experience a brief initial cold-start delay after inactivity.",
    "- If a bKash checkout was interrupted or looks pending, visit `/billing/result` to check the latest verified status.",
  ].join("\n");
};

const ROUTE_PROMPTS: Array<{ match: (path: string) => boolean; prompts: string[] }> = [
  {
    match: (path) => path.startsWith("/candidate/skillgraph"),
    prompts: [
      "How is my SkillGraph score calculated?",
      "Why is a skill still unverified?",
      "How do GitHub prooflines work?",
    ],
  },
  {
    match: (path) => path.startsWith("/candidate/jobs"),
    prompts: [
      "How do job skill requirements match my profile?",
      "What happens after I apply to a job?",
      "How should I prepare for a proctored assessment?",
    ],
  },
  {
    match: (path) => path.startsWith("/recruiter/assessments/") && path.includes("/review"),
    prompts: [
      "How should I interpret integrity flags?",
      "What do webcam snapshots and audio checks capture?",
      "How do I finalize an assessment review verdict?",
    ],
  },
  {
    match: (path) => path.startsWith("/recruiter/candidates"),
    prompts: [
      "How do I verify a candidate's GitHub proofline?",
      "What makes up the 0–100 SkillGraph score?",
      "How does candidate comparison work?",
    ],
  },
  {
    match: (path) => path.startsWith("/recruiter/jobs"),
    prompts: [
      "How do active job limits work on my plan?",
      "What is required before publishing a job?",
      "How are applicants ranked on TalentGraph?",
    ],
  },
  {
    match: (path) => path.startsWith("/pricing") || path.startsWith("/billing"),
    prompts: [
      "Compare the current bKash subscription plans",
      "How many GitHub syncs do I get on Free vs Premium?",
      "My bKash payment looks pending—what should I do?",
    ],
  },
];

const ROLE_DEFAULT_PROMPTS: Record<ChatRoleMode, string[]> = {
  GUEST: [
    "How does TalentGraph verify coding skills?",
    "How do candidates and recruiters sign in?",
    "What are the current bKash plans and prices?",
  ],
  CANDIDATE: [
    "How is my SkillGraph score calculated?",
    "How many GitHub syncs do I get each month?",
    "How do proctored assessments work?",
  ],
  RECRUITER: [
    "How do SkillGraph prooflines help screen candidates?",
    "Which recruiter plan fits our active jobs?",
    "How do assessment integrity reviews work?",
  ],
  ADMIN: [
    "Summarize the current bKash plans and limits",
    "How does GitHub sync queuing work?",
    "How does the assistant behave during assessments?",
  ],
};

export const getSuggestedPrompts = (roleMode: ChatRoleMode, currentPath?: string): string[] => {
  const normalizedPath = (currentPath ?? "").trim().toLowerCase();
  if (normalizedPath) {
    const matched = ROUTE_PROMPTS.find((entry) => entry.match(normalizedPath));
    if (matched) {
      return matched.prompts.slice(0, 3);
    }
  }
  return ROLE_DEFAULT_PROMPTS[roleMode].slice(0, 3);
};
