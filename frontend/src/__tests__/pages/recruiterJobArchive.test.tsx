import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import RecruiterLayout from "@/app/(dashboard)/recruiter/layout";
import JobArchiveView, {
  formatDate,
} from "@/components/recruiter/JobArchiveView";
import {
  buildAssessmentDraftFromArchivedJob,
  buildJobWizardDraftFromArchivedJob,
  consumeAssessmentTemplateDraft,
} from "@/components/recruiter/jobArchiveTemplate";
import JobWizardView from "@/components/recruiter/JobWizardView";
import {
  clearJobWizardDraft,
  EMPTY_JOB_WIZARD_DRAFT,
  loadJobWizardDraft,
  normalizeDraftExperienceLevel,
  normalizeDraftJobType,
  normalizeDraftWorkArrangement,
  saveJobWizardDraft,
  type JobWizardDraft,
} from "@/components/recruiter/jobWizardDraft";
import type {
  AssessmentTemplateItem,
  ExperienceLevel,
  JobItem,
  JobType,
  WorkArrangement,
} from "@/types";
import {
  createMockRecruiterCompany,
  createMockRecruiterDashboard,
  createMockRecruiterEntitlements,
  createMockRecruiterJobs,
  createMockRecruiterUser,
  createMutationMock,
  createQueryMock,
  wrapApiResponse,
} from "../helpers/portalFixtures";
import { mockNavigation } from "../setup";

const mockUser = createMockRecruiterUser();

const apiMocks = vi.hoisted(() => ({
  getAssessmentTemplateById: vi.fn(),
}));

const toastMocks = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  warning: vi.fn(),
  info: vi.fn(),
}));

const hooks = vi.hoisted(() => ({
  useRecruiterJobs: vi.fn(),
  useRecruiterJobById: vi.fn(),
  usePermanentDeleteJob: vi.fn(),
  useMyCompany: vi.fn(),
  usePaymentEntitlements: vi.fn(),
  useRecruiterDashboard: vi.fn(),
  useGithubSyncStatus: vi.fn(),
  useCreateJob: vi.fn(),
  useUpdateJob: vi.fn(),
  useUpdateJobAssessment: vi.fn(),
  useSetJobRequirements: vi.fn(),
  useSearchSkills: vi.fn(),
  useAssessmentTemplateById: vi.fn(),
  useAssessmentTemplates: vi.fn(),
  useCreateAssessmentTemplate: vi.fn(),
  useUpdateAssessmentTemplate: vi.fn(),
  useAiQuizLimits: vi.fn(),
  useGenerateAiAssessmentQuestions: vi.fn(),
}));

vi.mock("@/providers/authProvider", () => ({
  useAuth: () => ({
    user: mockUser,
    role: mockUser.role,
    isAuthenticated: true,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
    logout: vi.fn(),
    logoutPending: false,
  }),
}));

vi.mock("@/providers/themeProvider", () => ({
  useTheme: () => ({
    theme: "dark",
    resolvedTheme: "dark",
    setTheme: vi.fn(),
    toggleTheme: vi.fn(),
  }),
}));

vi.mock("@/api/assessment.api", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/api/assessment.api")>();
  return {
    ...actual,
    getAssessmentTemplateById: apiMocks.getAssessmentTemplateById,
  };
});

vi.mock("@/components/ui/goey-toaster", () => ({
  gooeyToast: toastMocks,
}));

vi.mock("@/hooks", () => hooks);

