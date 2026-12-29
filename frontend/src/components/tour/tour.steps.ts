import type {
  TourChapter,
  TourPageGuide,
  TourRole,
  TourStep,
} from "./tour.types";

export const TOUR_DASHBOARD_PATH: Record<TourRole, string> = {
  candidate: "/candidate/dashboard",
  recruiter: "/recruiter/dashboard",
};

export function normalizeTourPath(path: string): string {
  const clean = path.replace(/\/+$/, "") || "/";
  if (clean === "/candidate") return "/candidate/dashboard";
  if (clean === "/recruiter") return "/recruiter/dashboard";
  return clean;
}

const CHAPTER_SUBTITLES: Record<TourRole, Record<string, string>> = {
  candidate: {
    "ch-workspace": "Dashboard, profile edits & GitHub sync",
    "ch-skillgraph": "AST radar, prooflines & CV builder",
    "ch-jobs": "Search roles, apply & track breakdown",
    "ch-assessments": "Invitations & Mobile APK exam app",
    "ch-subscription": "Account deletion, bKash plans & guide",
  },
  recruiter: {
    "ch-desk": "Post jobs, KPIs, throughput & audit",
    "ch-company": "Entity profile, verification & jobs",
    "ch-applicants": "Rankings, stages & exam review",
    "ch-pipeline": "Human-owned hiring stage board",
    "ch-billing": "bKash plans, settings & job archive",
  },
};

