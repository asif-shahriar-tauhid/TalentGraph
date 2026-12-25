import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CandidateDashboardView } from "@/components/candidate/CandidateDashboardView";
import { CandidateProfileView } from "@/components/candidate/CandidateProfileView";
import {
  createMockCVStatus,
  createMockCandidateApplications,
  createMockCandidateProfile,
  createMockCandidateUser,
  createMockGithubRepos,
  createMockGithubSyncStatus,
  createMockSkillGraphData,
  createMutationMock,
  createQueryMock,
  wrapApiResponse,
} from "../helpers/portalFixtures";
import { mockMatchMedia } from "../setup";

const mockUser = createMockCandidateUser();

const hooks = vi.hoisted(() => ({
  useCandidateProfile: vi.fn(),
  useCandidateCVStatus: vi.fn(),
  useCandidateParsedCV: vi.fn(),
  useGithubPublicRepos: vi.fn(),
  useGithubSyncStatus: vi.fn(),
  useCandidateApplications: vi.fn(),
  useCandidateSkillGraph: vi.fn(),
  useSyncGithubRepos: vi.fn(),
  useUpdateProfile: vi.fn(),
  useUpdateCandidateProfile: vi.fn(),
  useUploadProfileImage: vi.fn(),
  useDeleteProfileImage: vi.fn(),
  useUploadCandidateCV: vi.fn(),
  useSelectGithubRepos: vi.fn(),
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

vi.mock("@/api/auth.api", () => ({
  getGithubAuthUrl: () => "https://github.com/login/oauth/authorize",
}));

vi.mock("@/hooks", () => hooks);

describe("Candidate workspace pages", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockMatchMedia.setMatches("(prefers-reduced-motion: reduce)", true);

    hooks.useCandidateProfile.mockReturnValue(
      createQueryMock(wrapApiResponse(createMockCandidateProfile())),
    );
    hooks.useCandidateCVStatus.mockReturnValue(
      createQueryMock(wrapApiResponse(createMockCVStatus())),
    );
    hooks.useCandidateParsedCV.mockReturnValue(
      createQueryMock(wrapApiResponse({ status: "COMPLETED", parsedData: null })),
    );
    hooks.useGithubPublicRepos.mockReturnValue(
      createQueryMock(wrapApiResponse(createMockGithubRepos())),
    );
    hooks.useGithubSyncStatus.mockReturnValue(
      createQueryMock(wrapApiResponse(createMockGithubSyncStatus())),
    );
    hooks.useCandidateApplications.mockReturnValue(
      createQueryMock(wrapApiResponse(createMockCandidateApplications())),
    );
    hooks.useCandidateSkillGraph.mockReturnValue(
      createQueryMock(wrapApiResponse(createMockSkillGraphData())),
    );
    hooks.useSyncGithubRepos.mockReturnValue(createMutationMock());
    hooks.useUpdateProfile.mockReturnValue(createMutationMock());
    hooks.useUpdateCandidateProfile.mockReturnValue(createMutationMock());
    hooks.useUploadProfileImage.mockReturnValue(createMutationMock());
    hooks.useDeleteProfileImage.mockReturnValue(createMutationMock());
    hooks.useUploadCandidateCV.mockReturnValue(createMutationMock());
    hooks.useSelectGithubRepos.mockReturnValue(createMutationMock());
  });

  describe("CandidateDashboardView", () => {
    it("renders KPI summary cards, SkillGraph skills, and triggers Sync Repositories", async () => {
      const user = userEvent.setup();
      const syncMutation = createMutationMock();
      hooks.useSyncGithubRepos.mockReturnValue(syncMutation);

      render(<CandidateDashboardView />);

      expect(screen.getByText("Monthly GitHub Sync Quota")).toBeInTheDocument();
      expect(screen.getByText("TypeScript")).toBeInTheDocument();
      expect(screen.getByText("React")).toBeInTheDocument();

      const syncBtn = screen.getByRole("button", { name: /sync repositories/i });
      await user.click(syncBtn);
      expect(syncMutation.mutate).toHaveBeenCalledTimes(1);
    });

    it("filters applications accurately across All, Active, and Shortlisted tabs", async () => {
      const user = userEvent.setup();
      render(<CandidateDashboardView />);

      expect(screen.getByText("Senior Frontend Engineer")).toBeInTheDocument();
      expect(screen.getByText("Backend Node.js Engineer")).toBeInTheDocument();
      expect(screen.getByText("Legacy PHP Maintainer")).toBeInTheDocument();

      await user.click(screen.getByRole("tab", { name: /active/i }));
      expect(screen.getByText("Senior Frontend Engineer")).toBeInTheDocument();
      expect(screen.getByText("Backend Node.js Engineer")).toBeInTheDocument();
      expect(screen.queryByText("Legacy PHP Maintainer")).not.toBeInTheDocument();

      await user.click(screen.getByRole("tab", { name: /shortlisted/i }));
      expect(screen.getByText("Senior Frontend Engineer")).toBeInTheDocument();
      expect(
        screen.queryByText("Backend Node.js Engineer"),
      ).not.toBeInTheDocument();
    });

    it("shows empty verified-skills state and disables sync on status error", () => {
      hooks.useCandidateProfile.mockReturnValue(
        createQueryMock(
          wrapApiResponse(createMockCandidateProfile({ verifiedSkills: [] })),
        ),
      );
      hooks.useGithubSyncStatus.mockReturnValue(
        createQueryMock(undefined, { isError: true }),
      );
      hooks.useCandidateApplications.mockReturnValue(
        createQueryMock(wrapApiResponse([])),
      );

      render(<CandidateDashboardView />);

      expect(
        screen.getByText(/No verified repository commits linked yet/i),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: /sync repositories/i }),
      ).toBeDisabled();
    });
  });

  describe("CandidateProfileView", () => {
    it("renders profile identity, edit & sync controls, and repositories", async () => {
      const user = userEvent.setup();
      const syncMutation = createMutationMock();
      hooks.useSyncGithubRepos.mockReturnValue(syncMutation);

      const { container } = render(<CandidateProfileView />);

      expect(screen.getByDisplayValue("Fasiha Rahman")).toBeInTheDocument();
      expect(screen.getByText("talentgraph-web")).toBeInTheDocument();
      expect(
        container.querySelector('[data-tour="profile-edit-btn"]'),
      ).toBeInTheDocument();

      const syncNowBtn = container.querySelector<HTMLButtonElement>(
        '[data-tour="profile-sync-github-btn"]',
      );
      expect(syncNowBtn).not.toBeNull();
      if (syncNowBtn) {
        await user.click(syncNowBtn);
        expect(syncMutation.mutate).toHaveBeenCalledTimes(1);
      }
    });

    it("renders loading state cleanly while profile query is pending", () => {
      hooks.useCandidateProfile.mockReturnValue(
        createQueryMock(undefined, { isLoading: true }),
      );

      const { container } = render(<CandidateProfileView />);
      expect(container.firstChild).not.toBeNull();
    });
  });
});
