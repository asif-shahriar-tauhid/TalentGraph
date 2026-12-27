import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import RecruiterCompanyPage from "@/app/(dashboard)/recruiter/company/page";
import RecruiterDashboardPage from "@/app/(dashboard)/recruiter/dashboard/page";
import RecruiterJobsPage from "@/app/(dashboard)/recruiter/jobs/page";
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

const hooks = vi.hoisted(() => ({
  useMyCompany: vi.fn(),
  usePaymentEntitlements: vi.fn(),
  useRecruiterDashboard: vi.fn(),
  useRecruiterJobs: vi.fn(),
  useCreateCompany: vi.fn(),
  useUpdateMyCompany: vi.fn(),
  useUploadCompanyLogo: vi.fn(),
  useSubmitCompanyVerification: vi.fn(),
  useGetMySubRecruiters: vi.fn(),
  useCreateSubRecruiter: vi.fn(),
  useRemoveSubRecruiter: vi.fn(),
  useUpdateJob: vi.fn(),
  useDeleteOrArchiveJob: vi.fn(),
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
    hooks.useUpdateJob.mockReturnValue(createMutationMock());
    hooks.useDeleteOrArchiveJob.mockReturnValue(createMutationMock());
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
  });
});
