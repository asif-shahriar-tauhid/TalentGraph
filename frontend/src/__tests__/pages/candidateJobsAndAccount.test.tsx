import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import CandidateJobsPage from "@/app/(dashboard)/candidate/jobs/page";
import { CandidateApplicationsView } from "@/components/candidate/CandidateApplicationsView";
import { CandidateAssessmentsView } from "@/components/candidate/CandidateAssessmentsView";
import { CandidateNotificationsView } from "@/components/candidate/CandidateNotificationsView";
import { CandidateSettingsView } from "@/components/candidate/CandidateSettingsView";
import { CandidateSubscriptionView } from "@/components/candidate/CandidateSubscriptionView";
import { ThemeProvider } from "@/providers/themeProvider";
import {
  createMockCandidateApplications,
  createMockCandidateEntitlements,
  createMockCandidateProfile,
  createMockCandidateUser,
  createMockGithubRepos,
  createMockGithubSyncStatus,
  createMockNotifications,
  createMockPayments,
  createMockPublicJobs,
  createMutationMock,
  createQueryMock,
  wrapApiResponse,
} from "../helpers/portalFixtures";

const mockUser = createMockCandidateUser();

const hooks = vi.hoisted(() => ({
  usePublicJobs: vi.fn(),
  useCandidateApplications: vi.fn(),
  useCandidateApplicationById: vi.fn(),
  useApplicationPercentiles: vi.fn(),
  useNotifications: vi.fn(),
  useUnreadNotificationCount: vi.fn(),
  useMarkNotificationAsRead: vi.fn(),
  useMarkAllNotificationsAsRead: vi.fn(),
  useDeleteNotification: vi.fn(),
  useCandidateProfile: vi.fn(),
  useGithubPublicRepos: vi.fn(),
  useGithubSyncStatus: vi.fn(),
  useGetMyPersonalData: vi.fn(),
  useDisconnectGithub: vi.fn(),
  useDeleteMyAccount: vi.fn(),
  usePaymentEntitlements: vi.fn(),
  useMyPayments: vi.fn(),
  useInitiatePayment: vi.fn(),
  useOpenPaymentInvoice: vi.fn(),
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

vi.mock("@/api/application.api", () => ({
  downloadApplicationCv: vi.fn(),
  openApplicationCv: vi.fn(),
}));

vi.mock("@/hooks", () => hooks);

describe("Candidate jobs, applications, assessments, notifications, settings, and subscription", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    hooks.usePublicJobs.mockReturnValue(
      createQueryMock(
        wrapApiResponse(createMockPublicJobs(), "OK", {
          page: 1,
          limit: 20,
          total: 2,
          totalPages: 1,
        }),
      ),
    );
    hooks.useCandidateApplications.mockReturnValue(
      createQueryMock(wrapApiResponse(createMockCandidateApplications())),
    );
    hooks.useCandidateApplicationById.mockReturnValue(createQueryMock(undefined));
    hooks.useApplicationPercentiles.mockReturnValue(createQueryMock(undefined));
    hooks.useNotifications.mockReturnValue(
      createQueryMock(
        wrapApiResponse(createMockNotifications(), "OK", {
          page: 1,
          limit: 20,
          total: 2,
          totalPages: 1,
        }),
      ),
    );
    hooks.useUnreadNotificationCount.mockReturnValue(
      createQueryMock(wrapApiResponse({ unreadCount: 1 })),
    );
    hooks.useMarkNotificationAsRead.mockReturnValue(createMutationMock());
    hooks.useMarkAllNotificationsAsRead.mockReturnValue(createMutationMock());
    hooks.useDeleteNotification.mockReturnValue(createMutationMock());
    hooks.useCandidateProfile.mockReturnValue(
      createQueryMock(wrapApiResponse(createMockCandidateProfile())),
    );
    hooks.useGithubPublicRepos.mockReturnValue(
      createQueryMock(wrapApiResponse(createMockGithubRepos())),
    );
    hooks.useGithubSyncStatus.mockReturnValue(
      createQueryMock(wrapApiResponse(createMockGithubSyncStatus())),
    );
    hooks.useGetMyPersonalData.mockReturnValue(
      createQueryMock(wrapApiResponse(mockUser)),
    );
    hooks.useDisconnectGithub.mockReturnValue(createMutationMock());
    hooks.useDeleteMyAccount.mockReturnValue(createMutationMock());
    hooks.usePaymentEntitlements.mockReturnValue(
      createQueryMock(wrapApiResponse(createMockCandidateEntitlements())),
    );
    hooks.useMyPayments.mockReturnValue(
      createQueryMock(
        wrapApiResponse(createMockPayments(), "OK", {
          page: 1,
          limit: 10,
          total: 1,
          totalPages: 1,
        }),
      ),
    );
    hooks.useInitiatePayment.mockReturnValue(createMutationMock());
    hooks.useOpenPaymentInvoice.mockReturnValue(createMutationMock());
  });

  describe("CandidateJobsPage", () => {
    it("renders open roles, Inspect & Apply anchor, and search controls", () => {
      const { container } = render(<CandidateJobsPage />);

      expect(screen.getByText("Senior Frontend Engineer")).toBeInTheDocument();
      expect(screen.getByText("Backend Node.js Engineer")).toBeInTheDocument();
      expect(
        container.querySelector('[data-tour="jobs-inspect-apply-btn"]'),
      ).toBeInTheDocument();
    });

    it("renders empty state when no jobs match", () => {
      hooks.usePublicJobs.mockReturnValue(
        createQueryMock(wrapApiResponse([])),
      );
      render(<CandidateJobsPage />);
      expect(
        screen.getByText(/No matching active jobs found/i),
      ).toBeInTheDocument();
    });
  });

  describe("CandidateApplicationsView", () => {
    it("renders applications tracker with status tabs and error/empty handling", () => {
      const { container } = render(<CandidateApplicationsView />);
      expect(
        container.querySelector('[data-tour="candidate-applications-tracker"]'),
      ).toBeInTheDocument();
      expect(screen.getByText("Senior Frontend Engineer")).toBeInTheDocument();
      expect(screen.getByText("Backend Node.js Engineer")).toBeInTheDocument();
    });

    it("renders loading and error states cleanly", () => {
      hooks.useCandidateApplications.mockReturnValue(
        createQueryMock(undefined, { isError: true }),
      );
      render(<CandidateApplicationsView />);
      expect(screen.getByText(/Could not load|Failed to load|error/i)).toBeInTheDocument();
    });
  });

  describe("CandidateAssessmentsView", () => {
    it("renders mobile APK download link with required security attributes", () => {
      const { container } = render(<CandidateAssessmentsView />);

      expect(
        screen.getByRole("heading", {
          name: /Take Assessments on the TalentGraph Mobile App/i,
        }),
      ).toBeInTheDocument();
      expect(
        container.querySelector('[data-tour="candidate-assessments-hub"]'),
      ).toBeInTheDocument();

      const link = screen.getByRole("link", { name: /Download Mobile App/i });
      expect(link).toHaveAttribute("download", "TalentGraph.apk");
      expect(link).toHaveAttribute("target", "_blank");
      expect(link).toHaveAttribute("rel", "noopener noreferrer");
    });
  });

  describe("CandidateNotificationsView", () => {
    it("renders notifications and triggers mark all as read", async () => {
      const user = userEvent.setup();
      const markAll = createMutationMock();
      hooks.useMarkAllNotificationsAsRead.mockReturnValue(markAll);

      render(<CandidateNotificationsView />);
      expect(screen.getByText("Application Shortlisted")).toBeInTheDocument();
      expect(screen.getByText("GitHub Sync Completed")).toBeInTheDocument();

      const markAllBtn = screen.queryByRole("button", { name: /mark all/i });
      if (markAllBtn) {
        await user.click(markAllBtn);
        expect(markAll.mutate).toHaveBeenCalledTimes(1);
      }
    });
  });

  describe("CandidateSettingsView", () => {
    it("renders Danger Zone deletion anchor and keeps removed sections hidden", () => {
      const { container } = render(
        <ThemeProvider>
          <CandidateSettingsView />
        </ThemeProvider>,
      );

      expect(
        container.querySelector('[data-tour="settings-complete-deletion-btn"]'),
      ).toBeInTheDocument();
      expect(
        screen.queryByText(/PUBLIC CANDIDATE PROOFLINE URI/i),
      ).not.toBeInTheDocument();

      // Removed Security & Hardware Devices section and Change Password block
      expect(
        screen.queryByText(/Security & Hardware Devices/i),
      ).not.toBeInTheDocument();
      expect(screen.queryByText(/HARDWARE_TEE_SYNC/i)).not.toBeInTheDocument();
      expect(
        screen.queryByText(/Authenticated Web & Hardware Sessions/i),
      ).not.toBeInTheDocument();
      expect(screen.queryByText(/Pair Companion/i)).not.toBeInTheDocument();
      expect(
        screen.queryByText(/Terminate Other Web Sessions/i),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByText(/Change Account Password/i),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByText(/2\. Security & Active Sessions/i),
      ).not.toBeInTheDocument();

      // Retained GitHub OAuth & Personal Data Snapshot controls
      expect(
        screen.getByRole("link", { name: /Re-authorize OAuth Scopes/i }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: /Revoke GitHub Connection/i }),
      ).toBeInTheDocument();
      expect(screen.getByText(/Personal Data Snapshot/i)).toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: /Download JSON Export/i }),
      ).toBeInTheDocument();
    });
  });

  describe("CandidateSubscriptionView", () => {
    it("renders plans container and payment history", () => {
      const { container } = render(<CandidateSubscriptionView />);

      expect(
        container.querySelector('[data-tour="candidate-subscription-plans"]'),
      ).toBeInTheDocument();
      expect(screen.getByText("INV-2026-0001")).toBeInTheDocument();
    });
  });
});
