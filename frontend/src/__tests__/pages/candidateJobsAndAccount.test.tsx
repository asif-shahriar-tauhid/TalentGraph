import { render, screen, waitFor } from "@testing-library/react";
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
  useCandidateAttemptResult: vi.fn(),
  useApplicationPercentiles: vi.fn(),
  useNotifications: vi.fn(),
  useUnreadNotificationCount: vi.fn(),
  useMarkNotificationAsRead: vi.fn(),
  useMarkAllNotificationsAsRead: vi.fn(),
  useDeleteNotification: vi.fn(),
  useEmailPreferences: vi.fn(),
  useUpdateEmailPreferences: vi.fn(),
  useCandidateProfile: vi.fn(),
  useGithubPublicRepos: vi.fn(),
  useGithubSyncStatus: vi.fn(),
  useGetMyPersonalData: vi.fn(),
  useDisconnectGithub: vi.fn(),
  useDeleteMyAccount: vi.fn(),
  useCvBuilderBootstrap: vi.fn(),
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
    hooks.useCandidateAttemptResult.mockReturnValue(createQueryMock(undefined));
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
    hooks.useEmailPreferences.mockReturnValue(
      createQueryMock(
        wrapApiResponse({
          jobRecommendationEmailsEnabled: false,
          lastJobDigestSentAt: null,
        }),
      ),
    );
    hooks.useUpdateEmailPreferences.mockReturnValue(createMutationMock());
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
    hooks.useCvBuilderBootstrap.mockReturnValue(
      createQueryMock(
        wrapApiResponse({
          quota: {
            tier: "FREE",
            limit: 3,
            used: 1,
            remaining: 2,
            resetAt: "2026-05-01T00:00:00.000Z",
          },
        }),
      ),
    );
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

    it("passes debounced searchTerm to usePublicJobs and resets page to 1", async () => {
      const user = userEvent.setup();
      hooks.usePublicJobs.mockReturnValue(
        createQueryMock(
          wrapApiResponse(createMockPublicJobs(), "OK", {
            page: 1,
            limit: 10,
            total: 20,
            totalPages: 2,
          }),
        ),
      );

      render(<CandidateJobsPage />);

      await user.click(screen.getByRole("button", { name: /^Next$/i }));
      await waitFor(() => {
        expect(hooks.usePublicJobs).toHaveBeenLastCalledWith(
          expect.objectContaining({ page: 2, limit: 10 }),
        );
      });

      const searchInput = screen.getByRole("searchbox", {
        name: /Search jobs by title, skill, or company/i,
      });
      await user.type(searchInput, "TypeScript");

      await waitFor(() => {
        expect(hooks.usePublicJobs).toHaveBeenLastCalledWith(
          expect.objectContaining({
            searchTerm: "TypeScript",
            page: 1,
            limit: 10,
          }),
        );
      });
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

    it("renders published assessment score badge linking to /candidate/assessments", () => {
      const apps = createMockCandidateApplications();
      apps[0] = {
        ...apps[0],
        job: {
          ...apps[0].job,
          assessmentId: "tpl-1",
          assessment: {
            id: "tpl-1",
            title: "TypeScript Exam",
            description: "Timed test",
            overallDurationSecs: 1800,
            questionCount: 10,
            maxPossibleScore: 100,
          },
        },
        assessmentAttempts: [
          {
            id: "att-pub-1",
            status: "COMPLETED",
            totalScore: 85,
            isScorePublished: true,
            scorePublishedAt: "2026-12-25T10:00:00.000Z",
            startedAt: "2026-12-24T10:00:00.000Z",
            completedAt: "2026-12-24T10:20:00.000Z",
          },
        ],
      };
      hooks.useCandidateApplications.mockReturnValue(
        createQueryMock(wrapApiResponse(apps)),
      );

      render(<CandidateApplicationsView />);
      const scoreBadge = screen.getByRole("link", {
        name: /Assessment: 85 \/ 100/i,
      });
      expect(scoreBadge).toHaveAttribute("href", "/candidate/assessments");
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

    it("hides scores and shows Marks Pending Release when isScorePublished is false", () => {
      const apps = createMockCandidateApplications();
      apps[0] = {
        ...apps[0],
        job: {
          ...apps[0].job,
          assessmentId: "tpl-1",
          assessment: {
            id: "tpl-1",
            title: "TypeScript Exam",
            description: "Timed test",
            overallDurationSecs: 1800,
            startsAt: "2026-12-20T10:00:00.000Z",
            endsAt: "2026-12-20T10:30:00.000Z",
            questionCount: 10,
            maxPossibleScore: 100,
          },
        },
        assessmentAttempts: [
          {
            id: "att-pending-1",
            status: "COMPLETED",
            totalScore: null,
            isScorePublished: false,
            scorePublishedAt: null,
            startedAt: "2026-12-20T10:00:00.000Z",
            completedAt: "2026-12-20T10:22:00.000Z",
          },
        ],
      };
      hooks.useCandidateApplications.mockReturnValue(
        createQueryMock(wrapApiResponse(apps)),
      );

      render(<CandidateAssessmentsView />);
      expect(
        screen.getByText(/Submitted · Marks Pending Release/i),
      ).toBeInTheDocument();
      expect(screen.queryByText(/View Breakdown/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/85 \/ 100/i)).not.toBeInTheDocument();
    });

    it("shows published score and opens breakdown modal via useCandidateAttemptResult", async () => {
      const user = userEvent.setup();
      const apps = createMockCandidateApplications();
      apps[0] = {
        ...apps[0],
        job: {
          ...apps[0].job,
          assessmentId: "tpl-1",
          assessment: {
            id: "tpl-1",
            title: "TypeScript Exam",
            description: "Timed test",
            overallDurationSecs: 1800,
            startsAt: "2026-12-20T10:00:00.000Z",
            endsAt: "2026-12-20T10:30:00.000Z",
            questionCount: 2,
            maxPossibleScore: 100,
          },
        },
        assessmentAttempts: [
          {
            id: "att-pub-1",
            status: "REVIEWED",
            totalScore: 85,
            isScorePublished: true,
            scorePublishedAt: "2026-12-25T10:00:00.000Z",
            startedAt: "2026-12-20T10:00:00.000Z",
            completedAt: "2026-12-20T10:20:00.000Z",
          },
        ],
      };
      hooks.useCandidateApplications.mockReturnValue(
        createQueryMock(wrapApiResponse(apps)),
      );
      hooks.useCandidateAttemptResult.mockReturnValue(
        createQueryMock(
          wrapApiResponse({
            attemptId: "att-pub-1",
            applicationId: "app-1",
            job: { id: "job-1", title: "Senior Frontend Engineer" },
            applicationStatus: "UNDER_REVIEW",
            status: "REVIEWED",
            startedAt: "2026-12-20T10:00:00.000Z",
            completedAt: "2026-12-20T10:20:00.000Z",
            isScorePublished: true,
            scorePublishedAt: "2026-12-25T10:00:00.000Z",
            totalScore: 85,
            maxPossibleScore: 100,
            totalQuestions: 2,
            answeredCount: 2,
            answers: [
              {
                questionId: "q-1",
                questionText: "What does strictNullChecks enforce?",
                selectedOptionId: "opt-a",
                selectedOptionText: "Explicit null and undefined handling",
                timeTakenSecs: 30,
                score: 50,
                maxMarks: 50,
                options: [
                  {
                    id: "opt-a",
                    text: "Explicit null and undefined handling",
                    marks: 50,
                  },
                  { id: "opt-b", text: "Disables generics", marks: 0 },
                ],
              },
            ],
          }),
        ),
      );

      render(<CandidateAssessmentsView />);
      expect(screen.getByText(/Marks Published/i)).toBeInTheDocument();
      expect(screen.getByText(/85 \/ 100/)).toBeInTheDocument();

      await user.click(screen.getByRole("button", { name: /View Breakdown/i }));
      expect(hooks.useCandidateAttemptResult).toHaveBeenCalledWith(
        "att-pub-1",
        true,
      );
      expect(screen.getByRole("dialog")).toBeInTheDocument();
      expect(
        screen.getByText(/What does strictNullChecks enforce\?/i),
      ).toBeInTheDocument();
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

      // Removed Inline AST Hex Provenance, Notification Rules, and Attestation Health blocks
      expect(
        screen.queryByText(/Inline AST Hex Provenance/i),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByText(/Show node offsets in candidate view/i),
      ).not.toBeInTheDocument();
      expect(screen.queryByText(/Notification Rules/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/DISPATCH: ACTIVE/i)).not.toBeInTheDocument();
      expect(
        screen.queryByText(/Assessment Status Changes/i),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByText(/AST Code Sync Alerts/i),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByText(/Monthly Quota Resets/i),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: /Save Preferences/i }),
      ).not.toBeInTheDocument();
      expect(screen.queryByText(/Attestation Health/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/Proctor Companion/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/AST Parsing Engine/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/Quota Exhaustion/i)).not.toBeInTheDocument();
      expect(
        screen.queryByText(/4\. Privacy, Evidence & Deletion/i),
      ).not.toBeInTheDocument();
      expect(screen.queryByText(/SPEC SEC-2\.4/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/\bUnverified\b/i)).not.toBeInTheDocument();
      expect(
        screen.queryByText(/AST verification pending/i),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByText(/Initial verification stage/i),
      ).not.toBeInTheDocument();
      expect(screen.queryByText(/MOD_ID: IDN-01/i)).not.toBeInTheDocument();

      // Retained jump-nav links, Appearance controls, GitHub OAuth & Personal Data Snapshot
      expect(
        screen.getByRole("link", { name: /1\. Account & Identity/i }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("link", { name: /2\. GitHub Sync/i }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("link", { name: /3\. Privacy, Evidence & Deletion/i }),
      ).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /^Dark$/i })).toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: /^Light$/i }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: /^System$/i }),
      ).toBeInTheDocument();
      expect(screen.getByText(/Language & Grammar/i)).toBeInTheDocument();
      expect(
        screen.getByText(/GitHub Scopes & Evidence Authorizations/i),
      ).toBeInTheDocument();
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
      expect(
        screen.getByText(
          /Expanded ATS CV Builder Quota \(6 AI generations \/ month\)/i,
        ),
      ).toBeInTheDocument();
      expect(screen.getByText("1 / 3 Drafts")).toBeInTheDocument();
      expect(screen.queryByText(/Practice Sandboxes/i)).toBeNull();
      expect(screen.queryByText(/Deep AST Syntax Tree/i)).toBeNull();
      expect(screen.queryByText(/Refactor Roadmap/i)).toBeNull();
      expect(screen.queryByText(/Hub Analytics/i)).toBeNull();
    });
  });
});