vi.mock("@/components/common/RoleGuard", () => ({
  RoleGuard: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock("@/components/common/NotificationBellPopover", () => ({
  NotificationBellPopover: () => null,
}));

function makeArchivedJob(overrides: Partial<JobItem> = {}): JobItem {
  const company = createMockRecruiterCompany();
  return {
    id: "job-arch-1",
    companyId: company.id,
    recruiterId: "rp-1",
    title: "Staff Backend Engineer",
    description:
      "Design distributed PostgreSQL and TypeScript services with strong observability.",
    status: "ARCHIVED",
    assessmentId: "tpl-1",
    assessmentAttemptCount: 0,
    workArrangement: "REMOTE",
    location: "Dhaka / Remote",
    jobType: "FULL_TIME",
    experienceLevel: "STAFF",
    responsibilities: ["Own API architecture", "Mentor backend engineers"],
    eligibilityNotes: "UTC+6 overlap preferred",
    closesAt: "2020-01-15T23:59:59.999Z",
    createdAt: "2025-11-01T10:00:00.000Z",
    updatedAt: "2026-02-10T12:00:00.000Z",
    company: {
      id: company.id,
      name: company.name,
      description: company.description,
      website: company.website,
      logoUrl: company.logoUrl,
      verificationStatus: company.verificationStatus,
    },
    assessment: {
      id: "tpl-1",
      title: "Backend Architecture Quiz",
      description: "Distributed systems & SQL fundamentals",
      overallDurationSecs: 600,
      startsAt: "2025-11-05T10:00:00.000Z",
      endsAt: "2025-11-05T10:10:00.000Z",
      questionCount: 2,
      _count: { questions: 2 },
    },
    requirements: [
      {
        id: "req-1",
        jobId: "job-arch-1",
        skillId: "skill-ts",
        weight: 60,
        minThreshold: 70,
        isPreferred: false,
        skill: {
          id: "skill-ts",
          name: "TypeScript",
          category: "Language",
          aliases: ["TS"],
        },
      },
      {
        id: "req-2",
        jobId: "job-arch-1",
        skillId: "skill-pg",
        weight: 40,
        minThreshold: 50,
        isPreferred: true,
        skill: {
          id: "skill-pg",
          name: "PostgreSQL",
          category: "Database",
          aliases: ["Postgres"],
        },
      },
    ],
    _count: { applications: 0, requirements: 2 },
    ...overrides,
  };
}

function makeLinkedTemplate(): AssessmentTemplateItem {
  return {
    id: "tpl-1",
    title: "Backend Architecture Quiz",
    description: "Distributed systems & SQL fundamentals",
    overallDurationSecs: 120,
    startsAt: "2025-11-05T10:00:00.000Z",
    endsAt: "2025-11-05T10:02:00.000Z",
    questions: [
      {
        id: "q-orig-1",
        text: "What does FOR UPDATE prevent?",
        timeLimitSecs: 60,
        points: 10,
        options: [
          { id: "opt-a", text: "Lost updates", marks: 10 },
          { id: "opt-b", text: "DNS caching", marks: 0 },
        ],
      },
    ],
  };
}

describe("jobArchiveTemplate helpers", () => {
  it("strips id, resets status to DRAFT, clears expired/null closesAt, and never mutates input", () => {
    const expiredJob = makeArchivedJob({
      closesAt: "2020-01-01T00:00:00.000Z",
    });
    const originalSnapshot = structuredClone(expiredJob);

    const draft = buildJobWizardDraftFromArchivedJob(
      expiredJob,
      new Date("2026-12-29T00:00:00.000Z"),
    );

    expect("id" in draft).toBe(false);
    expect(draft.status).toBe("DRAFT");
    expect(draft.closesAt).toBe("");
    expect(draft.title).toBe(expiredJob.title);
    expect(draft.skills).toEqual([
      {
        skillId: "skill-ts",
        name: "TypeScript",
        category: "Language",
        isPreferred: false,
        weight: 60,
        minimum: 70,
      },
      {
        skillId: "skill-pg",
        name: "PostgreSQL",
        category: "Database",
        isPreferred: true,
        weight: 40,
        minimum: 50,
      },
    ]);

    // Mutating returned draft must not affect original archived job
    draft.responsibilities.push("New responsibility");
    draft.skills[0]!.weight = 99;
    expect(expiredJob).toEqual(originalSnapshot);

    // Future closing date is preserved formatted as YYYY-MM-DD
    const futureJob = makeArchivedJob({
      closesAt: "2027-06-15T12:00:00.000Z",
    });
    const futureDraft = buildJobWizardDraftFromArchivedJob(
      futureJob,
      new Date("2026-12-29T00:00:00.000Z"),
    );
    expect(futureDraft.closesAt).toBe("2027-06-15");

    // 0 skills + null assessment + null closesAt handled gracefully
    const minimalJob = makeArchivedJob({
      requirements: [],
      assessmentId: null,
      assessment: null,
      closesAt: null,
      _count: { applications: 0, requirements: 0 },
    });
    const minimalDraft = buildJobWizardDraftFromArchivedJob(minimalJob);
    expect(minimalDraft.skills).toEqual([]);
    expect(minimalDraft.assessmentId).toBeNull();
    expect(minimalDraft.assessmentTitle).toBeNull();
    expect(minimalDraft.closesAt).toBe("");
  });

  it("clones linked assessment template with fresh keys and empty startsAtLocal without mutation", () => {
    const job = makeArchivedJob();
    const template = makeLinkedTemplate();
    const templateSnapshot = structuredClone(template);

    const draft = buildAssessmentDraftFromArchivedJob(job, template);

    expect(draft.title).toBe("Backend Architecture Quiz (Copy)");
    expect(draft.startsAtLocal).toBe("");
    expect(draft.clonedFromTemplateTitle).toBe("Backend Architecture Quiz");
    expect(draft.jobContext.skills).toEqual(["TypeScript", "PostgreSQL"]);
    expect(draft.questions).toHaveLength(1);
    expect(draft.questions[0]!.text).toBe("What does FOR UPDATE prevent?");
    expect(draft.questions[0]!.key).not.toBe("q-orig-1");
    expect(draft.questions[0]!.options[0]!.key).not.toBe("opt-a");

    draft.questions[0]!.text = "Edited copy";
    expect(template).toEqual(templateSnapshot);

    // Null linked template seeds from role skills
    const fallbackDraft = buildAssessmentDraftFromArchivedJob(job, null);
    expect(fallbackDraft.clonedFromTemplateTitle).toBeNull();
    expect(fallbackDraft.description).toContain("TypeScript, PostgreSQL");
    expect(fallbackDraft.startsAtLocal).toBe("");
    expect(fallbackDraft.questions.length).toBeGreaterThanOrEqual(1);
  });
});

describe("JobArchiveView and Recruiter sidebar placement", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.sessionStorage.clear();
    clearJobWizardDraft();
    mockNavigation.reset();
    mockNavigation.setPathname("/recruiter/archive");

    hooks.useMyCompany.mockReturnValue(
      createQueryMock(wrapApiResponse(createMockRecruiterCompany())),
    );
    hooks.usePaymentEntitlements.mockReturnValue(
      createQueryMock(wrapApiResponse(createMockRecruiterEntitlements())),
    );
    hooks.useRecruiterDashboard.mockReturnValue(
      createQueryMock(wrapApiResponse(createMockRecruiterDashboard())),
    );
    hooks.useRecruiterJobById.mockReturnValue(
      createQueryMock(wrapApiResponse(createMockRecruiterJobs()[0])),
    );
    hooks.useGithubSyncStatus.mockReturnValue(createQueryMock(undefined));
    hooks.usePermanentDeleteJob.mockReturnValue(createMutationMock());
    hooks.useCreateJob.mockReturnValue(createMutationMock());
    hooks.useUpdateJob.mockReturnValue(createMutationMock());
    hooks.useUpdateJobAssessment.mockReturnValue(createMutationMock());
    hooks.useSetJobRequirements.mockReturnValue(createMutationMock());
    hooks.useSearchSkills.mockReturnValue(createQueryMock(wrapApiResponse([])));
    hooks.useAssessmentTemplateById.mockReturnValue(createQueryMock(undefined));
    hooks.useAssessmentTemplates.mockReturnValue(
      createQueryMock(wrapApiResponse([])),
    );
    hooks.useCreateAssessmentTemplate.mockReturnValue(createMutationMock());
    hooks.useUpdateAssessmentTemplate.mockReturnValue(createMutationMock());
    hooks.useAiQuizLimits.mockReturnValue(
      createQueryMock(
        wrapApiResponse({
          subscriptionTier: "FREE",
          isPaidTier: false,
          maxQuestions: 10,
          freeTierMaxQuestions: 10,
          paidTierMaxQuestions: 20,
          defaultMarksPerQuestion: 1,
          defaultTimeLimitSecs: 60,
        }),
      ),
    );
    hooks.useGenerateAiAssessmentQuestions.mockReturnValue(createMutationMock());
    apiMocks.getAssessmentTemplateById.mockResolvedValue(
      wrapApiResponse(makeLinkedTemplate()),
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders Job Archive directly below Recruiter Settings in the sidebar", () => {
    hooks.useRecruiterJobs.mockReturnValue(
      createQueryMock(
        wrapApiResponse([], "OK", { page: 1, limit: 10, total: 0, totalPages: 1 }),
      ),
    );

    render(
      <RecruiterLayout>
        <div>Archive child</div>
      </RecruiterLayout>,
    );

    const nav = screen.getByRole("navigation", {
      name: /dashboard navigation/i,
    });
    const links = within(nav).getAllByRole("link");
    const labels = links.map((link) => link.getAttribute("aria-label"));
    const settingsIdx = labels.indexOf("Recruiter Settings");
    const archiveIdx = labels.indexOf("Job Archive");

    expect(settingsIdx).toBeGreaterThan(-1);
    expect(archiveIdx).toBe(settingsIdx + 1);
    expect(links[archiveIdx]).toHaveAttribute("href", "/recruiter/archive");
    expect(links[archiveIdx]).toHaveAttribute(
      "data-tour",
      "recruiter-nav-archive",
    );
  });

  it("shows empty state for 0 archived jobs with link back to /recruiter/jobs", () => {
    hooks.useRecruiterJobs.mockReturnValue(
      createQueryMock(
        wrapApiResponse([], "OK", { page: 1, limit: 10, total: 0, totalPages: 1 }),
      ),
    );

    render(<JobArchiveView />);

    expect(screen.getByText(/no archived jobs yet/i)).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /go to job management/i }),
    ).toHaveAttribute("href", "/recruiter/jobs");
  });

  it("renders 1 archived job with 0 skills and null assessment, and paginates when total > limit", async () => {
    const user = userEvent.setup();
    const minimalJob = makeArchivedJob({
      id: "job-minimal",
      title: "Archived Generalist Role",
      requirements: [],
      assessmentId: null,
      assessment: null,
      _count: { applications: 0, requirements: 0 },
    });

    hooks.useRecruiterJobs.mockImplementation(
      (filters: { page?: number }) =>
        createQueryMock(
          wrapApiResponse([minimalJob], "OK", {
            page: filters.page ?? 1,
            limit: 10,
            total: 12,
            totalPages: 2,
          }),
        ),
    );

    render(<JobArchiveView />);

    expect(screen.getByText("Archived Generalist Role")).toBeInTheDocument();
    expect(
      screen.getByText(/no skill requirements configured/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/no linked assessment/i)).toBeInTheDocument();
    expect(screen.getByText(/showing 1 of 12 archived jobs/i)).toBeInTheDocument();

    const nextBtn = screen.getByRole("button", { name: /next/i });
    await user.click(nextBtn);
    await waitFor(() => {
      expect(hooks.useRecruiterJobs).toHaveBeenLastCalledWith(
        expect.objectContaining({ status: "ARCHIVED", page: 2, limit: 10 }),
        true,
      );
    });
  });

  it("opens View Details modal without unarchiving, and routes template reuse drafts cleanly", async () => {
    const user = userEvent.setup();
    const job = makeArchivedJob();

    hooks.useRecruiterJobs.mockReturnValue(
      createQueryMock(
        wrapApiResponse([job], "OK", { page: 1, limit: 10, total: 1, totalPages: 1 }),
      ),
    );

    render(<JobArchiveView />);

    // View details modal
    await user.click(screen.getByRole("button", { name: /view details/i }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/utc\+6 overlap preferred/i)).toBeInTheDocument();
    await user.click(
      within(dialog).getByRole("button", { name: /keep archived/i }),
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    // Use as Job Template
    await user.click(
      screen.getByRole("button", { name: /use as job template/i }),
    );
    expect(mockNavigation.push).toHaveBeenCalledWith("/recruiter/jobs/new");
    const savedJobDraft = loadJobWizardDraft();
    expect(savedJobDraft?.title).toBe(job.title);
    expect(savedJobDraft?.closesAt).toBe("");
    expect(savedJobDraft && "id" in savedJobDraft).toBe(false);

    // Use for Assessment
    await user.click(
      screen.getByRole("button", { name: /use for assessment/i }),
    );
    await waitFor(() => {
      expect(apiMocks.getAssessmentTemplateById).toHaveBeenCalledWith("tpl-1");
      expect(mockNavigation.push).toHaveBeenCalledWith(
        "/recruiter/assessments?create=1&fromArchive=1",
      );
    });
    const savedAssessmentDraft = consumeAssessmentTemplateDraft();
    expect(savedAssessmentDraft?.title).toBe("Backend Architecture Quiz (Copy)");
    expect(savedAssessmentDraft?.startsAtLocal).toBe("");
    expect(savedAssessmentDraft?.questions).toHaveLength(1);
  });

  it("shows blocking warning and inline 409 error when permanent delete fails for applied job", async () => {
    const user = userEvent.setup();
    const appliedJob = makeArchivedJob({
      id: "job-with-apps",
      title: "Applied Archived Role",
      _count: { applications: 3, requirements: 2 },
    });

    const mutateMock = vi.fn((_id, opts) => {
      opts?.onError?.({
        message:
          "Cannot permanently delete this archived job because candidate applications are linked to it.",
      });
    });
    hooks.usePermanentDeleteJob.mockReturnValue(
      createMutationMock({ mutate: mutateMock }),
    );
    hooks.useRecruiterJobs.mockReturnValue(
      createQueryMock(
        wrapApiResponse([appliedJob], "OK", {
          page: 1,
          limit: 10,
          total: 1,
          totalPages: 1,
        }),
      ),
    );

    render(<JobArchiveView />);

    await user.click(
      screen.getByRole("button", { name: /delete permanently/i }),
    );
    const dialog = await screen.findByRole("dialog");
    expect(
      within(dialog).getByText(/this job has 3 linked applications/i),
    ).toBeInTheDocument();

    await user.click(
      within(dialog).getByRole("button", { name: /delete permanently/i }),
    );
    expect(mutateMock).toHaveBeenCalledWith(
      "job-with-apps",
      expect.any(Object),
    );
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      /candidate applications are linked/i,
    );
  });

  it("disables permanent delete confirm button while mutation is pending", async () => {
    const user = userEvent.setup();
    const job = makeArchivedJob({ id: "job-pending-delete" });
    hooks.usePermanentDeleteJob.mockReturnValue(
      createMutationMock({ isPending: true }),
    );
    hooks.useRecruiterJobs.mockReturnValue(
      createQueryMock(
        wrapApiResponse([job], "OK", { page: 1, limit: 10, total: 1, totalPages: 1 }),
      ),
    );

    render(<JobArchiveView />);

    await user.click(
      screen.getByRole("button", { name: /delete permanently/i }),
    );
    const dialog = await screen.findByRole("dialog");
    expect(
      within(dialog).getByRole("button", { name: /deleting\.\.\./i }),
    ).toBeDisabled();
    expect(
      within(dialog).getByRole("button", { name: /cancel/i }),
    ).toBeDisabled();
  });
});

