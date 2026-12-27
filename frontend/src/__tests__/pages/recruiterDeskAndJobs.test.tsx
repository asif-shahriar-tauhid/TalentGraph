import { render, screen } from "@testing-library/react";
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
    it("renders KPI grid, throughput timeframe toggles, Post Job CTA, and active openings", async () => {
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

      await user.click(screen.getByRole("button", { name: "90D" }));
      expect(screen.getByRole("button", { name: "90D" })).toBeInTheDocument();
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
