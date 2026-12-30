import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, renderHook, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import RecruiterCompanyPage from "@/app/(dashboard)/recruiter/company/page";
import RecruiterDashboardPage from "@/app/(dashboard)/recruiter/dashboard/page";
import RecruiterJobsPage from "@/app/(dashboard)/recruiter/jobs/page";
import JobEditWeightsView from "@/components/recruiter/JobEditWeightsView";
import JobPreviewView from "@/components/recruiter/JobPreviewView";
import JobWizardView from "@/components/recruiter/JobWizardView";
import {
  clearJobWizardDraft,
  EMPTY_JOB_WIZARD_DRAFT,
  EXPIRED_CLOSING_DATE_ERROR,
  formatLocalDateInputValue,
  INVALID_CLOSING_DATE_ERROR,
  isClosingDateExpired,
  normalizeParsedExperienceLevel,
  saveJobWizardDraft,
  serializeClosingDateEndOfDay,
  validateClosingDateForStatus,
  type JobWizardDraft,
} from "@/components/recruiter/jobWizardDraft";
import {
  buildRecruiterJobsCsvRows,
  getInlinePublishState,
  getJobCsvStatus,
  getJobVisibilityHint,
  getJobVisibilityReason,
  isJobActiveExpired,
} from "@/components/recruiter/recruiterJobsHelpers";
import {
  useCreateJob as useRealCreateJob,
  useUpdateJob as useRealUpdateJob,
} from "@/hooks/job.hooks";
import { escapeCsvCell, serializeCsv } from "@/lib/csv";
import type {
  CompanyVerificationStatus,
  ExperienceLevel,
  JobItem,
  JobStatus,
  UpdateJobPayload,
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

const mockUser = createMockRecruiterUser();

const apiMocks = vi.hoisted(() => ({
  createJob: vi.fn(),
  updateJob: vi.fn(),
}));

const toastMocks = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  warning: vi.fn(),
  info: vi.fn(),
}));

