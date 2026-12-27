import {
  AI_QUIZ_FREE_TIER_MAX_QUESTIONS,
  AI_QUIZ_PAID_TIER_MAX_QUESTIONS,
} from "../assessment/assessment.helpers";
import {
  FREE_MONTHLY_CV_LIMIT,
  MAX_CV_REPOS,
  PREMIUM_MONTHLY_CV_LIMIT,
} from "../cvBuilder/cvBuilder.interface";
import {
  MAX_EVIDENCE_PER_SKILL_PER_REPO,
  MAX_PRIMARY_SKILLS_PER_REPO,
  MAX_SELECTED_REPOS,
} from "../github/github.evidence";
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
  const premiumSyncLimit = getMonthlySyncLimit("PREMIUM");
  const planLines = Object.values(PAYMENT_PLANS).map(formatPlanLine);

  return [
    "## TalentGraph Platform Knowledge",
    "",
    "### Overview",
    "- TalentGraph is an evidence-backed technical hiring platform that verifies real coding skills from candidate-authored GitHub code and mobile-proctored assessments.",
    "",
    "### Sign-In & Roles",
    "- Sign In (`/login`) & Create Account (`/register`, `/signup`):",
    "  - Candidates sign in strictly using GitHub OAuth (`Continue with GitHub`).",
    "  - Primary Recruiters sign in using Google OAuth (`Continue with Google (Recruiter)` — email/password login is not used for primary recruiters).",
    "  - Provisioned Sub-Recruiters and System Admins sign in using the expandable `Sub-Recruiter & Admin sign-in` email/password panel on `/login`.",
    "",
    "### Complete Site Navigation Map",
    "- **Public & Auth**: Landing `/` (sections: `/#roles` Industries, `/#evidence` Methodology / Resources, `/#about` About — there is no separate `/methodology` page), Pricing `/pricing`, Sign In `/login`, Register `/register` (`/signup`), bKash Payment Status `/billing/result`, `/privacy`, `/terms`.",
    "- **Candidate Workspace** (sidebar groups: `My Portfolio`, `Opportunities`, `Account`):",
    "  - `Dashboard` (`/candidate/dashboard`): KPI summary (`Active CV & Profile` readiness %, `Monthly GitHub Sync Quota`, verified skills), `Sync Repositories`, `Complete Profile`, and application tabs (`All`, `Active`, `Shortlisted`).",
    "    - **Profile Readiness % Formula (100% total)**: Full name (`10%`) + Professional headline (`10%`) + Academic Background (`20%`) + Public Portfolio Links (`15%`) + Verified Skills (`20%`, or `10%` if GitHub is connected without verified skills yet) + Active CV (`25%`).",
    "  - `My Profile` (`/candidate/profile`):",
    "    - `Personal Credentials`: Profile photo (`Photo` / `Remove`), Full name, Professional headline, verified email.",
    "    - `Academic Background`: Add multiple institutions (Institution, Degree, Field of study, Year / End date, Result / CGPA) using the `+` button, then click `Save profile details` (or `Save changes`).",
    "    - `Public Portfolio Links`: Dynamic rows (up to 15) with `Platform name` (presets: GitHub, LinkedIn, Portfolio, Facebook, LeetCode, Codeforces, X / Twitter, YouTube, Blog, or custom) + `Link URL` via `Add link`, then click `Save profile details`.",
    "    - `Active CV & Document Parsing`: Drag-and-drop or `browse files` (PDF/DOCX, max 10 MB), `View CV`, `Download`, or `Open ATS CV Builder` (uploading a new CV or saving from CV Builder replaces the active CV; there is no separate delete-CV button).",
    `    - \`Connected GitHub Repositories\`: \`Connect GitHub\`, select up to ${MAX_SELECTED_REPOS} public repos (or paste URL + \`Add repo\`), \`Save selection (X / ${MAX_SELECTED_REPOS})\`, then \`Sync selected repositories\`.`,
    "    - `Verified SkillGraph Summary` & `Preview profile`.",
    "  - `SkillGraph` (`/candidate/skillgraph`): Normalized Competency Radar, `Sync Repository`, expandable Evidence Dossier (Rubric / 75, Git Metrics / 25, Multi-Repo Bonus, Verified GitHub Permalinks, Demonstrated Concepts, Evidence Limitations), and job skill-gap selector.",
    "  - `CV Builder` (`/candidate/cv-builder`): ATS CV Builder (details below).",
    "  - `Explore Jobs` (`/candidate/jobs`, `/candidate/jobs/[jobId]`): Browse verified companies' active roles, inspect required skills & match scores, and apply.",
    "  - `My Applications` (`/candidate/applications`): Track submitted jobs and hiring stages.",
    "  - `Assessment Center` (`/candidate/assessments`): Proctored exams must be completed in the **TalentGraph Mobile App** (`Download Mobile App`).",
    "  - `Notifications` (`/candidate/notifications`): Live application and sync alerts.",
    "  - `Settings` (`/candidate/settings`): Theme (Dark/Light/System), GitHub OAuth (`Re-authorize OAuth Scopes` -> `/candidate/profile`, `Revoke GitHub Connection`), data export (`Download JSON Export`), and `Request Complete Data Deletion`.",
    "  - `Subscription` (`/candidate/subscription`): Candidate Free (0 BDT) vs Candidate Premium (299 BDT / 30 days via bKash Tokenized Checkout — `Upgrade to Candidate Premium — ৳299/mo` / `Renew / Extend 30 Days — ৳299`), monthly quota ledger, and PDF invoice history.",
    "- **Recruiter Workspace** (sidebar groups: `Hiring desk`, `Candidate review`, `Organization`):",
    "  - `Dashboard` (`/recruiter/dashboard`): Hiring summary KPIs and `Post New Job`.",
    "  - `Company Profile` (`/recruiter/company`): `Create Company` / `Save Changes`, submit verification evidence (`Submit for Admin Verification`; company must be `VERIFIED` to publish active jobs), and manage sub-recruiters (`Create Sub-Recruiter`).",
    "  - `Job Management` (`/recruiter/jobs`, `/recruiter/jobs/new`, `/recruiter/jobs/[jobId]/edit`): `Create Job`, configure skill weights/thresholds, attach assessment templates, preview, and `Publish job`.",
    "  - `Applicants & Rankings` (`/recruiter/applicants`, `/recruiter/jobs/[jobId]/applicants`, `/recruiter/candidates/[candidateId]`, `/recruiter/jobs/[jobId]/candidates/[candidateId]`, `/recruiter/jobs/[jobId]/candidates/compare`): Match-ranked applicants, SkillGraph & clickable GitHub proofline inspection, and side-by-side comparison.",
    "  - `Assessment Review` (`/recruiter/assessments`, `/recruiter/assessments/[assessmentId]/review`): Manage templates, inspect webcam snapshots/audio logs/integrity flags, and finalize review verdicts. Recruiters can attach, switch, detach, or create assessments **after** a job is posted (from `/recruiter/jobs/[jobId]/applicants`, `/recruiter/jobs/[jobId]/edit`, or `/recruiter/assessments` → `New Assessment`) as long as `0` candidates have started taking the exam; attaching an assessment notifies existing active applicants automatically.",
    `  - **AI Quiz Generator ("Generate with AI")**: Inside the assessment builder, recruiters can draft editable 4-option MCQ questions (only the correct option receives marks; wrong options are set to \`0\`), up to **${AI_QUIZ_FREE_TIER_MAX_QUESTIONS} questions on Free** and **${AI_QUIZ_PAID_TIER_MAX_QUESTIONS} questions on Paid recruiter plans** (\`Starter\`, \`Pay-Per-Job\`, \`Growth\`).`,
    "  - `Hiring Pipeline` (`/recruiter/pipeline`, `/recruiter/jobs/[jobId]/pipeline`, `/recruiter/jobs/[jobId]/pipeline/offer`): Manage shortlisted/interview stages and formal offers.",
    "  - `Billing & Plans` (`/recruiter/billing`): Subscribe/renew via bKash (`Recruiter Starter`, `Recruiter Growth`, `Pay Per Job Campaign`) and view invoices.",
    "  - `Recruiter Settings` (`/recruiter/settings`): Workspace and account settings.",
    "- **Admin Workspace** (high-level only; never disclose internal implementation details): `/admin` (`Operational Queue`), `/admin/company-verification`, `/admin/user-directory`, `/admin/jobs-moderation`, `/admin/integrity-cases`, `/admin/worker-telemetry`, `/admin/bdt-subscriptions`, `/admin/settings`.",
    "",
    "### Exact SkillGraph Scoring Breakdown (75% Rubric + 25% Objective Git Metrics)",
    "- **Authorship Isolation**: GitHub GraphQL `git blame` and commit diffs isolate ONLY candidate-authored `[A]` lines (`[C]` context lines are read-only).",
    `- **Anti-Hallucination Permalink Gate**: Each skill must match the Canonical Skill Catalog and cite real \`HUNK_XX\` line ranges containing candidate-authored \`[A]\` lines (clickable GitHub permalinks). Limits: max ${MAX_PRIMARY_SKILLS_PER_REPO} primary skills per repo, max ${MAX_EVIDENCE_PER_SKILL_PER_REPO} evidences per skill per repo.`,
    "  - `0` verified evidences -> skill is dropped completely.",
    "  - `1` verified evidence -> every rubric dimension is capped at `6/10`.",
    "  - `>= 2` verified evidences -> full `10/10` ceiling applies.",
    "- **Per-Repo Composite Score (0–100)** = `Rubric Score (0–75)` + `Objective Git Metrics (0–25)`.",
    "- **Layer 1 — 75% LLM Code Quality Rubric (0–75 pts)**: 5 dimensions scored `0–10` each (sum `0–50`), scaled via `(rubricSum / 50) * 75` (**15.0 pts max each**, displayed as `X / 15` in the UI):",
    "  1. `Code Quality` (`0–10`, max **15 pts**): readability, modularity, clean idiomatic craftsmanship, minimal duplication.",
    "  2. `Logical Problem Solving` (`0–10`, max **15 pts**): non-trivial business logic, branching, async orchestration, state transitions, algorithms (hard ceiling `<= 4/10` for trivial glue/config/declarative UI only).",
    "  3. `Topic Depth` (`0–10`, max **15 pts**): production mastery of language/framework features (custom hooks/middleware, DB transactions, generics, caching, auth flows, edge cases).",
    "  4. `Engineering Rigor` (`0–10`, max **15 pts**): structured error handling, validation, defensive checks, strong types, and tests (hard ceiling `<= 4/10` without error handling/validation; hard ceiling `<= 7/10` if no skill-scoped test files exist in that skill's workspace/directory).",
    "  5. `Architecture & Creativity` (`0–10`, max **15 pts**): separation of concerns, modular layering, reusable abstractions, deliberate trade-offs (hard ceiling `<= 5/10` for flat scripts, default CLI scaffolds, or basic CRUD).",
    "- **Layer 2 — 25% Objective Git & Evidence Metrics (0–25 pts, deterministic)**:",
    "  1. `Authored Substance` (**8.0 pts max**, skill-scoped so lightly-authored skills in a monorepo cannot inherit repo-wide volume):",
    "     - Authored Lines: **0–5.8 pts** (log-scaled up to ~1,500 authored lines).",
    "     - Authored Files: **0–2.2 pts** (log-scaled up to ~20 authored files).",
    "     - *Why it matters*: Verifies real, substantial hands-on implementation in that exact skill rather than tiny snippets or boilerplate.",
    "  2. `Iterative Depth & Consistency` (**7.0 pts max**):",
    "     - Candidate Commits: **0–4.5 pts** (log-scaled up to ~40 authored commits).",
    "     - Active Span Days: **0–2.5 pts** (log-scaled up to ~90 active development days).",
    "     - Boilerplate / Single-Dump Guard: multiplied by **0.35x** if `totalRepoCommits <= 2`, `authoredLinesTotal < 60`, and `authoredFilesCount <= 2` (does not penalize squash-PRs in multi-commit repos).",
    "     - *Why it matters*: Separates authentic iterative engineering (debugging, refactoring, evolving code over time) from single-commit AI dumps or tutorial clones.",
    "  3. `Verified Concept Breadth` (**6.0 pts max**):",
    "     - Demonstrated Concepts: **0–3.8 pts** (linear up to 8 unique verified concepts).",
    "     - Verified Evidence Prooflines: **0–2.2 pts** (linear up to 4 verified clickable prooflines).",
    "     - *Why it matters*: Confirms broad, real-world concept coverage anchored to verifiable source lines rather than one repetitive pattern.",
    "  4. `Recency` (**4.0 pts max**):",
    "     - Full **4.0 pts** if last candidate-authored commit is within **60 days**; smooth exponential decay (`0.8 + 3.2 * exp(-(ageDays - 60) / 420)`) afterward down to a **0.8 pt floor** (`1.5` default if no date).",
    "     - *Why it matters*: Signals active, current hands-on fluency without erasing older foundational work.",
    "- **Multi-Repo Aggregation**: Final verified score = highest single-repo score + diminishing **Multi-Repo Bonus (max `+8.0` pts)** across extra verified repos (weights `3.5, 2.2, 1.3, 1.0, 0.5` × `extraScore / 100`), capped at **100**. Higher non-GitHub verified evidence (e.g., proctored assessments) is preserved via `max(githubScore, nonGithubScores)`.",
    "- **How Candidates Can Improve Scores**: Add unit/integration tests inside each skill's workspace (unlocks `Engineering Rigor > 7/10`), commit iteratively over time instead of single-commit dumps, include error handling/validation/clean layering, keep repositories recently active, and demonstrate skills across multiple public repos.",
    "",
    "### GitHub Sync Workflow & Quotas",
    `- Max selectable repos: **${MAX_SELECTED_REPOS}** public repositories the candidate owns or has authored commits in.`,
    `- Monthly sync quota: Free = **${freeSyncLimit}** syncs/month | Candidate Premium (\`PREMIUM\`/\`PRO\`/\`TEAM\`) = **${premiumSyncLimit}** syncs/month. Resets on the **1st of each month at 00:00 Asia/Dhaka (UTC+6)**.`,
    "- **How to sync step-by-step**: 1) Open `My Profile` (`/candidate/profile`) -> `Connected GitHub Repositories`. 2) Click `Connect GitHub` if not connected. 3) Select up to 6 public repos (or paste a GitHub URL and click `Add repo`). 4) Click `Save selection (X / 6)`. 5) Click `Sync selected repositories` (or `Sync Repositories` on `Dashboard` / `Sync Repository` on `SkillGraph`).",
    "- **How to reconnect GitHub**: Go to `Settings` (`/candidate/settings`) -> `Revoke GitHub Connection`, then go to `My Profile` (`/candidate/profile`) -> `Connect GitHub` (or click `Re-authorize OAuth Scopes` in `Settings`).",
    "",
    "### ATS CV Builder (`/candidate/cv-builder`)",
    "- Access via sidebar `CV Builder` (`/candidate/cv-builder`) or `Open ATS CV Builder` on `My Profile`.",
    "- **2-Tab Workflow**:",
    "  - Tab `1. Setup & Inputs` with 3 sections (`Previous` / `Next section`):",
    "    1. `1. Profile & Academics` (Profile Readiness Summary with `Edit in My Profile`, target role, phone, location, custom summary note, education entries).",
    "    2. `2. Experience & Links` (experience, extra skills, achievements with optional proof/Drive links, languages with proficiency, extra links).",
    `    3. \`3. Repos & Projects\` (select up to **${MAX_CV_REPOS}** GitHub repos with optional live demo URLs/custom notes, plus up to 20 custom non-GitHub projects).`,
    "  - Auto-capture: Typed entries in pending inputs are automatically captured when clicking `Generate ATS CV`, even without clicking `+ Add`.",
    "  - Tab `2. Generated CV`: Split-screen live editor (`Edit Draft`) + `Live A4 Preview` (toggleable on mobile/tablet), with two-way sync back to `1. Setup & Inputs`, plus `Back to Setup` and `Reset to Generated`.",
    "- **Core Policies**:",
    "  - Strictly **score-free** ATS output (never includes TalentGraph scores, rubric numbers, or percentages).",
    "  - **Synced-only deep bullets**: deep architectural/implementation bullets are generated only for repos with synced SkillGraph analysis; unsynced repos stay concise and factual (no fabrication).",
    "  - **Verbatim preservation**: exact URLs, education `result`/CGPA strings, proof/Drive links, experience, achievements, and languages are preserved verbatim.",
    "- **Exports, Save to Profile & Quotas**:",
    `  - Monthly AI generation quota: Free = **${FREE_MONTHLY_CV_LIMIT}** generations/month | Paid = **${PREMIUM_MONTHLY_CV_LIMIT}** generations/month. Resets on the **1st of each month (Asia/Dhaka, UTC+6)**.`,
    "  - **Unlimited free edits, downloads, and saves (0 quota used)**: `Download PDF`, `Download DOCX`, and choose `PDF`/`DOCX` + click `Save as My Profile CV` to update your active CV on `My Profile` (`/candidate/profile`).",
    "",
    "### Subscription & bKash Plans",
    `- Candidate Free Tier (FREE, CANDIDATE): 0 BDT | ${freeSyncLimit} GitHub syncs/month | ${FREE_MONTHLY_CV_LIMIT} AI CV generations/month.`,
    `- Recruiter Free Tier (FREE, RECRUITER): 0 BDT | AI Quiz Generator (up to ${AI_QUIZ_FREE_TIER_MAX_QUESTIONS} questions per assessment).`,
    ...planLines,
    "- Payments use bKash Tokenized Checkout. After completing or returning from bKash, check `/billing/result` to confirm payment status.",
    "- Candidate payments never affect SkillGraph scores or recruiter visibility, and employer-required assessments are always 100% free.",
    "",
    "### Assessments & Integrity Monitoring",
    "- Proctored assessments must be opened and completed in the **TalentGraph Mobile App** (download directly at https://github.com/asif-shahriar-tauhid/TalentGraph/releases/download/V1.5/app-release.apk or via `Assessment Center` `/candidate/assessments` -> `Download Mobile App`).",
    "- Assessments are timed and use webcam snapshot and audio integrity checks; recruiters review attempts, snapshots, audio logs, and integrity flags.",
    "- TalentGraph Assistant is hidden on `/candidate/assessments` and automatically paused while a candidate has an active (`STARTED`) proctored assessment.",
    "",
    "### Quick Troubleshooting",
    "- GitHub sync runs asynchronously via a background worker queue; newly triggered syncs may remain queued/processing before finishing. Unchanged commits reuse cached digests, and stuck syncs time out after 3 minutes with no monthly quota deducted.",
    "- The backend free-tier host may experience a brief initial cold-start delay after inactivity.",
    "- If a bKash checkout was interrupted or looks pending, visit `/billing/result` to check the latest verified status.",
  ].join("\n");
};

const ROUTE_PROMPTS: Array<{ match: (path: string) => boolean; prompts: string[] }> = [
  {
    match: (path) => path.startsWith("/candidate/cv-builder"),
    prompts: [
      "How does the ATS CV Builder work?",
      "What is my monthly CV generation quota?",
      "How do I save my generated CV to My Profile?",
    ],
  },
  {
    match: (path) => path.startsWith("/candidate/profile"),
    prompts: [
      "How do I select and sync my GitHub repos?",
      "How is my Profile Readiness % calculated?",
      "How do I add portfolio links or academic results?",
    ],
  },
  {
    match: (path) => path.startsWith("/candidate/dashboard"),
    prompts: [
      "Why is my Profile Readiness percentage not 100%?",
      "How is my 75/25 SkillGraph score calculated?",
      "How do I build and save an ATS CV?",
    ],
  },
  {
    match: (path) => path.startsWith("/candidate/skillgraph"),
    prompts: [
      "Break down the 75% rubric and 25% Git metrics",
      "How can I improve my SkillGraph score?",
      "How do GitHub prooflines and multi-repo bonus work?",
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
    "Break down the 75/25 SkillGraph scoring formula",
    "How do I select and sync my GitHub repos?",
    "How do I build and save an ATS CV?",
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