export const TOUR_STEPS: Record<TourRole, TourStep[]> = {
  candidate: [
    // ── /candidate/dashboard (Dashboard — 3 steps) ──
    {
      id: "candidate-sync-repos",
      route: "/candidate/dashboard",
      pageName: "Dashboard",
      selector: '[data-tour="candidate-sync-repos"]',
      chapterId: "ch-workspace",
      chapterNumber: 1,
      chapterTitle: "Workspace & GitHub",
      title: "Sync Your GitHub Repositories",
      description:
        "Trigger an AST and Git blame analysis on your selected public repositories to verify the real code you personally authored.",
      tip: "Unchanged commits hit your cached digest with 0 extra LLM cost. Monthly quota resets in Asia/Dhaka time.",
      placement: "bottom",
      shortcutHint: "→ / ← to step • Esc to skip",
      padding: 6,
    },
    {
      id: "candidate-complete-profile",
      route: "/candidate/dashboard",
      pageName: "Dashboard",
      selector: '[data-tour="candidate-complete-profile"]',
      chapterId: "ch-workspace",
      chapterNumber: 1,
      chapterTitle: "Workspace & GitHub",
      title: "Complete Your Evidence Profile",
      description:
        "Recruiters prioritize complete engineering profiles. Head here to add your bio, portfolio links, upload your CV, and choose up to 6 public repos.",
      placement: "bottom",
      shortcutHint: "→ / ← to step • Esc to skip",
      padding: 6,
    },
    {
      id: "candidate-kpi-grid",
      route: "/candidate/dashboard",
      pageName: "Dashboard",
      selector: '[data-tour="candidate-kpi-grid"]',
      chapterId: "ch-workspace",
      chapterNumber: 1,
      chapterTitle: "Workspace & GitHub",
      title: "Live Readiness KPIs",
      description:
        "Monitor your Active CV status, Monthly GitHub Sync Quota, verified SkillGraph demonstrations, and Active Applications at a glance.",
      placement: "bottom",
      shortcutHint: "→ / ← to step • Esc to skip",
      padding: 8,
    },

    // ── /candidate/profile (My Profile — 2 steps) ──
    {
      id: "profile-edit-btn",
      route: "/candidate/profile",
      pageName: "My Profile",
      selector: '[data-tour="profile-edit-btn"]',
      chapterId: "ch-workspace",
      chapterNumber: 1,
      chapterTitle: "Workspace & GitHub",
      title: "Edit, Preview & Save Your Profile",
      description:
        "Update your bio, headline, location, and portfolio links below, then preview how recruiters see your card or save your edits right here.",
      placement: "bottom",
      shortcutHint: "→ / ← to step • Esc to skip",
      padding: 6,
    },
    {
      id: "profile-sync-github-btn",
      route: "/candidate/profile",
      pageName: "My Profile",
      selector: '[data-tour="profile-sync-github-btn"]',
      chapterId: "ch-workspace",
      chapterNumber: 1,
      chapterTitle: "Workspace & GitHub",
      title: "Sync GitHub Repositories Now",
      description:
        "After selecting and saving up to 6 public repositories, click here to re-sync them directly from your profile and refresh your verified skills.",
      placement: "top",
      shortcutHint: "→ / ← to step • Esc to skip",
      padding: 6,
    },

    // ── /candidate/skillgraph (SkillGraph — 2 steps) ──
    {
      id: "candidate-skillgraph-radar",
      route: "/candidate/skillgraph",
      pageName: "SkillGraph",
      selector: '[data-tour="candidate-skillgraph-radar"]',
      chapterId: "ch-skillgraph",
      chapterNumber: 2,
      chapterTitle: "SkillGraph & CV",
      title: "Normalized Competency Radar",
      description:
        "Scores are computed strictly from real commits, AST structure, and verified assessments—never from self-declared resume buzzwords.",
      tip: "Select any live job beside the radar to preview skill gaps and anonymized percentiles.",
      placement: "bottom",
      shortcutHint: "→ / ← to step • Esc to skip",
      padding: 8,
    },
    {
      id: "candidate-skillgraph-actions",
      route: "/candidate/skillgraph",
      pageName: "SkillGraph",
      selector: '[data-tour="candidate-skillgraph-actions"]',
      chapterId: "ch-skillgraph",
      chapterNumber: 2,
      chapterTitle: "SkillGraph & CV",
      title: "Sync Repository",
      description:
        "Use Sync Repository to refresh your verified SkillGraph scores and prooflines anytime you have monthly sync quota.",
      placement: "bottom",
      shortcutHint: "→ / ← to step • Esc to skip",
      padding: 6,
    },

    // ── /candidate/cv-builder (CV Builder — 5 steps) ──
    {
      id: "candidate-cv-builder-tabs",
      route: "/candidate/cv-builder",
      pageName: "CV Builder",
      selector: '[data-tour="candidate-cv-builder-tabs"]',
      chapterId: "ch-skillgraph",
      chapterNumber: 2,
      chapterTitle: "SkillGraph & CV",
      title: "Switch Between Setup & Generated CV",
      description:
        "Toggle between configuring your profile inputs and viewing or fine-tuning the generated ATS-ready CV layout.",
      placement: "bottom",
      shortcutHint: "→ / ← to step • Esc to skip",
      padding: 6,
    },
    {
      id: "cv-builder-sections",
      route: "/candidate/cv-builder",
      pageName: "CV Builder",
      selector: '[data-tour="cv-builder-sections"]',
      preClickSelector: '[data-tour="cv-tab-setup"]',
      fallbackSelector: '[data-tour="cv-builder-workspace"]',
      chapterId: "ch-skillgraph",
      chapterNumber: 2,
      chapterTitle: "SkillGraph & CV",
      title: "Structured Sections & Live Preview",
      description:
        "Work through Profile & Academics, Skills & Background, and Repos & Projects—then edit your generated CV side-by-side with the live A4 PDF/DOCX preview.",
      placement: "bottom",
      shortcutHint: "→ / ← to step • Esc to skip",
      padding: 8,
    },
    {
      id: "cv-generate-save-btn",
      route: "/candidate/cv-builder",
      pageName: "CV Builder",
      selector: '[data-tour="cv-generate-save-btn"]',
      preClickSelector: '[data-tour="cv-tab-setup"]',
      chapterId: "ch-skillgraph",
      chapterNumber: 2,
      chapterTitle: "SkillGraph & CV",
      title: "Generate ATS CV Draft",
      description:
        "Clicking Generate ATS CV compiles your verified profile, education, skills, and synced GitHub projects into a clean, score-free draft.",
      placement: "top",
      shortcutHint: "→ / ← to step • Esc to skip",
      padding: 6,
    },
    {
      id: "cv-save-profile-btn",
      route: "/candidate/cv-builder",
      pageName: "CV Builder",
      selector: '[data-tour="cv-save-profile-btn"]',
      preClickSelector: '[data-tour="cv-tab-generate"]',
      fallbackSelector: '[data-tour="cv-generate-save-btn"]',
      chapterId: "ch-skillgraph",
      chapterNumber: 2,
      chapterTitle: "SkillGraph & CV",
      title: "Save as My Profile CV",
      description:
        "After generating your draft, click Save as My Profile CV to save this live A4 CV directly as your active Profile CV for job applications.",
      tip: "Generate a draft first if the 2. Generated CV tab is still locked.",
      placement: "bottom",
      shortcutHint: "→ / ← to step • Esc to skip",
      padding: 6,
    },
    {
      id: "cv-download-pdf-btn",
      route: "/candidate/cv-builder",
      pageName: "CV Builder",
      selector: '[data-tour="cv-download-pdf-btn"]',
      preClickSelector: '[data-tour="cv-tab-generate"]',
      fallbackSelector: '[data-tour="cv-tab-generate"]',
      chapterId: "ch-skillgraph",
      chapterNumber: 2,
      chapterTitle: "SkillGraph & CV",
      title: "Download PDF Anytime",
      description:
        "Use Download PDF (or DOCX beside it) to export a local copy of your polished CV anytime—unlimited free edits and downloads use zero quota.",
      placement: "bottom",
      shortcutHint: "→ / ← to step • Esc to skip",
      padding: 6,
    },

    // ── /candidate/jobs (Explore Jobs — 2 steps) ──
    {
      id: "candidate-jobs-explore",
      route: "/candidate/jobs",
      pageName: "Explore Jobs",
      selector: '[data-tour="candidate-jobs-explore"]',
      chapterId: "ch-jobs",
      chapterNumber: 3,
      chapterTitle: "Jobs & Applying",
      title: "Search & Filter Verified Roles",
      description:
        "Filter active openings by keyword, work arrangement, job type, experience level, sort order, and posting time range.",
      placement: "bottom",
      shortcutHint: "→ / ← to step • Esc to skip",
      padding: 8,
    },
    {
      id: "jobs-inspect-apply-btn",
      route: "/candidate/jobs",
      pageName: "Explore Jobs",
      selector: '[data-tour="jobs-inspect-apply-btn"]',
      fallbackSelector: '[data-tour="candidate-jobs-list"]',
      chapterId: "ch-jobs",
      chapterNumber: 3,
      chapterTitle: "Jobs & Applying",
      title: "Inspect Requirements & Apply",
      description:
        "Click Inspect & Apply on any role card to open full job requirements, preview your weighted SkillGraph match breakdown, and submit your application.",
      placement: "top",
      shortcutHint: "→ / ← to step • Esc to skip",
      padding: 6,
    },

    // ── /candidate/applications (My Applications — 4 steps) ──
    {
      id: "candidate-applications-tracker",
      route: "/candidate/applications",
      pageName: "My Applications",
      selector: '[data-tour="candidate-applications-tracker"]',
      chapterId: "ch-jobs",
      chapterNumber: 3,
      chapterTitle: "Jobs & Applying",
      title: "Filter & Track Applications",
      description:
        "Search, sort, and filter applications across All, Active, Shortlisted, and Rejected tabs alongside your live match scores.",
      placement: "bottom",
      shortcutHint: "→ / ← to step • Esc to skip",
      padding: 8,
    },
    {
      id: "app-breakdown-btn",
      route: "/candidate/applications",
      pageName: "My Applications",
      selector: '[data-tour="app-breakdown-btn"]',
      fallbackSelector: '[data-tour="candidate-applications-list"]',
      chapterId: "ch-jobs",
      chapterNumber: 3,
      chapterTitle: "Jobs & Applying",
      title: "Skill-by-Skill Match Breakdown",
      description:
        "Click Breakdown & Percentiles on an application card to inspect your exact skill-by-skill score against the job's deterministic rubric.",
      tip: "Once you apply to a role, each application card unlocks Breakdown, Preview, and Download actions here.",
      placement: "top",
      shortcutHint: "→ / ← to step • Esc to skip",
      padding: 6,
    },
    {
      id: "app-preview-btn",
      route: "/candidate/applications",
      pageName: "My Applications",
      selector: '[data-tour="app-preview-btn"]',
      fallbackSelector: '[data-tour="candidate-applications-list"]',
      chapterId: "ch-jobs",
      chapterNumber: 3,
      chapterTitle: "Jobs & Applying",
      title: "Preview Submitted CV Snapshot",
      description:
        "Use Preview CV to view the exact immutable CV snapshot submitted with that application—even if you later update your main profile CV.",
      placement: "top",
      shortcutHint: "→ / ← to step • Esc to skip",
      padding: 6,
    },
    {
      id: "app-download-btn",
      route: "/candidate/applications",
      pageName: "My Applications",
      selector: '[data-tour="app-download-btn"]',
      fallbackSelector: '[data-tour="candidate-applications-list"]',
      chapterId: "ch-jobs",
      chapterNumber: 3,
      chapterTitle: "Jobs & Applying",
      title: "Download Submitted CV Copy",
      description:
        "Click Download CV to save a local PDF copy of the exact CV attached to that application for your own records or interview prep.",
      placement: "top",
      shortcutHint: "→ / ← to step • Esc to skip",
      padding: 6,
    },

    // ── /candidate/assessments (Assessment Center — 2 steps) ──
    {
      id: "candidate-assessments-hub",
      route: "/candidate/assessments",
      pageName: "Assessment Center",
      selector: '[data-tour="candidate-assessments-hub"]',
      chapterId: "ch-assessments",
      chapterNumber: 4,
      chapterTitle: "Proctored Assessments",
      title: "Mobile-Proctored Assessment Center",
      description:
        "All timed technical assessments are completed inside the TalentGraph Mobile App with randomized camera and ambient audio integrity checks.",
      placement: "top",
      shortcutHint: "→ / ← to step • Esc to skip",
      padding: 8,
    },
    {
      id: "candidate-mobile-apk-download",
      route: "/candidate/assessments",
      pageName: "Assessment Center",
      selector: '[data-tour="candidate-mobile-apk-download"]',
      chapterId: "ch-assessments",
      chapterNumber: 4,
      chapterTitle: "Proctored Assessments",
      title: "Download the Android APK",
      description:
        "Click here to download the official TalentGraph Mobile App release APK so you are ready whenever a recruiter assigns a scheduled exam.",
      placement: "top",
      shortcutHint: "→ / ← to step • Esc to skip",
      padding: 6,
    },

    // ── /candidate/settings (Settings — 1 step; matches sidebar order before Subscription) ──
    {
      id: "settings-complete-deletion-btn",
      route: "/candidate/settings",
      pageName: "Settings",
      selector: '[data-tour="settings-complete-deletion-btn"]',
      chapterId: "ch-subscription",
      chapterNumber: 5,
      chapterTitle: "Settings & Subscription",
      title: "Account Danger Zone: Permanent Deletion",
      description:
        "Request Complete Data Deletion permanently removes your profile, active applications, and synced GitHub evidence. This action is irreversible and requires confirmation.",
      placement: "top",
      shortcutHint: "→ / ← to step • Esc to skip",
      padding: 6,
    },

    // ── /candidate/subscription (Subscription — 2 steps) ──
    {
      id: "candidate-subscription-plans",
      route: "/candidate/subscription",
      pageName: "Subscription",
      selector: '[data-tour="candidate-subscription-plans"]',
      chapterId: "ch-subscription",
      chapterNumber: 5,
      chapterTitle: "Settings & Subscription",
      title: "Compare Plans & Upgrade via bKash",
      description:
        "Compare Candidate Free (3 monthly syncs) against Candidate Premium (৳299/30 days, 20 monthly syncs & deep diagnostics) with server-verified bKash checkout.",
      tip: "Payments expand workflow quota only—never your SkillGraph scores or ranking.",
      placement: "top",
      shortcutHint: "→ / ← to step • Esc to skip",
      padding: 8,
    },
    {
      id: "candidate-replay-tour",
      route: "/candidate/subscription",
      pageName: "Subscription",
      selector: '[data-tour="dashboard-replay-tour"]',
      chapterId: "ch-subscription",
      chapterNumber: 5,
      chapterTitle: "Settings & Subscription",
      title: "Open the Interactive Guide Anytime",
      description:
        "Click this Help (?) button in the top bar anytime to tour just the current page, jump to any page guide, or replay the full walkthrough.",
      placement: "bottom",
      shortcutHint: "Press Enter or → to finish",
      padding: 6,
    },
  ],

  recruiter: [
    // ── /recruiter/dashboard (Dashboard — 4 steps) ──
    {
      id: "recruiter-post-job",
      route: "/recruiter/dashboard",
      pageName: "Dashboard",
      selector: '[data-tour="recruiter-post-job"]',
      chapterId: "ch-desk",
      chapterNumber: 1,
      chapterTitle: "Hiring Desk",
      title: "Post a Weighted Job",
      description:
        "Launch the 5-step job wizard with AI job-description parsing to publish roles backed by deterministic skill weights and thresholds.",
      placement: "bottom",
      shortcutHint: "→ / ← to step • Esc to skip",
      padding: 6,
    },
    {
      id: "recruiter-kpi-grid",
      route: "/recruiter/dashboard",
      pageName: "Dashboard",
      selector: '[data-tour="recruiter-kpi-grid"]',
      chapterId: "ch-desk",
      chapterNumber: 1,
      chapterTitle: "Hiring Desk",
      title: "Operational Hiring KPIs",
      description:
        "Keep tabs on Active Jobs, New Applicants, Pending Reviews in your human integrity queue, and Shortlisted Talent across your organization.",
      placement: "bottom",
      shortcutHint: "→ / ← to step • Esc to skip",
      padding: 8,
    },
    {
      id: "recruiter-throughput-chart",
      route: "/recruiter/dashboard",
      pageName: "Dashboard",
      selector: '[data-tour="recruiter-throughput-chart"]',
      chapterId: "ch-desk",
      chapterNumber: 1,
      chapterTitle: "Hiring Desk",
      title: "Candidate Evaluation Throughput",
      description:
        "Toggle 7D, 30D, and 90D windows to compare approved & ranked applicants against submissions flagged for human integrity review.",
      placement: "top",
      shortcutHint: "→ / ← to step • Esc to skip",
      padding: 8,
    },
    {
      id: "recruiter-openings",
      route: "/recruiter/dashboard",
      pageName: "Dashboard",
      selector: '[data-tour="recruiter-openings"]',
      chapterId: "ch-desk",
      chapterNumber: 1,
      chapterTitle: "Hiring Desk",
      title: "Active Openings & Audit Trail",
      description:
        "Inspect applicant queues, edit role skill weights, track live hiring events, and export CSV audit trails from one command deck.",
      placement: "top",
      shortcutHint: "→ / ← to step • Esc to skip",
      padding: 8,
    },

    // ── /recruiter/company (Company Profile — 3 steps) ──
    {
      id: "recruiter-company-entity",
      route: "/recruiter/company",
      pageName: "Company Profile",
      selector: '[data-tour="recruiter-company-entity"]',
      chapterId: "ch-company",
      chapterNumber: 2,
      chapterTitle: "Company & Jobs",
      title: "Entity Dossier & Logo",
      description:
        "Maintain your official company name, website, description, and brand logo shown to candidates across verified job postings.",
      placement: "bottom",
      shortcutHint: "→ / ← to step • Esc to skip",
      padding: 8,
    },
    {
      id: "recruiter-company-verification",
      route: "/recruiter/company",
      pageName: "Company Profile",
      selector: '[data-tour="recruiter-company-verification"]',
      chapterId: "ch-company",
      chapterNumber: 2,
      chapterTitle: "Company & Jobs",
      title: "Compliance Verification",
      description:
        "Submit supporting accreditation documents so System Admins can verify your organization and unlock active job publishing.",
      placement: "left",
      shortcutHint: "→ / ← to step • Esc to skip",
      padding: 8,
    },
    {
      id: "recruiter-company-team",
      route: "/recruiter/company",
      pageName: "Company Profile",
      selector: '[data-tour="recruiter-company-team"]',
      chapterId: "ch-company",
      chapterNumber: 2,
      chapterTitle: "Company & Jobs",
      title: "Sub-Recruiters & Team Access",
      description:
        "Provision sub-recruiter seats to collaborate across job postings, applicant rankings, and integrity reviews within your workspace.",
      placement: "top",
      shortcutHint: "→ / ← to step • Esc to skip",
      padding: 8,
    },

    // ── /recruiter/jobs (Job Management — 3 steps) ──
    {
      id: "recruiter-jobs-create-btn",
      route: "/recruiter/jobs",
      pageName: "Job Management",
      selector: '[data-tour="recruiter-jobs-create-btn"]',
      chapterId: "ch-company",
      chapterNumber: 2,
      chapterTitle: "Company & Jobs",
      title: "Create New Job Posting",
      description:
        "Click Create Job anytime to open the 5-step wizard, parse a job description with AI, and attach weighted skills or assessments.",
      placement: "bottom",
      shortcutHint: "→ / ← to step • Esc to skip",
      padding: 6,
    },
    {
      id: "recruiter-jobs-controls",
      route: "/recruiter/jobs",
      pageName: "Job Management",
      selector: '[data-tour="recruiter-jobs-controls"]',
      chapterId: "ch-company",
      chapterNumber: 2,
      chapterTitle: "Company & Jobs",
      title: "Filter Roles by Status & Level",
      description:
        "Switch between All, Active, Drafts, Closed, and Archived postings and filter by experience level to manage your hiring slate.",
      placement: "bottom",
      shortcutHint: "→ / ← to step • Esc to skip",
      padding: 8,
    },
    {
      id: "recruiter-job-row-actions",
      route: "/recruiter/jobs",
      pageName: "Job Management",
      selector: '[data-tour="recruiter-job-row-actions"]',
      fallbackSelector: '[data-tour="recruiter-jobs-controls"]',
      chapterId: "ch-company",
      chapterNumber: 2,
      chapterTitle: "Company & Jobs",
      title: "Quick Actions: Publish, Edit & Pipeline",
      description:
        "Publish drafts once verified, edit deterministic skill weights, jump straight into the job's pipeline, or archive closed roles from each row.",
      placement: "left",
      shortcutHint: "→ / ← to step • Esc to skip",
      padding: 6,
    },

    // ── /recruiter/applicants (Applicants & Rankings — 2 steps) ──
    {
      id: "recruiter-applicants-controls",
      route: "/recruiter/applicants",
      pageName: "Applicants & Rankings",
      selector: '[data-tour="recruiter-applicants-controls"]',
      chapterId: "ch-applicants",
      chapterNumber: 3,
      chapterTitle: "Applicants & Review",
      title: "Rank by Deterministic Skill Weights",
      description:
        "Filter applicants by stage and toggle Ranking Dimensions to re-sort candidates by verified SkillGraph strength across each required skill.",
      placement: "bottom",
      shortcutHint: "→ / ← to step • Esc to skip",
      padding: 8,
    },
    {
      id: "recruiter-applicant-stage-select",
      route: "/recruiter/applicants",
      pageName: "Applicants & Rankings",
      selector: '[data-tour="recruiter-applicant-stage-select"]',
      fallbackSelector: '[data-tour="recruiter-applicants-controls"]',
      chapterId: "ch-applicants",
      chapterNumber: 3,
      chapterTitle: "Applicants & Review",
      title: "Shortlist, Advance & Compare",
      description:
        "Update candidate stage directly here (Under Review, Shortlisted, Interview, Rejected) or check 2 applicants on the left to launch AI head-to-head comparison.",
      placement: "left",
      shortcutHint: "→ / ← to step • Esc to skip",
      padding: 6,
    },

    // ── /recruiter/assessments (Assessment Review — 2 steps) ──
    {
      id: "recruiter-assessments-review",
      route: "/recruiter/assessments",
      pageName: "Assessment Review",
      selector: '[data-tour="recruiter-assessments-review"]',
      chapterId: "ch-applicants",
      chapterNumber: 3,
      chapterTitle: "Applicants & Review",
      title: "Assessment & Proctoring Telemetry",
      description:
        "Monitor company assessment templates, total attempts, captured proctoring snapshots, and automated integrity flags across roles.",
      placement: "bottom",
      shortcutHint: "→ / ← to step • Esc to skip",
      padding: 8,
    },
    {
      id: "recruiter-assessment-open-btn",
      route: "/recruiter/assessments",
      pageName: "Assessment Review",
      selector: '[data-tour="recruiter-assessment-open-btn"]',
      fallbackSelector: '[data-tour="recruiter-assessments-empty-cta"]',
      chapterId: "ch-applicants",
      chapterNumber: 3,
      chapterTitle: "Applicants & Review",
      title: "Review Attempts & Publish Scores",
      description:
        "Click Open Candidate Attempts to inspect randomized camera/audio captures, resolve integrity flags, and publish verified exam scores.",
      placement: "top",
      shortcutHint: "→ / ← to step • Esc to skip",
      padding: 6,
    },

    // ── /recruiter/pipeline (Hiring Pipeline — 1 step) ──
    {
      id: "recruiter-pipeline-stage-board",
      route: "/recruiter/pipeline",
      pageName: "Hiring Pipeline",
      selector: '[data-tour="recruiter-pipeline-stage-board"]',
      chapterId: "ch-pipeline",
      chapterNumber: 4,
      chapterTitle: "Hiring Pipeline",
      title: "Human-Owned Hiring Pipeline",
      description:
        "Advance verified candidates across Applied, Shortlisted, Technical Interview, and Rejected columns with transparent evidence attached to every decision.",
      placement: "bottom",
      shortcutHint: "→ / ← to step • Esc to skip",
      padding: 8,
    },

    // ── /recruiter/billing (Billing & Plans — 2 steps) ──
    {
      id: "recruiter-billing-plans",
      route: "/recruiter/billing",
      pageName: "Billing & Plans",
      selector: '[data-tour="recruiter-billing-plans"]',
      chapterId: "ch-billing",
      chapterNumber: 5,
      chapterTitle: "Billing & Settings",
      title: "Operational Hiring Plans",
      description:
        "Compare Starter, Growth, and Pay-Per-Job campaign credits to expand concurrent active job capacity and hiring team workflows.",
      placement: "bottom",
      shortcutHint: "→ / ← to step • Esc to skip",
      padding: 8,
    },
    {
      id: "recruiter-billing-bkash-btn",
      route: "/recruiter/billing",
      pageName: "Billing & Plans",
      selector: '[data-tour="recruiter-billing-bkash-btn"]',
      fallbackSelector: '[data-tour="recruiter-billing-plans"]',
      chapterId: "ch-billing",
      chapterNumber: 5,
      chapterTitle: "Billing & Settings",
      title: "Upgrade via bKash Checkout",
      description:
        "Initiate server-verified bKash Tokenized Checkout directly from the plan card. Early renewals add 30 days automatically with PDF invoices.",
      placement: "top",
      shortcutHint: "→ / ← to step • Esc to skip",
      padding: 6,
    },

    // ── /recruiter/settings (Recruiter Settings — 2 steps) ──
    {
      id: "recruiter-settings-panel",
      route: "/recruiter/settings",
      pageName: "Recruiter Settings",
      selector: '[data-tour="recruiter-settings-panel"]',
      chapterId: "ch-billing",
      chapterNumber: 5,
      chapterTitle: "Billing & Settings",
      title: "Account & Security Settings",
      description:
        "Manage your profile photo, display name, OAuth/password security details, and light/dark theme preferences from this panel.",
      placement: "bottom",
      shortcutHint: "→ / ← to step • Esc to skip",
      padding: 8,
    },
    {
      id: "recruiter-replay-tour",
      route: "/recruiter/settings",
      pageName: "Recruiter Settings",
      selector: '[data-tour="dashboard-replay-tour"]',
      chapterId: "ch-billing",
      chapterNumber: 5,
      chapterTitle: "Billing & Settings",
      title: "Open the Interactive Guide Anytime",
      description:
        "Click this Help (?) button in the top bar anytime to tour just the current page, jump to any page guide, or replay the full recruiter walkthrough.",
      placement: "bottom",
      shortcutHint: "→ / ← to step • Esc to skip",
      padding: 6,
    },

    // ── /recruiter/archive (Job Archive — 1 step) ──
    {
      id: "recruiter-job-archive-nav",
      route: "/recruiter/archive",
      pageName: "Job Archive",
      selector: '[data-tour="recruiter-nav-archive"]',
      fallbackSelector: '[data-tour="recruiter-archive-panel"]',
      sidebarTarget: true,
      chapterId: "ch-billing",
      chapterNumber: 5,
      chapterTitle: "Billing & Settings",
      title: "Job Archive & Template Vault",
      description:
        "Open Job Archive directly below Settings to store archived roles, inspect full details or permanently delete unused openings, and reuse them as templates for new assessments or job postings.",
      tip: "Using an archived role as a template always creates a fresh draft without modifying the archived job or its original assessment.",
      placement: "right",
      shortcutHint: "Press Enter or → to finish",
      padding: 6,
    },
  ],
};

