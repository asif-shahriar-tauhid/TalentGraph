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
    it("renders KPI summary cards and triggers Sync Repositories", async () => {
      const user = userEvent.setup();
      const syncMutation = createMutationMock();
      hooks.useSyncGithubRepos.mockReturnValue(syncMutation);

      render(<CandidateDashboardView />);

      expect(screen.getByText("Monthly GitHub Sync Quota")).toBeInTheDocument();
      expect(screen.getByText("1 / 3 Used")).toBeInTheDocument();
      expect(screen.getByText("GitHub sync quota")).toBeInTheDocument();
      expect(screen.getByText("SkillGraph Demonstrations")).toBeInTheDocument();
      expect(screen.getByText("2 Verified")).toBeInTheDocument();
      expect(
        screen.getByText("Verified in your SkillGraph"),
      ).toBeInTheDocument();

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

    it("shows progressive profile readiness with and without a CV", () => {
      hooks.useCandidateProfile.mockReturnValue(
        createQueryMock(
          wrapApiResponse(
            createMockCandidateProfile({
              cvUrl: "",
              verifiedSkills: [
                {
                  id: "skill-ts",
                  name: "TypeScript",
                  category: "Language",
                  overallScore: 88,
                  evidenceCount: 4,
                },
              ],
            }),
          ),
        ),
      );
      hooks.useCandidateCVStatus.mockReturnValue(
        createQueryMock(
          wrapApiResponse(createMockCVStatus({ status: "NOT_UPLOADED", cvUrl: null })),
        ),
      );

      const { rerender } = render(<CandidateDashboardView />);
      expect(screen.getByText("75% Ready")).toBeInTheDocument();
      expect(screen.getByText("Add CV")).toBeInTheDocument();

      hooks.useCandidateProfile.mockReturnValue(
        createQueryMock(wrapApiResponse(createMockCandidateProfile())),
      );
      hooks.useCandidateCVStatus.mockReturnValue(
        createQueryMock(wrapApiResponse(createMockCVStatus({ status: "COMPLETED" }))),
      );
      rerender(<CandidateDashboardView />);
      expect(screen.getByText("100% Ready")).toBeInTheDocument();
      expect(screen.getByText("CV verified · Profile complete")).toBeInTheDocument();
    });

    it("shows empty verified-skills state and disables sync on status error", () => {
      hooks.useCandidateProfile.mockReturnValue(
        createQueryMock(
          wrapApiResponse(createMockCandidateProfile({ verifiedSkills: [] })),
        ),
      );
      hooks.useCandidateSkillGraph.mockReturnValue(
        createQueryMock(
          wrapApiResponse(
            createMockSkillGraphData({
              totalSkills: 0,
              verifiedSkillsCount: 0,
              nodes: [],
            }),
          ),
        ),
      );
      hooks.useGithubSyncStatus.mockReturnValue(
        createQueryMock(undefined, { isError: true }),
      );
      hooks.useCandidateApplications.mockReturnValue(
        createQueryMock(wrapApiResponse([])),
      );

      render(<CandidateDashboardView />);

      expect(screen.getByText("0 Verified")).toBeInTheDocument();
      expect(screen.getByText("No linked demonstrations")).toBeInTheDocument();
      expect(screen.getByRole("alert")).toHaveTextContent(
        /GitHub sync quota could not be loaded/i,
      );
      expect(
        screen.getByText(/No active job applications yet/i),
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

    it("supports dynamic platform + URL portfolio links and validates duplicates", async () => {
      const user = userEvent.setup();
      const updateCandidateMutation = createMutationMock();
      hooks.useUpdateCandidateProfile.mockReturnValue(updateCandidateMutation);

      render(<CandidateProfileView />);

      expect(screen.getByDisplayValue("GitHub")).toBeInTheDocument();
      expect(screen.getByDisplayValue("LinkedIn")).toBeInTheDocument();

      await user.click(screen.getByRole("button", { name: /add link/i }));
      const platformInputs = screen.getAllByLabelText("Platform name");
      const urlInputs = screen.getAllByLabelText("Link URL");
      expect(platformInputs).toHaveLength(3);

      await user.type(platformInputs[2], "Facebook");
      await user.type(urlInputs[2], "facebook.com/fasiha");

      await user.click(screen.getByRole("button", { name: /save profile details/i }));
      expect(updateCandidateMutation.mutateAsync).toHaveBeenCalledWith(
        expect.objectContaining({
          links: {
            GitHub: "https://github.com/fasiha",
            LinkedIn: "https://linkedin.com/in/fasiha",
            Facebook: "https://facebook.com/fasiha",
          },
        }),
      );

      // Duplicate platform should be rejected
      await user.click(screen.getByRole("button", { name: /add link/i }));
      const nextPlatforms = screen.getAllByLabelText("Platform name");
      const nextUrls = screen.getAllByLabelText("Link URL");
      expect(nextPlatforms).toHaveLength(3);
      expect(nextUrls).toHaveLength(3);
      const addedIdx = nextPlatforms.length - 1;
      await user.type(nextPlatforms[addedIdx], "github");
      await user.type(nextUrls[addedIdx], "https://github.com/other");

      updateCandidateMutation.mutateAsync.mockClear();
      await user.click(screen.getByRole("button", { name: /save profile details/i }));
      expect(updateCandidateMutation.mutateAsync).not.toHaveBeenCalled();
      expect(screen.getByRole("alert")).toHaveTextContent(/Duplicate platform/i);
    });

    it("displays Active CV cleanly with filename, format badge, and View/Download buttons when saved from CV Builder", () => {
      hooks.useCandidateProfile.mockReturnValue(
        createQueryMock(
          wrapApiResponse(
            createMockCandidateProfile({
              cvUrl:
                "https://res.cloudinary.com/demo/raw/upload/v1/candidate_cvs/Fasiha_Rahman_CV_a1b2c3d4.pdf",
            }),
          ),
        ),
      );
      hooks.useCandidateCVStatus.mockReturnValue(
        createQueryMock(
          wrapApiResponse(
            createMockCVStatus({
              jobId: null,
              status: "NOT_UPLOADED",
              cvUrl:
                "https://res.cloudinary.com/demo/raw/upload/v1/candidate_cvs/Fasiha_Rahman_CV_a1b2c3d4.pdf",
              createdAt: null,
              updatedAt: null,
            }),
          ),
        ),
      );

      render(<CandidateProfileView />);
      expect(screen.getByText("Active CV")).toBeInTheDocument();
      expect(screen.getByText("Fasiha_Rahman_CV.pdf")).toBeInTheDocument();
      expect(screen.getByText("PDF")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /view cv/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /download/i })).toBeInTheDocument();
      expect(screen.queryByText("No CV uploaded")).not.toBeInTheDocument();
    });
  });
});
