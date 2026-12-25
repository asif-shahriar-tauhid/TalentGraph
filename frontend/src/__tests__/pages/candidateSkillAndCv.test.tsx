import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CandidateSkillGraphView } from "@/components/candidate/CandidateSkillGraphView";
import { CvBuilderView } from "@/components/candidate/cv-builder/CvBuilderView";
import {
  createMockCandidateUser,
  createMockCvBootstrapData,
  createMockGithubSyncStatus,
  createMockPublicJobs,
  createMockSkillGraphData,
  createMutationMock,
  createQueryMock,
  wrapApiResponse,
} from "../helpers/portalFixtures";

const mockUser = createMockCandidateUser();

const hooks = vi.hoisted(() => ({
  useCandidateSkillGraph: vi.fn(),
  useCandidateSkillEvidence: vi.fn(),
  useGithubSyncStatus: vi.fn(),
  useSyncGithubRepos: vi.fn(),
  usePublicJobs: vi.fn(),
  useSkillGapsForJob: vi.fn(),
  useCvBuilderBootstrap: vi.fn(),
  useGenerateCvDraft: vi.fn(),
  useExportCvFile: vi.fn(),
  useSaveGeneratedCvToProfile: vi.fn(),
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

describe("Candidate SkillGraph and CV Builder", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    hooks.useCandidateSkillGraph.mockReturnValue(
      createQueryMock(wrapApiResponse(createMockSkillGraphData())),
    );
    hooks.useCandidateSkillEvidence.mockReturnValue(
      createQueryMock(undefined),
    );
    hooks.useGithubSyncStatus.mockReturnValue(
      createQueryMock(wrapApiResponse(createMockGithubSyncStatus())),
    );
    hooks.useSyncGithubRepos.mockReturnValue(createMutationMock());
    hooks.usePublicJobs.mockReturnValue(
      createQueryMock(wrapApiResponse(createMockPublicJobs())),
    );
    hooks.useSkillGapsForJob.mockReturnValue(createQueryMock(undefined));

    hooks.useCvBuilderBootstrap.mockReturnValue(
      createQueryMock(wrapApiResponse(createMockCvBootstrapData({ withDraft: true }))),
    );
    hooks.useGenerateCvDraft.mockReturnValue(createMutationMock());
    hooks.useExportCvFile.mockReturnValue(createMutationMock());
    hooks.useSaveGeneratedCvToProfile.mockReturnValue(createMutationMock());
  });

  describe("CandidateSkillGraphView", () => {
    it("renders competency radar, action controls, and verified skill nodes", () => {
      const { container } = render(<CandidateSkillGraphView />);

      expect(
        container.querySelector('[data-tour="candidate-skillgraph-radar"]'),
      ).toBeInTheDocument();
      expect(
        container.querySelector('[data-tour="candidate-skillgraph-actions"]'),
      ).toBeInTheDocument();
      expect(screen.getAllByText("TypeScript").length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText("React").length).toBeGreaterThanOrEqual(1);
    });

    it("shows empty state messaging when no skills are verified yet", () => {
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

      render(<CandidateSkillGraphView />);
      expect(screen.getByText(/No verified skills yet/i)).toBeInTheDocument();
    });
  });

  describe("CvBuilderView", () => {
    it("renders loading skeleton while bootstrap query is loading", () => {
      hooks.useCvBuilderBootstrap.mockReturnValue(
        createQueryMock(undefined, { isLoading: true }),
      );

      const { container } = render(<CvBuilderView />);
      expect(container.querySelector(".animate-pulse")).toBeInTheDocument();
    });

    it("renders error alert with Retry action when bootstrap fails", async () => {
      const user = userEvent.setup();
      const refetch = vi.fn();
      hooks.useCvBuilderBootstrap.mockReturnValue(
        createQueryMock(undefined, { isError: true, refetch }),
      );

      render(<CvBuilderView />);
      expect(screen.getByRole("alert")).toHaveTextContent(
        /Could not load CV Builder/i,
      );

      await user.click(screen.getByRole("button", { name: /retry/i }));
      expect(refetch).toHaveBeenCalledTimes(1);
    });

    it("disables Generated CV tab when no draft exists yet", () => {
      hooks.useCvBuilderBootstrap.mockReturnValue(
        createQueryMock(
          wrapApiResponse(createMockCvBootstrapData({ withDraft: false })),
        ),
      );

      render(<CvBuilderView />);
      expect(screen.getByRole("tab", { name: /2\. generated cv/i })).toBeDisabled();
      expect(
        screen.getByRole("button", { name: /generate ats cv/i }),
      ).toBeInTheDocument();
    });

    it("switches into Generated CV tab and triggers Download PDF and Save as My Profile CV", async () => {
      const user = userEvent.setup();
      const exportMutation = createMutationMock();
      const saveMutation = createMutationMock();
      hooks.useExportCvFile.mockReturnValue(exportMutation);
      hooks.useSaveGeneratedCvToProfile.mockReturnValue(saveMutation);

      render(<CvBuilderView />);

      expect(
        screen.getByRole("heading", { name: "ATS CV Builder" }),
      ).toBeInTheDocument();
      expect(
        screen.getByText(/2 \/ 3 AI generations left this month/i),
      ).toBeInTheDocument();

      await user.click(screen.getByRole("tab", { name: /2\. generated cv/i }));

      const pdfBtn = screen.getByRole("button", { name: /download pdf/i });
      const saveBtn = screen.getByRole("button", {
        name: /save as my profile cv/i,
      });
      expect(pdfBtn).toBeInTheDocument();
      expect(saveBtn).toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: /download docx/i }),
      ).toBeInTheDocument();

      await user.click(pdfBtn);
      expect(exportMutation.mutateAsync).toHaveBeenCalledWith(
        expect.objectContaining({ format: "pdf" }),
      );

      await user.click(saveBtn);
      expect(saveMutation.mutateAsync).toHaveBeenCalledWith(
        expect.objectContaining({ format: "pdf" }),
      );
    });
  });
});