export function getTourChapters(role: TourRole): TourChapter[] {
  const steps = TOUR_STEPS[role];
  const map = new Map<string, TourChapter>();

  steps.forEach((step, index) => {
    const existing = map.get(step.chapterId);
    if (!existing) {
      map.set(step.chapterId, {
        id: step.chapterId,
        number: step.chapterNumber,
        title: step.chapterTitle,
        subtitle: CHAPTER_SUBTITLES[role][step.chapterId] ?? "",
        startIndex: index,
        endIndex: index,
        stepCount: 1,
        route: step.route,
      });
    } else {
      existing.endIndex = index;
      existing.stepCount += 1;
    }
  });

  return Array.from(map.values());
}

export function getTourPages(role: TourRole): TourPageGuide[] {
  const steps = TOUR_STEPS[role];
  const map = new Map<string, TourPageGuide>();

  steps.forEach((step, index) => {
    const key = normalizeTourPath(step.route);
    const existing = map.get(key);
    if (!existing) {
      map.set(key, {
        route: key,
        pageName: step.pageName,
        stepCount: 1,
        startIndex: index,
        endIndex: index,
        chapterTitle: step.chapterTitle,
      });
    } else {
      existing.endIndex = index;
      existing.stepCount += 1;
    }
  });

  return Array.from(map.values());
}

export function getTourPageForPath(
  role: TourRole,
  pathname: string,
): TourPageGuide | null {
  const normalized = normalizeTourPath(pathname);
  return getTourPages(role).find((page) => page.route === normalized) ?? null;
}
