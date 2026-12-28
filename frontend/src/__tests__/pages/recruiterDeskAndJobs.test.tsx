import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, renderHook, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import RecruiterCompanyPage from "@/app/(dashboard)/recruiter/company/page";
import RecruiterDashboardPage from "@/app/(dashboard)/recruiter/dashboard/page";
import RecruiterJobsPage from "@/app/(dashboard)/recruiter/jobs/page";
import JobEditWeightsView from "@/components/recruiter/JobEditWeightsView";
import JobPreviewView from "@/components/recruiter/JobPreviewView";
import JobWizardView from "@/components/recruiter/JobWizardView";
import {
  formatLocalDateInputValue,
  isClosingDateExpired,
  normalizeParsedExperienceLevel,
  saveJobWizardDraft,
  serializeClosingDateEndOfDay,
} from "@/components/recruiter/jobWizardDraft";
import { useCreateJob as useRealCreateJob } from "@/hooks/job.hooks";
import type { ExperienceLevel } from "@/types";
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
  };
});

vi.mock("@/components/ui/goey-toaster", () => ({
  gooeyToast: toastMocks,
}));

vi.mock("@/hooks", () => hooks);

describe("Recruiter desk, company, and jobs pages", () => {
  beforeEach(() => {
    vi.clearAllMocks();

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
      expect(within(closedRow).queryByText(/Hidden/i)).not.toBeInTheDocument();

      const archivedRow = screen
        .getByText("Archived Past Role")
        .closest("tr")!;
      expect(within(archivedRow).queryByText("EXPIRED")).not.toBeInTheDocument();
      expect(within(archivedRow).queryByText(/Hidden/i)).not.toBeInTheDocument();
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

    it("shows unverified company hint and disables Publish for DRAFT jobs when company is unverified", () => {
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
      expect(
        within(draftRow).getByText("Hidden · Company unverified"),
      ).toBeInTheDocument();
      expect(
        within(draftRow).getByRole("button", { name: /Publish/i }),
      ).toBeDisabled();
    });
  });
});