const WIZARD_DRAFT_STORAGE_KEY = "talentgraph-recruiter-job-wizard-draft-v2";

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === "object") {
    Object.freeze(value);
    for (const key of Object.keys(value as Record<string, unknown>)) {
      deepFreeze((value as Record<string, unknown>)[key]);
    }
  }
  return value;
}

function makeValidWizardDraft(
  overrides: Partial<JobWizardDraft> = {},
): JobWizardDraft {
  return {
    ...EMPTY_JOB_WIZARD_DRAFT,
    title: "Staff Platform Engineer",
    description:
      "Lead platform reliability, CI/CD governance, and API architecture across teams.",
    skills: [
      {
        skillId: "skill-ts",
        name: "TypeScript",
        isPreferred: false,
        weight: 100,
        minimum: 0,
      },
    ],
    ...overrides,
  };
}

describe("WS-04: JobArchiveView timestamp wording & hardening", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.sessionStorage.clear();
    clearJobWizardDraft();
    mockNavigation.reset();
    mockNavigation.setPathname("/recruiter/archive");

    hooks.useMyCompany.mockReturnValue(
      createQueryMock(wrapApiResponse(createMockRecruiterCompany())),
    );
    hooks.usePaymentEntitlements.mockReturnValue(
      createQueryMock(wrapApiResponse(createMockRecruiterEntitlements())),
    );
    hooks.useRecruiterDashboard.mockReturnValue(
      createQueryMock(wrapApiResponse(createMockRecruiterDashboard())),
    );
    hooks.useGithubSyncStatus.mockReturnValue(createQueryMock(undefined));
    hooks.usePermanentDeleteJob.mockReturnValue(createMutationMock());
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("Functional: renders Updated on card, Last updated and Deadline in modal, and keeps row archived on close", async () => {
    const user = userEvent.setup();
    const job = makeArchivedJob({
      updatedAt: "2026-02-10T12:00:00.000Z",
      closesAt: "2026-01-15T23:59:59.999Z",
    });
    hooks.useRecruiterJobs.mockReturnValue(
      createQueryMock(
        wrapApiResponse([job], "OK", {
          page: 1,
          limit: 10,
          total: 1,
          totalPages: 1,
        }),
      ),
    );

    render(<JobArchiveView />);

    const card = screen.getByRole("article");
    expect(within(card).getByText("ARCHIVED")).toBeInTheDocument();
    expect(
      within(card).getByText(`Updated ${formatDate(job.updatedAt)}`),
    ).toBeInTheDocument();

    await user.click(
      within(card).getByRole("button", { name: /view details/i }),
    );
    const dialog = await screen.findByRole("dialog");
    expect(
      within(dialog).getByText(`Last updated ${formatDate(job.updatedAt)}`),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText(`Deadline ${formatDate(job.closesAt)}`),
    ).toBeInTheDocument();

    await user.click(
      within(dialog).getByRole("button", { name: /keep archived/i }),
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(within(card).getByText("ARCHIVED")).toBeInTheDocument();
  });

  it("BVA: formatDate handles valid ISO, UTC midnight boundaries, invalid strings, empty, whitespace, and null; closesAt null hides badge", async () => {
    const user = userEvent.setup();
    const midnightStart = "2026-05-01T00:00:00.000Z";
    const midnightEnd = "2026-05-01T23:59:59.999Z";

    expect(formatDate(midnightStart)).not.toBe("—");
    expect(formatDate(midnightEnd)).not.toBe("—");
    expect(formatDate("not-a-valid-date")).toBe("—");
    expect(formatDate("")).toBe("—");
    expect(formatDate("   ")).toBe("—");
    expect(formatDate(null)).toBe("—");
    expect(formatDate(undefined)).toBe("—");

    const pastIso = new Date(Date.now() - 86_400_000 * 5).toISOString();
    const todayIso = new Date().toISOString();
    const futureIso = new Date(Date.now() + 86_400_000 * 10).toISOString();

    const jobs = [
      makeArchivedJob({ id: "job-close-null", title: "Null Close Role", closesAt: null }),
      makeArchivedJob({ id: "job-close-past", title: "Past Close Role", closesAt: pastIso }),
      makeArchivedJob({ id: "job-close-today", title: "Today Close Role", closesAt: todayIso }),
      makeArchivedJob({ id: "job-close-future", title: "Future Close Role", closesAt: futureIso }),
    ];
    hooks.useRecruiterJobs.mockReturnValue(
      createQueryMock(
        wrapApiResponse(jobs, "OK", {
          page: 1,
          limit: 10,
          total: jobs.length,
          totalPages: 1,
        }),
      ),
    );

    render(<JobArchiveView />);

    for (const target of jobs) {
      const card = screen.getByRole("heading", { name: target.title }).closest("article")!;
      await user.click(within(card).getByRole("button", { name: /view details/i }));
      const dialog = await screen.findByRole("dialog");
      if (target.closesAt === null) {
        expect(within(dialog).queryByText(/^Deadline /)).not.toBeInTheDocument();
      } else {
        expect(
          within(dialog).getByText(`Deadline ${formatDate(target.closesAt)}`),
        ).toBeInTheDocument();
      }
      await user.click(within(dialog).getByRole("button", { name: /keep archived/i }));
    }
  });

  it("White-Box: rendered DOM contains zero overstated Archived/Closed date strings", async () => {
    const user = userEvent.setup();
    const job = makeArchivedJob({
      updatedAt: "2026-02-10T12:00:00.000Z",
      closesAt: "2026-01-15T23:59:59.999Z",
    });
    hooks.useRecruiterJobs.mockReturnValue(
      createQueryMock(
        wrapApiResponse([job], "OK", {
          page: 1,
          limit: 10,
          total: 1,
          totalPages: 1,
        }),
      ),
    );

    const { container } = render(<JobArchiveView />);
    expect(container.textContent ?? "").not.toMatch(/Archived\s+[A-Z][a-z]{2}\s+\d+/);
    expect(container.textContent ?? "").not.toMatch(/Closed\s+[A-Z][a-z]{2}\s+\d+/);

    await user.click(screen.getByRole("button", { name: /view details/i }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog.textContent ?? "").not.toMatch(/Archived\s+[A-Z][a-z]{2}\s+\d+/);
    expect(dialog.textContent ?? "").not.toMatch(/Closed\s+[A-Z][a-z]{2}\s+\d+/);
    expect(dialog.textContent ?? "").toContain(`Last updated ${formatDate(job.updatedAt)}`);
    expect(dialog.textContent ?? "").toContain(`Deadline ${formatDate(job.closesAt)}`);
  });

  it("Stress: renders 100 archived jobs, 240-char title, and 50 skill requirements safely", async () => {
    const user = userEvent.setup();
    const longTitle = `Senior Distributed Systems Architect ${"X".repeat(210)}`;
    const fiftyRequirements = Array.from({ length: 50 }, (_, idx) => ({
      id: `req-stress-${idx}`,
      jobId: "job-stress-0",
      skillId: `skill-stress-${idx}`,
      weight: 2,
      minThreshold: 0,
      isPreferred: idx % 2 === 0,
      skill: {
        id: `skill-stress-${idx}`,
        name: `SkillName_${idx}_${"Z".repeat(20)}`,
        category: "Engineering",
        aliases: [],
      },
    }));

    const stressJobs = Array.from({ length: 100 }, (_, idx) =>
      makeArchivedJob({
        id: `job-stress-${idx}`,
        title: idx === 0 ? longTitle : `Archived Role #${idx + 1}`,
        requirements: idx === 0 ? fiftyRequirements : [],
        _count: { applications: 0, requirements: idx === 0 ? 50 : 0 },
      }),
    );

    hooks.useRecruiterJobs.mockReturnValue(
      createQueryMock(
        wrapApiResponse(stressJobs, "OK", {
          page: 1,
          limit: 100,
          total: 100,
          totalPages: 1,
        }),
      ),
    );

    render(<JobArchiveView />);

    const articles = screen.getAllByRole("article");
    expect(articles).toHaveLength(100);
    expect(within(articles[0]!).getByText("+44 more")).toBeInTheDocument();

    const heading = within(articles[0]!).getByRole("heading", { name: longTitle });
    expect(heading).toHaveClass("break-words");

    await user.click(within(articles[0]!).getByRole("button", { name: /view details/i }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Skill Requirements (50)")).toBeInTheDocument();
  });
});

describe("WS-05: Archive-to-Wizard null select control parity & draft hardening", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.sessionStorage.clear();
    clearJobWizardDraft();
    mockNavigation.reset();

    hooks.useMyCompany.mockReturnValue(
      createQueryMock(wrapApiResponse(createMockRecruiterCompany())),
    );
    hooks.usePaymentEntitlements.mockReturnValue(
      createQueryMock(wrapApiResponse(createMockRecruiterEntitlements())),
    );
    hooks.useRecruiterJobs.mockReturnValue(
      createQueryMock(wrapApiResponse(createMockRecruiterJobs())),
    );
    hooks.useRecruiterJobById.mockReturnValue(
      createQueryMock(wrapApiResponse(createMockRecruiterJobs()[0])),
    );
    hooks.useCreateJob.mockReturnValue(createMutationMock());
    hooks.useUpdateJob.mockReturnValue(createMutationMock());
    hooks.useUpdateJobAssessment.mockReturnValue(createMutationMock());
    hooks.useSetJobRequirements.mockReturnValue(createMutationMock());
    hooks.useSearchSkills.mockReturnValue(createQueryMock(wrapApiResponse([])));
    hooks.useAssessmentTemplateById.mockReturnValue(createQueryMock(undefined));
    hooks.useAssessmentTemplates.mockReturnValue(
      createQueryMock(wrapApiResponse([])),
    );
    hooks.useCreateAssessmentTemplate.mockReturnValue(createMutationMock());
    hooks.useUpdateAssessmentTemplate.mockReturnValue(createMutationMock());
    hooks.useAiQuizLimits.mockReturnValue(
      createQueryMock(
        wrapApiResponse({
          subscriptionTier: "FREE",
          isPaidTier: false,
          maxQuestions: 10,
          freeTierMaxQuestions: 10,
          paidTierMaxQuestions: 20,
          defaultMarksPerQuestion: 1,
          defaultTimeLimitSecs: 60,
        }),
      ),
    );
    hooks.useGenerateAiAssessmentQuestions.mockReturnValue(createMutationMock());
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("Functional: cloning null selects shows Unspecified and submits null; changing one select keeps others null; blank wizard keeps defaults", async () => {
    const user = userEvent.setup();
    const createJobMock = createMutationMock();
    hooks.useCreateJob.mockReturnValue(createJobMock);

    // Fresh blank wizard keeps REMOTE / FULL_TIME / MID defaults
    const { unmount } = render(<JobWizardView />);
    expect(screen.getByLabelText("Work Arrangement")).toHaveValue("REMOTE");
    expect(screen.getByLabelText("Job Type")).toHaveValue("FULL_TIME");
    expect(screen.getByLabelText("Experience Level")).toHaveValue("MID");
    unmount();

    // Clone archived job with null metadata selects
    const nullMetaJob = makeArchivedJob({
      workArrangement: null,
      jobType: null,
      experienceLevel: null,
      closesAt: null,
    });
    const clonedDraft = buildJobWizardDraftFromArchivedJob(nullMetaJob);
    saveJobWizardDraft(clonedDraft);

    const { unmount: unmountNull } = render(<JobWizardView />);
    const workSelect = screen.getByLabelText("Work Arrangement") as HTMLSelectElement;
    const typeSelect = screen.getByLabelText("Job Type") as HTMLSelectElement;
    const expSelect = screen.getByLabelText("Experience Level") as HTMLSelectElement;

    expect(workSelect.value).toBe("");
    expect(typeSelect.value).toBe("");
    expect(expSelect.value).toBe("");

    await user.click(screen.getByRole("button", { name: /Save Draft/i }));
    expect(createJobMock.mutate).toHaveBeenCalledTimes(1);
    expect(createJobMock.mutate.mock.calls[0][0]).toMatchObject({
      workArrangement: null,
      jobType: null,
      experienceLevel: null,
    });
    unmountNull();

    // Change only Work Arrangement to HYBRID; others stay null
    createJobMock.mutate.mockClear();
    saveJobWizardDraft(clonedDraft);
    render(<JobWizardView />);
    await user.selectOptions(screen.getByLabelText("Work Arrangement"), "HYBRID");
    await user.click(screen.getByRole("button", { name: /Save Draft/i }));
    expect(createJobMock.mutate).toHaveBeenCalledTimes(1);
    expect(createJobMock.mutate.mock.calls[0][0]).toMatchObject({
      workArrangement: "HYBRID",
      jobType: null,
      experienceLevel: null,
    });
  });

  it("BVA: normalizes enums, rejects/recovers corrupted sessionStorage JSON, invalid skill weights, and non-array skills/requirements", () => {
    const workCases: Array<[unknown, WorkArrangement | ""]> = [
      [null, ""],
      [undefined, ""],
      ["", ""],
      ["REMOTE", "REMOTE"],
      ["HYBRID", "HYBRID"],
      ["ONSITE", "ONSITE"],
      ["remote", "REMOTE"],
      ["Hybrid", "HYBRID"],
      ["INVALID", ""],
      [123, ""],
      [{}, ""],
      [[], ""],
    ];
    for (const [input, expected] of workCases) {
      expect(normalizeDraftWorkArrangement(input)).toBe(expected);
    }

    const typeCases: Array<[unknown, JobType | ""]> = [
      [null, ""],
      ["", ""],
      ["FULL_TIME", "FULL_TIME"],
      ["CONTRACT", "CONTRACT"],
      ["PART_TIME", "PART_TIME"],
      ["INTERNSHIP", "INTERNSHIP"],
      ["full_time", "FULL_TIME"],
      ["FREELANCE", ""],
      [42, ""],
    ];
    for (const [input, expected] of typeCases) {
      expect(normalizeDraftJobType(input)).toBe(expected);
    }

    const expCases: Array<[unknown, ExperienceLevel | ""]> = [
      [null, ""],
      ["", ""],
      ["ENTRY", "ENTRY"],
      ["MID", "MID"],
      ["SENIOR", "SENIOR"],
      ["STAFF", "STAFF"],
      ["senior", "SENIOR"],
      ["SUPER_SENIOR", ""],
      [true, ""],
    ];
    for (const [input, expected] of expCases) {
      expect(normalizeDraftExperienceLevel(input)).toBe(expected);
    }

    // Truncated JSON & non-object garbage return null cleanly
    for (const raw of ["{broken", "123", '"str"', "null", "[]", "{}"]) {
      window.sessionStorage.setItem(WIZARD_DRAFT_STORAGE_KEY, raw);
      expect(() => loadJobWizardDraft()).not.toThrow();
      expect(loadJobWizardDraft()).toBeNull();
    }

    // Corrupted enum strings & out-of-range skill weights normalized safely
    window.sessionStorage.setItem(
      WIZARD_DRAFT_STORAGE_KEY,
      JSON.stringify({
        id: "should-be-stripped",
        title: "Recovered Role",
        description: "Valid description with plenty of characters.",
        workArrangement: "remote",
        jobType: "UNKNOWN_TYPE",
        experienceLevel: "SUPER_SENIOR",
        responsibilities: ["Valid", 123, null],
        closesAt: "",
        skills: [
          { skillId: "s1", name: "NaN Skill", isPreferred: false, weight: null, minimum: -5 },
          { skillId: "s2", name: "Low Skill", isPreferred: true, weight: -1, minimum: 10 },
          { skillId: "s3", name: "High Skill", isPreferred: false, weight: 101, minimum: 150 },
          { skillId: "s4", name: "Inf Skill", isPreferred: false, weight: "Infinity", minimum: 0 },
          { bad: true },
        ],
      }),
    );

    const recovered = loadJobWizardDraft();
    expect(recovered).not.toBeNull();
    expect(recovered && "id" in recovered).toBe(false);
    expect(recovered?.workArrangement).toBe("REMOTE");
    expect(recovered?.jobType).toBe("");
    expect(recovered?.experienceLevel).toBe("");
    expect(recovered?.responsibilities).toEqual(["Valid"]);
    expect(recovered?.skills).toEqual([
      { skillId: "s1", name: "NaN Skill", isPreferred: false, weight: 1, minimum: 0 },
      { skillId: "s2", name: "Low Skill", isPreferred: true, weight: 1, minimum: 10 },
      { skillId: "s3", name: "High Skill", isPreferred: false, weight: 100, minimum: 100 },
      { skillId: "s4", name: "Inf Skill", isPreferred: false, weight: 1, minimum: 0 },
    ]);

    // Non-array skills -> []
    window.sessionStorage.setItem(
      WIZARD_DRAFT_STORAGE_KEY,
      JSON.stringify({
        title: "Null Skills Role",
        description: "Valid description with plenty of characters.",
        skills: null,
      }),
    );
    expect(loadJobWizardDraft()?.skills).toEqual([]);

    // Non-array requirements in buildJobWizardDraftFromArchivedJob -> []
    const badReqJob = makeArchivedJob({
      requirements: "not-an-array" as unknown as JobItem["requirements"],
      closesAt: "2020-01-01T00:00:00.000Z",
    });
    const built = buildJobWizardDraftFromArchivedJob(
      badReqJob,
      new Date("2026-12-29T00:00:00.000Z"),
    );
    expect(built.skills).toEqual([]);
    expect(built.closesAt).toBe("");

    // Weight NaN / Infinity inside archived job requirements clamped safely
    const extremeWeightJob = makeArchivedJob({
      requirements: [
        {
          ...makeArchivedJob().requirements[0]!,
          weight: Number.NaN,
          minThreshold: -10,
        },
        {
          ...makeArchivedJob().requirements[1]!,
          weight: Number.POSITIVE_INFINITY,
          minThreshold: 200,
        },
      ],
    });
    const clampedBuilt = buildJobWizardDraftFromArchivedJob(extremeWeightJob);
    expect(clampedBuilt.skills[0]?.weight).toBe(1);
    expect(clampedBuilt.skills[0]?.minimum).toBe(0);
    expect(clampedBuilt.skills[1]?.weight).toBe(1);
    expect(clampedBuilt.skills[1]?.minimum).toBe(100);
  });

  it("White-Box: deep-frozen archived job is never mutated, id is stripped, status=DRAFT, label htmlFor matches select id, and round-trip is exact", () => {
    const frozenJob = deepFreeze(
      makeArchivedJob({
        workArrangement: null,
        jobType: null,
        experienceLevel: null,
        closesAt: "2020-01-01T00:00:00.000Z",
      }),
    );

    const draft = buildJobWizardDraftFromArchivedJob(
      frozenJob,
      new Date("2026-12-29T00:00:00.000Z"),
    );
    expect("id" in draft).toBe(false);
    expect(draft.status).toBe("DRAFT");
    expect(draft.closesAt).toBe("");

    const { status: _omittedStatus, ...wizardDraft } = draft;
    expect(_omittedStatus).toBe("DRAFT");
    expect(saveJobWizardDraft(wizardDraft)).toBe(true);
    expect(loadJobWizardDraft()).toEqual(wizardDraft);

    render(<JobWizardView />);
    const pairs: Array<[string, string]> = [
      ["Work Arrangement", "job-wizard-work-arrangement"],
      ["Job Type", "job-wizard-job-type"],
      ["Experience Level", "job-wizard-experience-level"],
    ];
    for (const [labelText, expectedId] of pairs) {
      const label = screen.getByText(labelText).closest("label");
      const select = screen.getByLabelText(labelText) as HTMLSelectElement;
      expect(label).toHaveAttribute("for", expectedId);
      expect(select.id).toBe(expectedId);
      expect(select.value).toBe("");
    }
  });

  it("Stress: 1,000-cycle clone -> save -> load round-trip is deterministic and handles QuotaExceededError cleanly", () => {
    const sourceJob = makeArchivedJob({
      workArrangement: null,
      jobType: "CONTRACT",
      experienceLevel: null,
      closesAt: "2028-06-15T12:00:00.000Z",
    });

    const baselineDraft = buildJobWizardDraftFromArchivedJob(
      sourceJob,
      new Date("2026-12-29T00:00:00.000Z"),
    );
    const { status: _baselineStatus, ...expectedWizardDraft } = baselineDraft;
    expect(_baselineStatus).toBe("DRAFT");
    const expectedKeys = Object.keys(expectedWizardDraft).sort();

    for (let i = 0; i < 1000; i += 1) {
      const cloned = buildJobWizardDraftFromArchivedJob(
        sourceJob,
        new Date("2026-12-29T00:00:00.000Z"),
      );
      const { status: _cycleStatus, ...cycleDraft } = cloned;
      expect(_cycleStatus).toBe("DRAFT");
      saveJobWizardDraft(cycleDraft);
      const loaded = loadJobWizardDraft();
      expect(loaded).not.toBeNull();
      expect(Object.keys(loaded!).sort()).toEqual(expectedKeys);
      expect(loaded).toEqual(expectedWizardDraft);
    }

    // Oversized draft (500 skills + 100KB description) hitting QuotaExceededError
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("Quota exceeded", "QuotaExceededError");
    });

    const oversizedDraft = makeValidWizardDraft({
      description: "A".repeat(100_000),
      skills: Array.from({ length: 500 }, (_, idx) => ({
        skillId: `skill-${idx}`,
        name: `Skill ${idx}`,
        isPreferred: false,
        weight: 1,
        minimum: 0,
      })),
    });

    expect(() => saveJobWizardDraft(oversizedDraft)).not.toThrow();
    expect(saveJobWizardDraft(oversizedDraft)).toBe(false);
  });
});