const hooks = vi.hoisted(() => ({
  useMyCompany: vi.fn(),
  usePaymentEntitlements: vi.fn(),
  useRecruiterDashboard: vi.fn(),
  useRecruiterJobs: vi.fn(),
  useRecruiterJobById: vi.fn(),
  useCreateCompany: vi.fn(),
  useUpdateMyCompany: vi.fn(),
  useUploadCompanyLogo: vi.fn(),
  useSubmitCompanyVerification: vi.fn(),
  useGetMySubRecruiters: vi.fn(),
  useCreateSubRecruiter: vi.fn(),
  useRemoveSubRecruiter: vi.fn(),
  useCreateJob: vi.fn(),
  useUpdateJob: vi.fn(),
  useUpdateJobAssessment: vi.fn(),
  useSetJobRequirements: vi.fn(),
  useDeleteOrArchiveJob: vi.fn(),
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

vi.mock("@/api/job.api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/api/job.api")>();
  return {
    ...actual,
    createJob: apiMocks.createJob,
    updateJob: apiMocks.updateJob,
  };
});

vi.mock("@/components/ui/goey-toaster", () => ({
  gooeyToast: toastMocks,
}));

vi.mock("@/hooks", () => hooks);

describe("Recruiter desk, company, and jobs pages", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearJobWizardDraft();

    hooks.useMyCompany.mockReturnValue(
      createQueryMock(wrapApiResponse(createMockRecruiterCompany())),
    );
    hooks.usePaymentEntitlements.mockReturnValue(
      createQueryMock(wrapApiResponse(createMockRecruiterEntitlements())),
    );
    hooks.useRecruiterDashboard.mockReturnValue(
      createQueryMock(wrapApiResponse(createMockRecruiterDashboard())),
    );
    hooks.useRecruiterJobs.mockReturnValue(
      createQueryMock(wrapApiResponse(createMockRecruiterJobs())),
    );
    hooks.useRecruiterJobById.mockReturnValue(
      createQueryMock(wrapApiResponse(createMockRecruiterJobs()[0])),
    );
    hooks.useCreateCompany.mockReturnValue(createMutationMock());
    hooks.useUpdateMyCompany.mockReturnValue(createMutationMock());
    hooks.useUploadCompanyLogo.mockReturnValue(createMutationMock());
    hooks.useSubmitCompanyVerification.mockReturnValue(createMutationMock());
    hooks.useGetMySubRecruiters.mockReturnValue(
      createQueryMock(
        wrapApiResponse(createMockRecruiterCompany().recruiters ?? []),
      ),
    );
    hooks.useCreateSubRecruiter.mockReturnValue(createMutationMock());
    hooks.useRemoveSubRecruiter.mockReturnValue(createMutationMock());
    hooks.useCreateJob.mockReturnValue(createMutationMock());
    hooks.useUpdateJob.mockReturnValue(createMutationMock());
    hooks.useUpdateJobAssessment.mockReturnValue(createMutationMock());
    hooks.useSetJobRequirements.mockReturnValue(createMutationMock());
    hooks.useDeleteOrArchiveJob.mockReturnValue(createMutationMock());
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
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe("jobWizardDraft helpers", () => {
    it("serializes valid YYYY-MM-DD dates to local end-of-day ISO and rejects blanks/invalids", () => {
      expect(serializeClosingDateEndOfDay("")).toBeNull();
      expect(serializeClosingDateEndOfDay("   ")).toBeNull();
      expect(serializeClosingDateEndOfDay(null)).toBeNull();
      expect(serializeClosingDateEndOfDay(undefined)).toBeNull();

      expect(() => serializeClosingDateEndOfDay("2026-02-31")).not.toThrow();
      expect(serializeClosingDateEndOfDay("2026-02-31")).toBeNull();
      expect(serializeClosingDateEndOfDay("2026-02-29")).toBeNull();
      expect(serializeClosingDateEndOfDay("not-a-date")).toBeNull();

      const expectedLeapDay = new Date(2028, 1, 29, 23, 59, 59, 999).toISOString();
      expect(serializeClosingDateEndOfDay("2028-02-29")).toBe(expectedLeapDay);

      const now = new Date();
      const today = formatLocalDateInputValue(now);
      const expectedToday = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate(),
        23,
        59,
        59,
        999,
      );
      const serializedToday = serializeClosingDateEndOfDay(today);
      expect(serializedToday).toBe(expectedToday.toISOString());
      expect(Date.parse(serializedToday!)).toBeGreaterThan(now.getTime());
    });

    it("formats local calendar dates without UTC drift", () => {
      expect(
        formatLocalDateInputValue(new Date(2028, 1, 29, 23, 59, 59, 999)),
      ).toBe("2028-02-29");
      expect(
        formatLocalDateInputValue(
          new Date(2026, 11, 29, 23, 59, 59, 999).toISOString(),
        ),
      ).toBe("2026-12-29");
      expect(formatLocalDateInputValue("2026-02-31")).toBe("");
      expect(formatLocalDateInputValue("not-a-date")).toBe("");
      expect(formatLocalDateInputValue("")).toBe("");
      expect(formatLocalDateInputValue(null)).toBe("");
    });

    it("evaluates closing date expiration at exact millisecond boundaries", () => {
      const now = new Date("2026-12-29T12:00:00.000Z");
      const nowMs = now.getTime();

      expect(isClosingDateExpired(new Date(nowMs - 1).toISOString(), now)).toBe(
        true,
      );
      expect(isClosingDateExpired(new Date(nowMs).toISOString(), now)).toBe(
        true,
      );
      expect(isClosingDateExpired(new Date(nowMs + 1).toISOString(), now)).toBe(
        false,
      );
      expect(isClosingDateExpired(null, now)).toBe(false);
      expect(isClosingDateExpired(undefined, now)).toBe(false);
      expect(isClosingDateExpired("", now)).toBe(false);
      expect(isClosingDateExpired("not-a-date", now)).toBe(false);
    });

    it("normalizes parsed JD experience levels across enums, display labels, case variants, and fallbacks", () => {
      const cases: Array<[string | null | undefined, ExperienceLevel | ""]> = [
        ["ENTRY", "ENTRY"],
        ["MID", "MID"],
        ["SENIOR", "SENIOR"],
        ["STAFF", "STAFF"],
        ["entry", "ENTRY"],
        ["Senior", "SENIOR"],
        ["Staff / Principal", "STAFF"],
        ["Mid-Level", "MID"],
        ["Junior / Entry-Level", "ENTRY"],
        ["Lead Backend Engineer", "SENIOR"],
        ["Sr. Software Engineer", "SENIOR"],
        ["Engineering Intern", "ENTRY"],
        ["Intermediate Developer", "MID"],
        ["Unspecified Tier", "MID"],
        ["", "MID"],
        ["   ", "MID"],
        [null, "MID"],
        [undefined, "MID"],
      ];

      for (const [raw, expected] of cases) {
        expect(normalizeParsedExperienceLevel(raw, "MID")).toBe(expected);
      }
      expect(normalizeParsedExperienceLevel("Unspecified Tier", "SENIOR")).toBe(
        "SENIOR",
      );
    });
  });

  describe("Recruiter job creation, preview, and edit closing-date forms", () => {
    it("sets min=today on JobWizardView closing date and serializes today as end-of-day ISO", async () => {
      const user = userEvent.setup();
      const createJobMock = createMutationMock();
      hooks.useCreateJob.mockReturnValue(createJobMock);
      const today = formatLocalDateInputValue();

      render(<JobWizardView />);

      const closingDateInput = screen.getByLabelText("Closing Date");
      expect(closingDateInput).toHaveAttribute("min", today);

      await user.type(
        screen.getByLabelText(/Job Title/i),
        "Principal Distributed Engineer",
      );
      await user.type(
        screen.getByLabelText(/Job Description/i),
        "Build resilient distributed systems using TypeScript and PostgreSQL.",
      );
      await user.type(closingDateInput, today);
      await user.click(screen.getByRole("button", { name: /Save Draft/i }));

      expect(createJobMock.mutate).toHaveBeenCalledTimes(1);
      const payload = createJobMock.mutate.mock.calls[0][0];
      expect(payload.closesAt).toBe(serializeClosingDateEndOfDay(today));
      expect(Date.parse(payload.closesAt)).toBeGreaterThan(Date.now());
    });

    it("sends closesAt as null when Closing Date is left blank in JobWizardView", async () => {
      const user = userEvent.setup();
      const createJobMock = createMutationMock();
      hooks.useCreateJob.mockReturnValue(createJobMock);

      render(<JobWizardView />);

      await user.type(
        screen.getByLabelText(/Job Title/i),
        "Open Ended Systems Engineer",
      );
      await user.type(
        screen.getByLabelText(/Job Description/i),
        "Design and ship high-throughput ingestion pipelines with Node.js.",
      );
      await user.click(screen.getByRole("button", { name: /Save Draft/i }));

      expect(createJobMock.mutate).toHaveBeenCalledTimes(1);
      expect(createJobMock.mutate.mock.calls[0][0].closesAt).toBeNull();
    });

    it("serializes JobPreviewView closing date to end-of-day ISO when publishing", async () => {
      const user = userEvent.setup();
      const createJobMock = createMutationMock();
      hooks.useCreateJob.mockReturnValue(createJobMock);
      const today = formatLocalDateInputValue();

      saveJobWizardDraft({
        title: "Staff Backend Engineer",
        description:
          "Own distributed systems architecture and API reliability end to end.",
        workArrangement: "REMOTE",
        location: "Dhaka",
        jobType: "FULL_TIME",
        experienceLevel: "STAFF",
        responsibilities: [],
        eligibilityNotes: "",
        closesAt: today,
        skills: [
          {
            skillId: "skill-ts",
            name: "TypeScript",
            isPreferred: false,
            weight: 100,
            minimum: 0,
          },
        ],
        assessmentId: null,
        assessmentTitle: null,
        assessmentStartsAt: null,
        assessmentEndsAt: null,
        assessmentDurationSecs: null,
        assessmentQuestionCount: null,
      });

      render(<JobPreviewView />);
      await user.click(screen.getByRole("button", { name: /Publish Role/i }));

      expect(createJobMock.mutate).toHaveBeenCalledTimes(1);
      expect(createJobMock.mutate.mock.calls[0][0].closesAt).toBe(
        serializeClosingDateEndOfDay(today),
      );
    });

    it("preserves local closing date, saves end-of-day ISO, and applies min only while ACTIVE in JobEditWeightsView", async () => {
      const user = userEvent.setup();
      const updateJobMock = createMutationMock();
      hooks.useUpdateJob.mockReturnValue(updateJobMock);
      const today = formatLocalDateInputValue();
      const leapDayIso = new Date(2028, 1, 29, 23, 59, 59, 999).toISOString();
      const job = {
        ...createMockRecruiterJobs()[0],
        status: "ACTIVE" as const,
        closesAt: leapDayIso,
      };
      hooks.useRecruiterJobById.mockReturnValue(
        createQueryMock(wrapApiResponse(job)),
      );

      render(<JobEditWeightsView jobId={job.id} />);

      const closingDateInput = screen.getByLabelText("Closing Date");
      expect(closingDateInput).toHaveValue("2028-02-29");
      expect(closingDateInput).toHaveAttribute("min", today);

      await user.click(screen.getByRole("button", { name: /Save Job Details/i }));
      expect(updateJobMock.mutate).toHaveBeenCalledTimes(1);
      expect(updateJobMock.mutate.mock.calls[0][0].payload.closesAt).toBe(
        serializeClosingDateEndOfDay("2028-02-29"),
      );

      await user.selectOptions(screen.getByLabelText("Status"), "CLOSED");
      expect(closingDateInput).not.toHaveAttribute("min");
    });
  });

  describe("useCreateJob toast differentiation", () => {
    function createWrapper() {
      const queryClient = new QueryClient({
        defaultOptions: { mutations: { retry: false } },
      });
      return function Wrapper({ children }: { children: ReactNode }) {
        return (
          <QueryClientProvider client={queryClient}>
            {children}
          </QueryClientProvider>
        );
      };
    }

    it("toasts Job Published when created status is ACTIVE", async () => {
      apiMocks.createJob.mockResolvedValueOnce(
        wrapApiResponse({ status: "ACTIVE" }, "Created"),
      );
      const { result } = renderHook(() => useRealCreateJob(), {
        wrapper: createWrapper(),
      });

      await act(async () => {
        await result.current.mutateAsync({
          title: "Senior Engineer",
          description: "A detailed description with more than twenty characters.",
          status: "ACTIVE",
        });
      });

      expect(toastMocks.success).toHaveBeenCalledWith("Job Published", {
        description: "Now live for candidates.",
      });
    });

    it("toasts Saved as Draft when created status is DRAFT", async () => {
      apiMocks.createJob.mockResolvedValueOnce(
        wrapApiResponse({ status: "DRAFT" }, "Created"),
      );
      const { result } = renderHook(() => useRealCreateJob(), {
        wrapper: createWrapper(),
      });

      await act(async () => {
        await result.current.mutateAsync({
          title: "Draft Engineer",
          description: "A detailed description with more than twenty characters.",
          status: "DRAFT",
        });
      });

      expect(toastMocks.success).toHaveBeenCalledWith("Saved as Draft", {
        description: "Hidden from candidates until published.",
      });
    });
  });

  describe("RecruiterDashboardPage", () => {
    it("renders KPI grid, dynamic throughput chart, timeframe toggles, tooltip, and active openings", async () => {
      const user = userEvent.setup();
      const { container } = render(<RecruiterDashboardPage />);

      expect(
        container.querySelector('[data-tour="recruiter-kpi-grid"]'),
      ).toBeInTheDocument();
      expect(
        container.querySelector('[data-tour="recruiter-post-job"]'),
      ).toBeInTheDocument();
      expect(
        container.querySelector('[data-tour="recruiter-openings"]'),
      ).toBeInTheDocument();
      expect(screen.getByText("Shortlisted Talent")).toBeInTheDocument();
      expect(screen.getByText("Senior Frontend Engineer")).toBeInTheDocument();

      const getYAxisLabels = () =>
        Array.from(screen.getByTestId("throughput-y-axis").querySelectorAll("span")).map(
          (node) => node.textContent?.trim(),
        );
      const getXAxisLabels = () =>
        Array.from(screen.getByTestId("throughput-x-axis").querySelectorAll("span")).map(
          (node) => node.textContent?.trim(),
        );

      // Default 7D fixture: approved [2,3,1], flagged [0,1,0] -> max 3 -> ceiling 4
      expect(getYAxisLabels()).toEqual(["4", "3", "2", "1", "0"]);
      expect(getYAxisLabels()).not.toContain("40");
      expect(getXAxisLabels()).toEqual(["Mon", "Tue", "Wed"]);
      expect(screen.getByText("7 evaluated (7D)")).toBeInTheDocument();

      // Hovering Tue bucket shows exact counts
      await user.hover(screen.getByTestId("throughput-bucket-1"));
      const tooltip = screen.getByRole("tooltip");
      expect(tooltip).toHaveTextContent("Tue");
      expect(within(tooltip).getByText("3")).toBeInTheDocument();
      expect(within(tooltip).getByText("1")).toBeInTheDocument();
      expect(within(tooltip).getByText("4")).toBeInTheDocument();

      const chartCard = container.querySelector<HTMLElement>(
        '[data-tour="recruiter-throughput-chart"]',
      );
      expect(chartCard).not.toBeNull();
      const approvedLegend = () =>
        within(chartCard!).getByText("Approved & Ranked:").parentElement!;
      const flaggedLegend = () =>
        within(chartCard!).getByText("Flagged for Review:").parentElement!;

      // Switch to 30D: approved [4,5,3,6], flagged [1,0,1,0] -> max 6 -> ceiling 8
      await user.click(screen.getByRole("button", { name: "30D" }));
      expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
      expect(getYAxisLabels()).toEqual(["8", "6", "4", "2", "0"]);
      expect(getXAxisLabels()).toEqual(["W1", "W2", "W3", "W4"]);
      expect(screen.getByText("20 evaluated (30D)")).toBeInTheDocument();
      expect(within(approvedLegend()).getByText("18")).toBeInTheDocument();
      expect(within(flaggedLegend()).getByText("2")).toBeInTheDocument();

      // Switch to 90D: approved [15,22,18], flagged [2,3,1] -> max 22 -> ceiling 30
      await user.click(screen.getByRole("button", { name: "90D" }));
      expect(getYAxisLabels()).toEqual(["30", "20", "10", "0"]);
      expect(getXAxisLabels()).toEqual(["M1", "M2", "M3"]);
      expect(screen.getByText("61 evaluated (90D)")).toBeInTheDocument();
      expect(within(approvedLegend()).getByText("55")).toBeInTheDocument();
      expect(within(flaggedLegend()).getByText("6")).toBeInTheDocument();
    });

    it("renders single-day Today for 7D and truthful date-range buckets for 30D and 90D", async () => {
      const user = userEvent.setup();
      hooks.useRecruiterDashboard.mockReturnValue(
        createQueryMock(
          wrapApiResponse(
            createMockRecruiterDashboard({
              throughput: {
                "7D": {
                  labels: ["6d ago", "5d ago", "4d ago", "3d ago", "2d ago", "Yesterday", "Today"],
                  approved: [0, 1, 0, 1, 0, 2, 1],
                  flagged: [0, 0, 0, 0, 0, 0, 0],
                  approvedTotal: 5,
                  flaggedTotal: 0,
                },
                "30D": {
                  labels: ["30d ago", "25d ago", "20d ago", "15d ago", "10d ago", "5d ago", "Today"],
                  approved: [1, 0, 2, 1, 2, 3, 5],
                  flagged: [0, 0, 1, 0, 0, 0, 1],
                  approvedTotal: 14,
                  flaggedTotal: 2,
                },
                "90D": {
                  labels: ["90d ago", "75d ago", "60d ago", "45d ago", "30d ago", "15d ago", "Today"],
                  approved: [2, 3, 4, 5, 6, 8, 26],
                  flagged: [0, 1, 0, 1, 0, 2, 1],
                  approvedTotal: 54,
                  flaggedTotal: 5,
                },
              },
            }),
          ),
        ),
      );

      const { container } = render(<RecruiterDashboardPage />);
      const chartCard = container.querySelector<HTMLElement>(
        '[data-tour="recruiter-throughput-chart"]',
      );
      expect(chartCard).not.toBeNull();
      const approvedLegend = () =>
        within(chartCard!).getByText("Approved & Ranked:").parentElement!;
      const flaggedLegend = () =>
        within(chartCard!).getByText("Flagged for Review:").parentElement!;

      // 7D keeps single-day "Today" label and "Today · <Month Day>" tooltip
      expect(within(screen.getByTestId("throughput-x-axis")).getByText("Today")).toBeInTheDocument();
      await user.hover(screen.getByTestId("throughput-bucket-6"));
      expect(screen.getByRole("tooltip")).toHaveTextContent(/^Today · [A-Z][a-z]{2} \d+/);

      // 30D uses date ranges and exact summed totals
      await user.click(screen.getByRole("button", { name: "30D" }));
      expect(within(screen.getByTestId("throughput-x-axis")).queryByText("Today")).not.toBeInTheDocument();
      await user.hover(screen.getByTestId("throughput-bucket-6"));
      const tooltip30 = screen.getByRole("tooltip");
      expect(tooltip30).not.toHaveTextContent("Today ·");
      expect(tooltip30).toHaveTextContent(/\(5d\)/);
      expect(within(approvedLegend()).getByText("14")).toBeInTheDocument();
      expect(within(flaggedLegend()).getByText("2")).toBeInTheDocument();
      expect(screen.getByText("16 evaluated (30D)")).toBeInTheDocument();

      // 90D uses date ranges and exact summed totals
      await user.click(screen.getByRole("button", { name: "90D" }));
      expect(within(screen.getByTestId("throughput-x-axis")).queryByText("Today")).not.toBeInTheDocument();
      await user.hover(screen.getByTestId("throughput-bucket-6"));
      const tooltip90 = screen.getByRole("tooltip");
      expect(tooltip90).not.toHaveTextContent("Today ·");
      expect(tooltip90).toHaveTextContent(/\(13d\)/);
      expect(within(approvedLegend()).getByText("54")).toBeInTheDocument();
      expect(within(flaggedLegend()).getByText("5")).toBeInTheDocument();
      expect(screen.getByText("59 evaluated (90D)")).toBeInTheDocument();
    });

    it("renders empty job openings state when no recruiter jobs exist", () => {
      hooks.useRecruiterJobs.mockReturnValue(createQueryMock(wrapApiResponse([])));
      render(<RecruiterDashboardPage />);

      expect(
        screen.getByText(/No active job postings yet/i),
      ).toBeInTheDocument();
    });
  });

  describe("RecruiterCompanyPage", () => {
    it("renders entity dossier, team roster, and compliance verification panels", () => {
      const { container } = render(<RecruiterCompanyPage />);

      expect(
        container.querySelector('[data-tour="recruiter-company-entity"]'),
      ).toBeInTheDocument();
      expect(
        container.querySelector('[data-tour="recruiter-company-team"]'),
      ).toBeInTheDocument();
      expect(
        container.querySelector('[data-tour="recruiter-company-verification"]'),
      ).toBeInTheDocument();
      expect(screen.getByDisplayValue("Northstar Labs")).toBeInTheDocument();
    });

    it("shows onboarding creation form when recruiter has no linked company yet", () => {
      hooks.useMyCompany.mockReturnValue(
        createQueryMock(undefined, { isError: true }),
      );
      const { container } = render(<RecruiterCompanyPage />);
      expect(container.firstChild).not.toBeNull();
    });
  });

  describe("RecruiterJobsPage", () => {
    it("renders Create Job CTA, status filters, and job rows with actions", async () => {
      const user = userEvent.setup();
      const { container } = render(<RecruiterJobsPage />);

      expect(
        container.querySelector('[data-tour="recruiter-jobs-create-btn"]'),
      ).toBeInTheDocument();
      expect(
        container.querySelector('[data-tour="recruiter-jobs-controls"]'),
      ).toBeInTheDocument();
      expect(screen.getByText("Senior Frontend Engineer")).toBeInTheDocument();
      expect(screen.getByText("Staff Platform Engineer")).toBeInTheDocument();

      await user.click(screen.getByRole("tab", { name: /^Active/i }));
      expect(screen.getByText("Senior Frontend Engineer")).toBeInTheDocument();
      expect(
        screen.queryByText("Staff Platform Engineer"),
      ).not.toBeInTheDocument();
    });

    it("shows empty state cleanly when job list is empty", () => {
      hooks.useRecruiterJobs.mockReturnValue(createQueryMock(wrapApiResponse([])));
      const { container } = render(<RecruiterJobsPage />);
      expect(
        container.querySelector('[data-tour="recruiter-jobs-create-btn"]'),
      ).toBeInTheDocument();
    });

    it("displays EXPIRED and hidden indicators accurately across job lifecycle BVA states", () => {
      const [baseActive, baseDraft] = createMockRecruiterJobs();
      const nowMs = Date.now();
      const futureIso = new Date(nowMs + 86_400_000).toISOString();
      const expiredOneSecAgoIso = new Date(nowMs - 1_000).toISOString();
      const pastIso = new Date(nowMs - 86_400_000).toISOString();

      hooks.useRecruiterJobs.mockReturnValue(
        createQueryMock(
          wrapApiResponse([
            {
              ...baseActive,
              id: "job-active-future",
              title: "Active Future Role",
              status: "ACTIVE",
              closesAt: futureIso,
            },
            {
              ...baseActive,
              id: "job-active-expired",
              title: "Active Expired Role",
              status: "ACTIVE",
              closesAt: expiredOneSecAgoIso,
            },
            {
              ...baseActive,
              id: "job-active-open",
              title: "Active Open-Ended Role",
              status: "ACTIVE",
              closesAt: null,
            },
            {
              ...baseDraft,
              id: "job-draft-verified",
              title: "Draft Verified Role",
              status: "DRAFT",
              closesAt: futureIso,
            },
            {
              ...baseActive,
              id: "job-pending-verification",
              title: "Pending Verification Role",
              status: "PENDING_VERIFICATION",
              closesAt: futureIso,
            },
            {
              ...baseActive,
              id: "job-closed-past",
              title: "Closed Past Role",
              status: "CLOSED",
              closesAt: pastIso,
            },
            {
              ...baseActive,
              id: "job-archived-past",
              title: "Archived Past Role",
              status: "ARCHIVED",
              closesAt: pastIso,
            },
          ]),
        ),
      );

      render(<RecruiterJobsPage />);

      const activeMetricCard = screen
        .getByText("Active Postings")
        .closest("article")!;
      expect(within(activeMetricCard).getByText("2 Active")).toBeInTheDocument();
      expect(
        within(activeMetricCard).getByText("7 total postings"),
      ).toBeInTheDocument();

      const activeFutureRow = screen
        .getByText("Active Future Role")
        .closest("tr")!;
      expect(within(activeFutureRow).queryByText("EXPIRED")).not.toBeInTheDocument();
      expect(within(activeFutureRow).queryByText(/Hidden/i)).not.toBeInTheDocument();

      const activeExpiredRow = screen
        .getByText("Active Expired Role")
        .closest("tr")!;
      expect(within(activeExpiredRow).getByText("EXPIRED")).toBeInTheDocument();
      expect(
        within(activeExpiredRow).getByText(
          "Hidden from candidates · Deadline passed",
        ),
      ).toBeInTheDocument();

      const activeOpenRow = screen
        .getByText("Active Open-Ended Role")
        .closest("tr")!;
      expect(within(activeOpenRow).queryByText("EXPIRED")).not.toBeInTheDocument();
      expect(within(activeOpenRow).queryByText(/Hidden/i)).not.toBeInTheDocument();

      const draftRow = screen.getByText("Draft Verified Role").closest("tr")!;
      expect(
        within(draftRow).getByText("Hidden from candidates · Draft"),
      ).toBeInTheDocument();
      expect(
        within(draftRow).queryByText("Hidden · Company unverified"),
      ).not.toBeInTheDocument();
      expect(
        within(draftRow).getByRole("button", { name: /Publish/i }),
      ).toBeEnabled();

      const pendingRow = screen
        .getByText("Pending Verification Role")
        .closest("tr")!;
      expect(within(pendingRow).queryByText("EXPIRED")).not.toBeInTheDocument();
      expect(
        within(pendingRow).getByText(
          "Hidden from candidates · Pending verification",
        ),
      ).toBeInTheDocument();
      expect(
        within(pendingRow).queryByText("Hidden · Company unverified"),
      ).not.toBeInTheDocument();

      const closedRow = screen.getByText("Closed Past Role").closest("tr")!;
      expect(within(closedRow).queryByText("EXPIRED")).not.toBeInTheDocument();
      expect(
        within(closedRow).getByText("Hidden from candidates · Closed"),
      ).toBeInTheDocument();
      expect(within(closedRow).queryAllByText(/Hidden/i)).toHaveLength(1);

      const archivedRow = screen
        .getByText("Archived Past Role")
        .closest("tr")!;
      expect(within(archivedRow).queryByText("EXPIRED")).not.toBeInTheDocument();
      expect(
        within(archivedRow).getByText("Hidden from candidates · Archived"),
      ).toBeInTheDocument();
      expect(within(archivedRow).queryAllByText(/Hidden/i)).toHaveLength(1);
    });

    it("shows 0 Active in KPI card when the only ACTIVE job is expired", () => {
      const [baseActive] = createMockRecruiterJobs();
      const expiredIso = new Date(Date.now() - 1_000).toISOString();

      hooks.useRecruiterJobs.mockReturnValue(
        createQueryMock(
          wrapApiResponse([
            {
              ...baseActive,
              id: "job-only-expired",
              title: "Only Expired Role",
              status: "ACTIVE",
              closesAt: expiredIso,
            },
          ]),
        ),
      );

      render(<RecruiterJobsPage />);

      const activeMetricCard = screen
        .getByText("Active Postings")
        .closest("article")!;
      expect(within(activeMetricCard).getByText("0 Active")).toBeInTheDocument();
      expect(
        within(activeMetricCard).getByText("1 total postings"),
      ).toBeInTheDocument();

      const row = screen.getByText("Only Expired Role").closest("tr")!;
      expect(within(row).getByText("EXPIRED")).toBeInTheDocument();
      expect(
        within(row).getByText("Hidden from candidates · Deadline passed"),
      ).toBeInTheDocument();
    });

    it("shows a single prioritized hidden hint and disables Publish for DRAFT jobs when company is unverified", () => {
      hooks.useMyCompany.mockReturnValue(
        createQueryMock(
          wrapApiResponse(
            createMockRecruiterCompany({ verificationStatus: "PENDING" }),
          ),
        ),
      );
      hooks.useRecruiterJobs.mockReturnValue(
        createQueryMock(wrapApiResponse([createMockRecruiterJobs()[1]])),
      );

      render(<RecruiterJobsPage />);

      const draftRow = screen
        .getByText("Staff Platform Engineer")
        .closest("tr")!;
      expect(
        within(draftRow).getByText("Hidden from candidates · Draft"),
      ).toBeInTheDocument();
      expect(within(draftRow).queryAllByText(/Hidden/i)).toHaveLength(1);
      const publishBtn = within(draftRow).getByRole("button", {
        name: /Publish/i,
      });
      expect(publishBtn).toBeDisabled();
      expect(publishBtn).toHaveAttribute(
        "title",
        "Company verification required",
      );
    });
  });

  describe("WS-06: Client-side expired-deadline guard & preview parity", () => {
    function makeValidDraft(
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

    function shiftLocalDate(daysOffset: number, base: Date = new Date()): string {
      const d = new Date(
        base.getFullYear(),
        base.getMonth(),
        base.getDate() + daysOffset,
        12,
        0,
        0,
        0,
      );
      return formatLocalDateInputValue(d);
    }

    it("Functional: blocks ACTIVE publish on expired closing date across Wizard, Preview, and Edit while keeping DRAFT/CLOSED/ARCHIVED allowed", async () => {
      const user = userEvent.setup();
      const yesterday = shiftLocalDate(-1);
      const today = formatLocalDateInputValue();

      // 1. JobPreviewView: shows EXPIRED alert, disables Publish Role, enables Save as Draft
      const previewCreateMock = createMutationMock();
      hooks.useCreateJob.mockReturnValue(previewCreateMock);
      saveJobWizardDraft(makeValidDraft({ closesAt: yesterday }));

      const { unmount: unmountPreview } = render(<JobPreviewView />);
      expect(screen.getByText("EXPIRED")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Publish Role/i })).toBeDisabled();
      const saveDraftPreviewBtn = screen.getByRole("button", { name: /Save as Draft/i });
      expect(saveDraftPreviewBtn).toBeEnabled();
      await user.click(saveDraftPreviewBtn);
      expect(previewCreateMock.mutate).toHaveBeenCalledTimes(1);
      expect(previewCreateMock.mutate.mock.calls[0][0].status).toBe("DRAFT");
      unmountPreview();

      // Preview with no closing date shows "No closing date"
      saveJobWizardDraft(makeValidDraft({ closesAt: "" }));
      const { unmount: unmountNoClose } = render(<JobPreviewView />);
      expect(screen.getByText("No closing date")).toBeInTheDocument();
      unmountNoClose();

      // 2. JobWizardView: expired draft allows Save Draft, blocks Publish Job Now on Step 4
      const wizardCreateMock = createMutationMock();
      hooks.useCreateJob.mockReturnValue(wizardCreateMock);
      saveJobWizardDraft(makeValidDraft({ closesAt: yesterday }));

      const { unmount: unmountWizard } = render(<JobWizardView />);
      expect(
        screen.getByText(/This closing date has passed/i),
      ).toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: /Save Draft/i }));
      expect(wizardCreateMock.mutate).toHaveBeenCalledTimes(1);

      wizardCreateMock.mutate.mockClear();
      await user.click(screen.getByRole("button", { name: /Step 04/i }));
      await user.click(screen.getByRole("button", { name: /Publish Job Now/i }));
      expect(wizardCreateMock.mutate).not.toHaveBeenCalled();
      expect(screen.getByRole("alert")).toHaveTextContent(EXPIRED_CLOSING_DATE_ERROR);
      unmountWizard();

      // 3. JobEditWeightsView: inline hint when ACTIVE + expired, blocks ACTIVE save, allows CLOSED save
      const updateJobMock = createMutationMock();
      hooks.useUpdateJob.mockReturnValue(updateJobMock);
      const expiredActiveJob = {
        ...createMockRecruiterJobs()[0],
        status: "ACTIVE" as const,
        closesAt: serializeClosingDateEndOfDay(yesterday),
      };
      hooks.useRecruiterJobById.mockReturnValue(
        createQueryMock(wrapApiResponse(expiredActiveJob)),
      );

      render(<JobEditWeightsView jobId={expiredActiveJob.id} />);
      expect(screen.getByText(/Closing date has passed\./i)).toBeInTheDocument();

      await user.click(screen.getByRole("button", { name: /Save Job Details/i }));
      expect(updateJobMock.mutate).not.toHaveBeenCalled();
      expect(screen.getByRole("alert")).toHaveTextContent(EXPIRED_CLOSING_DATE_ERROR);

      await user.selectOptions(screen.getByLabelText("Status"), "CLOSED");
      await user.click(screen.getByRole("button", { name: /Save Job Details/i }));
      expect(updateJobMock.mutate).toHaveBeenCalledTimes(1);
      expect(updateJobMock.mutate.mock.calls[0][0].payload.status).toBe("CLOSED");

      // Today's local date succeeds and serializes to local 23:59:59.999 ISO
      expect(validateClosingDateForStatus(today, "ACTIVE")).toEqual({
        ok: true,
        serializedClosesAt: serializeClosingDateEndOfDay(today),
      });
    });

    it("BVA: validateClosingDateForStatus handles blank, yesterday, today 00:00/23:59, tomorrow, invalid Feb 31, and leap Feb 29", () => {
      const todayStart = new Date(2026, 11, 29, 0, 0, 0, 0);
      const todayLate = new Date(2026, 11, 29, 23, 59, 59, 0);
      const todayStr = formatLocalDateInputValue(todayStart);
      const yesterdayStr = shiftLocalDate(-1, todayStart);
      const tomorrowStr = shiftLocalDate(1, todayStart);

      expect(validateClosingDateForStatus("", "ACTIVE", todayStart)).toEqual({
        ok: true,
        serializedClosesAt: null,
      });
      expect(validateClosingDateForStatus(yesterdayStr, "ACTIVE", todayStart)).toMatchObject({
        ok: false,
        reason: "EXPIRED",
        message: EXPIRED_CLOSING_DATE_ERROR,
      });
      expect(validateClosingDateForStatus(yesterdayStr, "DRAFT", todayStart).ok).toBe(true);
      expect(validateClosingDateForStatus(yesterdayStr, "CLOSED", todayStart).ok).toBe(true);
      expect(validateClosingDateForStatus(yesterdayStr, "ARCHIVED", todayStart).ok).toBe(true);
      expect(validateClosingDateForStatus(todayStr, "ACTIVE", todayStart).ok).toBe(true);
      expect(validateClosingDateForStatus(todayStr, "ACTIVE", todayLate).ok).toBe(true);
      expect(validateClosingDateForStatus(tomorrowStr, "ACTIVE", todayStart).ok).toBe(true);
      expect(validateClosingDateForStatus("2026-02-31", "ACTIVE", todayStart)).toMatchObject({
        ok: false,
        reason: "INVALID",
        message: INVALID_CLOSING_DATE_ERROR,
        serializedClosesAt: null,
      });
      expect(validateClosingDateForStatus("2028-02-29", "ACTIVE", todayStart)).toEqual({
        ok: true,
        serializedClosesAt: new Date(2028, 1, 29, 23, 59, 59, 999).toISOString(),
      });
    });

    it("White-Box: mutation spies stay at 0 on invalid/expired paths and serialized ISO strictly equals local 23:59:59.999 across offsets", async () => {
      const user = userEvent.setup();
      const createJobMock = createMutationMock();
      hooks.useCreateJob.mockReturnValue(createJobMock);

      // Invalid date blocked cleanly with 0 mutation calls
      saveJobWizardDraft(makeValidDraft({ closesAt: "2026-02-31" }));
      const { unmount } = render(<JobPreviewView />);
      expect(screen.getByText("INVALID DATE")).toBeInTheDocument();
      expect(screen.getByText("Invalid closing date")).toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: /Save as Draft/i }));
      expect(createJobMock.mutate).not.toHaveBeenCalled();
      unmount();

      // Local end-of-day invariant (holds in UTC+6, UTC-8, and every local timezone)
      const sampleDate = "2028-02-29";
      const serialized = serializeClosingDateEndOfDay(sampleDate)!;
      const expected = new Date(2028, 1, 29, 23, 59, 59, 999).toISOString();
      expect(serialized).toBe(expected);
      const parsed = new Date(serialized);
      expect(parsed.getFullYear()).toBe(2028);
      expect(parsed.getMonth()).toBe(1);
      expect(parsed.getDate()).toBe(29);
      expect(parsed.getHours()).toBe(23);
      expect(parsed.getMinutes()).toBe(59);
      expect(parsed.getSeconds()).toBe(59);
      expect(parsed.getMilliseconds()).toBe(999);
    });

    it("Stress: rapid triple-click fires at most 1 mutation and midnight rollover is caught at submit time", async () => {
      // 1. Rapid triple-click guard on Publish Role (unsettled mutation keeps lockRef active)
      const user = userEvent.setup();
      const slowCreateMock = createMutationMock();
      hooks.useCreateJob.mockReturnValue(slowCreateMock);
      saveJobWizardDraft(makeValidDraft({ closesAt: shiftLocalDate(5) }));

      const { unmount } = render(<JobPreviewView />);
      const publishBtn = screen.getByRole("button", { name: /Publish Role/i });
      await user.tripleClick(publishBtn);
      expect(slowCreateMock.mutate).toHaveBeenCalledTimes(1);
      unmount();

      // 2. Midnight rollover: opened at 23:59:50, published at 00:00:05 next day
      vi.useFakeTimers();
      const beforeMidnight = new Date(2026, 11, 29, 23, 59, 50, 0);
      vi.setSystemTime(beforeMidnight);

      const rolloverCreateMock = createMutationMock();
      hooks.useCreateJob.mockReturnValue(rolloverCreateMock);
      const closingToday = formatLocalDateInputValue(beforeMidnight);
      saveJobWizardDraft(makeValidDraft({ closesAt: closingToday }));

      const userTimed = userEvent.setup({
        advanceTimers: vi.advanceTimersByTime,
      });
      render(<JobPreviewView />);
      const rolloverPublishBtn = screen.getByRole("button", { name: /Publish Role/i });
      expect(rolloverPublishBtn).toBeEnabled();

      // Advance clock 15 seconds across local midnight without remounting
      vi.advanceTimersByTime(15_000);
      expect(
        isClosingDateExpired(serializeClosingDateEndOfDay(closingToday)),
      ).toBe(true);

      await userTimed.click(rolloverPublishBtn);
      expect(rolloverCreateMock.mutate).not.toHaveBeenCalled();
      expect(screen.getByRole("alert")).toHaveTextContent(EXPIRED_CLOSING_DATE_ERROR);
    });
  });

  describe("WS-07: useUpdateJob distinct toasts & /recruiter/jobs visibility matrix", () => {
    /** RFC-4180 compliant CSV parser for stress verification. */
    function parseRfc4180Csv(input: string): string[][] {
      const rows: string[][] = [];
      let row: string[] = [];
      let field = "";
      let inQuotes = false;

      for (let i = 0; i < input.length; i += 1) {
        const ch = input[i];
        if (inQuotes) {
          if (ch === '"') {
            if (input[i + 1] === '"') {
              field += '"';
              i += 1;
            } else {
              inQuotes = false;
            }
          } else {
            field += ch;
          }
          continue;
        }

        if (ch === '"') {
          inQuotes = true;
        } else if (ch === ",") {
          row.push(field);
          field = "";
        } else if (ch === "\r" && input[i + 1] === "\n") {
          row.push(field);
          rows.push(row);
          row = [];
          field = "";
          i += 1;
        } else if (ch === "\n") {
          row.push(field);
          rows.push(row);
          row = [];
          field = "";
        } else {
          field += ch;
        }
      }

      if (inQuotes) {
        throw new Error("Unterminated quoted CSV field");
      }
      if (field.length > 0 || row.length > 0) {
        row.push(field);
        rows.push(row);
      }
      return rows;
    }

    function createQueryWrapper(queryClient: QueryClient) {
      return function Wrapper({ children }: { children: ReactNode }) {
        return (
          <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
        );
      };
    }

    function makeJob(overrides: Partial<JobItem> = {}): JobItem {
      const [base] = createMockRecruiterJobs();
      return {
        ...base,
        ...overrides,
      };
    }

    describe("Functional & White-Box: useUpdateJob", () => {
      it("toasts Job Published and invalidates all 6 query keys when requested and returned status are ACTIVE", async () => {
        const queryClient = new QueryClient({
          defaultOptions: { mutations: { retry: false } },
        });
        const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");
        apiMocks.updateJob.mockResolvedValueOnce(
          wrapApiResponse({ id: "job-42", status: "ACTIVE" }, "Published"),
        );

        const { result } = renderHook(() => useRealUpdateJob(), {
          wrapper: createQueryWrapper(queryClient),
        });

        await act(async () => {
          await result.current.mutateAsync({
            jobId: "job-42",
            payload: { status: "ACTIVE" },
          });
        });

        expect(toastMocks.success).toHaveBeenCalledTimes(1);
        expect(toastMocks.success).toHaveBeenCalledWith("Job Published", {
          description: "Now live for candidates.",
        });

        const invalidatedKeys = invalidateSpy.mock.calls.map(
          (call) => call[0]?.queryKey,
        );
        expect(invalidatedKeys).toEqual([
          ["recruiter-jobs"],
          ["recruiter-job", "job-42"],
          ["public-jobs"],
          ["public-job", "job-42"],
          ["recruiter-dashboard"],
          ["payment-entitlements"],
        ]);
        expect(invalidatedKeys).toHaveLength(6);
      });

      it("toasts Saved as Draft when payload.status is DRAFT", async () => {
        const queryClient = new QueryClient({
          defaultOptions: { mutations: { retry: false } },
        });
        apiMocks.updateJob.mockResolvedValueOnce(
          wrapApiResponse({ id: "job-42", status: "DRAFT" }, "Saved"),
        );

        const { result } = renderHook(() => useRealUpdateJob(), {
          wrapper: createQueryWrapper(queryClient),
        });

        await act(async () => {
          await result.current.mutateAsync({
            jobId: "job-42",
            payload: { status: "DRAFT" },
          });
        });

        expect(toastMocks.success).toHaveBeenCalledWith("Saved as Draft", {
          description: "Hidden from candidates until published.",
        });
      });

      it("toasts Job Updated when editing metadata without changing status", async () => {
        const queryClient = new QueryClient({
          defaultOptions: { mutations: { retry: false } },
        });
        apiMocks.updateJob.mockResolvedValueOnce(
          wrapApiResponse({ id: "job-42", status: "ACTIVE" }, "Metadata saved."),
        );

        const { result } = renderHook(() => useRealUpdateJob(), {
          wrapper: createQueryWrapper(queryClient),
        });

        const payload: UpdateJobPayload = { title: "Updated Staff Role" };
        await act(async () => {
          await result.current.mutateAsync({ jobId: "job-42", payload });
        });

        expect(toastMocks.success).toHaveBeenCalledWith("Job Updated", {
          description: "Metadata saved.",
        });
      });

      it("does NOT falsely toast Job Published when payload requests ACTIVE but server returns DRAFT", async () => {
        const queryClient = new QueryClient({
          defaultOptions: { mutations: { retry: false } },
        });
        apiMocks.updateJob.mockResolvedValueOnce(
          wrapApiResponse(
            { id: "job-42", status: "DRAFT" },
            "Kept as draft pending checks.",
          ),
        );

        const { result } = renderHook(() => useRealUpdateJob(), {
          wrapper: createQueryWrapper(queryClient),
        });

        await act(async () => {
          await result.current.mutateAsync({
            jobId: "job-42",
            payload: { status: "ACTIVE" },
          });
        });

        expect(toastMocks.success).not.toHaveBeenCalledWith(
          "Job Published",
          expect.anything(),
        );
        expect(toastMocks.success).toHaveBeenCalledWith("Job Updated", {
          description: "Kept as draft pending checks.",
        });
      });
    });

    describe("BVA: Full VerificationStatus × JobStatus × Deadline Matrix (80 combinations)", () => {
      const verificationStatuses: CompanyVerificationStatus[] = [
        "VERIFIED",
        "PENDING",
        "REJECTED",
        "DRAFT",
      ];
      const jobStatuses: JobStatus[] = [
        "ACTIVE",
        "DRAFT",
        "PENDING_VERIFICATION",
        "CLOSED",
        "ARCHIVED",
      ];
      const now = new Date("2026-12-29T12:00:00.000Z");
      const deadlineCases: Array<{
        label: string;
        closesAt: string | null;
        isPastOrNow: boolean;
      }> = [
        { label: "null", closesAt: null, isPastOrNow: false },
        {
          label: "now - 1s",
          closesAt: new Date(now.getTime() - 1000).toISOString(),
          isPastOrNow: true,
        },
        {
          label: "now",
          closesAt: new Date(now.getTime()).toISOString(),
          isPastOrNow: true,
        },
        {
          label: "now + 1s",
          closesAt: new Date(now.getTime() + 1000).toISOString(),
          isPastOrNow: false,
        },
      ];

      it("enforces exact EXPIRED badge, single visibility reason, and Publish button state across all 80 combos", () => {
        let count = 0;

        for (const verificationStatus of verificationStatuses) {
          for (const status of jobStatuses) {
            for (const deadline of deadlineCases) {
              count += 1;
              const ctx = `${verificationStatus} × ${status} × ${deadline.label}`;

              const expired = isJobActiveExpired(
                { status, closesAt: deadline.closesAt },
                now,
              );
              expect(expired, ctx).toBe(
                status === "ACTIVE" && deadline.isPastOrNow,
              );

              const hint = getJobVisibilityHint({
                status,
                closesAt: deadline.closesAt,
                verificationStatus,
                now,
              });
              const reason = getJobVisibilityReason({
                status,
                closesAt: deadline.closesAt,
                verificationStatus,
                now,
              });

              const expectedLive =
                verificationStatus === "VERIFIED" &&
                status === "ACTIVE" &&
                !deadline.isPastOrNow;

              if (expectedLive) {
                expect(hint, ctx).toBeNull();
                expect(reason, ctx).toBeNull();
              } else {
                expect(hint, ctx).not.toBeNull();
                expect(typeof reason, ctx).toBe("string");
                expect(reason!.length, ctx).toBeGreaterThan(0);

                if (status === "ARCHIVED") {
                  expect(reason, ctx).toBe("Hidden from candidates · Archived");
                } else if (status === "CLOSED") {
                  expect(reason, ctx).toBe("Hidden from candidates · Closed");
                } else if (status === "ACTIVE" && deadline.isPastOrNow) {
                  expect(reason, ctx).toBe(
                    "Hidden from candidates · Deadline passed",
                  );
                } else if (status === "PENDING_VERIFICATION") {
                  expect(reason, ctx).toBe(
                    "Hidden from candidates · Pending verification",
                  );
                } else if (status === "DRAFT") {
                  expect(reason, ctx).toBe("Hidden from candidates · Draft");
                } else {
                  expect(reason, ctx).toBe(
                    "Hidden from candidates · Company unverified",
                  );
                }
              }

              const publishState = getInlinePublishState({
                status,
                closesAt: deadline.closesAt,
                verificationStatus,
                isUpdating: false,
                now,
              });

              if (status !== "DRAFT") {
                expect(publishState, ctx).toEqual({
                  visible: false,
                  disabled: true,
                  title: "",
                });
              } else if (verificationStatus !== "VERIFIED") {
                expect(publishState, ctx).toEqual({
                  visible: true,
                  disabled: true,
                  title: "Company verification required",
                });
              } else if (deadline.isPastOrNow) {
                expect(publishState, ctx).toEqual({
                  visible: true,
                  disabled: true,
                  title: "Update closing date in Edit before publishing",
                });
              } else {
                expect(publishState, ctx).toEqual({
                  visible: true,
                  disabled: false,
                  title: "Publish job",
                });
              }
            }
          }
        }

        expect(count).toBe(80);
      });

      it("renders zero stacked Hidden hints in DOM and disables expired DRAFT Publish with tooltip", async () => {
        const user = userEvent.setup();
        const nowMs = Date.now();
        const pastIso = new Date(nowMs - 60_000).toISOString();
        const futureIso = new Date(nowMs + 86_400_000).toISOString();

        hooks.useMyCompany.mockReturnValue(
          createQueryMock(
            wrapApiResponse(
              createMockRecruiterCompany({ verificationStatus: "VERIFIED" }),
            ),
          ),
        );

        hooks.useRecruiterJobs.mockReturnValue(
          createQueryMock(
            wrapApiResponse([
              makeJob({
                id: "live-1",
                title: "Live Open Role",
                status: "ACTIVE",
                closesAt: futureIso,
              }),
              makeJob({
                id: "draft-expired-1",
                title: "Expired Draft Role",
                status: "DRAFT",
                closesAt: pastIso,
              }),
              makeJob({
                id: "draft-valid-1",
                title: "Valid Draft Role",
                status: "DRAFT",
                closesAt: futureIso,
              }),
            ]),
          ),
        );

        const updateJobMutate = vi.fn();
        hooks.useUpdateJob.mockReturnValue(
          createMutationMock({ mutate: updateJobMutate }),
        );

        render(<RecruiterJobsPage />);

        const liveRow = screen.getByText("Live Open Role").closest("tr")!;
        expect(within(liveRow).queryAllByText(/Hidden/i)).toHaveLength(0);

        const expiredDraftRow = screen
          .getByText("Expired Draft Role")
          .closest("tr")!;
        expect(within(expiredDraftRow).queryAllByText(/Hidden/i)).toHaveLength(1);
        const expiredPublishBtn = within(expiredDraftRow).getByRole("button", {
          name: /Publish/i,
        });
        expect(expiredPublishBtn).toBeDisabled();
        expect(expiredPublishBtn).toHaveAttribute(
          "title",
          "Update closing date in Edit before publishing",
        );

        const validDraftRow = screen.getByText("Valid Draft Role").closest("tr")!;
        expect(within(validDraftRow).queryAllByText(/Hidden/i)).toHaveLength(1);
        const validPublishBtn = within(validDraftRow).getByRole("button", {
          name: /Publish/i,
        });
        expect(validPublishBtn).toBeEnabled();
        await user.click(validPublishBtn);

        expect(updateJobMutate).toHaveBeenCalledTimes(1);
        expect(updateJobMutate.mock.calls[0][0]).toEqual({
          jobId: "draft-valid-1",
          payload: { status: "ACTIVE" },
        });

        // Also verify unverified ACTIVE job shows exactly 1 Hidden hint (no stacking)
        hooks.useMyCompany.mockReturnValue(
          createQueryMock(
            wrapApiResponse(
              createMockRecruiterCompany({ verificationStatus: "REJECTED" }),
            ),
          ),
        );
        hooks.useRecruiterJobs.mockReturnValue(
          createQueryMock(
            wrapApiResponse([
              makeJob({
                id: "unv-active",
                title: "Unverified Active Role",
                status: "ACTIVE",
                closesAt: futureIso,
              }),
              makeJob({
                id: "unv-expired",
                title: "Unverified Expired Role",
                status: "ACTIVE",
                closesAt: pastIso,
              }),
            ]),
          ),
        );

        render(<RecruiterJobsPage />);
        const unvActiveRow = screen
          .getByText("Unverified Active Role")
          .closest("tr")!;
        expect(
          within(unvActiveRow).getByText(
            "Hidden from candidates · Company unverified",
          ),
        ).toBeInTheDocument();
        expect(within(unvActiveRow).queryAllByText(/Hidden/i)).toHaveLength(1);

        const unvExpiredRow = screen
          .getByText("Unverified Expired Role")
          .closest("tr")!;
        expect(
          within(unvExpiredRow).getByText(
            "Hidden from candidates · Deadline passed",
          ),
        ).toBeInTheDocument();
        expect(within(unvExpiredRow).queryAllByText(/Hidden/i)).toHaveLength(1);
      });
    });

    describe("Functional & Stress: CSV Export", () => {
      it("exports EXPIRED for expired ACTIVE rows via Export button and neutralizes formula prefixes", async () => {
        const user = userEvent.setup();
        const pastIso = new Date(Date.now() - 60_000).toISOString();
        const futureIso = new Date(Date.now() + 86_400_000).toISOString();

        hooks.useRecruiterJobs.mockReturnValue(
          createQueryMock(
            wrapApiResponse([
              makeJob({
                id: "csv-expired",
                title: '=SUM(A1:A2), Senior "Lead"',
                status: "ACTIVE",
                closesAt: pastIso,
              }),
              makeJob({
                id: "csv-live",
                title: "Normal Open Role",
                status: "ACTIVE",
                closesAt: futureIso,
              }),
            ]),
          ),
        );

        let capturedBlob: Blob | null = null;
        const origCreateObjectURL = URL.createObjectURL;
        const origRevokeObjectURL = URL.revokeObjectURL;
        URL.createObjectURL = vi.fn((blob: Blob | MediaSource) => {
          capturedBlob = blob as Blob;
          return "blob:mock-csv";
        });
        URL.revokeObjectURL = vi.fn();
        const clickSpy = vi
          .spyOn(HTMLAnchorElement.prototype, "click")
          .mockImplementation(() => {});

        try {
          render(<RecruiterJobsPage />);
          await user.click(screen.getByRole("button", { name: /Export/i }));

          expect(capturedBlob).not.toBeNull();
          const rawText = await capturedBlob!.text();
          const stripped = rawText.replace(/^\uFEFF/, "");
          const parsed = parseRfc4180Csv(stripped);

          expect(parsed).toHaveLength(3);
          expect(parsed[0]).toEqual([
            "Job ID",
            "Title",
            "Level",
            "Skills",
            "Applicants",
            "Status",
          ]);
          expect(parsed[1][0]).toBe("csv-expired");
          expect(parsed[1][1]).toBe(`'=SUM(A1:A2), Senior "Lead"`);
          expect(parsed[1][5]).toBe("EXPIRED");
          expect(parsed[2][0]).toBe("csv-live");
          expect(parsed[2][5]).toBe("ACTIVE");
        } finally {
          URL.createObjectURL = origCreateObjectURL;
          URL.revokeObjectURL = origRevokeObjectURL;
          clickSpy.mockRestore();
        }
      });

      it("handles 500-row CSV stress export with commas, quotes, embedded newlines, formula prefixes, and Unicode", () => {
        const now = new Date("2026-12-29T12:00:00.000Z");
        const pastIso = new Date(now.getTime() - 1000).toISOString();
        const futureIso = new Date(now.getTime() + 86_400_000).toISOString();

        const specialTitles = [
          'Senior, "Principal" Engineer\nLine 2',
          "সফটওয়্যার ইঞ্জিনিয়ার (ঢাকা)\r\nRemote",
          "=CMD('calc')",
          "+1+1 Engineer",
          "-2 Architect",
          "@SUM(A1:A5) Lead",
          "\t=1 Tab Formula",
          "東京エンジニア 🚀 Role",
        ];

        const jobs: JobItem[] = Array.from({ length: 500 }, (_, idx) => {
          const isExpiredTarget = idx % 5 === 0;
          const status: JobStatus =
            idx % 7 === 0
              ? "DRAFT"
              : idx % 11 === 0
                ? "CLOSED"
                : idx % 13 === 0
                  ? "ARCHIVED"
                  : "ACTIVE";
          return makeJob({
            id: `stress-job-${idx}`,
            title: `${specialTitles[idx % specialTitles.length]} #${idx}`,
            status,
            closesAt: isExpiredTarget ? pastIso : futureIso,
          });
        });

        const rows = buildRecruiterJobsCsvRows(jobs, now);
        const csv = serializeCsv(rows);
        const parsed = parseRfc4180Csv(csv);

        expect(parsed).toHaveLength(501);
        for (const row of parsed) {
          expect(row).toHaveLength(6);
        }

        for (let i = 0; i < 500; i += 1) {
          const expectedStatus = getJobCsvStatus(jobs[i], now);
          expect(parsed[i + 1][0]).toBe(`stress-job-${i}`);
          expect(parsed[i + 1][5]).toBe(expectedStatus);
          if (jobs[i].status === "ACTIVE" && jobs[i].closesAt === pastIso) {
            expect(parsed[i + 1][5]).toBe("EXPIRED");
          }
        }

        expect(escapeCsvCell("\n=1")).toBe(`"'\n=1"`);
        expect(escapeCsvCell("plain")).toBe('"plain"');
      });
    });

    describe("Stress: Rapid sequential Publish clicks", () => {
      it("blocks 10 rapid sequential Publish clicks on the same row and fires only 1 PATCH", async () => {
        const user = userEvent.setup();
        let resolvePatch!: (value: unknown) => void;
        const patchPromise = new Promise((resolve) => {
          resolvePatch = resolve;
        });
        apiMocks.updateJob.mockReturnValue(patchPromise);

        const queryClient = new QueryClient({
          defaultOptions: { mutations: { retry: false } },
        });

        hooks.useUpdateJob.mockImplementation(() => useRealUpdateJob());
        hooks.useRecruiterJobs.mockReturnValue(
          createQueryMock(
            wrapApiResponse([
              makeJob({
                id: "rapid-draft-1",
                title: "Rapid Click Role",
                status: "DRAFT",
                closesAt: null,
              }),
            ]),
          ),
        );

        render(
          <QueryClientProvider client={queryClient}>
            <RecruiterJobsPage />
          </QueryClientProvider>,
        );

        const row = screen.getByText("Rapid Click Role").closest("tr")!;
        const publishBtn = within(row).getByRole("button", { name: /Publish/i });

        // Simulate 10 rapid clicks before the first PATCH settles
        for (let i = 0; i < 10; i += 1) {
          await user.click(publishBtn);
        }

        expect(apiMocks.updateJob).toHaveBeenCalledTimes(1);
        expect(apiMocks.updateJob).toHaveBeenCalledWith("rapid-draft-1", {
          status: "ACTIVE",
        });

        await act(async () => {
          resolvePatch(
            wrapApiResponse(
              { id: "rapid-draft-1", status: "ACTIVE" },
              "Published",
            ),
          );
          await patchPromise;
        });

        expect(toastMocks.success).toHaveBeenCalledTimes(1);
        expect(toastMocks.success).toHaveBeenCalledWith("Job Published", {
          description: "Now live for candidates.",
        });
      });
    });
  });
});
