import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import RecruiterLayout from "@/app/(dashboard)/recruiter/layout";
import JobArchiveView from "@/components/recruiter/JobArchiveView";
import {
  buildAssessmentDraftFromArchivedJob,
  buildJobWizardDraftFromArchivedJob,
  consumeAssessmentTemplateDraft,
} from "@/components/recruiter/jobArchiveTemplate";
import { loadJobWizardDraft } from "@/components/recruiter/jobWizardDraft";
import type { AssessmentTemplateItem, JobItem } from "@/types";
import {
  createMockRecruiterCompany,
  createMockRecruiterDashboard,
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
  usePermanentDeleteJob: vi.fn(),
  useMyCompany: vi.fn(),
  useRecruiterDashboard: vi.fn(),
  useGithubSyncStatus: vi.fn(),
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
    mockNavigation.reset();
    mockNavigation.setPathname("/recruiter/archive");

    hooks.useMyCompany.mockReturnValue(
      createQueryMock(wrapApiResponse(createMockRecruiterCompany())),
    );
    hooks.useRecruiterDashboard.mockReturnValue(
      createQueryMock(wrapApiResponse(createMockRecruiterDashboard())),
    );
    hooks.useGithubSyncStatus.mockReturnValue(createQueryMock(undefined));
    hooks.usePermanentDeleteJob.mockReturnValue(createMutationMock());
    apiMocks.getAssessmentTemplateById.mockResolvedValue(
      wrapApiResponse(makeLinkedTemplate()),
    );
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
